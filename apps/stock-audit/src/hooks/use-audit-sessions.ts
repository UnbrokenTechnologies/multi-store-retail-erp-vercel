'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchAuditSessions } from '../services/audit.service';

export function useAuditSessions() {
  return useQuery({
    queryKey: ['audit-sessions'],
    queryFn: fetchAuditSessions,
  });
}
