import { apiFetch } from '@multi-store-retail-erp/ui';
import type {
  PosCatalogProduct,
  PosCompanyBranding,
  PosCustomer,
  PosCustomerMembership,
  PosMembershipPlan,
  PosStoreInfo,
} from '../types/pos';

export async function fetchPosCompanyBranding(): Promise<PosCompanyBranding> {
  return apiFetch<PosCompanyBranding>('/companies/branding');
}

export async function fetchPosStores(): Promise<PosStoreInfo[]> {
  return apiFetch<PosStoreInfo[]>('/stores');
}

export async function fetchPosCatalog(locationId: string): Promise<PosCatalogProduct[]> {
  return apiFetch<PosCatalogProduct[]>(`/pos/catalog?locationId=${encodeURIComponent(locationId)}`);
}

export async function fetchPosCustomers(): Promise<PosCustomer[]> {
  return apiFetch<PosCustomer[]>('/customers');
}

export async function createPosCustomer(payload: { name: string; phone?: string; email?: string }) {
  return apiFetch<PosCustomer>('/customers', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchMembershipPlans(): Promise<PosMembershipPlan[]> {
  return apiFetch<PosMembershipPlan[]>('/customers/membership-plans');
}

export async function enrollCustomerMembership(
  customerId: string,
  payload: { planId: string; paymentMethod: string; amountMinor: number; locationId?: string },
) {
  return apiFetch<{
    membership: PosCustomerMembership;
    receiptNo: string;
    chargedMinor: number;
    discountEligibleFrom: string;
  }>(`/customers/${customerId}/membership/enroll`, {
    method: 'POST',
    body: payload,
  });
}

export async function renewCustomerMembership(
  customerId: string,
  payload: { planId: string; paymentMethod: string; amountMinor: number; locationId?: string },
) {
  return apiFetch<{
    membership: PosCustomerMembership;
    receiptNo: string;
    chargedMinor: number;
    discountEligibleFrom: string;
  }>(`/customers/${customerId}/membership/renew`, {
    method: 'POST',
    body: payload,
  });
}

export async function submitPosInvoice(payload: unknown) {
  return apiFetch<{
    invoiceId: string;
    invoiceNo: string;
    grandTotalMinor: number;
    membershipFeeMinor?: number;
    membershipDiscountMinor?: number;
    activatedMembership?: PosCustomerMembership | null;
    status: string;
  }>('/pos/invoices', {
    method: 'POST',
    body: payload,
  });
}

export async function holdPosBill(payload: { locationId: string; payload: unknown }) {
  return apiFetch<{ id: string }>('/pos/held-bills', {
    method: 'POST',
    body: payload,
  });
}

export async function listHeldBills(locationId: string) {
  return apiFetch<Array<{ id: string; createdAt: string; payload: unknown }>>(
    `/pos/held-bills?locationId=${encodeURIComponent(locationId)}`,
  );
}
