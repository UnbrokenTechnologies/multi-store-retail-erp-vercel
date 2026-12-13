import { multiplyQuantityMinor, percentOfMinor } from '@multi-store-retail-erp/utils';

export type PromotionKind =
  | 'percentage'
  | 'fixed_amount'
  | 'bogo'
  | 'bxgy'
  | 'quantity_tier'
  | 'bundle'
  | 'min_cart_value';

export interface PromotionRule {
  id: string;
  name: string;
  kind: PromotionKind;
  active: boolean;
  priority: number;
  stackable: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
  couponCode?: string | null;
  locationIds?: string[];
  customerGroupIds?: string[];
  customerIds?: string[];
  productIds?: string[];
  categoryIds?: string[];
  brandIds?: string[];
  percentOff?: number;
  fixedAmountMinor?: number;
  buyQty?: number;
  getQty?: number;
  minQty?: number;
  minCartMinor?: number;
  maxDiscountMinor?: number;
}

export interface CartEvaluationItem {
  variantId: string;
  productId: string;
  categoryId?: string | null;
  brandId?: string | null;
  quantity: number;
  unitPriceMinor: number;
}

export interface CartEvaluationContext {
  locationId: string;
  customerId?: string | null;
  customerGroupId?: string | null;
  couponCode?: string | null;
  now?: Date;
  items: CartEvaluationItem[];
}

export interface AppliedPromotion {
  promotionId: string;
  name: string;
  discountMinor: number;
  lineAllocations: Record<string, number>;
}

export interface PromotionEvaluationResult {
  totalDiscountMinor: number;
  appliedPromotions: AppliedPromotion[];
  lineDiscountsMinor: Record<string, number>;
  rejectedReason?: string;
}

function isRuleEligible(rule: PromotionRule, ctx: CartEvaluationContext, now: Date): boolean {
  if (!rule.active) return false;
  if (rule.startsAt && now < new Date(rule.startsAt)) return false;
  if (rule.endsAt && now > new Date(rule.endsAt)) return false;
  if (rule.locationIds?.length && !rule.locationIds.includes(ctx.locationId)) return false;
  if (rule.customerIds?.length && (!ctx.customerId || !rule.customerIds.includes(ctx.customerId))) {
    return false;
  }
  if (
    rule.customerGroupIds?.length &&
    (!ctx.customerGroupId || !rule.customerGroupIds.includes(ctx.customerGroupId))
  ) {
    return false;
  }
  if (rule.couponCode) {
    if (!ctx.couponCode) return false;
    if (rule.couponCode.trim().toUpperCase() !== ctx.couponCode.trim().toUpperCase()) return false;
  }
  return true;
}

function itemMatchesScope(rule: PromotionRule, item: CartEvaluationItem): boolean {
  const hasProductScope = Boolean(rule.productIds?.length);
  const hasCategoryScope = Boolean(rule.categoryIds?.length);
  const hasBrandScope = Boolean(rule.brandIds?.length);

  if (!hasProductScope && !hasCategoryScope && !hasBrandScope) return true;
  if (rule.productIds?.includes(item.productId)) return true;
  if (item.categoryId && rule.categoryIds?.includes(item.categoryId)) return true;
  if (item.brandId && rule.brandIds?.includes(item.brandId)) return true;
  return false;
}

function computeRuleDiscount(
  rule: PromotionRule,
  ctx: CartEvaluationContext,
  remainingLineSubtotals: Record<string, number>,
): { discountMinor: number; allocations: Record<string, number> } {
  const matchingItems = ctx.items.filter((item) => itemMatchesScope(rule, item));
  if (matchingItems.length === 0) return { discountMinor: 0, allocations: {} };

  const matchingSubtotal = matchingItems.reduce(
    (sum, item) => sum + (remainingLineSubtotals[item.variantId] ?? 0),
    0,
  );
  if (matchingSubtotal <= 0) return { discountMinor: 0, allocations: {} };

  if (rule.minCartMinor && matchingSubtotal < rule.minCartMinor) {
    return { discountMinor: 0, allocations: {} };
  }

  let rawDiscount = 0;
  const allocations: Record<string, number> = {};

  if (rule.kind === 'percentage' || rule.kind === 'quantity_tier' || rule.kind === 'min_cart_value') {
    if (rule.kind === 'quantity_tier') {
      const totalMatchingQty = matchingItems.reduce((s, i) => s + i.quantity, 0);
      if (rule.minQty && totalMatchingQty < rule.minQty) {
        return { discountMinor: 0, allocations: {} };
      }
    }
    const pct = rule.percentOff ?? 0;
    for (const item of matchingItems) {
      const rem = remainingLineSubtotals[item.variantId] ?? 0;
      const lineDisc = Math.min(rem, percentOfMinor(rem, pct));
      if (lineDisc > 0) {
        allocations[item.variantId] = (allocations[item.variantId] ?? 0) + lineDisc;
        rawDiscount += lineDisc;
      }
    }
  } else if (rule.kind === 'fixed_amount' || rule.kind === 'bundle') {
    const target = Math.min(matchingSubtotal, rule.fixedAmountMinor ?? 0);
    let distributed = 0;
    matchingItems.forEach((item, idx) => {
      const rem = remainingLineSubtotals[item.variantId] ?? 0;
      const share =
        idx === matchingItems.length - 1
          ? target - distributed
          : Math.round((target * rem) / matchingSubtotal);
      const clamped = Math.min(rem, Math.max(0, share));
      allocations[item.variantId] = (allocations[item.variantId] ?? 0) + clamped;
      distributed += clamped;
    });
    rawDiscount = distributed;
  } else if (rule.kind === 'bogo' || rule.kind === 'bxgy') {
    const buyQty = rule.kind === 'bogo' ? 1 : Math.max(1, rule.buyQty ?? 1);
    const getQty = rule.kind === 'bogo' ? 1 : Math.max(1, rule.getQty ?? 1);
    const groupSize = buyQty + getQty;

    for (const item of matchingItems) {
      const wholeQty = Math.floor(item.quantity);
      const freeUnits = Math.floor(wholeQty / groupSize) * getQty;
      if (freeUnits > 0) {
        const rem = remainingLineSubtotals[item.variantId] ?? 0;
        const disc = Math.min(rem, multiplyQuantityMinor(freeUnits, item.unitPriceMinor));
        allocations[item.variantId] = (allocations[item.variantId] ?? 0) + disc;
        rawDiscount += disc;
      }
    }
  }

  if (rule.maxDiscountMinor && rawDiscount > rule.maxDiscountMinor) {
    const scale = rule.maxDiscountMinor / rawDiscount;
    let cappedTotal = 0;
    const keys = Object.keys(allocations);
    keys.forEach((key, idx) => {
      const val =
        idx === keys.length - 1
          ? rule.maxDiscountMinor! - cappedTotal
          : Math.round(allocations[key] * scale);
      allocations[key] = Math.max(0, val);
      cappedTotal += allocations[key];
    });
    rawDiscount = cappedTotal;
  }

  return { discountMinor: rawDiscount, allocations };
}

export function evaluatePromotions(
  rules: PromotionRule[],
  ctx: CartEvaluationContext,
): PromotionEvaluationResult {
  const now = ctx.now ?? new Date();
  let rejectedReason: string | undefined;

  if (ctx.couponCode) {
    const matchingCoupon = rules.find(
      (r) => r.couponCode && r.couponCode.trim().toUpperCase() === ctx.couponCode!.trim().toUpperCase(),
    );
    if (!matchingCoupon) {
      rejectedReason = 'Invalid coupon code';
    } else if (!matchingCoupon.active) {
      rejectedReason = 'Coupon is inactive';
    } else if (matchingCoupon.endsAt && now > new Date(matchingCoupon.endsAt)) {
      rejectedReason = 'Coupon has expired';
    } else if (matchingCoupon.startsAt && now < new Date(matchingCoupon.startsAt)) {
      rejectedReason = 'Coupon is not active yet';
    }
  }

  const remainingLineSubtotals: Record<string, number> = {};
  for (const item of ctx.items) {
    remainingLineSubtotals[item.variantId] =
      (remainingLineSubtotals[item.variantId] ?? 0) +
      multiplyQuantityMinor(item.quantity, item.unitPriceMinor);
  }

  const eligible = rules
    .filter((r) => isRuleEligible(r, ctx, now))
    .sort((a, b) => a.priority - b.priority);

  const appliedPromotions: AppliedPromotion[] = [];
  const lineDiscountsMinor: Record<string, number> = {};
  let totalDiscountMinor = 0;

  for (const rule of eligible) {
    if (appliedPromotions.length > 0 && !rule.stackable) {
      continue;
    }
    const { discountMinor, allocations } = computeRuleDiscount(rule, ctx, remainingLineSubtotals);
    if (discountMinor <= 0) continue;

    for (const [variantId, amt] of Object.entries(allocations)) {
      remainingLineSubtotals[variantId] = Math.max(0, (remainingLineSubtotals[variantId] ?? 0) - amt);
      lineDiscountsMinor[variantId] = (lineDiscountsMinor[variantId] ?? 0) + amt;
    }

    appliedPromotions.push({
      promotionId: rule.id,
      name: rule.name,
      discountMinor,
      lineAllocations: allocations,
    });
    totalDiscountMinor += discountMinor;

    if (!rule.stackable) {
      break;
    }
  }

  return {
    totalDiscountMinor,
    appliedPromotions,
    lineDiscountsMinor,
    rejectedReason,
  };
}

export interface MembershipPlan {
  id: string;
  name: string;
  feeMinor: number;
  discountPercent: number;
  validityYears: 1;
  maxDiscountMinor?: number | null;
  minCartMinor?: number;
  active: boolean;
}

export interface MembershipChargeEvent {
  id: string;
  type: 'enrollment' | 'renewal';
  planId: string;
  planName: string;
  feeMinor: number;
  paymentMethod: string;
  validFrom: string;
  validUntil: string;
  paidAt: string;
  invoiceId?: string | null;
}

export interface CustomerMembership {
  id: string;
  customerId: string;
  planId: string;
  planName: string;
  discountPercent: number;
  maxDiscountMinor?: number | null;
  minCartMinor?: number;
  status: 'active' | 'expired' | 'cancelled';
  startsAt: string;
  expiresAt: string;
  lastChargedFeeMinor: number;
  lastPaidAt: string;
  enrollmentInvoiceId?: string | null;
  renewalCount: number;
  purchasesWithDiscountCount: number;
  history: MembershipChargeEvent[];
}

export interface MembershipDiscountResult {
  eligible: boolean;
  discountMinor: number;
  discountPercent: number;
  expiresAt?: string;
  reason?: string;
}

/**
 * Adds exactly one calendar year while clamping leap-day Feb 29 -> Feb 28 cleanly.
 */
export function addOneYearIso(from: Date | string = new Date()): string {
  const base = typeof from === 'string' ? new Date(from) : new Date(from.getTime());
  if (Number.isNaN(base.getTime())) {
    throw new Error('Invalid membership start date');
  }
  const next = new Date(base.getTime());
  const originalMonth = next.getUTCMonth();
  next.setUTCFullYear(next.getUTCFullYear() + 1);
  if (next.getUTCMonth() !== originalMonth) {
    next.setUTCDate(0);
  }
  return next.toISOString();
}

export function resolveMembershipStatus(
  membership?: Pick<CustomerMembership, 'status' | 'expiresAt'> | null,
  now: Date = new Date(),
): 'active' | 'expired' | 'cancelled' | 'none' {
  if (!membership) return 'none';
  if (membership.status === 'cancelled') return 'cancelled';
  return now.getTime() <= new Date(membership.expiresAt).getTime() ? 'active' : 'expired';
}

export function activateOrRenewMembership(params: {
  existing?: CustomerMembership | null;
  customerId: string;
  plan: MembershipPlan;
  paymentMethod: string;
  paidFeeMinor: number;
  invoiceId?: string | null;
  now?: Date;
}): CustomerMembership {
  const { existing, customerId, plan, paymentMethod, paidFeeMinor, invoiceId, now = new Date() } = params;
  if (!plan.active) {
    throw new Error(`Membership plan "${plan.name}" is inactive`);
  }
  if (paidFeeMinor !== plan.feeMinor) {
    throw new Error(
      `Membership charge mismatch: expected ${plan.feeMinor} minor units, received ${paidFeeMinor}`,
    );
  }

  const nowIso = now.toISOString();
  const isCurrentlyActive = existing ? resolveMembershipStatus(existing, now) === 'active' : false;
  const eventType: 'enrollment' | 'renewal' = existing ? 'renewal' : 'enrollment';

  // Renewals while active extend +1 year from current expiry; expired or new start from now.
  const startsAt = isCurrentlyActive && existing ? existing.startsAt : nowIso;
  const expiryAnchor = isCurrentlyActive && existing ? existing.expiresAt : now;
  const expiresAt = addOneYearIso(expiryAnchor);

  const event: MembershipChargeEvent = {
    id: `mem-evt-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    type: eventType,
    planId: plan.id,
    planName: plan.name,
    feeMinor: plan.feeMinor,
    paymentMethod,
    validFrom: isCurrentlyActive && existing ? existing.expiresAt : nowIso,
    validUntil: expiresAt,
    paidAt: nowIso,
    invoiceId: invoiceId ?? null,
  };

  return {
    id: existing?.id ?? `mem-${customerId.slice(0, 8)}-${now.getTime()}`,
    customerId,
    planId: plan.id,
    planName: plan.name,
    discountPercent: plan.discountPercent,
    maxDiscountMinor: plan.maxDiscountMinor ?? null,
    minCartMinor: plan.minCartMinor ?? 0,
    status: 'active',
    startsAt,
    expiresAt,
    lastChargedFeeMinor: plan.feeMinor,
    lastPaidAt: nowIso,
    // Keep track of enrollment invoice so membership discount unlocks only on the next purchase
    enrollmentInvoiceId: eventType === 'enrollment' ? (invoiceId ?? null) : (existing?.enrollmentInvoiceId ?? null),
    renewalCount: existing ? existing.renewalCount + 1 : 0,
    purchasesWithDiscountCount: existing?.purchasesWithDiscountCount ?? 0,
    history: [event, ...(existing?.history ?? [])],
  };
}

export function evaluateMembershipDiscount(params: {
  membership?:
    | Pick<
        CustomerMembership,
        'status' | 'expiresAt' | 'discountPercent' | 'maxDiscountMinor' | 'minCartMinor' | 'enrollmentInvoiceId'
      >
    | null;
  cartSubtotalMinor: number;
  currentInvoiceId?: string | null;
  enrollingInThisCheckout?: boolean;
  now?: Date;
}): MembershipDiscountResult {
  const { membership, cartSubtotalMinor, currentInvoiceId, enrollingInThisCheckout, now = new Date() } = params;
  if (enrollingInThisCheckout) {
    return {
      eligible: false,
      discountMinor: 0,
      discountPercent: 0,
      reason: 'Membership discount applies starting from your next purchase',
    };
  }
  if (!membership) {
    return {
      eligible: false,
      discountMinor: 0,
      discountPercent: 0,
      reason: 'Customer does not have an active membership',
    };
  }
  if (currentInvoiceId && membership.enrollmentInvoiceId === currentInvoiceId) {
    return {
      eligible: false,
      discountMinor: 0,
      discountPercent: 0,
      reason: 'Membership discount applies starting from your next purchase',
    };
  }

  const status = resolveMembershipStatus(membership, now);
  if (status === 'cancelled') {
    return {
      eligible: false,
      discountMinor: 0,
      discountPercent: 0,
      reason: 'Customer membership is cancelled',
    };
  }
  if (status === 'expired') {
    return {
      eligible: false,
      discountMinor: 0,
      discountPercent: 0,
      expiresAt: membership.expiresAt,
      reason: `Membership expired on ${membership.expiresAt.slice(0, 10)}. Renew for 1 year to restore discount.`,
    };
  }
  if (membership.minCartMinor && cartSubtotalMinor < membership.minCartMinor) {
    return {
      eligible: false,
      discountMinor: 0,
      discountPercent: 0,
      expiresAt: membership.expiresAt,
      reason: `Minimum purchase of ${membership.minCartMinor / 100} INR required for membership discount`,
    };
  }

  let discountMinor = percentOfMinor(Math.max(0, cartSubtotalMinor), membership.discountPercent);
  if (membership.maxDiscountMinor && membership.maxDiscountMinor > 0) {
    discountMinor = Math.min(discountMinor, membership.maxDiscountMinor);
  }
  discountMinor = Math.min(discountMinor, Math.max(0, cartSubtotalMinor));

  return {
    eligible: true,
    discountMinor,
    discountPercent: membership.discountPercent,
    expiresAt: membership.expiresAt,
  };
}
