import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ManagementTool } from '../types';
import { OFFICIAL_BACKUP_FILENAME } from './driveMigration';
import {
  appendPreRestoreSnapshot,
  createDefaultSyncMetadata,
  getRemoteExtraFields,
  loadSyncMetadataAsync,
  persistRemoteExtraFields,
  resetSyncLockForTesting,
} from './driveSync';
import {
  loadCompactSyncMetadata,
  loadPreRestoreSnapshots,
  MAX_COMPACT_META_BYTES,
  measureUtf8Bytes,
  safeSavePrimaryToolsToLocalStorage,
  saveCompactSyncMetadata,
  SYNC_META_STORAGE_KEY,
} from './localBackupStorage';

const prevStorage = (globalThis as Record<string, unknown>).localStorage;
const prevIndexedDb = (globalThis as Record<string, unknown>).indexedDB;

const installMockLocalStorage = (options?: {
  initial?: Record<string, string>;
  throwQuotaOnKeys?: Set<string>;
  maxTotalBytes?: number;
}) => {
  const store = new Map<string, string>(Object.entries(options?.initial ?? {}));
  let setCalls = 0;

  const mock = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      setCalls++;
      if (options?.throwQuotaOnKeys?.has(k)) {
        const err = new Error(`Failed to execute 'setItem' on 'Storage': Setting the value of '${k}' exceeded the quota.`);
        (err as { name: string }).name = 'QuotaExceededError';
        throw err;
      }
      if (typeof options?.maxTotalBytes === 'number') {
        let total = measureUtf8Bytes(v);
        for (const [ek, ev] of store.entries()) {
          if (ek !== k) total += measureUtf8Bytes(ev);
        }
        if (total > options.maxTotalBytes) {
          const err = new Error(`Setting the value of '${k}' exceeded the quota.`);
          (err as { name: string }).name = 'QuotaExceededError';
          throw err;
        }
      }
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      throw new Error('localStorage.clear() nunca deve ser chamado!');
    },
  };

  (globalThis as Record<string, unknown>).localStorage = mock;
  return { store, getSetCalls: () => setCalls };
};

afterEach(() => {
  resetSyncLockForTesting();
  if (prevStorage === undefined) {
    delete (globalThis as Record<string, unknown>).localStorage;
  } else {
    (globalThis as Record<string, unknown>).localStorage = prevStorage;
  }
  if (prevIndexedDb === undefined) {
    delete (globalThis as Record<string, unknown>).indexedDB;
  } else {
    (globalThis as Record<string, unknown>).indexedDB = prevIndexedDb;
  }
});

const LARGE_BASE64_IMAGE = `data:image/png;base64,${'A'.repeat(180_000)}`;

const SAMPLE_TOOLS_WITH_IMAGE: ManagementTool[] = [
  {
    id: '1',
    name: 'ERP Principal',
    url: 'https://erp.example.com',
    icon: 'fa-solid fa-building',
    image: LARGE_BASE64_IMAGE,
    color: '#000000',
  },
];

describe('Correção QuotaExceededError — Armazenamento Local e Fallback', () => {
  it('1. salva metadados pequenos (< 1 KB) em mgmt_hub_drive_sync_meta_v1 e evita gravações repetitivas', () => {
    const { store, getSetCalls } = installMockLocalStorage();

    const meta = {
      ...createDefaultSyncMetadata('official-file-123'),
      localRevision: 7,
      lastSyncedRevision: 7,
      lastSyncedDataSha256: 'a'.repeat(64),
      lastSyncedRawFileSha256: 'b'.repeat(64),
      lastSyncedAt: '2026-12-06T20:00:00.000Z',
      hasPendingChangesHint: false,
    };

    const first = saveCompactSyncMetadata(meta);
    assert.equal(first.result.savedTo, 'localStorage');
    assert.equal(first.result.quotaExceeded, false);
    assert.ok(first.result.byteSize < 1024, `Esperado < 1KB, obtido ${first.result.byteSize}`);
    assert.equal(getSetCalls(), 1);

    const storedRaw = store.get(SYNC_META_STORAGE_KEY)!;
    const parsed = JSON.parse(storedRaw);
    assert.equal(parsed.officialFileId, 'official-file-123');
    assert.equal(parsed.officialFileName, OFFICIAL_BACKUP_FILENAME);
    assert.equal(parsed.preRestoreSnapshots, undefined);
    assert.equal(parsed.preservedExtraFields, undefined);

    // Segunda gravação idêntica deve ser ignorada sem tocar localStorage
    const second = saveCompactSyncMetadata(meta);
    assert.equal(second.result.savedTo, 'unchanged');
    assert.equal(getSetCalls(), 1);
  });

  it('2. migra e compacta metadados legados gigantes sem alterar mgmt_hub_tools_v2', async () => {
    const primaryToolsJson = JSON.stringify(SAMPLE_TOOLS_WITH_IMAGE);
    const legacyOversizedMeta = {
      ...createDefaultSyncMetadata('official-legacy-999'),
      localRevision: 12,
      lastSyncedRevision: 11,
      preservedExtraFields: {
        legacyNote: 'preservar',
        bigBlob: 'Z'.repeat(50_000),
      },
      preRestoreSnapshots: [
        {
          id: 'snap-1',
          savedAt: '2026-12-05T10:00:00.000Z',
          reason: 'Snapshot legado gigante',
          dataSha256: 'c'.repeat(64),
          tools: SAMPLE_TOOLS_WITH_IMAGE,
        },
        {
          id: 'snap-2',
          savedAt: '2026-12-05T11:00:00.000Z',
          reason: 'Snapshot legado gigante 2',
          dataSha256: 'd'.repeat(64),
          tools: SAMPLE_TOOLS_WITH_IMAGE,
        },
      ],
    };

    const legacySerialized = JSON.stringify(legacyOversizedMeta);
    assert.ok(measureUtf8Bytes(legacySerialized) > 350_000);

    const { store } = installMockLocalStorage({
      initial: {
        mgmt_hub_tools_v2: primaryToolsJson,
        [SYNC_META_STORAGE_KEY]: legacySerialized,
      },
    });

    const loaded = loadCompactSyncMetadata('fallback-inst');
    assert.equal(loaded.metadata.officialFileId, 'official-legacy-999');
    assert.equal(loaded.metadata.localRevision, 12);
    assert.equal(loaded.migratedLegacySnapshots.length, 2);

    // Chave no localStorage foi compactada para < 1KB
    const compactedRaw = store.get(SYNC_META_STORAGE_KEY)!;
    assert.ok(measureUtf8Bytes(compactedRaw) < 1024);

    // Dados principais permaneceram 100% intactos
    assert.equal(store.get('mgmt_hub_tools_v2'), primaryToolsJson);

    // Snapshots e extraFields continuam acessíveis fora do localStorage
    const snapshots = await loadPreRestoreSnapshots();
    assert.equal(snapshots.length, 2);
    const extras = await getRemoteExtraFields();
    assert.equal(extras.legacyNote, 'preservar');
  });

  it('3. trata QuotaExceededError simulado sem quebrar, sem limpar localStorage e ativando fallback', async () => {
    const primaryToolsJson = JSON.stringify([
      { id: '1', name: 'Notion', url: 'https://notion.so', icon: 'fa-solid fa-link', color: '#000' },
    ]);

    const { store } = installMockLocalStorage({
      initial: {
        mgmt_hub_tools_v2: primaryToolsJson,
      },
      throwQuotaOnKeys: new Set([SYNC_META_STORAGE_KEY]),
    });

    const meta = createDefaultSyncMetadata('official-quota-777');
    const saved = saveCompactSyncMetadata(meta);

    assert.equal(saved.result.quotaExceeded, true);
    assert.equal(saved.result.savedTo, 'indexedDB_fallback');
    assert.equal(saved.metadata.storageFallbackActive, true);
    assert.equal(saved.metadata.officialFileId, 'official-quota-777');
    assert.ok(saved.result.warning && saved.result.warning.length > 0);

    // mgmt_hub_tools_v2 preservado integralmente
    assert.equal(store.get('mgmt_hub_tools_v2'), primaryToolsJson);

    // Reabertura em memória recupera metadados mesmo sem ter conseguido gravar no localStorage
    const reloaded = await loadSyncMetadataAsync();
    assert.equal(reloaded.metadata.officialFileId, 'official-quota-777');
  });

  it('4. protege mgmt_hub_tools_v2 com safeSavePrimaryToolsToLocalStorage sem chamar clear()', () => {
    const existingTools = JSON.stringify([
      { id: '1', name: 'Atual', url: 'https://a.com', icon: 'fa-solid fa-link', color: '#000' },
    ]);
    const { store } = installMockLocalStorage({
      initial: { mgmt_hub_tools_v2: existingTools },
      throwQuotaOnKeys: new Set(['mgmt_hub_tools_v2']),
    });

    // Escrita idêntica não falha
    const sameRes = safeSavePrimaryToolsToLocalStorage('mgmt_hub_tools_v2', existingTools);
    assert.equal(sameRes.ok, true);

    // Escrita maior que falha por QuotaExceededError retorna erro controlado e preserva valor anterior
    const hugeTools = JSON.stringify(SAMPLE_TOOLS_WITH_IMAGE);
    const failRes = safeSavePrimaryToolsToLocalStorage('mgmt_hub_tools_v2', hugeTools);
    assert.equal(failRes.ok, false);
    assert.equal(failRes.quotaExceeded, true);
    assert.equal(store.get('mgmt_hub_tools_v2'), existingTools);
  });

  it('5. recupera gravação normal em localStorage após liberação de espaço e limita snapshots fora do localStorage', async () => {
    const { store } = installMockLocalStorage({
      maxTotalBytes: 250_000,
    });

    // Primeiro: falha simulada de cota ao tentar gravar metadados quando localStorage já está cheio
    const bigDummy = 'X'.repeat(249_950);
    store.set('mgmt_hub_tools_v2', bigDummy);

    const meta = createDefaultSyncMetadata('official-recover-555');
    const failedSave = saveCompactSyncMetadata(meta);
    assert.equal(failedSave.result.quotaExceeded, true);
    assert.equal(failedSave.metadata.storageFallbackActive, true);

    // Cria 7 snapshots grandes — devem ficar fora do localStorage e limitados a 5
    for (let i = 1; i <= 7; i++) {
      await appendPreRestoreSnapshot(SAMPLE_TOOLS_WITH_IMAGE, `Snap ${i}`);
    }
    const snaps = await loadPreRestoreSnapshots();
    assert.equal(snaps.length, 5);
    assert.equal(snaps[0].reason, 'Snap 7');
    assert.equal(store.get(SYNC_META_STORAGE_KEY), undefined);

    // Salva extraFields grandes fora do localStorage
    await persistRemoteExtraFields({ customBig: 'Y'.repeat(300_000) });
    assert.equal(store.get(SYNC_META_STORAGE_KEY), undefined);

    // Agora libera espaço em mgmt_hub_tools_v2 (ex: usuário removeu imagem pesada) e salva novamente
    store.set('mgmt_hub_tools_v2', '[{"id":"1"}]');
    const recoveredSave = saveCompactSyncMetadata({
      ...failedSave.metadata,
      lastSyncedRevision: 3,
    });
    assert.equal(recoveredSave.result.quotaExceeded, false);
    assert.equal(recoveredSave.result.savedTo, 'localStorage');
    assert.equal(recoveredSave.metadata.storageFallbackActive, false);
    assert.equal(recoveredSave.metadata.officialFileId, 'official-recover-555');
    assert.ok(measureUtf8Bytes(store.get(SYNC_META_STORAGE_KEY)!) <= MAX_COMPACT_META_BYTES);

    // Reabertura após recuperação lê os metadados compactos corretamente
    const reopened = loadCompactSyncMetadata('inst-new');
    assert.equal(reopened.metadata.officialFileId, 'official-recover-555');
    assert.equal(reopened.metadata.lastSyncedRevision, 3);
    assert.equal(reopened.metadata.storageFallbackActive, false);
  });

  it('6. bloqueia envio de metadado acima do teto MAX_COMPACT_META_BYTES para proteger localStorage', () => {
    const { store } = installMockLocalStorage();
    const oversizedFieldMeta = {
      ...createDefaultSyncMetadata('official-1'),
      installationId: 'I'.repeat(MAX_COMPACT_META_BYTES + 1024),
    };

    const res = saveCompactSyncMetadata(oversizedFieldMeta);
    assert.equal(res.result.quotaExceeded, true);
    assert.equal(res.result.savedTo, 'indexedDB_fallback');
    assert.equal(store.get(SYNC_META_STORAGE_KEY), undefined);
  });
});
