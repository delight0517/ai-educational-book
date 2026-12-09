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

const RELEASES_API = 'https://api.github.com/repos/delight0517/ai-educational-book/releases';
const CHECK_INTERVAL_MS = 60 * 60 * 1000;
export const AUTO_UPDATE_STORAGE_KEY = 'aieb-auto-update-enabled-v1';
const DISMISSED_VERSION_STORAGE_KEY = 'aieb-dismissed-update-version-v1';
const AUTO_ATTEMPTED_VERSION_STORAGE_KEY = 'aieb-auto-attempted-version-v1';

const AUTO_UPDATE_EVENT = 'aieb-auto-update-preference-changed';
const AUTO_RETRY_MS = 60 * 60 * 1000;
const canAutoRestart = () => !/^\/writer(?:\/|$)/.test(window.location.pathname);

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

const listenToAutoUpdatePreference = (update: () => void) => {
  const onStorage = (event: StorageEvent) => {
    if (event.key === AUTO_UPDATE_STORAGE_KEY || event.key === null) update();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(AUTO_UPDATE_EVENT, update);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(AUTO_UPDATE_EVENT, update);
  };
};

const storeAutoUpdatePreference = (enabled: boolean) => {
  writeStorageItem(AUTO_UPDATE_STORAGE_KEY, String(enabled));
  window.dispatchEvent(new Event(AUTO_UPDATE_EVENT));
};

export function AutoUpdatePreference() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const sync = () => setEnabled(readStorageItem(AUTO_UPDATE_STORAGE_KEY) === 'true');
    sync();
    return listenToAutoUpdatePreference(sync);
  }, []);
  return (
    <label className='flex items-center gap-2 text-xs'>
      <input
        type='checkbox'
        checked={enabled}
        onChange={(event) => storeAutoUpdatePreference(event.target.checked)}
      />
      자동 업데이트 사용
    </label>
  );
}

const rememberAutomaticAttempt = (version: string) =>
  writeStorageItem(AUTO_ATTEMPTED_VERSION_STORAGE_KEY, JSON.stringify({ version, at: Date.now() }));

const recentlyAttempted = (version: string) => {
  try {
    const attempt = JSON.parse(readStorageItem(AUTO_ATTEMPTED_VERSION_STORAGE_KEY) ?? 'null');
    return attempt?.version === version && Date.now() - attempt.at < AUTO_RETRY_MS;
  } catch {
    return false;
  }
};

function reportReleaseCheckFailure(code: string, httpStatus?: number) {
  if (!isWindowsTauriApp()) return;
  void import('@tauri-apps/api/core')
    .then(({ invoke }) => invoke('aieb_report_update_check_failure', { code, httpStatus }))
    .catch(() => undefined);
}

export default function UpdateFloatingBadge() {
  const [updateInfo, setUpdateInfo] = useState<ReleaseInfo | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isDismissed, setIsDismissed] = useState(false);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [isExpanded, setIsExpanded] = useState(true);
  const [isInstalling, setIsInstalling] = useState(false);
  const [autoUpdateEnabled, setAutoUpdateEnabled] = useState<boolean>(
    () => readStorageItem(AUTO_UPDATE_STORAGE_KEY) === 'true',
  );
  useEffect(
    () => listenToAutoUpdatePreference(() => {
      setAutoUpdateEnabled(readStorageItem(AUTO_UPDATE_STORAGE_KEY) === 'true');
    }),
    [],
  );
  const installInFlight = useRef(false);
  const autoTriggeredVersionRef = useRef<string | null>(null);
  const manualUpdateInFlightRef = useRef(false);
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
      if (installInFlight.current) return;
      if (!isWindowsTauriApp()) {
        if (!isTauriAppPlatform() && !options?.silent) window.location.reload();
        return;
      }
      if (!info.downloadUrl) return;
      installInFlight.current = true;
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
        if (!options?.preserveStatus && !options?.silent) {
          setStatusMessage(resultMsg || '업데이트 설치 후 앱을 재시작합니다...');
        }
      } catch (error) {
        options?.onStatus?.('error');
        const msg = error instanceof Error ? error.message : String(error);
        installInFlight.current = false;
        autoTriggeredVersionRef.current = null;
        if (options?.silent) {
          console.warn('[UpdateFloatingBadge] Silent background auto-update failed:', msg);
          // Keep automatic updates retryable. A failed attempt must not be
          // remembered as a completed attempt for this release.
          if (recentlyAttempted(info.version)) {
            removeStorageItem(AUTO_ATTEMPTED_VERSION_STORAGE_KEY);
          }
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
    [clearFadeTimers],
  );

  const toggleAutoUpdate = (next: boolean) => {
    setAutoUpdateEnabled(next);
    storeAutoUpdatePreference(next);

    if (next) {
      if (
        canAutoRestart() &&
        updateInfo?.downloadUrl &&
        isWindowsTauriApp() &&
        autoTriggeredVersionRef.current !== updateInfo.version
      ) {
        autoTriggeredVersionRef.current = updateInfo.version;
        rememberAutomaticAttempt(updateInfo.version);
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
        if (!response.ok) {
          reportReleaseCheckFailure('http-error', response.status);
          return undefined;
        }

        const releases = (await response.json()) as GitHubRelease[];
        const currentVersion = semver.valid(getAppVersion());
        if (!Array.isArray(releases) || !currentVersion) return undefined;

        const isNativeApp = isWindowsTauriApp();
        const latest = releases
          .filter((release) => {
            if (release.draft || release.prerelease || !release.tag_name?.startsWith('unified-')) return false;
            const version = semver.valid(release.tag_name.slice('unified-'.length));
            if (!version || semver.prerelease(version) || !semver.gt(version, currentVersion)) return false;
            if (!isNativeApp) return true;
            const assets = Array.isArray(release.assets) ? release.assets : [];
            const hasSetup = assets.some((asset) =>
              asset.name?.toLowerCase() === 'ai-educational-book-setup.exe' && asset.browser_download_url);
            return hasSetup && assets.some((asset) => asset.name?.toLowerCase() === 'sha256sums.txt');
          })
          .sort((a, b) => semver.rcompare(a.tag_name!.slice(8), b.tag_name!.slice(8)))[0];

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

        if (!manual && autoUpdateEnabled && isWindowsTauriApp() && canAutoRestart()) {
          setIsDismissed(true);
          const alreadyAttempted = recentlyAttempted(version);
          if (
            nextInfo.downloadUrl &&
            isTauriAppPlatform() &&
            autoTriggeredVersionRef.current !== version &&
            !alreadyAttempted
          ) {
            autoTriggeredVersionRef.current = version;
            rememberAutomaticAttempt(version);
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
        reportReleaseCheckFailure(error instanceof SyntaxError ? 'invalid-manifest' : 'network-error');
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
      className={`fixed top-14 right-4 z-[999] max-w-[min(23rem,calc(100vw-2rem))] rounded-xl border border-sky-400/30 bg-[#081826]/95 text-sky-100 shadow-xl backdrop-blur-md transition-all duration-500 ease-out ${
        isFadingOut ? 'opacity-0 -translate-y-1 pointer-events-none' : 'opacity-100 translate-y-0'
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
                <button
                  type='button'
                  disabled={isInstalling}
                  onClick={() => void installInAppUpdate(updateInfo)}
                  className='rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60'
                >
                  {isInstalling ? '업데이트 설치 중...' : '⚡ 앱 내부에서 업데이트'}
                </button>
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
