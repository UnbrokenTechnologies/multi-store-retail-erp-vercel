export interface AuditSessionRow {
  id: string;
  locationId: string;
  status: 'draft' | 'in_progress' | 'submitted' | 'approved' | 'rejected';
  blind: boolean;
  createdAt: string;
}
