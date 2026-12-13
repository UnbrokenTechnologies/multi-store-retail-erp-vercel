'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInrFromMinor } from '@multi-store-retail-erp/utils';
import {
  apiFetch,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  LoadingSkeleton,
  Select,
  useErp,
} from '@multi-store-retail-erp/ui';
import { useCatalog } from '../../hooks/use-catalog';

export function PromotionsView() {
  const { selection, user, pushToast } = useErp();
  const qc = useQueryClient();
  const catalogQuery = useCatalog();

  const offersQuery = useQuery({
    queryKey: ['bo-offers', user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () => apiFetch<Array<{ id: string; name: string; active: boolean; rules: Record<string, unknown> }>>('/promotions/offers'),
  });
  const plansQuery = useQuery({
    queryKey: ['bo-membership-plans', user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () =>
      apiFetch<
        Array<{
          id: string;
          name: string;
          feeMinor: number;
          discountPercent: number;
          validityYears: number;
          maxDiscountMinor?: number | null;
          minCartMinor?: number;
          active: boolean;
        }>
      >('/customers/membership-plans'),
  });

  const [offerName, setOfferName] = useState('');
  const [kind, setKind] = useState<'percentage' | 'fixed_amount' | 'bogo'>('percentage');
  const [percentOff, setPercentOff] = useState('10');

  const [planName, setPlanName] = useState('');
  const [planFeeRupees, setPlanFeeRupees] = useState('499');
  const [planDiscountPct, setPlanDiscountPct] = useState('10');
  const [planMaxDiscountRupees, setPlanMaxDiscountRupees] = useState('');

  const [overrideVariantId, setOverrideVariantId] = useState('');
  const [overridePriceRupees, setOverridePriceRupees] = useState('');
  const [overrideAvailable, setOverrideAvailable] = useState(true);

  async function createOffer(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/promotions/offers', {
        method: 'POST',
        body: {
          name: offerName,
          rules: {
            kind,
            percentOff: kind === 'percentage' ? Number(percentOff) : undefined,
            locationIds: selection.locationId ? [selection.locationId] : undefined,
            stackable: true,
          },
          active: true,
        },
      });
      setOfferName('');
      await qc.invalidateQueries({ queryKey: ['bo-offers'] });
      pushToast({ title: 'Promotion offer created', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Offer failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function saveStoreOverride(e: React.FormEvent) {
    e.preventDefault();
    const loc = selection.locationId || user?.locationIds[0];
    const varId = overrideVariantId || catalogQuery.data?.[0]?.variantId;
    if (!loc || !varId) return;
    try {
      await apiFetch(`/stores/${loc}/catalog-overrides`, {
        method: 'POST',
        body: {
          locationId: loc,
          variantId: varId,
          available: overrideAvailable,
          sellingPriceMinor: overridePriceRupees ? Math.round(Number(overridePriceRupees) * 100) : null,
        },
      });
      pushToast({ title: 'Store pricing & availability updated', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Override failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function saveMembershipPlan(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/customers/membership-plans', {
        method: 'POST',
        body: {
          name: planName.trim(),
          feeMinor: Math.max(100, Math.round(Number(planFeeRupees || 0) * 100)),
          discountPercent: Math.min(50, Math.max(1, Number(planDiscountPct || 10))),
          maxDiscountMinor: planMaxDiscountRupees
            ? Math.round(Number(planMaxDiscountRupees) * 100)
            : null,
          minCartMinor: 0,
          active: true,
        },
      });
      setPlanName('');
      setPlanMaxDiscountRupees('');
      await qc.invalidateQueries({ queryKey: ['bo-membership-plans'] });
      pushToast({ title: '1-Year customer membership plan saved', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Plan save failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  if (offersQuery.isLoading) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Create Store / Company Promotion</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={createOffer} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <Input label="Offer Name" required placeholder="e.g. Weekend 10% Off" value={offerName} onChange={(e) => setOfferName(e.target.value)} />
              <Select label="Offer Type" aria-label="Offer kind" value={kind} onChange={(e) => setKind(e.target.value as 'percentage' | 'fixed_amount' | 'bogo')}>
                <option value="percentage">Percentage Off</option>
                <option value="fixed_amount">Fixed Discount</option>
                <option value="bogo">Buy One Get One</option>
              </Select>
              <Input label="Discount Value (% / INR)" type="number" placeholder="10" value={percentOff} onChange={(e) => setPercentOff(e.target.value)} />
              <Button type="submit" className="md:col-span-3">Save Offer</Button>
            </form>
            <div className="space-y-1.5 pt-2">
              {(offersQuery.data ?? []).map((o) => (
                <div key={o.id} className="flex justify-between items-center text-xs border rounded px-3 py-2 border-[#E2E8F0] dark:border-slate-800">
                  <span className="font-medium">{o.name}</span>
                  <Badge variant={o.active ? 'success' : 'neutral'}>{o.active ? 'Active' : 'Inactive'}</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Store-Specific Pricing &amp; Availability</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveStoreOverride} className="space-y-3">
              <Select
                label="Product / Variant"
                aria-label="Product variant"
                value={overrideVariantId || catalogQuery.data?.[0]?.variantId || ''}
                onChange={(e) => setOverrideVariantId(e.target.value)}
              >
                {(catalogQuery.data ?? []).map((p) => (
                  <option key={p.variantId} value={p.variantId}>
                    {p.sku} — {p.name}
                  </option>
                ))}
              </Select>
              <Input
                label="Store-Specific Selling Price (INR, blank = central catalog)"
                type="number"
                step="0.01"
                placeholder="Leave blank to use catalog price"
                value={overridePriceRupees}
                onChange={(e) => setOverridePriceRupees(e.target.value)}
              />
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={overrideAvailable}
                  onChange={(e) => setOverrideAvailable(e.target.checked)}
                />
                Available for billing in selected store
              </label>
              <Button type="submit">Save Store Override</Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Customer Membership Plans (Chargeable · 1-Year Validity · Next-Purchase Discount)</CardTitle>
            <p className="text-xs text-slate-500 mt-0.5">
              Customers pay the membership fee on enrollment or renewal; 1-year validity starts on payment and discount unlocks from their next purchase.
            </p>
          </div>
          <Badge variant="primary">1 Year Validity</Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={saveMembershipPlan} className="grid grid-cols-1 md:grid-cols-5 gap-2 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Membership Plan Name
              </label>
              <Input
                required
                placeholder="e.g. Gold 1-Year Member"
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Fee / Renewal (INR)
              </label>
              <Input
                required
                type="number"
                min="1"
                value={planFeeRupees}
                onChange={(e) => setPlanFeeRupees(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Next-Purchase Discount (%)
              </label>
              <Input
                required
                type="number"
                min="1"
                max="50"
                step="0.5"
                value={planDiscountPct}
                onChange={(e) => setPlanDiscountPct(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Max Discount Cap (INR, opt)
              </label>
              <Input
                type="number"
                min="0"
                placeholder="No cap"
                value={planMaxDiscountRupees}
                onChange={(e) => setPlanMaxDiscountRupees(e.target.value)}
              />
            </div>
            <Button type="submit">Save 1-Yr Plan</Button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
            {(plansQuery.data ?? []).map((plan) => (
              <div
                key={plan.id}
                className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3 bg-slate-50/60 dark:bg-slate-900/40 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#0F172A] dark:text-slate-100">{plan.name}</span>
                  <Badge variant={plan.active ? 'success' : 'neutral'}>{plan.validityYears} Year</Badge>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>Charge / Renewal</span>
                  <strong className="tabular-nums">{formatInrFromMinor(plan.feeMinor)}</strong>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>Next-Purchase Discount</span>
                  <strong className="text-[#16A34A]">{plan.discountPercent}%</strong>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
