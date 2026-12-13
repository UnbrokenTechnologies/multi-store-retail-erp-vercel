import { describe, expect, it } from 'vitest';
import {
  buildNonDbResourceManifest,
  evaluateDueSchedulesIst,
  evaluateRetentionExpiry,
  getIstClockParts,
  packageEncryptedBackup,
  signBackupDownloadToken,
  verifyAndUnpackEncryptedBackup,
  verifyBackupDownloadToken,
} from '../../packages/backup-engine/src/index';
import {
  analyzeRecoveryImpact,
  evaluateRecoveryGovernance,
  getIstBusinessWindowUtc,
  getIstDateString,
  validateRecoveryInvariants,
} from '../../packages/recovery-engine/src/index';
import { validateSyncEpochAndGeneration } from '../../packages/sync-engine/src/index';

const MASTER_KEY = 'enterprise-dr-test-master-key-2026!';

describe('Enterprise Backup & Recovery Engine', () => {
  it('packages gzip + AES-256-GCM backups and rejects corrupted or tampered files', () => {
    const sampleSnapshot = {
      company: 'UBT Retail',
      exportedAt: '2026-12-12T06:00:00.000Z',
      salesInvoices: [{ id: 'inv-1', totalMinor: 250000 }],
    };

    const packaged = packageEncryptedBackup(sampleSnapshot, MASTER_KEY);
    expect(packaged.encryptedSizeBytes).toBeGreaterThan(0);
    expect(packaged.plaintextSha256).toHaveLength(64);
    expect(packaged.ciphertextSha256).toHaveLength(64);
    expect(packaged.envelopeJson).not.toContain('UBT Retail');

    const verified = verifyAndUnpackEncryptedBackup({
      envelopeRaw: packaged.envelopeJson,
      masterKeyMaterial: MASTER_KEY,
      expectedCiphertextSha256: packaged.ciphertextSha256,
      expectedPlaintextSha256: packaged.plaintextSha256,
    });
    expect(verified.valid).toBe(true);
    expect(verified.data).toEqual(sampleSnapshot);

    // Reject tampered ciphertext
    const parsedEnv = JSON.parse(packaged.envelopeJson) as Record<string, string>;
    parsedEnv.ciphertextBase64 = Buffer.from('corrupted-bytes').toString('base64');
    const corrupted = verifyAndUnpackEncryptedBackup({
      envelopeRaw: JSON.stringify(parsedEnv),
      masterKeyMaterial: MASTER_KEY,
      expectedCiphertextSha256: packaged.ciphertextSha256,
    });
    expect(corrupted.valid).toBe(false);

    // Reject wrong key material
    const wrongKey = verifyAndUnpackEncryptedBackup({
      envelopeRaw: packaged.envelopeJson,
      masterKeyMaterial: 'wrong-key-material-123456',
      expectedCiphertextSha256: packaged.ciphertextSha256,
    });
    expect(wrongKey.valid).toBe(false);
  });

  it('evaluates Asia/Kolkata 00:00 daily, Sunday weekly, month-end, FY-end, and missed schedules', () => {
    // 2026-12-13 02:30 IST == 2026-12-12T21:00:00Z (Sunday in IST, > 90m after 00:00 IST)
    const sundayMorningIst = new Date('2026-12-12T21:00:00.000Z');
    const clock = getIstClockParts(sundayMorningIst);
    expect(clock.dateStr).toBe('2026-12-13');
    expect(clock.dayOfWeek).toBe(0);

    const scheduleEval = evaluateDueSchedulesIst({
      now: sundayMorningIst,
      dailyTimeIst: '00:00',
      weeklyDayOfWeek: 0,
      lastCompletedByType: { daily: '2026-12-11T19:00:00.000Z' },
    });
    expect(scheduleEval.dueTypes).toContain('daily');
    expect(scheduleEval.dueTypes).toContain('weekly');
    expect(scheduleEval.missedTypes).toContain('daily');

    // FY-end March 31 check (2027-03-31 01:00 IST == 2027-03-30T19:30:00Z)
    const fyEndEval = evaluateDueSchedulesIst({
      now: new Date('2027-03-30T19:30:00.000Z'),
      dailyTimeIst: '00:00',
      weeklyDayOfWeek: 0,
      lastCompletedByType: {},
    });
    expect(fyEndEval.dueTypes).toContain('fy_end');
    expect(fyEndEval.dueTypes).toContain('monthly');
  });

  it('enforces retention rules keeping pre_restore >= 90 days and preserving legalHold / fy_end backups', () => {
    const now = new Date('2026-12-13T00:00:00.000Z');
    const result = evaluateRetentionExpiry(
      [
        { id: 'daily-old', backupType: 'daily', createdAtIso: '2026-10-01T00:00:00.000Z', sizeBytes: 1000 },
        { id: 'daily-recent', backupType: 'daily', createdAtIso: '2026-12-10T00:00:00.000Z', sizeBytes: 1000 },
        { id: 'pre-restore-60d', backupType: 'pre_restore', createdAtIso: '2026-10-14T00:00:00.000Z', sizeBytes: 2000 },
        { id: 'fy-end-old', backupType: 'fy_end', createdAtIso: '2024-03-31T18:30:00.000Z', sizeBytes: 3000 },
        { id: 'held-daily', backupType: 'daily', createdAtIso: '2025-01-01T00:00:00.000Z', legalHold: true, sizeBytes: 4000 },
      ],
      {
        retentionDailyDays: 30,
        retentionWeeklyWeeks: 12,
        retentionMonthlyMonths: 12,
        retentionLocalPosDays: 7,
        retentionPreRestoreDays: 90,
        retentionFinancialYears: 8,
      },
      now,
    );

    expect(result.expiredIds).toEqual(['daily-old']);
    expect(result.retainedIds).toContain('daily-recent');
    expect(result.retainedIds).toContain('pre-restore-60d');
    expect(result.retainedIds).toContain('fy-end-old');
    expect(result.retainedIds).toContain('held-daily');
  });

  it('signs and verifies short-lived HMAC download tokens and builds non-DB resource manifest', () => {
    const token = signBackupDownloadToken({
      backupId: 'bak-1',
      employeeId: 'emp-1',
      expiresAtMs: 2_000_000_000_000,
      signingSecret: 'download-secret-key',
    });
    expect(
      verifyBackupDownloadToken({
        token,
        backupId: 'bak-1',
        employeeId: 'emp-1',
        signingSecret: 'download-secret-key',
        nowMs: 1_900_000_000_000,
      }),
    ).toBe(true);
    expect(
      verifyBackupDownloadToken({
        token,
        backupId: 'bak-2',
        employeeId: 'emp-1',
        signingSecret: 'download-secret-key',
        nowMs: 1_900_000_000_000,
      }),
    ).toBe(false);
    expect(
      verifyBackupDownloadToken({
        token,
        backupId: 'bak-1',
        employeeId: 'emp-1',
        signingSecret: 'download-secret-key',
        nowMs: 2_100_000_000_000,
      }),
    ).toBe(false);

    const manifest = buildNonDbResourceManifest({ storageBucketNames: ['erp-backups'] });
    expect(manifest.storageBucketsCount).toBe(1);
    expect(manifest.logicalDumpLimitations.length).toBeGreaterThan(0);
  });

  it('computes IST business windows accurately for smart date rollback (12-12-2026 -> 11-12-2026 closing)', () => {
    const window = getIstBusinessWindowUtc('2026-12-12', '2026-12-12');
    expect(window.startUtcIso).toBe('2026-12-11T18:30:00.000Z');
    expect(window.endUtcIso).toBe('2026-12-12T18:29:59.999Z');
    expect(window.precedingCloseBusinessDate).toBe('2026-12-11');
    expect(getIstDateString('2026-12-11T18:45:00.000Z')).toBe('2026-12-12');
    expect(getIstDateString('2026-12-11T18:15:00.000Z')).toBe('2026-12-11');
  });

  it('analyzes impact preserving subsequent valid invoices, flagging cross-store & UPI warnings, and enforcing governance', () => {
    const window = getIstBusinessWindowUtc('2026-12-12', '2026-12-12');
    const blockedPreview = analyzeRecoveryImpact({
      method: 'store_wise_recovery',
      scopeType: 'single_store',
      window,
      requestedLocationIds: ['loc-store-a'],
      snapshot: {
        salesInvoices: [
          {
            id: 'inv-12',
            invoice_no: 'INV-0012',
            location_id: 'loc-store-a',
            customer_id: 'cust-1',
            total_minor: 500000,
            status: 'posted',
            created_at: '2026-12-12T10:00:00.000Z',
          },
        ],
        salesReturns: [],
        salesPayments: [
          {
            id: 'pay-upi-1',
            invoice_id: 'inv-12',
            method: 'upi',
            provider: 'razorpay',
            amount_minor: 500000,
            status: 'paid',
          },
        ],
        goodsReceipts: [],
        stockMovements: [
          {
            id: 'mv-1',
            location_id: 'loc-store-a',
            variant_id: 'var-1',
            quantity_delta: -2,
            reason: 'sale',
            created_at: '2026-12-12T10:00:00.000Z',
          },
        ],
        stockTransfers: [
          {
            id: 'tr-cross',
            source_id: 'loc-store-a',
            destination_id: 'loc-store-b',
            status: 'in_transit',
            created_at: '2026-12-12T11:00:00.000Z',
          },
        ],
        cashSessions: [],
        pendingSyncEvents: [],
        loyaltyTransactions: [],
        storeCreditEntries: [],
        subsequentSalesInvoicesCount: 4,
        filedGstPeriods: [],
        closedFinancialYears: [],
      },
      expandCrossStoreScope: false,
    });

    expect(blockedPreview.preservedSubsequentInvoicesCount).toBe(4);
    expect(blockedPreview.requiresScopeExpansionApproval).toBe(true);
    expect(blockedPreview.requiresDualControlApproval).toBe(true);
    expect(blockedPreview.nonCashSettlementWarnings[0]).toContain('will NOT auto-refund');
    expect(blockedPreview.blockedReasons.length).toBeGreaterThan(0);

    // Governance blocks self-approval & unverified safety backup & stale planHash
    const govBlocked = evaluateRecoveryGovernance({
      method: 'full_database_restore',
      status: 'approved',
      requestedByEmployeeId: 'emp-admin',
      approvedByEmployeeId: 'emp-admin',
      executorEmployeeId: 'emp-admin',
      requiresDualControlApproval: true,
      preRestoreBackupVerified: false,
      planHashAtRequest: blockedPreview.planHash,
      latestPlanHash: 'different-hash',
    });
    expect(govBlocked.allowed).toBe(false);
    expect(govBlocked.errors).toHaveLength(3);

    const invCheck = validateRecoveryInvariants({
      stockBalances: [
        { location_id: 'loc-store-a', variant_id: 'var-1', quantity: 5 },
        { location_id: 'loc-store-b', variant_id: 'var-2', quantity: -1 },
      ],
      auditLogsIntact: true,
      statutoryInvoiceNumbersPreserved: true,
      documentSequencesMonotonic: true,
      paymentLedgerBalanced: true,
    });
    expect(invCheck.valid).toBe(false);
    expect(invCheck.violations[0]).toContain('Negative stock');
  });

  it('quarantines stale recovery epoch / sync generation offline events without deleting them', () => {
    const staleEpoch = validateSyncEpochAndGeneration({
      deviceEpoch: 1,
      deviceSyncGeneration: 'gen-1',
      locationId: 'loc-store-a',
      registerId: 'reg-a1',
      epochState: {
        epochNumber: 2,
        syncGeneration: 'gen-2',
        masterDataVersion: 'md-2',
        maintenanceActive: false,
        lockedLocationIds: [],
        lockedRegisterIds: [],
      },
    });
    expect(staleEpoch.accepted).toBe(false);
    expect(staleEpoch.quarantine).toBe(true);
    expect(staleEpoch.reason).toContain('epoch');

    const maintenanceBlocked = validateSyncEpochAndGeneration({
      deviceEpoch: 2,
      deviceSyncGeneration: 'gen-2',
      locationId: 'loc-store-a',
      registerId: 'reg-a1',
      epochState: {
        epochNumber: 2,
        syncGeneration: 'gen-2',
        masterDataVersion: 'md-2',
        maintenanceActive: true,
        lockedLocationIds: ['loc-store-a'],
        lockedRegisterIds: [],
      },
    });
    expect(maintenanceBlocked.accepted).toBe(false);
    expect(maintenanceBlocked.quarantine).toBe(true);

    const currentEpoch = validateSyncEpochAndGeneration({
      deviceEpoch: 2,
      deviceSyncGeneration: 'gen-2',
      locationId: 'loc-store-a',
      registerId: 'reg-a1',
      epochState: {
        epochNumber: 2,
        syncGeneration: 'gen-2',
        masterDataVersion: 'md-2',
        maintenanceActive: false,
        lockedLocationIds: [],
        lockedRegisterIds: [],
      },
    });
    expect(currentEpoch.accepted).toBe(true);
    expect(currentEpoch.quarantine).toBe(false);
  });
});
