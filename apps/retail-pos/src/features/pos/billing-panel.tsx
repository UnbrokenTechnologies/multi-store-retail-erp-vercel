'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  Barcode,
  CreditCard,
  Minus,
  PauseCircle,
  Plus,
  Printer,
  RefreshCw,
  ShoppingCart,
  Trash2,
  UserPlus,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { calculateInvoiceTotals } from '@multi-store-retail-erp/billing-engine';
import type { ReceiptPrintPayload } from '@multi-store-retail-erp/hardware';
import { evaluateMembershipDiscount } from '@multi-store-retail-erp/promotion-engine';
import {
  formatInrFromMinor,
  generateIdempotencyKey,
  multiplyQuantityMinor,
  normalizePhoneKey,
} from '@multi-store-retail-erp/utils';
import { assertOfflinePaymentAllowed } from '@multi-store-retail-erp/sync-engine';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Select, useErp } from '@multi-store-retail-erp/ui';
import { usePosCart } from '../../hooks/use-pos-cart';
import { formatCompanyFullAddress, openPrintableInvoiceWindow } from '../../lib/print-invoice';
import {
  createPosCustomer,
  fetchMembershipPlans,
  fetchPosCatalog,
  fetchPosCompanyBranding,
  fetchPosCustomers,
  fetchPosStores,
  holdPosBill,
  renewCustomerMembership,
  submitPosInvoice,
} from '../../services/pos.service';
import {
  cacheCatalogItems,
  enqueueOfflineEvent,
  listOfflineEvents,
  readCachedCatalog,
} from '../../lib/indexeddb-offline';
import { setDesktopBillingActive } from '../../lib/desktop-bridge';
import type { PosCatalogProduct } from '../../types/pos';
import type { PaymentMethod, PaymentProviderCode } from '@multi-store-retail-erp/types';

export function BillingPanel() {
  const { selection, user, pushToast } = useErp();
  const qc = useQueryClient();
  const locationId = selection.locationId || '';
  const barcodeInputRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [online, setOnline] = useState(true);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [quickCustName, setQuickCustName] = useState('');
  const [quickCustPhone, setQuickCustPhone] = useState('');
  const [lastPostedPayload, setLastPostedPayload] = useState<ReceiptPrintPayload | null>(null);

  const {
    items,
    customerId,
    customerName,
    invoiceType,
    placeOfSupply,
    cartDiscountMinor,
    applyMembershipDiscount,
    enrollMembershipPlanId,
    paperFormat,
    tenders,
    addItem,
    updateQty,
    removeItem,
    setCustomer,
    setInvoiceType,
    setPlaceOfSupply,
    setCartDiscountMinor,
    setApplyMembershipDiscount,
    setEnrollMembershipPlanId,
    setPaperFormat,
    setTenders,
    clearCart,
  } = usePosCart();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setOnline(window.navigator.onLine);
    const onUp = () => setOnline(true);
    const onDown = () => setOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  useEffect(() => {
    void listOfflineEvents().then((ev) =>
      setPendingOfflineCount(ev.filter((e) => e.status !== 'synced').length),
    );
    void setDesktopBillingActive(items.length > 0);
  }, [items.length]);

  const catalogQuery = useQuery({
    queryKey: ['pos-catalog', locationId],
    enabled: Boolean(locationId),
    queryFn: async () => {
      try {
        const fresh = await fetchPosCatalog(locationId);
        await cacheCatalogItems(fresh);
        return fresh;
      } catch {
        return readCachedCatalog<PosCatalogProduct>();
      }
    },
  });
  const customersQuery = useQuery({
    queryKey: ['pos-customers'],
    queryFn: fetchPosCustomers,
  });
  const plansQuery = useQuery({
    queryKey: ['pos-membership-plans'],
    queryFn: fetchMembershipPlans,
  });
  const brandingQuery = useQuery({
    queryKey: ['pos-company-branding'],
    queryFn: fetchPosCompanyBranding,
  });
  const storesQuery = useQuery({
    queryKey: ['pos-stores'],
    queryFn: fetchPosStores,
  });
  const activeStore = useMemo(
    () => (storesQuery.data ?? []).find((s) => s.location_id === locationId) ?? null,
    [locationId, storesQuery.data],
  );

  const customers = customersQuery.data ?? [];
  const quickPhoneKey = normalizePhoneKey(quickCustPhone);
  const quickDuplicateCustomer = quickPhoneKey
    ? customers.find((c) => normalizePhoneKey(c.details?.phone) === quickPhoneKey)
    : undefined;
  const membershipPlans = (plansQuery.data ?? []).filter((p) => p.active);
  const selectedCustomer = customers.find((c) => c.id === customerId) ?? null;
  const selectedMembership = selectedCustomer?.membership ?? null;
  const enrolledPlan = enrollMembershipPlanId
    ? membershipPlans.find((p) => p.id === enrollMembershipPlanId) ?? null
    : null;
  const membershipFeeMinor = enrolledPlan?.feeMinor ?? 0;

  const catalog = catalogQuery.data ?? [];
  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(catalog.map((p) => p.categoryName || 'General')))],
    [catalog],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((p) => {
      const catMatch = categoryFilter === 'ALL' || (p.categoryName || 'General') === categoryFilter;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q) ||
        (p.brandName ?? '').toLowerCase().includes(q)
      );
    });
  }, [catalog, categoryFilter, search]);

  const preMembershipSubtotalMinor = useMemo(
    () =>
      items.reduce((sum, i) => {
        const gross = multiplyQuantityMinor(i.quantity, i.overridePriceMinor ?? i.sellingPriceMinor);
        return sum + Math.max(0, gross - i.manualDiscountMinor);
      }, 0),
    [items],
  );

  const membershipEvaluation = useMemo(() => {
    if (!customerId || !selectedMembership || !applyMembershipDiscount || enrollMembershipPlanId) {
      return { eligible: false, discountMinor: 0, discountPercent: 0 };
    }
    return evaluateMembershipDiscount({
      membership: selectedMembership,
      cartSubtotalMinor: preMembershipSubtotalMinor,
      enrollingInThisCheckout: Boolean(enrollMembershipPlanId),
    });
  }, [applyMembershipDiscount, customerId, enrollMembershipPlanId, preMembershipSubtotalMinor, selectedMembership]);

  const membershipDiscountMinor = membershipEvaluation.eligible ? membershipEvaluation.discountMinor : 0;

  const invoiceTotals = useMemo(() => {
    if (items.length === 0) return null;
    return calculateInvoiceTotals({
      invoiceType,
      sellerStateCode: '27',
      placeOfSupplyStateCode: placeOfSupply,
      cartDiscountMinor: cartDiscountMinor + membershipDiscountMinor,
      enableRoundOff: true,
      lines: items.map((i) => ({
        variantId: i.variantId,
        sku: i.sku,
        name: i.name,
        hsn: i.hsn,
        quantity: i.quantity,
        unitPriceMinor: i.overridePriceMinor ?? i.sellingPriceMinor,
        taxRatePercent: i.taxRatePercent,
        taxInclusive: i.taxInclusive,
        discountMinor: i.manualDiscountMinor,
      })),
    });
  }, [cartDiscountMinor, invoiceType, items, membershipDiscountMinor, placeOfSupply]);

  const grandTotalMinor = (invoiceTotals?.grandTotalMinor ?? 0) + membershipFeeMinor;
  const paidMinor = tenders.reduce((sum, t) => sum + t.amountMinor, 0);
  const remainingMinor = Math.max(0, grandTotalMinor - paidMinor);

  function tryAddProduct(product: PosCatalogProduct, qty = 1): boolean {
    if (product.availableStock <= 0) {
      pushToast({
        title: 'Out of stock (Qty 0)',
        description: `${product.name} has 0 available stock and cannot be added to Active Cart.`,
        variant: 'error',
      });
      return false;
    }
    const existing = items.find((i) => i.variantId === product.variantId);
    if (existing && existing.quantity + qty > product.availableStock) {
      pushToast({
        title: 'Available stock limit reached',
        description: `Only ${product.availableStock} unit(s) of ${product.name} available in stock.`,
        variant: 'warning',
      });
      return false;
    }
    addItem(product, qty);
    return true;
  }

  function handleBarcodeScan(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = search.trim().toLowerCase();
    const match = catalog.find(
      (p) => p.sku.toLowerCase() === q || (p.barcode ?? '').toLowerCase() === q,
    );
    if (match) {
      tryAddProduct(match, 1);
      setSearch('');
      barcodeInputRef.current?.focus();
    } else {
      pushToast({ title: 'Item not found', description: `No SKU/barcode matching "${search}"`, variant: 'warning' });
    }
  }

  function buildReceiptPayload(invoiceNo: string, copyLabel: string): ReceiptPrintPayload | null {
    if (!invoiceTotals || items.length === 0) return null;
    const branding = brandingQuery.data;
    const lineLookup = new Map(invoiceTotals.lines.map((l) => [l.variantId, l]));
    const receiptItems: ReceiptPrintPayload['items'] = items.map((i) => {
      const calcLine = lineLookup.get(i.variantId);
      const unitMinor = i.overridePriceMinor ?? i.sellingPriceMinor;
      return {
        name: i.name,
        brandName: i.brandName ?? undefined,
        sku: i.sku,
        hsn: i.hsn ?? undefined,
        size: i.size ?? undefined,
        qty: i.quantity,
        unitPriceMajor: formatInrFromMinor(unitMinor),
        discountMajor: formatInrFromMinor(calcLine?.discountMinor ?? i.manualDiscountMinor),
        taxMajor: formatInrFromMinor(calcLine?.gst.totalTaxMinor ?? 0),
        lineTotalMajor: formatInrFromMinor(calcLine?.lineTotalMinor ?? multiplyQuantityMinor(i.quantity, unitMinor)),
      };
    });
    if (enrolledPlan && membershipFeeMinor > 0) {
      receiptItems.push({
        name: `${enrolledPlan.name} (1 Year)`,
        sku: 'MEMBERSHIP',
        qty: 1,
        unitPriceMajor: formatInrFromMinor(membershipFeeMinor),
        discountMajor: formatInrFromMinor(0),
        taxMajor: formatInrFromMinor(0),
        lineTotalMajor: formatInrFromMinor(membershipFeeMinor),
      });
    }
    return {
      copyLabel,
      companyName: branding?.name || user?.companyName || 'Retail Enterprise',
      legalName: branding?.legalName ?? undefined,
      logoUrl: branding?.showLogoOnInvoice === false ? undefined : branding?.logoUrl ?? undefined,
      gstin: branding?.gstin ?? undefined,
      pan: branding?.pan ?? undefined,
      cin: branding?.cin ?? undefined,
      companyAddress: formatCompanyFullAddress(branding),
      companyPhone: branding?.phone ?? undefined,
      companyEmail: branding?.email ?? undefined,
      companyWebsite: branding?.website ?? undefined,
      storeName: activeStore?.locations?.name || activeStore?.code || `Store ${locationId.slice(0, 8)}`,
      storeCode: activeStore?.code ?? undefined,
      storeAddress: activeStore?.metadata?.address ?? undefined,
      storePhone: activeStore?.metadata?.phone ?? undefined,
      storeGstin: activeStore?.metadata?.gstin ?? undefined,
      customerName: selectedCustomer?.name ?? customerName,
      customerPhone: selectedCustomer?.details?.phone ?? undefined,
      customerGstin: selectedCustomer?.details?.gstin ?? undefined,
      invoiceNo,
      createdAt: new Date().toLocaleString(),
      items: receiptItems,
      subtotalMajor: formatInrFromMinor(invoiceTotals.taxableTotalMinor),
      discountMajor: formatInrFromMinor(invoiceTotals.lineDiscountTotalMinor + invoiceTotals.cartDiscountMinor),
      cgstMajor: formatInrFromMinor(invoiceTotals.cgstTotalMinor),
      sgstMajor: formatInrFromMinor(invoiceTotals.sgstTotalMinor),
      igstMajor: formatInrFromMinor(invoiceTotals.igstTotalMinor),
      roundOffMajor: formatInrFromMinor(invoiceTotals.roundOffMinor),
      grandTotalMajor: formatInrFromMinor(grandTotalMinor),
      payments: tenders
        .filter((t) => t.amountMinor > 0)
        .map((t) => ({
          method: t.provider ? `${t.method} (${t.provider})` : t.method,
          amountMajor: formatInrFromMinor(t.amountMinor),
        })),
      footerNote: branding?.invoiceFooterNote ?? undefined,
      termsAndConditions: branding?.termsAndConditions ?? undefined,
    };
  }

  function handlePrintInvoice() {
    const targetPayload =
      items.length > 0 ? buildReceiptPayload('DRAFT-PREVIEW', 'PROFORMA / INVOICE PREVIEW') : lastPostedPayload;
    if (!targetPayload) {
      pushToast({
        title: 'Nothing to print',
        description: 'Add products to the cart or complete a sale before printing an invoice copy.',
        variant: 'warning',
      });
      return;
    }
    const opened = openPrintableInvoiceWindow(targetPayload, paperFormat);
    if (!opened) {
      pushToast({
        title: 'Popup blocked',
        description: 'Allow browser popups for this site to preview and print invoice copies.',
        variant: 'warning',
      });
    }
  }

  async function handleCheckout() {
    if (!locationId || items.length === 0 || !invoiceTotals) return;
    setSubmitting(true);
    const idempotencyKey = generateIdempotencyKey('pos-inv');
    const payload = {
      locationId,
      registerId: selection.registerId ?? undefined,
      customerId: customerId ?? undefined,
      invoiceType,
      placeOfSupply,
      cartDiscountMinor,
      applyMembershipDiscount: Boolean(
        customerId && !enrollMembershipPlanId && membershipDiscountMinor > 0 && applyMembershipDiscount,
      ),
      enrollMembershipPlanId: enrollMembershipPlanId ?? undefined,
      idempotencyKey,
      items: items.map((i) => ({
        variantId: i.variantId,
        quantity: i.quantity,
        manualDiscountMinor: i.manualDiscountMinor,
        overridePriceMinor: i.overridePriceMinor,
      })),
      payments: tenders.filter((t) => t.amountMinor > 0).map(({ method, provider, amountMinor, reference }) => ({
        method,
        provider,
        amountMinor,
        reference,
      })),
    };

    try {
      if (!online) {
        assertOfflinePaymentAllowed(payload.payments.map((p) => p.method));
        await enqueueOfflineEvent({
          localId: idempotencyKey,
          eventKey: idempotencyKey,
          deviceId: 'browser-pos-local',
          locationId,
          operation: 'offline_cash_sale',
          payload,
          createdAt: new Date().toISOString(),
          attempts: 0,
          status: 'queued',
        });
        setPendingOfflineCount((c) => c + 1);
        clearCart();
        pushToast({
          title: 'Queued offline cash bill',
          description: 'Invoice saved locally in IndexedDB outbox for synchronization.',
          variant: 'warning',
        });
        return;
      }

      const res = await submitPosInvoice(payload);
      const postedReceipt = buildReceiptPayload(res.invoiceNo, 'TAX INVOICE');
      if (postedReceipt) {
        setLastPostedPayload(postedReceipt);
      }
      clearCart();
      pushToast({
        title: `Invoice ${res.invoiceNo} posted`,
        description: res.activatedMembership
          ? `Total ${formatInrFromMinor(res.grandTotalMinor)} • 1-Yr Membership activated until ${res.activatedMembership.expiresAt.slice(0, 10)} (discount active on next purchase)`
          : res.membershipDiscountMinor
            ? `Total ${formatInrFromMinor(res.grandTotalMinor)} • Saved ${formatInrFromMinor(res.membershipDiscountMinor)} with Membership`
            : `Total ${formatInrFromMinor(res.grandTotalMinor)} • ${res.status}`,
        variant: 'success',
      });
      void Promise.all([
        catalogQuery.refetch(),
        qc.invalidateQueries({ queryKey: ['pos-customers'] }),
      ]);
    } catch (err) {
      pushToast({
        title: 'Checkout failed',
        description: err instanceof Error ? err.message : 'Unable to complete checkout',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleHoldBill() {
    if (!locationId || items.length === 0) return;
    try {
      await holdPosBill({ locationId, payload: { items, customerName, cartDiscountMinor } });
      clearCart();
      pushToast({ title: 'Bill held', description: 'Saved to held bills queue.', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Hold failed',
        description: err instanceof Error ? err.message : 'Unable to hold bill',
        variant: 'error',
      });
    }
  }

  return (
    <div className="space-y-3">
      {/* Compact POS Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2">
        <div className="flex items-center gap-2">
          <Badge variant={online ? 'success' : 'warning'}>
            {online ? <Wifi className="h-3 w-3 mr-1" /> : <WifiOff className="h-3 w-3 mr-1" />}
            {online ? 'Online Central Sync' : 'Offline Cash Mode'}
          </Badge>
          {pendingOfflineCount > 0 && (
            <Badge variant="warning">{pendingOfflineCount} pending sync</Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Select
            aria-label="Invoice paper format"
            value={paperFormat}
            onChange={(e) => setPaperFormat(e.target.value as '58mm' | '80mm' | 'A4')}
            className="h-8 w-28 text-xs"
          >
            <option value="58mm">58mm Thermal</option>
            <option value="80mm">80mm Thermal</option>
            <option value="A4">A4 Tax Inv</option>
          </Select>
          <Button size="sm" variant="outline" onClick={() => void catalogQuery.refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Three-Panel Retail Billing Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Panel: Barcode, Search, Categories, Product Grid */}
        <Card className="lg:col-span-4 flex flex-col">
          <CardHeader className="py-3 space-y-2">
            <div className="relative">
              <Barcode className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <Input
                ref={barcodeInputRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleBarcodeScan}
                placeholder="Scan barcode / SKU or search product..."
                className="pl-9"
              />
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium shrink-0 cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="p-3 grid grid-cols-2 gap-2 max-h-[600px] overflow-y-auto">
            {filteredProducts.length === 0 ? (
              <div className="col-span-2 text-center text-xs text-slate-500 py-8">
                {locationId
                  ? 'No matching products in catalog for this location.'
                  : 'Select an active store location in the top bar.'}
              </div>
            ) : (
              filteredProducts.map((p) => {
                const outOfStock = p.availableStock <= 0;
                return (
                  <button
                    key={p.variantId}
                    type="button"
                    disabled={outOfStock}
                    aria-disabled={outOfStock}
                    title={outOfStock ? 'Cannot add out-of-stock product (Qty 0)' : `Add ${p.name} to cart`}
                    onClick={() => tryAddProduct(p, 1)}
                    className={`text-left rounded-md border p-2.5 transition-colors ${
                      outOfStock
                        ? 'border-red-200/80 dark:border-red-900/40 bg-slate-50/70 dark:bg-slate-900/40 opacity-60 cursor-not-allowed'
                        : 'border-[#E2E8F0] dark:border-slate-800 hover:border-[#2563EB] hover:bg-blue-50/40 dark:hover:bg-slate-800/70 cursor-pointer'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#0F172A] dark:text-slate-100 truncate">
                      {p.name}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {p.brandName ? `${p.brandName} • ` : ''}SKU: {p.sku}
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-[#2563EB]">
                        {formatInrFromMinor(p.sellingPriceMinor)}
                      </span>
                      <Badge variant={outOfStock ? 'error' : 'success'}>
                        {outOfStock ? 'Qty 0' : `Qty ${p.availableStock}`}
                      </Badge>
                    </div>
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Center Panel: Active Billing Cart */}
        <Card className="lg:col-span-5 flex flex-col">
          <CardHeader className="py-3 flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-[#2563EB]" />
              Active Cart ({items.length})
            </CardTitle>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={handleHoldBill} disabled={items.length === 0}>
                <PauseCircle className="h-3.5 w-3.5" />
                Hold
              </Button>
              <Button size="sm" variant="ghost" onClick={clearCart} disabled={items.length === 0}>
                Clear
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0 flex-1 overflow-y-auto max-h-[600px]">
            {items.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-500">
                Scan a barcode or tap a product on the left to start billing.
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900 border-b border-[#E2E8F0] dark:border-slate-800">
                  <tr>
                    <th className="px-3 py-2 text-left">Item</th>
                    <th className="px-2 py-2 text-center">Qty</th>
                    <th className="px-2 py-2 text-right">Rate</th>
                    <th className="px-2 py-2 text-right">GST</th>
                    <th className="px-3 py-2 text-right">Total</th>
                    <th className="px-2 py-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                  {items.map((item, idx) => {
                    const calc = invoiceTotals?.lines[idx];
                    return (
                      <tr key={item.variantId}>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {item.sku} {item.hsn ? `• HSN ${item.hsn}` : ''}
                          </div>
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              aria-label="Decrease quantity"
                              onClick={() => updateQty(item.variantId, item.quantity - 1)}
                              className="h-6 w-6 rounded border border-slate-300 dark:border-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-7 text-center font-semibold">{item.quantity}</span>
                            <button
                              type="button"
                              aria-label="Increase quantity"
                              disabled={item.quantity >= item.availableStock}
                              title={
                                item.quantity >= item.availableStock
                                  ? `Max available stock (${item.availableStock})`
                                  : 'Increase quantity'
                              }
                              onClick={() => updateQty(item.variantId, item.quantity + 1)}
                              className="h-6 w-6 rounded border border-slate-300 dark:border-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-right">
                          {formatInrFromMinor(item.sellingPriceMinor)}
                        </td>
                        <td className="px-2 py-2.5 text-right text-slate-500">
                          {calc ? formatInrFromMinor(calc.gst.totalTaxMinor) : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold">
                          {calc ? formatInrFromMinor(calc.lineTotalMinor) : '—'}
                        </td>
                        <td className="px-2 py-2.5 text-right">
                          <button
                            type="button"
                            aria-label="Remove item"
                            onClick={() => removeItem(item.variantId)}
                            className="text-slate-400 hover:text-[#DC2626] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        {/* Right Panel: Customer, GST Summary, Hybrid Tender & Checkout */}
        <Card className="lg:col-span-3 flex flex-col">
          <CardHeader className="py-3">
            <CardTitle>Checkout & GST Summary</CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Customer ({customerName})
                </span>
                <button
                  type="button"
                  onClick={() => setShowQuickCustomer((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] hover:underline cursor-pointer"
                >
                  <UserPlus className="h-3 w-3" />
                  {showQuickCustomer ? 'Close' : '+ New'}
                </button>
              </div>
              <Select
                aria-label="POS Customer"
                value={customerId ?? ''}
                onChange={(e) => {
                  const cid = e.target.value || null;
                  const cust = customers.find((c) => c.id === cid);
                  setCustomer(cid, cust ? cust.name : 'Walk-in Customer');
                }}
                className="h-8 text-xs"
              >
                <option value="">Walk-in Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.details?.phone ? ` (${c.details.phone})` : ''}
                    {c.membership?.status === 'active'
                      ? ` ★ ${c.membership.discountPercent}% Member`
                      : c.membership?.status === 'expired'
                        ? ' (Expired)'
                        : ''}
                  </option>
                ))}
              </Select>

              {showQuickCustomer && (
                <div className="rounded border border-[#E2E8F0] dark:border-slate-800 p-2 space-y-2 bg-slate-50/70 dark:bg-slate-900/50">
                  <Input
                    label="Customer Name"
                    placeholder="Customer Name"
                    value={quickCustName}
                    onChange={(e) => setQuickCustName(e.target.value)}
                    className="h-7 text-xs"
                  />
                  <div className="flex items-end gap-1.5">
                    <Input
                      label="Phone Number"
                      placeholder="Phone"
                      value={quickCustPhone}
                      onChange={(e) => setQuickCustPhone(e.target.value)}
                      className="h-7 text-xs"
                      containerClassName="flex-1"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={Boolean(quickDuplicateCustomer)}
                      onClick={async () => {
                        if (quickCustName.trim().length < 2) return;
                        const trimmedPhone = quickCustPhone.trim();
                        const phoneKey = normalizePhoneKey(trimmedPhone);
                        if (phoneKey) {
                          const existing = customers.find(
                            (c) => normalizePhoneKey(c.details?.phone) === phoneKey,
                          );
                          if (existing) {
                            setCustomer(existing.id, existing.name);
                            setShowQuickCustomer(false);
                            pushToast({
                              title: 'Contact number already exists',
                              description: `${trimmedPhone} belongs to ${existing.name}. Selected on this bill.`,
                              variant: 'error',
                            });
                            return;
                          }
                        }
                        try {
                          const created = await createPosCustomer({
                            name: quickCustName.trim(),
                            phone: trimmedPhone || undefined,
                          });
                          await qc.invalidateQueries({ queryKey: ['pos-customers'] });
                          setCustomer(created.id, created.name);
                          setQuickCustName('');
                          setQuickCustPhone('');
                          setShowQuickCustomer(false);
                          pushToast({ title: `Added ${created.name}`, variant: 'success' });
                        } catch (err) {
                          pushToast({
                            title: 'Customer add failed',
                            description: err instanceof Error ? err.message : 'Error',
                            variant: 'error',
                          });
                        }
                      }}
                    >
                      Save
                    </Button>
                  </div>
                  {quickDuplicateCustomer && (
                    <div
                      role="alert"
                      className="rounded border border-red-200 dark:border-red-900 bg-red-50/80 dark:bg-red-950/40 px-2 py-1 text-[11px] text-[#DC2626] dark:text-red-300 flex items-center justify-between gap-2"
                    >
                      <span>
                        Same number belongs to <strong>{quickDuplicateCustomer.name}</strong>.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomer(quickDuplicateCustomer.id, quickDuplicateCustomer.name);
                          setQuickCustName('');
                          setQuickCustPhone('');
                          setShowQuickCustomer(false);
                        }}
                        className="font-semibold underline shrink-0 cursor-pointer"
                      >
                        Use Existing
                      </button>
                    </div>
                  )}
                </div>
              )}

              {customerId && membershipPlans.length > 0 && (
                <div className="rounded-md border border-blue-200 dark:border-blue-900/70 bg-blue-50/50 dark:bg-blue-950/30 p-2.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold flex items-center gap-1 text-[#0F172A] dark:text-slate-100">
                      <Award className="h-3.5 w-3.5 text-[#2563EB]" />
                      1-Year Membership
                    </span>
                    {selectedMembership ? (
                      <Badge variant={selectedMembership.status === 'active' ? 'success' : 'error'}>
                        {selectedMembership.status === 'active'
                          ? `Valid till ${selectedMembership.expiresAt.slice(0, 10)}`
                          : 'Expired'}
                      </Badge>
                    ) : (
                      <Badge variant="neutral">Not Enrolled</Badge>
                    )}
                  </div>

                  {selectedMembership?.status === 'active' && !enrollMembershipPlanId ? (
                    <div className="space-y-1">
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span>
                          Apply <strong>{selectedMembership.discountPercent}%</strong> Member Discount
                        </span>
                        <input
                          type="checkbox"
                          checked={applyMembershipDiscount}
                          onChange={(e) => setApplyMembershipDiscount(e.target.checked)}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={async () => {
                          const targetPlan =
                            membershipPlans.find((p) => p.id === selectedMembership.planId) ?? membershipPlans[0];
                          if (!targetPlan) return;
                          try {
                            const r = await renewCustomerMembership(customerId, {
                              planId: targetPlan.id,
                              paymentMethod: tenders[0]?.method ?? 'cash',
                              amountMinor: targetPlan.feeMinor,
                              locationId: locationId || undefined,
                            });
                            await qc.invalidateQueries({ queryKey: ['pos-customers'] });
                            pushToast({
                              title: `Renewed +1 Year (till ${r.membership.expiresAt.slice(0, 10)})`,
                              variant: 'success',
                            });
                          } catch (err) {
                            pushToast({
                              title: 'Renewal failed',
                              description: err instanceof Error ? err.message : 'Error',
                              variant: 'error',
                            });
                          }
                        }}
                        className="text-[11px] text-[#2563EB] hover:underline cursor-pointer"
                      >
                        + Extend / Renew 1 Year early
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(enrollMembershipPlanId)}
                          onChange={(e) =>
                            setEnrollMembershipPlanId(e.target.checked ? membershipPlans[0]?.id ?? null : null)
                          }
                          className="mt-0.5"
                        />
                        <span>
                          {selectedMembership?.status === 'expired' ? 'Renew' : 'Charge'} 1-Yr Membership (+
                          {formatInrFromMinor(membershipPlans[0]?.feeMinor ?? 0)}) —{' '}
                          <strong>{membershipPlans[0]?.discountPercent}% off next purchase</strong>
                        </span>
                      </label>
                      {enrollMembershipPlanId && membershipPlans.length > 1 && (
                        <Select
                          label="Select Plan (1 Yr)"
                          aria-label="Checkout membership plan"
                          value={enrollMembershipPlanId}
                          onChange={(e) => setEnrollMembershipPlanId(e.target.value)}
                          className="h-7 text-xs"
                        >
                          {membershipPlans.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} (+{formatInrFromMinor(p.feeMinor)} · {p.discountPercent}% off)
                            </option>
                          ))}
                        </Select>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <Select
                  label="Invoice Type"
                  aria-label="Invoice type"
                  value={invoiceType}
                  onChange={(e) => setInvoiceType(e.target.value as 'B2B' | 'B2C')}
                  className="h-8 text-xs"
                >
                  <option value="B2C">B2C Invoice</option>
                  <option value="B2B">B2B GST</option>
                </Select>
                <Input
                  label="Supply State Code"
                  aria-label="Place of supply state code"
                  value={placeOfSupply}
                  maxLength={2}
                  onChange={(e) => setPlaceOfSupply(e.target.value.toUpperCase())}
                  placeholder="27"
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="rounded-md bg-slate-50 dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 p-3 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Subtotal</span>
                <span>{formatInrFromMinor(invoiceTotals?.subtotalMinor ?? 0)}</span>
              </div>
              {membershipDiscountMinor > 0 && (
                <div className="flex justify-between text-[#16A34A] font-medium">
                  <span>Membership Discount ({selectedMembership?.discountPercent}%)</span>
                  <span>-{formatInrFromMinor(membershipDiscountMinor)}</span>
                </div>
              )}
              {membershipFeeMinor > 0 && (
                <div className="flex justify-between text-[#2563EB] font-medium">
                  <span>1-Yr Membership Charge (Next-Purchase Disc.)</span>
                  <span>+{formatInrFromMinor(membershipFeeMinor)}</span>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Cart Discount (₹)</span>
                <Input
                  type="number"
                  min={0}
                  step="1"
                  value={Math.round(cartDiscountMinor / 100)}
                  onChange={(e) => setCartDiscountMinor(Math.max(0, Number(e.target.value) * 100))}
                  className="h-7 w-20 text-right text-xs"
                />
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">CGST</span>
                <span>{formatInrFromMinor(invoiceTotals?.cgstTotalMinor ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">SGST</span>
                <span>{formatInrFromMinor(invoiceTotals?.sgstTotalMinor ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">IGST</span>
                <span>{formatInrFromMinor(invoiceTotals?.igstTotalMinor ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Round Off</span>
                <span>{formatInrFromMinor(invoiceTotals?.roundOffMinor ?? 0)}</span>
              </div>
              <div className="pt-2 border-t border-[#E2E8F0] dark:border-slate-800 flex justify-between text-sm font-bold text-[#0F172A] dark:text-white">
                <span>Grand Total</span>
                <span>{formatInrFromMinor(grandTotalMinor)}</span>
              </div>
            </div>

            {/* Hybrid Split Payment Controls */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Payment Splits</span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setTenders([
                      ...tenders,
                      {
                        id: `${Date.now()}`,
                        method: 'upi',
                        provider: 'razorpay',
                        amountMinor: remainingMinor,
                      },
                    ])
                  }
                >
                  + Add Tender
                </Button>
              </div>
              {tenders.map((t, index) => (
                <div key={t.id} className="grid grid-cols-12 gap-1.5 items-center">
                  <Select
                    aria-label="Payment method"
                    value={t.method}
                    onChange={(e) => {
                      const next = [...tenders];
                      next[index] = {
                        ...t,
                        method: e.target.value as PaymentMethod,
                        provider:
                          e.target.value === 'upi' ||
                          e.target.value === 'debit_card' ||
                          e.target.value === 'credit_card'
                            ? t.provider ?? 'razorpay'
                            : undefined,
                      };
                      setTenders(next);
                    }}
                    className="col-span-5 h-8 text-xs"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI QR</option>
                    <option value="debit_card">Debit Card</option>
                    <option value="credit_card">Credit Card</option>
                    <option value="store_credit">Store Credit</option>
                    <option value="gift_voucher">Gift Voucher</option>
                  </Select>
                  {t.method === 'upi' || t.method === 'debit_card' || t.method === 'credit_card' ? (
                    <Select
                      aria-label="Payment provider"
                      value={t.provider ?? 'razorpay'}
                      onChange={(e) => {
                        const next = [...tenders];
                        next[index] = { ...t, provider: e.target.value as PaymentProviderCode };
                        setTenders(next);
                      }}
                      className="col-span-3 h-8 text-xs"
                    >
                      <option value="razorpay">Razorpay</option>
                      <option value="phonepe">PhonePe</option>
                      <option value="paytm">Paytm</option>
                      <option value="pinelabs">Pine Labs</option>
                      <option value="worldline">Worldline</option>
                      <option value="cashfree">Cashfree</option>
                      <option value="bharatpe">BharatPe</option>
                    </Select>
                  ) : (
                    <div className="col-span-3 text-[11px] text-slate-400 text-center">Direct</div>
                  )}
                  <Input
                    aria-label="Tender amount"
                    type="number"
                    min={0}
                    step="0.01"
                    value={(t.amountMinor / 100).toFixed(2)}
                    onChange={(e) => {
                      const next = [...tenders];
                      next[index] = {
                        ...t,
                        amountMinor: Math.max(0, Math.round(Number(e.target.value) * 100)),
                      };
                      setTenders(next);
                    }}
                    className="col-span-4 h-8 text-xs text-right"
                  />
                </div>
              ))}
              <div className="flex justify-between text-xs pt-1">
                <span className="text-slate-500">Paid: {formatInrFromMinor(paidMinor)}</span>
                <span className={remainingMinor === 0 ? 'text-[#16A34A] font-semibold' : 'text-[#F59E0B] font-semibold'}>
                  Remaining: {formatInrFromMinor(remainingMinor)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <Button
                variant="outline"
                onClick={handlePrintInvoice}
                disabled={items.length === 0 && !lastPostedPayload}
              >
                <Printer className="h-4 w-4" />
                {items.length === 0 && lastPostedPayload ? 'Reprint Last' : 'Print'}
              </Button>
              <Button
                onClick={() => void handleCheckout()}
                disabled={submitting || items.length === 0 || (online && remainingMinor > 0)}
              >
                <CreditCard className="h-4 w-4" />
                {submitting ? 'Posting...' : 'Complete Sale'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
