const { mkdirSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const CURRENT_SQLITE_SCHEMA_VERSION = 2;

function openOfflineSqlite(dbPath = resolve(process.cwd(), 'data', 'pos-offline.sqlite')) {
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS offline_catalog (
      variant_id TEXT PRIMARY KEY,
      sku TEXT NOT NULL,
      barcode TEXT,
      name TEXT NOT NULL,
      hsn TEXT,
      selling_price_minor INTEGER NOT NULL,
      tax_rate_percent REAL NOT NULL DEFAULT 0,
      tax_inclusive INTEGER NOT NULL DEFAULT 1,
      available_qty REAL NOT NULL DEFAULT 0,
      allocated_offline_qty REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS offline_outbox (
      event_key TEXT PRIMARY KEY,
      local_id TEXT NOT NULL,
      operation TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      recovery_epoch INTEGER NOT NULL DEFAULT 1,
      sync_generation TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS offline_session (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      device_id TEXT NOT NULL,
      employee_id TEXT NOT NULL,
      company_id TEXT NOT NULL,
      location_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_epoch_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      epoch_number INTEGER NOT NULL DEFAULT 1,
      sync_generation TEXT NOT NULL DEFAULT 'gen-1',
      master_data_version TEXT NOT NULL DEFAULT 'md-1',
      schema_version INTEGER NOT NULL DEFAULT 2,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    INSERT OR IGNORE INTO sync_epoch_state(id, epoch_number, sync_generation, master_data_version, schema_version)
    VALUES(1, 1, 'gen-1', 'md-1', 2);

    CREATE TABLE IF NOT EXISTS local_backups (
      backup_id TEXT PRIMARY KEY,
      trigger_type TEXT NOT NULL,
      file_path TEXT NOT NULL,
      checksum_sha256 TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      pending_outbox_count INTEGER NOT NULL DEFAULT 0,
      verified INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Safe additive column migration for existing SQLite offline databases
  const cols = db.prepare('PRAGMA table_info(offline_outbox);').all().map((c) => c.name);
  if (!cols.includes('recovery_epoch')) {
    db.exec('ALTER TABLE offline_outbox ADD COLUMN recovery_epoch INTEGER NOT NULL DEFAULT 1;');
  }
  if (!cols.includes('sync_generation')) {
    db.exec('ALTER TABLE offline_outbox ADD COLUMN sync_generation TEXT;');
  }

  return db;
}

function checkSqliteIntegrity(db) {
  const row = db.prepare('PRAGMA integrity_check;').get();
  const status = row ? Object.values(row)[0] : 'unknown';
  return { ok: status === 'ok', status };
}

module.exports = {
  openOfflineSqlite,
  checkSqliteIntegrity,
  CURRENT_SQLITE_SCHEMA_VERSION,
};
