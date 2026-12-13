export type AuditSessionStatus =
  | 'draft'
  | 'in_progress'
  | 'submitted'
  | 'recount_requested'
  | 'approved'
  | 'rejected';

export interface AuditCountLine {
  variantId: string;
  expectedQuantity: number;
  countedQuantity: number;
  damagedQuantity?: number;
  unitCostMinor?: number;
}

export interface AuditVarianceResult {
  variantId: string;
  expectedQuantity: number;
  countedQuantity: number;
  damagedQuantity: number;
  varianceQuantity: number;
  classification: 'exact' | 'missing' | 'excess' | 'damaged';
  varianceValueMinor: number;
}

export function calculateAuditVariances(lines: AuditCountLine[]): {
  items: AuditVarianceResult[];
  totalExpected: number;
  totalCounted: number;
  totalVarianceQuantity: number;
  missingCount: number;
  excessCount: number;
  totalVarianceValueMinor: number;
} {
  const items: AuditVarianceResult[] = lines.map((line) => {
    const damaged = Math.max(0, line.damagedQuantity ?? 0);
    const varianceQuantity = Number((line.countedQuantity - line.expectedQuantity).toFixed(3));
    let classification: AuditVarianceResult['classification'] = 'exact';
    if (damaged > 0 && varianceQuantity === 0) classification = 'damaged';
    else if (varianceQuantity < 0) classification = 'missing';
    else if (varianceQuantity > 0) classification = 'excess';

    const unitCost = line.unitCostMinor ?? 0;
    const varianceValueMinor = Math.round(varianceQuantity * unitCost);

    return {
      variantId: line.variantId,
      expectedQuantity: line.expectedQuantity,
      countedQuantity: line.countedQuantity,
      damagedQuantity: damaged,
      varianceQuantity,
      classification,
      varianceValueMinor,
    };
  });

  return {
    items,
    totalExpected: items.reduce((s, i) => s + i.expectedQuantity, 0),
    totalCounted: items.reduce((s, i) => s + i.countedQuantity, 0),
    totalVarianceQuantity: Number(items.reduce((s, i) => s + i.varianceQuantity, 0).toFixed(3)),
    missingCount: items.filter((i) => i.classification === 'missing').length,
    excessCount: items.filter((i) => i.classification === 'excess').length,
    totalVarianceValueMinor: items.reduce((s, i) => s + i.varianceValueMinor, 0),
  };
}

/**
 * Dual-control guard: prevents duplicate approvals and optionally prevents self-approval
 * when separation of counting & approval duties is enforced.
 */
export function validateAuditApprovalDecision(params: {
  currentStatus: AuditSessionStatus;
  countedByEmployeeIds: string[];
  approverEmployeeId: string;
  allowSelfApproval?: boolean;
}): void {
  if (params.currentStatus === 'approved' || params.currentStatus === 'rejected') {
    throw new Error(`Audit session already finalized with status '${params.currentStatus}'`);
  }
  if (params.currentStatus !== 'submitted' && params.currentStatus !== 'in_progress') {
    throw new Error(`Audit session in status '${params.currentStatus}' cannot be decided`);
  }
  if (
    !params.allowSelfApproval &&
    params.countedByEmployeeIds.length > 0 &&
    params.countedByEmployeeIds.includes(params.approverEmployeeId)
  ) {
    throw new Error('Separation of duties: stock counter cannot approve their own audit session');
  }
}
