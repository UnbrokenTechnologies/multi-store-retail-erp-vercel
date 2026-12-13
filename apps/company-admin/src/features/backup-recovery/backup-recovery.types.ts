export interface BackupOverviewResponse {
  metrics: {
    backupHealth: 'healthy' | 'degraded' | 'warning' | 'not_initialized';
    lastSuccessfulBackupAt: string | null;
    lastBackupDurationMs: number | null;
    lastBackupSizeBytes: number;
    lastVerificationStatus: 'verified' | 'failed' | 'none';
    nextScheduledBackupIst: string;
    dueSchedulesNow: string[];
    missedSchedulesNow: string[];
    totalSnapshots: number;
    totalStorageBytes: number;
    storageQuotaMb: number;
    storageUsagePercent: number;
    failedBackupsCount: number;
    localPosDevicesReporting: number;
    stalePosDevicesCount: number;
    recoveryEpoch: number;
    rpoTargetHours: number;
    rtoTargetMinutes: number;
    actualRpoMeasuredHours: number | null;
  };
  settings: BackupSettingsDto;
  artifacts: BackupArtifactDto[];
  jobs: BackupJobDto[];
  verifications: Array<{
    id: string;
    artifactId: string;
    verified: boolean;
    notes: string;
    verifiedAt: string;
  }>;
  localDevices: Array<{
    deviceId: string;
    locationId: string;
    lastBackupId: string;
    triggerType: string;
    storageType: 'sqlite' | 'indexeddb';
    checksumSha256: string;
    sizeBytes: number;
    pendingOutboxCount: number;
    verified: boolean;
    encrypted: boolean;
    recoveryEpoch: number;
    reportedAt: string;
  }>;
  notifications: Array<{
    id: string;
    severity: 'info' | 'warning' | 'error';
    eventType: string;
    title: string;
    message: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    employeeId: string | null;
    action: string;
    targetType: string;
    targetId: string | null;
    createdAt: string;
    details: Record<string, unknown>;
  }>;
}

export interface BackupSettingsDto {
  timezone: string;
  autoDailyEnabled: boolean;
  dailyBackupTimeIst: string;
  autoWeeklyEnabled: boolean;
  weeklyDayOfWeek: number;
  autoMonthlyEnabled: boolean;
  autoFyEndEnabled: boolean;
  localPosHourlyEnabled: boolean;
  storeClosingBackupEnabled: boolean;
  storageProvider: 'local_encrypted' | 'supabase_private' | 's3_compatible';
  offsiteCopyEnabled: boolean;
  compressionEnabled: boolean;
  encryptionRequired: boolean;
  retentionDailyDays: number;
  retentionWeeklyWeeks: number;
  retentionMonthlyMonths: number;
  retentionLocalPosDays: number;
  retentionPreRestoreDays: number;
  retentionFinancialYears: number;
  storageQuotaMb: number;
  rpoTargetHours: number;
  rtoTargetMinutes: number;
  notifyOnSuccess: boolean;
  notifyOnFailure: boolean;
  notificationEmails: string[];
  hasDedicatedEncryptionKey?: boolean;
  databaseUrlConfigured?: boolean;
}

export interface BackupArtifactDto {
  id: string;
  backupJobId: string;
  backupType: string;
  storageProvider: string;
  storagePath: string;
  offsiteStoragePath: string | null;
  supabaseStoragePath: string | null;
  pgDumpIncluded: boolean;
  plaintextSha256: string;
  ciphertextSha256: string;
  rawSizeBytes: number;
  compressedSizeBytes: number;
  encryptedSizeBytes: number;
  schemaVersion: string;
  appVersion: string;
  tableCounts: Record<string, number>;
  verified: boolean;
  lastVerifiedAt: string | null;
  verificationNotes: string | null;
  legalHold: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export interface BackupJobDto {
  id: string;
  backupType: string;
  status: string;
  storageProvider: string;
  triggerReason: string;
  durationMs: number | null;
  artifactId: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface RestorePointsResponse {
  pitrAvailable: boolean;
  pitrStatusNote: string;
  earliestAvailableRecoveryPoint: string | null;
  latestAvailableRecoveryPoint: string | null;
  estimatedRecoveryTimeMinutes: number;
  recoveryEpoch: number;
  syncGeneration: string;
  maintenanceActive: boolean;
  snapshots: Array<{
    id: string;
    pointType: string;
    label: string;
    timestamp: string;
    encryptedSizeBytes: number;
    ciphertextSha256: string;
    verified: boolean;
  }>;
  limitations: string[];
}

export interface RecoveryImpactReportDto {
  planHash: string;
  method: string;
  scopeType: string;
  targetWindow: {
    businessDate: string;
    startUtcIso: string;
    endUtcIso: string;
    precedingCloseBusinessDate: string;
    precedingCloseUtcIso: string;
  } | null;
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
  };
  preservedSubsequentInvoicesCount: number;
  affectedSalesTotalMinor: number;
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

export interface RestoreRequestDto {
  id: string;
  method: string;
  scopeType: string;
  fromBusinessDate?: string;
  toBusinessDate?: string;
  reason: string;
  planHash: string;
  status: string;
  requiresDualControl: boolean;
  requestedByEmployeeId: string;
  approvedByEmployeeId?: string | null;
  impact: RecoveryImpactReportDto;
  createdAt: string;
}

export interface RestoreJobDto {
  id: string;
  restoreRequestId: string;
  method: string;
  scopeType: string;
  safetyBackupArtifactId: string;
  preEpoch: number;
  postEpoch: number;
  status: string;
  manualGatewayWarnings: string[];
  rollbackTransactions: Array<{
    id: string;
    originalEntityType: string;
    originalEntityId: string;
    originalDocumentNo?: string | null;
    compensatingEntityType: string;
    compensatingDocumentNo?: string | null;
    amountMinor: number;
  }>;
  validationReport: {
    valid: boolean;
    violations: string[];
    preservedSubsequentInvoicesCount: number;
    quarantinedSyncEventsCount: number;
    operatorRunbookRequired: boolean;
    notes?: string;
  };
  completedAt: string;
}

export interface SyncQuarantineDto {
  id: string;
  deviceId: string;
  locationId: string;
  eventKey: string;
  deviceEpoch: number;
  serverEpoch: number;
  reason: string;
  status: string;
  resolutionNotes?: string | null;
  createdAt: string;
}
