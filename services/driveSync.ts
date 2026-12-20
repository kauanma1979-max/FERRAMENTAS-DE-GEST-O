import {
  DriveConflictInfo,
  DriveFileMetadata,
  DriveSyncMetadata,
  LocalBackupSnapshot,
  ManagementTool,
  MergeAssessment,
  StartupCheckResult,
  SyncOperationResult,
  VersionedBackupPayload,
} from '../types';
import {
  assertDriveResponseOk,
  computeSha256Hex,
  downloadDriveFileRaw,
  DriveApiError,
  getDriveFileMetadata,
  handleFetchFailure,
  OFFICIAL_BACKUP_FILENAME,
} from './driveMigration';
import {
  loadCompactSyncMetadata,
  loadPreRestoreSnapshots,
  loadPreservedExtraFields,
  recoverSyncMetadataFromIndexedDb,
  resetLocalBackupStorageForTesting,
  saveCompactSyncMetadata,
  savePreRestoreSnapshots,
  savePreservedExtraFields,
  StorageSaveResult,
  SYNC_META_STORAGE_KEY,
} from './localBackupStorage';

export { SYNC_META_STORAGE_KEY };
export const AUTOSAVE_INTERVAL_MS = 20 * 60 * 1000; // 20 minutos

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

const SENSITIVE_KEY_PATTERN =
  /^(access_?token|refresh_?token|id_?token|token|password|passwd|senha|secret|credential|credentials|api_?key|private_?key|auth_?header)$/i;

const KNOWN_ENVELOPE_KEYS = new Set([
  'schemaVersion',
  'app',
  'installationId',
  'createdAt',
  'updatedAt',
  'revision',
  'dataSha256',
  'tools',
  'data',
]);

let syncLockActive = false;

export const isSyncLocked = (): boolean => syncLockActive;

export const resetSyncLockForTesting = (): void => {
  syncLockActive = false;
  resetLocalBackupStorageForTesting();
};

const generateInstallationId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `inst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
};

export const stripSensitiveKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(stripSensitiveKeys);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) continue;
      out[k] = stripSensitiveKeys(v);
    }
    return out;
  }
  return value;
};

export const sanitizeToolsForBackup = (tools: ManagementTool[]): ManagementTool[] => {
  return tools.map((tool) => {
    const cleaned = stripSensitiveKeys(tool) as Record<string, unknown>;
    const normalizedCategory =
      typeof cleaned.category === 'string' && cleaned.category.trim()
        ? cleaned.category.trim()
        : undefined;
    const { category: _ignoredCategory, ...rest } = cleaned;
    return {
      ...rest,
      id: String(cleaned.id || ''),
      name: String(cleaned.name || ''),
      url: String(cleaned.url || ''),
      icon: String(cleaned.icon || 'fa-solid fa-link'),
      color: String(cleaned.color || '#00f2ff'),
      ...(typeof cleaned.image === 'string' && cleaned.image
        ? { image: cleaned.image }
        : {}),
      ...(normalizedCategory ? { category: normalizedCategory } : {}),
    } as ManagementTool;
  });
};

export const computeCanonicalToolsSha256 = async (
  tools: ManagementTool[]
): Promise<string> => {
  const sanitized = sanitizeToolsForBackup(tools);
  const encoded = new TextEncoder().encode(JSON.stringify(sanitized));
  return computeSha256Hex(encoded.buffer);
};

export interface ParsedBackupResult {
  tools: ManagementTool[];
  dataSha256: string;
  format: 'tools_array' | 'versioned_backup';
  createdAt?: string;
  updatedAt?: string;
  revision?: number;
  installationId?: string;
  extraFields: Record<string, unknown>;
}

const validateToolList = (rawList: unknown[]): ManagementTool[] => {
  const validated: ManagementTool[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`Item inválido na posição ${i} do backup JSON.`);
    }
    const obj = item as Record<string, unknown>;
    if (typeof obj.name !== 'string' || typeof obj.url !== 'string') {
      throw new Error(`Ferramenta inválida na posição ${i}: campos obrigatórios ausentes.`);
    }
    validated.push(...sanitizeToolsForBackup([obj as unknown as ManagementTool]));
  }
  return validated;
};

export const parseBackupJsonContent = async (
  rawText: string
): Promise<ParsedBackupResult> => {
  if (!rawText || !rawText.trim()) {
    throw new Error('O arquivo JSON de backup está vazio.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('O arquivo não contém um JSON válido.');
  }

  if (Array.isArray(parsed)) {
    const tools = validateToolList(parsed);
    const dataSha256 = await computeCanonicalToolsSha256(tools);
    return {
      tools,
      dataSha256,
      format: 'tools_array',
      extraFields: {},
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Estrutura JSON de backup incompatível.');
  }

  const record = parsed as Record<string, unknown>;
  const rawTools = Array.isArray(record.tools)
    ? record.tools
    : Array.isArray(record.data)
      ? record.data
      : null;

  if (!rawTools) {
    throw new Error('Backup JSON sem lista de ferramentas ("tools").');
  }

  const tools = validateToolList(rawTools);
  const computedDataSha256 = await computeCanonicalToolsSha256(tools);

  if (
    typeof record.dataSha256 === 'string' &&
    record.dataSha256.length === 64 &&
    record.dataSha256 !== computedDataSha256
  ) {
    throw new Error(
      'Falha de integridade SHA-256 no JSON de backup (dados possivelmente corrompidos).'
    );
  }

  const extraFields: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(record)) {
    if (!KNOWN_ENVELOPE_KEYS.has(key) && !SENSITIVE_KEY_PATTERN.test(key)) {
      extraFields[key] = stripSensitiveKeys(val);
    }
  }

  return {
    tools,
    dataSha256: computedDataSha256,
    format: 'versioned_backup',
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : undefined,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : undefined,
    revision: typeof record.revision === 'number' ? record.revision : undefined,
    installationId:
      typeof record.installationId === 'string' ? record.installationId : undefined,
    extraFields,
  };
};

export const buildBackupPayload = async (params: {
  tools: ManagementTool[];
  installationId: string;
  revision: number;
  createdAt?: string | null;
  preservedExtraFields?: Record<string, unknown>;
}): Promise<{
  payload: VersionedBackupPayload;
  jsonText: string;
  bytes: Uint8Array;
  rawFileSha256: string;
  dataSha256: string;
}> => {
  const sanitizedTools = sanitizeToolsForBackup(params.tools);
  const dataSha256 = await computeCanonicalToolsSha256(sanitizedTools);
  const now = new Date().toISOString();
  const safeExtras = params.preservedExtraFields
    ? (stripSensitiveKeys(params.preservedExtraFields) as Record<string, unknown>)
    : {};

  // Preserva campos desconhecidos sem sobrescrever os campos oficiais do envelope
  const payload: VersionedBackupPayload = {
    ...safeExtras,
    schemaVersion: 1,
    app: 'Ferramentas de Gestão',
    installationId: params.installationId,
    createdAt: params.createdAt || now,
    updatedAt: now,
    revision: params.revision,
    dataSha256,
    tools: sanitizedTools,
  };

  const jsonText = JSON.stringify(payload, null, 2);
  const bytes = new TextEncoder().encode(jsonText);
  const rawFileSha256 = await computeSha256Hex(bytes.buffer);

  return {
    payload,
    jsonText,
    bytes,
    rawFileSha256,
    dataSha256,
  };
};

export const createDefaultSyncMetadata = (
  officialFileId: string | null = null
): DriveSyncMetadata => ({
  installationId: generateInstallationId(),
  officialFileId,
  officialFileName: OFFICIAL_BACKUP_FILENAME,
  localRevision: 1,
  lastSyncedRevision: 0,
  lastSyncedDataSha256: null,
  lastSyncedRawFileSha256: null,
  lastSyncedAt: null,
  lastRemoteModifiedTime: null,
  remoteCreatedAt: null,
  hasPendingChangesHint: false,
  storageFallbackActive: false,
});

export const loadSyncMetadata = (): DriveSyncMetadata => {
  const loaded = loadCompactSyncMetadata(generateInstallationId());
  return loaded.metadata;
};

export const loadSyncMetadataAsync = async (): Promise<{
  metadata: DriveSyncMetadata;
  snapshots: LocalBackupSnapshot[];
  extraFields: Record<string, unknown>;
}> => {
  const loaded = loadCompactSyncMetadata(generateInstallationId());
  let metadata = loaded.metadata;

  if (!metadata.officialFileId) {
    const recovered = await recoverSyncMetadataFromIndexedDb();
    if (recovered && recovered.officialFileId) {
      metadata = recovered;
    }
  }

  const snapshots = await loadPreRestoreSnapshots();
  const extraFields = await loadPreservedExtraFields();
  return { metadata, snapshots, extraFields };
};

export const saveSyncMetadataWithStatus = (
  meta: DriveSyncMetadata
): { metadata: DriveSyncMetadata; saveResult: StorageSaveResult } => {
  const { metadata, result } = saveCompactSyncMetadata(meta);
  return { metadata, saveResult: result };
};

export const saveSyncMetadata = (meta: DriveSyncMetadata): DriveSyncMetadata => {
  return saveCompactSyncMetadata(meta).metadata;
};

export const createLocalSnapshot = async (
  tools: ManagementTool[],
  reason: string
): Promise<LocalBackupSnapshot> => {
  const sanitized = sanitizeToolsForBackup(tools);
  const dataSha256 = await computeCanonicalToolsSha256(sanitized);
  return {
    id: `snap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    savedAt: new Date().toISOString(),
    reason,
    dataSha256,
    tools: sanitized,
  };
};

// Snapshots são armazenados em IndexedDB/memória, NUNCA dentro de mgmt_hub_drive_sync_meta_v1
export const appendPreRestoreSnapshot = async (
  tools: ManagementTool[],
  reason: string
): Promise<LocalBackupSnapshot[]> => {
  const snapshot = await createLocalSnapshot(tools, reason);
  const existing = await loadPreRestoreSnapshots();
  return savePreRestoreSnapshots([snapshot, ...existing]);
};

export const persistRemoteExtraFields = async (
  extraFields: Record<string, unknown>
): Promise<void> => {
  const cleaned =
    (stripSensitiveKeys(extraFields) as Record<string, unknown>) || {};
  await savePreservedExtraFields(cleaned);
};

export const getRemoteExtraFields = async (): Promise<Record<string, unknown>> => {
  return loadPreservedExtraFields();
};

const toolsEqual = (a: ManagementTool, b: ManagementTool): boolean => {
  return (
    JSON.stringify(sanitizeToolsForBackup([a])[0]) ===
    JSON.stringify(sanitizeToolsForBackup([b])[0])
  );
};

export const safeMergeTools = (
  localTools: ManagementTool[],
  remoteTools: ManagementTool[]
): MergeAssessment => {
  const localClean = sanitizeToolsForBackup(localTools);
  const remoteClean = sanitizeToolsForBackup(remoteTools);

  const remoteById = new Map<string, ManagementTool>();
  for (const r of remoteClean) {
    remoteById.set(r.id, r);
  }

  const localById = new Map<string, ManagementTool>();
  for (const l of localClean) {
    localById.set(l.id, l);
  }

  const conflictingToolIds: string[] = [];
  const mergedTools: ManagementTool[] = [];
  let addedFromRemoteCount = 0;

  for (const localItem of localClean) {
    const remoteMatch = remoteById.get(localItem.id);
    if (remoteMatch && !toolsEqual(localItem, remoteMatch)) {
      conflictingToolIds.push(localItem.id);
    }
    mergedTools.push(localItem);
  }

  for (const remoteItem of remoteClean) {
    if (!localById.has(remoteItem.id)) {
      mergedTools.push(remoteItem);
      addedFromRemoteCount++;
    }
  }

  if (conflictingToolIds.length > 0) {
    return {
      isSafe: false,
      reason: `Mesclagem automática bloqueada: ${conflictingToolIds.length} ferramenta(s) com mesmo ID sofreram edições conflitantes em ambos os lados.`,
      mergedTools: [],
      conflictingToolIds,
      addedFromRemoteCount: 0,
      keptFromLocalCount: localClean.length,
    };
  }

  return {
    isSafe: true,
    reason:
      addedFromRemoteCount > 0
        ? `Mesclagem segura disponível: preserva ${localClean.length} item(ns) locais e adiciona ${addedFromRemoteCount} item(ns) exclusivos do Drive.`
        : `Mesclagem segura disponível: preserva os ${localClean.length} item(ns) sem edições conflitantes.`,
    mergedTools,
    conflictingToolIds: [],
    addedFromRemoteCount,
    keptFromLocalCount: localClean.length,
  };
};

export const findExistingOfficialFile = async (
  accessToken: string
): Promise<{
  status: 'found_single' | 'multiple_found' | 'not_found' | 'scope_limited';
  files: DriveFileMetadata[];
}> => {
  try {
    const params = new URLSearchParams({
      q: `name = '${OFFICIAL_BACKUP_FILENAME}' and trashed = false`,
      fields: 'files(id,name,mimeType,size,createdTime,modifiedTime,md5Checksum,trashed)',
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
      return { status: 'scope_limited', files: [] };
    }

    await assertDriveResponseOk(res);
    const data = await res.json();
    const files: DriveFileMetadata[] = Array.isArray(data.files) ? data.files : [];

    if (files.length === 1) return { status: 'found_single', files };
    if (files.length > 1) return { status: 'multiple_found', files };
    return { status: 'not_found', files: [] };
  } catch (err) {
    if (err instanceof DriveApiError && err.code === 'TOKEN_EXPIRED') {
      throw err;
    }
    return handleFetchFailure(err);
  }
};

export const createOfficialBackupFileIfAbsent = async (params: {
  accessToken: string;
  tools: ManagementTool[];
  syncMeta: DriveSyncMetadata;
  preservedExtraFields?: Record<string, unknown>;
}): Promise<{
  fileMetadata: DriveFileMetadata;
  alreadyExisted: boolean;
  dataSha256: string;
  rawFileSha256: string;
}> => {
  const existing = await findExistingOfficialFile(params.accessToken);
  if (existing.status === 'multiple_found') {
    throw new Error(
      `Foram encontrados múltiplos arquivos "${OFFICIAL_BACKUP_FILENAME}" no Drive. Selecione o oficial pelo Google Picker para evitar duplicidade.`
    );
  }
  if (existing.status === 'found_single') {
    const meta = existing.files[0];
    const raw = await downloadDriveFileRaw(params.accessToken, meta.id);
    const rawSha = await computeSha256Hex(raw);
    const parsed = await parseBackupJsonContent(new TextDecoder().decode(raw));
    return {
      fileMetadata: meta,
      alreadyExisted: true,
      dataSha256: parsed.dataSha256,
      rawFileSha256: rawSha,
    };
  }

  const storedExtras =
    params.preservedExtraFields ?? (await loadPreservedExtraFields());

  const built = await buildBackupPayload({
    tools: params.tools,
    installationId: params.syncMeta.installationId,
    revision: params.syncMeta.localRevision,
    createdAt: params.syncMeta.remoteCreatedAt,
    preservedExtraFields: storedExtras,
  });

  const boundary = `----fg_backup_${Date.now().toString(36)}`;
  const metadataPart = JSON.stringify({
    name: OFFICIAL_BACKUP_FILENAME,
    mimeType: 'application/json',
  });

  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadataPart}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${built.jsonText}\r\n` +
    `--${boundary}--`;

  try {
    const res = await fetch(
      `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,mimeType,size,createdTime,modifiedTime&supportsAllDrives=true`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );
    await assertDriveResponseOk(res);
    const createdMeta = (await res.json()) as DriveFileMetadata;

    const verifyRaw = await downloadDriveFileRaw(params.accessToken, createdMeta.id);
    const verifySha = await computeSha256Hex(verifyRaw);
    if (verifySha !== built.rawFileSha256) {
      throw new Error('Divergência SHA-256 na verificação após criação do arquivo oficial.');
    }

    return {
      fileMetadata: createdMeta,
      alreadyExisted: false,
      dataSha256: built.dataSha256,
      rawFileSha256: verifySha,
    };
  } catch (err) {
    return handleFetchFailure(err);
  }
};

export const checkRemoteBackupOnStartup = async (params: {
  accessToken: string;
  officialFileId: string;
  localTools: ManagementTool[];
  hasUserModifiedLocally: boolean;
  syncMeta: DriveSyncMetadata;
}): Promise<StartupCheckResult> => {
  try {
    const localDataSha256 = await computeCanonicalToolsSha256(params.localTools);
    const remoteMeta = await getDriveFileMetadata(
      params.accessToken,
      params.officialFileId
    );

    if (remoteMeta.trashed) {
      return {
        action: 'error',
        message: `O arquivo oficial "${OFFICIAL_BACKUP_FILENAME}" está na lixeira do Drive. Restauração automática cancelada.`,
      };
    }

    const remoteRaw = await downloadDriveFileRaw(
      params.accessToken,
      params.officialFileId
    );
    const remoteRawSha256 = await computeSha256Hex(remoteRaw);
    const remoteText = new TextDecoder('utf-8', { fatal: false }).decode(remoteRaw);
    const remoteParsed = await parseBackupJsonContent(remoteText);

    if (Object.keys(remoteParsed.extraFields).length > 0) {
      await persistRemoteExtraFields(remoteParsed.extraFields);
    }

    if (remoteParsed.tools.length === 0 && params.localTools.length > 0) {
      return {
        action: 'remote_empty_preserved_local',
        message:
          'O backup remoto está vazio enquanto há ferramentas locais. Dados locais preservados sem sobrescrita automática.',
        remoteDataSha256: remoteParsed.dataSha256,
        remoteRawSha256,
        remoteModifiedTime: remoteMeta.modifiedTime,
        remoteCreatedAt: remoteParsed.createdAt,
        remoteExtraFields: remoteParsed.extraFields,
      };
    }

    if (localDataSha256 === remoteParsed.dataSha256) {
      return {
        action: 'already_in_sync',
        message: 'Dados locais e backup no Google Drive estão idênticos e validados.',
        remoteDataSha256: remoteParsed.dataSha256,
        remoteRawSha256,
        remoteModifiedTime: remoteMeta.modifiedTime,
        remoteCreatedAt: remoteParsed.createdAt,
        remoteExtraFields: remoteParsed.extraFields,
      };
    }

    const localUntouchedSinceSync =
      params.syncMeta.lastSyncedDataSha256 !== null &&
      localDataSha256 === params.syncMeta.lastSyncedDataSha256;

    const freshBrowserWithDefaultOnly =
      params.syncMeta.lastSyncedRevision === 0 && !params.hasUserModifiedLocally;

    if (
      (localUntouchedSinceSync || freshBrowserWithDefaultOnly) &&
      remoteParsed.tools.length > 0
    ) {
      return {
        action: 'auto_restored',
        message: `Backup remoto (${remoteParsed.tools.length} ferramentas) restaurado automaticamente com segurança (sem alterações locais conflitantes).`,
        restoredTools: remoteParsed.tools,
        remoteDataSha256: remoteParsed.dataSha256,
        remoteRawSha256,
        remoteModifiedTime: remoteMeta.modifiedTime,
        remoteCreatedAt: remoteParsed.createdAt,
        remoteExtraFields: remoteParsed.extraFields,
      };
    }

    const remoteUnchangedSinceSync =
      params.syncMeta.lastSyncedRawFileSha256 !== null &&
      remoteRawSha256 === params.syncMeta.lastSyncedRawFileSha256;

    if (remoteUnchangedSinceSync) {
      return {
        action: 'local_ahead',
        message:
          'Existem alterações locais mais recentes que o último backup no Drive. Pronto para sincronizar sem sobrescrever dados locais.',
        remoteDataSha256: remoteParsed.dataSha256,
        remoteRawSha256,
        remoteModifiedTime: remoteMeta.modifiedTime,
        remoteCreatedAt: remoteParsed.createdAt,
        remoteExtraFields: remoteParsed.extraFields,
      };
    }

    const mergeAssessment = safeMergeTools(params.localTools, remoteParsed.tools);
    return {
      action: 'conflict',
      message:
        'Divergência detectada entre os dados locais e o backup no Google Drive. Escolha como resolver sem sobrescrita automática.',
      remoteDataSha256: remoteParsed.dataSha256,
      remoteRawSha256,
      remoteModifiedTime: remoteMeta.modifiedTime,
      remoteCreatedAt: remoteParsed.createdAt,
      remoteExtraFields: remoteParsed.extraFields,
      conflict: {
        detectedAt: new Date().toISOString(),
        source: 'startup',
        reason: 'Os dados locais divergem do backup remoto no Google Drive.',
        localTools: sanitizeToolsForBackup(params.localTools),
        localDataSha256,
        remoteTools: remoteParsed.tools,
        remoteDataSha256: remoteParsed.dataSha256,
        remoteRawSha256,
        remoteModifiedTime: remoteMeta.modifiedTime,
        remoteUpdatedAt: remoteParsed.updatedAt,
        remoteExtraFields: remoteParsed.extraFields,
        remoteCreatedAt: remoteParsed.createdAt,
        mergeAssessment,
      },
    };
  } catch (err) {
    if (err instanceof DriveApiError) {
      return {
        action: 'error',
        message: err.message,
        errorCode: err.code,
      };
    }
    return {
      action: 'error',
      message:
        err instanceof Error
          ? err.message
          : 'Erro ao consultar o backup remoto no Google Drive.',
      errorCode: 'UNKNOWN',
    };
  }
};

export const performDriveSync = async (params: {
  accessToken: string;
  officialFileId: string;
  getLatestState: () => {
    tools: ManagementTool[];
    localRevision: number;
    syncMeta: DriveSyncMetadata;
  };
  force?: boolean;
}): Promise<SyncOperationResult> => {
  const timestamp = new Date().toISOString();

  if (syncLockActive) {
    return {
      status: 'skipped_locked',
      message: 'Sincronização simultânea bloqueada: já existe um envio em andamento.',
      timestamp,
    };
  }

  syncLockActive = true;
  try {
    const initial = params.getLatestState();
    const snapshotTools = sanitizeToolsForBackup(initial.tools);
    const snapshotRevision = initial.localRevision;
    const syncMeta = initial.syncMeta;

    if (snapshotTools.length === 0) {
      return {
        status: 'error',
        message:
          'Proteção ativa: envio bloqueado porque a lista local está vazia (ausência de dados não é tratada como exclusão automática).',
        timestamp,
      };
    }

    const snapshotDataSha256 = await computeCanonicalToolsSha256(snapshotTools);

    if (
      !params.force &&
      syncMeta.lastSyncedDataSha256 &&
      snapshotDataSha256 === syncMeta.lastSyncedDataSha256
    ) {
      return {
        status: 'no_changes',
        message: 'Nenhuma alteração detectada desde a última sincronização.',
        timestamp,
        fileId: params.officialFileId,
        dataSha256: snapshotDataSha256,
      };
    }

    const remoteMeta = await getDriveFileMetadata(
      params.accessToken,
      params.officialFileId
    );
    if (remoteMeta.name !== OFFICIAL_BACKUP_FILENAME) {
      throw new Error(
        `Nome divergente no File ID vinculado ("${remoteMeta.name}"). Esperado "${OFFICIAL_BACKUP_FILENAME}".`
      );
    }

    const remoteRaw = await downloadDriveFileRaw(
      params.accessToken,
      params.officialFileId
    );
    const remoteRawSha256 = await computeSha256Hex(remoteRaw);
    const remoteText = new TextDecoder('utf-8', { fatal: false }).decode(remoteRaw);
    const remoteParsed = await parseBackupJsonContent(remoteText);

    if (
      snapshotDataSha256 === remoteParsed.dataSha256 &&
      remoteParsed.format === 'versioned_backup' &&
      !params.force
    ) {
      return {
        status: 'no_changes',
        message: 'Backup remoto já está atualizado com os mesmos dados.',
        timestamp,
        fileId: params.officialFileId,
        dataSha256: snapshotDataSha256,
        rawFileSha256: remoteRawSha256,
      };
    }

    const remoteChangedExternally =
      syncMeta.lastSyncedRawFileSha256 !== null &&
      remoteRawSha256 !== syncMeta.lastSyncedRawFileSha256;
    const neverSyncedWithNonEmptyRemote =
      syncMeta.lastSyncedRawFileSha256 === null &&
      remoteParsed.tools.length > 0 &&
      remoteParsed.dataSha256 !== snapshotDataSha256;

    if (
      (remoteChangedExternally || neverSyncedWithNonEmptyRemote) &&
      remoteParsed.dataSha256 !== snapshotDataSha256
    ) {
      const mergeAssessment = safeMergeTools(snapshotTools, remoteParsed.tools);
      const conflict: DriveConflictInfo = {
        detectedAt: new Date().toISOString(),
        source: 'pre_upload',
        reason: remoteChangedExternally
          ? 'O arquivo oficial no Google Drive foi modificado externamente desde a última sincronização.'
          : 'O arquivo oficial no Google Drive já possui conteúdo diferente do estado local atual.',
        localTools: snapshotTools,
        localDataSha256: snapshotDataSha256,
        remoteTools: remoteParsed.tools,
        remoteDataSha256: remoteParsed.dataSha256,
        remoteRawSha256,
        remoteModifiedTime: remoteMeta.modifiedTime,
        remoteUpdatedAt: remoteParsed.updatedAt,
        remoteExtraFields: remoteParsed.extraFields,
        remoteCreatedAt: remoteParsed.createdAt,
        mergeAssessment,
      };

      return {
        status: 'conflict',
        message: 'Conflito detectado antes do envio. Escolha como proceder.',
        timestamp,
        fileId: params.officialFileId,
        conflict,
      };
    }

    const storedExtras = await loadPreservedExtraFields();
    const mergedExtras = {
      ...storedExtras,
      ...remoteParsed.extraFields,
    };
    if (Object.keys(mergedExtras).length > 0) {
      await persistRemoteExtraFields(mergedExtras);
    }

    const built = await buildBackupPayload({
      tools: snapshotTools,
      installationId: syncMeta.installationId,
      revision: snapshotRevision,
      createdAt: remoteParsed.createdAt || syncMeta.remoteCreatedAt,
      preservedExtraFields: mergedExtras,
    });

    const patchRes = await fetch(
      `${DRIVE_UPLOAD_API}/${encodeURIComponent(
        params.officialFileId
      )}?uploadType=media&fields=id,name,mimeType,size,modifiedTime&supportsAllDrives=true`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: built.jsonText,
      }
    );
    await assertDriveResponseOk(patchRes);
    const updatedMeta = (await patchRes.json()) as DriveFileMetadata;

    if (updatedMeta.id !== params.officialFileId) {
      throw new Error('File ID divergente após upload.');
    }

    const verifyRaw = await downloadDriveFileRaw(
      params.accessToken,
      params.officialFileId
    );
    const verifySha256 = await computeSha256Hex(verifyRaw);
    if (verifySha256 !== built.rawFileSha256) {
      throw new Error(
        'Falha na verificação pós-upload: SHA-256 no Drive difere do arquivo enviado.'
      );
    }

    const latestAfterUpload = params.getLatestState();
    const editedDuringUpload = latestAfterUpload.localRevision !== snapshotRevision;

    return {
      status: 'synced',
      message: editedDuringUpload
        ? 'Backup confirmado no Drive! Novas alterações feitas durante o envio foram preservadas como pendentes.'
        : 'Backup sincronizado e verificado (SHA-256 e File ID confirmados).',
      timestamp: new Date().toISOString(),
      fileId: params.officialFileId,
      dataSha256: built.dataSha256,
      rawFileSha256: verifySha256,
      syncedRevision: snapshotRevision,
      editedDuringUpload,
    };
  } catch (err) {
    if (err instanceof DriveApiError) {
      return {
        status: 'error',
        message: err.message,
        timestamp: new Date().toISOString(),
        errorCode: err.code,
      };
    }
    return {
      status: 'error',
      message:
        err instanceof Error
          ? err.message
          : 'Erro desconhecido ao sincronizar com o Google Drive.',
      timestamp: new Date().toISOString(),
      errorCode: 'UNKNOWN',
    };
  } finally {
    syncLockActive = false;
  }
};

export const prepareManualRestoreFromDrive = async (params: {
  accessToken: string;
  officialFileId: string;
  localTools: ManagementTool[];
}): Promise<{
  remoteTools: ManagementTool[];
  remoteDataSha256: string;
  remoteRawSha256: string;
  remoteModifiedTime?: string;
  remoteCreatedAt?: string;
  remoteExtraFields: Record<string, unknown>;
  localDataSha256: string;
  hasLocalChanges: boolean;
  mergeAssessment: MergeAssessment;
}> => {
  try {
    const localDataSha256 = await computeCanonicalToolsSha256(params.localTools);
    const remoteMeta = await getDriveFileMetadata(
      params.accessToken,
      params.officialFileId
    );
    const remoteRaw = await downloadDriveFileRaw(
      params.accessToken,
      params.officialFileId
    );
    const remoteRawSha256 = await computeSha256Hex(remoteRaw);
    const remoteText = new TextDecoder('utf-8', { fatal: false }).decode(remoteRaw);
    const remoteParsed = await parseBackupJsonContent(remoteText);

    if (remoteParsed.tools.length === 0) {
      throw new Error(
        'O arquivo no Google Drive está vazio (0 ferramentas). Restauração bloqueada para proteger os dados locais.'
      );
    }

    const hasLocalChanges = localDataSha256 !== remoteParsed.dataSha256;
    const mergeAssessment = safeMergeTools(params.localTools, remoteParsed.tools);

    return {
      remoteTools: remoteParsed.tools,
      remoteDataSha256: remoteParsed.dataSha256,
      remoteRawSha256,
      remoteModifiedTime: remoteMeta.modifiedTime,
      remoteCreatedAt: remoteParsed.createdAt,
      remoteExtraFields: remoteParsed.extraFields,
      localDataSha256,
      hasLocalChanges,
      mergeAssessment,
    };
  } catch (err) {
    if (err instanceof DriveApiError) throw err;
    if (err instanceof Error) throw err;
    return handleFetchFailure(err);
  }
};

export const attemptBestEffortExitSync = async (params: {
  accessToken: string;
  officialFileId: string;
  tools: ManagementTool[];
  syncMeta: DriveSyncMetadata;
}): Promise<{
  attempted: boolean;
  confirmed: boolean;
  message: string;
  rawFileSha256?: string;
  dataSha256?: string;
}> => {
  if (syncLockActive || !params.accessToken || !params.officialFileId) {
    return {
      attempted: false,
      confirmed: false,
      message: 'Sincronização ao sair ignorada (sem token, sem File ID ou envio em curso).',
    };
  }

  const sanitizedTools = sanitizeToolsForBackup(params.tools);
  if (sanitizedTools.length === 0) {
    return {
      attempted: false,
      confirmed: false,
      message: 'Sincronização ao sair ignorada: lista local vazia.',
    };
  }

  const dataSha256 = await computeCanonicalToolsSha256(sanitizedTools);
  if (
    params.syncMeta.lastSyncedDataSha256 &&
    dataSha256 === params.syncMeta.lastSyncedDataSha256
  ) {
    return {
      attempted: false,
      confirmed: false,
      message: 'Sem alterações pendentes ao sair.',
    };
  }

  if (!params.syncMeta.lastSyncedRawFileSha256) {
    return {
      attempted: false,
      confirmed: false,
      message:
        'Alterações pendentes mantidas localmente (sincronize manualmente antes de fechar para validar a revisão inicial).',
    };
  }

  const storedExtras = await loadPreservedExtraFields();
  const built = await buildBackupPayload({
    tools: sanitizedTools,
    installationId: params.syncMeta.installationId,
    revision: params.syncMeta.localRevision,
    createdAt: params.syncMeta.remoteCreatedAt,
    preservedExtraFields: storedExtras,
  });

  const canUseKeepalive = built.bytes.byteLength <= 60 * 1024;

  try {
    const res = await fetch(
      `${DRIVE_UPLOAD_API}/${encodeURIComponent(
        params.officialFileId
      )}?uploadType=media&fields=id,name,modifiedTime&supportsAllDrives=true`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: built.jsonText,
        ...(canUseKeepalive ? { keepalive: true } : {}),
      }
    );

    if (!res.ok) {
      return {
        attempted: true,
        confirmed: false,
        message: `Tentativa ao sair não confirmada pelo Drive (HTTP ${res.status}). Alterações preservadas localmente.`,
      };
    }

    const updated = (await res.json()) as DriveFileMetadata;
    if (updated.id !== params.officialFileId) {
      return {
        attempted: true,
        confirmed: false,
        message: 'Resposta do Drive ao sair sem confirmação do File ID.',
      };
    }

    return {
      attempted: true,
      confirmed: true,
      message: 'Sincronização ao ocultar/fechar confirmada pelo Google Drive.',
      rawFileSha256: built.rawFileSha256,
      dataSha256: built.dataSha256,
    };
  } catch {
    return {
      attempted: true,
      confirmed: false,
      message:
        'Tentativa de sincronização ao sair interrompida pelo navegador; dados preservados localmente.',
    };
  }
};
