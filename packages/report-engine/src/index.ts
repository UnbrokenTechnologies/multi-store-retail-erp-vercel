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
