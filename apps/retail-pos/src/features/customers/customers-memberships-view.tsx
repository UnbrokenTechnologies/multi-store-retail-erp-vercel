'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Award, RefreshCw, UserPlus } from 'lucide-react';
import { formatInrFromMinor, normalizePhoneKey } from '@multi-store-retail-erp/utils';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DataTable,
  Input,
  LoadingSkeleton,
  Select,
  useErp,
} from '@multi-store-retail-erp/ui';
import {
  createPosCustomer,
  enrollCustomerMembership,
  fetchMembershipPlans,
  fetchPosCustomers,
  renewCustomerMembership,
} from '../../services/pos.service';
import type { PosCustomer } from '../../types/pos';

export function CustomersMembershipsView() {
  const { selection, pushToast } = useErp();
  const qc = useQueryClient();

  const customersQuery = useQuery({
    queryKey: ['pos-customers'],
    queryFn: fetchPosCustomers,
  });
  const plansQuery = useQuery({
    queryKey: ['pos-membership-plans'],
    queryFn: fetchMembershipPlans,
  });

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const [targetCustomerId, setTargetCustomerId] = useState('');
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [processing, setProcessing] = useState(false);

  const customers = customersQuery.data ?? [];
  const plans = plansQuery.data ?? [];
  const activeCustomerId = targetCustomerId || customers[0]?.id || '';
  const activePlan = plans.find((p) => p.id === (selectedPlanId || plans[0]?.id)) ?? plans[0];
  const selectedCustomer = customers.find((c) => c.id === activeCustomerId);
  const phoneKey = normalizePhoneKey(phone);
  const duplicateCustomer = phoneKey
    ? customers.find((c) => normalizePhoneKey(c.details?.phone) === phoneKey)
    : undefined;

  async function handleCreateCustomer(e: React.FormEvent) {
    e.preventDefault();
    const trimmedPhone = phone.trim();
    const phoneKey = normalizePhoneKey(trimmedPhone);
    if (phoneKey) {
      const existing = customers.find((c) => normalizePhoneKey(c.details?.phone) === phoneKey);
      if (existing) {
        setTargetCustomerId(existing.id);
        pushToast({
          title: 'Duplicate contact number not allowed',
          description: `${trimmedPhone} is already registered to ${existing.name}. Existing customer selected.`,
          variant: 'error',
        });
        return;
      }
    }
    try {
      const created = await createPosCustomer({
        name: name.trim(),
        phone: trimmedPhone || undefined,
        email: email.trim() || undefined,
      });
      setName('');
      setPhone('');
      setEmail('');
      setTargetCustomerId(created.id);
      await qc.invalidateQueries({ queryKey: ['pos-customers'] });
      pushToast({ title: 'Customer created', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Customer creation failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  }

  async function handleChargeMembership(mode: 'enroll' | 'renew') {
    if (!activeCustomerId || !activePlan) return;
    setProcessing(true);
    try {
      const payload = {
        planId: activePlan.id,
        paymentMethod,
        amountMinor: activePlan.feeMinor,
        locationId: selection.locationId ?? undefined,
      };
      const res =
        mode === 'renew'
          ? await renewCustomerMembership(activeCustomerId, payload)
          : await enrollCustomerMembership(activeCustomerId, payload);
      await qc.invalidateQueries({ queryKey: ['pos-customers'] });
      pushToast({
        title: `${mode === 'renew' ? 'Membership renewed (+1 Year)' : '1-Year Membership activated'} (${res.receiptNo})`,
        description: `Charged ${formatInrFromMinor(res.chargedMinor)} via ${paymentMethod.toUpperCase()} • ${res.membership.discountPercent}% discount ready for next purchase.`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Membership charge failed',
        description: err instanceof Error ? err.message : 'Unable to process membership charge',
        variant: 'error',
      });
    } finally {
      setProcessing(false);
    }
  }

  const columns: ColumnDef<PosCustomer, unknown>[] = [
    { accessorKey: 'name', header: 'Customer' },
    {
      id: 'phone',
      header: 'Phone / Email',
      cell: ({ row }) => row.original.details?.phone || row.original.details?.email || '—',
    },
    {
      id: 'status',
      header: 'Membership (1 Year)',
      cell: ({ row }) => {
        const m = row.original.membership;
        if (!m) return <Badge variant="neutral">None</Badge>;
        return (
          <div className="flex items-center gap-1.5">
            <Badge variant={m.status === 'active' ? 'success' : 'error'}>
              {m.status === 'active' ? `Active (${m.discountPercent}%)` : 'Expired'}
            </Badge>
            <span className="text-xs text-slate-500">{m.planName}</span>
          </div>
        );
      },
    },
    {
      id: 'expiresAt',
      header: 'Valid Until',
      cell: ({ row }) =>
        row.original.membership?.expiresAt ? row.original.membership.expiresAt.slice(0, 10) : '—',
    },
    {
      id: 'usage',
      header: 'Renewals / Disc. Uses',
      cell: ({ row }) => {
        const m = row.original.membership;
        return m ? `${m.renewalCount} / ${m.purchasesWithDiscountCount}` : '0 / 0';
      },
    },
  ];

  if (customersQuery.isLoading || plansQuery.isLoading) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-[#2563EB]" />
              <CardTitle>Register Customer</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateCustomer} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <Input
                label="Customer Name"
                required
                placeholder="Customer Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Input
                label="Mobile Number"
                placeholder="10-digit mobile"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <Input
                label="Email (optional)"
                type="email"
                placeholder="customer@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              {duplicateCustomer && (
                <div
                  role="alert"
                  className="md:col-span-3 rounded-md border border-red-200 dark:border-red-900 bg-red-50/80 dark:bg-red-950/40 px-3 py-2 text-xs text-[#DC2626] dark:text-red-300 flex items-center justify-between gap-2"
                >
                  <span>
                    Contact number already registered to <strong>{duplicateCustomer.name}</strong>. Same number cannot be added twice.
                  </span>
                  <button
                    type="button"
                    onClick={() => setTargetCustomerId(duplicateCustomer.id)}
                    className="font-semibold underline shrink-0 cursor-pointer"
                  >
                    Select Existing
                  </button>
                </div>
              )}
              <Button type="submit" disabled={Boolean(duplicateCustomer)} className="md:col-span-3">
                Add Customer Profile
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-[#2563EB]" />
              <CardTitle>Charge &amp; Activate / Renew 1-Year Membership</CardTitle>
            </div>
            <Badge variant="primary">Next-Purchase Discount</Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Select
                label="Select Customer"
                aria-label="Membership customer"
                value={activeCustomerId}
                onChange={(e) => setTargetCustomerId(e.target.value)}
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.details?.phone ? `(${c.details.phone})` : ''}
                  </option>
                ))}
              </Select>
              <Select
                label="Membership Plan (1 Yr)"
                aria-label="Membership plan"
                value={activePlan?.id ?? ''}
                onChange={(e) => setSelectedPlanId(e.target.value)}
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatInrFromMinor(p.feeMinor)} ({p.discountPercent}% off)
                  </option>
                ))}
              </Select>
              <Select
                label="Fee Payment Method"
                aria-label="Membership payment method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI QR</option>
                <option value="debit_card">Debit Card</option>
                <option value="credit_card">Credit Card</option>
              </Select>
            </div>

            {selectedCustomer && activePlan && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E2E8F0] dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2 text-xs">
                <div>
                  <div>
                    <strong>{selectedCustomer.name}</strong> • Fee:{' '}
                    <strong>{formatInrFromMinor(activePlan.feeMinor)}</strong> • Validity:{' '}
                    <strong>1 Year</strong>
                  </div>
                  <div className="text-slate-500">
                    {selectedCustomer.membership
                      ? `Current status: ${selectedCustomer.membership.status.toUpperCase()} (valid till ${selectedCustomer.membership.expiresAt.slice(0, 10)})`
                      : `No active membership — ${activePlan.discountPercent}% discount starts on next purchase after payment.`}
                  </div>
                </div>
                {selectedCustomer.membership ? (
                  <Button
                    size="sm"
                    disabled={processing}
                    onClick={() => void handleChargeMembership('renew')}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Charge &amp; Renew (+1 Yr)
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    disabled={processing}
                    onClick={() => void handleChargeMembership('enroll')}
                  >
                    <Award className="h-3.5 w-3.5" />
                    Charge &amp; Enroll (1 Yr)
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Registered Customers &amp; Membership Ledger</CardTitle>
          <Badge variant="neutral">{customers.length} customers</Badge>
        </CardHeader>
        <CardContent>
          <DataTable data={customers} columns={columns} />
        </CardContent>
      </Card>
    </div>
  );
}
