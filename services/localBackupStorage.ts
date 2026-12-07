import { DriveSyncMetadata, LocalBackupSnapshot } from '../types';
import { OFFICIAL_BACKUP_FILENAME } from './driveMigration';

export const SYNC_META_STORAGE_KEY = 'mgmt_hub_drive_sync_meta_v1';
export const MAX_COMPACT_META_BYTES = 16 * 1024; // 16 KB hard ceiling for compact metadata

const IDB_NAME = 'ferramentas_gestao_backup_db';
const IDB_VERSION = 1;
const STORE_SNAPSHOTS = 'snapshots';
const STORE_EXTRA_FIELDS = 'extra_fields';
const STORE_META_FALLBACK = 'sync_meta_fallback';

// In-memory fallbacks for environments without IndexedDB or when quota is exceeded
let memorySnapshots: LocalBackupSnapshot[] = [];
let memoryExtraFields: Record<string, unknown> = {};
let memoryMetaFallback: DriveSyncMetadata | null = null;
let lastWrittenCompactJson: string | null = null;

export interface StorageSaveResult {
  savedTo: 'localStorage' | 'indexedDB_fallback' | 'memory_fallback' | 'unchanged';
  byteSize: number;
  quotaExceeded: boolean;
  warning?: string;
}

export const measureUtf8Bytes = (text: string): number => {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).byteLength;
  }
  return text.length * 2;
};

export const isQuotaExceededError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number; message?: string };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    (typeof e.message === 'string' && /quota|exceeded/i.test(e.message))
  );
};

export const resetLocalBackupStorageForTesting = (): void => {
  memorySnapshots = [];
  memoryExtraFields = {};
  memoryMetaFallback = null;
  lastWrittenCompactJson = null;
};

const openBackupDb = (): Promise<IDBDatabase | null> => {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
          db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_EXTRA_FIELDS)) {
          db.createObjectStore(STORE_EXTRA_FIELDS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_META_FALLBACK)) {
          db.createObjectStore(STORE_META_FALLBACK, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
};

const idbPut = async (storeName: string, key: string, value: unknown): Promise<boolean> => {
  const db = await openBackupDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put({ key, value });
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
};

const idbGet = async <T>(storeName: string, key: string): Promise<T | null> => {
  const db = await openBackupDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => {
        const result = req.result as { value?: T } | undefined;
        db.close();
        resolve(result?.value ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
};

export const toCompactSyncMetadata = (
  meta: Partial<DriveSyncMetadata>,
  defaultInstallationId: string
): DriveSyncMetadata => ({
  installationId:
    typeof meta.installationId === 'string' && meta.installationId
      ? meta.installationId
      : defaultInstallationId,
  officialFileId: typeof meta.officialFileId === 'string' ? meta.officialFileId : null,
  officialFileName: OFFICIAL_BACKUP_FILENAME,
  localRevision:
    typeof meta.localRevision === 'number' && Number.isFinite(meta.localRevision)
      ? meta.localRevision
      : 1,
  lastSyncedRevision:
    typeof meta.lastSyncedRevision === 'number' && Number.isFinite(meta.lastSyncedRevision)
      ? meta.lastSyncedRevision
      : 0,
  lastSyncedDataSha256:
    typeof meta.lastSyncedDataSha256 === 'string' ? meta.lastSyncedDataSha256 : null,
  lastSyncedRawFileSha256:
    typeof meta.lastSyncedRawFileSha256 === 'string' ? meta.lastSyncedRawFileSha256 : null,
  lastSyncedAt: typeof meta.lastSyncedAt === 'string' ? meta.lastSyncedAt : null,
  lastRemoteModifiedTime:
    typeof meta.lastRemoteModifiedTime === 'string' ? meta.lastRemoteModifiedTime : null,
  remoteCreatedAt:
    typeof meta.remoteCreatedAt === 'string' ? meta.remoteCreatedAt : null,
  hasPendingChangesHint: Boolean(meta.hasPendingChangesHint),
  storageFallbackActive: Boolean(meta.storageFallbackActive),
});

export const saveCompactSyncMetadata = (
  meta: DriveSyncMetadata
): { metadata: DriveSyncMetadata; result: StorageSaveResult } => {
  const compact = toCompactSyncMetadata(meta, meta.installationId);
  const serialized = JSON.stringify(compact);
  const byteSize = measureUtf8Bytes(serialized);

  if (typeof localStorage === 'undefined') {
    memoryMetaFallback = compact;
    return {
      metadata: compact,
      result: { savedTo: 'memory_fallback', byteSize, quotaExceeded: false },
    };
  }

  // Evita gravações repetitivas se os metadados não mudaram
  const currentInStorage = (() => {
    try {
      return localStorage.getItem(SYNC_META_STORAGE_KEY);
    } catch {
      return null;
    }
  })();

  if (serialized === lastWrittenCompactJson || serialized === currentInStorage) {
    lastWrittenCompactJson = serialized;
    return {
      metadata: compact,
      result: { savedTo: 'unchanged', byteSize, quotaExceeded: false },
    };
  }

  if (byteSize > MAX_COMPACT_META_BYTES) {
    const fallbackMeta: DriveSyncMetadata = {
      ...compact,
      storageFallbackActive: true,
    };
    memoryMetaFallback = fallbackMeta;
    void idbPut(STORE_META_FALLBACK, 'current', fallbackMeta);
    return {
      metadata: fallbackMeta,
      result: {
        savedTo: 'indexedDB_fallback',
        byteSize,
        quotaExceeded: true,
        warning: `Metadados compactos excederam limite (${byteSize} bytes); armazenados fora do localStorage para proteger os dados principais.`,
      },
    };
  }

  try {
    localStorage.setItem(SYNC_META_STORAGE_KEY, serialized);
    lastWrittenCompactJson = serialized;
    if (compact.storageFallbackActive) {
      const normalized = { ...compact, storageFallbackActive: false };
      const normalizedJson = JSON.stringify(normalized);
      localStorage.setItem(SYNC_META_STORAGE_KEY, normalizedJson);
      lastWrittenCompactJson = normalizedJson;
      return {
        metadata: normalized,
        result: {
          savedTo: 'localStorage',
          byteSize: measureUtf8Bytes(normalizedJson),
          quotaExceeded: false,
        },
      };
    }
    return {
      metadata: compact,
      result: { savedTo: 'localStorage', byteSize, quotaExceeded: false },
    };
  } catch (err) {
    const quota = isQuotaExceededError(err);
    const fallbackMeta: DriveSyncMetadata = {
      ...compact,
      storageFallbackActive: true,
    };
    memoryMetaFallback = fallbackMeta;
    void idbPut(STORE_META_FALLBACK, 'current', fallbackMeta);
    return {
      metadata: fallbackMeta,
      result: {
        savedTo: 'indexedDB_fallback',
        byteSize,
        quotaExceeded: quota,
        warning: quota
          ? 'Armazenamento local (localStorage) no limite. Metadados de sincronização mantidos com segurança em IndexedDB/memória sem afetar suas ferramentas.'
          : 'Falha ao gravar metadados no localStorage; mantidos em IndexedDB/memória.',
      },
    };
  }
};

export const loadCompactSyncMetadata = (
  defaultInstallationId: string
): {
  metadata: DriveSyncMetadata;
  migratedLegacySnapshots: LocalBackupSnapshot[];
  migratedExtraFields: Record<string, unknown> | null;
  legacyByteSize: number;
} => {
  if (typeof localStorage === 'undefined') {
    const base = memoryMetaFallback ?? toCompactSyncMetadata({}, defaultInstallationId);
    return {
      metadata: base,
      migratedLegacySnapshots: [],
      migratedExtraFields: null,
      legacyByteSize: 0,
    };
  }

  try {
    const raw = localStorage.getItem(SYNC_META_STORAGE_KEY);
    if (!raw) {
      const initial = memoryMetaFallback ?? toCompactSyncMetadata({}, defaultInstallationId);
      saveCompactSyncMetadata(initial);
      return {
        metadata: initial,
        migratedLegacySnapshots: [],
        migratedExtraFields: null,
        legacyByteSize: 0,
      };
    }

    const legacyByteSize = measureUtf8Bytes(raw);
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const legacySnapshots = Array.isArray(parsed.preRestoreSnapshots)
      ? (parsed.preRestoreSnapshots as LocalBackupSnapshot[])
      : [];
    const legacyExtras =
      parsed.preservedExtraFields &&
      typeof parsed.preservedExtraFields === 'object' &&
      !Array.isArray(parsed.preservedExtraFields) &&
      Object.keys(parsed.preservedExtraFields as Record<string, unknown>).length > 0
        ? (parsed.preservedExtraFields as Record<string, unknown>)
        : null;

    const compact = toCompactSyncMetadata(
      parsed as Partial<DriveSyncMetadata>,
      defaultInstallationId
    );

    if (legacySnapshots.length > 0 || legacyExtras !== null) {
      // Migra dados pesados legados para IndexedDB/memória e compacta mgmt_hub_drive_sync_meta_v1
      if (legacySnapshots.length > 0) {
        memorySnapshots = legacySnapshots.slice(0, 5);
        void idbPut(STORE_SNAPSHOTS, 'pre_restore', memorySnapshots);
      }
      if (legacyExtras) {
        memoryExtraFields = legacyExtras;
        void idbPut(STORE_EXTRA_FIELDS, 'remote_extras', legacyExtras);
      }
      const saveRes = saveCompactSyncMetadata(compact);
      if (saveRes.result.quotaExceeded && legacyByteSize > MAX_COMPACT_META_BYTES) {
        // Libera exclusivamente a chave legada gigante após já ter migrado snapshots/extras para memória/IndexedDB
        try {
          localStorage.removeItem(SYNC_META_STORAGE_KEY);
          saveCompactSyncMetadata(compact);
        } catch {
          // Mantém fallback em IndexedDB/memória sem afetar mgmt_hub_tools_v2
        }
      }
    } else {
      lastWrittenCompactJson = JSON.stringify(compact);
    }

    return {
      metadata: compact,
      migratedLegacySnapshots: legacySnapshots,
      migratedExtraFields: legacyExtras,
      legacyByteSize,
    };
  } catch {
    const fallback = memoryMetaFallback ?? toCompactSyncMetadata({}, defaultInstallationId);
    return {
      metadata: fallback,
      migratedLegacySnapshots: [],
      migratedExtraFields: null,
      legacyByteSize: 0,
    };
  }
};

export const recoverSyncMetadataFromIndexedDb = async (): Promise<DriveSyncMetadata | null> => {
  const fromIdb = await idbGet<DriveSyncMetadata>(STORE_META_FALLBACK, 'current');
  if (fromIdb) {
    memoryMetaFallback = fromIdb;
  }
  return fromIdb;
};

export const loadPreRestoreSnapshots = async (): Promise<LocalBackupSnapshot[]> => {
  const fromIdb = await idbGet<LocalBackupSnapshot[]>(STORE_SNAPSHOTS, 'pre_restore');
  if (Array.isArray(fromIdb) && fromIdb.length > 0) {
    memorySnapshots = fromIdb.slice(0, 5);
    return memorySnapshots;
  }
  return memorySnapshots;
};

export const savePreRestoreSnapshots = async (
  snapshots: LocalBackupSnapshot[]
): Promise<LocalBackupSnapshot[]> => {
  const bounded = snapshots.slice(0, 5);
  memorySnapshots = bounded;
  await idbPut(STORE_SNAPSHOTS, 'pre_restore', bounded);
  return bounded;
};

export const loadPreservedExtraFields = async (): Promise<Record<string, unknown>> => {
  const fromIdb = await idbGet<Record<string, unknown>>(
    STORE_EXTRA_FIELDS,
    'remote_extras'
  );
  if (fromIdb && typeof fromIdb === 'object') {
    memoryExtraFields = fromIdb;
    return fromIdb;
  }
  return memoryExtraFields;
};

export const savePreservedExtraFields = async (
  extraFields: Record<string, unknown>
): Promise<void> => {
  memoryExtraFields = extraFields;
  await idbPut(STORE_EXTRA_FIELDS, 'remote_extras', extraFields);
};

export const safeSavePrimaryToolsToLocalStorage = (
  storageKey: string,
  toolsJson: string
): { ok: boolean; quotaExceeded: boolean; byteSize: number } => {
  const byteSize = measureUtf8Bytes(toolsJson);
  if (typeof localStorage === 'undefined') {
    return { ok: true, quotaExceeded: false, byteSize };
  }
  try {
    const current = localStorage.getItem(storageKey);
    if (current === toolsJson) {
      return { ok: true, quotaExceeded: false, byteSize };
    }
    localStorage.setItem(storageKey, toolsJson);
    return { ok: true, quotaExceeded: false, byteSize };
  } catch (err) {
    return {
      ok: false,
      quotaExceeded: isQuotaExceededError(err),
      byteSize,
    };
  }
};
