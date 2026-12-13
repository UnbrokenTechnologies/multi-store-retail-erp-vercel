export type CompanyReportTab =
  | 'overview'
  | 'sales'
  | 'invoices'
  | 'gst'
  | 'returns'
  | 'payments'
  | 'memberships'
  | 'purchases'
  | 'inventory'
  | 'transfers'
  | 'audits'
  | 'payroll'
  | 'activity';

export interface CompanyAllReportsResponse {
  period: {
    fyLabel: string;
    fyStartYear: number | null;
    fromDate: string | null;
    toDate: string | null;
    locationId: string | null;
  };
  summary: {
    totalStores: number;
    activeEmployees: number;
    totalSalesMinor: number;
    invoiceCount: number;
    avgBillMinor: number;
    totalTaxMinor: number;
    totalDiscountMinor: number;
    totalPurchasesMinor: number;
    poCount: number;
    grnCount: number;
    inventoryValuationMinor: number;
    stockUnits: number;
    lowStockCount: number;
    totalCollectionMinor: number;
    cashCollectionMinor: number;
    digitalCollectionMinor: number;
    returnsCount: number;
    returnsMinor: number;
    pendingTransfersCount: number;
    inTransitTransfersCount: number;
    auditSessionsCount: number;
    activeMembershipsCount: number;
    membershipFeesMinor: number;
    payrollRunsCount: number;
    payrollNetMinor: number;
    pendingLeavesCount: number;
    pendingAdvancesCount: number;
    activityEventsCount: number;
  };
  storeComparison: Array<{
    storeId: string;
    locationId: string;
    storeCode: string;
    storeName: string;
    invoiceCount: number;
    salesMinor: number;
    taxMinor: number;
    returnsMinor: number;
    stockUnits: number;
    stockValuationMinor: number;
    poCount: number;
    purchaseMinor: number;
  }>;
  dailySales: Array<{
    day: string;
    invoices: number;
    totalMinor: number;
    taxMinor: number;
  }>;
  salesInvoices: Array<{
    id: string;
    invoiceNo: string;
    locationId: string;
    locationName: string;
    customerName: string;
    taxableMinor: number;
    discountMinor: number;
    taxMinor: number;
    totalMinor: number;
    itemCount: number;
    createdAt: string;
  }>;
  productSales: Array<{
    variantId: string;
    sku: string;
    productName: string;
    hsn: string;
    unitsSold: number;
    grossSalesMinor: number;
    discountMinor: number;
    taxMinor: number;
  }>;
  paymentsSummary: Array<{
    method: string;
    count: number;
    amountMinor: number;
  }>;
  paymentTransactions: Array<{
    id: string;
    method: string;
    provider: string;
    amountMinor: number;
    locationName: string;
    createdAt: string;
  }>;
  purchasesReport: Array<{
    id: string;
    documentNo: string;
    supplierName: string;
    locationName: string;
    status: string;
    grnCount: number;
    totalMinor: number;
    createdAt: string;
  }>;
  supplierSummary: Array<{
    supplierId: string;
    supplierName: string;
    poCount: number;
    totalMinor: number;
  }>;
  stockReport: Array<{
    variantId: string;
    sku: string;
    productName: string;
    locationId: string;
    locationName: string;
    quantity: number;
    unitPriceMinor: number;
    valuationMinor: number;
  }>;
  stockMovements: Array<{
    id: string;
    sku: string;
    productName: string;
    locationName: string;
    quantityDelta: number;
    reason: string;
    createdAt: string;
  }>;
  stockTransfers: Array<{
    id: string;
    documentNo: string;
    fromLocation: string;
    toLocation: string;
    status: string;
    totalUnits: number;
    createdAt: string;
  }>;
  returnsReport: Array<{
    id: string;
    locationName: string;
    refundMode: string;
    reason: string;
    totalMinor: number;
    createdAt: string;
  }>;
  membershipsReport: Array<{
    customerId: string;
    customerName: string;
    planName: string;
    status: string;
    discountPercent: number;
    feeMinor: number;
    startsAt: string;
    expiresAt: string;
    renewalCount: number;
    purchasesWithDiscountCount: number;
  }>;
  auditVariances: Array<{
    locationName: string;
    sku: string;
    productName: string;
    expected: number;
    counted: number;
    variance: number;
  }>;
  auditSessions: Array<{
    id: string;
    locationName: string;
    status: string;
    blind: boolean;
    createdAt: string;
  }>;
  payrollRuns: Array<{
    id: string;
    year: number;
    month: number;
    financialYear?: string;
    status: string;
    employeeCount: number;
    totalGrossMinor: number;
    totalNetMinor: number;
    createdAt: string;
  }>;
  activityLogs: Array<{
    id: string;
    source: string;
    action: string;
    actor: string;
    createdAt: string;
  }>;
}