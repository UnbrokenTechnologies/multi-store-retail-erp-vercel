export type AppCode =
  | 'retail-pos'
  | 'back-office'
  | 'stock-audit'
  | 'company-admin';

export type LocationKind = 'store' | 'warehouse' | 'transit';

export type BusinessVertical =
  | 'supermarket'
  | 'grocery'
  | 'fashion'
  | 'electronics'
  | 'footwear'
  | 'pharmacy'
  | 'department'
  | 'wholesale'
  | 'general_retail';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'reject'
  | 'import'
  | 'export'
  | 'print'
  | 'cancel'
  | 'refund'
  | 'apply_discount'
  | 'override_price'
  | 'transfer_stock'
  | 'receive_stock'
  | 'adjust_stock'
  | 'manage_settings';

export type DefaultRoleName =
  | 'Company Owner'
  | 'Company Administrator'
  | 'Regional Manager'
  | 'Store Manager'
  | 'Inventory Manager'
  | 'Purchase Manager'
  | 'Accountant'
  | 'Cashier'
  | 'Stock Auditor'
  | 'Sales Executive'
  | 'Report Viewer'
  | 'Warehouse Manager';

export type StockTransferStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'reserved'
  | 'dispatched'
  | 'in_transit'
  | 'partially_received'
  | 'received'
  | 'rejected'
  | 'cancelled';

export type PaymentMethod =
  | 'cash'
  | 'upi'
  | 'debit_card'
  | 'credit_card'
  | 'wallet'
  | 'bank_transfer'
  | 'gift_voucher'
  | 'store_credit'
  | 'loyalty_points'
  | 'credit_sale';

export type PaymentProviderCode =
  | 'razorpay'
  | 'phonepe'
  | 'paytm'
  | 'pinelabs'
  | 'worldline'
  | 'cashfree'
  | 'bharatpe';

export type PaymentExecutionMode = 'MOCK' | 'SANDBOX' | 'LIVE';

export type PaymentOrderStatus =
  | 'draft'
  | 'pending'
  | 'authorized'
  | 'partially_paid'
  | 'paid'
  | 'failed'
  | 'expired'
  | 'cancelled'
  | 'refunded'
  | 'partially_refunded';

export type InvoiceType = 'B2B' | 'B2C';
export type PrintPaperFormat = '58mm' | '80mm' | 'A4';

export interface AuthenticatedContext {
  userId: string;
  email: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  companyId: string;
  companyName: string;
  roles: string[];
  permissions: string[];
  locationIds: string[];
  storeIds: string[];
  warehouseIds: string[];
  registerIds: string[];
  allowedApps: AppCode[];
}

export interface MinorCurrency {
  amountMinor: number;
  currency: 'INR';
}

export interface GstBreakdown {
  taxableMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  totalTaxMinor: number;
  isInterstate: boolean;
  ratePercent: number;
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
