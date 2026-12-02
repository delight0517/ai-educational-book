'use client';

import { useCallback, useEffect, useState } from 'react';
import semver from 'semver';
import { getAppVersion } from '@/utils/version';
import { isTauriAppPlatform } from '@/services/environment';

export interface ReleaseInfo {
  version: string;
  tagName: string;
  publishedAt: string;
  releaseUrl: string;
  bodyNotes?: string;
}

const RELEASES_API = 'https://api.github.com/repos/delight0517/ai-educational-book/releases';
const CHECK_INTERVAL_MS = 60 * 60 * 1000;

type GitHubRelease = {
  draft?: boolean;
  prerelease?: boolean;
  tag_name?: string;
  published_at?: string;
  body?: string;
};

export default function UpdateFloatingBadge() {
  const [updateInfo, setUpdateInfo] = useState<ReleaseInfo | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isDismissed, setIsDismissed] = useState(false);

  const checkForUpdates = useCallback(async () => {
    try {
      const response = await fetch(RELEASES_API, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!response.ok) return;

      const releases = (await response.json()) as GitHubRelease[];
      const currentVersion = semver.valid(getAppVersion());
      if (!Array.isArray(releases) || !currentVersion) return;

      const latest = releases.find((release) => {
        if (release.draft || release.prerelease || !release.tag_name) return false;
        const version = semver.valid(release.tag_name.replace(/^(unified-|v)/, ''));
        return Boolean(version && semver.gt(version, currentVersion));
      });

      if (!latest?.tag_name) {
        setUpdateInfo(null);
        return;
      }

      const version = semver.valid(latest.tag_name.replace(/^(unified-|v)/, ''));
      if (!version) return;

      setUpdateInfo({
        version,
        tagName: latest.tag_name,
        publishedAt: latest.published_at ?? '',
        releaseUrl: `https://github.com/delight0517/ai-educational-book/releases/tag/${encodeURIComponent(latest.tag_name)}`,
        bodyNotes: latest.body?.trim() || undefined,
      });
    } catch (error) {
      console.warn('[UpdateFloatingBadge] Check update failed:', error);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void checkForUpdates(), 3000);
    const interval = setInterval(() => void checkForUpdates(), CHECK_INTERVAL_MS);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [checkForUpdates]);

  const openReleasePage = async () => {
    if (!updateInfo) return;
    try {
      if (isTauriAppPlatform()) {
        const { openUrl } = await import('@tauri-apps/plugin-opener');
        await openUrl(updateInfo.releaseUrl);
      } else {
        window.open(updateInfo.releaseUrl, '_blank', 'noopener,noreferrer');
      }
      setStatusMessage(
        '공식 릴리스 페이지를 열었습니다. 설치 파일과 체크섬을 확인한 뒤 직접 설치해 주세요.',
      );
    } catch (error) {
      console.error('[UpdateFloatingBadge] Could not open release page:', error);
      setStatusMessage('공식 릴리스 페이지를 열지 못했습니다.');
    }
  };

  if (!updateInfo || isDismissed) return null;

  return (
    <div
      role='region'
      aria-label='소프트웨어 업데이트 알림'
      className='fixed bottom-6 right-6 z-[999] max-w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-sky-400/30 bg-[#081826]/95 p-4 text-sky-100 shadow-xl'
    >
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
            <p role='status' className='mt-2 text-xs'>
              {statusMessage}
            </p>
          )}
        </div>
        <button
          type='button'
          onClick={() => setIsDismissed(true)}
          aria-label='업데이트 알림 닫기'
          className='rounded p-1 text-sky-300 hover:bg-sky-900/60'
        >
          닫기
        </button>
      </div>
      <button
        type='button'
        onClick={() => void openReleasePage()}
        className='mt-3 rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400'
      >
        공식 릴리스 페이지 열기
      </button>
    </div>
  );
}
