'use client';

import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  apiFetch,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DataTable,
  Input,
  LoadingSkeleton,
  useErp,
} from '@multi-store-retail-erp/ui';
import { useAuditSessions } from '../../hooks/use-audit-sessions';
import type { AuditSessionRow } from '../../types/audit';

export function AuditApprovalsView() {
  const { pushToast } = useErp();
  const qc = useQueryClient();
  const sessionsQuery = useAuditSessions();
  const [notes, setNotes] = useState('');

  async function decide(sessionId: string, decision: 'approved' | 'rejected' | 'recount_requested') {
    try {
      await apiFetch(`/stock-audit/sessions/${sessionId}/decision`, {
        method: 'POST',
        body: { decision, notes: notes || undefined },
      });
      await qc.invalidateQueries({ queryKey: ['audit-sessions'] });
      await qc.invalidateQueries({ queryKey: ['audit-report'] });
      pushToast({ title: `Audit session ${decision.replace('_', ' ')}`, variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Decision failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  }

  const columns: ColumnDef<AuditSessionRow, unknown>[] = [
    { accessorKey: 'id', header: 'Session', cell: ({ row }) => row.original.id.slice(0, 8) },
    { accessorKey: 'locationId', header: 'Store', cell: ({ row }) => row.original.locationId.slice(0, 8) },
    {
      accessorKey: 'blind',
      header: 'Mode',
      cell: ({ row }) => (row.original.blind ? 'Blind Count' : 'Guided Count'),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge
          variant={
            row.original.status === 'approved'
              ? 'success'
              : row.original.status === 'rejected'
                ? 'error'
                : 'warning'
          }
        >
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: 'Manager Review',
      cell: ({ row }) => {
        const finalized = row.original.status === 'approved' || row.original.status === 'rejected';
        if (finalized) return <span className="text-xs text-slate-400">Finalized</span>;
        return (
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" onClick={() => void decide(row.original.id, 'approved')}>
              Approve &amp; Adjust
            </Button>
            <Button size="sm" variant="outline" onClick={() => void decide(row.original.id, 'recount_requested')}>
              Recount
            </Button>
            <Button size="sm" variant="danger" onClick={() => void decide(row.original.id, 'rejected')}>
              Reject
            </Button>
          </div>
        );
      },
    },
  ];

  if (sessionsQuery.isLoading) return <LoadingSkeleton rows={4} />;

  return (
    <Card>
      <CardHeader className="items-end">
        <CardTitle>Audit Approvals &amp; Stock Adjustment Review</CardTitle>
        <Input
          label="Manager Review Notes"
          placeholder="Approval / rejection notes..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="h-8 text-xs"
          containerClassName="w-64"
        />
      </CardHeader>
      <CardContent>
        <DataTable data={sessionsQuery.data ?? []} columns={columns} />
      </CardContent>
    </Card>
  );
}
