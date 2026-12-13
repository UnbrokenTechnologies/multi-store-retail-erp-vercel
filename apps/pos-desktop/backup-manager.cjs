const {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
} = require('node:crypto');
const {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} = require('node:fs');
const { hostname } = require('node:os');
const { join, resolve } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { gunzipSync, gzipSync } = require('node:zlib');

const POS_DIR_STRUCTURE = ['database', 'backups', 'logs', 'config', 'receipts'];

function ensurePosDirectories(userDataRoot) {
  const folderName = (process.env.POS_USERDATA_FOLDER || '').trim() || 'Retail ERP POS Test';
  const baseDir = resolve(userDataRoot, folderName);
  for (const sub of POS_DIR_STRUCTURE) {
    mkdirSync(join(baseDir, sub), { recursive: true });
  }
  return {
    baseDir,
    databaseDir: join(baseDir, 'database'),
    backupsDir: join(baseDir, 'backups'),
    logsDir: join(baseDir, 'logs'),
    configDir: join(baseDir, 'config'),
    receiptsDir: join(baseDir, 'receipts'),
  };
}

function getLocalKeyMaterial(configDir) {
  const envKey = process.env.POS_LOCAL_BACKUP_KEY;
  if (envKey && envKey.length >= 16) return envKey;
  const keyFile = join(configDir, 'device-seed.bin');
  if (!existsSync(keyFile)) {
    writeFileSync(keyFile, randomBytes(32).toString('hex'), { mode: 0o600 });
  }
  const seed = readFileSync(keyFile, 'utf8').trim();
  return `${hostname()}:${seed}:retail-erp-pos`;
}

function deriveAesKey(material, salt) {
  return Buffer.from(
    hkdfSync('sha256', Buffer.from(material, 'utf8'), salt, Buffer.from('pos-sqlite-bak-v1'), 32),
  );
}

function sha256Hex(bufOrStr) {
  return createHash('sha256').update(bufOrStr).digest('hex');
}

function appendBackupLog(logsDir, msg) {
  try {
    appendFileSync(join(logsDir, 'backup.log'), `[${new Date().toISOString()}] ${msg}\n`);
  } catch {
    // non-fatal log error
  }
}

/**
 * Creates a transactionally consistent SQLite backup using VACUUM INTO (safe with active WAL transactions),
 * verifies PRAGMA integrity_check on the snapshot copy, gzips and encrypts via AES-256-GCM, and records manifest.
 */
function createSqliteBackup({ db, dbPath, dirs, triggerType = 'manual', retentionDays = 7 }) {
  const backupId = `posbak-${Date.now()}-${randomBytes(3).toString('hex')}`;
  const tempSnap = join(dirs.backupsDir, `${backupId}.tmp.sqlite`);
  const encPath = join(dirs.backupsDir, `${backupId}.posbak`);
  const metaPath = join(dirs.backupsDir, `${backupId}.meta.json`);

  try {
    const escapedTmp = tempSnap.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escapedTmp}';`);

    // Verify snapshot SQLite B-tree integrity before encrypting
    const snapDb = new DatabaseSync(tempSnap);
    const checkRow = snapDb.prepare('PRAGMA integrity_check;').get();
    const outboxRow = snapDb
      .prepare("SELECT COUNT(*) as pending FROM offline_outbox WHERE status IN ('queued','failed','conflict')")
      .get();
    const epochRow = snapDb.prepare('SELECT epoch_number FROM sync_epoch_state WHERE id = 1').get();
    snapDb.close();

    const integrityOk = checkRow && Object.values(checkRow)[0] === 'ok';
    if (!integrityOk) {
      throw new Error('SQLite snapshot integrity_check failed');
    }

    const rawBytes = readFileSync(tempSnap);
    const plaintextSha256 = sha256Hex(rawBytes);
    const compressed = gzipSync(rawBytes, { level: 9 });
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const key = deriveAesKey(getLocalKeyMaterial(dirs.configDir), salt);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const envelope = {
      format: 'POS_SQLITE_BAK_V1',
      compression: 'gzip',
      cipher: 'aes-256-gcm',
      saltHex: salt.toString('hex'),
      ivHex: iv.toString('hex'),
      authTagHex: authTag.toString('hex'),
      ciphertextBase64: ciphertext.toString('base64'),
    };
    const envelopeJson = JSON.stringify(envelope);
    const ciphertextSha256 = sha256Hex(envelopeJson);
    writeFileSync(encPath, envelopeJson, 'utf8');

    const manifest = {
      backupId,
      triggerType,
      storageType: 'sqlite',
      dbPath,
      encPath,
      plaintextSha256,
      ciphertextSha256,
      rawSizeBytes: rawBytes.byteLength,
      sizeBytes: Buffer.byteLength(envelopeJson, 'utf8'),
      pendingOutboxCount: Number(outboxRow?.pending ?? 0),
      recoveryEpoch: Number(epochRow?.epoch_number ?? 1),
      verified: true,
      encrypted: true,
      createdAtIso: new Date().toISOString(),
    };
    writeFileSync(metaPath, JSON.stringify(manifest, null, 2), 'utf8');

    db.prepare(
      'INSERT OR REPLACE INTO local_backups(backup_id, trigger_type, file_path, checksum_sha256, size_bytes, pending_outbox_count, verified, created_at) VALUES(?,?,?,?,?,?,?,?)',
    ).run(
      backupId,
      triggerType,
      encPath,
      ciphertextSha256,
      manifest.sizeBytes,
      manifest.pendingOutboxCount,
      1,
      manifest.createdAtIso,
    );

    enforceLocalRetention({ dirs, retentionDays });
    appendBackupLog(dirs.logsDir, `Created verified ${triggerType} SQLite backup ${backupId}`);
    return manifest;
  } finally {
    if (existsSync(tempSnap)) {
      rmSync(tempSnap, { force: true });
    }
  }
}

function verifySqliteBackup({ backupId, dirs }) {
  const encPath = join(dirs.backupsDir, `${backupId}.posbak`);
  const metaPath = join(dirs.backupsDir, `${backupId}.meta.json`);
  if (!existsSync(encPath) || !existsSync(metaPath)) {
    return { valid: false, error: 'Local backup artifact or manifest not found' };
  }
  try {
    const manifest = JSON.parse(readFileSync(metaPath, 'utf8'));
    const rawStr = readFileSync(encPath, 'utf8');
    const actualCipherSha = sha256Hex(rawStr);
    if (manifest.ciphertextSha256 && actualCipherSha !== manifest.ciphertextSha256) {
      return { valid: false, error: 'Encrypted local backup checksum mismatch' };
    }
    const env = JSON.parse(rawStr);
    const key = deriveAesKey(getLocalKeyMaterial(dirs.configDir), Buffer.from(env.saltHex, 'hex'));
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(env.ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(env.authTagHex, 'hex'));
    const compressed = Buffer.concat([
      decipher.update(Buffer.from(env.ciphertextBase64, 'base64')),
      decipher.final(),
    ]);
    const sqliteBytes = gunzipSync(compressed);
    const actualPlainSha = sha256Hex(sqliteBytes);
    if (manifest.plaintextSha256 && actualPlainSha !== manifest.plaintextSha256) {
      return { valid: false, error: 'Decrypted SQLite SHA-256 checksum mismatch' };
    }
    return { valid: true, backupId, sqliteBytes, manifest };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Verification failed' };
  }
}

/**
 * Restores a verified encrypted SQLite backup while strictly preserving all unsynchronized offline_outbox rows
 * and creating a mandatory pre-restore local backup first.
 */
function restoreSqliteBackupPreservingPending({ db, dbPath, dirs, backupId }) {
  const safetyManifest = createSqliteBackup({
    db,
    dbPath,
    dirs,
    triggerType: 'pre_restore',
    retentionDays: 90,
  });

  const verification = verifySqliteBackup({ backupId, dirs });
  if (!verification.valid || !verification.sqliteBytes) {
    throw new Error(`Cannot restore unverified backup ${backupId}: ${verification.error}`);
  }

  // Snapshot unsynchronized outbox events before touching local catalog/tables
  const pendingRows = db
    .prepare(
      "SELECT event_key, local_id, operation, payload_json, status, attempts, error_message, recovery_epoch, sync_generation, created_at FROM offline_outbox WHERE status != 'synced'",
    )
    .all();

  const tempRestorePath = join(dirs.backupsDir, `restore-${Date.now()}.tmp.sqlite`);
  try {
    writeFileSync(tempRestorePath, verification.sqliteBytes);
    const restDb = new DatabaseSync(tempRestorePath);
    const check = restDb.prepare('PRAGMA integrity_check;').get();
    if (!check || Object.values(check)[0] !== 'ok') {
      restDb.close();
      throw new Error('Target backup SQLite failed integrity_check');
    }

    const restoredCatalog = restDb.prepare('SELECT * FROM offline_catalog').all();
    restDb.close();

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec('DELETE FROM offline_catalog;');
      const insCatalog = db.prepare(
        'INSERT OR REPLACE INTO offline_catalog(variant_id, sku, barcode, name, hsn, selling_price_minor, tax_rate_percent, tax_inclusive, available_qty, allocated_offline_qty, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
      );
      for (const row of restoredCatalog) {
        insCatalog.run(
          row.variant_id,
          row.sku,
          row.barcode,
          row.name,
          row.hsn,
          row.selling_price_minor,
          row.tax_rate_percent,
          row.tax_inclusive,
          row.available_qty,
          row.allocated_offline_qty,
          row.updated_at,
        );
      }

      const insPending = db.prepare(
        'INSERT OR IGNORE INTO offline_outbox(event_key, local_id, operation, payload_json, status, attempts, error_message, recovery_epoch, sync_generation, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      );
      for (const p of pendingRows) {
        insPending.run(
          p.event_key,
          p.local_id,
          p.operation,
          p.payload_json,
          p.status,
          p.attempts,
          p.error_message,
          p.recovery_epoch ?? 1,
          p.sync_generation ?? null,
          p.created_at,
        );
      }
      db.exec('COMMIT;');
    } catch (txErr) {
      db.exec('ROLLBACK;');
      throw txErr;
    }

    appendBackupLog(
      dirs.logsDir,
      `Restored SQLite from ${backupId} (safety backup ${safetyManifest.backupId}); preserved ${pendingRows.length} pending outbox invoices`,
    );
    return {
      restoredFromBackupId: backupId,
      safetyBackupId: safetyManifest.backupId,
      preservedPendingInvoices: pendingRows.length,
    };
  } finally {
    if (existsSync(tempRestorePath)) rmSync(tempRestorePath, { force: true });
  }
}

function listLocalBackups(dirs) {
  if (!existsSync(dirs.backupsDir)) return [];
  const files = readdirSync(dirs.backupsDir).filter((f) => f.endsWith('.meta.json'));
  return files
    .map((f) => {
      try {
        return JSON.parse(readFileSync(join(dirs.backupsDir, f), 'utf8'));
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => String(b.createdAtIso).localeCompare(String(a.createdAtIso)));
}

function enforceLocalRetention({ dirs, retentionDays = 7 }) {
  const cutoffMs = Date.now() - Math.max(1, retentionDays) * 24 * 3600_000;
  for (const item of listLocalBackups(dirs)) {
    if (item.triggerType === 'pre_restore' || item.triggerType === 'pre_migration') continue;
    const tMs = new Date(item.createdAtIso).getTime();
    if (Number.isFinite(tMs) && tMs < cutoffMs) {
      const enc = join(dirs.backupsDir, `${item.backupId}.posbak`);
      const meta = join(dirs.backupsDir, `${item.backupId}.meta.json`);
      if (existsSync(enc)) rmSync(enc, { force: true });
      if (existsSync(meta)) rmSync(meta, { force: true });
    }
  }
}

function getLocalStorageUsage(dirs) {
  let totalBytes = 0;
  if (existsSync(dirs.backupsDir)) {
    for (const f of readdirSync(dirs.backupsDir)) {
      const p = join(dirs.backupsDir, f);
      try {
        totalBytes += statSync(p).size;
      } catch {
        // ignore
      }
    }
  }
  return {
    backupsDir: dirs.backupsDir,
    totalBytes,
    backupCount: listLocalBackups(dirs).length,
  };
}

module.exports = {
  ensurePosDirectories,
  createSqliteBackup,
  verifySqliteBackup,
  restoreSqliteBackupPreservingPending,
  listLocalBackups,
  enforceLocalRetention,
  getLocalStorageUsage,
};
