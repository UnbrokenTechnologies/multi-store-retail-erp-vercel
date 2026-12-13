import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  calculateAuditVariances,
  validateAuditApprovalDecision,
} from '../../packages/audit-engine/src/index';
import {
  calculateExchangeSettlement,
  calculateInvoiceTotals,
} from '../../packages/billing-engine/src/index';
import {
  applyStockMovement,
  assertTransferTransition,
  evaluateTransferReceiving,
  InsufficientStockError,
  type StockLedgerStore,
} from '../../packages/inventory-engine/src/index';
import {
  validateHybridPayments,
  verifyHmacSha256Signature,
} from '../../packages/payment-engine/src/index';
import { evaluatePromotions } from '../../packages/promotion-engine/src/index';
import {
  buildPrintablePayslipHtml,
  calculateMonthlySalary,
} from '../../packages/payroll-engine/src/index';
import {
  assertPoTransition,
  evaluateGoodsReceiptProgress,
} from '../../packages/purchase-engine/src/index';
import {
  buildPrintableInvoiceHtml,
  formatReceiptText,
} from '../../packages/hardware/src/index';
import {
  formatFinancialYearInvoiceNo,
  summarizeTaxByHsn,
} from '../../packages/tax-engine/src/index';
import {
  CreateProductSchema,
  InviteEmployeeSchema,
  UpdateEmployeeProfileSchema,
} from '../../packages/validation/src/index';
import {
  formatAadhaarMasked,
  getFinancialYearBounds,
  getFinancialYearMonths,
  getFinancialYearQuarter,
  isDateInFinancialYear,
  isValidAadhaar,
  isValidCin,
  isValidGstin,
  isValidIfsc,
  isValidPan,
  normalizeAadhaar,
} from '../../packages/utils/src/index';

function createMemoryLedger(): StockLedgerStore {
  const balances = new Map<string, number>();
  const events = new Set<string>();
  return {
    hasEvent: (t, k) => events.has(`${t}:${k}`),
    getBalance: (t, l, v) => balances.get(`${t}:${l}:${v}`) ?? 0,
    getReserved: () => 0,
    setBalance: (t, l, v, qty) => {
      balances.set(`${t}:${l}:${v}`, qty);
    },
    appendMovement: (input) => {
      events.add(`${input.tenantId}:${input.eventKey}`);
    },
  };
}

describe('Core Domain Engines', () => {
  it('computes intrastate CGST+SGST, interstate IGST, HSN summary, and FY invoice numbers', () => {
    const intra = calculateInvoiceTotals({
      invoiceType: 'B2C',
      sellerStateCode: '27',
      placeOfSupplyStateCode: '27',
      lines: [
        {
          variantId: 'v1',
          sku: 'SKU-1',
          name: 'T-shirt',
          hsn: '6109',
          quantity: 2,
          unitPriceMinor: 50000,
          taxRatePercent: 18,
          taxInclusive: false,
        },
      ],
    });
    expect(intra.isInterstate).toBe(false);
    expect(intra.taxableTotalMinor).toBe(100000);
    expect(intra.cgstTotalMinor).toBe(9000);
    expect(intra.sgstTotalMinor).toBe(9000);
    expect(intra.igstTotalMinor).toBe(0);
    expect(intra.grandTotalMinor).toBe(118000);
    expect(summarizeTaxByHsn(intra.lines)[0]?.hsn).toBe('6109');

    const inter = calculateInvoiceTotals({
      invoiceType: 'B2B',
      sellerStateCode: '27',
      placeOfSupplyStateCode: '29',
      lines: [
        {
          variantId: 'v1',
          sku: 'SKU-1',
          name: 'T-shirt',
          quantity: 1,
          unitPriceMinor: 11800,
          taxRatePercent: 18,
          taxInclusive: true,
        },
      ],
    });
    expect(inter.isInterstate).toBe(true);
    expect(inter.taxableTotalMinor).toBe(10000);
    expect(inter.igstTotalMinor).toBe(1800);
    expect(inter.grandTotalMinor).toBe(11800);

    const invNo = formatFinancialYearInvoiceNo({
      prefix: 'INV',
      storeCode: 'STR-001',
      registerCode: 'POS1',
      sequenceNumber: 42,
      date: new Date('2026-12-06T10:00:00Z'),
    });
    expect(invNo).toBe('INV/2026-27/STR-001/POS1/000042');
  });

  it('prevents negative stock, deduplicates movements, and enforces transfer state machine', () => {
    const store = createMemoryLedger();
    const res1 = applyStockMovement(store, {
      tenantId: 't1',
      locationId: 'loc1',
      variantId: 'v1',
      quantityDelta: 10,
      eventKey: 'inward-1',
      reason: 'inward',
    });
    expect(res1.newQuantity).toBe(10);

    const dup = applyStockMovement(store, {
      tenantId: 't1',
      locationId: 'loc1',
      variantId: 'v1',
      quantityDelta: 10,
      eventKey: 'inward-1',
      reason: 'inward',
    });
    expect(dup.duplicate).toBe(true);

    expect(() =>
      applyStockMovement(store, {
        tenantId: 't1',
        locationId: 'loc1',
        variantId: 'v1',
        quantityDelta: -15,
        eventKey: 'sale-1',
        reason: 'sale',
      }),
    ).toThrow(InsufficientStockError);

    expect(() => assertTransferTransition('draft', 'pending_approval')).not.toThrow();
    expect(() => assertTransferTransition('received', 'cancelled')).toThrow();

    const partial = evaluateTransferReceiving({
      orderedByVariant: { v1: 100 },
      alreadyReceivedByVariant: { v1: 0 },
      receivingByVariant: { v1: 60 },
    });
    expect(partial.nextStatus).toBe('partially_received');
    expect(partial.remainingByVariant.v1).toBe(40);
  });

  it('validates partial GRN, exchange differences, and audit dual-control guards', () => {
    expect(() => assertPoTransition('draft', 'approved')).not.toThrow();
    const grn = evaluateGoodsReceiptProgress(
      [{ variantId: 'v1', orderedQuantity: 10, receivedSoFarQuantity: 0, unitCostMinor: 5000 }],
      [{ variantId: 'v1', receiveQuantity: 4 }],
    );
    expect(grn.nextStatus).toBe('partially_received');
    expect(grn.totalReceiptMinor).toBe(20000);

    const exch = calculateExchangeSettlement({
      returnedTotalMinor: 50000,
      replacementTotalMinor: 75000,
    });
    expect(exch).toEqual({ settlementType: 'customer_pays', differenceMinor: 25000 });

    const variance = calculateAuditVariances([
      { variantId: 'v1', expectedQuantity: 10, countedQuantity: 8, unitCostMinor: 10000 },
    ]);
    expect(variance.missingCount).toBe(1);
    expect(variance.totalVarianceValueMinor).toBe(-20000);

    expect(() =>
      validateAuditApprovalDecision({
        currentStatus: 'approved',
        countedByEmployeeIds: ['e1'],
        approverEmployeeId: 'e2',
      }),
    ).toThrow();
    expect(() =>
      validateAuditApprovalDecision({
        currentStatus: 'submitted',
        countedByEmployeeIds: ['e1'],
        approverEmployeeId: 'e1',
      }),
    ).toThrow();
  });

  it('evaluates promotions with expiry, coupon validation, and stacking caps', () => {
    const promoRes = evaluatePromotions(
      [
        {
          id: 'p1',
          name: '10% Off',
          kind: 'percentage',
          active: true,
          priority: 1,
          stackable: true,
          percentOff: 10,
          maxDiscountMinor: 5000,
        },
        {
          id: 'p2',
          name: 'Expired Coupon',
          kind: 'fixed_amount',
          active: true,
          priority: 2,
          stackable: true,
          couponCode: 'OLD50',
          endsAt: '2020-01-01T00:00:00Z',
          fixedAmountMinor: 5000,
        },
      ],
      {
        locationId: 'loc1',
        couponCode: 'OLD50',
        now: new Date('2026-01-01T00:00:00Z'),
        items: [{ variantId: 'v1', productId: 'prod1', quantity: 1, unitPriceMinor: 100000 }],
      },
    );
    expect(promoRes.totalDiscountMinor).toBe(5000);
    expect(promoRes.rejectedReason).toBe('Coupon has expired');
  });

  it('validates hybrid payments and HMAC webhook signatures', () => {
    const split = validateHybridPayments(
      [
        { method: 'cash', amountMinor: 100000 },
        { method: 'upi', provider: 'razorpay', amountMinor: 200000 },
        { method: 'credit_card', provider: 'pinelabs', amountMinor: 150000 },
        { method: 'store_credit', amountMinor: 50000 },
      ],
      500000,
    );
    expect(split.invoicePaid).toBe(true);

    const payload = JSON.stringify({ event: 'payment.captured', amount: 200000 });
    const sig = createHmac('sha256', 'whsec_test').update(payload).digest('hex');
    expect(verifyHmacSha256Signature(payload, sig, 'whsec_test')).toBe(true);
    expect(verifyHmacSha256Signature(payload, 'deadbeef', 'whsec_test')).toBe(false);
  });

  it('calculates monthly salary from attendance, paid/unpaid leave, overtime, and advance recovery', () => {
    const calc = calculateMonthlySalary({
      year: 2026,
      month: 11, // 30 days
      structure: {
        employeeId: 'emp-1',
        basicMinor: 1800000,
        hraMinor: 600000,
        specialAllowanceMinor: 600000, // Gross = 30,000.00 INR
        pfDeductionMinor: 180000,
        professionalTaxMinor: 20000,
        overtimeHourlyRateMinor: 20000,
        workingDaysBasis: 'calendar_days',
      },
      attendance: [
        { date: '2026-11-01', status: 'present', overtimeMinutes: 90 }, // +300 INR OT
        { date: '2026-11-02', status: 'paid_leave' }, // paid
        { date: '2026-11-03', status: 'absent' }, // -1 day LOP
        { date: '2026-11-04', status: 'half_day' }, // -0.5 day LOP
        { date: '2026-11-05', status: 'unpaid_leave' }, // -1 day LOP
      ],
      approvedAdvances: [
        { advanceId: 'adv-1', outstandingMinor: 500000, monthlyInstallmentMinor: 250000 },
      ],
    });

    // 30 - 2.5 LOP = 27.5 payable days -> 3000000 * (27.5/30) = 2750000 + 30000 OT = 2780000
    expect(calc.payableDays).toBe(27.5);
    expect(calc.overtimePayMinor).toBe(30000);
    expect(calc.earnedGrossMinor).toBe(2780000);
    expect(calc.advanceRecoveryMinor).toBe(250000);
    expect(calc.totalDeductionsMinor).toBe(180000 + 20000 + 250000);
    expect(calc.netPayMinor).toBe(2780000 - 450000);
    expect(calc.financialYear).toBe('FY 2026-27');

    const html = buildPrintablePayslipHtml({
      companyName: 'UBT Retail',
      employeeCode: 'EMP-01',
      employeeName: 'Demo Staff',
      payslipNo: 'PAY-202611-001',
      periodLabel: '2026-11',
      calc,
    });
    expect(html).toContain('PAY-202611-001');
    expect(html).toContain('FY 2026-27');
    expect(html).toContain('Net Payable Salary');
  });

  it('maintains April-to-March financial year boundaries across calendar crossings', () => {
    const dec = getFinancialYearBounds('2026-12-07', 4);
    expect(dec.label).toBe('FY 2026-27');
    expect(dec.startDate).toBe('2026-04-01');
    expect(dec.endDate).toBe('2027-03-31');

    const feb = getFinancialYearBounds('2027-02-15', 4);
    expect(feb.label).toBe('FY 2026-27');

    const mar = getFinancialYearBounds('2026-03-31', 4);
    expect(mar.label).toBe('FY 2025-26');
    expect(mar.startDate).toBe('2025-04-01');
    expect(mar.endDate).toBe('2026-03-31');

    const months = getFinancialYearMonths(2026, 4);
    expect(months).toHaveLength(12);
    expect(months[0]).toMatchObject({ year: 2026, month: 4, label: 'Apr 2026' });
    expect(months[11]).toMatchObject({ year: 2027, month: 3, label: 'Mar 2027' });

    expect(getFinancialYearQuarter('2026-05-10', 4).quarter).toBe('Q1');
    expect(getFinancialYearQuarter('2026-08-10', 4).quarter).toBe('Q2');
    expect(getFinancialYearQuarter('2026-12-07', 4).quarter).toBe('Q3');
    expect(getFinancialYearQuarter('2027-02-10', 4).quarter).toBe('Q4');

    expect(isDateInFinancialYear('2026-04-01', 2026, 4)).toBe(true);
    expect(isDateInFinancialYear('2027-03-31', 2026, 4)).toBe(true);
    expect(isDateInFinancialYear('2026-03-31', 2026, 4)).toBe(false);
  });

  it('validates Indian corporate tax identifiers GSTIN, PAN, and CIN', () => {
    expect(isValidGstin('27AAACS1234A1Z5')).toBe(true);
    expect(isValidGstin('INVALID')).toBe(false);
    expect(isValidPan('AAACS1234A')).toBe(true);
    expect(isValidPan('BAD123')).toBe(false);
    expect(isValidCin('L17110MH1973PLC019786')).toBe(true);
    expect(isValidCin('U72900DL2020PTC123456')).toBe(true);
    expect(isValidCin('12345')).toBe(false);
  });

  it('requires at least one non-blank barcode when creating a product', () => {
    expect(
      CreateProductSchema.safeParse({
        name: 'Classic T-Shirt',
        sku: 'TEE-001',
        sellingPriceMinor: 59900,
      }).success,
    ).toBe(false);

    expect(
      CreateProductSchema.safeParse({
        name: 'Classic T-Shirt',
        sku: 'TEE-001',
        sellingPriceMinor: 59900,
        barcodes: ['   '],
      }).success,
    ).toBe(false);

    const corporateValid = CreateProductSchema.safeParse({
      name: 'USA Originals Bath Towel',
      productCode: 'T161',
      sku: 'T161-BT-L',
      categoryName: 'Towel',
      subCategory: 'Bath Towel',
      collection: 'USA Originals',
      seasonality: 'Summer',
      gender: 'Unisex',
      size: 'L',
      purchasePriceMinor: 28099,
      mrpMinor: 79900,
      sellingPriceMinor: 79900,
      gstRatePercent: 5,
      barcodes: ['8901234567890'],
    });
    expect(corporateValid.success).toBe(true);
  });

  it('renders brand, store, and company details cleanly across thermal, A4, and text invoice copies', () => {
    const payload = {
      copyLabel: 'DUPLICATE INVOICE COPY',
      companyName: 'Apex Retail Enterprises',
      legalName: 'Apex Retail Enterprises Pvt. Ltd.',
      gstin: '27AAACS1234A1Z5',
      pan: 'AAACS1234A',
      cin: 'U72900DL2020PTC123456',
      companyAddress: '101 MG Road, Mumbai, Maharashtra 400001, India',
      companyPhone: '+91-22-40001111',
      companyEmail: 'care@apexretail.in',
      companyWebsite: 'https://apexretail.in',
      storeName: 'Phoenix Flagship Store',
      storeCode: 'STR-001',
      storeAddress: 'Lower Parel, Mumbai',
      storePhone: '+91-22-40002222',
      storeGstin: '27AAACS1234A2Z4',
      customerName: 'Riya Verma',
      customerPhone: '+919876543210',
      invoiceNo: 'INV/STR-001/26-27/0042',
      createdAt: '2026-12-11 19:15:00',
      items: [
        {
          name: 'USA Originals Bath Towel',
          brandName: 'USA Originals',
          sku: 'T161-BT-L',
          hsn: '6302',
          size: 'L',
          qty: 2,
          unitPriceMajor: '799.00',
          discountMajor: '0.00',
          taxMajor: '76.10',
          lineTotalMajor: '1598.00',
        },
      ],
      subtotalMajor: '1521.90',
      discountMajor: '0.00',
      cgstMajor: '38.05',
      sgstMajor: '38.05',
      igstMajor: '0.00',
      roundOffMajor: '0.00',
      grandTotalMajor: '1598.00',
      payments: [{ method: 'upi (razorpay)', amountMajor: '1598.00' }],
      footerNote: 'Thank you for shopping with Apex Retail!',
      termsAndConditions: 'Exchange allowed within 7 days with original tag.',
    };

    const html80 = buildPrintableInvoiceHtml(payload, '80mm');
    const htmlA4 = buildPrintableInvoiceHtml(payload, 'A4');
    const txt = formatReceiptText(payload);

    for (const rendered of [html80, htmlA4, txt]) {
      expect(rendered).toContain('DUPLICATE INVOICE COPY');
      expect(rendered).toContain('Apex Retail Enterprises');
      expect(rendered).toContain('Apex Retail Enterprises Pvt. Ltd.');
      expect(rendered).toContain('27AAACS1234A1Z5');
      expect(rendered).toContain('AAACS1234A');
      expect(rendered).toContain('U72900DL2020PTC123456');
      expect(rendered).toContain('Phoenix Flagship Store');
      expect(rendered).toContain('STR-001');
      expect(rendered).toContain('Lower Parel, Mumbai');
      expect(rendered).toContain('USA Originals');
      expect(rendered).toContain('USA Originals Bath Towel');
      expect(rendered).toContain('Thank you for shopping with Apex Retail!');
    }
  });

  it('validates corporate employee onboarding KYC numbers, photos, signature, qualification, DOB, and address', () => {
    expect(normalizeAadhaar('1234 5678 9012')).toBe('123456789012');
    expect(isValidAadhaar('1234 5678 9012')).toBe(true);
    expect(isValidAadhaar('123456')).toBe(false);
    expect(formatAadhaarMasked('123456789012')).toBe('XXXX-XXXX-9012');
    expect(isValidIfsc('HDFC0001234')).toBe(true);
    expect(isValidIfsc('BAD-IFSC')).toBe(false);

    const samplePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const validInvite = InviteEmployeeSchema.safeParse({
      email: 'arjun.mehta@apexretail.in',
      name: 'Arjun Mehta',
      employeeCode: 'EMP-108',
      designation: 'Store Manager',
      phone: '+919820011223',
      roleIds: ['11111111-1111-4111-8111-111111111111'],
      locationIds: ['22222222-2222-4222-8222-222222222222'],
      profile: {
        department: 'Retail Operations',
        dateOfJoining: '2026-04-01',
        employmentType: 'full_time',
        dateOfBirth: '1994-08-15',
        gender: 'male',
        bloodGroup: 'B+',
        maritalStatus: 'married',
        fatherOrGuardianName: 'Rajesh Mehta',
        qualification: 'Graduate (B.A / B.Com / B.Sc / B.Tech)',
        specialization: 'B.Com (Accounting & Finance)',
        passingYear: '2015',
        address: '42 Linking Road, Bandra West',
        city: 'Mumbai',
        stateName: 'Maharashtra',
        pincode: '400050',
        permanentAddress: '42 Linking Road, Bandra West, Mumbai 400050',
        aadhaarNumber: '4567 8912 3456',
        aadhaarFrontPhotoUrl: samplePng,
        aadhaarBackPhotoUrl: samplePng,
        panNumber: 'ABCDE1234F',
        panPhotoUrl: samplePng,
        employeePhotoUrl: samplePng,
        signatureUrl: samplePng,
        bankName: 'HDFC Bank',
        bankAccountNumber: '50100234567890',
        ifscCode: 'HDFC0001234',
        uanNumber: '100987654321',
      },
    });
    expect(validInvite.success).toBe(true);

    const badAadhaarUpdate = UpdateEmployeeProfileSchema.safeParse({
      profile: { aadhaarNumber: '12345', panNumber: 'INVALID' },
    });
    expect(badAadhaarUpdate.success).toBe(false);
  });
});
