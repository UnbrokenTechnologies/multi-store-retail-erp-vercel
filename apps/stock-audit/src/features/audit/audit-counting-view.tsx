'use client';

import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch, Button, Card, CardContent, CardHeader, CardTitle, Input, Select, useErp } from '@multi-store-retail-erp/ui';
import { useAuditSessions } from '../../hooks/use-audit-sessions';

export function AuditCountingView() {
  const { selection, user, pushToast } = useErp();
  const qc = useQueryClient();
  const sessionsQuery = useAuditSessions();

  const [blind, setBlind] = useState(true);
  const [sessionId, setSessionId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [countedQuantity, setCountedQuantity] = useState('0');
  const [notes, setNotes] = useState('');

  async function createSession(e: React.FormEvent) {
    e.preventDefault();
    const loc = selection.locationId || user?.locationIds[0];
    if (!loc) return;
    try {
      await apiFetch('/stock-audit/sessions', {
        method: 'POST',
        body: { locationId: loc, blind },
      });
      await qc.invalidateQueries({ queryKey: ['audit-sessions'] });
      pushToast({ title: 'Audit session created', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function submitCount(e: React.FormEvent) {
    e.preventDefault();
    const targetSession = sessionId || sessionsQuery.data?.[0]?.id;
    if (!targetSession) return;
    try {
      await apiFetch('/stock-audit/counts', {
        method: 'POST',
        body: { sessionId: targetSession, variantId, countedQuantity: Number(countedQuantity), notes },
      });
      setVariantId('');
      setCountedQuantity('0');
      pushToast({ title: 'Physical count recorded', description: 'Inventory unchanged until manager approval.', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Count failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function decide(decision: 'approved' | 'rejected') {
    const targetSession = sessionId || sessionsQuery.data?.[0]?.id;
    if (!targetSession) return;
    try {
      await apiFetch(`/stock-audit/sessions/${targetSession}/decision`, {
        method: 'POST',
        body: { decision, notes: notes || undefined },
      });
      await qc.invalidateQueries({ queryKey: ['audit-sessions'] });
      pushToast({ title: `Audit ${decision}`, variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Decision rejected', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Start Audit Session</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={createSession} className="space-y-3">
            <Select label="Counting Mode" aria-label="Audit counting mode" value={blind ? 'blind' : 'guided'} onChange={(e) => setBlind(e.target.value === 'blind')}>
              <option value="blind">Blind Count (Hide Expected Stock)</option>
              <option value="guided">Guided Count (Show Expected Stock)</option>
            </Select>
            <Button type="submit">Create Audit Session</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Record Physical Count & Approve</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submitCount} className="space-y-3">
            <Select
              label="Active Audit Session"
              aria-label="Active audit session"
              value={sessionId || sessionsQuery.data?.[0]?.id || ''}
              onChange={(e) => setSessionId(e.target.value)}
            >
              {(sessionsQuery.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  Session {s.id.slice(0, 8)} ({s.status})
                </option>
              ))}
            </Select>
            <Input
              label="Product Variant UUID"
              required
              placeholder="Variant UUID"
              value={variantId}
              onChange={(e) => setVariantId(e.target.value)}
            />
            <Input
              label="Physical Counted Quantity"
              required
              type="number"
              min="0"
              step="any"
              placeholder="0"
              value={countedQuantity}
              onChange={(e) => setCountedQuantity(e.target.value)}
            />
            <Input label="Count / Adjustment Notes" placeholder="Optional discrepancy notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button type="submit">Submit Count</Button>
              <Button type="button" variant="secondary" onClick={() => void decide('approved')}>
                Approve Adjustment
              </Button>
              <Button type="button" variant="danger" onClick={() => void decide('rejected')}>
                Reject Audit
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
