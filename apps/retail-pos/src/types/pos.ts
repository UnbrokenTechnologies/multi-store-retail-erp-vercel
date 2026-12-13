import type { InvoiceType, PaymentMethod, PaymentProviderCode, PrintPaperFormat } from '@multi-store-retail-erp/types';

export interface PosCatalogProduct {
  variantId: string;
  productId: string;
  productCode?: string | null;
  sku: string;
  barcode?: string | null;
  name: string;
  brandName?: string | null;
  categoryName?: string | null;
  subCategory?: string | null;
  collection?: string | null;
  gender?: string | null;
  size?: string | null;
  hsn?: string | null;
  mrpMinor?: number;
  sellingPriceMinor: number;
  taxRatePercent: number;
  taxInclusive: boolean;
  availableStock: number;
}

export interface PosCartItem extends PosCatalogProduct {
  quantity: number;
  manualDiscountMinor: number;
  overridePriceMinor?: number;
  batchId?: string;
  serialNumberId?: string;
}

export interface PosSplitTender {
  id: string;
  method: PaymentMethod;
  provider?: PaymentProviderCode;
  amountMinor: number;
  reference?: string;
}

export interface PosPrintPreference {
  format: PrintPaperFormat;
  invoiceType: InvoiceType;
}

export interface PosMembershipPlan {
  id: string;
  name: string;
  feeMinor: number;
  discountPercent: number;
  validityYears: 1;
  maxDiscountMinor?: number | null;
  minCartMinor?: number;
  active: boolean;
}

export interface PosCustomerMembership {
  id: string;
  customerId: string;
  planId: string;
  planName: string;
  discountPercent: number;
  maxDiscountMinor?: number | null;
  minCartMinor?: number;
  status: 'active' | 'expired' | 'cancelled';
  startsAt: string;
  expiresAt: string;
  lastChargedFeeMinor: number;
  lastPaidAt: string;
  enrollmentInvoiceId?: string | null;
  renewalCount: number;
  purchasesWithDiscountCount: number;
}

export interface PosCustomer {
  id: string;
  name: string;
  details?: {
    phone?: string;
    email?: string;
    gstin?: string;
    group?: string;
  } | null;
  membership?: PosCustomerMembership | null;
}

export interface PosCompanyBranding {
  id: string;
  name: string;
  legalName?: string | null;
  gstin?: string | null;
  pan?: string | null;
  cin?: string | null;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  address?: string | null;
  city?: string | null;
  stateName?: string | null;
  pincode?: string | null;
  country?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  stateCode?: string;
  currency?: string;
  invoicePrefix?: string | null;
  invoiceFooterNote?: string | null;
  termsAndConditions?: string | null;
  showLogoOnInvoice?: boolean;
}

export interface PosStoreInfo {
  id: string;
  code: string;
  location_id: string;
  locations?: { name?: string | null; kind?: string | null } | null;
  metadata?: {
    address?: string | null;
    phone?: string | null;
    stateCode?: string | null;
    gstin?: string | null;
    invoicePrefix?: string | null;
    openingHours?: string | null;
    active?: boolean;
  } | null;
}
