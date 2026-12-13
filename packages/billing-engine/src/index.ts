import { calculateGstBreakdown, isInterstateSupply, summarizeTaxByHsn, type HsnTaxSummaryRow } from '@multi-store-retail-erp/tax-engine';
import type { GstBreakdown, InvoiceType } from '@multi-store-retail-erp/types';
import { multiplyQuantityMinor, roundToNearestRupeeMinor } from '@multi-store-retail-erp/utils';

export { calculateGstBreakdown };

export interface BillingLineInput {
  variantId: string;
  sku: string;
  name: string;
  hsn?: string | null;
  quantity: number;
  unitPriceMinor: number;
  taxRatePercent: number;
  taxInclusive: boolean;
  discountMinor?: number;
  exempt?: boolean;
}

export interface CalculatedLineItem extends BillingLineInput {
  grossMinor: number;
  discountMinor: number;
  netAfterDiscountMinor: number;
  gst: GstBreakdown;
  lineTotalMinor: number;
}

export interface InvoiceCalculationInput {
  invoiceType: InvoiceType;
  sellerStateCode: string;
  placeOfSupplyStateCode?: string | null;
  cartDiscountMinor?: number;
  enableRoundOff?: boolean;
  lines: BillingLineInput[];
}

export interface CalculatedInvoice {
  invoiceType: InvoiceType;
  isInterstate: boolean;
  subtotalMinor: number;
  lineDiscountTotalMinor: number;
  cartDiscountMinor: number;
  taxableTotalMinor: number;
  cgstTotalMinor: number;
  sgstTotalMinor: number;
  igstTotalMinor: number;
  taxTotalMinor: number;
  roundOffMinor: number;
  grandTotalMinor: number;
  hsnSummary: HsnTaxSummaryRow[];
  lines: CalculatedLineItem[];
}

export function calculateInvoiceTotals(input: InvoiceCalculationInput): CalculatedInvoice {
  if (!input.lines.length) {
    throw new Error('Invoice must contain at least one line item');
  }

  const isInterstate = isInterstateSupply(input.sellerStateCode, input.placeOfSupplyStateCode);

  const preLines = input.lines.map((line) => {
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
      throw new Error(`Invalid quantity for SKU ${line.sku}`);
    }
    const grossMinor = multiplyQuantityMinor(line.quantity, line.unitPriceMinor);
    const discountMinor = Math.min(grossMinor, Math.max(0, line.discountMinor ?? 0));
    return {
      ...line,
      grossMinor,
      discountMinor,
      netAfterLineDiscount: grossMinor - discountMinor,
    };
  });

  const subtotalMinor = preLines.reduce((s, l) => s + l.grossMinor, 0);
  const lineDiscountTotalMinor = preLines.reduce((s, l) => s + l.discountMinor, 0);
  const netBeforeCartDiscount = preLines.reduce((s, l) => s + l.netAfterLineDiscount, 0);
  const cartDiscountMinor = Math.min(netBeforeCartDiscount, Math.max(0, input.cartDiscountMinor ?? 0));

  let distributedCartDiscount = 0;
  const lines: CalculatedLineItem[] = preLines.map((line, index) => {
    const proRataCartDiscount =
      netBeforeCartDiscount === 0
        ? 0
        : index === preLines.length - 1
          ? cartDiscountMinor - distributedCartDiscount
          : Math.round((cartDiscountMinor * line.netAfterLineDiscount) / netBeforeCartDiscount);

    distributedCartDiscount += proRataCartDiscount;
    const netAfterDiscountMinor = Math.max(0, line.netAfterLineDiscount - proRataCartDiscount);
    const gst = calculateGstBreakdown({
      amountMinor: netAfterDiscountMinor,
      ratePercent: line.taxRatePercent,
      taxInclusive: line.taxInclusive,
      isInterstate,
      exempt: line.exempt,
    });
    const lineTotalMinor = line.taxInclusive
      ? netAfterDiscountMinor
      : netAfterDiscountMinor + gst.totalTaxMinor;

    return {
      ...line,
      discountMinor: line.discountMinor + proRataCartDiscount,
      netAfterDiscountMinor,
      gst,
      lineTotalMinor,
    };
  });

  const taxableTotalMinor = lines.reduce((s, l) => s + l.gst.taxableMinor, 0);
  const cgstTotalMinor = lines.reduce((s, l) => s + l.gst.cgstMinor, 0);
  const sgstTotalMinor = lines.reduce((s, l) => s + l.gst.sgstMinor, 0);
  const igstTotalMinor = lines.reduce((s, l) => s + l.gst.igstMinor, 0);
  const taxTotalMinor = cgstTotalMinor + sgstTotalMinor + igstTotalMinor;
  const rawTotal = lines.reduce((s, l) => s + l.lineTotalMinor, 0);

  const { roundedMinor, roundOffMinor } = input.enableRoundOff
    ? roundToNearestRupeeMinor(rawTotal)
    : { roundedMinor: rawTotal, roundOffMinor: 0 };

  return {
    invoiceType: input.invoiceType,
    isInterstate,
    subtotalMinor,
    lineDiscountTotalMinor,
    cartDiscountMinor,
    taxableTotalMinor,
    cgstTotalMinor,
    sgstTotalMinor,
    igstTotalMinor,
    taxTotalMinor,
    roundOffMinor,
    grandTotalMinor: roundedMinor,
    hsnSummary: summarizeTaxByHsn(lines),
    lines,
  };
}

export function calculateExchangeSettlement(params: {
  returnedTotalMinor: number;
  replacementTotalMinor: number;
}): {
  settlementType: 'customer_pays' | 'store_credit_or_refund' | 'even';
  differenceMinor: number;
} {
  const diff = params.replacementTotalMinor - params.returnedTotalMinor;
  if (diff > 0) return { settlementType: 'customer_pays', differenceMinor: diff };
  if (diff < 0) return { settlementType: 'store_credit_or_refund', differenceMinor: Math.abs(diff) };
  return { settlementType: 'even', differenceMinor: 0 };
}
