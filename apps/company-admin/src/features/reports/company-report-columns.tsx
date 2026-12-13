import React from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { formatInrFromMinor } from '@multi-store-retail-erp/utils';
import { Badge } from '@multi-store-retail-erp/ui';
import type { CompanyAllReportsResponse } from './company-reports.types';

export const STORE_COMPARISON_COLS: ColumnDef<
  CompanyAllReportsResponse['storeComparison'][number],
  unknown
>[] = [
  { accessorKey: 'storeCode', header: 'Code' },
  { accessorKey: 'storeName', header: 'Store / Location' },
  { accessorKey: 'invoiceCount', header: 'Invoices' },
  {
    accessorKey: 'salesMinor',
    header: 'Sales Revenue',
    cell: ({ row }) => <span className="font-semibold tabular-nums">{formatInrFromMinor(row.original.salesMinor)}</span>,
  },
  {
    accessorKey: 'taxMinor',
    header: 'GST Collected',
    cell: ({ row }) => <span className="tabular-nums">{formatInrFromMinor(row.original.taxMinor)}</span>,
  },
  {
    accessorKey: 'returnsMinor',
    header: 'Returns',
    cell: ({ row }) => <span className="tabular-nums">{formatInrFromMinor(row.original.returnsMinor)}</span>,
  },
  { accessorKey: 'stockUnits', header: 'Stock Units' },
  {
    accessorKey: 'stockValuationMinor',
    header: 'Stock Value',
    cell: ({ row }) => <span className="tabular-nums">{formatInrFromMinor(row.original.stockValuationMinor)}</span>,
  },
  {
    accessorKey: 'purchaseMinor',
    header: 'Purchases',
    cell: ({ row }) => <span className="tabular-nums">{formatInrFromMinor(row.original.purchaseMinor)}</span>,
  },
];

export const INVOICE_COLS: ColumnDef<CompanyAllReportsResponse['salesInvoices'][number], unknown>[] = [
  { accessorKey: 'invoiceNo', header: 'Invoice No' },
  { accessorKey: 'locationName', header: 'Store' },
  { accessorKey: 'customerName', header: 'Customer' },
  { accessorKey: 'itemCount', header: 'Items' },
  {
    accessorKey: 'taxableMinor',
    header: 'Taxable',
    cell: ({ row }) => <span className="tabular-nums">{formatInrFromMinor(row.original.taxableMinor)}</span>,
  },
  {
    accessorKey: 'taxMinor',
    header: 'GST',
    cell: ({ row }) => <span className="tabular-nums">{formatInrFromMinor(row.original.taxMinor)}</span>,
  },
  {
    accessorKey: 'totalMinor',
    header: 'Grand Total',
    cell: ({ row }) => <span className="font-semibold tabular-nums">{formatInrFromMinor(row.original.totalMinor)}</span>,
  },
  {
    accessorKey: 'createdAt',
    header: 'Date',
    cell: ({ row }) => new Date(row.original.createdAt).toLocaleString(),
  },
];

export const PRODUCT_SALES_COLS: ColumnDef<CompanyAllReportsResponse['productSales'][number], unknown>[] = [
  { accessorKey: 'sku', header: 'SKU' },
  { accessorKey: 'productName', header: 'Product' },
  { accessorKey: 'hsn', header: 'HSN' },
  { accessorKey: 'unitsSold', header: 'Units Sold' },
  {
    accessorKey: 'discountMinor',
    header: 'Discounts',
    cell: ({ row }) => <span className="tabular-nums">{formatInrFromMinor(row.original.discountMinor)}</span>,
  },
  {
    accessorKey: 'taxMinor',
    header: 'GST Tax',
    cell: ({ row }) => <span className="tabular-nums">{formatInrFromMinor(row.original.taxMinor)}</span>,
  },
  {
    accessorKey: 'grossSalesMinor',
    header: 'Gross Sales',
    cell: ({ row }) => <span className="font-semibold tabular-nums">{formatInrFromMinor(row.original.grossSalesMinor)}</span>,
  },
];

export const RETURNS_COLS: ColumnDef<CompanyAllReportsResponse['returnsReport'][number], unknown>[] = [
  { accessorKey: 'locationName', header: 'Store' },
  {
    accessorKey: 'refundMode',
    header: 'Mode',
    cell: ({ row }) => <Badge variant="neutral">{row.original.refundMode}</Badge>,
  },
  { accessorKey: 'reason', header: 'Return Reason' },
  {
    accessorKey: 'totalMinor',
    header: 'Refund Value',
    cell: ({ row }) => <span className="font-semibold tabular-nums">{formatInrFromMinor(row.original.totalMinor)}</span>,
  },
  {
    accessorKey: 'createdAt',
    header: 'Date',
    cell: ({ row }) => new Date(row.original.createdAt).toLocaleString(),
  },
];

export const PAYMENT_SUMMARY_COLS: ColumnDef<CompanyAllReportsResponse['paymentsSummary'][number], unknown>[] = [
  {
    accessorKey: 'method',
    header: 'Payment Method',
    cell: ({ row }) => <span className="uppercase font-medium">{row.original.method.replace('_', ' ')}</span>,
  },
  { accessorKey: 'count', header: 'Transactions' },
  {
    accessorKey: 'amountMinor',
    header: 'Collected Amount',
    cell: ({ row }) => <span className="font-semibold tabular-nums">{formatInrFromMinor(row.original.amountMinor)}</span>,
  },
];

export const MEMBERSHIP_REPORT_COLS: ColumnDef<CompanyAllReportsResponse['membershipsReport'][number], unknown>[] = [
  { accessorKey: 'customerName', header: 'Customer' },
  { accessorKey: 'planName', header: 'Membership Plan' },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => (
      <Badge variant={row.original.status === 'active' ? 'success' : 'error'}>
        {row.original.status.toUpperCase()}
      </Badge>
    ),
  },
  {
    accessorKey: 'discountPercent',
    header: 'Next-Purchase %',
    cell: ({ row }) => `${row.original.discountPercent}%`,
  },
  {
    accessorKey: 'feeMinor',
    header: 'Last Fee Paid',
    cell: ({ row }) => <span className="tabular-nums">{formatInrFromMinor(row.original.feeMinor)}</span>,
  },
  {
    accessorKey: 'expiresAt',
    header: 'Valid Until',
    cell: ({ row }) => row.original.expiresAt.slice(0, 10),
  },
  { accessorKey: 'renewalCount', header: 'Renewals' },
];

export const PURCHASE_COLS: ColumnDef<CompanyAllReportsResponse['purchasesReport'][number], unknown>[] = [
  { accessorKey: 'documentNo', header: 'PO Number' },
  { accessorKey: 'supplierName', header: 'Supplier' },
  { accessorKey: 'locationName', header: 'Destination' },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <Badge variant="primary">{row.original.status}</Badge>,
  },
  { accessorKey: 'grnCount', header: 'GRNs' },
  {
    accessorKey: 'totalMinor',
    header: 'PO Value',
    cell: ({ row }) => <span className="font-semibold tabular-nums">{formatInrFromMinor(row.original.totalMinor)}</span>,
  },
  {
    accessorKey: 'createdAt',
    header: 'Date',
    cell: ({ row }) => new Date(row.original.createdAt).toLocaleDateString(),
  },
];

export const SUPPLIER_COLS: ColumnDef<CompanyAllReportsResponse['supplierSummary'][number], unknown>[] = [
  { accessorKey: 'supplierName', header: 'Supplier' },
  { accessorKey: 'poCount', header: 'Purchase Orders' },
  {
    accessorKey: 'totalMinor',
    header: 'Total Spend',
    cell: ({ row }) => <span className="font-semibold tabular-nums">{formatInrFromMinor(row.original.totalMinor)}</span>,
  },
];

export const STOCK_COLS: ColumnDef<CompanyAllReportsResponse['stockReport'][number], unknown>[] = [
  { accessorKey: 'sku', header: 'SKU' },
  { accessorKey: 'productName', header: 'Product' },
  { accessorKey: 'locationName', header: 'Store / Warehouse' },
  {
    accessorKey: 'quantity',
    header: 'Qty On Hand',
    cell: ({ row }) => (
      <Badge variant={row.original.quantity <= 0 ? 'error' : row.original.quantity <= 5 ? 'warning' : 'success'}>
        {row.original.quantity}
      </Badge>
    ),
  },
  {
    accessorKey: 'valuationMinor',
    header: 'Retail Valuation',
    cell: ({ row }) => <span className="font-semibold tabular-nums">{formatInrFromMinor(row.original.valuationMinor)}</span>,
  },
];

export const MOVEMENT_COLS: ColumnDef<CompanyAllReportsResponse['stockMovements'][number], unknown>[] = [
  { accessorKey: 'sku', header: 'SKU' },
  { accessorKey: 'productName', header: 'Product' },
  { accessorKey: 'locationName', header: 'Location' },
  { accessorKey: 'quantityDelta', header: 'Delta' },
  { accessorKey: 'reason', header: 'Reason' },
  {
    accessorKey: 'createdAt',
    header: 'Timestamp',
    cell: ({ row }) => new Date(row.original.createdAt).toLocaleString(),
  },
];

export const TRANSFER_COLS: ColumnDef<CompanyAllReportsResponse['stockTransfers'][number], unknown>[] = [
  { accessorKey: 'documentNo', header: 'Transfer No' },
  { accessorKey: 'fromLocation', header: 'From' },
  { accessorKey: 'toLocation', header: 'To' },
  { accessorKey: 'totalUnits', header: 'Units' },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <Badge variant="neutral">{row.original.status}</Badge>,
  },
  {
    accessorKey: 'createdAt',
    header: 'Date',
    cell: ({ row }) => new Date(row.original.createdAt).toLocaleDateString(),
  },
];

export const AUDIT_SESSION_COLS: ColumnDef<CompanyAllReportsResponse['auditSessions'][number], unknown>[] = [
  { accessorKey: 'locationName', header: 'Location' },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <Badge variant="primary">{row.original.status}</Badge>,
  },
  {
    accessorKey: 'blind',
    header: 'Mode',
    cell: ({ row }) => (row.original.blind ? 'Blind Count' : 'Visible Expected'),
  },
  {
    accessorKey: 'createdAt',
    header: 'Created',
    cell: ({ row }) => new Date(row.original.createdAt).toLocaleString(),
  },
];

export const AUDIT_VARIANCE_COLS: ColumnDef<CompanyAllReportsResponse['auditVariances'][number], unknown>[] = [
  { accessorKey: 'locationName', header: 'Location' },
  { accessorKey: 'sku', header: 'SKU' },
  { accessorKey: 'productName', header: 'Product' },
  { accessorKey: 'expected', header: 'Expected' },
  { accessorKey: 'counted', header: 'Counted' },
  {
    accessorKey: 'variance',
    header: 'Variance',
    cell: ({ row }) => (
      <Badge variant={row.original.variance === 0 ? 'success' : row.original.variance < 0 ? 'error' : 'warning'}>
        {row.original.variance > 0 ? `+${row.original.variance}` : row.original.variance}
      </Badge>
    ),
  },
];

export const PAYROLL_RUN_COLS: ColumnDef<CompanyAllReportsResponse['payrollRuns'][number], unknown>[] = [
  {
    accessorKey: 'month',
    header: 'Month / Year',
    cell: ({ row }) => `${String(row.original.month).padStart(2, '0')}/${row.original.year}`,
  },
  { accessorKey: 'employeeCount', header: 'Employees' },
  {
    accessorKey: 'totalGrossMinor',
    header: 'Gross Pay',
    cell: ({ row }) => <span className="tabular-nums">{formatInrFromMinor(row.original.totalGrossMinor)}</span>,
  },
  {
    accessorKey: 'totalNetMinor',
    header: 'Net Pay',
    cell: ({ row }) => <span className="font-semibold tabular-nums">{formatInrFromMinor(row.original.totalNetMinor)}</span>,
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <Badge variant={row.original.status === 'paid' ? 'success' : 'primary'}>{row.original.status}</Badge>,
  },
];

export const ACTIVITY_LOG_COLS: ColumnDef<CompanyAllReportsResponse['activityLogs'][number], unknown>[] = [
  {
    accessorKey: 'createdAt',
    header: 'Timestamp',
    cell: ({ row }) => new Date(row.original.createdAt).toLocaleString(),
  },
  {
    accessorKey: 'source',
    header: 'Stream',
    cell: ({ row }) => <Badge variant="neutral">{row.original.source}</Badge>,
  },
  { accessorKey: 'action', header: 'Action' },
  { accessorKey: 'actor', header: 'Employee' },
];