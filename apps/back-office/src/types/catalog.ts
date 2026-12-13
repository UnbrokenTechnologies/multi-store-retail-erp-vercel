export interface CatalogProductRow {
  id: string;
  variantId: string;
  productCode?: string | null;
  name: string;
  sku: string;
  hsn: string | null;
  categoryName?: string | null;
  subCategory?: string | null;
  brandName?: string | null;
  collection?: string | null;
  seasonality?: string | null;
  gender?: string | null;
  size?: string | null;
  color?: string | null;
  gstRatePercent?: number | null;
  purchasePriceMinor?: number;
  mrpMinor?: number;
  barcode?: string | null;
  barcodes?: string[];
  sellingPriceMinor: number;
  active: boolean;
}
