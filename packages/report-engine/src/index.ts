import {
  getFinancialYearBounds,
  isDateInFinancialYear,
  type FinancialYearBounds,
} from '@multi-store-retail-erp/utils';

export interface ReportFilter {
  tenantId?: string;
  companyId?: string;
  locationId?: string;
  employeeId?: string;
  fromDate?: string;
  toDate?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsv<T extends object>(
  rows: T[],
  columns?: Array<{ key: keyof T; label: string }>,
): string {
  if (rows.length === 0 && !columns?.length) return '';
  const cols =
    columns ??
    (Object.keys(rows[0] ?? {}) as Array<keyof T>).map((key) => ({
      key,
      label: String(key),
    }));

  const header = cols.map((c) => escapeCsvCell(c.label)).join(',');
  const body = rows.map((row) => cols.map((c) => escapeCsvCell(row[c.key])).join(','));
  return [header, ...body].join('\r\n');
}

export function toExcelTsv<T extends object>(
  rows: T[],
  columns?: Array<{ key: keyof T; label: string }>,
): string {
  if (rows.length === 0 && !columns?.length) return '';
  const cols =
    columns ??
    (Object.keys(rows[0] ?? {}) as Array<keyof T>).map((key) => ({
      key,
      label: String(key),
    }));
  const sanitize = (v: unknown) =>
    String(v ?? '')
      .replace(/\t/g, ' ')
      .replace(/\r?\n/g, ' ');
  const header = cols.map((c) => sanitize(c.label)).join('\t');
  const body = rows.map((row) => cols.map((c) => sanitize(row[c.key])).join('\t'));
  return [header, ...body].join('\r\n');
}

export function buildPrintableReportHtml(title: string, columns: string[], rows: string[][]): string {
  const escapeHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const th = columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
  const trs = rows
    .map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
    .join('');

  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>body{font-family:Inter,system-ui,sans-serif;padding:24px;color:#0F172A}
h1{font-size:18px;margin-bottom:12px}table{width:100%;border-collapse:collapse;font-size:12px}
th,td{border:1px solid #E2E8F0;padding:6px 8px;text-align:left}th{background:#F8FAFC}</style>
</head><body><h1>${escapeHtml(title)}</h1><table><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table></body></html>`;
}

export function getActiveFinancialYearReportPeriod(
  fyStartYear?: number,
): FinancialYearBounds {
  return fyStartYear !== undefined
    ? getFinancialYearBounds(fyStartYear, 4)
    : getFinancialYearBounds(new Date(), 4);
}

export function filterRecordsByFinancialYear<T extends Record<string, unknown>>(
  rows: T[],
  dateField: keyof T,
  fyStartYear: number,
): T[] {
  return rows.filter((row) => {
    const raw = row[dateField];
    if (typeof raw !== 'string' || !raw) return false;
    return isDateInFinancialYear(raw, fyStartYear, 4);
  });
}

function escapePdfText(input: string): string {
  // Normalize to printable ASCII and escape PDF string delimiters
  const ascii = input.replace(/[^\x20-\x7E]/g, '?');
  return ascii.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function formatTableLine(cells: string[], colWidths: number[]): string {
  return cells
    .map((cell, idx) => {
      const w = colWidths[idx] ?? 12;
      const clean = cell.replace(/\r?\n/g, ' ').trim();
      const clipped = clean.length > w ? `${clean.slice(0, Math.max(1, w - 1))}~` : clean;
      return clipped.padEnd(w, ' ');
    })
    .join(' | ');
}

/**
 * Generates a valid multi-page PDF-1.4 document bytes (A4 Landscape, monospace table)
 * with zero external runtime dependencies for browser & serverless report exports.
 */
export function toPdfBytes(title: string, columns: string[], rows: string[][]): Uint8Array {
  const safeCols = columns.length > 0 ? columns : ['Report'];
  const maxCols = Math.min(safeCols.length, 9);
  const visibleCols = safeCols.slice(0, maxCols);
  const usableChars = 122;
  const baseColW = Math.max(8, Math.floor((usableChars - (maxCols - 1) * 3) / maxCols));
  const colWidths = visibleCols.map(() => baseColW);

  const headerLine = formatTableLine(visibleCols, colWidths);
  const sepLine = '-'.repeat(Math.min(usableChars, headerLine.length));
  const bodyLines =
    rows.length > 0
      ? rows.map((r) => formatTableLine(visibleCols.map((_, i) => String(r[i] ?? '')), colWidths))
      : ['(No rows available for the selected filters)'];

  const linesPerPage = 40;
  const pages: string[][] = [];
  for (let i = 0; i < bodyLines.length; i += linesPerPage) {
    pages.push(bodyLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push([]);

  // Object layout:
  // 1: Catalog, 2: Pages, 3: Font (Courier), 4: FontBold (Courier-Bold),
  // then per page: Page obj + Content stream obj
  const objects: string[] = [];
  const pageCount = pages.length;
  const pageObjNums: number[] = [];

  for (let p = 0; p < pageCount; p += 1) {
    const pageObjNum = 5 + p * 2;
    pageObjNums.push(pageObjNum);
  }

  objects[1] = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageCount} >>\nendobj\n`;
  objects[3] = '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n';
  objects[4] = '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>\nendobj\n';

  const generatedAt = new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC';

  for (let p = 0; p < pageCount; p += 1) {
    const pageObjNum = 5 + p * 2;
    const contentObjNum = pageObjNum + 1;

    const cmds: string[] = ['BT'];
    // Title
    cmds.push('/F2 12 Tf');
    cmds.push(`36 560 Td (${escapePdfText(title)}) Tj`);
    // Subtitle
    cmds.push('/F1 8 Tf');
    cmds.push(`0 -14 Td (${escapePdfText(`Generated: ${generatedAt}   |   Page ${p + 1} of ${pageCount}   |   Rows: ${rows.length}`)}) Tj`);
    // Table Header
    cmds.push('/F2 8 Tf');
    cmds.push(`0 -18 Td (${escapePdfText(headerLine)}) Tj`);
    cmds.push('/F1 8 Tf');
    cmds.push(`0 -10 Td (${escapePdfText(sepLine)}) Tj`);

    for (const line of pages[p]) {
      cmds.push(`0 -11 Td (${escapePdfText(line)}) Tj`);
    }
    cmds.push('ET');
    const stream = cmds.join('\n');

    objects[pageObjNum] = `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`;
    objects[contentObjNum] = `${contentObjNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`;
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = pdf.length;
    pdf += objects[id];
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length}\n`;
  pdf += '0000000000 65535 f \n';
  for (let id = 1; id < objects.length; id += 1) {
    pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}

export function rowsToPdfBytes<T extends object>(
  title: string,
  rows: T[],
  columns?: Array<{ key: keyof T; label: string }>,
): Uint8Array {
  const cols =
    columns ??
    (rows.length > 0
      ? (Object.keys(rows[0] ?? {}) as Array<keyof T>).map((key) => ({
          key,
          label: String(key),
        }))
      : []);
  const headers = cols.map((c) => c.label);
  const matrix = rows.map((row) =>
    cols.map((c) => {
      const val = row[c.key];
      return val === null || val === undefined ? '' : String(val);
    }),
  );
  return toPdfBytes(title, headers, matrix);
}
