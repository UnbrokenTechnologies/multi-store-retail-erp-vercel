/**
 * Exact integer minor-unit (paise) currency, GSTIN/PAN, financial year, and idempotency helpers.
 * All financial math uses safe integer paise to prevent floating-point drift.
 */

export function assertSafeIntegerMinor(value: number, label = 'amountMinor'): number {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a safe integer in minor units`);
  }
  return value;
}

export function toMinorUnits(majorAmount: number | string): number {
  const num = typeof majorAmount === 'string' ? Number(majorAmount) : majorAmount;
  if (!Number.isFinite(num)) {
    throw new Error('Invalid monetary amount');
  }
  return Math.round(num * 100);
}

export function formatInrFromMinor(amountMinor: number): string {
  const safe = Number.isFinite(amountMinor) ? amountMinor : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe / 100);
}

export function percentOfMinor(
  amountMinor: number,
  basisPointsOrPercent: number,
  isBasisPoints = false,
): number {
  assertSafeIntegerMinor(amountMinor, 'amountMinor');
  if (!Number.isFinite(basisPointsOrPercent) || basisPointsOrPercent < 0) {
    throw new Error('Invalid percentage');
  }
  const scale = isBasisPoints ? 10000 : 100;
  const scaledRate = isBasisPoints
    ? Math.round(basisPointsOrPercent)
    : Math.round(basisPointsOrPercent * 100);
  const divisor = isBasisPoints ? scale : 10000;
  return Math.round((amountMinor * scaledRate) / divisor);
}

export function multiplyQuantityMinor(quantity: number, unitMinor: number): number {
  assertSafeIntegerMinor(unitMinor, 'unitMinor');
  if (!Number.isFinite(quantity) || quantity < 0) {
    throw new Error('Invalid quantity');
  }
  const milliQty = Math.round(quantity * 1000);
  return Math.round((milliQty * unitMinor) / 1000);
}

export function roundToNearestRupeeMinor(amountMinor: number): {
  roundedMinor: number;
  roundOffMinor: number;
} {
  assertSafeIntegerMinor(amountMinor, 'amountMinor');
  const roundedMinor = Math.round(amountMinor / 100) * 100;
  return {
    roundedMinor,
    roundOffMinor: roundedMinor - amountMinor,
  };
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const CIN_REGEX = /^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/;
const AADHAAR_REGEX = /^\d{12}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function isValidGstin(gstin: string): boolean {
  return GSTIN_REGEX.test(gstin.trim().toUpperCase());
}

export function isValidPan(pan: string): boolean {
  return PAN_REGEX.test(pan.trim().toUpperCase());
}

export function isValidCin(cin: string): boolean {
  return CIN_REGEX.test(cin.trim().toUpperCase());
}

export function normalizeAadhaar(aadhaar: string): string {
  return aadhaar.replace(/[\s-]+/g, '').trim();
}

export function isValidAadhaar(aadhaar: string): boolean {
  return AADHAAR_REGEX.test(normalizeAadhaar(aadhaar));
}

export function formatAadhaarMasked(aadhaar?: string | null): string {
  if (!aadhaar) return '—';
  const norm = normalizeAadhaar(aadhaar);
  if (norm.length !== 12) return aadhaar;
  return `XXXX-XXXX-${norm.slice(-4)}`;
}

export function isValidIfsc(ifsc: string): boolean {
  return IFSC_REGEX.test(ifsc.trim().toUpperCase());
}

export function extractStateCodeFromGstin(gstin?: string | null): string | null {
  if (!gstin) return null;
  const normalized = gstin.trim().toUpperCase();
  if (!isValidGstin(normalized)) return null;
  return normalized.slice(0, 2);
}

export const DEFAULT_FINANCIAL_YEAR_START_MONTH = 4;

export interface FinancialYearBounds {
  fyStartYear: number;
  fyEndYear: number;
  shortLabel: string;
  label: string;
  startDate: string;
  endDate: string;
  startIso: string;
  endIso: string;
}

export interface FinancialYearMonth {
  year: number;
  month: number;
  ym: string;
  shortMonth: string;
  label: string;
}

const MONTH_SHORT_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function parseDateYearMonth(input: Date | string): { year: number; month: number; ymd: string } {
  if (typeof input === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
    if (match) {
      return {
        year: Number(match[1]),
        month: Number(match[2]),
        ymd: `${match[1]}-${match[2]}-${match[3]}`,
      };
    }
    const parsed = new Date(input);
    const y = parsed.getFullYear();
    const m = parsed.getMonth() + 1;
    const d = parsed.getDate();
    return {
      year: y,
      month: m,
      ymd: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    };
  }
  const y = input.getFullYear();
  const m = input.getMonth() + 1;
  const d = input.getDate();
  return {
    year: y,
    month: m,
    ymd: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
  };
}

/**
 * Resolves April–March Financial Year bounds (e.g. FY 2026-27 = 2026-04-01 to 2027-03-31).
 */
export function getFinancialYearBounds(
  input: Date | string | number = new Date(),
  startMonth = DEFAULT_FINANCIAL_YEAR_START_MONTH,
): FinancialYearBounds {
  let fyStartYear: number;
  if (typeof input === 'number') {
    fyStartYear = Math.trunc(input);
  } else {
    const { year, month } = parseDateYearMonth(input);
    fyStartYear = month >= startMonth ? year : year - 1;
  }

  const endMonth = startMonth === 1 ? 12 : startMonth - 1;
  const fyEndYear = startMonth === 1 ? fyStartYear : fyStartYear + 1;
  const lastDay = new Date(Date.UTC(fyEndYear, endMonth, 0)).getUTCDate();

  const startDate = `${fyStartYear}-${String(startMonth).padStart(2, '0')}-01`;
  const endDate = `${fyEndYear}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  const shortLabel = `${fyStartYear}-${String((fyStartYear + 1) % 100).padStart(2, '0')}`;

  return {
    fyStartYear,
    fyEndYear,
    shortLabel,
    label: `FY ${shortLabel}`,
    startDate,
    endDate,
    startIso: `${startDate}T00:00:00.000Z`,
    endIso: `${endDate}T23:59:59.999Z`,
  };
}

/**
 * Returns Indian Financial Year label (April-March by default), e.g., "2026-27".
 */
export function getFinancialYearLabel(
  date: Date | string = new Date(),
  startMonth = DEFAULT_FINANCIAL_YEAR_START_MONTH,
): string {
  return getFinancialYearBounds(date, startMonth).shortLabel;
}

/**
 * Returns the 12 ordered months (April -> March) for a Financial Year starting in `fyStartYear`.
 */
export function getFinancialYearMonths(
  fyStartYear: number,
  startMonth = DEFAULT_FINANCIAL_YEAR_START_MONTH,
): FinancialYearMonth[] {
  const months: FinancialYearMonth[] = [];
  for (let i = 0; i < 12; i += 1) {
    const rawMonth = startMonth + i;
    const month = rawMonth > 12 ? rawMonth - 12 : rawMonth;
    const year = rawMonth > 12 ? fyStartYear + 1 : fyStartYear;
    const shortMonth = MONTH_SHORT_NAMES[month - 1];
    months.push({
      year,
      month,
      ym: `${year}-${String(month).padStart(2, '0')}`,
      shortMonth,
      label: `${shortMonth} ${year}`,
    });
  }
  return months;
}

/**
 * Returns Indian Financial Year quarter (Q1 Apr-Jun, Q2 Jul-Sep, Q3 Oct-Dec, Q4 Jan-Mar).
 */
export function getFinancialYearQuarter(
  input: Date | string = new Date(),
  startMonth = DEFAULT_FINANCIAL_YEAR_START_MONTH,
): { quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4'; label: string } {
  const { month } = parseDateYearMonth(input);
  const offset = (month - startMonth + 12) % 12;
  const qIndex = Math.floor(offset / 3) + 1;
  const quarter = `Q${qIndex}` as 'Q1' | 'Q2' | 'Q3' | 'Q4';
  const labels: Record<'Q1' | 'Q2' | 'Q3' | 'Q4', string> = {
    Q1: 'Q1 (Apr–Jun)',
    Q2: 'Q2 (Jul–Sep)',
    Q3: 'Q3 (Oct–Dec)',
    Q4: 'Q4 (Jan–Mar)',
  };
  return { quarter, label: labels[quarter] };
}

export function isDateInFinancialYear(
  dateInput: Date | string,
  fyStartYear: number,
  startMonth = DEFAULT_FINANCIAL_YEAR_START_MONTH,
): boolean {
  const { ymd } = parseDateYearMonth(dateInput);
  const bounds = getFinancialYearBounds(fyStartYear, startMonth);
  return ymd >= bounds.startDate && ymd <= bounds.endDate;
}

export function generateIdempotencyKey(prefix = 'erp'): string {
  const uuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
  return `${prefix}:${uuid}`;
}

/**
 * Normalizes a customer contact number into a canonical comparison key (last 10 digits when >= 10 digits)
 * so formatting variants like "+91 98765 43210", "09876543210", and "98765-43210" match cleanly.
 */
export function normalizePhoneKey(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (!digits) return phone.trim().toLowerCase();
  return digits.length >= 10 ? digits.slice(-10) : digits;
}
