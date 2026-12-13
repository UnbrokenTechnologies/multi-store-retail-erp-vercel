'use client';

import { create } from 'zustand';
import type { InvoiceType, PrintPaperFormat } from '@multi-store-retail-erp/types';
import type { PosCartItem, PosCatalogProduct, PosSplitTender } from '../types/pos';

interface PosStoreState {
  items: PosCartItem[];
  customerId: string | null;
  customerName: string;
  invoiceType: InvoiceType;
  placeOfSupply: string;
  cartDiscountMinor: number;
  applyMembershipDiscount: boolean;
  enrollMembershipPlanId: string | null;
  couponCode: string;
  paperFormat: PrintPaperFormat;
  tenders: PosSplitTender[];
  addItem: (product: PosCatalogProduct, quantity?: number) => void;
  updateQty: (variantId: string, quantity: number) => void;
  removeItem: (variantId: string) => void;
  setItemDiscount: (variantId: string, discountMinor: number) => void;
  setCustomer: (customerId: string | null, customerName: string) => void;
  setInvoiceType: (type: InvoiceType) => void;
  setPlaceOfSupply: (stateCode: string) => void;
  setCartDiscountMinor: (minor: number) => void;
  setApplyMembershipDiscount: (enabled: boolean) => void;
  setEnrollMembershipPlanId: (planId: string | null) => void;
  setCouponCode: (code: string) => void;
  setPaperFormat: (format: PrintPaperFormat) => void;
  setTenders: (tenders: PosSplitTender[]) => void;
  clearCart: () => void;
}

export const usePosCart = create<PosStoreState>((set) => ({
  items: [],
  customerId: null,
  customerName: 'Walk-in Customer',
  invoiceType: 'B2C',
  placeOfSupply: '27',
  cartDiscountMinor: 0,
  applyMembershipDiscount: true,
  enrollMembershipPlanId: null,
  couponCode: '',
  paperFormat: '80mm',
  tenders: [{ id: 'cash-default', method: 'cash', amountMinor: 0 }],
  addItem: (product, quantity = 1) =>
    set((state) => {
      if (product.availableStock <= 0 || quantity <= 0) {
        return state;
      }
      const existing = state.items.find((i) => i.variantId === product.variantId);
      if (existing) {
        const nextQty = Math.min(product.availableStock, existing.quantity + quantity);
        if (nextQty <= existing.quantity) {
          return state;
        }
        return {
          items: state.items.map((i) =>
            i.variantId === product.variantId ? { ...i, quantity: nextQty } : i,
          ),
        };
      }
      const initialQty = Math.min(product.availableStock, quantity);
      return {
        items: [...state.items, { ...product, quantity: initialQty, manualDiscountMinor: 0 }],
      };
    }),
  updateQty: (variantId, quantity) =>
    set((state) => ({
      items:
        quantity <= 0
          ? state.items.filter((i) => i.variantId !== variantId)
          : state.items
              .filter((i) => (i.variantId === variantId ? i.availableStock > 0 : true))
              .map((i) =>
                i.variantId === variantId
                  ? { ...i, quantity: Math.min(i.availableStock, quantity) }
                  : i,
              ),
    })),
  removeItem: (variantId) =>
    set((state) => ({
      items: state.items.filter((i) => i.variantId !== variantId),
    })),
  setItemDiscount: (variantId, discountMinor) =>
    set((state) => ({
      items: state.items.map((i) =>
        i.variantId === variantId ? { ...i, manualDiscountMinor: Math.max(0, discountMinor) } : i,
      ),
    })),
  setCustomer: (customerId, customerName) =>
    set({
      customerId,
      customerName,
      enrollMembershipPlanId: null,
    }),
  setInvoiceType: (invoiceType) => set({ invoiceType }),
  setPlaceOfSupply: (placeOfSupply) => set({ placeOfSupply }),
  setCartDiscountMinor: (cartDiscountMinor) => set({ cartDiscountMinor }),
  setApplyMembershipDiscount: (applyMembershipDiscount) => set({ applyMembershipDiscount }),
  setEnrollMembershipPlanId: (enrollMembershipPlanId) => set({ enrollMembershipPlanId }),
  setCouponCode: (couponCode) => set({ couponCode }),
  setPaperFormat: (paperFormat) => set({ paperFormat }),
  setTenders: (tenders) => set({ tenders }),
  clearCart: () =>
    set({
      items: [],
      cartDiscountMinor: 0,
      enrollMembershipPlanId: null,
      couponCode: '',
      tenders: [{ id: 'cash-default', method: 'cash', amountMinor: 0 }],
    }),
}));
