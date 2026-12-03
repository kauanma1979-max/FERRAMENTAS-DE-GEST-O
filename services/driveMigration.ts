import {
  CollisionCheckStatus,
  DriveAuditFileDetail,
  DriveAuditReport,
  DriveFileMetadata,
  DriveRenameReport,
  SelectedDriveFile,
} from '../types';

export const OFFICIAL_BACKUP_FILENAME = 'FERRAMENTAS_DE_GESTAO_BACKUP.json';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';

export class DriveApiError extends Error {
  code: 'TOKEN_EXPIRED' | 'PERMISSION_DENIED' | 'OFFLINE' | 'NOT_FOUND' | 'UNKNOWN';
  httpStatus?: number;

  constructor(
    message: string,
    code: 'TOKEN_EXPIRED' | 'PERMISSION_DENIED' | 'OFFLINE' | 'NOT_FOUND' | 'UNKNOWN',
    httpStatus?: number
  ) {
    super(message);
    this.name = 'DriveApiError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export const computeSha256Hex = async (buffer: ArrayBuffer): Promise<string> => {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
};

export const handleFetchFailure = (err: unknown): never => {
  if (err instanceof DriveApiError) {
    throw err;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new DriveApiError(
      'Sem conexão com a internet. Verifique sua rede e tente novamente.',
      'OFFLINE'
    );
  }
  throw new DriveApiError(
    err instanceof Error ? err.message : 'Falha de comunicação com o Google Drive.',
    'UNKNOWN'
  );
};

export const assertDriveResponseOk = async (res: Response): Promise<void> => {
  if (res.ok) return;

  let detail = '';
  try {
    const errBody = await res.json();
    detail = errBody?.error?.message || '';
  } catch {
    detail = res.statusText || '';
  }

  if (res.status === 401) {
    throw new DriveApiError(
      'Autorização do Google expirada (401). Clique em "Reconectar Google" para obter uma nova autorização sem perder seus dados locais.',
      'TOKEN_EXPIRED',
      401
    );
  }
  if (res.status === 403) {
    throw new DriveApiError(
      `Permissão insuficiente ou arquivo não autorizado pelo Google Picker (403). ${detail ? `Detalhe: ${detail}` : ''}`,
      'PERMISSION_DENIED',
      403
    );
  }
  if (res.status === 404) {
    throw new DriveApiError(
      `Arquivo não encontrado no Google Drive (404). ${detail}`,
      'NOT_FOUND',
      404
    );
  }
  throw new DriveApiError(
    `Erro na API do Google Drive (${res.status}): ${detail || 'Erro desconhecido'}`,
    'UNKNOWN',
    res.status
  );
};

export const getDriveFileMetadata = async (
  accessToken: string,
  fileId: string
): Promise<DriveFileMetadata> => {
  try {
    const params = new URLSearchParams({
      fields: 'id,name,mimeType,size,createdTime,modifiedTime,md5Checksum,parents,trashed',
      supportsAllDrives: 'true',
    });

    const res = await fetch(
      `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?${params.toString()}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    await assertDriveResponseOk(res);
    return (await res.json()) as DriveFileMetadata;
  } catch (err) {
    return handleFetchFailure(err);
  }
};

export const downloadDriveFileRaw = async (
  accessToken: string,
  fileId: string
): Promise<ArrayBuffer> => {
  try {
    const params = new URLSearchParams({
      alt: 'media',
      supportsAllDrives: 'true',
    });

    const res = await fetch(
      `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?${params.toString()}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    await assertDriveResponseOk(res);
    return await res.arrayBuffer();
  } catch (err) {
    return handleFetchFailure(err);
  }
};

const inspectDriveFileDetail = async (
  accessToken: string,
  metadata: DriveFileMetadata
): Promise<DriveAuditFileDetail> => {
  const rawBuffer = await downloadDriveFileRaw(accessToken, metadata.id);
  const sha256 = await computeSha256Hex(rawBuffer);
  const sizeBytes = rawBuffer.byteLength;
  const text = new TextDecoder('utf-8', { fatal: false }).decode(rawBuffer);

  if (!text.trim()) {
    return {
      metadata,
      sizeBytes,
      sha256,
      jsonValid: false,
      jsonError: 'O arquivo está vazio.',
      detectedFormat: 'invalid',
      toolCount: null,
    };
  }

  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      return {
        metadata,
        sizeBytes,
        sha256,
        jsonValid: true,
        detectedFormat: 'tools_array',
        toolCount: parsed.length,
      };
    }
    if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>;
      const maybeTools = Array.isArray(record.tools)
        ? record.tools.length
        : Array.isArray(record.data)
          ? record.data.length
          : null;
      return {
        metadata,
        sizeBytes,
        sha256,
        jsonValid: true,
        detectedFormat: maybeTools !== null ? 'versioned_backup' : 'other_json',
        toolCount: maybeTools,
      };
    }
    return {
      metadata,
      sizeBytes,
      sha256,
      jsonValid: true,
      detectedFormat: 'other_json',
      toolCount: null,
    };
  } catch (err) {
    return {
      metadata,
      sizeBytes,
      sha256,
      jsonValid: false,
      jsonError: err instanceof Error ? err.message : 'JSON inválido.',
      detectedFormat: 'invalid',
      toolCount: null,
    };
  }
};

const checkOfficialNameCollision = async (
  accessToken: string,
  targetFileId: string
): Promise<{
  status: CollisionCheckStatus;
  officialMatches: DriveFileMetadata[];
}> => {
  try {
    const params = new URLSearchParams({
      q: `name = '${OFFICIAL_BACKUP_FILENAME}' and trashed = false`,
      fields: 'files(id,name,mimeType,size,modifiedTime)',
      spaces: 'drive',
      pageSize: '20',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });

    const res = await fetch(`${DRIVE_FILES_API}?${params.toString()}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (res.status === 401) {
      await assertDriveResponseOk(res);
    }

    if (res.status === 403) {
      // Com drive.file, a consulta de colisão pode não ter visibilidade de arquivos não abertos pelo app.
      // Não bloqueamos a auditoria do arquivo selecionado via Picker, apenas sinalizamos a limitação de escopo.
      return {
        status: 'scope_limited',
        officialMatches: [],
      };
    }

    await assertDriveResponseOk(res);
    const data = await res.json();
    const matches: DriveFileMetadata[] = Array.isArray(data.files) ? data.files : [];

    if (matches.length > 1) {
      return {
        status: 'duplicate_official',
        officialMatches: matches,
      };
    }

    const otherOfficial = matches.filter((f) => f.id !== targetFileId);
    if (otherOfficial.length > 0) {
      return {
        status: 'collision_detected',
        officialMatches: matches,
      };
    }

    return {
      status: 'verified_clear',
      officialMatches: matches,
    };
  } catch (err) {
    if (err instanceof DriveApiError && err.code === 'TOKEN_EXPIRED') {
      throw err;
    }
    return {
      status: 'scope_limited',
      officialMatches: [],
    };
  }
};

const isGoogleWorkspaceNativeDoc = (mimeType: string): boolean => {
  return mimeType.startsWith('application/vnd.google-apps.');
};

export const auditSelectedDriveFile = async (
  accessToken: string,
  selectedFileId: string
): Promise<DriveAuditReport> => {
  const auditedAt = new Date().toISOString();
  const discoveryMethod =
    'Seleção explícita via Google Picker API + consulta direta via files.get e files.get?alt=media (escopo drive.file)';

  if (!selectedFileId.trim()) {
    return {
      auditedAt,
      officialTargetName: OFFICIAL_BACKUP_FILENAME,
      discoveryMethod,
      status: 'not_found',
      summary: 'Nenhum File ID selecionado. Use "Selecionar arquivo no Drive" para escolher o JSON existente.',
      collisionCheckStatus: 'scope_limited',
      allVisibleFiles: [],
      officialMatches: [],
      legacyCandidates: [],
      inspectedTarget: null,
      requiresHumanDecision: false,
    };
  }

  try {
    const metadata = await getDriveFileMetadata(accessToken, selectedFileId.trim());

    if (metadata.trashed) {
      return {
        auditedAt,
        officialTargetName: OFFICIAL_BACKUP_FILENAME,
        discoveryMethod,
        status: 'invalid_json',
        summary: `O arquivo selecionado ("${metadata.name}") está na lixeira do Google Drive. Operação interrompida.`,
        collisionCheckStatus: 'scope_limited',
        allVisibleFiles: [metadata],
        officialMatches: [],
        legacyCandidates: [metadata],
        inspectedTarget: null,
        requiresHumanDecision: true,
      };
    }

    if (isGoogleWorkspaceNativeDoc(metadata.mimeType || '')) {
      return {
        auditedAt,
        officialTargetName: OFFICIAL_BACKUP_FILENAME,
        discoveryMethod,
        status: 'invalid_json',
        summary: `O item selecionado ("${metadata.name}") possui MIME type nativo do Google Workspace (${metadata.mimeType}), não sendo um arquivo JSON de backup válido.`,
        collisionCheckStatus: 'scope_limited',
        allVisibleFiles: [metadata],
        officialMatches: [],
        legacyCandidates: [metadata],
        inspectedTarget: null,
        requiresHumanDecision: true,
      };
    }

    const inspectedTarget = await inspectDriveFileDetail(accessToken, metadata);

    if (!inspectedTarget.jsonValid) {
      return {
        auditedAt,
        officialTargetName: OFFICIAL_BACKUP_FILENAME,
        discoveryMethod,
        status: 'invalid_json',
        summary: `Arquivo "${metadata.name}" (ID: ${metadata.id}) não contém JSON válido: ${inspectedTarget.jsonError}`,
        collisionCheckStatus: 'scope_limited',
        allVisibleFiles: [metadata],
        officialMatches: [],
        legacyCandidates: [metadata],
        inspectedTarget,
        requiresHumanDecision: true,
      };
    }

    const collisionCheck = await checkOfficialNameCollision(accessToken, metadata.id);

    if (collisionCheck.status === 'duplicate_official') {
      return {
        auditedAt,
        officialTargetName: OFFICIAL_BACKUP_FILENAME,
        discoveryMethod,
        status: 'duplicate_official',
        summary: `Duplicidade detectada: existem ${collisionCheck.officialMatches.length} arquivos acessíveis com o nome oficial "${OFFICIAL_BACKUP_FILENAME}". Operação interrompida para decisão humana.`,
        collisionCheckStatus: collisionCheck.status,
        allVisibleFiles: [metadata, ...collisionCheck.officialMatches],
        officialMatches: collisionCheck.officialMatches,
        legacyCandidates: metadata.name === OFFICIAL_BACKUP_FILENAME ? [] : [metadata],
        inspectedTarget,
        requiresHumanDecision: true,
      };
    }

    if (collisionCheck.status === 'collision_detected') {
      return {
        auditedAt,
        officialTargetName: OFFICIAL_BACKUP_FILENAME,
        discoveryMethod,
        status: 'collision',
        summary: `Colisão detectada: já existe outro arquivo chamado "${OFFICIAL_BACKUP_FILENAME}" (ID diferente do selecionado). Renomeação bloqueada para evitar duplicação ou sobrescrita.`,
        collisionCheckStatus: collisionCheck.status,
        allVisibleFiles: [metadata, ...collisionCheck.officialMatches],
        officialMatches: collisionCheck.officialMatches,
        legacyCandidates: [metadata],
        inspectedTarget,
        requiresHumanDecision: true,
      };
    }

    if (metadata.name === OFFICIAL_BACKUP_FILENAME) {
      return {
        auditedAt,
        officialTargetName: OFFICIAL_BACKUP_FILENAME,
        discoveryMethod,
        status: 'already_migrated',
        summary: `O arquivo selecionado já possui o nome oficial "${OFFICIAL_BACKUP_FILENAME}" (ID: ${metadata.id}), com JSON válido (${inspectedTarget.sizeBytes} bytes) e SHA-256 verificado.`,
        collisionCheckStatus: collisionCheck.status,
        allVisibleFiles: [metadata],
        officialMatches: [metadata],
        legacyCandidates: [],
        inspectedTarget,
        requiresHumanDecision: false,
      };
    }

    const hasJsonExtension = metadata.name.toLowerCase().endsWith('.json');
    const extensionNote = hasJsonExtension
      ? ''
      : ' Atenção: o arquivo atual não termina com ".json", embora o conteúdo seja JSON válido.';

    const collisionNote =
      collisionCheck.status === 'verified_clear'
        ? `Nenhuma colisão encontrada com "${OFFICIAL_BACKUP_FILENAME}".`
        : `Por usar o escopo mínimo drive.file, a verificação automática não enxerga arquivos não abertos pelo app; confirme antes do PATCH que não há outro "${OFFICIAL_BACKUP_FILENAME}" na mesma pasta.`;

    return {
      auditedAt,
      officialTargetName: OFFICIAL_BACKUP_FILENAME,
      discoveryMethod,
      status: 'ready_to_rename',
      summary: `Arquivo "${metadata.name}" (ID: ${metadata.id}) validado com sucesso (${inspectedTarget.sizeBytes} bytes, MIME ${metadata.mimeType || 'desconhecido'}). ${collisionNote}${extensionNote}`,
      collisionCheckStatus: collisionCheck.status,
      allVisibleFiles: [metadata],
      officialMatches: [],
      legacyCandidates: [metadata],
      inspectedTarget,
      requiresHumanDecision: false,
    };
  } catch (err) {
    if (err instanceof DriveApiError) {
      return {
        auditedAt,
        officialTargetName: OFFICIAL_BACKUP_FILENAME,
        discoveryMethod,
        status: 'error',
        summary: err.message,
        collisionCheckStatus: 'scope_limited',
        allVisibleFiles: [],
        officialMatches: [],
        legacyCandidates: [],
        inspectedTarget: null,
        requiresHumanDecision: false,
        errorCode: err.code,
      };
    }
    return {
      auditedAt,
      officialTargetName: OFFICIAL_BACKUP_FILENAME,
      discoveryMethod,
      status: 'error',
      summary: err instanceof Error ? err.message : 'Erro desconhecido ao auditar arquivo.',
      collisionCheckStatus: 'scope_limited',
      allVisibleFiles: [],
      officialMatches: [],
      legacyCandidates: [],
      inspectedTarget: null,
      requiresHumanDecision: false,
      errorCode: 'UNKNOWN',
    };
  }
};

export const executeSafeRenameMigration = async (
  accessToken: string,
  auditReport: DriveAuditReport
): Promise<DriveRenameReport> => {
  const executedAt = new Date().toISOString();

  if (auditReport.status !== 'ready_to_rename' || !auditReport.inspectedTarget) {
    throw new Error(
      'Pré-condição violada: o arquivo selecionado precisa estar auditado e aprovado ("ready_to_rename") antes do PATCH.'
    );
  }

  const target = auditReport.inspectedTarget;
  const originalFileId = target.metadata.id;
  const previousName = target.metadata.name;
  const preSha256 = target.sha256;
  const preSizeBytes = target.sizeBytes;

  if (!originalFileId || !target.jsonValid || !preSha256) {
    throw new Error('Dados pré-migração incompletos (File ID, JSON ou SHA-256).');
  }

  // Re-verify collision right before PATCH (only blocks if actual collision/duplicate is confirmed)
  const collisionCheck = await checkOfficialNameCollision(accessToken, originalFileId);
  if (
    collisionCheck.status === 'collision_detected' ||
    collisionCheck.status === 'duplicate_official'
  ) {
    throw new Error(
      `Colisão detectada antes do PATCH: já existe outro arquivo chamado "${OFFICIAL_BACKUP_FILENAME}". Operação abortada.`
    );
  }

  // Execute EXCLUSIVELY metadata PATCH to rename the file (preserving File ID and content)
  const patchParams = new URLSearchParams({
    fields: 'id,name,mimeType,size,modifiedTime,md5Checksum',
    supportsAllDrives: 'true',
  });
  const patchRes = await fetch(
    `${DRIVE_FILES_API}/${encodeURIComponent(originalFileId)}?${patchParams.toString()}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: OFFICIAL_BACKUP_FILENAME,
      }),
    }
  );
  await assertDriveResponseOk(patchRes);

  // Post-PATCH Verification: re-read metadata & content by the same File ID and compare SHA-256
  const postMetadata = await getDriveFileMetadata(accessToken, originalFileId);
  const postRawBuffer = await downloadDriveFileRaw(accessToken, originalFileId);
  const postSha256 = await computeSha256Hex(postRawBuffer);
  const postSizeBytes = postRawBuffer.byteLength;

  const fileIdPreserved = postMetadata.id === originalFileId;
  const nameMatchesOfficial = postMetadata.name === OFFICIAL_BACKUP_FILENAME;
  const sha256Match = postSha256 === preSha256;
  const sizeMatch = postSizeBytes === preSizeBytes;
  const success = fileIdPreserved && nameMatchesOfficial && sha256Match && sizeMatch;

  return {
    executedAt,
    success,
    fileId: postMetadata.id,
    previousName,
    newName: OFFICIAL_BACKUP_FILENAME,
    observedNameAfterPatch: postMetadata.name,
    fileIdPreserved,
    nameMatchesOfficial,
    preSha256,
    postSha256,
    sha256Match,
    preSizeBytes,
    postSizeBytes,
    sizeMatch,
    errorMessage: success
      ? undefined
      : 'Falha na validação pós-PATCH: divergência em nome, File ID ou SHA-256.',
  };
};

// Google Picker API loader & launcher
let gapiLoadingPromise: Promise<void> | null = null;

const loadGapiPicker = (): Promise<void> => {
  if (gapiLoadingPromise) return gapiLoadingPromise;

  gapiLoadingPromise = new Promise((resolve, reject) => {
    const win = window as unknown as {
      gapi?: {
        load: (name: string, opts: { callback: () => void; onerror?: () => void }) => void;
      };
      google?: { picker?: unknown };
    };

    if (win.google?.picker) {
      resolve();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.onload = () => {
      if (!win.gapi) {
        gapiLoadingPromise = null;
        reject(new Error('Google API script não inicializou corretamente.'));
        return;
      }
      win.gapi.load('picker', {
        callback: () => resolve(),
        onerror: () => {
          gapiLoadingPromise = null;
          reject(new Error('Não foi possível carregar o módulo Google Picker API.'));
        },
      });
    };
    script.onerror = () => {
      gapiLoadingPromise = null;
      reject(new Error('Falha ao carregar https://apis.google.com/js/api.js'));
    };
    document.head.appendChild(script);
  });

  return gapiLoadingPromise;
};

export interface DrivePickerOptions {
  appId: string;
  apiKey?: string;
}

export const openDriveFilePicker = async (
  accessToken: string,
  options: DrivePickerOptions
): Promise<SelectedDriveFile | null> => {
  await loadGapiPicker();

  return new Promise((resolve, reject) => {
    try {
      const win = window as unknown as {
        google?: {
          picker?: {
            PickerBuilder: new () => {
              addView: (view: unknown) => unknown;
              setOAuthToken: (token: string) => unknown;
              setAppId: (appId: string) => unknown;
              setDeveloperKey: (key: string) => unknown;
              setOrigin: (origin: string) => unknown;
              setTitle: (title: string) => unknown;
              setCallback: (
                cb: (data: {
                  action: string;
                  docs?: Array<{ id: string; name?: string; mimeType?: string }>;
                }) => void
              ) => unknown;
              build: () => { setVisible: (visible: boolean) => void };
            };
            DocsView: new (viewId?: unknown) => {
              setIncludeFolders: (include: boolean) => unknown;
              setSelectFolderEnabled: (enable: boolean) => unknown;
            };
            ViewId: { DOCS: unknown };
            Action: { PICKED: string; CANCEL: string };
          };
        };
      };

      const pickerApi = win.google?.picker;
      if (!pickerApi) {
        reject(new Error('Google Picker API indisponível no navegador.'));
        return;
      }

      const pickerOrigin =
        window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
          ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
          : window.location.origin;

      const view = new pickerApi.DocsView(pickerApi.ViewId.DOCS);
      view.setIncludeFolders(true);
      view.setSelectFolderEnabled(false);

      const builder = new pickerApi.PickerBuilder();
      builder.addView(view);
      builder.setOAuthToken(accessToken);
      if (options.appId) {
        builder.setAppId(options.appId);
      }
      if (options.apiKey) {
        builder.setDeveloperKey(options.apiKey);
      }
      builder.setOrigin(pickerOrigin);
      builder.setTitle('Selecione o arquivo JSON de backup existente');
      builder.setCallback((data) => {
        if (data.action === pickerApi.Action.PICKED && data.docs && data.docs[0]) {
          const doc = data.docs[0];
          resolve({
            id: doc.id,
            name: doc.name || doc.id,
            mimeType: doc.mimeType,
          });
        } else if (data.action === pickerApi.Action.CANCEL) {
          resolve(null);
        }
      });

      const picker = builder.build();
      picker.setVisible(true);
    } catch (err) {
      reject(err);
    }
  });
};
