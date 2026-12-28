// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const { mockGetAppVersion, mockIsTauri, mockInvoke, mockEventOn, mockEventOff, mockListen } =
  vi.hoisted(() => ({
    mockGetAppVersion: vi.fn(() => '0.2.5'),
    mockIsTauri: vi.fn(() => false),
    mockInvoke: vi.fn(),
    mockEventOn: vi.fn(),
    mockEventOff: vi.fn(),
    mockListen: vi.fn<(eventName: string, handler: unknown) => Promise<() => void>>(
      async () => () => {},
    ),
  }));

vi.mock('@/utils/version', () => ({ getAppVersion: mockGetAppVersion }));
vi.mock('@/services/environment', () => ({ isTauriAppPlatform: mockIsTauri }));
vi.mock('@/utils/misc', () => ({ getOSPlatform: () => 'windows' }));
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mockInvoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: mockListen }));
vi.mock('@/utils/event', () => ({
  eventDispatcher: { on: mockEventOn, off: mockEventOff },
}));

import UpdateFloatingBadge from '@/components/update/UpdateFloatingBadge';

const releaseResponse = (releases: unknown[]) =>
  ({
    ok: true,
    json: async () => releases,
  }) as Response;

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  mockGetAppVersion.mockReturnValue('0.2.5');
  mockIsTauri.mockReturnValue(false);
  mockInvoke.mockReset();
  mockEventOn.mockClear();
  mockEventOff.mockClear();
  mockListen.mockReset();
  mockListen.mockResolvedValue(() => {});
  vi.stubGlobal('fetch', vi.fn());
  vi.stubGlobal('open', vi.fn());
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('UpdateFloatingBadge', () => {
  it('runs a manually requested Windows update through the verified Setup.exe path', async () => {
    mockIsTauri.mockReturnValue(true);
    mockInvoke.mockResolvedValue('업데이트 설치 후 앱을 재시작합니다...');
    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([
        {
          draft: false,
          prerelease: false,
          tag_name: 'unified-0.2.6',
          assets: [
            {
              name: 'AI-Educational-Book-Windows-x64.zip',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Windows-x64.zip',
            },
            {
              name: 'AI-Educational-Book-Setup.exe',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Setup.exe',
            },
            { name: 'SHA256SUMS.txt' },
          ],
        },
      ]),
    );
    render(<UpdateFloatingBadge />);
    const listener = mockEventOn.mock.calls.find(
      ([name]) => name === 'aieb-check-for-updates',
    )?.[1];
    expect(listener).toBeTypeOf('function');
    const onStatus = vi.fn();

    await act(async () => {
      await listener!(new CustomEvent('aieb-check-for-updates', { detail: { onStatus } }));
    });

    expect(onStatus).toHaveBeenCalledWith('checking');
    expect(onStatus).toHaveBeenCalledWith('installing', '0.2.6');
    expect(mockInvoke).toHaveBeenCalledWith('aieb_install_release_update', {
      downloadUrl:
        'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Setup.exe',
      version: '0.2.6',
      tagName: 'unified-0.2.6',
    });
  });

  it('reports the installed version is current when the manual check finds no newer release', async () => {
    mockIsTauri.mockReturnValue(true);
    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([{ draft: false, prerelease: false, tag_name: 'unified-0.2.5' }]),
    );
    render(<UpdateFloatingBadge />);
    const listener = mockEventOn.mock.calls.find(
      ([name]) => name === 'aieb-check-for-updates',
    )?.[1];
    expect(listener).toBeTypeOf('function');
    const onStatus = vi.fn();

    await act(async () => {
      await listener!(new CustomEvent('aieb-check-for-updates', { detail: { onStatus } }));
    });

    expect(onStatus).toHaveBeenCalledWith('checking');
    expect(onStatus).toHaveBeenCalledWith('current');
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('shows the newer stable version and opens its official release page', async () => {
    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([
        {
          draft: false,
          prerelease: false,
          tag_name: 'unified-0.2.6',
          published_at: '2026-11-26',
          body: 'Bug fixes',
        },
        { draft: false, prerelease: false, tag_name: 'unified-0.3.0-rc.1' },
      ]),
    );
    render(<UpdateFloatingBadge />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    expect(screen.getByText('새 버전 v0.2.6')).toBeTruthy();
    expect(screen.getByText('Bug fixes')).toBeTruthy();
    expect(screen.getByRole('button', { name: '웹 버전 새로고침' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '업데이트 알림 닫기' })).toBeTruthy();
  });

  it('does not show prereleases or versions that are not newer', async () => {
    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([
        { draft: false, prerelease: true, tag_name: 'unified-0.4.0' },
        { draft: false, prerelease: false, tag_name: 'unified-0.2.5' },
      ]),
    );
    render(<UpdateFloatingBadge />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.queryByRole('region', { name: '소프트웨어 업데이트 알림' })).toBeNull();
  });

  it('renders no update badge when the release lookup fails', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('offline'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<UpdateFloatingBadge />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.queryByRole('region', { name: '소프트웨어 업데이트 알림' })).toBeNull();
  });

  it('confirms auto-update selection, persists setting, fades out, and dismisses the badge', async () => {
    mockIsTauri.mockReturnValue(true);
    mockInvoke.mockResolvedValue('업데이트 설치 후 앱을 재시작합니다...');
    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([
        {
          draft: false,
          prerelease: false,
          tag_name: 'unified-0.2.6',
          published_at: '2026-11-26',
          assets: [
            {
              name: 'AI-Educational-Book-Setup.exe',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Setup.exe',
            },
            {
              name: 'SHA256SUMS.txt',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/SHA256SUMS.txt',
            },
          ],
        },
      ]),
    );

    render(<UpdateFloatingBadge />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    const checkbox = screen.getByRole('checkbox');
    await act(async () => {
      fireEvent.click(checkbox);
    });

    expect(window.localStorage.getItem('aieb-auto-update-enabled-v1')).toBe('true');
    expect(screen.getByRole('status').textContent).toContain('자동 업데이트가 설정되었습니다');

    const region = screen.getByRole('region', { name: '소프트웨어 업데이트 알림' });
    expect(region.className).toContain('opacity-100');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2200);
    });
    expect(screen.getByRole('region', { name: '소프트웨어 업데이트 알림' }).className).toContain(
      'opacity-0',
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(screen.queryByRole('region', { name: '소프트웨어 업데이트 알림' })).toBeNull();
  });

  it('triggers in-app release update automatically on Tauri when auto-update is enabled', async () => {
    mockIsTauri.mockReturnValue(true);
    mockInvoke.mockResolvedValue('업데이트 설치 후 앱을 재시작합니다...');
    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([
        {
          draft: false,
          prerelease: false,
          tag_name: 'unified-0.2.6',
          published_at: '2026-11-26',
          assets: [
            {
              name: 'AI-Educational-Book-Setup.exe',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Setup.exe',
            },
            {
              name: 'SHA256SUMS.txt',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/SHA256SUMS.txt',
            },
          ],
        },
      ]),
    );

    render(<UpdateFloatingBadge />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('checkbox'));
      await Promise.resolve();
    });

    expect(mockInvoke).toHaveBeenCalledWith('aieb_install_release_update', {
      downloadUrl:
        'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Setup.exe',
      version: '0.2.6',
      tagName: 'unified-0.2.6',
    });
    expect(screen.getByRole('status').textContent).toContain('지금 v0.2.6 업데이트를 시작합니다');
  });

  it('stays hidden on startup when auto-update is already enabled and updates silently', async () => {
    window.localStorage.setItem('aieb-auto-update-enabled-v1', 'true');
    mockIsTauri.mockReturnValue(true);
    mockInvoke.mockResolvedValue('업데이트 설치 후 앱을 재시작합니다...');
    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([
        {
          draft: false,
          prerelease: false,
          tag_name: 'unified-0.2.6',
          published_at: '2026-11-26',
          assets: [
            {
              name: 'AI-Educational-Book-Setup.exe',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Setup.exe',
            },
            {
              name: 'SHA256SUMS.txt',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/SHA256SUMS.txt',
            },
          ],
        },
      ]),
    );

    render(<UpdateFloatingBadge />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
      await Promise.resolve();
    });

    expect(screen.queryByRole('region', { name: '소프트웨어 업데이트 알림' })).toBeNull();
    expect(mockInvoke).toHaveBeenCalledWith('aieb_install_release_update', {
      downloadUrl:
        'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Setup.exe',
      version: '0.2.6',
      tagName: 'unified-0.2.6',
    });
  });

  it('does not offer a ZIP-only release to the Windows app updater', async () => {
    mockIsTauri.mockReturnValue(true);
    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([
        {
          draft: false,
          prerelease: false,
          tag_name: 'unified-0.2.6',
          published_at: '2026-11-26',
          assets: [
            {
              name: 'AI-Educational-Book-Windows-x64.zip',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Windows-x64.zip',
            },
          ],
        },
      ]),
    );

    render(<UpdateFloatingBadge />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    expect(screen.queryByRole('region', { name: '소프트웨어 업데이트 알림' })).toBeNull();
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('does not show the same dismissed version again on subsequent app launches', async () => {
    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([
        {
          draft: false,
          prerelease: false,
          tag_name: 'unified-0.2.6',
          published_at: '2026-11-26',
        },
      ]),
    );

    const { unmount } = render(<UpdateFloatingBadge />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    fireEvent.click(screen.getByRole('button', { name: '업데이트 알림 닫기' }));
    expect(window.localStorage.getItem('aieb-dismissed-update-version-v1')).toBe('0.2.6');
    unmount();

    render(<UpdateFloatingBadge />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.queryByRole('region', { name: '소프트웨어 업데이트 알림' })).toBeNull();
  });

  it('allows cancelling an in-flight Windows update and restores idle state', async () => {
    mockIsTauri.mockReturnValue(true);
    let resolveInvoke: (val: string) => void = () => {};
    mockInvoke.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveInvoke = resolve;
        }),
    );
    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([
        {
          draft: false,
          prerelease: false,
          tag_name: 'unified-0.2.6',
          published_at: '2026-11-26',
          assets: [
            {
              name: 'AI-Educational-Book-Setup.exe',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Setup.exe',
            },
            {
              name: 'SHA256SUMS.txt',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/SHA256SUMS.txt',
            },
          ],
        },
      ]),
    );

    render(<UpdateFloatingBadge />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '⚡ 앱 내부에서 업데이트' }));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const cancelBtn = screen.getByRole('button', { name: '취소' });
    fireEvent.click(cancelBtn);

    expect(screen.getByRole('status').textContent).toContain('업데이트가 취소되었습니다');
    expect(screen.queryByRole('button', { name: '취소' })).toBeNull();

    await act(async () => {
      resolveInvoke('완료');
      await Promise.resolve();
    });
    expect(screen.getByRole('status').textContent).toContain('업데이트가 취소되었습니다');
  });

  it('blocks starting an update when a save/upload/auth/chat operation is active', async () => {
    mockIsTauri.mockReturnValue(true);
    document.body.dataset['aiebUpdateBlocked'] = 'true';
    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([
        {
          draft: false,
          prerelease: false,
          tag_name: 'unified-0.2.6',
          published_at: '2026-11-26',
          assets: [
            {
              name: 'AI-Educational-Book-Setup.exe',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Setup.exe',
            },
            {
              name: 'SHA256SUMS.txt',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/SHA256SUMS.txt',
            },
          ],
        },
      ]),
    );

    try {
      render(<UpdateFloatingBadge />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: '⚡ 앱 내부에서 업데이트' }));
        await Promise.resolve();
      });

      expect(mockInvoke).not.toHaveBeenCalled();
      expect(screen.getByRole('status').textContent).toContain(
        '저장·업로드·인증 또는 채팅 진행 중에는 업데이트를 시작할 수 없습니다',
      );
    } finally {
      delete document.body.dataset['aiebUpdateBlocked'];
    }
  });

  it('offers restart-later after update installation and dismisses badge on click', async () => {
    mockIsTauri.mockReturnValue(true);
    mockInvoke.mockResolvedValue('업데이트 설치가 완료되었습니다.');
    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([
        {
          draft: false,
          prerelease: false,
          tag_name: 'unified-0.2.6',
          published_at: '2026-11-26',
          assets: [
            {
              name: 'AI-Educational-Book-Setup.exe',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Setup.exe',
            },
            {
              name: 'SHA256SUMS.txt',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/SHA256SUMS.txt',
            },
          ],
        },
      ]),
    );

    render(<UpdateFloatingBadge />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '⚡ 앱 내부에서 업데이트' }));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const restartLaterBtn = screen.getByRole('button', { name: '나중에 재시작' });
    fireEvent.click(restartLaterBtn);
    expect(screen.queryByRole('region', { name: '소프트웨어 업데이트 알림' })).toBeNull();
  });

  it('surfaces bad-checksum failure and allows rollback to previous version', async () => {
    mockIsTauri.mockReturnValue(true);
    mockInvoke
      .mockRejectedValueOnce(new Error('SHA-256 checksum mismatch'))
      .mockResolvedValueOnce('이전 안정 버전으로 복구되었습니다.');
    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([
        {
          draft: false,
          prerelease: false,
          tag_name: 'unified-0.2.6',
          published_at: '2026-11-26',
          assets: [
            {
              name: 'AI-Educational-Book-Setup.exe',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Setup.exe',
            },
            {
              name: 'SHA256SUMS.txt',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/SHA256SUMS.txt',
            },
          ],
        },
      ]),
    );

    render(<UpdateFloatingBadge />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '⚡ 앱 내부에서 업데이트' }));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByRole('status').textContent).toContain('SHA-256 checksum mismatch');
    const rollbackBtn = screen.getByRole('button', { name: '이전 버전으로 복구' });

    await act(async () => {
      fireEvent.click(rollbackBtn);
      await Promise.resolve();
    });

    expect(mockInvoke).toHaveBeenCalledWith('aieb_rollback_release_update');
    expect(screen.getByRole('status').textContent).toContain('이전 안정 버전으로 복구되었습니다.');
  });

  it('handles interrupted-download failure cleanly and keeps retry available', async () => {
    mockIsTauri.mockReturnValue(true);
    mockInvoke.mockRejectedValueOnce(new Error('Download interrupted: connection reset'));
    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([
        {
          draft: false,
          prerelease: false,
          tag_name: 'unified-0.2.6',
          published_at: '2026-11-26',
          assets: [
            {
              name: 'AI-Educational-Book-Setup.exe',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Setup.exe',
            },
            {
              name: 'SHA256SUMS.txt',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/SHA256SUMS.txt',
            },
          ],
        },
      ]),
    );

    render(<UpdateFloatingBadge />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '⚡ 앱 내부에서 업데이트' }));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByRole('status').textContent).toContain('Download interrupted: connection reset');
    expect(
      (screen.getByRole('button', { name: '⚡ 앱 내부에서 업데이트' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it('renders at bottom-right, displays Tauri download progress, and invokes Rust cancel', async () => {
    mockIsTauri.mockReturnValue(true);
    let progressHandler:
      | ((event: { payload: { downloadedBytes: number; totalBytes: number; percent: number; stage: string } }) => void)
      | undefined;
    mockListen.mockImplementation(async (eventName: string, handler: unknown) => {
      if (eventName === 'aieb-update-progress') {
        progressHandler = handler as typeof progressHandler;
      }
      return () => {};
    });

    let resolveInstall!: (msg: string) => void;
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === 'aieb_install_release_update') {
        return new Promise<string>((resolve) => {
          resolveInstall = resolve;
        });
      }
      return Promise.resolve('업데이트가 취소되었습니다.');
    });

    vi.mocked(fetch).mockResolvedValue(
      releaseResponse([
        {
          draft: false,
          prerelease: false,
          tag_name: 'unified-0.2.6',
          published_at: '2026-11-26',
          assets: [
            {
              name: 'AI-Educational-Book-Setup.exe',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/AI-Educational-Book-Setup.exe',
            },
            {
              name: 'SHA256SUMS.txt',
              browser_download_url:
                'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.6/SHA256SUMS.txt',
            },
          ],
        },
      ]),
    );

    render(<UpdateFloatingBadge />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    const region = screen.getByRole('region', { name: '소프트웨어 업데이트 알림' });
    expect(region.className).toContain('bottom-4');
    expect(region.className).toContain('right-4');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '⚡ 앱 내부에서 업데이트' }));
      await Promise.resolve();
    });

    expect(progressHandler).toBeTypeOf('function');
    await act(async () => {
      progressHandler!({
        payload: {
          downloadedBytes: 45 * 1024 * 1024,
          totalBytes: 100 * 1024 * 1024,
          percent: 45,
          stage: 'downloading',
        },
      });
    });

    const progressBar = screen.getByRole('progressbar', { name: '업데이트 다운로드 진행률' });
    expect(progressBar.getAttribute('aria-valuenow')).toBe('45');
    expect(screen.getByText('45% (45.0 / 100.0 MB)')).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '취소' }));
      await Promise.resolve();
    });

    expect(mockInvoke).toHaveBeenCalledWith('aieb_cancel_release_update');
    expect(screen.queryByRole('progressbar', { name: '업데이트 다운로드 진행률' })).toBeNull();
    resolveInstall('cancelled');
  });
});
