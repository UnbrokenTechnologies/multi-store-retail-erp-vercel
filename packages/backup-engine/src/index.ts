import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

export type BackupScheduleType =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'fy_end'
  | 'manual'
  | 'pre_restore'
  | 'pre_migration'
  | 'pre_update'
  | 'store_closing'
  | 'local_hourly';

export type BackupStorageProvider = 'local_encrypted' | 'supabase_private' | 's3_compatible';

export interface EncryptedBackupEnvelope {
  format: 'RETAIL_ERP_BACKUP_V1';
  compression: 'gzip';
  cipher: 'aes-256-gcm';
  saltHex: string;
  ivHex: string;
  authTagHex: string;
  ciphertextBase64: string;
}

export interface PackagedBackupResult {
  envelopeJson: string;
  rawSizeBytes: number;
  compressedSizeBytes: number;
  encryptedSizeBytes: number;
  plaintextSha256: string;
  ciphertextSha256: string;
  createdAtIso: string;
}

export interface BackupVerificationResult {
  valid: boolean;
  plaintextSha256?: string;
  ciphertextSha256?: string;
  rawSizeBytes?: number;
  error?: string;
}

export interface NonDbResourceManifest {
  supabaseAuthExportNote: string;
  storageBucketsCount: number;
  storageBucketNames: string[];
  edgeFunctionsTracked: string[];
  envConfigChecklist: string[];
  logicalDumpLimitations: string[];
}

export interface IstClockParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dayOfWeek: number; // 0 = Sunday
  dateStr: string; // YYYY-MM-DD
  timeStr: string; // HH:MM
}

function deriveAesKey(masterKeyMaterial: string, salt: Buffer): Buffer {
  if (!masterKeyMaterial || masterKeyMaterial.trim().length < 16) {
    throw new Error(
      'Backup encryption key material (minimum 16 chars) is required; keys are never co-located with backups',
    );
  }
  const derived = hkdfSync(
    'sha256',
    Buffer.from(masterKeyMaterial, 'utf8'),
    salt,
    Buffer.from('retail-erp-backup-v1', 'utf8'),
    32,
  );
  return Buffer.from(derived);
}

export function computeSha256Hex(input: Buffer | string): string {
  return createHash('sha256').update(input).digest('hex');
}

export function packageEncryptedBackup(
  payload: unknown,
  masterKeyMaterial: string,
): PackagedBackupResult {
  const json = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const rawBuf = Buffer.from(json, 'utf8');
  const plaintextSha256 = computeSha256Hex(rawBuf);

  const compressed = gzipSync(rawBuf, { level: 9 });
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = deriveAesKey(masterKeyMaterial, salt);

  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const envelope: EncryptedBackupEnvelope = {
    format: 'RETAIL_ERP_BACKUP_V1',
    compression: 'gzip',
    cipher: 'aes-256-gcm',
    saltHex: salt.toString('hex'),
    ivHex: iv.toString('hex'),
    authTagHex: authTag.toString('hex'),
    ciphertextBase64: encrypted.toString('base64'),
  };

  const envelopeJson = JSON.stringify(envelope);
  const envelopeBuf = Buffer.from(envelopeJson, 'utf8');
  const ciphertextSha256 = computeSha256Hex(envelopeBuf);

  return {
    envelopeJson,
    rawSizeBytes: rawBuf.byteLength,
    compressedSizeBytes: compressed.byteLength,
    encryptedSizeBytes: envelopeBuf.byteLength,
    plaintextSha256,
    ciphertextSha256,
    createdAtIso: new Date().toISOString(),
  };
}

export function verifyAndUnpackEncryptedBackup(params: {
  envelopeRaw: string | Buffer;
  masterKeyMaterial: string;
  expectedCiphertextSha256?: string;
  expectedPlaintextSha256?: string;
}): BackupVerificationResult & { data?: unknown; rawJson?: string } {
  try {
    const rawStr =
      typeof params.envelopeRaw === 'string'
        ? params.envelopeRaw
        : params.envelopeRaw.toString('utf8');
    const actualCipherSha = computeSha256Hex(Buffer.from(rawStr, 'utf8'));

    if (
      params.expectedCiphertextSha256 &&
      actualCipherSha !== params.expectedCiphertextSha256
    ) {
      return {
        valid: false,
        ciphertextSha256: actualCipherSha,
        error: 'Encrypted backup envelope SHA-256 mismatch (corrupted or tampered file)',
      };
    }

    const envelope = JSON.parse(rawStr) as EncryptedBackupEnvelope;
    if (
      envelope.format !== 'RETAIL_ERP_BACKUP_V1' ||
      envelope.cipher !== 'aes-256-gcm' ||
      envelope.compression !== 'gzip'
    ) {
      return { valid: false, error: 'Unsupported backup envelope format' };
    }

    const salt = Buffer.from(envelope.saltHex, 'hex');
    const iv = Buffer.from(envelope.ivHex, 'hex');
    const authTag = Buffer.from(envelope.authTagHex, 'hex');
    const ciphertext = Buffer.from(envelope.ciphertextBase64, 'base64');
    const key = deriveAesKey(params.masterKeyMaterial, salt);

    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const rawBuf = gunzipSync(compressed);
    const actualPlainSha = computeSha256Hex(rawBuf);

    if (
      params.expectedPlaintextSha256 &&
      actualPlainSha !== params.expectedPlaintextSha256
    ) {
      return {
        valid: false,
        plaintextSha256: actualPlainSha,
        ciphertextSha256: actualCipherSha,
        error: 'Decrypted backup plaintext SHA-256 mismatch',
      };
    }

    const rawJson = rawBuf.toString('utf8');
    const data = JSON.parse(rawJson) as unknown;

    return {
      valid: true,
      plaintextSha256: actualPlainSha,
      ciphertextSha256: actualCipherSha,
      rawSizeBytes: rawBuf.byteLength,
      data,
      rawJson,
    };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Backup decryption or integrity check failed',
    };
  }
}

export function getIstClockParts(date: Date = new Date()): IstClockParts {
  // Asia/Kolkata is fixed UTC+05:30 with no DST
  const istMs = date.getTime() + 330 * 60_000;
  const d = new Date(istMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  const second = d.getUTCSeconds();
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dayOfWeek: d.getUTCDay(),
    dateStr: `${year}-${pad(month)}-${pad(day)}`,
    timeStr: `${pad(hour)}:${pad(minute)}`,
  };
}

export function evaluateDueSchedulesIst(params: {
  now?: Date;
  dailyTimeIst?: string;
  weeklyDayOfWeek?: number;
  lastCompletedByType: Partial<Record<BackupScheduleType, string>>;
}): {
  dueTypes: BackupScheduleType[];
  missedTypes: BackupScheduleType[];
  istNow: IstClockParts;
  nextDailyRunIst: string;
} {
  const now = params.now ?? new Date();
  const ist = getIstClockParts(now);
  const targetTime = params.dailyTimeIst ?? '00:00';
  const [targetHour, targetMin] = targetTime.split(':').map(Number);
  const currentTotalMin = ist.hour * 60 + ist.minute;
  const targetTotalMin = (targetHour || 0) * 60 + (targetMin || 0);

  const dueTypes: BackupScheduleType[] = [];
  const missedTypes: BackupScheduleType[] = [];

  const lastDailyIso = params.lastCompletedByType.daily;
  const lastDailyIstDate = lastDailyIso ? getIstClockParts(new Date(lastDailyIso)).dateStr : null;
  if (lastDailyIstDate !== ist.dateStr) {
    if (currentTotalMin >= targetTotalMin) {
      dueTypes.push('daily');
      if (currentTotalMin - targetTotalMin > 90) {
        missedTypes.push('daily');
      }
    }
  }

  const targetWeeklyDay = params.weeklyDayOfWeek ?? 0; // Sunday
  if (ist.dayOfWeek === targetWeeklyDay) {
    const lastWeeklyIso = params.lastCompletedByType.weekly;
    const lastWeeklyIst = lastWeeklyIso ? getIstClockParts(new Date(lastWeeklyIso)).dateStr : null;
    if (lastWeeklyIst !== ist.dateStr && currentTotalMin >= targetTotalMin) {
      dueTypes.push('weekly');
    }
  }

  const nextDayIst = getIstClockParts(new Date(now.getTime() + 24 * 3600_000));
  if (nextDayIst.day === 1) {
    const lastMonthlyIso = params.lastCompletedByType.monthly;
    const lastMonthlyIst = lastMonthlyIso
      ? getIstClockParts(new Date(lastMonthlyIso)).dateStr
      : null;
    if (lastMonthlyIst !== ist.dateStr && currentTotalMin >= targetTotalMin) {
      dueTypes.push('monthly');
    }
  }

  if (ist.month === 3 && ist.day === 31) {
    const lastFyIso = params.lastCompletedByType.fy_end;
    const lastFyIst = lastFyIso ? getIstClockParts(new Date(lastFyIso)).dateStr : null;
    if (lastFyIst !== ist.dateStr && currentTotalMin >= targetTotalMin) {
      dueTypes.push('fy_end');
    }
  }

  const nextDailyRunDate = currentTotalMin < targetTotalMin ? ist.dateStr : nextDayIst.dateStr;

  return {
    dueTypes,
    missedTypes,
    istNow: ist,
    nextDailyRunIst: `${nextDailyRunDate} ${targetTime} IST`,
  };
}

export interface RetentionArtifactInput {
  id: string;
  backupType: BackupScheduleType;
  createdAtIso: string;
  legalHold?: boolean;
  sizeBytes: number;
}

export interface RetentionPolicyConfig {
  retentionDailyDays: number;
  retentionWeeklyWeeks: number;
  retentionMonthlyMonths: number;
  retentionLocalPosDays: number;
  retentionPreRestoreDays: number;
  retentionFinancialYears: number;
}

export function evaluateRetentionExpiry(
  artifacts: RetentionArtifactInput[],
  policy: RetentionPolicyConfig,
  now: Date = new Date(),
): {
  expiredIds: string[];
  retainedIds: string[];
  reclaimableBytes: number;
} {
  const expiredIds: string[] = [];
  const retainedIds: string[] = [];
  let reclaimableBytes = 0;

  for (const a of artifacts) {
    if (a.legalHold || a.backupType === 'fy_end' || a.backupType === 'pre_migration') {
      retainedIds.push(a.id);
      continue;
    }

    const ageDays = (now.getTime() - new Date(a.createdAtIso).getTime()) / (24 * 3600_000);
    let maxDays = policy.retentionDailyDays;
    if (a.backupType === 'weekly') maxDays = policy.retentionWeeklyWeeks * 7;
    else if (a.backupType === 'monthly') maxDays = policy.retentionMonthlyMonths * 31;
    else if (a.backupType === 'local_hourly' || a.backupType === 'store_closing') {
      maxDays = policy.retentionLocalPosDays;
    } else if (a.backupType === 'pre_restore') {
      maxDays = Math.max(90, policy.retentionPreRestoreDays);
    } else if (a.backupType === 'manual' || a.backupType === 'pre_update') {
      maxDays = Math.max(30, policy.retentionDailyDays);
    }

    if (ageDays > maxDays) {
      expiredIds.push(a.id);
      reclaimableBytes += a.sizeBytes;
    } else {
      retainedIds.push(a.id);
    }
  }

  return { expiredIds, retainedIds, reclaimableBytes };
}

export function signBackupDownloadToken(params: {
  backupId: string;
  employeeId: string;
  expiresAtMs: number;
  signingSecret: string;
}): string {
  const payload = `${params.backupId}:${params.employeeId}:${params.expiresAtMs}`;
  const sig = createHmac('sha256', params.signingSecret).update(payload).digest('hex');
  return Buffer.from(`${payload}:${sig}`, 'utf8').toString('base64url');
}

export function verifyBackupDownloadToken(params: {
  token: string;
  backupId: string;
  employeeId: string;
  signingSecret: string;
  nowMs?: number;
}): boolean {
  try {
    const decoded = Buffer.from(params.token, 'base64url').toString('utf8');
    const parts = decoded.split(':');
    if (parts.length !== 4) return false;
    const [bId, empId, expStr, providedSig] = parts;
    const expMs = Number(expStr);
    if (!bId || !empId || !Number.isFinite(expMs) || !providedSig) return false;
    if (bId !== params.backupId || empId !== params.employeeId) return false;
    if ((params.nowMs ?? Date.now()) > expMs) return false;

    const expectedSig = createHmac('sha256', params.signingSecret)
      .update(`${bId}:${empId}:${expMs}`)
      .digest('hex');
    const a = Buffer.from(providedSig, 'hex');
    const b = Buffer.from(expectedSig, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function buildNonDbResourceManifest(params: {
  storageBucketNames: string[];
  edgeFunctions?: string[];
}): NonDbResourceManifest {
  return {
    supabaseAuthExportNote:
      'Supabase Auth auth.users hashed credentials & identities require Supabase Management/pg_dump (auth schema) or Admin Auth list export; logical public schema dumps exclude auth secrets.',
    storageBucketsCount: params.storageBucketNames.length,
    storageBucketNames: params.storageBucketNames,
    edgeFunctionsTracked: params.edgeFunctions ?? [],
    envConfigChecklist: [
      'SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY / SUPABASE_SECRET_KEY',
      'SUPABASE_JWT_SECRET / DATABASE_URL',
      'APP_COMPANY_ID / APP_INTERNAL_TENANT_ID',
      'BACKUP_ENCRYPTION_KEY / BACKUP_S3_* / SUPABASE_ACCESS_TOKEN',
      'PAYMENT_MODE & provider webhook secrets',
    ],
    logicalDumpLimitations: [
      'Application-level logical snapshots capture public schema business data and metadata.',
      'Supabase Storage binary objects and Edge Functions must be backed up separately from object storage & Git.',
      'Secrets and KMS keys are strictly excluded from backup bundles and stored in secret management.',
    ],
  };
}

export interface S3CompatibleConfig {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function hmacSha256(key: Buffer | string, msg: string): Buffer {
  return createHmac('sha256', key).update(msg, 'utf8').digest();
}

function resolveS3ObjectUrl(cfg: S3CompatibleConfig, objectKey: string): URL {
  const base = cfg.endpoint.replace(/\/+$/, '');
  const cleanKey = objectKey.replace(/^\/+/, '');
  const encodedPath = cleanKey
    .split('/')
    .map((seg) => encodeRfc3986(seg))
    .join('/');
  return new URL(`${base}/${encodeRfc3986(cfg.bucket)}/${encodedPath}`);
}

function buildSigV4SigningKey(secretAccessKey: string, dateStamp: string, region: string): Buffer {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, 's3');
  return hmacSha256(kService, 'aws4_request');
}

export function buildS3SignedHeaders(params: {
  method: 'PUT' | 'GET' | 'DELETE' | 'HEAD';
  url: URL;
  cfg: S3CompatibleConfig;
  payloadHashHex: string;
  contentType?: string;
  now?: Date;
}): Record<string, string> {
  const now = params.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = params.cfg.region || 'auto';

  const headersToSign: Record<string, string> = {
    host: params.url.host,
    'x-amz-content-sha256': params.payloadHashHex,
    'x-amz-date': amzDate,
  };
  if (params.contentType) {
    headersToSign['content-type'] = params.contentType;
  }

  const sortedKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headersToSign[k]}\n`).join('');
  const signedHeaders = sortedKeys.join(';');
  const canonicalUri = params.url.pathname || '/';
  const canonicalQuery = params.url.search ? params.url.search.slice(1) : '';

  const canonicalRequest = [
    params.method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    params.payloadHashHex,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    computeSha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = buildSigV4SigningKey(params.cfg.secretAccessKey, dateStamp, region);
  const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');

  return {
    ...headersToSign,
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

export function buildS3PresignedGetUrl(params: {
  cfg: S3CompatibleConfig;
  objectKey: string;
  expiresInSeconds?: number;
  now?: Date;
}): string {
  const now = params.now ?? new Date();
  const expires = Math.max(60, Math.min(3600, params.expiresInSeconds ?? 300));
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = params.cfg.region || 'auto';
  const url = resolveS3ObjectUrl(params.cfg, params.objectKey);
  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;

  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${params.cfg.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expires)],
    ['X-Amz-SignedHeaders', 'host'],
  ];
  queryParams.sort((a, b) => a[0].localeCompare(b[0]));
  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalRequest = [
    'GET',
    url.pathname || '/',
    canonicalQuery,
    `host:${url.host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    computeSha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = buildSigV4SigningKey(params.cfg.secretAccessKey, dateStamp, region);
  const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');

  return `${url.origin}${url.pathname}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export async function uploadS3CompatibleObject(params: {
  cfg: S3CompatibleConfig;
  objectKey: string;
  body: Buffer | string;
  contentType?: string;
}): Promise<{ ok: boolean; status: number; objectKey: string; error?: string }> {
  const buf = typeof params.body === 'string' ? Buffer.from(params.body, 'utf8') : params.body;
  const url = resolveS3ObjectUrl(params.cfg, params.objectKey);
  const payloadHashHex = computeSha256Hex(buf);
  const headers = buildS3SignedHeaders({
    method: 'PUT',
    url,
    cfg: params.cfg,
    payloadHashHex,
    contentType: params.contentType ?? 'application/octet-stream',
  });
  const res = await fetch(url.toString(), {
    method: 'PUT',
    headers: {
      ...headers,
      'content-length': String(buf.byteLength),
    },
    body: new Uint8Array(buf),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return {
      ok: false,
      status: res.status,
      objectKey: params.objectKey,
      error: `S3/R2 PUT failed (${res.status}): ${errText.slice(0, 200)}`,
    };
  }
  return { ok: true, status: res.status, objectKey: params.objectKey };
}

export async function getS3CompatibleObject(params: {
  cfg: S3CompatibleConfig;
  objectKey: string;
}): Promise<{ ok: boolean; buffer?: Buffer; error?: string }> {
  const url = resolveS3ObjectUrl(params.cfg, params.objectKey);
  const headers = buildS3SignedHeaders({
    method: 'GET',
    url,
    cfg: params.cfg,
    payloadHashHex: computeSha256Hex(''),
  });
  const res = await fetch(url.toString(), {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    return { ok: false, error: `S3/R2 GET failed (${res.status})` };
  }
  const ab = await res.arrayBuffer();
  return { ok: true, buffer: Buffer.from(ab) };
}

export async function deleteS3CompatibleObject(params: {
  cfg: S3CompatibleConfig;
  objectKey: string;
}): Promise<{ ok: boolean; error?: string }> {
  const url = resolveS3ObjectUrl(params.cfg, params.objectKey);
  const headers = buildS3SignedHeaders({
    method: 'DELETE',
    url,
    cfg: params.cfg,
    payloadHashHex: computeSha256Hex(''),
  });
  const res = await fetch(url.toString(), {
    method: 'DELETE',
    headers,
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok && res.status !== 404) {
    return { ok: false, error: `S3/R2 DELETE failed (${res.status})` };
  }
  return { ok: true };
}
