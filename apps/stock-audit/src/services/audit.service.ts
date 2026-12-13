import { apiFetch } from '@multi-store-retail-erp/ui';
import type { AuditSessionRow } from '../types/audit';

export async function fetchAuditSessions(): Promise<AuditSessionRow[]> {
  return apiFetch<AuditSessionRow[]>('/stock-audit/sessions');
}
