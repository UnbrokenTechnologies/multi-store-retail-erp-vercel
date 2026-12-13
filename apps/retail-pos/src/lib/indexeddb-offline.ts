'use client';

import type { OfflineOutboxEvent } from '@multi-store-retail-erp/sync-engine';

const DB_NAME = 'retail_erp_pos_offline';
const DB_VERSION = 2;
const STORE_OUTBOX = 'outbox';
const STORE_CATALOG = 'catalog';
const STORE_META = 'meta';
const STORE_BACKUPS = 'backups';

export interface IndexedDbBackupBundle {
  format: 'RETAIL_ERP_IDB_BACKUP_V2';
  createdAtIso: string;
  schemaVersion: number;
  recoveryEpoch: number;
  locationId: string | null;
  checksumSha256: string;
  encrypted: boolean;
  ivBase64?: string;
  saltBase64?: string;
  payloadJson?: string;
  ciphertextBase64?: string;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
        db.createObjectStore(STORE_OUTBOX, { keyPath: 'eventKey' });
      }
      if (!db.objectStoreNames.contains(STORE_CATALOG)) {
        db.createObjectStore(STORE_CATALOG, { keyPath: 'variantId' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_BACKUPS)) {
        db.createObjectStore(STORE_BACKUPS, { keyPath: 'createdAtIso' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function sha256HexBrowser(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveWebCryptoAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  const keyMat = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
    keyMat,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function getIndexedDbMeta(): Promise<{
  recoveryEpoch: number;
  syncGeneration: string;
  masterDataVersion: string;
}> {
  if (typeof indexedDB === 'undefined') {
    return { recoveryEpoch: 1, syncGeneration: 'gen-1', masterDataVersion: 'md-1' };
  }
  const db = await openIdb();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).get('sync_epoch');
    req.onsuccess = () => {
      const val = req.result as
        | { recoveryEpoch?: number; syncGeneration?: string; masterDataVersion?: string }
        | undefined;
      resolve({
        recoveryEpoch: val?.recoveryEpoch ?? 1,
        syncGeneration: val?.syncGeneration ?? 'gen-1',
        masterDataVersion: val?.masterDataVersion ?? 'md-1',
      });
    };
    req.onerror = () =>
      resolve({ recoveryEpoch: 1, syncGeneration: 'gen-1', masterDataVersion: 'md-1' });
  });
}

export async function setIndexedDbEpochMeta(meta: {
  recoveryEpoch: number;
  syncGeneration: string;
  masterDataVersion: string;
}): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ key: 'sync_epoch', ...meta, updatedAt: new Date().toISOString() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function enqueueOfflineEvent(event: OfflineOutboxEvent): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const meta = await getIndexedDbMeta();
  const stampedEvent: OfflineOutboxEvent = {
    ...event,
    recoveryEpoch: event.recoveryEpoch ?? meta.recoveryEpoch,
    syncGeneration: event.syncGeneration ?? meta.syncGeneration,
    masterDataVersion: event.masterDataVersion ?? meta.masterDataVersion,
  };
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_OUTBOX, 'readwrite');
    tx.objectStore(STORE_OUTBOX).put(stampedEvent);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflineEvents(): Promise<OfflineOutboxEvent[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_OUTBOX, 'readonly');
    const req = tx.objectStore(STORE_OUTBOX).getAll();
    req.onsuccess = () => resolve((req.result ?? []) as OfflineOutboxEvent[]);
    req.onerror = () => reject(req.error);
  });
}

export async function markOfflineEventStatus(
  eventKey: string,
  status: OfflineOutboxEvent['status'],
  errorMessage?: string,
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_OUTBOX, 'readwrite');
    const store = tx.objectStore(STORE_OUTBOX);
    const getReq = store.get(eventKey);
    getReq.onsuccess = () => {
      const existing = getReq.result as OfflineOutboxEvent | undefined;
      if (existing) {
        store.put({
          ...existing,
          status,
          errorMessage: errorMessage ?? existing.errorMessage,
        });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function markOfflineEventSynced(eventKey: string): Promise<void> {
  return markOfflineEventStatus(eventKey, 'synced');
}

export async function cacheCatalogItems<T extends { variantId: string }>(items: T[]): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CATALOG, 'readwrite');
    const store = tx.objectStore(STORE_CATALOG);
    store.clear();
    for (const item of items) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function readCachedCatalog<T>(): Promise<T[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CATALOG, 'readonly');
    const req = tx.objectStore(STORE_CATALOG).getAll();
    req.onsuccess = () => resolve((req.result ?? []) as T[]);
    req.onerror = () => reject(req.error);
  });
}

export async function getIndexedDbQuotaStats(): Promise<{
  usageBytes: number;
  quotaBytes: number;
  usagePercent: number;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return { usageBytes: 0, quotaBytes: 0, usagePercent: 0 };
  }
  const est = await navigator.storage.estimate();
  const usageBytes = est.usage ?? 0;
  const quotaBytes = est.quota ?? 0;
  return {
    usageBytes,
    quotaBytes,
    usagePercent: quotaBytes > 0 ? Number(((usageBytes / quotaBytes) * 100).toFixed(2)) : 0,
  };
}

export async function exportIndexedDbBackup(params: {
  locationId?: string | null;
  passphrase?: string;
}): Promise<IndexedDbBackupBundle> {
  const [outbox, catalog, meta] = await Promise.all([
    listOfflineEvents(),
    readCachedCatalog<Record<string, unknown>>(),
    getIndexedDbMeta(),
  ]);
  const payloadJson = JSON.stringify({
    exportedAt: new Date().toISOString(),
    meta,
    outbox,
    catalog,
  });
  const checksumSha256 = await sha256HexBrowser(payloadJson);
  const createdAtIso = new Date().toISOString();

  let bundle: IndexedDbBackupBundle = {
    format: 'RETAIL_ERP_IDB_BACKUP_V2',
    createdAtIso,
    schemaVersion: DB_VERSION,
    recoveryEpoch: meta.recoveryEpoch,
    locationId: params.locationId ?? null,
    checksumSha256,
    encrypted: false,
    payloadJson,
  };

  if (params.passphrase && params.passphrase.trim().length >= 8 && typeof crypto?.subtle !== 'undefined') {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveWebCryptoAesKey(params.passphrase.trim(), salt);
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(payloadJson),
    );
    bundle = {
      format: 'RETAIL_ERP_IDB_BACKUP_V2',
      createdAtIso,
      schemaVersion: DB_VERSION,
      recoveryEpoch: meta.recoveryEpoch,
      locationId: params.locationId ?? null,
      checksumSha256,
      encrypted: true,
      saltBase64: btoa(String.fromCharCode(...salt)),
      ivBase64: btoa(String.fromCharCode(...iv)),
      ciphertextBase64: btoa(String.fromCharCode(...new Uint8Array(cipherBuf))),
    };
  }

  if (typeof indexedDB !== 'undefined') {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BACKUPS, 'readwrite');
      tx.objectStore(STORE_BACKUPS).put(bundle);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  return bundle;
}

export async function restoreIndexedDbBackupPreservingPending(
  bundle: IndexedDbBackupBundle,
  passphrase?: string,
): Promise<{ restoredCatalogCount: number; preservedPendingCount: number }> {
  if (bundle.format !== 'RETAIL_ERP_IDB_BACKUP_V2') {
    throw new Error('Unsupported IndexedDB backup bundle format');
  }

  let payloadJson = bundle.payloadJson ?? '';
  if (bundle.encrypted) {
    if (!passphrase || !bundle.saltBase64 || !bundle.ivBase64 || !bundle.ciphertextBase64) {
      throw new Error('Passphrase is required to decrypt IndexedDB backup bundle');
    }
    const salt = Uint8Array.from(atob(bundle.saltBase64), (c) => c.charCodeAt(0));
    const iv = Uint8Array.from(atob(bundle.ivBase64), (c) => c.charCodeAt(0));
    const cipherBytes = Uint8Array.from(atob(bundle.ciphertextBase64), (c) => c.charCodeAt(0));
    const key = await deriveWebCryptoAesKey(passphrase.trim(), salt);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipherBytes);
    payloadJson = new TextDecoder().decode(plainBuf);
  }

  const actualSha = await sha256HexBrowser(payloadJson);
  if (actualSha !== bundle.checksumSha256) {
    throw new Error('IndexedDB backup SHA-256 verification failed');
  }

  const parsed = JSON.parse(payloadJson) as {
    meta?: { recoveryEpoch: number; syncGeneration: string; masterDataVersion: string };
    catalog?: Array<{ variantId: string }>;
    outbox?: OfflineOutboxEvent[];
  };

  // Never delete existing unsynchronized local transactions
  const currentOutbox = await listOfflineEvents();
  const pendingLocal = currentOutbox.filter((e) => e.status !== 'synced');

  if (parsed.catalog && parsed.catalog.length > 0) {
    await cacheCatalogItems(parsed.catalog);
  }
  if (parsed.meta) {
    await setIndexedDbEpochMeta(parsed.meta);
  }

  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_OUTBOX, 'readwrite');
    const store = tx.objectStore(STORE_OUTBOX);
    for (const ev of parsed.outbox ?? []) {
      store.put(ev);
    }
    for (const pending of pendingLocal) {
      store.put(pending);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return {
    restoredCatalogCount: parsed.catalog?.length ?? 0,
    preservedPendingCount: pendingLocal.length,
  };
}
