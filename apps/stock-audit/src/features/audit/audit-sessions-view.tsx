'use client';

import React from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Badge, Card, CardContent, CardHeader, CardTitle, DataTable, ErrorState, LoadingSkeleton } from '@multi-store-retail-erp/ui';
import { useAuditSessions } from '../../hooks/use-audit-sessions';
import type { AuditSessionRow } from '../../types/audit';

const COLUMNS: ColumnDef<AuditSessionRow, unknown>[] = [
  { accessorKey: 'id', header: 'Session ID', cell: ({ row }) => row.original.id.slice(0, 8) },
  {
    accessorKey: 'blind',
    header: 'Mode',
    cell: ({ row }) => (
      <Badge variant={row.original.blind ? 'primary' : 'neutral'}>
        {row.original.blind ? 'Blind Count' : 'Guided Count'}
      </Badge>
    ),
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <Badge variant="warning">{row.original.status}</Badge>,
  },
  { accessorKey: 'createdAt', header: 'Created' },
];

export function AuditSessionsView() {
  const query = useAuditSessions();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Stock Audit Sessions</CardTitle>
      </CardHeader>
      <CardContent>
        {query.isLoading && <LoadingSkeleton rows={4} />}
        {query.isError && (
          <ErrorState
            message={query.error instanceof Error ? query.error.message : 'Failed to load audits'}
            onRetry={() => void query.refetch()}
          />
        )}
        {query.data && <DataTable data={query.data} columns={COLUMNS} />}
      </CardContent>
    </Card>
  );
}
