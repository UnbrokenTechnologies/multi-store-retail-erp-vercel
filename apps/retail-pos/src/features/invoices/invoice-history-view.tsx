'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Printer, RefreshCw } from 'lucide-react';
import type { PrintPaperFormat } from '@multi-store-retail-erp/types';
import { formatInrFromMinor } from '@multi-store-retail-erp/utils';
import { openPrintableInvoiceWindow } from '../../lib/print-invoice';
import {
  apiFetch,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DataTable,
  ErrorState,
  LoadingSkeleton,
  Select,
  useErp,
} from '@multi-store-retail-erp/ui';

interface SalesInvoiceRow {
  id: string;
  invoice_no: string | null;
  location_id: string;
  total_minor: number;
  status: string;
  created_at: string;
  storeInfo?: {
    storeName?: string | null;
    storeCode?: string | null;
    storeAddress?: string | null;
    storePhone?: string | null;
    storeGstin?: string | null;
  } | null;
  companyInfo?: {
    name?: string | null;
    legalName?: string | null;
    gstin?: string | null;
    pan?: string | null;
    cin?: string | null;
    logoUrl?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
    website?: string | null;
    footerNote?: string | null;
    termsAndConditions?: string | null;
  } | null;
  customerInfo?: {
    id: string;
    name: string;
    phone?: string | null;
    gstin?: string | null;
  } | null;
  sales_invoice_items?: Array<{
    id: string;
    variant_id: string;
    quantity: number;
    unit_price_minor: number;
    discount_minor: number;
    tax_minor: number;
    productName?: string | null;
    sku?: string | null;
    hsn?: string | null;
    brandName?: string | null;
    size?: string | null;
  }>;
  sales_payments?: Array<{
    method: string;
    provider: string | null;
    amount_minor: number;
    status: string;
  }>;
}

export function InvoiceHistoryView() {
  const { selection, user, pushToast } = useErp();
  const [paperFormat, setPaperFormat] = useState<PrintPaperFormat>('80mm');
  const locationQuery = selection.locationId ? `?locationId=${encodeURIComponent(selection.locationId)}` : '';

  const invoicesQuery = useQuery({
    queryKey: ['pos-invoices', selection.locationId, user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () => apiFetch<SalesInvoiceRow[]>(`/pos/invoices${locationQuery}`),
  });

  function printInvoice(inv: SalesInvoiceRow) {
    const items = inv.sales_invoice_items ?? [];
    const payments = inv.sales_payments ?? [];
    const taxTotal = items.reduce((s, i) => s + Number(i.tax_minor), 0);
    const discTotal = items.reduce((s, i) => s + Number(i.discount_minor), 0);
    const opened = openPrintableInvoiceWindow(
      {
        copyLabel: 'DUPLICATE INVOICE COPY',
        companyName: inv.companyInfo?.name || user?.companyName || 'Retail ERP Store',
        legalName: inv.companyInfo?.legalName ?? undefined,
        logoUrl: inv.companyInfo?.logoUrl ?? undefined,
        gstin: inv.companyInfo?.gstin ?? undefined,
        pan: inv.companyInfo?.pan ?? undefined,
        cin: inv.companyInfo?.cin ?? undefined,
        companyAddress: inv.companyInfo?.address ?? undefined,
        companyPhone: inv.companyInfo?.phone ?? undefined,
        companyEmail: inv.companyInfo?.email ?? undefined,
        companyWebsite: inv.companyInfo?.website ?? undefined,
        storeName: inv.storeInfo?.storeName || `Store ${inv.location_id.slice(0, 8)}`,
        storeCode: inv.storeInfo?.storeCode ?? undefined,
        storeAddress: inv.storeInfo?.storeAddress ?? undefined,
        storePhone: inv.storeInfo?.storePhone ?? undefined,
        storeGstin: inv.storeInfo?.storeGstin ?? undefined,
        customerName: inv.customerInfo?.name ?? 'Walk-in Customer',
        customerPhone: inv.customerInfo?.phone ?? undefined,
        customerGstin: inv.customerInfo?.gstin ?? undefined,
        invoiceNo: inv.invoice_no || inv.id.slice(0, 8),
        createdAt: new Date(inv.created_at).toLocaleString(),
        items: items.map((i) => ({
          name: i.productName || `Item ${i.variant_id.slice(0, 8)}`,
          brandName: i.brandName ?? undefined,
          sku: i.sku || i.variant_id.slice(0, 8),
          hsn: i.hsn ?? undefined,
          size: i.size ?? undefined,
          qty: Number(i.quantity),
          unitPriceMajor: formatInrFromMinor(Number(i.unit_price_minor)),
          discountMajor: formatInrFromMinor(Number(i.discount_minor)),
          taxMajor: formatInrFromMinor(Number(i.tax_minor)),
          lineTotalMajor: formatInrFromMinor(
            Math.round(Number(i.quantity) * Number(i.unit_price_minor)) -
              Number(i.discount_minor) +
              Number(i.tax_minor),
          ),
        })),
        subtotalMajor: formatInrFromMinor(Number(inv.total_minor) - taxTotal + discTotal),
        discountMajor: formatInrFromMinor(discTotal),
        cgstMajor: formatInrFromMinor(Math.floor(taxTotal / 2)),
        sgstMajor: formatInrFromMinor(taxTotal - Math.floor(taxTotal / 2)),
        igstMajor: formatInrFromMinor(0),
        roundOffMajor: formatInrFromMinor(0),
        grandTotalMajor: formatInrFromMinor(Number(inv.total_minor)),
        payments: payments.map((p) => ({
          method: p.provider ? `${p.method} (${p.provider})` : p.method,
          amountMajor: formatInrFromMinor(Number(p.amount_minor)),
        })),
        footerNote: inv.companyInfo?.footerNote ?? undefined,
        termsAndConditions: inv.companyInfo?.termsAndConditions ?? undefined,
      },
      paperFormat,
    );
    if (!opened) {
      pushToast({
        title: 'Popup blocked',
        description: 'Allow browser popups for this site to preview and print invoice copies.',
        variant: 'warning',
      });
    }
  }

  const columns: ColumnDef<SalesInvoiceRow, unknown>[] = [
    {
      accessorKey: 'invoice_no',
      header: 'Invoice No',
      cell: ({ row }) => (
        <span className="font-semibold text-[#0F172A] dark:text-slate-100">
          {row.original.invoice_no || row.original.id.slice(0, 8)}
        </span>
      ),
    },
    {
      accessorKey: 'created_at',
      header: 'Timestamp',
      cell: ({ row }) => new Date(row.original.created_at).toLocaleString(),
    },
    {
      id: 'itemsCount',
      header: 'Items',
      cell: ({ row }) => row.original.sales_invoice_items?.length ?? 0,
    },
    {
      id: 'tenders',
      header: 'Payment Split',
      cell: ({ row }) =>
        (row.original.sales_payments ?? []).map((p) => p.method.toUpperCase()).join(' + ') || '—',
    },
    {
      accessorKey: 'total_minor',
      header: 'Grand Total',
      cell: ({ row }) => (
        <span className="font-semibold tabular-nums">
          {formatInrFromMinor(Number(row.original.total_minor))}
        </span>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={row.original.status === 'paid' ? 'success' : 'warning'}>
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: 'Reprint',
      cell: ({ row }) => (
        <Button size="sm" variant="outline" onClick={() => printInvoice(row.original)}>
          <Printer className="h-3.5 w-3.5" />
          Print ({paperFormat})
        </Button>
      ),
    },
  ];

  if (!user?.companyId) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-slate-600 dark:text-slate-300">
          Sign in with an authorized store employee account to view sales invoices.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sales Invoice History &amp; Reprints</CardTitle>
        <div className="flex items-center gap-2">
          <Select
            aria-label="Reprint paper format"
            value={paperFormat}
            onChange={(e) => setPaperFormat(e.target.value as PrintPaperFormat)}
            className="h-8 w-28 text-xs"
          >
            <option value="58mm">58mm</option>
            <option value="80mm">80mm</option>
            <option value="A4">A4</option>
          </Select>
          <Button size="sm" variant="outline" onClick={() => void invoicesQuery.refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {invoicesQuery.isLoading && <LoadingSkeleton rows={5} />}
        {invoicesQuery.isError && (
          <ErrorState
            message={
              invoicesQuery.error instanceof Error
                ? invoicesQuery.error.message
                : 'Failed to load invoices'
            }
            onRetry={() => void invoicesQuery.refetch()}
          />
        )}
        {invoicesQuery.data && (
          <DataTable
            data={invoicesQuery.data}
            columns={columns}
            searchPlaceholder="Search invoice number or payment method..."
            emptyTitle="No sales invoices posted yet"
            emptyDescription="Completed POS bills for this store will appear here."
          />
        )}
      </CardContent>
    </Card>
  );
}
