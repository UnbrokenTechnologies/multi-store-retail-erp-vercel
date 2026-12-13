import { createHash } from 'node:crypto';

export type RecoveryMethod =
  | 'smart_date_rollback'
  | 'transaction_reversal'
  | 'store_wise_recovery'
  | 'point_in_time_recovery'
  | 'full_database_restore';

export type RecoveryScopeType =
  | 'company_date_range'
  | 'single_store'
  | 'multi_store'
  | 'all_stores'
  | 'terminal'
  | 'transaction'
  | 'full_database';

export type RecoveryRequestStatus =
  | 'previewed'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'safety_backup_verified'
  | 'executing'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'undone';

export interface IstBusinessWindowUtc {
  businessDate: string;
  startUtcIso: string;
  endUtcIso: string;
  precedingCloseBusinessDate: string;
  precedingCloseUtcIso: string;
}

export function getIstDateString(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid timestamp: ${isoTimestamp}`);
  }
  const ist = new Date(date.getTime() + 330 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())}`;
}

/**
 * Given a business date like 2026-12-12 in Asia/Kolkata (UTC+05:30),
 * returns exact UTC boundaries covering 00:00:00.000 IST .. 23:59:59.999 IST
 * and the closing state timestamp of the preceding day (e.g. 2026-12-11T23:59:59.999+05:30).
 */
export function getIstBusinessWindowUtc(
  fromBusinessDate: string,
  toBusinessDate: string = fromBusinessDate,
): IstBusinessWindowUtc {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromBusinessDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toBusinessDate)) {
    throw new Error('Business dates must use YYYY-MM-DD format');
  }
  if (toBusinessDate < fromBusinessDate) {
    throw new Error('toBusinessDate cannot precede fromBusinessDate');
  }

  const startIst = new Date(`${fromBusinessDate}T00:00:00.000+05:30`);
  const endIst = new Date(`${toBusinessDate}T23:59:59.999+05:30`);
  const precedingCloseUtc = new Date(startIst.getTime() - 1);
  const precedingDate = getIstDateString(precedingCloseUtc.toISOString());

  return {
    businessDate: fromBusinessDate,
    startUtcIso: startIst.toISOString(),
    endUtcIso: endIst.toISOString(),
    precedingCloseBusinessDate: precedingDate,
    precedingCloseUtcIso: precedingCloseUtc.toISOString(),
  };
}

export interface RecoveryRecordSnapshot {
  salesInvoices: Array<{
    id: string;
    invoice_no?: string | null;
    location_id: string;
    customer_id?: string | null;
    total_minor: number;
    status: string;
    created_at: string;
  }>;
  salesReturns: Array<{
    id: string;
    invoice_id: string;
    status: string;
    created_at: string;
  }>;
  salesPayments: Array<{
    id: string;
    invoice_id: string;
    method: string;
    provider?: string | null;
    amount_minor: number;
    status: string;
  }>;
  goodsReceipts: Array<{
    id: string;
    purchase_order_id: string;
    document_no: string;
    created_at: string;
  }>;
  stockMovements: Array<{
    id: string;
    location_id: string;
    variant_id: string;
    quantity_delta: number;
    reason: string;
    created_at: string;
  }>;
  stockTransfers: Array<{
    id: string;
    source_id: string;
    destination_id: string;
    status: string;
    created_at: string;
  }>;
  cashSessions: Array<{
    id: string;
    register_id: string;
    closed_at?: string | null;
    created_at: string;
  }>;
  pendingSyncEvents: Array<{
    id: string;
    device_id: string;
    event_key: string;
    status: string;
    created_at: string;
  }>;
  loyaltyTransactions: Array<{ id: string; customer_id: string; points_delta: number }>;
  storeCreditEntries: Array<{ id: string; customer_id: string; delta_minor: number }>;
  subsequentSalesInvoicesCount: number;
  latestDatabaseMutationIso?: string | null;
  filedGstPeriods?: string[];
  closedFinancialYears?: number[];
}

export interface RecoveryImpactReport {
  planHash: string;
  method: RecoveryMethod;
  scopeType: RecoveryScopeType;
  targetWindow: IstBusinessWindowUtc | null;
  affectedLocationIds: string[];
  affectedCounts: {
    salesInvoices: number;
    salesReturns: number;
    salesPayments: number;
    goodsReceipts: number;
    stockMovements: number;
    stockTransfers: number;
    cashSessions: number;
    pendingSyncEvents: number;
    loyaltyTransactions: number;
    storeCreditEntries: number;
  };
  preservedSubsequentInvoicesCount: number;
  affectedSalesTotalMinor: number;
  affectedCustomerIds: string[];
  nonCashSettlementWarnings: string[];
  downstreamDependencies: string[];
  crossStoreDependencies: Array<{
    transferId: string;
    sourceId: string;
    destinationId: string;
    status: string;
  }>;
  statutoryWarnings: string[];
  requiresScopeExpansionApproval: boolean;
  requiresDualControlApproval: boolean;
  requiresClosedPeriodOverride: boolean;
  blockedReasons: string[];
  recommendedAction: string;
}

export function computeDeterministicPlanHash(input: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify(input)).digest('hex').slice(0, 32);
}

export function analyzeRecoveryImpact(params: {
  method: RecoveryMethod;
  scopeType: RecoveryScopeType;
  window: IstBusinessWindowUtc | null;
  requestedLocationIds: string[];
  snapshot: RecoveryRecordSnapshot;
  expandCrossStoreScope?: boolean;
  allowClosedPeriodOverride?: boolean;
}): RecoveryImpactReport {
  const { snapshot, requestedLocationIds } = params;
  const affectedInvoiceIds = new Set(snapshot.salesInvoices.map((i) => i.id));
  const locSet = new Set<string>(requestedLocationIds);
  for (const inv of snapshot.salesInvoices) locSet.add(inv.location_id);
  for (const mv of snapshot.stockMovements) locSet.add(mv.location_id);

  // Downstream return dependencies (returns referencing affected invoices created outside or inside window)
  const downstreamDependencies: string[] = [];
  for (const ret of snapshot.salesReturns) {
    if (affectedInvoiceIds.has(ret.invoice_id)) {
      downstreamDependencies.push(
        `Sales Return ${ret.id} references invoice ${ret.invoice_id} (must be reversed before or with invoice)`,
      );
    }
  }

  // Payment gateway settlement/refund safety warnings
  const nonCashSettlementWarnings: string[] = [];
  for (const p of snapshot.salesPayments) {
    if (p.method !== 'cash' && p.status === 'paid') {
      nonCashSettlementWarnings.push(
        `Electronic payment ${p.id} (${p.method}${p.provider ? `/${p.provider}` : ''}) of ${(p.amount_minor / 100).toFixed(2)} INR requires verified provider refund/reconciliation—database reversal will NOT auto-refund external gateways.`,
      );
    }
  }

  // Cross-store transfer dependencies for store-wise recovery
  const requestedLocSet = new Set(requestedLocationIds);
  const crossStoreDependencies = snapshot.stockTransfers
    .filter((t) => {
      if (requestedLocSet.size === 0) return false;
      const srcIn = requestedLocSet.has(t.source_id);
      const dstIn = requestedLocSet.has(t.destination_id);
      return srcIn !== dstIn;
    })
    .map((t) => ({
      transferId: t.id,
      sourceId: t.source_id,
      destinationId: t.destination_id,
      status: t.status,
    }));

  const requiresScopeExpansionApproval = crossStoreDependencies.length > 0;
  const blockedReasons: string[] = [];
  if (requiresScopeExpansionApproval && !params.expandCrossStoreScope) {
    blockedReasons.push(
      `${crossStoreDependencies.length} inter-store transfer(s) span outside the selected store scope; enable cross-store scope expansion approval to proceed safely.`,
    );
  }

  // Statutory GST filed-period and FY closed checks
  const statutoryWarnings: string[] = [];
  let requiresClosedPeriodOverride = false;
  if (params.window) {
    const ym = params.window.businessDate.slice(0, 7);
    if (snapshot.filedGstPeriods?.includes(ym)) {
      requiresClosedPeriodOverride = true;
      statutoryWarnings.push(
        `Period ${ym} is marked as GST-filed. Reversals must use legal Credit/Debit Notes and accountant review rather than deleting invoices.`,
      );
    }
    const [yStr, mStr] = params.window.businessDate.split('-');
    const fyStartYear = Number(mStr) >= 4 ? Number(yStr) : Number(yStr) - 1;
    if (snapshot.closedFinancialYears?.includes(fyStartYear)) {
      requiresClosedPeriodOverride = true;
      statutoryWarnings.push(
        `Financial Year ${fyStartYear}-${(fyStartYear + 1).toString().slice(-2)} is closed. Explicit closed-period administrator override is required.`,
      );
    }
  }

  if (requiresClosedPeriodOverride && !params.allowClosedPeriodOverride) {
    blockedReasons.push(
      'Target window touches a filed GST period or closed Financial Year; confirm allowClosedPeriodOverride after accountant review.',
    );
  }

  if (snapshot.pendingSyncEvents.length > 0) {
    statutoryWarnings.push(
      `${snapshot.pendingSyncEvents.length} offline POS sync event(s) are unacknowledged/open and will be quarantined across recovery epoch bump without deletion.`,
    );
  }

  const requiresDualControlApproval =
    params.method === 'full_database_restore' ||
    params.method === 'point_in_time_recovery' ||
    requiresScopeExpansionApproval ||
    requiresClosedPeriodOverride ||
    snapshot.salesInvoices.length >= 25;

  const affectedSalesTotalMinor = snapshot.salesInvoices.reduce(
    (sum, i) => sum + Number(i.total_minor || 0),
    0,
  );
  const affectedCustomerIds = Array.from(
    new Set(
      snapshot.salesInvoices
        .map((i) => i.customer_id)
        .filter((x): x is string => Boolean(x)),
    ),
  );

  const planHash = computeDeterministicPlanHash({
    method: params.method,
    scopeType: params.scopeType,
    window: params.window,
    requestedLocationIds: [...requestedLocationIds].sort(),
    invoiceIds: snapshot.salesInvoices.map((i) => i.id).sort(),
    movementIds: snapshot.stockMovements.map((m) => m.id).sort(),
    transferIds: snapshot.stockTransfers.map((t) => t.id).sort(),
    grnIds: snapshot.goodsReceipts.map((g) => g.id).sort(),
    latestDatabaseMutationIso: snapshot.latestDatabaseMutationIso ?? null,
    subsequentSalesInvoicesCount: snapshot.subsequentSalesInvoicesCount,
  });

  const recommendedAction =
    params.method === 'full_database_restore'
      ? 'Full Database Restore requires mandatory pre-restore safety backup, central maintenance mode, staging restore drill, and dual-control approval.'
      : `Smart compensating reversal keeps all ${snapshot.subsequentSalesInvoicesCount} subsequent valid transaction(s), original invoice numbers, and audit logs intact while offsetting affected balances.`;

  return {
    planHash,
    method: params.method,
    scopeType: params.scopeType,
    targetWindow: params.window,
    affectedLocationIds: Array.from(locSet),
    affectedCounts: {
      salesInvoices: snapshot.salesInvoices.length,
      salesReturns: snapshot.salesReturns.length,
      salesPayments: snapshot.salesPayments.length,
      goodsReceipts: snapshot.goodsReceipts.length,
      stockMovements: snapshot.stockMovements.length,
      stockTransfers: snapshot.stockTransfers.length,
      cashSessions: snapshot.cashSessions.length,
      pendingSyncEvents: snapshot.pendingSyncEvents.length,
      loyaltyTransactions: snapshot.loyaltyTransactions.length,
      storeCreditEntries: snapshot.storeCreditEntries.length,
    },
    preservedSubsequentInvoicesCount: snapshot.subsequentSalesInvoicesCount,
    affectedSalesTotalMinor,
    affectedCustomerIds,
    nonCashSettlementWarnings,
    downstreamDependencies,
    crossStoreDependencies,
    statutoryWarnings,
    requiresScopeExpansionApproval,
    requiresDualControlApproval,
    requiresClosedPeriodOverride,
    blockedReasons,
    recommendedAction,
  };
}

export function evaluateRecoveryGovernance(params: {
  method: RecoveryMethod;
  status: RecoveryRequestStatus;
  requestedByEmployeeId: string;
  approvedByEmployeeId?: string | null;
  executorEmployeeId: string;
  requiresDualControlApproval: boolean;
  preRestoreBackupVerified: boolean;
  planHashAtRequest: string;
  latestPlanHash: string;
}): { allowed: boolean; errors: string[] } {
  const errors: string[] = [];

  if (params.planHashAtRequest !== params.latestPlanHash) {
    errors.push(
      'Recovery plan invalidated because underlying business data changed since preview; generate a fresh impact preview.',
    );
  }

  if (params.status !== 'approved' && params.status !== 'safety_backup_verified') {
    errors.push(`Recovery request must be approved before execution (current status: '${params.status}')`);
  }

  if (
    params.requiresDualControlApproval &&
    params.approvedByEmployeeId &&
    params.approvedByEmployeeId === params.requestedByEmployeeId
  ) {
    errors.push('Separation of duties violation: high-risk recovery cannot be self-approved by requester');
  }

  if (!params.preRestoreBackupVerified) {
    errors.push('Mandatory pre-restore safety backup failed or is unverified; recovery execution is blocked');
  }

  return {
    allowed: errors.length === 0,
    errors,
  };
}

export function validateRecoveryInvariants(params: {
  stockBalances: Array<{ location_id: string; variant_id: string; quantity: number }>;
  auditLogsIntact: boolean;
  statutoryInvoiceNumbersPreserved: boolean;
  documentSequencesMonotonic: boolean;
  paymentLedgerBalanced: boolean;
}): { valid: boolean; violations: string[] } {
  const violations: string[] = [];

  const negativeStock = params.stockBalances.filter((b) => Number(b.quantity) < 0);
  if (negativeStock.length > 0) {
    violations.push(`Negative stock detected on ${negativeStock.length} store/variant balance(s)`);
  }
  if (!params.auditLogsIntact) {
    violations.push('Audit log integrity invariant failed');
  }
  if (!params.statutoryInvoiceNumbersPreserved) {
    violations.push('Original statutory invoice numbers were altered or deleted');
  }
  if (!params.documentSequencesMonotonic) {
    violations.push('Document numbering sequences moved backward');
  }
  if (!params.paymentLedgerBalanced) {
    violations.push('Payment / credit note reconciliation imbalance detected');
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}
