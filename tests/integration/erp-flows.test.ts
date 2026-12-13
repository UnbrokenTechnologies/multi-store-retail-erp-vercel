import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import {
  applyStockMovement,
  InsufficientStockError,
  type StockLedgerStore,
} from '../../packages/inventory-engine/src/index';
import { calculateInvoiceTotals } from '../../packages/billing-engine/src/index';
import {
  assertPaymentTransition,
  getPaymentProviderAdapter,
  validateHybridPayments,
} from '../../packages/payment-engine/src/index';
import {
  activateOrRenewMembership,
  evaluateMembershipDiscount,
  evaluatePromotions,
  type MembershipPlan,
} from '../../packages/promotion-engine/src/index';
import {
  assertOfflinePaymentAllowed,
  computeBackoffMs,
  detectStockConflict,
  isOfflineSessionValid,
} from '../../packages/sync-engine/src/index';

function createMemoryStock(): StockLedgerStore {
  const map = new Map<string, number>();
  const events = new Set<string>();
  return {
    hasEvent: (t, k) => events.has(`${t}:${k}`),
    getBalance: (t, l, v) => map.get(`${t}:${l}:${v}`) ?? 0,
    getReserved: () => 0,
    setBalance: (t, l, v, q) => {
      map.set(`${t}:${l}:${v}`, q);
    },
    appendMovement: (i) => {
      events.add(`${i.tenantId}:${i.eventKey}`);
    },
  };
}

describe('Enterprise ERP Integration Flows', () => {
  it('handles stock inward, transfer, outward, and concurrent deduction safely', () => {
    const store = createMemoryStock();
    applyStockMovement(store, {
      tenantId: 't1',
      locationId: 'wh1',
      variantId: 'sku1',
      quantityDelta: 50,
      eventKey: 'inw-1',
      reason: 'inward',
    });

    // Transfer 20 from wh1 to store1
    applyStockMovement(store, {
      tenantId: 't1',
      locationId: 'wh1',
      variantId: 'sku1',
      quantityDelta: -20,
      eventKey: 'trf-out-1',
      reason: 'transfer_out',
    });
    applyStockMovement(store, {
      tenantId: 't1',
      locationId: 'store1',
      variantId: 'sku1',
      quantityDelta: 20,
      eventKey: 'trf-in-1',
      reason: 'transfer_in',
    });

    expect(store.getBalance('t1', 'wh1', 'sku1')).toBe(30);
    expect(store.getBalance('t1', 'store1', 'sku1')).toBe(20);

    // Simulate two cashiers billing 12 units each concurrently on store1 (only 20 available)
    const first = applyStockMovement(store, {
      tenantId: 't1',
      locationId: 'store1',
      variantId: 'sku1',
      quantityDelta: -12,
      eventKey: 'pos-1',
      reason: 'sale',
    });
    expect(first.newQuantity).toBe(8);

    expect(() =>
      applyStockMovement(store, {
        tenantId: 't1',
        locationId: 'store1',
        variantId: 'sku1',
        quantityDelta: -12,
        eventKey: 'pos-2',
        reason: 'sale',
      }),
    ).toThrow(InsufficientStockError);
  });

  it('validates BOGO, BxGy, stacking, and cart rounding in billing', () => {
    const promo = evaluatePromotions(
      [
        {
          id: 'bogo-1',
          name: 'BOGO Shirts',
          kind: 'bogo',
          active: true,
          priority: 1,
          stackable: true,
          productIds: ['prod-shirt'],
        },
        {
          id: 'min-cart',
          name: 'Extra 10% over 1000',
          kind: 'min_cart_value',
          active: true,
          priority: 2,
          stackable: true,
          minCartMinor: 100000,
          percentOff: 10,
        },
      ],
      {
        locationId: 'store1',
        items: [{ variantId: 'v-shirt', productId: 'prod-shirt', quantity: 2, unitPriceMinor: 150000 }],
      },
    );

    expect(promo.totalDiscountMinor).toBe(165000); // 150000 BOGO + 15000 (10% of remaining 150000)

    const inv = calculateInvoiceTotals({
      invoiceType: 'B2C',
      sellerStateCode: '27',
      placeOfSupplyStateCode: '27',
      enableRoundOff: true,
      lines: [
        {
          variantId: 'v-shirt',
          sku: 'SHIRT-1',
          name: 'Cotton Shirt',
          quantity: 2,
          unitPriceMinor: 150000,
          taxRatePercent: 12,
          taxInclusive: true,
          discountMinor: promo.lineDiscountsMinor['v-shirt'] ?? 0,
        },
      ],
    });
    expect(inv.grandTotalMinor).toBe(135000);
  });

  it('enforces payment state machine, partial payments, dynamic UPI QR, EDC mock, and webhooks', async () => {
    assertPaymentTransition('draft', 'pending');
    assertPaymentTransition('pending', 'partially_paid');
    assertPaymentTransition('partially_paid', 'paid');
    expect(() => assertPaymentTransition('refunded', 'paid')).toThrow();

    const partial = validateHybridPayments(
      [{ method: 'cash', amountMinor: 20000, confirmed: true }],
      50000,
      { allowPartial: true },
    );
    expect(partial.invoicePaid).toBe(false);
    expect(partial.remainingMinor).toBe(30000);
    expect(partial.status).toBe('partially_paid');

    const adapter = getPaymentProviderAdapter('razorpay');
    const qr = await adapter.createDynamicUpiQr({
      orderId: 'ord-1',
      amountMinor: 30000,
      mode: 'MOCK',
    });
    expect(qr.qrPayload).toContain('am=300.00');

    const edc = await adapter.chargeEdcTerminal({
      terminalRef: 'TERM-01',
      registerId: 'REG-01',
      provider: 'razorpay',
      amountMinor: 30000,
      idempotencyKey: 'idem-edc-1',
      mode: 'MOCK',
      scenario: 'success',
    });
    expect(edc.authorized).toBe(true);

    const body = JSON.stringify({ eventRef: 'evt-1', status: 'paid' });
    const sig = createHmac('sha256', 'secret123').update(body).digest('hex');
    expect(adapter.verifyWebhookSignature(body, sig, 'secret123')).toBe(true);
    expect(adapter.verifyWebhookSignature(body, 'bad-sig', 'secret123')).toBe(false);
  });

  it('enforces offline cash-only rule, bounded session expiry, backoff, and stock conflict detection', () => {
    expect(() => assertOfflinePaymentAllowed(['cash'])).not.toThrow();
    expect(() => assertOfflinePaymentAllowed(['cash', 'upi'])).toThrow();

    expect(
      isOfflineSessionValid(
        {
          deviceId: 'dev-1',
          employeeId: 'emp-1',
          tenantId: 't1',
          locationId: 'loc-1',
          issuedAt: 1000,
          expiresAt: 5000,
        },
        3000,
      ),
    ).toBe(true);
    expect(
      isOfflineSessionValid(
        {
          deviceId: 'dev-1',
          employeeId: 'emp-1',
          tenantId: 't1',
          locationId: 'loc-1',
          issuedAt: 1000,
          expiresAt: 5000,
        },
        6000,
      ),
    ).toBe(false);

    expect(computeBackoffMs(0)).toBe(1000);
    expect(computeBackoffMs(3)).toBe(8000);

    const conflict = detectStockConflict({ centralAvailableQty: 2, offlineDeductedQty: 5 });
    expect(conflict.hasConflict).toBe(true);
  });

  it('enforces chargeable 1-year customer membership, next-purchase discount, expiry, and paid renewal', () => {
    const plan: MembershipPlan = {
      id: 'plan-gold-1yr',
      name: 'Gold Annual Membership',
      feeMinor: 49900,
      discountPercent: 10,
      validityDays: 365,
      maxDiscountMinor: 50000,
      minCartMinor: 10000,
      active: true,
    };

    const enrolledAt = new Date('2026-06-01T10:00:00.000Z');
    const membership = activateOrRenewMembership({
      customerId: 'cust-1',
      plan,
      paymentMethod: 'upi',
      paidFeeMinor: 49900,
      invoiceId: 'inv-enroll-1',
      now: enrolledAt,
    });
    expect(membership.expiresAt).toBe('2027-06-01T10:00:00.000Z');
    expect(membership.lastChargedFeeMinor).toBe(49900);

    // Same checkout / enrollment invoice cannot apply the membership discount yet
    const blockedOnEnrollment = evaluateMembershipDiscount({
      membership,
      cartSubtotalMinor: 100000,
      currentInvoiceId: 'inv-enroll-1',
      now: enrolledAt,
    });
    expect(blockedOnEnrollment.eligible).toBe(false);

    // Next purchase within 1 year gets 10% discount into calculateInvoiceTotals
    const nextPurchase = evaluateMembershipDiscount({
      membership,
      cartSubtotalMinor: 100000,
      currentInvoiceId: 'inv-next-2',
      now: new Date('2026-07-01T10:00:00.000Z'),
    });
    expect(nextPurchase.eligible).toBe(true);
    expect(nextPurchase.discountMinor).toBe(10000);

    const calc = calculateInvoiceTotals({
      invoiceType: 'B2C',
      sellerStateCode: '27',
      placeOfSupplyStateCode: '27',
      cartDiscountMinor: nextPurchase.discountMinor,
      enableRoundOff: true,
      lines: [
        {
          variantId: 'var-1',
          sku: 'SKU-1',
          name: 'Retail Item',
          quantity: 1,
          unitPriceMinor: 100000,
          taxRatePercent: 18,
          taxInclusive: false,
        },
      ],
    });
    expect(calc.cartDiscountMinor).toBe(10000);
    expect(calc.grandTotalMinor).toBe(106200); // (1000 - 100) + 18% GST = 1062 INR

    // Expired after 1 year blocks discount until renewed with fee
    const expiredCheck = evaluateMembershipDiscount({
      membership,
      cartSubtotalMinor: 100000,
      currentInvoiceId: 'inv-expired-3',
      now: new Date('2027-06-02T10:00:00.000Z'),
    });
    expect(expiredCheck.eligible).toBe(false);

    const renewed = activateOrRenewMembership({
      existing: membership,
      customerId: 'cust-1',
      plan,
      paymentMethod: 'cash',
      paidFeeMinor: 49900,
      now: new Date('2027-06-02T10:00:00.000Z'),
    });
    expect(renewed.expiresAt).toBe('2028-06-02T10:00:00.000Z');
    expect(renewed.renewalCount).toBe(1);
    expect(
      evaluateMembershipDiscount({
        membership: renewed,
        cartSubtotalMinor: 100000,
        currentInvoiceId: 'inv-post-renew-4',
        now: new Date('2027-06-02T10:05:00.000Z'),
      }).eligible,
    ).toBe(true);
  });
});
