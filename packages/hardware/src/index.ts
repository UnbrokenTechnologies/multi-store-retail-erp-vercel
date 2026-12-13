import type { PrintPaperFormat } from '@multi-store-retail-erp/types';

export interface ReceiptPrintPayload {
  copyLabel?: string | null;
  companyName: string;
  legalName?: string | null;
  logoUrl?: string | null;
  gstin?: string | null;
  pan?: string | null;
  cin?: string | null;
  companyAddress?: string | null;
  companyPhone?: string | null;
  companyEmail?: string | null;
  companyWebsite?: string | null;
  storeName: string;
  storeCode?: string | null;
  storeAddress?: string | null;
  storePhone?: string | null;
  storeGstin?: string | null;
  invoiceNo: string;
  createdAt: string;
  customerName?: string | null;
  customerPhone?: string | null;
  customerGstin?: string | null;
  items: Array<{
    name: string;
    sku: string;
    brandName?: string | null;
    size?: string | null;
    hsn?: string | null;
    qty: number;
    unitPriceMajor: string;
    discountMajor: string;
    taxMajor: string;
    lineTotalMajor: string;
  }>;
  subtotalMajor: string;
  discountMajor: string;
  cgstMajor: string;
  sgstMajor: string;
  igstMajor: string;
  roundOffMajor: string;
  grandTotalMajor: string;
  payments: Array<{ method: string; amountMajor: string }>;
  footerNote?: string | null;
  termsAndConditions?: string | null;
}

export interface HardwareDeviceCapability {
  type: 'thermal_printer' | 'barcode_scanner' | 'cash_drawer' | 'weighing_scale' | 'edc_terminal';
  transport: 'USB' | 'Serial' | 'HID' | 'TCP';
  requiresPhysicalDeviceTesting: boolean;
  notes: string;
}

export const HARDWARE_CAPABILITIES: HardwareDeviceCapability[] = [
  {
    type: 'thermal_printer',
    transport: 'USB',
    requiresPhysicalDeviceTesting: true,
    notes: 'ESC/POS 58mm & 80mm byte commands generated; physical USB/Serial spooling requires attached thermal printer.',
  },
  {
    type: 'barcode_scanner',
    transport: 'HID',
    requiresPhysicalDeviceTesting: true,
    notes: 'Keyboard-wedge USB HID scanner supported in POS & Stock Audit; physical scanner timing testable with device.',
  },
  {
    type: 'cash_drawer',
    transport: 'Serial',
    requiresPhysicalDeviceTesting: true,
    notes: 'RJ11/RJ12 kick pulse via ESC/POS printer drawer command (ESC p 0 25 250).',
  },
  {
    type: 'weighing_scale',
    transport: 'Serial',
    requiresPhysicalDeviceTesting: true,
    notes: 'RS-232 serial weight frame parser stubbed; requires vendor-specific baud/protocol verification on site.',
  },
  {
    type: 'edc_terminal',
    transport: 'TCP',
    requiresPhysicalDeviceTesting: true,
    notes: 'Pine Labs / Worldline / Paytm / Razorpay / BharatPe EDC adapter protocol; physical terminal pairing required for LIVE mode.',
  },
];

export function buildCashDrawerKickCommand(): Uint8Array {
  // Standard ESC/POS command: ESC p m t1 t2
  return new Uint8Array([0x1b, 0x70, 0x00, 0x19, 0xfa]);
}

export function formatReceiptText(payload: ReceiptPrintPayload, width: 32 | 48 = 48): string {
  const hr = '-'.repeat(width);
  const center = (text: string) => {
    const trimmed = text.slice(0, width);
    const pad = Math.max(0, Math.floor((width - trimmed.length) / 2));
    return ' '.repeat(pad) + trimmed;
  };
  const storeHeader = payload.storeCode
    ? `${payload.storeName} (${payload.storeCode})`
    : payload.storeName;

  const lines: string[] = [
    ...(payload.copyLabel ? [center(payload.copyLabel)] : []),
    center(payload.companyName),
    ...(payload.legalName && payload.legalName !== payload.companyName
      ? [center(payload.legalName)]
      : []),
    ...(payload.companyAddress ? [center(payload.companyAddress)] : []),
    ...(payload.gstin ? [center(`Company GSTIN: ${payload.gstin}`)] : []),
    ...(payload.pan ? [center(`PAN: ${payload.pan}`)] : []),
    ...(payload.cin ? [center(`CIN: ${payload.cin}`)] : []),
    ...(payload.companyPhone ? [center(`Tel: ${payload.companyPhone}`)] : []),
    center(`Store: ${storeHeader}`),
    ...(payload.storeAddress ? [center(payload.storeAddress)] : []),
    ...(payload.storePhone ? [center(`Store Tel: ${payload.storePhone}`)] : []),
    ...(payload.storeGstin ? [center(`Store GSTIN: ${payload.storeGstin}`)] : []),
    hr,
    `Inv: ${payload.invoiceNo}`,
    `Date: ${payload.createdAt}`,
    ...(payload.customerName ? [`Customer: ${payload.customerName}`] : []),
    ...(payload.customerPhone ? [`Phone: ${payload.customerPhone}`] : []),
    ...(payload.customerGstin ? [`Customer GSTIN: ${payload.customerGstin}`] : []),
    hr,
  ];

  for (const item of payload.items) {
    const brandTag = item.brandName ? `[${item.brandName}] ` : '';
    const sizeTag = item.size ? ` · Sz ${item.size}` : '';
    lines.push(`${brandTag}${item.name} (${item.sku}${sizeTag})`);
    lines.push(`  ${item.qty} x ${item.unitPriceMajor} = ${item.lineTotalMajor}`);
  }

  lines.push(
    hr,
    `Subtotal:    ${payload.subtotalMajor}`,
    `Discount:    ${payload.discountMajor}`,
    `CGST:        ${payload.cgstMajor}`,
    `SGST:        ${payload.sgstMajor}`,
    `IGST:        ${payload.igstMajor}`,
    `Round Off:   ${payload.roundOffMajor}`,
    `GRAND TOTAL: ${payload.grandTotalMajor}`,
    hr,
    ...payload.payments.map((p) => `Paid (${p.method}): ${p.amountMajor}`),
    hr,
    center(payload.footerNote || 'Thank you for shopping with us!'),
  );
  return lines.join('\n');
}

export function buildPrintableInvoiceHtml(
  payload: ReceiptPrintPayload,
  format: PrintPaperFormat,
): string {
  const esc = (v: string) =>
    v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const maxWidth = format === '58mm' ? '58mm' : format === '80mm' ? '80mm' : '210mm';
  const companyGstin = payload.gstin || payload.storeGstin;
  const storeTitle = payload.storeCode
    ? `${payload.storeName} (${payload.storeCode})`
    : payload.storeName;

  return `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${esc(payload.invoiceNo)}</title>
<style>
  @page { size: ${format === 'A4' ? 'A4' : `${maxWidth} auto`}; margin: ${format === 'A4' ? '12mm' : '3mm'}; }
  body { font-family: ${format === 'A4' ? 'Inter,system-ui,sans-serif' : 'monospace'}; width: ${maxWidth}; margin: 0 auto; font-size: ${format === '58mm' ? '10.5px' : '12px'}; color: #0F172A; line-height: 1.4; }
  .center { text-align: center; }
  .muted { color: #475569; font-size: 0.9em; }
  .copy-badge { display: inline-block; border: 1px solid #0F172A; padding: 1px 6px; font-size: 10px; font-weight: 700; letter-spacing: 0.05em; margin-bottom: 4px; }
  .logo { max-height: ${format === 'A4' ? '48px' : '34px'}; max-width: 140px; object-fit: contain; margin: 0 auto 4px auto; display: block; }
  .section-box { border-top: 1px dashed #CBD5E1; border-bottom: 1px dashed #CBD5E1; padding: 5px 0; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0; }
  th, td { border-bottom: 1px dashed #CBD5E1; padding: 4px 2px; text-align: left; vertical-align: top; }
  .right { text-align: right; }
  .brand-tag { font-weight: 600; color: #1E293B; }
</style></head><body>
  <div class="center">
    ${payload.copyLabel ? `<div class="copy-badge">${esc(payload.copyLabel)}</div><br/>` : ''}
    ${payload.logoUrl ? `<img class="logo" src="${esc(payload.logoUrl)}" alt="${esc(payload.companyName)} logo" />` : ''}
    <strong style="font-size:1.1em">${esc(payload.companyName)}</strong>
    ${payload.legalName && payload.legalName !== payload.companyName ? `<div class="muted">${esc(payload.legalName)}</div>` : ''}
    ${payload.companyAddress ? `<div class="muted">${esc(payload.companyAddress)}</div>` : ''}
    ${companyGstin ? `<div>GSTIN: <strong>${esc(companyGstin)}</strong></div>` : ''}
    <div class="muted">
      ${[
        payload.pan ? `PAN: ${esc(payload.pan)}` : '',
        payload.cin ? `CIN: ${esc(payload.cin)}` : '',
      ]
        .filter(Boolean)
        .join(' | ')}
    </div>
    ${payload.companyPhone || payload.companyEmail ? `<div class="muted">${[payload.companyPhone ? `Ph: ${esc(payload.companyPhone)}` : '', payload.companyEmail ? esc(payload.companyEmail) : ''].filter(Boolean).join(' • ')}</div>` : ''}
    ${payload.companyWebsite ? `<div class="muted">${esc(payload.companyWebsite)}</div>` : ''}
  </div>

  <div class="section-box">
    <div><strong>Store:</strong> ${esc(storeTitle)}</div>
    ${payload.storeAddress ? `<div class="muted">${esc(payload.storeAddress)}</div>` : ''}
    ${payload.storePhone ? `<div class="muted">Store Tel: ${esc(payload.storePhone)}</div>` : ''}
    ${payload.storeGstin && payload.storeGstin !== companyGstin ? `<div class="muted">Store GSTIN: ${esc(payload.storeGstin)}</div>` : ''}
  </div>

  <div>
    <div>Invoice No: <strong>${esc(payload.invoiceNo)}</strong></div>
    <div>Date: ${esc(payload.createdAt)}</div>
    ${payload.customerName ? `<div>Customer: <strong>${esc(payload.customerName)}</strong>${payload.customerPhone ? ` (${esc(payload.customerPhone)})` : ''}</div>` : ''}
    ${payload.customerGstin ? `<div>Customer GSTIN: ${esc(payload.customerGstin)}</div>` : ''}
  </div>

  <table><thead><tr><th>Brand &amp; Item</th><th class="right">Qty</th><th class="right">Rate</th><th class="right">Total</th></tr></thead>
  <tbody>
    ${payload.items
      .map((i) => {
        const meta = [
          i.sku,
          i.size ? `Size: ${i.size}` : '',
          i.hsn ? `HSN: ${i.hsn}` : '',
        ]
          .filter(Boolean)
          .map(esc)
          .join(' • ');
        return `<tr>
          <td>
            ${i.brandName ? `<span class="brand-tag">[${esc(i.brandName)}]</span> ` : ''}${esc(i.name)}
            <br/><small class="muted">${meta}</small>
          </td>
          <td class="right">${i.qty}</td>
          <td class="right">${esc(i.unitPriceMajor)}</td>
          <td class="right">${esc(i.lineTotalMajor)}</td>
        </tr>`;
      })
      .join('')}
  </tbody></table>

  <table>
    <tr><td>Subtotal</td><td class="right">${esc(payload.subtotalMajor)}</td></tr>
    <tr><td>Discount</td><td class="right">${esc(payload.discountMajor)}</td></tr>
    <tr><td>CGST</td><td class="right">${esc(payload.cgstMajor)}</td></tr>
    <tr><td>SGST</td><td class="right">${esc(payload.sgstMajor)}</td></tr>
    <tr><td>IGST</td><td class="right">${esc(payload.igstMajor)}</td></tr>
    <tr><td>Round Off</td><td class="right">${esc(payload.roundOffMajor)}</td></tr>
    <tr><td><strong>Grand Total</strong></td><td class="right"><strong>${esc(payload.grandTotalMajor)}</strong></td></tr>
  </table>

  <div><strong>Payments:</strong> ${payload.payments.map((p) => `${esc(p.method.toUpperCase())}: ${esc(p.amountMajor)}`).join(' | ')}</div>
  <div class="center muted" style="margin-top:8px;border-top:1px dashed #CBD5E1;padding-top:6px;">
    <div>${esc(payload.footerNote || 'Thank you for shopping with us!')}</div>
    ${payload.termsAndConditions ? `<div style="font-size:0.85em;margin-top:2px;">${esc(payload.termsAndConditions)}</div>` : ''}
  </div>
</body></html>`;
}
