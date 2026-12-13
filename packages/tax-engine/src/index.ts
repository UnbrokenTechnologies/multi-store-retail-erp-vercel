import type { GstBreakdown } from '@multi-store-retail-erp/types';
import { assertSafeIntegerMinor, getFinancialYearLabel } from '@multi-store-retail-erp/utils';

export const INDIAN_GST_SLABS = [0, 0.25, 3, 5, 12, 18, 28] as const;

export interface GstCalculationParams {
  amountMinor: number;
  ratePercent: number;
  taxInclusive: boolean;
  isInterstate: boolean;
  exempt?: boolean;
}

export interface HsnTaxSummaryRow {
  hsn: string;
  ratePercent: number;
  taxableMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  totalTaxMinor: number;
}

export function isInterstateSupply(
  sellerStateCode: string,
  placeOfSupplyStateCode?: string | null,
): boolean {
  const seller = sellerStateCode.trim().toUpperCase();
  const pos = (placeOfSupplyStateCode || sellerStateCode).trim().toUpperCase();
  return pos !== seller;
}

export function calculateGstBreakdown(params: GstCalculationParams): GstBreakdown {
  assertSafeIntegerMinor(params.amountMinor, 'amountMinor');
  if (params.ratePercent < 0 || params.ratePercent > 100) {
    throw new Error('GST ratePercent must be between 0 and 100');
  }

  let taxableMinor: number;
  let totalTaxMinor: number;

  if (params.exempt || params.ratePercent === 0 || params.amountMinor === 0) {
    taxableMinor = params.amountMinor;
    totalTaxMinor = 0;
  } else if (params.taxInclusive) {
    taxableMinor = Math.round((params.amountMinor * 100) / (100 + params.ratePercent));
    totalTaxMinor = params.amountMinor - taxableMinor;
  } else {
    taxableMinor = params.amountMinor;
    totalTaxMinor = Math.round((params.amountMinor * params.ratePercent) / 100);
  }

  let cgstMinor = 0;
  let sgstMinor = 0;
  let igstMinor = 0;

  if (params.isInterstate) {
    igstMinor = totalTaxMinor;
  } else {
    cgstMinor = Math.floor(totalTaxMinor / 2);
    sgstMinor = totalTaxMinor - cgstMinor;
  }

  return {
    taxableMinor,
    cgstMinor,
    sgstMinor,
    igstMinor,
    totalTaxMinor,
    isInterstate: params.isInterstate,
    ratePercent: params.exempt ? 0 : params.ratePercent,
  };
}

export function summarizeTaxByHsn(
  lines: Array<{ hsn?: string | null; gst: GstBreakdown }>,
): HsnTaxSummaryRow[] {
  const grouped = new Map<string, HsnTaxSummaryRow>();
  for (const line of lines) {
    const hsn = (line.hsn || 'UNSPECIFIED').trim();
    const key = `${hsn}:${line.gst.ratePercent}`;
    const existing = grouped.get(key) ?? {
      hsn,
      ratePercent: line.gst.ratePercent,
      taxableMinor: 0,
      cgstMinor: 0,
      sgstMinor: 0,
      igstMinor: 0,
      totalTaxMinor: 0,
    };
    existing.taxableMinor += line.gst.taxableMinor;
    existing.cgstMinor += line.gst.cgstMinor;
    existing.sgstMinor += line.gst.sgstMinor;
    existing.igstMinor += line.gst.igstMinor;
    existing.totalTaxMinor += line.gst.totalTaxMinor;
    grouped.set(key, existing);
  }
  return Array.from(grouped.values()).sort((a, b) => a.hsn.localeCompare(b.hsn));
}

export function formatFinancialYearInvoiceNo(params: {
  prefix: string;
  storeCode: string;
  registerCode: string;
  sequenceNumber: number;
  date?: Date;
  fyStartMonth?: number;
}): string {
  const fy = getFinancialYearLabel(params.date ?? new Date(), params.fyStartMonth ?? 4);
  const seq = String(params.sequenceNumber).padStart(6, '0');
  return `${params.prefix}/${fy}/${params.storeCode}/${params.registerCode}/${seq}`;
}
