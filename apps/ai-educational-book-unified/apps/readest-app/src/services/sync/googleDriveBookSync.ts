import { buildGoogleDriveProvider } from './providers/gdrive/buildGoogleDriveProvider';
import {
  runGoogleDriveConnect,
  runGoogleDriveDisconnect,
} from './providers/gdrive/googleDriveConnect';
import { createDriveTokenPersistence } from './providers/gdrive/driveTokenStore';
import type { BookWorkspace, BookDocument } from '@/services/bookDocuments';
import { saveBookWorkspace } from '@/services/bookDocuments';
import { exportClaudeInbox } from '@/services/claudeInbox';

const REMOTE_WORKSPACE_PATH = '/AI-Educational-Book/manuscripts_workspace.json';
const GDRIVE_AUTOSYNC_KEY = 'aieb_gdrive_autosync_v1';
const GDRIVE_LAST_SYNC_KEY = 'aieb_gdrive_last_sync_v1';
const GDRIVE_CACHED_ACCOUNT_KEY = 'aieb_gdrive_account_label_v1';
const CLAUDE_INBOX_EXPORTED_KEY = 'aieb_claude_inbox_exported_v1';

// A failed #claude copy must never fail the manuscript sync itself.
const syncClaudeInbox = async (
  provider: Parameters<typeof exportClaudeInbox>[0],
  workspace: BookWorkspace,
): Promise<void> => {
  if (typeof window === 'undefined') return;
  try {
    const exported = JSON.parse(localStorage.getItem(CLAUDE_INBOX_EXPORTED_KEY) || '{}');
    const next = await exportClaudeInbox(provider, workspace, exported);
    localStorage.setItem(CLAUDE_INBOX_EXPORTED_KEY, JSON.stringify(next));
  } catch (e) {
    console.warn('Could not copy #claude notes to Google Drive:', e);
  }
};

export interface GoogleDriveSyncStatus {
  connected: boolean;
  accountLabel: string | null;
  lastSyncedAt: string | null;
  autoSyncEnabled: boolean;
}

export interface SyncResult {
  success: boolean;
  workspace: BookWorkspace;
  pulledCount: number;
  pushedCount: number;
  syncedAt: string;
  message: string;
}

export const isGoogleDriveAutoSyncEnabled = (): boolean => {
  if (typeof window === 'undefined') return true;
  const val = localStorage.getItem(GDRIVE_AUTOSYNC_KEY);
  return val === null ? true : val === 'true';
};

export const setGoogleDriveAutoSyncEnabled = (enabled: boolean): void => {
  if (typeof window !== 'undefined') {
    localStorage.setItem(GDRIVE_AUTOSYNC_KEY, String(enabled));
  }
};

export const getLastSyncTime = (): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(GDRIVE_LAST_SYNC_KEY);
};

export const getGoogleDriveSyncStatus = async (): Promise<GoogleDriveSyncStatus> => {
  const autoSyncEnabled = isGoogleDriveAutoSyncEnabled();
  const lastSyncedAt = getLastSyncTime();
  try {
    const persistence = await createDriveTokenPersistence();
    const tokenSet = await persistence?.load();
    if (tokenSet?.refreshToken) {
      const cachedAccount =
        typeof window !== 'undefined'
          ? localStorage.getItem(GDRIVE_CACHED_ACCOUNT_KEY)
          : null;
      return {
        connected: true,
        accountLabel: cachedAccount || '연결된 Google Drive 계정',
        lastSyncedAt,
        autoSyncEnabled,
      };
    }
  } catch (e) {
    console.warn('Failed to check Google Drive token persistence:', e);
  }
  return {
    connected: false,
    accountLabel: null,
    lastSyncedAt,
    autoSyncEnabled,
  };
};

export const connectGoogleDrive = async (): Promise<{ accountLabel: string | null }> => {
  const res = await runGoogleDriveConnect();
  if (res.accountLabel && typeof window !== 'undefined') {
    localStorage.setItem(GDRIVE_CACHED_ACCOUNT_KEY, res.accountLabel);
  }
  return res;
};

export const disconnectGoogleDrive = async (): Promise<void> => {
  await runGoogleDriveDisconnect();
  if (typeof window !== 'undefined') {
    localStorage.removeItem(GDRIVE_CACHED_ACCOUNT_KEY);
  }
};

/**
 * Bidirectional Smart Merge of BookWorkspaces across devices/locations (Home ↔ Office).
 * - Documents modified more recently on cloud are downloaded (pulled).
 * - Documents modified more recently locally are uploaded (pushed).
 * - New documents created anywhere are preserved and synchronized.
 */
export const syncBookWorkspaceWithGoogleDrive = async (
  localWorkspace: BookWorkspace,
): Promise<SyncResult> => {
  const provider = await buildGoogleDriveProvider();
  if (!provider) {
    throw new Error('Google Drive 클라우드 서비스에 연결되어 있지 않거나 인증이 필요합니다.');
  }

  let remoteText: string | null = null;
  try {
    remoteText = await provider.readText(REMOTE_WORKSPACE_PATH);
  } catch (e) {
    console.warn('Could not read existing remote workspace (may be first sync):', e);
  }

  const syncedAt = new Date().toLocaleString('ko-KR', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  if (!remoteText) {
    // Remote does not exist yet: upload current local workspace as initial seed
    await provider.writeText(
      REMOTE_WORKSPACE_PATH,
      JSON.stringify(localWorkspace, null, 2),
      'application/json',
    );
    await syncClaudeInbox(provider, localWorkspace);
    if (typeof window !== 'undefined') {
      localStorage.setItem(GDRIVE_LAST_SYNC_KEY, syncedAt);
    }
    return {
      success: true,
      workspace: localWorkspace,
      pulledCount: 0,
      pushedCount: localWorkspace.documents.length,
      syncedAt,
      message: `구글 드라이브에 최초 ${localWorkspace.documents.length}개 원고를 클라우드에 백업 및 연동했습니다.`,
    };
  }

  // Parse remote workspace and merge bidirectionally
  let remoteWorkspace: BookWorkspace;
  try {
    remoteWorkspace = JSON.parse(remoteText) as BookWorkspace;
  } catch {
    throw new Error('클라우드에 저장된 원고 데이터가 손상되었습니다.');
  }

  const docMap = new Map<string, BookDocument>();
  let pulledCount = 0;
  let pushedCount = 0;

  // 1. Index all local documents
  for (const doc of localWorkspace.documents) {
    docMap.set(doc.id, doc);
  }

  // 2. Merge remote documents
  for (const remoteDoc of remoteWorkspace.documents || []) {
    const localDoc = docMap.get(remoteDoc.id);
    if (!localDoc) {
      // Document created on another device (e.g. at the office)!
      docMap.set(remoteDoc.id, remoteDoc);
      pulledCount++;
    } else {
      const localTime = new Date(localDoc.updatedAt || localDoc.createdAt || 0).getTime();
      const remoteTime = new Date(remoteDoc.updatedAt || remoteDoc.createdAt || 0).getTime();

      if (remoteTime > localTime) {
        // Remote was updated more recently on the other device!
        docMap.set(remoteDoc.id, remoteDoc);
        pulledCount++;
      } else if (localTime > remoteTime) {
        // Local was updated more recently here
        pushedCount++;
      }
    }
  }

  // Check for local new documents not in remote
  const remoteIds = new Set((remoteWorkspace.documents || []).map((d) => d.id));
  for (const localDoc of localWorkspace.documents) {
    if (!remoteIds.has(localDoc.id)) {
      pushedCount++;
    }
  }

  // Active document selection: keep local activeId if valid in merged docs, else remote
  const mergedDocuments = Array.from(docMap.values());
  const activeId =
    mergedDocuments.some((d) => d.id === localWorkspace.activeId)
      ? localWorkspace.activeId
      : remoteWorkspace.activeId || mergedDocuments[0]?.id || '';

  const mergedWorkspace: BookWorkspace = {
    activeId,
    documents: mergedDocuments,
  };

  // 3. Write merged workspace back to Google Drive
  await provider.writeText(
    REMOTE_WORKSPACE_PATH,
    JSON.stringify(mergedWorkspace, null, 2),
    'application/json',
  );

  // 4. Save merged workspace to local IndexedDB
  await saveBookWorkspace(mergedWorkspace);
  await syncClaudeInbox(provider, mergedWorkspace);

  if (typeof window !== 'undefined') {
    localStorage.setItem(GDRIVE_LAST_SYNC_KEY, syncedAt);
  }

  const message =
    pulledCount > 0 || pushedCount > 0
      ? `구글 드라이브 동기화 완료: ${pulledCount}개 원고 최신 반영(다운로드), ${pushedCount}개 원고 클라우드 업데이트(업로드)`
      : `모든 원고가 이미 구글 드라이브와 완전히 최신 상태로 일치합니다.`;

  return {
    success: true,
    workspace: mergedWorkspace,
    pulledCount,
    pushedCount,
    syncedAt,
    message,
  };
};

