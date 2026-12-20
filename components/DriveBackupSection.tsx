import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AutomationStatus,
  DriveConflictInfo,
  DriveSyncMetadata,
  GoogleUserInfo,
  LocalBackupSnapshot,
  ManagementTool,
  ToastType,
} from '../types';
import {
  clearExpiredMemoryToken,
  connectGoogleDrive,
  disconnectGoogleDrive,
  FirebaseAuthFlowError,
  getDriveClientConfigSummary,
  getMemoryAccessToken,
  getOptionalPickerApiKey,
  initGoogleAuth,
} from '../services/googleAuth';
import {
  auditSelectedDriveFile,
  DriveApiError,
  OFFICIAL_BACKUP_FILENAME,
  openDriveFilePicker,
} from '../services/driveMigration';
import {
  appendPreRestoreSnapshot,
  attemptBestEffortExitSync,
  AUTOSAVE_INTERVAL_MS,
  checkRemoteBackupOnStartup,
  computeCanonicalToolsSha256,
  createOfficialBackupFileIfAbsent,
  findExistingOfficialFile,
  loadSyncMetadata,
  loadSyncMetadataAsync,
  performDriveSync,
  persistRemoteExtraFields,
  prepareManualRestoreFromDrive,
  sanitizeToolsForBackup,
  saveSyncMetadataWithStatus,
} from '../services/driveSync';
import { useTheme } from '../services/themeContext';

interface DriveBackupSectionProps {
  tools: ManagementTool[];
  isToolsLoaded: boolean;
  hasSavedLocalData: boolean;
  localMutationVersion: number;
  onRestoreTools: (tools: ManagementTool[]) => void;
  onExportLocal: () => void;
  onImportLocal: (file: File) => void;
  onNotify: (message: string, type?: ToastType) => void;
}

const formatDateTime = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'medium',
  });
};

const DriveBackupSection: React.FC<DriveBackupSectionProps> = ({
  tools,
  isToolsLoaded,
  hasSavedLocalData,
  localMutationVersion,
  onRestoreTools,
  onExportLocal,
  onImportLocal,
  onNotify,
}) => {
  const { isDark } = useTheme();
  const [user, setUser] = useState<GoogleUserInfo | null>(null);
  const [hasMemoryToken, setHasMemoryToken] = useState(false);
  const [tokenExpired, setTokenExpired] = useState(false);
  const [missingDriveScope, setMissingDriveScope] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [syncMeta, setSyncMeta] = useState<DriveSyncMetadata>(() => loadSyncMetadata());
  const [preRestoreSnapshots, setPreRestoreSnapshots] = useState<LocalBackupSnapshot[]>([]);
  const [localDataSha256, setLocalDataSha256] = useState<string | null>(null);

  const [isConnecting, setIsConnecting] = useState(false);
  const [isPickingFile, setIsPickingFile] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isCreatingOfficial, setIsCreatingOfficial] = useState(false);

  const [lastResult, setLastResult] = useState<string>(
    'Aguardando conexão Google para consultar o backup remoto.'
  );
  const [lastErrorBanner, setLastErrorBanner] = useState<string | null>(null);
  const [unauthorizedDomainInfo, setUnauthorizedDomainInfo] = useState<{
    hostname: string;
    projectId: string;
    authDomain: string;
  } | null>(null);
  const [nextAutosaveAt, setNextAutosaveAt] = useState<number | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [activeConflict, setActiveConflict] = useState<DriveConflictInfo | null>(null);
  const [pendingManualRestore, setPendingManualRestore] = useState<{
    remoteTools: ManagementTool[];
    remoteDataSha256: string;
    remoteRawSha256: string;
    remoteModifiedTime?: string;
    remoteCreatedAt?: string;
    remoteExtraFields: Record<string, unknown>;
  } | null>(null);

  const importInputRef = useRef<HTMLInputElement>(null);
  const configSummary = useMemo(() => getDriveClientConfigSummary(), []);

  // Refs para acesso sempre atualizado durante uploads assíncronos, autosave e pagehide/visibilitychange
  const toolsRef = useRef<ManagementTool[]>(tools);
  const syncMetaRef = useRef<DriveSyncMetadata>(syncMeta);
  const prevMutationVersionRef = useRef<number>(localMutationVersion);
  const isSyncingRef = useRef<boolean>(false);
  const activeConflictRef = useRef<DriveConflictInfo | null>(activeConflict);

  useEffect(() => {
    toolsRef.current = tools;
  }, [tools]);

  useEffect(() => {
    syncMetaRef.current = syncMeta;
  }, [syncMeta]);

  useEffect(() => {
    activeConflictRef.current = activeConflict;
  }, [activeConflict]);

  const persistSyncMeta = useCallback(
    (updater: DriveSyncMetadata | ((prev: DriveSyncMetadata) => DriveSyncMetadata)) => {
      setSyncMeta((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        const { metadata: saved } = saveSyncMetadataWithStatus(next);
        syncMetaRef.current = saved;
        return saved;
      });
    },
    []
  );

  // Carrega snapshots do IndexedDB e recupera metadados de fallback caso localStorage tenha falhado antes
  useEffect(() => {
    let cancelled = false;
    loadSyncMetadataAsync().then(({ metadata, snapshots }) => {
      if (cancelled) return;
      setSyncMeta(metadata);
      syncMetaRef.current = metadata;
      setPreRestoreSnapshots(snapshots);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (syncMeta.storageFallbackActive) {
      setLastErrorBanner(
        'Armazenamento local (localStorage) no limite. Metadados de sincronização e snapshots foram mantidos com segurança em IndexedDB/memória sem afetar suas ferramentas.'
      );
    }
  }, [syncMeta.storageFallbackActive]);

  // Recalcula hash canônico local sempre que tools mudar
  useEffect(() => {
    if (!isToolsLoaded) return;
    let cancelled = false;
    computeCanonicalToolsSha256(tools).then((hash) => {
      if (!cancelled) {
        setLocalDataSha256(hash);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [tools, isToolsLoaded]);

  // Incrementa localRevision somente quando o usuário realiza alteração local real
  useEffect(() => {
    if (!isToolsLoaded) return;
    if (localMutationVersion > prevMutationVersionRef.current) {
      prevMutationVersionRef.current = localMutationVersion;
      persistSyncMeta((prev) => ({
        ...prev,
        localRevision: prev.localRevision + 1,
      }));
    }
  }, [localMutationVersion, isToolsLoaded, persistSyncMeta]);

  // Monitora conectividade de rede
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Listener de autenticação Google (token estritamente em memória)
  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (authUser, hasToken) => {
        setUser(authUser);
        setHasMemoryToken(hasToken);
        if (!hasToken) {
          setTokenExpired(true);
        } else {
          setTokenExpired(false);
        }
      },
      () => {
        setUser(null);
        setHasMemoryToken(false);
        setTokenExpired(false);
        setMissingDriveScope(false);
        setNextAutosaveAt(null);
      }
    );
    return () => unsubscribe();
  }, []);

  const hasPendingChanges = useMemo(() => {
    if (!isToolsLoaded || !localDataSha256) return false;
    if (!syncMeta.lastSyncedDataSha256) {
      return hasSavedLocalData || syncMeta.localRevision > 1;
    }
    return localDataSha256 !== syncMeta.lastSyncedDataSha256;
  }, [
    isToolsLoaded,
    localDataSha256,
    syncMeta.lastSyncedDataSha256,
    syncMeta.localRevision,
    hasSavedLocalData,
  ]);

  useEffect(() => {
    if (!isToolsLoaded || !localDataSha256) return;
    if (Boolean(syncMeta.hasPendingChangesHint) !== hasPendingChanges) {
      persistSyncMeta((prev) => ({
        ...prev,
        hasPendingChangesHint: hasPendingChanges,
      }));
    }
  }, [
    isToolsLoaded,
    localDataSha256,
    hasPendingChanges,
    syncMeta.hasPendingChangesHint,
    persistSyncMeta,
  ]);

  const isConnectedWithToken = Boolean(user && hasMemoryToken);

  const automationStatus: AutomationStatus = useMemo(() => {
    if (isSyncing) return 'syncing';
    if (activeConflict) return 'conflict';
    if (!isOnline) return 'paused_offline';
    if (tokenExpired && user && !hasMemoryToken) return 'paused_token_expired';
    if (!isConnectedWithToken) return 'waiting_auth';
    if (!syncMeta.officialFileId) return 'needs_file_link';
    if (hasPendingChanges) return 'pending_changes';
    return 'idle_synced';
  }, [
    isSyncing,
    activeConflict,
    isOnline,
    tokenExpired,
    user,
    hasMemoryToken,
    isConnectedWithToken,
    syncMeta.officialFileId,
    hasPendingChanges,
  ]);

  const runStartupRemoteCheck = useCallback(
    async (token: string, fileId: string) => {
      setLastErrorBanner(null);
      const result = await checkRemoteBackupOnStartup({
        accessToken: token,
        officialFileId: fileId,
        localTools: toolsRef.current,
        hasUserModifiedLocally:
          hasSavedLocalData || syncMetaRef.current.localRevision > 1,
        syncMeta: syncMetaRef.current,
      });

      if (result.errorCode === 'TOKEN_EXPIRED') {
        clearExpiredMemoryToken();
        setHasMemoryToken(false);
        setTokenExpired(true);
        setLastResult(result.message);
        setLastErrorBanner(result.message);
        return;
      }

      if (result.action === 'error') {
        setLastResult(result.message);
        setLastErrorBanner(result.message);
        onNotify(result.message, 'error');
        return;
      }

      if (result.action === 'auto_restored' && result.restoredTools) {
        const updatedSnapshots = await appendPreRestoreSnapshot(
          toolsRef.current,
          'Backup local automático antes de restauração segura na abertura'
        );
        setPreRestoreSnapshots(updatedSnapshots);
        if (result.remoteExtraFields && Object.keys(result.remoteExtraFields).length > 0) {
          await persistRemoteExtraFields(result.remoteExtraFields);
        }
        onRestoreTools(result.restoredTools);
        const restoredHash = await computeCanonicalToolsSha256(result.restoredTools);
        persistSyncMeta((prev) => ({
          ...prev,
          officialFileId: fileId,
          lastSyncedRevision: prev.localRevision,
          lastSyncedDataSha256: restoredHash,
          lastSyncedRawFileSha256: result.remoteRawSha256 || null,
          lastSyncedAt: new Date().toISOString(),
          lastRemoteModifiedTime: result.remoteModifiedTime || null,
          remoteCreatedAt: result.remoteCreatedAt || prev.remoteCreatedAt,
          hasPendingChangesHint: false,
        }));
        setLastResult(result.message);
        onNotify(result.message, 'success');
        return;
      }

      if (result.action === 'already_in_sync') {
        if (result.remoteExtraFields && Object.keys(result.remoteExtraFields).length > 0) {
          await persistRemoteExtraFields(result.remoteExtraFields);
        }
        persistSyncMeta((prev) => ({
          ...prev,
          officialFileId: fileId,
          lastSyncedRevision: prev.localRevision,
          lastSyncedDataSha256: result.remoteDataSha256 || prev.lastSyncedDataSha256,
          lastSyncedRawFileSha256: result.remoteRawSha256 || prev.lastSyncedRawFileSha256,
          lastSyncedAt: prev.lastSyncedAt || new Date().toISOString(),
          lastRemoteModifiedTime: result.remoteModifiedTime || prev.lastRemoteModifiedTime,
          remoteCreatedAt: result.remoteCreatedAt || prev.remoteCreatedAt,
        }));
        setLastResult(result.message);
        onNotify('Drive conectado e validado: dados sincronizados.', 'success');
        return;
      }

      if (result.action === 'local_ahead') {
        if (result.remoteExtraFields && Object.keys(result.remoteExtraFields).length > 0) {
          await persistRemoteExtraFields(result.remoteExtraFields);
        }
        persistSyncMeta((prev) => ({
          ...prev,
          officialFileId: fileId,
          lastRemoteModifiedTime: result.remoteModifiedTime || prev.lastRemoteModifiedTime,
          remoteCreatedAt: result.remoteCreatedAt || prev.remoteCreatedAt,
        }));
        setLastResult(result.message);
        onNotify('Alterações locais preservadas. Prontas para sincronizar.', 'info');
        return;
      }

      if (result.action === 'remote_empty_preserved_local') {
        setLastResult(result.message);
        setLastErrorBanner(result.message);
        onNotify(result.message, 'info');
        return;
      }

      if (result.action === 'conflict' && result.conflict) {
        setActiveConflict(result.conflict);
        setLastResult(result.message);
        onNotify('Divergência detectada entre local e Drive. Escolha uma opção.', 'error');
      }
    },
    [hasSavedLocalData, onNotify, onRestoreTools, persistSyncMeta]
  );

  const executeSync = useCallback(
    async (options: { trigger: 'manual' | 'autosave'; force?: boolean }) => {
      const token = getMemoryAccessToken();
      const fileId = syncMetaRef.current.officialFileId;

      if (!token) {
        setTokenExpired(true);
        setHasMemoryToken(false);
        const msg = 'Token expirado ou ausente. Reconecte ao Google para sincronizar.';
        setLastResult(msg);
        if (options.trigger === 'manual') onNotify(msg, 'error');
        return;
      }

      if (!fileId) {
        const msg = `Vincule ou selecione "${OFFICIAL_BACKUP_FILENAME}" no Drive antes de sincronizar.`;
        setLastResult(msg);
        if (options.trigger === 'manual') onNotify(msg, 'info');
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOnline(false);
        const msg = 'Sem internet: envio adiado automaticamente. Dados locais preservados.';
        setLastResult(msg);
        if (options.trigger === 'manual') onNotify(msg, 'error');
        return;
      }

      if (isSyncingRef.current) {
        if (options.trigger === 'manual') {
          onNotify('Já existe uma sincronização em andamento.', 'info');
        }
        return;
      }

      isSyncingRef.current = true;
      setIsSyncing(true);
      setLastErrorBanner(null);

      try {
        const res = await performDriveSync({
          accessToken: token,
          officialFileId: fileId,
          force: options.force,
          getLatestState: () => ({
            tools: toolsRef.current,
            localRevision: syncMetaRef.current.localRevision,
            syncMeta: syncMetaRef.current,
          }),
        });

        setLastResult(res.message);

        if (res.errorCode === 'TOKEN_EXPIRED') {
          clearExpiredMemoryToken();
          setHasMemoryToken(false);
          setTokenExpired(true);
          setLastErrorBanner(res.message);
          onNotify('Autorização Google expirada (401). Reconecte sem perder dados.', 'error');
          return;
        }

        if (res.status === 'conflict' && res.conflict) {
          setActiveConflict(res.conflict);
          onNotify('Conflito detectado antes do envio! Resolva para continuar.', 'error');
          return;
        }

        if (res.status === 'error') {
          setLastErrorBanner(res.message);
          onNotify(res.message, 'error');
          return;
        }

        if (res.status === 'synced') {
          persistSyncMeta((prev) => ({
            ...prev,
            lastSyncedRevision: res.syncedRevision ?? prev.localRevision,
            lastSyncedDataSha256: res.dataSha256 ?? prev.lastSyncedDataSha256,
            lastSyncedRawFileSha256: res.rawFileSha256 ?? prev.lastSyncedRawFileSha256,
            lastSyncedAt: res.timestamp,
          }));
          onNotify(
            res.editedDuringUpload
              ? 'Upload concluído; edições recentes mantidas como pendentes.'
              : 'Backup sincronizado e verificado no Google Drive!',
            'success'
          );
        } else if (res.status === 'no_changes' && options.trigger === 'manual') {
          if (res.dataSha256) {
            persistSyncMeta((prev) => ({
              ...prev,
              lastSyncedDataSha256: res.dataSha256 || prev.lastSyncedDataSha256,
              lastSyncedRawFileSha256: res.rawFileSha256 || prev.lastSyncedRawFileSha256,
              lastSyncedRevision: prev.localRevision,
            }));
          }
          onNotify('Sem alterações pendentes para enviar.', 'info');
        }
      } finally {
        isSyncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [onNotify, persistSyncMeta]
  );

  // B. Autosave automático a cada 20 minutos (somente se houver alterações reais)
  useEffect(() => {
    if (!isConnectedWithToken || !syncMeta.officialFileId || activeConflict) {
      setNextAutosaveAt(null);
      return;
    }

    const scheduleNext = () => Date.now() + AUTOSAVE_INTERVAL_MS;
    setNextAutosaveAt(scheduleNext());

    const intervalId = window.setInterval(() => {
      setNextAutosaveAt(scheduleNext());
      if (
        !isSyncingRef.current &&
        !activeConflictRef.current &&
        navigator.onLine &&
        getMemoryAccessToken()
      ) {
        void executeSync({ trigger: 'autosave', force: false });
      }
    }, AUTOSAVE_INTERVAL_MS);

    const tickerId = window.setInterval(() => {
      setNowTick(Date.now());
    }, 30000);

    return () => {
      window.clearInterval(intervalId);
      window.clearInterval(tickerId);
    };
  }, [isConnectedWithToken, syncMeta.officialFileId, activeConflict, executeSync]);

  // C. Tentativa best effort ao ocultar ou fechar a página (visibilitychange, pagehide, beforeunload)
  useEffect(() => {
    const triggerExitSync = (eventName: string) => {
      const token = getMemoryAccessToken();
      const currentMeta = syncMetaRef.current;
      if (
        !token ||
        !currentMeta.officialFileId ||
        isSyncingRef.current ||
        activeConflictRef.current
      ) {
        return;
      }

      void attemptBestEffortExitSync({
        accessToken: token,
        officialFileId: currentMeta.officialFileId,
        tools: toolsRef.current,
        syncMeta: currentMeta,
      }).then((res) => {
        if (!res.attempted) return;
        if (res.confirmed) {
          persistSyncMeta((prev) => ({
            ...prev,
            lastSyncedRevision: prev.localRevision,
            lastSyncedDataSha256: res.dataSha256 || prev.lastSyncedDataSha256,
            lastSyncedRawFileSha256: res.rawFileSha256 || prev.lastSyncedRawFileSha256,
            lastSyncedAt: new Date().toISOString(),
          }));
          setLastResult(res.message);
        } else {
          setLastResult(`[${eventName}] ${res.message}`);
        }
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        triggerExitSync('visibilitychange');
      }
    };
    const handlePageHide = () => triggerExitSync('pagehide');
    const handleBeforeUnload = () => triggerExitSync('beforeunload');

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [persistSyncMeta]);

  const handleConnect = async () => {
    setIsConnecting(true);
    setLastErrorBanner(null);
    setUnauthorizedDomainInfo(null);
    setMissingDriveScope(false);
    try {
      const { user: connectedUser, accessToken, hasDriveFileScope } =
        await connectGoogleDrive();
      setUser(connectedUser);

      if (!hasDriveFileScope) {
        setHasMemoryToken(false);
        setTokenExpired(false);
        setMissingDriveScope(true);
        setLastResult('Permissão drive.file não marcada na tela de login do Google.');
        onNotify(
          'Marque a caixa de permissão do Google Drive ao conectar.',
          'error'
        );
        return;
      }

      setHasMemoryToken(true);
      setTokenExpired(false);
      setMissingDriveScope(false);

      // Se já temos o File ID oficial vinculado, executa verificação automática na conexão (Etapa D)
      if (syncMetaRef.current.officialFileId) {
        await runStartupRemoteCheck(accessToken, syncMetaRef.current.officialFileId);
        return;
      }

      // Caso contrário, tenta localizar exclusivamente FERRAMENTAS_DE_GESTAO_BACKUP.json autorizado
      const found = await findExistingOfficialFile(accessToken);
      if (found.status === 'found_single') {
        const official = found.files[0];
        persistSyncMeta((prev) => ({
          ...prev,
          officialFileId: official.id,
        }));
        await runStartupRemoteCheck(accessToken, official.id);
      } else if (found.status === 'multiple_found') {
        const msg = `Existem ${found.files.length} arquivos "${OFFICIAL_BACKUP_FILENAME}". Selecione o arquivo oficial pelo Google Picker.`;
        setLastResult(msg);
        setLastErrorBanner(msg);
        onNotify(msg, 'error');
      } else {
        const msg = `Google conectado! Selecione o arquivo oficial "${OFFICIAL_BACKUP_FILENAME}" via Picker (ou crie caso ainda não exista).`;
        setLastResult(msg);
        onNotify('Google conectado! Vincule o arquivo oficial no Drive.', 'info');
      }
    } catch (err) {
      if (err instanceof FirebaseAuthFlowError && err.code === 'auth/unauthorized-domain') {
        setUnauthorizedDomainInfo({
          hostname: err.currentHostname,
          projectId: err.projectId,
          authDomain: err.authDomain,
        });
      }
      const msg =
        err instanceof Error ? err.message : 'Falha ao conectar com o Google Drive.';
      setLastResult(msg);
      setLastErrorBanner(msg);
      onNotify(msg, 'error');
    } finally {
      setIsConnecting(false);
    }
  };

  const handlePickOfficialFile = async () => {
    const token = getMemoryAccessToken();
    if (!token) {
      setTokenExpired(true);
      setHasMemoryToken(false);
      onNotify('Reconecte ao Google antes de abrir o seletor.', 'info');
      return;
    }

    setIsPickingFile(true);
    setLastErrorBanner(null);
    try {
      const picked = await openDriveFilePicker(token, {
        appId: configSummary.appId,
        apiKey: getOptionalPickerApiKey() || undefined,
      });
      if (!picked) return;

      const audit = await auditSelectedDriveFile(token, picked.id);
      if (audit.errorCode === 'TOKEN_EXPIRED') {
        clearExpiredMemoryToken();
        setHasMemoryToken(false);
        setTokenExpired(true);
        setLastErrorBanner(audit.summary);
        return;
      }

      if (
        audit.status !== 'already_migrated' ||
        audit.inspectedTarget?.metadata.name !== OFFICIAL_BACKUP_FILENAME
      ) {
        const msg = `O arquivo selecionado ("${picked.name}") precisa se chamar exatamente "${OFFICIAL_BACKUP_FILENAME}" e conter JSON válido. Selecione o arquivo oficial correto.`;
        setLastErrorBanner(msg);
        setLastResult(msg);
        onNotify(msg, 'error');
        return;
      }

      persistSyncMeta((prev) => ({
        ...prev,
        officialFileId: picked.id,
      }));
      await runStartupRemoteCheck(token, picked.id);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erro ao selecionar arquivo via Picker.';
      setLastErrorBanner(msg);
      onNotify(msg, 'error');
    } finally {
      setIsPickingFile(false);
    }
  };

  const handleCreateOfficialIfAbsent = async () => {
    const token = getMemoryAccessToken();
    if (!token) {
      setTokenExpired(true);
      setHasMemoryToken(false);
      onNotify('Reconecte ao Google primeiro.', 'info');
      return;
    }

    setIsCreatingOfficial(true);
    setLastErrorBanner(null);
    try {
      const created = await createOfficialBackupFileIfAbsent({
        accessToken: token,
        tools: toolsRef.current,
        syncMeta: syncMetaRef.current,
      });

      persistSyncMeta((prev) => ({
        ...prev,
        officialFileId: created.fileMetadata.id,
        lastSyncedRevision: prev.localRevision,
        lastSyncedDataSha256: created.dataSha256,
        lastSyncedRawFileSha256: created.rawFileSha256,
        lastSyncedAt: new Date().toISOString(),
        lastRemoteModifiedTime: created.fileMetadata.modifiedTime || null,
      }));

      const msg = created.alreadyExisted
        ? `Arquivo oficial "${OFFICIAL_BACKUP_FILENAME}" já existia e foi vinculado (File ID: ${created.fileMetadata.id}).`
        : `Arquivo oficial "${OFFICIAL_BACKUP_FILENAME}" criado e validado (File ID: ${created.fileMetadata.id}).`;
      setLastResult(msg);
      onNotify(msg, 'success');

      if (created.alreadyExisted) {
        await runStartupRemoteCheck(token, created.fileMetadata.id);
      }
    } catch (err) {
      if (err instanceof DriveApiError && err.code === 'TOKEN_EXPIRED') {
        clearExpiredMemoryToken();
        setHasMemoryToken(false);
        setTokenExpired(true);
      }
      const msg =
        err instanceof Error ? err.message : 'Erro ao vincular/criar arquivo oficial.';
      setLastErrorBanner(msg);
      onNotify(msg, 'error');
    } finally {
      setIsCreatingOfficial(false);
    }
  };

  const handleManualRestoreClick = async () => {
    const token = getMemoryAccessToken();
    const fileId = syncMetaRef.current.officialFileId;
    if (!token) {
      setTokenExpired(true);
      setHasMemoryToken(false);
      onNotify('Reconecte ao Google para restaurar do Drive.', 'info');
      return;
    }
    if (!fileId) {
      onNotify(`Vincule "${OFFICIAL_BACKUP_FILENAME}" antes de restaurar.`, 'info');
      return;
    }

    setIsRestoring(true);
    setLastErrorBanner(null);
    try {
      const prep = await prepareManualRestoreFromDrive({
        accessToken: token,
        officialFileId: fileId,
        localTools: toolsRef.current,
      });

      if (prep.hasLocalChanges) {
        setActiveConflict({
          detectedAt: new Date().toISOString(),
          source: 'manual_restore',
          reason:
            'Existem diferenças entre seus dados locais e o backup no Google Drive.',
          localTools: sanitizeToolsForBackup(toolsRef.current),
          localDataSha256: prep.localDataSha256,
          remoteTools: prep.remoteTools,
          remoteDataSha256: prep.remoteDataSha256,
          remoteRawSha256: prep.remoteRawSha256,
          remoteModifiedTime: prep.remoteModifiedTime,
          remoteExtraFields: prep.remoteExtraFields,
          remoteCreatedAt: prep.remoteCreatedAt,
          mergeAssessment: prep.mergeAssessment,
        });
      } else {
        setPendingManualRestore({
          remoteTools: prep.remoteTools,
          remoteDataSha256: prep.remoteDataSha256,
          remoteRawSha256: prep.remoteRawSha256,
          remoteModifiedTime: prep.remoteModifiedTime,
          remoteCreatedAt: prep.remoteCreatedAt,
          remoteExtraFields: prep.remoteExtraFields,
        });
      }
    } catch (err) {
      if (err instanceof DriveApiError && err.code === 'TOKEN_EXPIRED') {
        clearExpiredMemoryToken();
        setHasMemoryToken(false);
        setTokenExpired(true);
      }
      const msg =
        err instanceof Error ? err.message : 'Erro ao preparar restauração do Drive.';
      setLastErrorBanner(msg);
      onNotify(msg, 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  const handleConfirmPendingRestore = async () => {
    if (!pendingManualRestore) return;
    const updatedSnapshots = await appendPreRestoreSnapshot(
      toolsRef.current,
      'Snapshot automático antes de restauração manual'
    );
    setPreRestoreSnapshots(updatedSnapshots);
    if (
      pendingManualRestore.remoteExtraFields &&
      Object.keys(pendingManualRestore.remoteExtraFields).length > 0
    ) {
      await persistRemoteExtraFields(pendingManualRestore.remoteExtraFields);
    }
    onRestoreTools(pendingManualRestore.remoteTools);
    persistSyncMeta((prev) => ({
      ...prev,
      lastSyncedRevision: prev.localRevision,
      lastSyncedDataSha256: pendingManualRestore.remoteDataSha256,
      lastSyncedRawFileSha256: pendingManualRestore.remoteRawSha256,
      lastSyncedAt: new Date().toISOString(),
      lastRemoteModifiedTime:
        pendingManualRestore.remoteModifiedTime || prev.lastRemoteModifiedTime,
      remoteCreatedAt:
        pendingManualRestore.remoteCreatedAt || prev.remoteCreatedAt,
      hasPendingChangesHint: false,
    }));
    setPendingManualRestore(null);
    setLastResult(
      `Backup restaurado do Drive (${pendingManualRestore.remoteTools.length} ferramentas). Snapshot local salvo.`
    );
    onNotify('Backup restaurado com segurança (snapshot local salvo)!', 'success');
  };

  const handleResolveConflict = async (choice: 'keep_local' | 'use_drive' | 'merge') => {
    if (!activeConflict) return;

    if (choice === 'keep_local') {
      if (
        activeConflict.remoteExtraFields &&
        Object.keys(activeConflict.remoteExtraFields).length > 0
      ) {
        await persistRemoteExtraFields(activeConflict.remoteExtraFields);
      }
      // Atualiza referência remota conhecida para permitir que o próximo sync envie os dados locais
      persistSyncMeta((prev) => ({
        ...prev,
        lastSyncedRawFileSha256: activeConflict.remoteRawSha256,
        lastRemoteModifiedTime:
          activeConflict.remoteModifiedTime || prev.lastRemoteModifiedTime,
        remoteCreatedAt: activeConflict.remoteCreatedAt || prev.remoteCreatedAt,
      }));
      setActiveConflict(null);
      setLastResult(
        'Conflito resolvido: dados locais mantidos. Clique em "Sincronizar agora" para enviar ao Drive.'
      );
      onNotify('Dados locais mantidos!', 'info');
      return;
    }

    if (choice === 'use_drive') {
      const updatedSnapshots = await appendPreRestoreSnapshot(
        toolsRef.current,
        'Snapshot automático antes de aplicar dados do Drive (conflito)'
      );
      setPreRestoreSnapshots(updatedSnapshots);
      if (
        activeConflict.remoteExtraFields &&
        Object.keys(activeConflict.remoteExtraFields).length > 0
      ) {
        await persistRemoteExtraFields(activeConflict.remoteExtraFields);
      }
      onRestoreTools(activeConflict.remoteTools);
      persistSyncMeta((prev) => ({
        ...prev,
        lastSyncedRevision: prev.localRevision,
        lastSyncedDataSha256: activeConflict.remoteDataSha256,
        lastSyncedRawFileSha256: activeConflict.remoteRawSha256,
        lastSyncedAt: new Date().toISOString(),
        lastRemoteModifiedTime:
          activeConflict.remoteModifiedTime || prev.lastRemoteModifiedTime,
        remoteCreatedAt: activeConflict.remoteCreatedAt || prev.remoteCreatedAt,
        hasPendingChangesHint: false,
      }));
      setActiveConflict(null);
      setLastResult(
        `Conflito resolvido: dados do Drive aplicados (${activeConflict.remoteTools.length} ferramentas). Snapshot local salvo.`
      );
      onNotify('Dados do Google Drive restaurados (snapshot local salvo)!', 'success');
      return;
    }

    if (choice === 'merge' && activeConflict.mergeAssessment.isSafe) {
      const updatedSnapshots = await appendPreRestoreSnapshot(
        toolsRef.current,
        'Snapshot automático antes de mesclagem segura'
      );
      setPreRestoreSnapshots(updatedSnapshots);
      if (
        activeConflict.remoteExtraFields &&
        Object.keys(activeConflict.remoteExtraFields).length > 0
      ) {
        await persistRemoteExtraFields(activeConflict.remoteExtraFields);
      }
      const merged = activeConflict.mergeAssessment.mergedTools;
      onRestoreTools(merged);
      persistSyncMeta((prev) => ({
        ...prev,
        localRevision: prev.localRevision + 1,
        lastSyncedRawFileSha256: activeConflict.remoteRawSha256,
        lastRemoteModifiedTime:
          activeConflict.remoteModifiedTime || prev.lastRemoteModifiedTime,
        remoteCreatedAt: activeConflict.remoteCreatedAt || prev.remoteCreatedAt,
        hasPendingChangesHint: true,
      }));
      setActiveConflict(null);
      setLastResult(
        `Mesclagem segura aplicada (${merged.length} ferramentas). Clique em "Sincronizar agora" para gravar a versão mesclada no Drive.`
      );
      onNotify('Dados mesclados com segurança! Sincronize para salvar no Drive.', 'success');
    }
  };

  const handleRestoreSnapshot = async (snapshot: LocalBackupSnapshot) => {
    const updatedSnapshots = await appendPreRestoreSnapshot(
      toolsRef.current,
      'Snapshot antes de reverter para snapshot local anterior'
    );
    setPreRestoreSnapshots(updatedSnapshots);
    onRestoreTools(snapshot.tools);
    persistSyncMeta((prev) => ({
      ...prev,
      localRevision: prev.localRevision + 1,
      hasPendingChangesHint: true,
    }));
    setLastResult(
      `Snapshot local (${formatDateTime(snapshot.savedAt)}) restaurado com ${snapshot.tools.length} ferramentas.`
    );
    onNotify('Snapshot local restaurado!', 'success');
  };

  const handleDisconnect = async () => {
    await disconnectGoogleDrive();
    setUser(null);
    setHasMemoryToken(false);
    setTokenExpired(false);
    setMissingDriveScope(false);
    setNextAutosaveAt(null);
    setLastResult('Conta Google desconectada. Dados locais e File ID preservados.');
    onNotify('Google desconectado. Todos os dados locais foram preservados.', 'info');
  };

  const handleLocalImportChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportLocal(file);
      e.target.value = '';
    }
  };

  const autosaveCountdownLabel = useMemo(() => {
    if (!isConnectedWithToken || !syncMeta.officialFileId) {
      return 'Pausado (aguardando conexão/vínculo)';
    }
    if (activeConflict) return 'Pausado (conflito pendente)';
    if (!isOnline) return 'Pausado (sem internet)';
    if (!nextAutosaveAt) return 'A cada 20 minutos';
    const diffMs = Math.max(0, nextAutosaveAt - nowTick);
    const mins = Math.ceil(diffMs / 60000);
    return `${formatDateTime(new Date(nextAutosaveAt).toISOString())} (~${mins} min)`;
  }, [
    isConnectedWithToken,
    syncMeta.officialFileId,
    activeConflict,
    isOnline,
    nextAutosaveAt,
    nowTick,
  ]);

  const statusBadge = useMemo(() => {
    if (isDark) {
      switch (automationStatus) {
        case 'syncing':
          return { text: 'Sincronizando...', cls: 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/30' };
        case 'idle_synced':
          return { text: 'Ativa — Sincronizado', cls: 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30' };
        case 'pending_changes':
          return { text: 'Ativa — Alterações pendentes', cls: 'bg-amber-500/20 text-amber-200 border border-amber-400/30' };
        case 'conflict':
          return { text: 'Conflito pendente', cls: 'bg-red-500/20 text-red-200 border border-red-400/30' };
        case 'paused_token_expired':
          return { text: 'Pausada — Token expirado', cls: 'bg-amber-500/20 text-amber-200 border border-amber-400/30' };
        case 'paused_offline':
          return { text: 'Pausada — Offline', cls: 'bg-white/10 text-slate-200 border border-white/15' };
        case 'needs_file_link':
          return { text: 'Vincular arquivo oficial', cls: 'bg-purple-500/20 text-purple-200 border border-purple-400/30' };
        default:
          return { text: 'Aguardando conexão Google', cls: 'bg-white/10 text-slate-200 border border-white/15' };
      }
    }
    switch (automationStatus) {
      case 'syncing':
        return { text: 'Sincronizando...', cls: 'bg-cyan-100 text-cyan-900' };
      case 'idle_synced':
        return { text: 'Ativa — Sincronizado', cls: 'bg-emerald-100 text-emerald-900' };
      case 'pending_changes':
        return { text: 'Ativa — Alterações pendentes', cls: 'bg-amber-100 text-amber-900' };
      case 'conflict':
        return { text: 'Conflito pendente', cls: 'bg-red-100 text-red-900' };
      case 'paused_token_expired':
        return { text: 'Pausada — Token expirado', cls: 'bg-amber-100 text-amber-900' };
      case 'paused_offline':
        return { text: 'Pausada — Offline', cls: 'bg-gray-200 text-gray-800' };
      case 'needs_file_link':
        return { text: 'Vincular arquivo oficial', cls: 'bg-purple-100 text-purple-900' };
      default:
        return { text: 'Aguardando conexão Google', cls: 'bg-gray-100 text-gray-800' };
    }
  }, [automationStatus, isDark]);

  const cardBoxClass = isDark
    ? 'bg-white/[0.04] rounded-2xl p-4 border border-white/10'
    : 'bg-black/[0.03] rounded-2xl p-4 border border-black/5';

  const secondaryBtnClass = isDark
    ? 'inline-flex items-center gap-2 bg-white/5 hover:bg-white/10 text-slate-100 font-bold text-xs uppercase tracking-wider px-4 py-2.5 rounded-xl border border-white/15 transition-colors disabled:opacity-50'
    : 'inline-flex items-center gap-2 bg-white hover:bg-black/5 text-black font-bold text-xs uppercase tracking-wider px-4 py-2.5 rounded-xl border border-black/15 transition-colors disabled:opacity-50';

  return (
    <section
      aria-labelledby="drive-backup-heading"
      className={`mt-10 glass-effect rounded-3xl p-6 sm:p-8 ${
        isDark
          ? 'border border-white/12 shadow-[0_12px_40px_rgba(0,0,0,0.45)]'
          : 'border border-black/10 shadow-sm'
      }`}
    >
      {/* Header */}
      <div
        className={`flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-6 border-b ${
          isDark ? 'border-white/10' : 'border-black/10'
        }`}
      >
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider ${
                isDark
                  ? 'bg-teal-500/20 text-teal-200 border border-teal-400/35'
                  : 'bg-black text-white'
              }`}
            >
              Backup Automatizado
            </span>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider border ${
                isDark
                  ? 'bg-white/[0.06] text-slate-300 border-white/12'
                  : 'bg-black/5 text-black/70 border-black/10'
              }`}
            >
              Escopo: drive.file
            </span>
            {hasPendingChanges && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider border ${
                  isDark
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/35'
                    : 'bg-amber-100 text-amber-900 border-amber-300'
                }`}
              >
                <i className="fa-solid fa-clock-rotate-left text-[10px]" />
                Alterações pendentes
              </span>
            )}
          </div>
          <h2
            id="drive-backup-heading"
            className={`text-xl sm:text-2xl font-black uppercase tracking-tight ${
              isDark ? 'text-white' : 'text-black'
            }`}
          >
            BACKUP E SINCRONIZAÇÃO GOOGLE DRIVE
          </h2>
          <p className={`text-xs sm:text-sm mt-1 ${isDark ? 'text-slate-400' : 'text-black/60'}`}>
            Sincronização manual, autosave a cada 20 minutos quando houver diferenças, envio best-effort ao sair e verificação segura ao abrir.
          </p>
        </div>

        {/* Google Connection Status */}
        <div className="flex flex-col sm:items-end gap-1">
          <div
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border ${
              isDark
                ? 'bg-white/[0.06] border-white/12'
                : 'bg-black/5 border-black/10'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isConnectedWithToken
                  ? isDark
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]'
                    : 'bg-emerald-500'
                  : tokenExpired && user
                    ? isDark
                      ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.6)]'
                      : 'bg-amber-500'
                    : isDark
                      ? 'bg-slate-500'
                      : 'bg-gray-400'
              }`}
            />
            <span
              className={`text-xs font-bold uppercase tracking-wider ${
                isDark ? 'text-slate-100' : 'text-black'
              }`}
            >
              {isConnectedWithToken
                ? 'Google Conectado'
                : tokenExpired && user
                  ? 'Autorização Expirada'
                  : 'Google Desconectado'}
            </span>
          </div>
          {user?.email && (
            <span className={`text-xs font-mono ${isDark ? 'text-slate-400' : 'text-black/60'}`}>
              {user.email}
            </span>
          )}
        </div>
      </div>

      {/* Status Dashboard Grid */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 py-5 border-b ${
          isDark ? 'border-white/10' : 'border-black/10'
        }`}
      >
        <div className={cardBoxClass}>
          <p className={`text-[11px] font-bold uppercase tracking-wider mb-1 ${isDark ? 'text-slate-400' : 'text-black/50'}`}>
            Arquivo Oficial
          </p>
          <p className={`text-sm font-mono font-bold break-all ${isDark ? 'text-white' : 'text-black'}`}>
            {OFFICIAL_BACKUP_FILENAME}
          </p>
          <p className={`text-[11px] font-mono break-all mt-1 ${isDark ? 'text-slate-400' : 'text-black/55'}`}>
            {syncMeta.officialFileId
              ? `File ID: ${syncMeta.officialFileId}`
              : 'File ID ainda não vinculado nesta sessão/navegador'}
          </p>
        </div>

        <div className={cardBoxClass}>
          <p className={`text-[11px] font-bold uppercase tracking-wider mb-1 ${isDark ? 'text-slate-400' : 'text-black/50'}`}>
            Status da Automação
          </p>
          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold uppercase tracking-wider ${statusBadge.cls}`}
          >
            {statusBadge.text}
          </span>
          <p className={`text-[11px] mt-1.5 ${isDark ? 'text-slate-400' : 'text-black/60'}`}>
            {hasPendingChanges
              ? `Revisão local ${syncMeta.localRevision} com alterações pendentes.`
              : `Revisão ${syncMeta.localRevision} igual ao último estado validado.`}
          </p>
        </div>

        <div className={cardBoxClass}>
          <p className={`text-[11px] font-bold uppercase tracking-wider mb-1 ${isDark ? 'text-slate-400' : 'text-black/50'}`}>
            Última Sincronização
          </p>
          <p className={`text-sm font-bold ${isDark ? 'text-white' : 'text-black'}`}>
            {syncMeta.lastSyncedAt
              ? formatDateTime(syncMeta.lastSyncedAt)
              : 'Nenhuma nesta sessão'}
          </p>
          <p className={`text-[11px] mt-1 ${isDark ? 'text-slate-400' : 'text-black/60'}`}>
            Próximo autosave: {autosaveCountdownLabel}
          </p>
        </div>

        <div
          className={`sm:col-span-2 lg:col-span-3 ${cardBoxClass} flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2`}
        >
          <div>
            <p className={`text-[11px] font-bold uppercase tracking-wider mb-0.5 ${isDark ? 'text-slate-400' : 'text-black/50'}`}>
              Último Resultado
            </p>
            <p className={`text-xs sm:text-sm font-medium ${isDark ? 'text-slate-200' : 'text-black/85'}`}>
              {lastResult}
            </p>
          </div>
          {syncMeta.lastSyncedDataSha256 && (
            <div className={`text-[11px] font-mono sm:text-right ${isDark ? 'text-slate-400' : 'text-black/55'}`}>
              <div>SHA-256 dados: {syncMeta.lastSyncedDataSha256.slice(0, 16)}…</div>
              <div>Ferramentas locais: {tools.length}</div>
            </div>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-3 py-5">
        {!isConnectedWithToken ? (
          <button
            type="button"
            onClick={handleConnect}
            disabled={isConnecting}
            className={`inline-flex items-center gap-2.5 bg-white font-semibold text-sm px-4 py-2.5 rounded-xl border shadow-sm transition-colors disabled:opacity-50 ${
              isDark
                ? 'hover:bg-slate-100 text-slate-900 border-white/25'
                : 'hover:bg-gray-50 text-black border-black/20'
            }`}
          >
            <svg
              className="w-4 h-4 flex-shrink-0"
              viewBox="0 0 48 48"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
            <span>
              {isConnecting
                ? 'Conectando...'
                : tokenExpired && user
                  ? 'Reconectar Google'
                  : 'Conectar Google'}
            </span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => executeSync({ trigger: 'manual', force: true })}
              disabled={!syncMeta.officialFileId || isSyncing || isRestoring || !isOnline}
              className={`inline-flex items-center gap-2 font-bold text-xs uppercase tracking-wider px-4 py-2.5 rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                isDark
                  ? 'bg-gradient-to-r from-teal-500/90 to-emerald-500/90 hover:from-teal-400 hover:to-emerald-400 text-slate-950 border border-teal-300/50'
                  : 'bg-black hover:bg-black/85 text-white'
              }`}
            >
              <i className={`fa-solid ${isSyncing ? 'fa-spinner fa-spin' : 'fa-rotate'}`} />
              <span>{isSyncing ? 'Sincronizando...' : 'Sincronizar agora'}</span>
            </button>

            <button
              type="button"
              onClick={handleManualRestoreClick}
              disabled={!syncMeta.officialFileId || isSyncing || isRestoring || !isOnline}
              className={`inline-flex items-center gap-2 font-bold text-xs uppercase tracking-wider px-4 py-2.5 rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                isDark
                  ? 'bg-purple-600/80 hover:bg-purple-500/90 text-white border border-purple-400/40'
                  : 'bg-purple-700 hover:bg-purple-800 text-white'
              }`}
            >
              <i
                className={`fa-solid ${
                  isRestoring ? 'fa-spinner fa-spin' : 'fa-cloud-arrow-down'
                }`}
              />
              <span>{isRestoring ? 'Consultando...' : 'Restaurar backup'}</span>
            </button>

            <button
              type="button"
              onClick={handlePickOfficialFile}
              disabled={isPickingFile || isSyncing || isRestoring}
              className={secondaryBtnClass}
            >
              <i className={`fa-brands fa-google-drive ${isDark ? 'text-teal-300' : ''}`} />
              <span>
                {isPickingFile
                  ? 'Abrindo Picker...'
                  : syncMeta.officialFileId
                    ? 'Trocar / Verificar arquivo'
                    : 'Vincular arquivo oficial'}
              </span>
            </button>

            {!syncMeta.officialFileId && (
              <button
                type="button"
                onClick={handleCreateOfficialIfAbsent}
                disabled={isCreatingOfficial || isSyncing}
                className={`inline-flex items-center gap-2 text-white font-bold text-xs uppercase tracking-wider px-4 py-2.5 rounded-xl transition-colors disabled:opacity-50 ${
                  isDark
                    ? 'bg-cyan-600/85 hover:bg-cyan-500/90 border border-cyan-400/40'
                    : 'bg-cyan-700 hover:bg-cyan-800'
                }`}
              >
                <i className="fa-solid fa-file-circle-plus" />
                <span>
                  {isCreatingOfficial
                    ? 'Verificando...'
                    : 'Criar oficial (se não existir)'}
                </span>
              </button>
            )}
          </>
        )}

        <button type="button" onClick={onExportLocal} className={secondaryBtnClass}>
          <i className={`fa-solid fa-download ${isDark ? 'text-teal-300' : ''}`} />
          <span>Exportar JSON</span>
        </button>

        <button
          type="button"
          onClick={() => importInputRef.current?.click()}
          className={secondaryBtnClass}
        >
          <i className={`fa-solid fa-upload ${isDark ? 'text-purple-300' : ''}`} />
          <span>Importar JSON</span>
        </button>
        <input
          ref={importInputRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={handleLocalImportChange}
        />

        {user && (
          <button
            type="button"
            onClick={handleDisconnect}
            className={`inline-flex items-center gap-2 font-bold text-xs uppercase tracking-wider px-4 py-2.5 rounded-xl border transition-colors ml-auto ${
              isDark
                ? 'bg-red-500/15 hover:bg-red-500/25 text-red-200 border-red-400/30'
                : 'bg-red-50 hover:bg-red-100 text-red-700 border-red-200'
            }`}
          >
            <i className="fa-solid fa-right-from-bracket" />
            <span>Desconectar Google</span>
          </button>
        )}
      </div>

      {/* Banners de alerta / erro / expiração */}
      {missingDriveScope && (
        <div
          className={`mb-4 rounded-2xl border p-4 text-xs space-y-1 ${
            isDark
              ? 'border-red-400/35 bg-red-500/15 text-red-200'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          <p className={`font-bold uppercase tracking-wider ${isDark ? 'text-red-100' : ''}`}>
            Permissão drive.file não concedida
          </p>
          <p>
            Clique em <strong>Conectar Google</strong> e marque a caixa de seleção do Google Drive para ativar a sincronização. Todos os seus dados locais permanecem intactos.
          </p>
        </div>
      )}

      {tokenExpired && user && !hasMemoryToken && (
        <div
          className={`mb-4 rounded-2xl border p-4 text-xs space-y-1 ${
            isDark
              ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          <p className={`font-bold uppercase tracking-wider ${isDark ? 'text-amber-100' : ''}`}>
            Autorização expirada — Automação pausada
          </p>
          <p>
            O token em memória expirou ou a página foi recarregada. Seus dados locais foram preservados integralmente. Clique em <strong>Reconectar Google</strong> para retomar a sincronização automática.
          </p>
        </div>
      )}

      {unauthorizedDomainInfo && (
        <div
          className={`mb-4 rounded-2xl border p-4 text-xs space-y-1.5 ${
            isDark
              ? 'border-red-400/35 bg-red-500/15 text-red-200'
              : 'border-red-300 bg-red-50 text-red-950'
          }`}
        >
          <p className={`font-bold uppercase tracking-wider ${isDark ? 'text-red-100' : ''}`}>
            Domínio não autorizado no Firebase Authentication (auth/unauthorized-domain)
          </p>
          <p>
            O domínio atual{' '}
            <code className={`font-mono font-bold ${isDark ? 'text-white' : ''}`}>
              {unauthorizedDomainInfo.hostname}
            </code>{' '}
            precisa ser adicionado na lista de domínios autorizados do projeto Firebase{' '}
            <code className={`font-mono font-bold ${isDark ? 'text-white' : ''}`}>
              {unauthorizedDomainInfo.projectId}
            </code>{' '}
            (authDomain:{' '}
            <code className={`font-mono ${isDark ? 'text-red-100' : ''}`}>
              {unauthorizedDomainInfo.authDomain}
            </code>
            ).
          </p>
          <p className={isDark ? 'text-red-200' : 'text-red-900'}>
            Acesse Firebase Console → projeto <strong>{unauthorizedDomainInfo.projectId}</strong> → Authentication → Settings → Authorized domains → Add domain → informe <strong>{unauthorizedDomainInfo.hostname}</strong>.
          </p>
        </div>
      )}

      {lastErrorBanner && !unauthorizedDomainInfo && (
        <div
          className={`mb-4 rounded-2xl border p-4 text-xs ${
            isDark
              ? 'border-red-400/35 bg-red-500/15 text-red-200'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          <p className={`font-bold uppercase tracking-wider mb-1 ${isDark ? 'text-red-100' : ''}`}>
            Aviso de Sincronização
          </p>
          <p>{lastErrorBanner}</p>
        </div>
      )}

      {/* Snapshots locais de segurança (pré-restauração) */}
      {preRestoreSnapshots.length > 0 && (
        <details
          className={`mt-2 rounded-2xl border p-4 ${
            isDark ? 'border-white/12 bg-white/[0.04]' : 'border-black/10 bg-white/70'
          }`}
        >
          <summary
            className={`cursor-pointer text-xs font-bold uppercase tracking-wider ${
              isDark ? 'text-slate-200' : 'text-black/75'
            }`}
          >
            Snapshots locais pré-restauração ({preRestoreSnapshots.length})
          </summary>
          <ul className="mt-3 space-y-2">
            {preRestoreSnapshots.map((snap) => (
              <li
                key={snap.id}
                className={`flex flex-wrap items-center justify-between gap-2 text-xs px-3 py-2 rounded-xl border ${
                  isDark
                    ? 'bg-white/[0.04] border-white/10'
                    : 'bg-black/[0.03] border-black/5'
                }`}
              >
                <div>
                  <span className={`font-bold ${isDark ? 'text-white' : 'text-black'}`}>
                    {formatDateTime(snap.savedAt)}
                  </span>{' '}
                  <span className={isDark ? 'text-slate-300' : 'text-black/60'}>
                    • {snap.tools.length} ferramentas
                  </span>{' '}
                  <span className={isDark ? 'text-slate-400' : 'text-black/50'}>
                    — {snap.reason}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleRestoreSnapshot(snap)}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] uppercase transition-colors ${
                    isDark
                      ? 'bg-white/10 hover:bg-teal-500/25 hover:text-teal-200 text-slate-100 border border-white/15'
                      : 'bg-black/10 hover:bg-black hover:text-white'
                  }`}
                >
                  Reverter para este snapshot
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* Modal de Resolução de Conflito (3 Opções) */}
      {activeConflict && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4">
          <div className={`absolute inset-0 backdrop-blur-md ${isDark ? 'bg-black/70' : 'bg-black/45'}`} />
          <div
            className={`relative backdrop-blur-xl w-full max-w-xl rounded-3xl p-8 fade-in max-h-[90vh] overflow-y-auto ${
              isDark
                ? 'bg-[#0d1420]/95 shadow-[0_24px_60px_rgba(0,0,0,0.65)] border border-white/15'
                : 'glass-effect bg-white shadow-2xl border border-black/10'
            }`}
          >
            <h3 className={`text-xl font-black uppercase tracking-tight mb-2 ${isDark ? 'text-white' : 'text-black'}`}>
              Conflito entre Local e Google Drive
            </h3>
            <p className={`text-sm mb-4 leading-relaxed ${isDark ? 'text-slate-300' : 'text-black/75'}`}>
              {activeConflict.reason} Nenhum dado foi sobrescrito automaticamente. Escolha como prosseguir:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 text-xs">
              <div
                className={`rounded-2xl p-4 border ${
                  isDark ? 'bg-white/[0.04] border-white/12' : 'bg-black/[0.03] border-black/10'
                }`}
              >
                <p className={`font-bold uppercase mb-1 ${isDark ? 'text-slate-400' : 'text-black/50'}`}>
                  Dados Locais
                </p>
                <p className={`font-bold text-sm ${isDark ? 'text-white' : 'text-black'}`}>
                  {activeConflict.localTools.length} ferramenta(s)
                </p>
                <p className={`font-mono text-[11px] mt-1 break-all ${isDark ? 'text-slate-400' : 'text-black/60'}`}>
                  SHA: {activeConflict.localDataSha256.slice(0, 18)}…
                </p>
              </div>
              <div
                className={`rounded-2xl p-4 border ${
                  isDark ? 'bg-white/[0.04] border-white/12' : 'bg-black/[0.03] border-black/10'
                }`}
              >
                <p className={`font-bold uppercase mb-1 ${isDark ? 'text-slate-400' : 'text-black/50'}`}>
                  Dados do Drive
                </p>
                <p className={`font-bold text-sm ${isDark ? 'text-white' : 'text-black'}`}>
                  {activeConflict.remoteTools.length} ferramenta(s)
                </p>
                <p className={`font-mono text-[11px] mt-1 break-all ${isDark ? 'text-slate-400' : 'text-black/60'}`}>
                  SHA: {activeConflict.remoteDataSha256.slice(0, 18)}…
                </p>
                {activeConflict.remoteModifiedTime && (
                  <p className={`text-[11px] mt-1 ${isDark ? 'text-slate-400' : 'text-black/55'}`}>
                    Modificado: {formatDateTime(activeConflict.remoteModifiedTime)}
                  </p>
                )}
              </div>
            </div>

            <div
              className={`rounded-2xl p-3.5 text-xs mb-6 border ${
                activeConflict.mergeAssessment.isSafe
                  ? isDark
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : isDark
                    ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <p className="font-bold uppercase tracking-wider mb-0.5">
                Análise de Mesclagem
              </p>
              <p>{activeConflict.mergeAssessment.reason}</p>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => handleResolveConflict('keep_local')}
                className={`w-full py-3 px-4 rounded-xl text-white font-bold text-xs uppercase tracking-wider transition-colors text-left flex items-center justify-between ${
                  isDark
                    ? 'bg-white/10 hover:bg-white/15 border border-white/15'
                    : 'bg-black hover:bg-black/85'
                }`}
              >
                <span>1. Manter dados locais</span>
                <i className={`fa-solid fa-laptop ${isDark ? 'text-teal-300' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => handleResolveConflict('use_drive')}
                className={`w-full py-3 px-4 rounded-xl text-white font-bold text-xs uppercase tracking-wider transition-colors text-left flex items-center justify-between ${
                  isDark
                    ? 'bg-purple-600/80 hover:bg-purple-500/90 border border-purple-400/40'
                    : 'bg-purple-700 hover:bg-purple-800'
                }`}
              >
                <span>2. Utilizar dados do Drive (salva snapshot local antes)</span>
                <i className="fa-solid fa-cloud-arrow-down" />
              </button>

              <button
                type="button"
                disabled={!activeConflict.mergeAssessment.isSafe}
                onClick={() => handleResolveConflict('merge')}
                className={`w-full py-3 px-4 rounded-xl text-white font-bold text-xs uppercase tracking-wider transition-colors text-left flex items-center justify-between disabled:opacity-40 disabled:cursor-not-allowed ${
                  isDark
                    ? 'bg-emerald-600/85 hover:bg-emerald-500/90 border border-emerald-400/40'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                <span>
                  3. Mesclar dados (
                  {activeConflict.mergeAssessment.isSafe
                    ? `${activeConflict.mergeAssessment.mergedTools.length} itens`
                    : 'Indisponível — edição no mesmo ID'}
                  )
                </span>
                <i className="fa-solid fa-code-merge" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmação de restauração manual quando dados já coincidem */}
      {pendingManualRestore && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4">
          <div
            className={`absolute inset-0 backdrop-blur-md ${isDark ? 'bg-black/70' : 'bg-black/45'}`}
            onClick={() => setPendingManualRestore(null)}
          />
          <div
            className={`relative backdrop-blur-xl w-full max-w-md rounded-3xl p-8 fade-in ${
              isDark
                ? 'bg-[#0d1420]/95 shadow-[0_24px_60px_rgba(0,0,0,0.65)] border border-white/15'
                : 'glass-effect bg-white shadow-2xl border border-black/10'
            }`}
          >
            <h3 className={`text-lg font-black uppercase tracking-tight mb-2 ${isDark ? 'text-white' : 'text-black'}`}>
              Confirmar Restauração do Drive
            </h3>
            <p className={`text-sm mb-5 ${isDark ? 'text-slate-300' : 'text-black/75'}`}>
              Um snapshot local de segurança será salvo antes de aplicar os{' '}
              <strong className={isDark ? 'text-white' : ''}>
                {pendingManualRestore.remoteTools.length}
              </strong>{' '}
              itens do arquivo{' '}
              <code className={isDark ? 'font-mono text-teal-200' : ''}>
                {OFFICIAL_BACKUP_FILENAME}
              </code>
              .
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setPendingManualRestore(null)}
                className={`flex-1 py-3 rounded-xl font-bold text-xs uppercase tracking-wider transition-colors ${
                  isDark
                    ? 'bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-slate-200'
                    : 'bg-black/5 hover:bg-black/10 text-black'
                }`}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmPendingRestore}
                className={`flex-1 py-3 rounded-xl text-white font-bold text-xs uppercase tracking-wider transition-colors ${
                  isDark
                    ? 'bg-purple-600/80 hover:bg-purple-500/90 border border-purple-400/40'
                    : 'bg-purple-700 hover:bg-purple-800'
                }`}
              >
                Restaurar
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default DriveBackupSection;
