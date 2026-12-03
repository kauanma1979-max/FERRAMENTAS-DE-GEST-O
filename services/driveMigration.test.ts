import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  auditSelectedDriveFile,
  computeSha256Hex,
  executeSafeRenameMigration,
  OFFICIAL_BACKUP_FILENAME,
  openDriveFilePicker,
} from './driveMigration';

const originalFetch = globalThis.fetch;
const originalWindow = (globalThis as Record<string, unknown>).window;
const originalDocument = (globalThis as Record<string, unknown>).document;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalWindow === undefined) {
    delete (globalThis as Record<string, unknown>).window;
  } else {
    (globalThis as Record<string, unknown>).window = originalWindow;
  }
  if (originalDocument === undefined) {
    delete (globalThis as Record<string, unknown>).document;
  } else {
    (globalThis as Record<string, unknown>).document = originalDocument;
  }
});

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

describe('Picker + files.get — Auditoria e Renomeação Segura Google Drive', () => {
  it('seleciona arquivo via Google Picker API e retorna File ID, nome e MIME type', async () => {
    let capturedToken = '';
    let capturedAppId = '';
    let capturedOrigin = '';
    let pickerVisible = false;

    class MockDocsView {
      setIncludeFolders() {
        return this;
      }
      setSelectFolderEnabled() {
        return this;
      }
    }

    class MockPickerBuilder {
      private cb?: (data: {
        action: string;
        docs?: Array<{ id: string; name?: string; mimeType?: string }>;
      }) => void;

      addView() {
        return this;
      }
      setOAuthToken(token: string) {
        capturedToken = token;
        return this;
      }
      setAppId(appId: string) {
        capturedAppId = appId;
        return this;
      }
      setDeveloperKey() {
        return this;
      }
      setOrigin(origin: string) {
        capturedOrigin = origin;
        return this;
      }
      setTitle() {
        return this;
      }
      setCallback(
        cb: (data: {
          action: string;
          docs?: Array<{ id: string; name?: string; mimeType?: string }>;
        }) => void
      ) {
        this.cb = cb;
        return this;
      }
      build() {
        return {
          setVisible: (visible: boolean) => {
            pickerVisible = visible;
            this.cb?.({
              action: 'picked',
              docs: [
                {
                  id: 'picked-file-123',
                  name: 'backup_antigo.json',
                  mimeType: 'application/json',
                },
              ],
            });
          },
        };
      }
    }

    (globalThis as Record<string, unknown>).window = {
      location: { origin: 'https://example.app', ancestorOrigins: [] },
      google: {
        picker: {
          PickerBuilder: MockPickerBuilder,
          DocsView: MockDocsView,
          ViewId: { DOCS: 'DOCS' },
          Action: { PICKED: 'picked', CANCEL: 'cancel' },
        },
      },
    };

    const selected = await openDriveFilePicker('token-picker-abc', {
      appId: '396084664618',
    });

    assert.equal(pickerVisible, true);
    assert.equal(capturedToken, 'token-picker-abc');
    assert.equal(capturedAppId, '396084664618');
    assert.equal(capturedOrigin, 'https://example.app');
    assert.deepEqual(selected, {
      id: 'picked-file-123',
      name: 'backup_antigo.json',
      mimeType: 'application/json',
    });
  });

  it('audita arquivo existente autorizado via files.get e files.get?alt=media (sem varredura ampla)', async () => {
    const content = JSON.stringify([{ id: '1', name: 'Trello', url: 'https://trello.com' }]);
    const requestedUrls: string[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);

      if (url.includes('/files/file-abc-123?alt=media')) {
        return textResponse(content);
      }
      if (url.includes('/files/file-abc-123?')) {
        return jsonResponse({
          id: 'file-abc-123',
          name: 'backup_gestao_2025-05-01.json',
          mimeType: 'application/json',
          size: String(content.length),
          trashed: false,
        });
      }
      // Targeted collision query returns 0 other official files
      return jsonResponse({ files: [] });
    }) as typeof fetch;

    const report = await auditSelectedDriveFile('fake-token', 'file-abc-123');
    assert.equal(report.status, 'ready_to_rename');
    assert.equal(report.requiresHumanDecision, false);
    assert.equal(report.collisionCheckStatus, 'verified_clear');
    assert.equal(report.inspectedTarget?.metadata.id, 'file-abc-123');
    assert.equal(report.inspectedTarget?.jsonValid, true);
    assert.equal(report.inspectedTarget?.toolCount, 1);
    assert.equal(report.inspectedTarget?.sha256.length, 64);
    assert.ok(requestedUrls[0].includes('/files/file-abc-123'));
  });

  it('trata arquivo não autorizado ou erro 403 em files.get sem operações destrutivas', async () => {
    const methods: string[] = [];
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      methods.push(init?.method || 'GET');
      return jsonResponse(
        { error: { message: 'Request had insufficient authentication scopes.' } },
        403
      );
    }) as typeof fetch;

    const report = await auditSelectedDriveFile('insufficient-token', 'unauth-file-id');
    assert.equal(report.status, 'error');
    assert.equal(report.errorCode, 'PERMISSION_DENIED');
    assert.deepEqual(methods, ['GET']);
  });

  it('não falha com 403 se apenas a consulta auxiliar de colisão for limitada por drive.file', async () => {
    const content = JSON.stringify([{ id: '1', name: 'Notion', url: 'https://notion.so' }]);
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/files/file-ok-1?alt=media')) {
        return textResponse(content);
      }
      if (url.includes('/files/file-ok-1?')) {
        return jsonResponse({
          id: 'file-ok-1',
          name: 'backup_antigo.json',
          mimeType: 'application/json',
          size: String(content.length),
        });
      }
      // Targeted files.list returns 403 due to scope limitation
      return jsonResponse({ error: { message: 'Insufficient scopes' } }, 403);
    }) as typeof fetch;

    const report = await auditSelectedDriveFile('drive-file-token', 'file-ok-1');
    assert.equal(report.status, 'ready_to_rename');
    assert.equal(report.collisionCheckStatus, 'scope_limited');
  });

  it('bloqueia JSON inválido', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('alt=media')) {
        return textResponse('{json-corrompido');
      }
      return jsonResponse({
        id: 'id-bad',
        name: 'backup_gestao_old.json',
        mimeType: 'application/json',
      });
    }) as typeof fetch;

    const report = await auditSelectedDriveFile('fake-token', 'id-bad');
    assert.equal(report.status, 'invalid_json');
    assert.equal(report.requiresHumanDecision, true);
  });

  it('interrompe operação quando há colisão com FERRAMENTAS_DE_GESTAO_BACKUP.json', async () => {
    const content = JSON.stringify([]);
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('alt=media')) {
        return textResponse(content);
      }
      if (url.includes('/files/id-old?')) {
        return jsonResponse({
          id: 'id-old',
          name: 'backup_gestao_2025-01-01.json',
          mimeType: 'application/json',
        });
      }
      return jsonResponse({
        files: [{ id: 'id-official', name: OFFICIAL_BACKUP_FILENAME }],
      });
    }) as typeof fetch;

    const report = await auditSelectedDriveFile('fake-token', 'id-old');
    assert.equal(report.status, 'collision');
    assert.equal(report.collisionCheckStatus, 'collision_detected');
    assert.equal(report.requiresHumanDecision, true);
  });

  it('interrompe operação quando há duplicidade no nome oficial', async () => {
    const content = JSON.stringify([]);
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('alt=media')) {
        return textResponse(content);
      }
      if (url.includes('/files/id-old?')) {
        return jsonResponse({
          id: 'id-old',
          name: 'backup_gestao_2025-01-01.json',
          mimeType: 'application/json',
        });
      }
      return jsonResponse({
        files: [
          { id: 'id-official-1', name: OFFICIAL_BACKUP_FILENAME },
          { id: 'id-official-2', name: OFFICIAL_BACKUP_FILENAME },
        ],
      });
    }) as typeof fetch;

    const report = await auditSelectedDriveFile('fake-token', 'id-old');
    assert.equal(report.status, 'duplicate_official');
    assert.equal(report.collisionCheckStatus, 'duplicate_official');
    assert.equal(report.requiresHumanDecision, true);
  });

  it('executa PATCH exclusivo preservando File ID e SHA-256 idêntico antes e depois', async () => {
    const content = JSON.stringify([{ id: '1', name: 'Slack', url: 'https://slack.com' }]);
    const expectedHash = await computeSha256Hex(new TextEncoder().encode(content).buffer);
    let currentName = 'backup_gestao_2025-02-10.json';
    const calls: Array<{ method: string; url: string; body?: string }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || 'GET';
      calls.push({ method, url, body: init?.body ? String(init.body) : undefined });

      if (method === 'PATCH' && url.includes('/files/file-xyz-999')) {
        const parsed = JSON.parse(String(init?.body || '{}'));
        currentName = parsed.name;
        return jsonResponse({
          id: 'file-xyz-999',
          name: currentName,
          mimeType: 'application/json',
        });
      }

      if (url.includes('/files/file-xyz-999?alt=media')) {
        return textResponse(content);
      }

      if (url.includes('/files/file-xyz-999?')) {
        return jsonResponse({
          id: 'file-xyz-999',
          name: currentName,
          mimeType: 'application/json',
          size: String(content.length),
        });
      }

      return jsonResponse({
        files:
          currentName === OFFICIAL_BACKUP_FILENAME
            ? [{ id: 'file-xyz-999', name: currentName }]
            : [],
      });
    }) as typeof fetch;

    const audit = await auditSelectedDriveFile('fake-token', 'file-xyz-999');
    assert.equal(audit.status, 'ready_to_rename');

    const renameResult = await executeSafeRenameMigration('fake-token', audit);
    assert.equal(renameResult.success, true);
    assert.equal(renameResult.fileId, 'file-xyz-999');
    assert.equal(renameResult.fileIdPreserved, true);
    assert.equal(renameResult.observedNameAfterPatch, OFFICIAL_BACKUP_FILENAME);
    assert.equal(renameResult.nameMatchesOfficial, true);
    assert.equal(renameResult.sha256Match, true);
    assert.equal(renameResult.preSha256, expectedHash);
    assert.equal(renameResult.postSha256, expectedHash);

    const patchCalls = calls.filter((c) => c.method === 'PATCH');
    const destructiveCalls = calls.filter(
      (c) => c.method === 'POST' || c.method === 'DELETE' || c.method === 'PUT'
    );
    assert.equal(patchCalls.length, 1);
    assert.equal(destructiveCalls.length, 0);
    assert.deepEqual(JSON.parse(patchCalls[0].body || '{}'), {
      name: OFFICIAL_BACKUP_FILENAME,
    });
  });
});
