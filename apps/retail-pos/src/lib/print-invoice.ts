import { buildPrintableInvoiceHtml, type ReceiptPrintPayload } from '@multi-store-retail-erp/hardware';
import type { PrintPaperFormat } from '@multi-store-retail-erp/types';
import type { PosCompanyBranding } from '../types/pos';

export function formatCompanyFullAddress(branding?: PosCompanyBranding | null): string | undefined {
  if (!branding) return undefined;
  const parts = [
    branding.address,
    branding.city,
    branding.stateName,
    branding.pincode,
    branding.country,
  ].filter((v): v is string => Boolean(v && v.trim()));
  return parts.length > 0 ? parts.join(', ') : undefined;
}

export function openPrintableInvoiceWindow(
  payload: ReceiptPrintPayload,
  paperFormat: PrintPaperFormat,
): boolean {
  if (typeof window === 'undefined') return false;
  const html = buildPrintableInvoiceHtml(payload, paperFormat);
  const features = paperFormat === 'A4' ? 'width=900,height=920' : 'width=480,height=720';
  const win = window.open('', '_blank', features);
  if (!win) return false;
  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
  return true;
}
