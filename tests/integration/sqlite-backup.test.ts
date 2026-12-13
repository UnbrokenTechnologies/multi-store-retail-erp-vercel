import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const backupManager = require('../../apps/pos-desktop/backup-manager.cjs') as {
  ensurePosDirectories: (root: string) => {
    baseDir: string;
    databaseDir: string;
    backupsDir: string;
    logsDir: string;
    configDir: string;
    receiptsDir: string;
  };
  createSqliteBackup: (params: {
    db: DatabaseSync;
    dbPath: string;
    dirs: ReturnType<typeof backupManager.ensurePosDirectories>;
    triggerType?: string;
    retentionDays?: number;
  }) => {
    backupId: string;
    encPath: string;
    plaintextSha256: string;
    ciphertextSha256: string;
    pendingOutboxCount: number;
    verified: boolean;
    encrypted: boolean;
  };
  verifySqliteBackup: (params: {
    backupId: string;
    dirs: ReturnType<typeof backupManager.ensurePosDirectories>;
  }) => { valid: boolean; error?: string };
  restoreSqliteBackupPreservingPending: (params: {
    db: DatabaseSync;
    dbPath: string;
    dirs: ReturnType<typeof backupManager.ensurePosDirectories>;
    backupId: string;
  }) => {
    restoredFromBackupId: string;
    safetyBackupId: string;
    preservedPendingInvoices: number;
  };
};

describe('Electron Local SQLite WAL Backup & Pending-Outbox-Preserving Restore', () => {
  it('creates encrypted VACUUM INTO backups, rejects tampered files, and preserves pending offline invoices during restore', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'retail-erp-sqlite-dr-'));
    const dirs = backupManager.ensurePosDirectories(tempRoot);
    const dbPath = join(dirs.databaseDir, 'pos-offline.sqlite');
    const db = new DatabaseSync(dbPath);

    try {
      db.exec(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS offline_catalog (
          variant_id TEXT PRIMARY KEY,
          sku TEXT NOT NULL,
          barcode TEXT,
          name TEXT NOT NULL,
          hsn TEXT,
          selling_price_minor INTEGER NOT NULL,
          tax_rate_percent REAL NOT NULL,
          tax_inclusive INTEGER NOT NULL,
          available_qty REAL NOT NULL,
          allocated_offline_qty REAL NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS offline_outbox (
          event_key TEXT PRIMARY KEY,
          local_id TEXT NOT NULL,
          operation TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          status TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          error_message TEXT,
          recovery_epoch INTEGER NOT NULL DEFAULT 1,
          sync_generation TEXT,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS local_backups (
          backup_id TEXT PRIMARY KEY,
          trigger_type TEXT NOT NULL,
          file_path TEXT NOT NULL,
          checksum_sha256 TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          pending_outbox_count INTEGER NOT NULL DEFAULT 0,
          verified INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sync_epoch_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          epoch_number INTEGER NOT NULL DEFAULT 1,
          sync_generation TEXT NOT NULL DEFAULT 'gen-1',
          master_data_version TEXT NOT NULL DEFAULT 'md-1',
          updated_at TEXT NOT NULL
        );
      `);
      db.prepare(
        "INSERT OR REPLACE INTO sync_epoch_state(id, epoch_number, sync_generation, master_data_version, updated_at) VALUES(1, 1, 'gen-1', 'md-1', ?)",
      ).run(new Date().toISOString());

      db.prepare(
        'INSERT INTO offline_catalog VALUES(?,?,?,?,?,?,?,?,?,?,?)',
      ).run('var-good', 'SKU-GOOD', '8901', 'Good Catalog Product', '6109', 49900, 5, 1, 20, 5, new Date().toISOString());

      const snap = backupManager.createSqliteBackup({
        db,
        dbPath,
        dirs,
        triggerType: 'hourly',
      });

      expect(snap.verified).toBe(true);
      expect(snap.encrypted).toBe(true);
      expect(existsSync(snap.encPath)).toBe(true);
      expect(backupManager.verifySqliteBackup({ backupId: snap.backupId, dirs }).valid).toBe(true);

      // Simulate later corrupted catalog update AND a newly created unsynced offline invoice!
      db.exec("DELETE FROM offline_catalog; INSERT INTO offline_catalog VALUES('var-bad','SKU-BAD','000','Bad Item','0000',100,0,1,1,0,'2026-12-12T00:00:00Z');");
      db.prepare(
        'INSERT INTO offline_outbox(event_key, local_id, operation, payload_json, status, attempts, recovery_epoch, created_at) VALUES(?,?,?,?,?,?,?,?)',
      ).run('offline-bill-1', 'loc-1', 'sale_invoice', '{"invoiceNo":"OFF-001"}', 'queued', 0, 1, new Date().toISOString());

      const restored = backupManager.restoreSqliteBackupPreservingPending({
        db,
        dbPath,
        dirs,
        backupId: snap.backupId,
      });

      expect(restored.preservedPendingInvoices).toBe(1);
      expect(restored.safetyBackupId).toContain('posbak-');

      const catalogRows = db.prepare('SELECT variant_id FROM offline_catalog').all() as Array<{ variant_id: string }>;
      expect(catalogRows.map((r) => r.variant_id)).toEqual(['var-good']);

      const outboxRows = db.prepare('SELECT event_key, status FROM offline_outbox').all() as Array<{ event_key: string; status: string }>;
      expect(outboxRows).toEqual([{ event_key: 'offline-bill-1', status: 'queued' }]);

      // Tampering test on .posbak artifact
      const tampered = readFileSync(snap.encPath, 'utf8') + 'tamper';
      writeFileSync(snap.encPath, tampered, 'utf8');
      const tamperCheck = backupManager.verifySqliteBackup({ backupId: snap.backupId, dirs });
      expect(tamperCheck.valid).toBe(false);
    } finally {
      db.close();
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
