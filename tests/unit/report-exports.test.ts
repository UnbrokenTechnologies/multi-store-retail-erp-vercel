import { describe, expect, it } from 'vitest';
import { rowsToPdfBytes, toCsv, toExcelTsv, toPdfBytes } from '../../packages/report-engine/src/index';

describe('Report Exports (CSV, Excel TSV, PDF)', () => {
  const sampleRows = [
    { storeCode: 'STR-01', storeName: 'Mumbai Flagship', salesInr: '12500.50', invoices: 18 },
    { storeCode: 'STR-02', storeName: 'Pune, West', salesInr: '8400.00', invoices: 11 },
  ];

  it('exports RFC-4180 CSV and Excel TSV with escaped cells', () => {
    const csv = toCsv(sampleRows);
    expect(csv).toContain('storeCode,storeName,salesInr,invoices');
    expect(csv).toContain('"Pune, West"');

    const tsv = toExcelTsv(sampleRows);
    expect(tsv).toContain('storeCode\tstoreName\tsalesInr\tinvoices');
    expect(tsv).toContain('STR-01\tMumbai Flagship\t12500.50\t18');
  });

  it('generates valid multi-page PDF-1.4 binary output from report rows', () => {
    const pdfBytes = rowsToPdfBytes('Store Performance Comparison Report', sampleRows);
    const text = new TextDecoder().decode(pdfBytes);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('Store Performance Comparison Report');
    expect(text).toContain('Mumbai Flagship');
    expect(text).toContain('%%EOF');

    const manyRows = Array.from({ length: 55 }, (_, i) => [
      `INV-${i + 1}`,
      `Store ${i % 3}`,
      String((i + 1) * 100),
    ]);
    const multiPage = toPdfBytes('Large Invoice Register', ['Invoice', 'Store', 'Amount'], manyRows);
    const multiText = new TextDecoder().decode(multiPage);
    expect(multiText).toContain('Page 1 of 2');
    expect(multiText).toContain('Page 2 of 2');
  });
});
