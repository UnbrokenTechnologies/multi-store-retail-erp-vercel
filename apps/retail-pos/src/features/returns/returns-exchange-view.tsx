'use client';

import React, { useState } from 'react';
import { apiFetch, Button, Card, CardContent, CardHeader, CardTitle, Input, Select, useErp } from '@multi-store-retail-erp/ui';

export function ReturnsExchangeView() {
  const { selection, pushToast } = useErp();
  const [invoiceId, setInvoiceId] = useState('');
  const [invoiceItemId, setInvoiceItemId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('Size mismatch / Customer return');
  const [refundMode, setRefundMode] = useState<'refund' | 'credit_note' | 'store_credit' | 'exchange'>('credit_note');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selection.locationId) return;
    try {
      const res = await apiFetch<{ documentNo: string; totalReturnMinor: number }>('/returns', {
        method: 'POST',
        body: {
          invoiceId,
          locationId: selection.locationId,
          reason,
          refundMode,
          items: [{ invoiceItemId, quantity: Number(quantity), damaged: false }],
        },
      });
      pushToast({
        title: `Return ${res.documentNo} processed`,
        description: `Amount: ${(res.totalReturnMinor / 100).toFixed(2)} INR`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({ title: 'Return rejected', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sales Return & Exchange Processing</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <Input label="Original Invoice UUID" required placeholder="Original Invoice UUID" value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} />
          <Input label="Invoice Line Item UUID" required placeholder="Original Invoice Item UUID" value={invoiceItemId} onChange={(e) => setInvoiceItemId(e.target.value)} />
          <Input label="Return Quantity" required type="number" min="0.001" step="any" placeholder="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          <Select
            label="Settlement Mode"
            aria-label="Settlement mode"
            value={refundMode}
            onChange={(e) => setRefundMode(e.target.value as 'refund' | 'credit_note' | 'store_credit' | 'exchange')}
          >
            <option value="credit_note">Credit Note</option>
            <option value="refund">Direct Refund</option>
            <option value="store_credit">Store Credit</option>
            <option value="exchange">Product Exchange</option>
          </Select>
          <Input label="Return / Exchange Reason" required placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button type="submit">Process Return</Button>
        </form>
      </CardContent>
    </Card>
  );
}
