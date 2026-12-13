import { buildPrintableReportHtml, rowsToPdfBytes, toCsv, toExcelTsv } from '@multi-store-retail-erp/report-engine';

function triggerDownload(content: BlobPart, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function downloadReportCsv<T extends object>(rows: T[], filename: string) {
  triggerDownload(toCsv(rows), `${filename}.csv`, 'text/csv;charset=utf-8');
}

export function downloadReportExcel<T extends object>(rows: T[], filename: string) {
  triggerDownload(
    toExcelTsv(rows),
    `${filename}.xls`,
    'application/vnd.ms-excel;charset=utf-8',
  );
}

export function downloadReportPdf<T extends object>(title: string, rows: T[], filename: string) {
  const bytes = rowsToPdfBytes(title, rows);
  triggerDownload(new Uint8Array(bytes).buffer, `${filename}.pdf`, 'application/pdf');
}

export function printReportRows<T extends object>(title: string, rows: T[]) {
  const keys = rows.length > 0 ? Object.keys(rows[0] ?? {}) : [];
  const formattedRows = rows.map((row) =>
    keys.map((k) => {
      const v = (row as Record<string, unknown>)[k];
      return v === null || v === undefined ? '' : String(v);
    }),
  );
  const html = buildPrintableReportHtml(title, keys, formattedRows);
  const popup = window.open('', '_blank', 'width=980,height=720');
  if (!popup) return;
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  popup.print();
}