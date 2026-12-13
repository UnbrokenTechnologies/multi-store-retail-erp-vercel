import { multiplyQuantityMinor } from '@multi-store-retail-erp/utils';

export type PurchaseOrderStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'partially_received'
  | 'received'
  | 'rejected'
  | 'cancelled';

const ALLOWED_PO_TRANSITIONS: Record<PurchaseOrderStatus, PurchaseOrderStatus[]> = {
  draft: ['pending_approval', 'approved', 'cancelled'],
  pending_approval: ['approved', 'rejected', 'cancelled'],
  approved: ['partially_received', 'received', 'cancelled'],
  partially_received: ['partially_received', 'received'],
  received: [],
  rejected: [],
  cancelled: [],
};

export function assertPoTransition(from: PurchaseOrderStatus, to: PurchaseOrderStatus): void {
  if (!ALLOWED_PO_TRANSITIONS[from]?.includes(to)) {
    throw new Error(`Invalid purchase order status transition: ${from} -> ${to}`);
  }
}

export interface PurchaseLineItem {
  variantId: string;
  orderedQuantity: number;
  receivedSoFarQuantity: number;
  unitCostMinor: number;
}

export interface GrnReceiptInput {
  variantId: string;
  receiveQuantity: number;
}

export function evaluateGoodsReceiptProgress(
  poLines: PurchaseLineItem[],
  receiptLines: GrnReceiptInput[],
): {
  nextStatus: 'partially_received' | 'received';
  totalReceiptMinor: number;
  lineSummary: Array<{ variantId: string; ordered: number; totalReceived: number; remaining: number }>;
} {
  const poMap = new Map(poLines.map((l) => [l.variantId, l]));
  let totalReceiptMinor = 0;

  const updatedTotals = new Map<string, number>();
  for (const line of poLines) {
    updatedTotals.set(line.variantId, line.receivedSoFarQuantity);
  }

  for (const rec of receiptLines) {
    const poLine = poMap.get(rec.variantId);
    if (!poLine) {
      throw new Error(`Variant ${rec.variantId} is not present in purchase order`);
    }
    if (!Number.isFinite(rec.receiveQuantity) || rec.receiveQuantity <= 0) {
      throw new Error(`Invalid receiving quantity for variant ${rec.variantId}`);
    }
    const nextQty = (updatedTotals.get(rec.variantId) ?? 0) + rec.receiveQuantity;
    if (nextQty > poLine.orderedQuantity + 1e-9) {
      throw new Error(
        `Over-receiving rejected for variant ${rec.variantId}: ordered ${poLine.orderedQuantity}, total ${nextQty}`,
      );
    }
    updatedTotals.set(rec.variantId, nextQty);
    totalReceiptMinor += multiplyQuantityMinor(rec.receiveQuantity, poLine.unitCostMinor);
  }

  const lineSummary = poLines.map((l) => {
    const totalReceived = updatedTotals.get(l.variantId) ?? 0;
    return {
      variantId: l.variantId,
      ordered: l.orderedQuantity,
      totalReceived,
      remaining: Math.max(0, Number((l.orderedQuantity - totalReceived).toFixed(3))),
    };
  });

  const allComplete = lineSummary.every((l) => l.remaining <= 1e-9);
  return {
    nextStatus: allComplete ? 'received' : 'partially_received',
    totalReceiptMinor,
    lineSummary,
  };
}
