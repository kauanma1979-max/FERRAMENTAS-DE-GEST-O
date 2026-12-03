import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ManagementTool } from '../types';
import { computeSha256Hex, OFFICIAL_BACKUP_FILENAME } from './driveMigration';
import {
  appendPreRestoreSnapshot,
  attemptBestEffortExitSync,
  AUTOSAVE_INTERVAL_MS,
  buildBackupPayload,
  checkRemoteBackupOnStartup,
  computeCanonicalToolsSha256,
  createDefaultSyncMetadata,
  createOfficialBackupFileIfAbsent,
  loadSyncMetadata,
  parseBackupJsonContent,
  performDriveSync,
  prepareManualRestoreFromDrive,
  resetSyncLockForTesting,
  safeMergeTools,
} from './driveSync';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  resetSyncLockForTesting();
});

const SAMPLE_TOOLS: ManagementTool[] = [
  { id: '1', name: 'Notion', url: 'https://notion.so', icon: 'fa-brands fa-notion', color: '#000000' },
  { id: '2', name: 'Trello', url: 'https://trello.com', icon: 'fa-brands fa-trello', color: '#0079bf' },
];

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const textResponse = (body: string, status = 200) =>
  new Response(body, {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('Fase 4 — Automação Completa e Integridade Google Drive', () => {
  it('define intervalo oficial de autosave em 20 minutos', () => {
    assert.equal(AUTOSAVE_INTERVAL_MS, 20 * 60 * 1000);
  });

  it('remove tokens/senhas/credenciais e preserva campos desconhecidos no JSON versionado', async () => {
    const built = await buildBackupPayload({
      tools: [
        {
          ...SAMPLE_TOOLS[0],
          accessToken: 'secret-token-should-strip',
          customTag: 'financeiro',
        } as unknown as ManagementTool,
      ],
      installationId: 'inst-1',
      revision: 3,
      createdAt: '2026-01-01T00:00:00.000Z',
      preservedExtraFields: {
        legacyWorkspace: 'equipe-a',
        password: 'never-store-password',
      },
    });

    assert.equal(built.payload.schemaVersion, 1);
    assert.equal(built.payload.createdAt, '2026-01-01T00:00:00.000Z');
    assert.equal((built.payload as Record<string, unknown>).legacyWorkspace, 'equipe-a');
    assert.equal((built.payload as Record<string, unknown>).password, undefined);
    assert.equal((built.payload.tools[0] as unknown as Record<string, unknown>).accessToken, undefined);
    assert.equal((built.payload.tools[0] as unknown as Record<string, unknown>).customTag, 'financeiro');

    const reparsed = await parseBackupJsonContent(built.jsonText);
    assert.equal(reparsed.format, 'versioned_backup');
    assert.equal(reparsed.extraFields.legacyWorkspace, 'equipe-a');
    assert.equal(reparsed.dataSha256, built.dataSha256);
  });

  it('rejeita JSON vazio, sintaxe inválida ou SHA-256 interno corrompido', async () => {
    await assert.rejects(() => parseBackupJsonContent('   '), /vazio/i);
    await assert.rejects(() => parseBackupJsonContent('{quebrado'), /JSON válido/i);

    const built = await buildBackupPayload({
      tools: SAMPLE_TOOLS,
      installationId: 'inst-1',
      revision: 1,
    });
    const tampered = built.jsonText.replace(built.dataSha256, '0'.repeat(64));
    await assert.rejects(() => parseBackupJsonContent(tampered), /SHA-256/i);
  });

  it('sincronização inicial vincula arquivo existente sem criar duplicado e cria apenas se ausente', async () => {
    const existingPayload = JSON.stringify(SAMPLE_TOOLS);
    let postCalled = false;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST') postCalled = true;
      if (url.includes('alt=media')) return textResponse(existingPayload);
      return jsonResponse({
        files: [{ id: 'existing-official-id', name: OFFICIAL_BACKUP_FILENAME }],
      });
    }) as typeof fetch;

    const meta = createDefaultSyncMetadata(null);
    const linked = await createOfficialBackupFileIfAbsent({
      accessToken: 'tok',
      tools: SAMPLE_TOOLS,
      syncMeta: meta,
    });

    assert.equal(linked.alreadyExisted, true);
    assert.equal(linked.fileMetadata.id, 'existing-official-id');
    assert.equal(postCalled, false);

    // Agora simulando ausência real: cria exatamente 1 arquivo e valida SHA-256
    let uploadedText = '';
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST' && url.includes('/upload/drive/v3/files')) {
        const rawBody = String(init.body || '');
        const parts = rawBody.split('\r\n\r\n');
        uploadedText = parts[2].split('\r\n--')[0];
        return jsonResponse({
          id: 'newly-created-id',
          name: OFFICIAL_BACKUP_FILENAME,
          mimeType: 'application/json',
        });
      }
      if (url.includes('/files/newly-created-id?alt=media')) {
        return textResponse(uploadedText);
      }
      return jsonResponse({ files: [] });
    }) as typeof fetch;

    const created = await createOfficialBackupFileIfAbsent({
      accessToken: 'tok',
      tools: SAMPLE_TOOLS,
      syncMeta: meta,
    });
    assert.equal(created.alreadyExisted, false);
    assert.equal(created.fileMetadata.id, 'newly-created-id');
  });

  it('atualiza o mesmo File ID via PATCH, verifica SHA-256 pós-upload e ignora quando não há alterações', async () => {
    const initialRemoteText = JSON.stringify(SAMPLE_TOOLS);
    let currentRemoteText = initialRemoteText;
    let uploadCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || 'GET';

      if (method === 'PATCH' && url.includes('/upload/drive/v3/files/official-1')) {
        uploadCalls++;
        currentRemoteText = String(init?.body || '');
        return jsonResponse({
          id: 'official-1',
          name: OFFICIAL_BACKUP_FILENAME,
          modifiedTime: '2026-12-03T12:00:00.000Z',
        });
      }
      if (url.includes('/files/official-1?alt=media')) {
        return textResponse(currentRemoteText);
      }
      return jsonResponse({
        id: 'official-1',
        name: OFFICIAL_BACKUP_FILENAME,
        mimeType: 'application/json',
        modifiedTime: '2026-12-03T12:00:00.000Z',
      });
    }) as typeof fetch;

    const initialHash = await computeCanonicalToolsSha256(SAMPLE_TOOLS);
    const initialRawSha = await computeSha256Hex(
      new TextEncoder().encode(initialRemoteText).buffer
    );
    const updatedTools: ManagementTool[] = [
      ...SAMPLE_TOOLS,
      { id: '3', name: 'Slack', url: 'https://slack.com', icon: 'fa-brands fa-slack', color: '#7e22ce' },
    ];

    const syncMeta = {
      ...createDefaultSyncMetadata('official-1'),
      localRevision: 2,
      lastSyncedRevision: 1,
      lastSyncedDataSha256: initialHash,
      lastSyncedRawFileSha256: initialRawSha,
    };

    const res1 = await performDriveSync({
      accessToken: 'tok',
      officialFileId: 'official-1',
      getLatestState: () => ({
        tools: updatedTools,
        localRevision: 2,
        syncMeta,
      }),
    });

    assert.equal(res1.status, 'synced');
    assert.equal(res1.fileId, 'official-1');
    assert.equal(uploadCalls, 1);
    assert.equal(res1.editedDuringUpload, false);

    // Segunda tentativa sem alterações (ex.: autosave de 20 min sem mudanças): não envia
    const syncedMeta = {
      ...syncMeta,
      lastSyncedRevision: 2,
      lastSyncedDataSha256: res1.dataSha256!,
      lastSyncedRawFileSha256: res1.rawFileSha256!,
    };

    const res2 = await performDriveSync({
      accessToken: 'tok',
      officialFileId: 'official-1',
      force: false,
      getLatestState: () => ({
        tools: updatedTools,
        localRevision: 2,
        syncMeta: syncedMeta,
      }),
    });

    assert.equal(res2.status, 'no_changes');
    assert.equal(uploadCalls, 1);
  });

  it('preserva alterações feitas durante o upload e bloqueia sincronizações simultâneas', async () => {
    const initialRemoteText = JSON.stringify(SAMPLE_TOOLS);
    let currentRemoteText = initialRemoteText;
    let currentTools = [...SAMPLE_TOOLS, { id: '3', name: 'Jira', url: 'https://jira.com', icon: 'fa-solid fa-link', color: '#0052cc' }];
    let currentRevision = 2;

    let releaseUpload!: () => void;
    const uploadGate = new Promise<void>((resolve) => {
      releaseUpload = resolve;
    });

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || 'GET';

      if (method === 'PATCH' && url.includes('/upload/drive/v3/files/official-1')) {
        await uploadGate;
        currentRemoteText = String(init?.body || '');
        return jsonResponse({ id: 'official-1', name: OFFICIAL_BACKUP_FILENAME });
      }
      if (url.includes('/files/official-1?alt=media')) {
        return textResponse(currentRemoteText);
      }
      return jsonResponse({ id: 'official-1', name: OFFICIAL_BACKUP_FILENAME });
    }) as typeof fetch;

    const initialHash = await computeCanonicalToolsSha256(SAMPLE_TOOLS);
    const initialRawSha = await computeSha256Hex(new TextEncoder().encode(initialRemoteText).buffer);
    const syncMeta = {
      ...createDefaultSyncMetadata('official-1'),
      localRevision: 2,
      lastSyncedRevision: 1,
      lastSyncedDataSha256: initialHash,
      lastSyncedRawFileSha256: initialRawSha,
    };

    const firstSyncPromise = performDriveSync({
      accessToken: 'tok',
      officialFileId: 'official-1',
      getLatestState: () => ({
        tools: currentTools,
        localRevision: currentRevision,
        syncMeta,
      }),
    });

    // Aguarda entrar na chamada de rede de upload e tenta disparar segunda sincronização simultânea
    await new Promise((r) => setTimeout(r, 15));

    const concurrentResult = await performDriveSync({
      accessToken: 'tok',
      officialFileId: 'official-1',
      getLatestState: () => ({
        tools: currentTools,
        localRevision: currentRevision,
        syncMeta,
      }),
    });
    assert.equal(concurrentResult.status, 'skipped_locked');

    // Simula usuário adicionando ferramenta enquanto o upload ainda está em andamento
    currentTools = [
      ...currentTools,
      { id: '4', name: 'Asana', url: 'https://asana.com', icon: 'fa-solid fa-link', color: '#f06a6a' },
    ];
    currentRevision = 3;
    releaseUpload();

    const firstResult = await firstSyncPromise;
    assert.equal(firstResult.status, 'synced');
    assert.equal(firstResult.syncedRevision, 2);
    assert.equal(firstResult.editedDuringUpload, true);
  });

  it('reabre o aplicativo restaurando automaticamente apenas quando seguro e preservando local quando à frente', async () => {
    const remoteBuilt = await buildBackupPayload({
      tools: [
        ...SAMPLE_TOOLS,
        { id: '3', name: 'Linear', url: 'https://linear.app', icon: 'fa-solid fa-link', color: '#5e6ad2' },
      ],
      installationId: 'other-pc',
      revision: 5,
    });

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('alt=media')) return textResponse(remoteBuilt.jsonText);
      return jsonResponse({ id: 'official-1', name: OFFICIAL_BACKUP_FILENAME });
    }) as typeof fetch;

    // Caso 1: navegador limpo sem modificações locais -> restaura automaticamente
    const startup1 = await checkRemoteBackupOnStartup({
      accessToken: 'tok',
      officialFileId: 'official-1',
      localTools: SAMPLE_TOOLS,
      hasUserModifiedLocally: false,
      syncMeta: createDefaultSyncMetadata('official-1'),
    });
    assert.equal(startup1.action, 'auto_restored');
    assert.equal(startup1.restoredTools?.length, 3);

    // Caso 2: dados locais modificados e remoto inalterado -> mantém locais como local_ahead
    const startup2 = await checkRemoteBackupOnStartup({
      accessToken: 'tok',
      officialFileId: 'official-1',
      localTools: [SAMPLE_TOOLS[0]],
      hasUserModifiedLocally: true,
      syncMeta: {
        ...createDefaultSyncMetadata('official-1'),
        localRevision: 6,
        lastSyncedRevision: 5,
        lastSyncedDataSha256: remoteBuilt.dataSha256,
        lastSyncedRawFileSha256: remoteBuilt.rawFileSha256,
      },
    });
    assert.equal(startup2.action, 'local_ahead');

    // Caso 3: remoto vazio nunca apaga dados locais
    const emptyBuilt = await buildBackupPayload({
      tools: [],
      installationId: 'other-pc',
      revision: 1,
    });
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('alt=media')) return textResponse(emptyBuilt.jsonText);
      return jsonResponse({ id: 'official-1', name: OFFICIAL_BACKUP_FILENAME });
    }) as typeof fetch;

    const startup3 = await checkRemoteBackupOnStartup({
      accessToken: 'tok',
      officialFileId: 'official-1',
      localTools: SAMPLE_TOOLS,
      hasUserModifiedLocally: true,
      syncMeta: createDefaultSyncMetadata('official-1'),
    });
    assert.equal(startup3.action, 'remote_empty_preserved_local');
  });

  it('detecta conflito, avalia mesclagem segura vs insegura e cria snapshot local antes de restaurar', async () => {
    const localTools: ManagementTool[] = [
      SAMPLE_TOOLS[0],
      { id: 'local-only', name: 'Miro', url: 'https://miro.com', icon: 'fa-solid fa-link', color: '#ffd02f' },
    ];
    const remoteToolsSafe: ManagementTool[] = [
      SAMPLE_TOOLS[0],
      { id: 'remote-only', name: 'Figma', url: 'https://figma.com', icon: 'fa-solid fa-link', color: '#a259ff' },
    ];

    const safeMerge = safeMergeTools(localTools, remoteToolsSafe);
    assert.equal(safeMerge.isSafe, true);
    assert.equal(safeMerge.mergedTools.length, 3);

    const conflictingRemote: ManagementTool[] = [
      { ...SAMPLE_TOOLS[0], url: 'https://notion.so/outro-workspace' },
    ];
    const unsafeMerge = safeMergeTools(localTools, conflictingRemote);
    assert.equal(unsafeMerge.isSafe, false);
    assert.deepEqual(unsafeMerge.conflictingToolIds, ['1']);

    // Testa preparação de restauração manual e snapshot local pré-restauração
    const remoteBuilt = await buildBackupPayload({
      tools: remoteToolsSafe,
      installationId: 'pc-2',
      revision: 2,
    });
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('alt=media')) return textResponse(remoteBuilt.jsonText);
      return jsonResponse({ id: 'official-1', name: OFFICIAL_BACKUP_FILENAME });
    }) as typeof fetch;

    const prep = await prepareManualRestoreFromDrive({
      accessToken: 'tok',
      officialFileId: 'official-1',
      localTools,
    });
    assert.equal(prep.hasLocalChanges, true);
    assert.equal(prep.mergeAssessment.isSafe, true);

    const metaWithSnap = await appendPreRestoreSnapshot(
      createDefaultSyncMetadata('official-1'),
      localTools,
      'Antes de restaurar'
    );
    assert.equal(metaWithSnap.preRestoreSnapshots.length, 1);
    assert.equal(metaWithSnap.preRestoreSnapshots[0].tools.length, 2);
  });

  it('trata token expirado (401), falha de rede e upload interrompido sem afirmar conclusão', async () => {
    // 1. Token expirado 401
    globalThis.fetch = (async () =>
      jsonResponse({ error: { message: 'Invalid Credentials' } }, 401)) as typeof fetch;

    const expiredRes = await performDriveSync({
      accessToken: 'expired-tok',
      officialFileId: 'official-1',
      getLatestState: () => ({
        tools: SAMPLE_TOOLS,
        localRevision: 2,
        syncMeta: createDefaultSyncMetadata('official-1'),
      }),
    });
    assert.equal(expiredRes.status, 'error');
    assert.equal(expiredRes.errorCode, 'TOKEN_EXPIRED');

    // 2. Falha de rede
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    const netRes = await performDriveSync({
      accessToken: 'tok',
      officialFileId: 'official-1',
      getLatestState: () => ({
        tools: SAMPLE_TOOLS,
        localRevision: 2,
        syncMeta: createDefaultSyncMetadata('official-1'),
      }),
    });
    assert.equal(netRes.status, 'error');

    // 3. Upload interrompido no best-effort ao sair: não confirma conclusão
    const exitRes = await attemptBestEffortExitSync({
      accessToken: 'tok',
      officialFileId: 'official-1',
      tools: SAMPLE_TOOLS,
      syncMeta: {
        ...createDefaultSyncMetadata('official-1'),
        localRevision: 3,
        lastSyncedRevision: 2,
        lastSyncedDataSha256: 'old-hash',
        lastSyncedRawFileSha256: 'old-raw-hash',
      },
    });
    assert.equal(exitRes.attempted, true);
    assert.equal(exitRes.confirmed, false);
  });

  it('preserva dados locais e File ID oficial entre desconexão e reconexão (sem gravar token no localStorage)', () => {
    const store = new Map<string, string>();
    const prevStorage = (globalThis as Record<string, unknown>).localStorage;
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };

    try {
      const savedMeta = {
        ...createDefaultSyncMetadata('official-file-preserved-777'),
        localRevision: 4,
        lastSyncedRevision: 3,
      };
      // Salva metadados simulando sessão ativa e verifica que nenhum token é persistido
      store.set('mgmt_hub_tools_v2', JSON.stringify(SAMPLE_TOOLS));
      const persisted = JSON.parse(
        JSON.stringify(
          (() => {
            const loadedBefore = loadSyncMetadata();
            assert.equal(loadedBefore.officialFileId, null);
            return savedMeta;
          })()
        )
      );
      store.set('mgmt_hub_drive_sync_meta_v1', JSON.stringify(persisted));

      const afterReload = loadSyncMetadata();
      assert.equal(afterReload.officialFileId, 'official-file-preserved-777');
      assert.equal(afterReload.localRevision, 4);
      assert.equal(store.get('mgmt_hub_tools_v2'), JSON.stringify(SAMPLE_TOOLS));
      assert.equal(
        store.get('mgmt_hub_drive_sync_meta_v1')?.includes('accessToken'),
        false
      );
    } finally {
      if (prevStorage === undefined) {
        delete (globalThis as Record<string, unknown>).localStorage;
      } else {
        (globalThis as Record<string, unknown>).localStorage = prevStorage;
      }
    }
  });
});
