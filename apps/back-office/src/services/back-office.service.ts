import { apiFetch } from '@multi-store-retail-erp/ui';
import type { CatalogProductRow } from '../types/catalog';

export async function fetchProducts(): Promise<CatalogProductRow[]> {
  return apiFetch<CatalogProductRow[]>('/products');
}

export async function createProduct(payload: unknown) {
  return apiFetch<CatalogProductRow>('/products', {
    method: 'POST',
    body: payload,
  });
}

export async function postStockMovement(payload: unknown) {
  return apiFetch<{ ok: boolean }>('/inventory/movements', {
    method: 'POST',
    body: payload,
  });
}
