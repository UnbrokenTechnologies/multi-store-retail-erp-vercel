import { describe, expect, it } from 'vitest';
import {
  activateOrRenewMembership,
  addOneYearIso,
  evaluateMembershipDiscount,
  resolveMembershipStatus,
  type MembershipPlan,
} from '../../packages/promotion-engine/src/index';
import { normalizePhoneKey } from '../../packages/utils/src/index';

const VIP_PLAN: MembershipPlan = {
  id: 'plan-vip-annual',
  name: 'VIP Annual Membership (1 Year)',
  feeMinor: 49900,
  discountPercent: 10,
  validityYears: 1,
  maxDiscountMinor: 50000,
  minCartMinor: 10000,
  active: true,
};

describe('Chargeable & Renewable 1-Year Customer Membership Engine', () => {
  it('calculates 1-year validity including leap-year boundaries', () => {
    expect(addOneYearIso('2026-12-11T09:00:00.000Z')).toBe('2027-12-11T09:00:00.000Z');
    expect(addOneYearIso('2024-02-29T10:00:00.000Z')).toBe('2025-02-28T10:00:00.000Z');
  });

  it('requires exact membership charge and unlocks discount on the next purchase only', () => {
    const enrolledAt = new Date('2026-12-11T09:00:00.000Z');

    expect(() =>
      activateOrRenewMembership({
        customerId: 'cust-1',
        plan: VIP_PLAN,
        paymentMethod: 'cash',
        paidFeeMinor: 10000,
        now: enrolledAt,
      }),
    ).toThrow(/Membership charge mismatch/);

    const membership = activateOrRenewMembership({
      customerId: 'cust-1',
      plan: VIP_PLAN,
      paymentMethod: 'upi',
      paidFeeMinor: 49900,
      invoiceId: 'inv-enroll-1',
      now: enrolledAt,
    });

    expect(membership.status).toBe('active');
    expect(membership.startsAt).toBe('2026-12-11T09:00:00.000Z');
    expect(membership.expiresAt).toBe('2027-12-11T09:00:00.000Z');
    expect(membership.renewalCount).toBe(0);

    // Same enrollment invoice cannot apply membership discount
    const sameBill = evaluateMembershipDiscount({
      membership,
      cartSubtotalMinor: 200000,
      currentInvoiceId: 'inv-enroll-1',
      now: enrolledAt,
    });
    expect(sameBill.eligible).toBe(false);
    expect(sameBill.discountMinor).toBe(0);

    // Next purchase inside 1-year validity gets 10% member discount
    const nextPurchase = evaluateMembershipDiscount({
      membership,
      cartSubtotalMinor: 200000,
      currentInvoiceId: 'inv-next-2',
      now: new Date('2027-01-15T12:00:00.000Z'),
    });
    expect(nextPurchase.eligible).toBe(true);
    expect(nextPurchase.discountMinor).toBe(20000);
  });

  it('blocks discount after 1-year expiry and extends validity +1 year on paid renewal', () => {
    const enrolledAt = new Date('2026-12-11T09:00:00.000Z');
    const membership = activateOrRenewMembership({
      customerId: 'cust-2',
      plan: VIP_PLAN,
      paymentMethod: 'cash',
      paidFeeMinor: 49900,
      now: enrolledAt,
    });

    // Early renewal before expiry adds +1 full year on top of existing expiresAt
    const earlyRenewed = activateOrRenewMembership({
      existing: membership,
      customerId: 'cust-2',
      plan: VIP_PLAN,
      paymentMethod: 'upi',
      paidFeeMinor: 49900,
      now: new Date('2027-11-01T09:00:00.000Z'),
    });
    expect(earlyRenewed.expiresAt).toBe('2028-12-11T09:00:00.000Z');
    expect(earlyRenewed.renewalCount).toBe(1);

    // After expiry, discount is blocked until renewed
    const afterExpiry = new Date('2028-12-12T00:00:00.000Z');
    expect(resolveMembershipStatus(earlyRenewed, afterExpiry)).toBe('expired');
    const expiredEval = evaluateMembershipDiscount({
      membership: earlyRenewed,
      cartSubtotalMinor: 200000,
      now: afterExpiry,
    });
    expect(expiredEval.eligible).toBe(false);
    expect(expiredEval.reason).toContain('expired');

    // Renewing after expiry starts a fresh 1-year term from renewal timestamp
    const postExpiryRenewed = activateOrRenewMembership({
      existing: earlyRenewed,
      customerId: 'cust-2',
      plan: VIP_PLAN,
      paymentMethod: 'credit_card',
      paidFeeMinor: 49900,
      now: afterExpiry,
    });
    expect(postExpiryRenewed.expiresAt).toBe('2029-12-12T00:00:00.000Z');
    expect(postExpiryRenewed.renewalCount).toBe(2);
    expect(
      evaluateMembershipDiscount({
        membership: postExpiryRenewed,
        cartSubtotalMinor: 200000,
        now: new Date('2029-02-01T10:00:00.000Z'),
      }).eligible,
    ).toBe(true);
  });

  it('normalizes customer phone numbers consistently for duplicate contact prevention', () => {
    expect(normalizePhoneKey('9876543210')).toBe('9876543210');
    expect(normalizePhoneKey('+91 98765 43210')).toBe('9876543210');
    expect(normalizePhoneKey('098765-43210')).toBe('9876543210');
    expect(normalizePhoneKey('')).toBe('');
  });
});
