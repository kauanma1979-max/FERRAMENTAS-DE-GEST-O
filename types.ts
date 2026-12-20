
export interface ManagementTool {
  id: string;
  name: string;
  url: string;
  icon: string;
  image?: string; // Base64 string for uploaded images
  color: string;
  category?: string; // Optional folder/category name for organization
}

export type ToastType = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: string;
  message: string;
  type: ToastType;
}

export interface GoogleUserInfo {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export interface DriveFileMetadata {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime?: string;
  modifiedTime?: string;
  md5Checksum?: string;
  parents?: string[];
  trashed?: boolean;
}

export interface DriveAuditFileDetail {
  metadata: DriveFileMetadata;
  sizeBytes: number;
  sha256: string;
  jsonValid: boolean;
  jsonError?: string;
  detectedFormat: 'tools_array' | 'versioned_backup' | 'other_json' | 'invalid';
  toolCount: number | null;
}

export interface SelectedDriveFile {
  id: string;
  name: string;
  mimeType?: string;
}

export type CollisionCheckStatus =
  | 'verified_clear'
  | 'collision_detected'
  | 'duplicate_official'
  | 'scope_limited';

export type DriveAuditStatus =
  | 'ready_to_rename'
  | 'already_migrated'
  | 'collision'
  | 'duplicate_official'
  | 'ambiguous_duplicates'
  | 'invalid_json'
  | 'not_found'
  | 'error';

export interface DriveAuditReport {
  auditedAt: string;
  officialTargetName: string;
  discoveryMethod: string;
  status: DriveAuditStatus;
  summary: string;
  collisionCheckStatus: CollisionCheckStatus;
  allVisibleFiles: DriveFileMetadata[];
  officialMatches: DriveFileMetadata[];
  legacyCandidates: DriveFileMetadata[];
  inspectedTarget: DriveAuditFileDetail | null;
  requiresHumanDecision: boolean;
  errorCode?: 'TOKEN_EXPIRED' | 'PERMISSION_DENIED' | 'OFFLINE' | 'NOT_FOUND' | 'UNKNOWN';
}

export interface DriveRenameReport {
  executedAt: string;
  success: boolean;
  fileId: string;
  previousName: string;
  newName: string;
  observedNameAfterPatch: string;
  fileIdPreserved: boolean;
  nameMatchesOfficial: boolean;
  preSha256: string;
  postSha256: string;
  sha256Match: boolean;
  preSizeBytes: number;
  postSizeBytes: number;
  sizeMatch: boolean;
  errorMessage?: string;
}

export interface VersionedBackupPayload {
  schemaVersion: number;
  app: string;
  installationId: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  dataSha256: string;
  tools: ManagementTool[];
  [extraKey: string]: unknown;
}

export interface LocalBackupSnapshot {
  id: string;
  savedAt: string;
  reason: string;
  dataSha256: string;
  tools: ManagementTool[];
}

export interface DriveSyncMetadata {
  installationId: string;
  officialFileId: string | null;
  officialFileName: string;
  localRevision: number;
  lastSyncedRevision: number;
  lastSyncedDataSha256: string | null;
  lastSyncedRawFileSha256: string | null;
  lastSyncedAt: string | null;
  lastRemoteModifiedTime: string | null;
  remoteCreatedAt: string | null;
  hasPendingChangesHint?: boolean;
  storageFallbackActive?: boolean;
}

export type AutomationStatus =
  | 'waiting_auth'
  | 'needs_file_link'
  | 'idle_synced'
  | 'pending_changes'
  | 'syncing'
  | 'conflict'
  | 'paused_token_expired'
  | 'paused_offline'
  | 'error';

export interface MergeAssessment {
  isSafe: boolean;
  reason: string;
  mergedTools: ManagementTool[];
  conflictingToolIds: string[];
  addedFromRemoteCount: number;
  keptFromLocalCount: number;
}

export interface DriveConflictInfo {
  detectedAt: string;
  source: 'startup' | 'pre_upload' | 'manual_restore';
  reason: string;
  localTools: ManagementTool[];
  localDataSha256: string;
  remoteTools: ManagementTool[];
  remoteDataSha256: string;
  remoteRawSha256: string;
  remoteModifiedTime?: string;
  remoteUpdatedAt?: string;
  remoteExtraFields: Record<string, unknown>;
  remoteCreatedAt?: string;
  mergeAssessment: MergeAssessment;
}

export interface SyncOperationResult {
  status: 'synced' | 'no_changes' | 'skipped_locked' | 'conflict' | 'error';
  message: string;
  timestamp: string;
  fileId?: string;
  dataSha256?: string;
  rawFileSha256?: string;
  syncedRevision?: number;
  editedDuringUpload?: boolean;
  conflict?: DriveConflictInfo;
  errorCode?: 'TOKEN_EXPIRED' | 'PERMISSION_DENIED' | 'OFFLINE' | 'NOT_FOUND' | 'UNKNOWN';
}

export interface StartupCheckResult {
  action:
    | 'auto_restored'
    | 'already_in_sync'
    | 'local_ahead'
    | 'conflict'
    | 'remote_empty_preserved_local'
    | 'error';
  message: string;
  restoredTools?: ManagementTool[];
  remoteDataSha256?: string;
  remoteRawSha256?: string;
  remoteModifiedTime?: string;
  remoteCreatedAt?: string;
  remoteExtraFields?: Record<string, unknown>;
  conflict?: DriveConflictInfo;
  errorCode?: 'TOKEN_EXPIRED' | 'PERMISSION_DENIED' | 'OFFLINE' | 'NOT_FOUND' | 'UNKNOWN';
}


