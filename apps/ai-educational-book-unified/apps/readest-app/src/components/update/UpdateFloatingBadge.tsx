'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import semver from 'semver';
import { getAppVersion } from '@/utils/version';
import { isTauriAppPlatform } from '@/services/environment';
import { getOSPlatform } from '@/utils/misc';
import { eventDispatcher } from '@/utils/event';

export interface ReleaseInfo {
  version: string;
  tagName: string;
  publishedAt: string;
  downloadUrl?: string;
  bodyNotes?: string;
}

type UpdateProgressState = {
  downloadedBytes: number;
  totalBytes?: number | null;
  percent: number;
  stage: string;
};

const RELEASES_API = 'https://api.github.com/repos/delight0517/ai-educational-book/releases';
const CHECK_INTERVAL_MS = 60 * 60 * 1000;
const AUTO_UPDATE_STORAGE_KEY = 'aieb-auto-update-enabled-v1';
const DISMISSED_VERSION_STORAGE_KEY = 'aieb-dismissed-update-version-v1';
const AUTO_ATTEMPTED_VERSION_STORAGE_KEY = 'aieb-auto-attempted-version-v1';

const isWindowsTauriApp = () => isTauriAppPlatform() && getOSPlatform() === 'windows';

type GitHubReleaseAsset = {
  name?: string;
  browser_download_url?: string;
};

type GitHubRelease = {
  draft?: boolean;
  prerelease?: boolean;
  tag_name?: string;
  published_at?: string;
  body?: string;
  assets?: GitHubReleaseAsset[];
};

const readStorageItem = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeStorageItem = (key: string, value: string): void => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage failure
  }
};

const removeStorageItem = (key: string): void => {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore storage failure
  }
};

export default function UpdateFloatingBadge() {
  const [updateInfo, setUpdateInfo] = useState<ReleaseInfo | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isDismissed, setIsDismissed] = useState(false);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [isExpanded, setIsExpanded] = useState(true);
  const [isInstalling, setIsInstalling] = useState(false);
  const [isRestartPending, setIsRestartPending] = useState(false);
  const [hasInstallError, setHasInstallError] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<UpdateProgressState | null>(null);
  const [autoUpdateEnabled, setAutoUpdateEnabled] = useState<boolean>(
    () => readStorageItem(AUTO_UPDATE_STORAGE_KEY) === 'true',
  );
  const autoTriggeredVersionRef = useRef<string | null>(null);
  const manualUpdateInFlightRef = useRef(false);
  const cancelledUpdateRef = useRef(false);
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearFadeTimers = useCallback(() => {
    if (fadeTimerRef.current) {
      clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  const dismissBadge = useCallback(
    (version?: string) => {
      clearFadeTimers();
      if (version) {
        writeStorageItem(DISMISSED_VERSION_STORAGE_KEY, version);
      }
      setIsFadingOut(false);
      setIsDismissed(true);
    },
    [clearFadeTimers],
  );

  const scheduleConfirmFadeOut = useCallback(
    (delayMs = 2200) => {
      clearFadeTimers();
      setIsFadingOut(false);
      fadeTimerRef.current = setTimeout(() => {
        setIsFadingOut(true);
        dismissTimerRef.current = setTimeout(() => {
          setIsDismissed(true);
        }, 500);
      }, delayMs);
    },
    [clearFadeTimers],
  );

  useEffect(() => {
    return () => {
      clearFadeTimers();
    };
  }, [clearFadeTimers]);

  const installInAppUpdate = useCallback(
    async (
      info: ReleaseInfo,
      options?: {
        preserveStatus?: boolean;
        silent?: boolean;
        onStatus?: (status: string, version?: string) => void;
      },
    ) => {
      if (isInstalling) return;
      if (!isWindowsTauriApp()) {
        if (!isTauriAppPlatform() && !options?.silent) window.location.reload();
        return;
      }
      if (!info.downloadUrl) return;
      if (typeof document !== 'undefined' && document.body?.dataset?.['aiebUpdateBlocked'] === 'true') {
        clearFadeTimers();
        setIsFadingOut(false);
        setIsDismissed(false);
        setStatusMessage('저장·업로드·인증 또는 채팅 진행 중에는 업데이트를 시작할 수 없습니다.');
        return;
      }
      cancelledUpdateRef.current = false;
      setHasInstallError(false);
      setIsRestartPending(false);
      setDownloadProgress(null);
      setIsInstalling(true);
      if (!options?.preserveStatus && !options?.silent) {
        setStatusMessage(`v${info.version} 업데이트를 앱 내부에서 다운로드·설치 중입니다...`);
      }
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const resultMsg = await invoke<string>('aieb_install_release_update', {
          downloadUrl: info.downloadUrl,
          version: info.version,
          tagName: info.tagName,
        });
        if (cancelledUpdateRef.current) return;
        setIsRestartPending(true);
        setDownloadProgress(null);
        setIsInstalling(false);
        if (!options?.preserveStatus && !options?.silent) {
          setStatusMessage(resultMsg || '업데이트 설치가 완료되었습니다. 재시작하거나 나중에 재시작할 수 있습니다.');
        }
      } catch (error) {
        if (cancelledUpdateRef.current) return;
        setHasInstallError(true);
        setDownloadProgress(null);
        options?.onStatus?.('error');
        const msg = error instanceof Error ? error.message : String(error);
        if (options?.silent) {
          console.warn('[UpdateFloatingBadge] Silent background auto-update failed:', msg);
          // Keep automatic updates retryable. A failed attempt must not be
          // remembered as a completed attempt for this release.
          if (readStorageItem(AUTO_ATTEMPTED_VERSION_STORAGE_KEY) === info.version) {
            removeStorageItem(AUTO_ATTEMPTED_VERSION_STORAGE_KEY);
          }
          autoTriggeredVersionRef.current = null;
          setIsDismissed(false);
          setStatusMessage(`자동 업데이트 실패: ${msg} 다음 업데이트 확인 때 다시 시도합니다.`);
        } else {
          clearFadeTimers();
          setIsFadingOut(false);
          setIsDismissed(false);
          setStatusMessage(`내부 업데이트 실패: ${msg}`);
        }
        setIsInstalling(false);
      }
    },
    [clearFadeTimers, isInstalling],
  );

  const handleCancelUpdate = useCallback(() => {
    cancelledUpdateRef.current = true;
    setIsInstalling(false);
    setIsRestartPending(false);
    setDownloadProgress(null);
    clearFadeTimers();
    setIsFadingOut(false);
    setStatusMessage('업데이트가 취소되었습니다. 현재 버전을 계속 사용할 수 있습니다.');
    if (isWindowsTauriApp()) {
      void import('@tauri-apps/api/core')
        .then(({ invoke }) => invoke('aieb_cancel_release_update'))
        .catch(() => {});
    }
  }, [clearFadeTimers]);

  const handleRestartLater = useCallback(() => {
    clearFadeTimers();
    setIsRestartPending(false);
    setIsFadingOut(false);
    setStatusMessage('나중에 재시작을 선택했습니다. 현재 작업은 유지됩니다.');
    if (updateInfo?.version) {
      dismissBadge(updateInfo.version);
    } else {
      setIsDismissed(true);
    }
  }, [clearFadeTimers, dismissBadge, updateInfo?.version]);

  const handleRollback = useCallback(async () => {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const rollbackMsg = await invoke<string>('aieb_rollback_release_update');
      setHasInstallError(false);
      setIsRestartPending(false);
      setStatusMessage(rollbackMsg || '이전 안정 버전으로 복구되었습니다.');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setStatusMessage(`복구 안내: 설치 폴더의 recovery/install-rollback 백업에서 이전 버전을 복원할 수 있습니다. (${msg})`);
    }
  }, []);

  const toggleAutoUpdate = (next: boolean) => {
    setAutoUpdateEnabled(next);
    writeStorageItem(AUTO_UPDATE_STORAGE_KEY, next ? 'true' : 'false');

    if (next) {
      if (
        updateInfo?.downloadUrl &&
        isWindowsTauriApp() &&
        autoTriggeredVersionRef.current !== updateInfo.version
      ) {
        autoTriggeredVersionRef.current = updateInfo.version;
        writeStorageItem(AUTO_ATTEMPTED_VERSION_STORAGE_KEY, updateInfo.version);
        setStatusMessage(
          `✅ 자동 업데이트가 설정되었습니다. 앞으로 새 버전이 나오면 창을 띄우지 않고 자동으로 업데이트합니다. 지금 v${updateInfo.version} 업데이트를 시작합니다...`,
        );
        void installInAppUpdate(updateInfo, { preserveStatus: true });
        scheduleConfirmFadeOut(2200);
      } else {
        setStatusMessage(
          '✅ 자동 업데이트가 설정되었습니다. 앞으로 새 버전이 올라오면 창을 띄우지 않고 자동으로 업데이트합니다.',
        );
        scheduleConfirmFadeOut(2200);
      }
    } else {
      clearFadeTimers();
      setIsFadingOut(false);
      setStatusMessage('자동 업데이트를 껐습니다. 필요할 때 직접 업데이트할 수 있습니다.');
    }
  };

  const checkForUpdates = useCallback(
    async (manual = false): Promise<ReleaseInfo | null | undefined> => {
      try {
        const response = await fetch(RELEASES_API, {
          headers: { Accept: 'application/vnd.github+json' },
        });
        if (!response.ok) return undefined;

        const releases = (await response.json()) as GitHubRelease[];
        const currentVersion = semver.valid(getAppVersion());
        if (!Array.isArray(releases) || !currentVersion) return undefined;

        const latest = releases.find((release) => {
          if (release.draft || release.prerelease || !release.tag_name) return false;
          const version = semver.valid(release.tag_name.replace(/^(unified-|v)/, ''));
          return Boolean(version && semver.gt(version, currentVersion));
        });

        if (!latest?.tag_name) {
          setUpdateInfo(null);
          return null;
        }

        const version = semver.valid(latest.tag_name.replace(/^(unified-|v)/, ''));
        if (!version) return undefined;

        const assets = Array.isArray(latest.assets) ? latest.assets : [];
        const setupAsset = assets.find(
          (asset) => String(asset.name || '').toLowerCase() === 'ai-educational-book-setup.exe',
        );
        const hasChecksumManifest = assets.some(
          (asset) => String(asset.name || '').toLowerCase() === 'sha256sums.txt',
        );
        const isNativeApp = isWindowsTauriApp();
        if (isTauriAppPlatform() && !isNativeApp) {
          setUpdateInfo(null);
          return null;
        }

        // A Windows desktop update is available only as the verified single-file
        // installer. Never offer the raw ZIP as a browser download.
        if (isNativeApp && (!setupAsset?.browser_download_url || !hasChecksumManifest)) {
          setUpdateInfo(null);
          return undefined;
        }

        const nextInfo: ReleaseInfo = {
          version,
          tagName: latest.tag_name,
          publishedAt: latest.published_at ?? '',
          downloadUrl: isNativeApp ? setupAsset?.browser_download_url : undefined,
          bodyNotes: latest.body?.trim() || undefined,
        };
        setUpdateInfo(nextInfo);

        if (!manual && autoUpdateEnabled && isWindowsTauriApp()) {
          setIsDismissed(true);
          const alreadyAttempted = readStorageItem(AUTO_ATTEMPTED_VERSION_STORAGE_KEY) === version;
          if (
            nextInfo.downloadUrl &&
            isTauriAppPlatform() &&
            autoTriggeredVersionRef.current !== version &&
            !alreadyAttempted
          ) {
            autoTriggeredVersionRef.current = version;
            writeStorageItem(AUTO_ATTEMPTED_VERSION_STORAGE_KEY, version);
            void installInAppUpdate(nextInfo, { silent: true });
          }
        } else if (manual) {
          setIsDismissed(false);
          setIsExpanded(true);
        } else if (readStorageItem(DISMISSED_VERSION_STORAGE_KEY) === version) {
          setIsDismissed(true);
        }
        return nextInfo;
      } catch (error) {
        console.warn('[UpdateFloatingBadge] Check update failed:', error);
        return undefined;
      }
    },
    [autoUpdateEnabled, installInAppUpdate],
  );
  useEffect(() => {
    const handleManualUpdate = async (event: CustomEvent) => {
      const request = event.detail as
        | { onStatus?: (status: string, version?: string) => void }
        | undefined;
      if (manualUpdateInFlightRef.current) return;
      manualUpdateInFlightRef.current = true;
      try {
        request?.onStatus?.('checking');
        const info = await checkForUpdates(true);
        if (info === undefined) {
          request?.onStatus?.('error');
          return;
        }
        if (!info) {
          request?.onStatus?.('current');
          return;
        }
        request?.onStatus?.('installing', info.version);
        await installInAppUpdate(info, { onStatus: request?.onStatus });
      } finally {
        manualUpdateInFlightRef.current = false;
      }
    };

    eventDispatcher.on('aieb-check-for-updates', handleManualUpdate);
    return () => eventDispatcher.off('aieb-check-for-updates', handleManualUpdate);
  }, [checkForUpdates, installInAppUpdate]);

  useEffect(() => {
    if (!isWindowsTauriApp()) return;
    let unlisten: (() => void) | undefined;
    let active = true;
    void import('@tauri-apps/api/event')
      .then(({ listen }) =>
        listen<UpdateProgressState>('aieb-update-progress', (event) => {
          if (!active || cancelledUpdateRef.current) return;
          setDownloadProgress(event.payload);
        }),
      )
      .then((fn) => {
        if (!active) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => {
        // ignore listener registration failure outside Tauri runtime
      });
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void checkForUpdates(), 3000);
    const interval = setInterval(() => void checkForUpdates(), CHECK_INTERVAL_MS);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [checkForUpdates]);

  if (!updateInfo || isDismissed) return null;

  return (
    <div
      role='region'
      aria-label='소프트웨어 업데이트 알림'
      className={`fixed bottom-4 right-4 z-[999] max-w-[min(23rem,calc(100vw-2rem))] rounded-xl border border-sky-400/30 bg-[#081826]/95 text-sky-100 shadow-xl backdrop-blur-md transition-all duration-500 ease-out ${
        isFadingOut ? 'opacity-0 translate-y-1 pointer-events-none' : 'opacity-100 translate-y-0'
      }`}
    >
      {!isExpanded ? (
        <div className='flex items-center gap-1.5 px-3 py-1.5 text-xs'>
          <button
            type='button'
            onClick={() => setIsExpanded(true)}
            className='flex items-center gap-1.5 font-semibold text-sky-200 hover:text-white'
          >
            <span>🆕</span>
            <span>새 버전 v{updateInfo.version}</span>
            <span className='text-[10px] opacity-70'>▾</span>
          </button>
          <button
            type='button'
            onClick={() => dismissBadge(updateInfo.version)}
            aria-label='업데이트 알림 닫기'
            className='ml-1 rounded px-1.5 py-0.5 text-[11px] text-sky-300 hover:bg-sky-900/60'
          >
            ×
          </button>
        </div>
      ) : (
        <div className='p-3.5'>
          <div className='flex items-start justify-between gap-3'>
            <div className='min-w-0'>
              <p className='text-sm font-semibold'>새 버전 v{updateInfo.version}</p>
              <p className='mt-1 text-xs text-sky-200/80'>
                현재 v{getAppVersion()}
                {' · '}
                {updateInfo.publishedAt
                  ? new Date(updateInfo.publishedAt).toLocaleDateString()
                  : '공식 릴리스'}
              </p>
              {updateInfo.bodyNotes && (
                <p className='mt-2 line-clamp-3 whitespace-pre-line text-xs text-sky-100/80'>
                  {updateInfo.bodyNotes}
                </p>
              )}
              {statusMessage && (
                <p role='status' className='mt-2 text-xs text-emerald-300'>
                  {statusMessage}
                </p>
              )}
              {isInstalling && downloadProgress && (
                <div className='mt-2'>
                  <div className='flex items-center justify-between text-[11px] text-sky-200/90'>
                    <span>
                      {downloadProgress.stage === 'verifying'
                        ? '체크섬 검증 중...'
                        : downloadProgress.stage === 'checksum'
                          ? '릴리스 체크섬 확인 중...'
                          : '다운로드 중...'}
                    </span>
                    <span>
                      {downloadProgress.percent}%
                      {downloadProgress.totalBytes
                        ? ` (${(downloadProgress.downloadedBytes / (1024 * 1024)).toFixed(1)} / ${(downloadProgress.totalBytes / (1024 * 1024)).toFixed(1)} MB)`
                        : downloadProgress.downloadedBytes > 0
                          ? ` (${(downloadProgress.downloadedBytes / (1024 * 1024)).toFixed(1)} MB)`
                          : ''}
                    </span>
                  </div>
                  <div
                    role='progressbar'
                    aria-label='업데이트 다운로드 진행률'
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={downloadProgress.percent}
                    className='mt-1 h-1.5 w-full overflow-hidden rounded-full bg-sky-950/80'
                  >
                    <div
                      className='h-full rounded-full bg-emerald-400 transition-all duration-150'
                      style={{
                        width: `${Math.min(100, Math.max(0, downloadProgress.percent))}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
            <div className='flex items-center gap-1'>
              <button
                type='button'
                onClick={() => setIsExpanded(false)}
                aria-label='업데이트 알림 접기'
                className='rounded p-1 text-xs text-sky-300 hover:bg-sky-900/60'
              >
                접기
              </button>
              <button
                type='button'
                onClick={() => dismissBadge(updateInfo.version)}
                aria-label='업데이트 알림 닫기'
                className='rounded p-1 text-xs text-sky-300 hover:bg-sky-900/60'
              >
                닫기
              </button>
            </div>
          </div>

          {isWindowsTauriApp() && (
            <label className='mt-2.5 flex items-center gap-2 text-xs text-sky-200/90 cursor-pointer select-none'>
              <input
                type='checkbox'
                checked={autoUpdateEnabled}
                onChange={(e) => toggleAutoUpdate(e.target.checked)}
                className='checkbox checkbox-xs checkbox-info'
              />
              <span>새 버전 발견 시 앱 내에서 자동 업데이트</span>
            </label>
          )}

          <div className='mt-3 flex flex-wrap items-center gap-2'>
            {isWindowsTauriApp() ? (
              updateInfo.downloadUrl && (
                <>
                  <button
                    type='button'
                    disabled={isInstalling}
                    onClick={() => void installInAppUpdate(updateInfo)}
                    className='rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60'
                  >
                    {isInstalling ? '업데이트 설치 중...' : '⚡ 앱 내부에서 업데이트'}
                  </button>
                  {isInstalling && (
                    <button
                      type='button'
                      onClick={handleCancelUpdate}
                      className='rounded-lg border border-sky-400/40 px-2.5 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-900/60'
                    >
                      취소
                    </button>
                  )}
                  {isRestartPending && !isInstalling && (
                    <button
                      type='button'
                      onClick={handleRestartLater}
                      className='rounded-lg border border-emerald-400/40 px-2.5 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-900/40'
                    >
                      나중에 재시작
                    </button>
                  )}
                  {hasInstallError && !isInstalling && (
                    <button
                      type='button'
                      onClick={() => void handleRollback()}
                      className='rounded-lg border border-amber-400/40 px-2.5 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-900/40'
                    >
                      이전 버전으로 복구
                    </button>
                  )}
                </>
              )
            ) : (
              <button
                type='button'
                onClick={() => window.location.reload()}
                className='rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400'
              >
                웹 버전 새로고침
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
