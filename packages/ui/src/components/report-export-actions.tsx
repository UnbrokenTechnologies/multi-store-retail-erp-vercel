'use client';

import React from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { rowsToPdfBytes, toCsv, toExcelTsv } from '@multi-store-retail-erp/report-engine';
import { useErp } from '../providers/erp-context';
import { Button } from './primitives';

function triggerDownloadBlob(content: BlobPart, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ReportExportActions<T extends object>({
  title,
  filename,
  rows,
  columns,
}: {
  title: string;
  filename: string;
  rows: T[];
  columns?: Array<{ key: keyof T; label: string }>;
}) {
  const { pushToast } = useErp();

  function ensureRows(): boolean {
    if (rows.length === 0) {
      pushToast({
        title: 'Nothing to export',
        description: `No rows available for ${title}.`,
        variant: 'warning',
      });
      return false;
    }
    return true;
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          if (!ensureRows()) return;
          triggerDownloadBlob(toCsv(rows, columns), `${filename}.csv`, 'text/csv;charset=utf-8');
          pushToast({
            title: 'CSV exported',
            description: `${title} (${rows.length} rows)`,
            variant: 'success',
          });
        }}
      >
        <Download className="h-3.5 w-3.5" />
        CSV
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          if (!ensureRows()) return;
          triggerDownloadBlob(
            toExcelTsv(rows, columns),
            `${filename}.xls`,
            'application/vnd.ms-excel;charset=utf-8',
          );
          pushToast({
            title: 'Excel exported',
            description: `${title} (${rows.length} rows)`,
            variant: 'success',
          });
        }}
      >
        <FileSpreadsheet className="h-3.5 w-3.5" />
        Excel
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          if (!ensureRows()) return;
          const bytes = rowsToPdfBytes(title, rows, columns);
          triggerDownloadBlob(
            new Uint8Array(bytes).buffer,
            `${filename}.pdf`,
            'application/pdf',
          );
          pushToast({
            title: 'PDF exported',
            description: `${title} (${rows.length} rows)`,
            variant: 'success',
          });
        }}
      >
        <FileText className="h-3.5 w-3.5" />
        PDF
      </Button>
    </div>
  );
}
