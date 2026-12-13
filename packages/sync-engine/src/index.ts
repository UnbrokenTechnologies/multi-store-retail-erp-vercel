export type SyncEventStatus = 'queued' | 'syncing' | 'synced' | 'conflict' | 'failed';

export type OfflineAllowedOperation = 'offline_cash_sale' | 'offline_customer_draft';

export interface OfflineOutboxEvent<TPayload = Record<string, unknown>> {
  localId: string;
  eventKey: string;
  deviceId: string;
  locationId: string;
  operation: OfflineAllowedOperation;
  payload: TPayload;
  createdAt: string;
  attempts: number;
  nextRetryAt?: string;
  status: SyncEventStatus;
  errorMessage?: string;
  recoveryEpoch?: number;
  syncGeneration?: string;
  masterDataVersion?: string;
  localSequence?: number;
}

export interface RecoverySyncEpochState {
  epochNumber: number;
  syncGeneration: string;
  masterDataVersion: string;
  maintenanceActive: boolean;
  lockedLocationIds: string[];
  lockedRegisterIds: string[];
  reversedInvoiceIds?: string[];
}

export interface SyncGenerationEvaluation {
  accepted: boolean;
  quarantine: boolean;
  reason?: string;
}

export function validateSyncEpochAndGeneration(params: {
  deviceEpoch?: number;
  deviceSyncGeneration?: string;
  locationId: string;
  registerId?: string | null;
  epochState: RecoverySyncEpochState;
}): SyncGenerationEvaluation {
  const { epochState } = params;
  if (
    epochState.maintenanceActive &&
    (epochState.lockedLocationIds.length === 0 ||
      epochState.lockedLocationIds.includes(params.locationId) ||
      (params.registerId && epochState.lockedRegisterIds.includes(params.registerId)))
  ) {
    return {
      accepted: false,
      quarantine: true,
      reason: 'Central or store maintenance mode active; offline event preserved in quarantine for post-recovery reconciliation',
    };
  }
  if (
    typeof params.deviceEpoch === 'number' &&
    params.deviceEpoch < epochState.epochNumber
  ) {
    return {
      accepted: false,
      quarantine: true,
      reason: `Stale recovery epoch (${params.deviceEpoch} < ${epochState.epochNumber}); device must download latest master data and reconcile`,
    };
  }
  if (
    params.deviceSyncGeneration &&
    params.deviceSyncGeneration !== epochState.syncGeneration
  ) {
    return {
      accepted: false,
      quarantine: true,
      reason: `Stale sync generation (${params.deviceSyncGeneration} != ${epochState.syncGeneration})`,
    };
  }
  return { accepted: true, quarantine: false };
}

export interface OfflineSessionTokenPayload {
  deviceId: string;
  employeeId: string;
  tenantId: string;
  locationId: string;
  issuedAt: number;
  expiresAt: number;
}

export function isOfflineSessionValid(session: OfflineSessionTokenPayload, nowMs = Date.now()): boolean {
  return session.expiresAt > nowMs && session.issuedAt <= nowMs;
}

export function computeBackoffMs(attempts: number, baseMs = 1000, maxMs = 60000): number {
  const exp = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attempts)));
  return Math.round(exp);
}

/**
 * Offline mode strictly forbids marking unverified UPI/Card/Wallet payments as paid.
 * Only cash (or pre-authorized offline cash limit) is permitted in offline mode.
 */
export function assertOfflinePaymentAllowed(methods: string[]): void {
  const disallowed = methods.filter((m) => m !== 'cash');
  if (disallowed.length > 0) {
    throw new Error(
      `Offline billing only permits cash tenders; non-cash methods (${disallowed.join(', ')}) require online verification`,
    );
  }
}

export interface SyncProcessOutcome {
  eventKey: string;
  status: 'synced' | 'duplicate' | 'conflict' | 'rejected';
  conflictReason?: string;
}

export function detectStockConflict(params: {
  centralAvailableQty: number;
  offlineDeductedQty: number;
}): { hasConflict: boolean; reason?: string } {
  if (params.offlineDeductedQty > params.centralAvailableQty) {
    return {
      hasConflict: true,
      reason: `Central stock (${params.centralAvailableQty}) is less than offline billed quantity (${params.offlineDeductedQty})`,
    };
  }
  return { hasConflict: false };
}
