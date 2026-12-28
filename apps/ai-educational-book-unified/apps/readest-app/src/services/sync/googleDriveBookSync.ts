import { buildGoogleDriveProvider } from './providers/gdrive/buildGoogleDriveProvider';
import {
  runGoogleDriveConnect,
  runGoogleDriveDisconnect,
} from './providers/gdrive/googleDriveConnect';
import { createDriveTokenPersistence } from './providers/gdrive/driveTokenStore';
import { hasValidWebDriveToken } from './providers/gdrive/auth/webTokenStore';
import { isWebAppPlatform } from '@/services/environment';
import type { BookWorkspace } from '@/services/bookDocuments';
import { clearBookSyncCache, syncBookDocuments } from './bookWorkspaceSync';
import { exportClaudeInbox } from '@/services/claudeInbox';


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
  if (isWebAppPlatform()) {
    const connected = hasValidWebDriveToken();
    return { connected, accountLabel: connected ? 'Google Drive 웹 세션' : null, lastSyncedAt, autoSyncEnabled };
  }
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
  if (typeof window !== 'undefined') {
    clearBookSyncCache(localStorage.getItem(GDRIVE_CACHED_ACCOUNT_KEY) || 'default');
  }
  await runGoogleDriveDisconnect();
  if (typeof window !== 'undefined') {
    localStorage.removeItem(GDRIVE_CACHED_ACCOUNT_KEY);
  }
};

// Serialize manual and automatic sync within this application instance.
let syncQueue: Promise<unknown> = Promise.resolve();

export const syncBookWorkspaceWithGoogleDrive = (localWorkspace: BookWorkspace): Promise<SyncResult> => {
  const operation = syncQueue.catch(() => undefined).then(async () => {
    const provider = await buildGoogleDriveProvider();
    if (!provider) throw new Error('Google Drive 클라우드 서비스에 연결되어 있지 않거나 인증이 필요합니다.');
    const account = typeof window !== 'undefined'
      ? localStorage.getItem(GDRIVE_CACHED_ACCOUNT_KEY) || 'default'
      : 'default';
    const result = await syncBookDocuments(provider, localWorkspace, account);
    await syncClaudeInbox(provider, result.workspace);
    const syncedAt = new Date().toLocaleString('ko-KR', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    if (typeof window !== 'undefined') localStorage.setItem(GDRIVE_LAST_SYNC_KEY, syncedAt);
    return {
      success: true, ...result, syncedAt,
      message: '원고 동기화 완료. 다운로드 ' + result.pulledCount + '개, 업로드 ' + result.pushedCount + '개',
    };
  });
  syncQueue = operation;
  return operation;
};
