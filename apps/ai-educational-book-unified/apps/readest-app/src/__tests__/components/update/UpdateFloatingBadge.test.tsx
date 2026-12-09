// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const { mockGetAppVersion, mockIsTauri, mockInvoke, mockEventOn, mockEventOff } = vi.hoisted(
  () => ({
    mockGetAppVersion: vi.fn(() => '0.2.5'),
    mockIsTauri: vi.fn(() => false),
    mockInvoke: vi.fn(),
    mockEventOn: vi.fn(),
    mockEventOff: vi.fn(),
  }),
);

vi.mock('@/utils/version', () => ({ getAppVersion: mockGetAppVersion }));
vi.mock('@/services/environment', () => ({ isTauriAppPlatform: mockIsTauri }));
vi.mock('@/utils/misc', () => ({ getOSPlatform: () => 'windows' }));
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mockInvoke }));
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
});
