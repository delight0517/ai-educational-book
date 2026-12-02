// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const { mockGetAppVersion, mockIsTauri } = vi.hoisted(() => ({
  mockGetAppVersion: vi.fn(() => '0.2.5'),
  mockIsTauri: vi.fn(() => false),
}));

vi.mock('@/utils/version', () => ({ getAppVersion: mockGetAppVersion }));
vi.mock('@/services/environment', () => ({ isTauriAppPlatform: mockIsTauri }));
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: vi.fn() }));

import UpdateFloatingBadge from '@/components/update/UpdateFloatingBadge';

const releaseResponse = (releases: unknown[]) =>
  ({
    ok: true,
    json: async () => releases,
  }) as Response;

beforeEach(() => {
  vi.useFakeTimers();
  mockGetAppVersion.mockReturnValue('0.2.5');
  mockIsTauri.mockReturnValue(false);
  vi.stubGlobal('fetch', vi.fn());
  vi.stubGlobal('open', vi.fn());
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('UpdateFloatingBadge', () => {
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
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '공식 릴리스 페이지 열기' }));
      await Promise.resolve();
    });
    expect(window.open).toHaveBeenCalledWith(
      'https://github.com/delight0517/ai-educational-book/releases/tag/unified-0.2.6',
      '_blank',
      'noopener,noreferrer',
    );
    expect(screen.getByRole('status')).toBeTruthy();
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
    await vi.advanceTimersByTimeAsync(3000);
    expect(screen.queryByRole('region', { name: '소프트웨어 업데이트 알림' })).toBeNull();
  });
});
