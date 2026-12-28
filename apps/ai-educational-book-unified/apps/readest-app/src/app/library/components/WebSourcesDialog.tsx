'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { MdClose, MdLanguage } from 'react-icons/md';
import Dialog from '@/components/Dialog';
import { useEnv } from '@/context/EnvContext';
import { useTranslation } from '@/hooks/useTranslation';
import { useSettingsStore } from '@/store/settingsStore';
import { openWebBrowser, type WebBrowserPage } from '@/services/webBrowser/webBrowser';
import { getWebBrowserOptions } from '@/services/webBrowser/webBrowserOptions';
import {
  addWebSource,
  normalizeWebSourceUrl,
  removeWebSource,
} from '@/services/webBrowser/webSources';
import { navigateToReader } from '@/utils/nav';
import { openExternalUrl } from '@/utils/open';
import { isTauriAppPlatform } from '@/services/environment';
import { eventDispatcher } from '@/utils/event';
import type { WebSource } from '@/types/webSource';

const MILLIE_URL = 'https://www.millie.co.kr/';
const SELAH_URL = 'https://delight0517.github.io/selah-bible-meditation/?windowsShell=1';
const LIBRARY_OPEN_MODE_KEY = 'aieb:library-service-open-mode';

type LibraryServiceAction = {
  title: string;
  url: string;
  launchCommand: 'launch_millie_app' | 'launch_selah_app';
  installUrl: string;
  installLabel: string;
};

const getLibraryServiceAction = (id: string): LibraryServiceAction | null => {
  if (id === 'millie-library') {
    return {
      title: '밀리의 서재',
      url: MILLIE_URL,
      launchCommand: 'launch_millie_app',
      installUrl:
        'https://apps.microsoft.com/search?query=%EB%B0%80%EB%A6%AC%EC%9D%98%20%EC%84%9C%EC%9E%AC',
      installLabel: 'Microsoft Store에서 앱 찾기',
    };
  }
  if (id === 'selah-bible') {
    return {
      title: '셀라 성경',
      url: SELAH_URL,
      launchCommand: 'launch_selah_app',
      installUrl: SELAH_URL,
      installLabel: '셀라 웹 앱 설치 페이지',
    };
  }
  return null;
};

// Stable fallback: a fresh `[]` per render would be an unstable zustand
// snapshot and loop React until error #185 (seen on the first device run).
const DEFAULT_WEB_SOURCES: WebSource[] = [
  {
    id: 'millie-library',
    name: '밀리의 서재',
    url: MILLIE_URL,
  },
  {
    id: 'selah-bible',
    name: '셀라 성경 · 말씀 묵상',
    url: SELAH_URL,
  },
];
const NO_SOURCES: WebSource[] = DEFAULT_WEB_SOURCES;

interface WebSourcesDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onClip: (page: WebBrowserPage) => Promise<void>;
}

/**
 * Browse a URL or saved site, sign in, then clip the displayed page.
 * Downloads are imported by `useWebBrowserDownloads`. Tauri-only.
 */
const WebSourcesDialog: React.FC<WebSourcesDialogProps> = ({ isOpen, onClose, onClip }) => {
  const _ = useTranslation();
  const router = useRouter();
  const { envConfig, appService } = useEnv();
  const sources = useSettingsStore((s) => s.settings.webSources ?? NO_SOURCES);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [openMode, setOpenMode] = useState<'app' | 'browser'>('app');

  useEffect(() => {
    try {
      setOpenMode(localStorage.getItem(LIBRARY_OPEN_MODE_KEY) === 'browser' ? 'browser' : 'app');
    } catch {
      setOpenMode('app');
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setUrl('');
    setError(null);
    setOpening(false);
  }, [isOpen]);

  const changeOpenMode = (mode: 'app' | 'browser') => {
    setOpenMode(mode);
    try {
      localStorage.setItem(LIBRARY_OPEN_MODE_KEY, mode);
    } catch {
      // The current selection still applies for this dialog session.
    }
  };

  const persist = (next: WebSource[]) => {
    const { settings, setSettings, saveSettings } = useSettingsStore.getState();
    settings.webSources = next;
    setSettings(settings);
    saveSettings(envConfig, settings);
  };

  const handleAdd = () => {
    const normalized = normalizeWebSourceUrl(url);
    if (!normalized) {
      setError(_('Please enter a valid http(s) URL'));
      return;
    }
    setError(null);
    persist(addWebSource(sources, name, normalized));
    setName('');
    setUrl('');
  };

  const handleOpen = async (target: string) => {
    if (opening) return;
    const normalized = normalizeWebSourceUrl(target);
    if (!normalized) {
      setError(_('Please enter a valid http(s) URL'));
      return;
    }
    setError(null);
    setOpening(true);
    try {
      const result = await openWebBrowser(
        normalized,
        getWebBrowserOptions(_, !!appService?.isEink),
      );
      if (result.page) {
        await onClip(result.page);
        onClose();
      } else if (result.openBookHash) {
        onClose();
        navigateToReader(router, [result.openBookHash]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setOpening(false);
    }
  };

  const handleOpenService = async (service: LibraryServiceAction, forceBrowser = false) => {
    if (opening) return;
    setError(null);

    if (forceBrowser || openMode === 'browser' || !isTauriAppPlatform()) {
      openExternalUrl(service.url);
      onClose();
      return;
    }

    setOpening(true);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const launched = await invoke<boolean>(service.launchCommand);
      if (launched) {
        onClose();
        return;
      }

      openExternalUrl(service.url);
      eventDispatcher.dispatch('toast', {
        type: 'info',
        message: '설치된 앱을 찾지 못해 기본 브라우저에서 열었습니다.',
      });
      onClose();
    } catch (err) {
      console.warn(`Could not open ${service.title} app; using the system browser.`, err);
      openExternalUrl(service.url);
      eventDispatcher.dispatch('toast', {
        type: 'info',
        message: '앱을 열지 못해 기본 브라우저에서 열었습니다.',
      });
      onClose();
    } finally {
      setOpening(false);
    }
  };

  const handleInstallPage = (service: LibraryServiceAction) => {
    openExternalUrl(service.installUrl);
    onClose();
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title={_('From Web Browser')}
      boxClassName='sm:w-[480px]! sm:max-w-[480px]! sm:h-auto! sm:max-h-[80vh]!'
    >
      <div className='flex flex-col gap-4 pb-6 pt-2'>
        <div className='flex flex-col gap-2'>
          <p className='text-neutral-content text-sm leading-relaxed'>
            밀리의 서재와 셀라 성경은 설치된 앱을 먼저 열고, 앱을 찾지 못하면 시스템 기본
            브라우저에서 엽니다. 아래에서 브라우저 우선 열기를 선택하거나 공식 설치 안내를 열 수
            있습니다.
          </p>
          <fieldset className='flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-base-300 px-3 py-2'>
            <legend className='px-1 text-xs font-medium'>기본 열기 방식</legend>
            <label className='flex cursor-pointer items-center gap-2 text-sm'>
              <input
                type='radio'
                name='library-service-open-mode'
                className='radio radio-sm'
                checked={openMode === 'app'}
                onChange={() => changeOpenMode('app')}
              />
              설치 앱 우선
            </label>
            <label className='flex cursor-pointer items-center gap-2 text-sm'>
              <input
                type='radio'
                name='library-service-open-mode'
                className='radio radio-sm'
                checked={openMode === 'browser'}
                onChange={() => changeOpenMode('browser')}
              />
              기본 브라우저
            </label>
          </fieldset>
        </div>

        {sources.length > 0 && (
          <ul className='eink-bordered border-base-200 divide-base-200 divide-y rounded-lg border'>
            {sources.map((source) => {
              const service = getLibraryServiceAction(source.id);
              return (
                <li key={source.id} className='flex flex-col gap-2 p-3'>
                  <div className='flex items-center gap-2'>
                    <button
                      type='button'
                      disabled={opening}
                      onClick={() =>
                        service ? void handleOpenService(service) : void handleOpen(source.url)
                      }
                      className={clsx(
                        'flex min-w-0 flex-1 items-center gap-3 py-2 text-start',
                        'focus-visible:ring-base-content/15 rounded-md focus-visible:outline-hidden focus-visible:ring-2',
                      )}
                    >
                      <MdLanguage className='text-neutral-content h-5 w-5 shrink-0' />
                      <span className='flex min-w-0 flex-col'>
                        <span className='truncate text-sm font-medium'>
                          {service?.title ?? source.name}
                        </span>
                        <span className='text-neutral-content truncate text-xs'>
                          {service ? '설치 앱 또는 기본 브라우저로 열기' : source.url}
                        </span>
                      </span>
                    </button>
                    <button
                      type='button'
                      aria-label={_('Remove')}
                      title={_('Remove')}
                      disabled={opening}
                      onClick={() => persist(removeWebSource(sources, source.id))}
                      className='btn btn-ghost btn-circle btn-sm h-8 min-h-8 w-8 p-0'
                    >
                      <MdClose className='h-4 w-4' />
                    </button>
                  </div>
                  {service && (
                    <div className='flex flex-wrap gap-2 ps-8'>
                      <button
                        type='button'
                        disabled={opening}
                        onClick={() => void handleOpenService(service, true)}
                        className='btn btn-ghost btn-xs eink-bordered'
                      >
                        브라우저에서 열기
                      </button>
                      <button
                        type='button'
                        disabled={opening}
                        onClick={() => handleInstallPage(service)}
                        className='btn btn-ghost btn-xs eink-bordered'
                      >
                        {service.installLabel}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className='flex flex-col gap-2'>
          <input
            type='url'
            aria-label={_('Web URL')}
            className='input eink-bordered placeholder:text-base-content/35 w-full'
            placeholder='https://example.com'
            value={url}
            disabled={opening}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleOpen(url);
              }
            }}
          />
          <input
            type='text'
            aria-label={_('Name (optional)')}
            className='input eink-bordered placeholder:text-base-content/35 w-full'
            placeholder={_('Name (optional)')}
            value={name}
            disabled={opening}
            onChange={(e) => setName(e.target.value)}
          />
          {error && (
            <p role='alert' className='text-error text-sm leading-relaxed'>
              {error}
            </p>
          )}
        </div>

        <div className='flex flex-wrap justify-end gap-2 pt-1'>
          <button
            type='button'
            className='btn btn-ghost btn-sm eink-bordered'
            onClick={onClose}
            disabled={opening}
          >
            {_('Close')}
          </button>
          <button
            type='button'
            className='btn btn-ghost btn-sm eink-bordered'
            onClick={handleAdd}
            disabled={opening || !url.trim()}
          >
            {_('Add Source')}
          </button>
          <button
            type='button'
            className='btn btn-contrast btn-sm'
            onClick={() => void handleOpen(url)}
            disabled={opening || !url.trim()}
            aria-busy={opening}
          >
            {opening && <span aria-hidden='true' className='loading loading-spinner loading-xs' />}
            {_('Browse')}
          </button>
        </div>
      </div>
    </Dialog>
  );
};

export default WebSourcesDialog;
