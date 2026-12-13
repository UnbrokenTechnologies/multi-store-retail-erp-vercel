import { apiFetch } from '@multi-store-retail-erp/ui';
import type { EmployeeRow } from '../types/company';

export async function fetchEmployees(): Promise<EmployeeRow[]> {
  return apiFetch<EmployeeRow[]>('/employees');
}
