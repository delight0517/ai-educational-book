// @vitest-environment happy-dom
/**
 * AboutWindow — the version label doubles as a copy-to-clipboard control.
 *
 * On mobile there is no way to select the version string to paste it into a
 * bug report (issue #5285), so tapping the label copies it. The label must
 * keep its plain-text look: no button chrome, same classes as before.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

const {
  mockWriteTextToClipboard,
  mockDispatch,
  mockIsTauriAppPlatform,
  mockGetOSPlatform,
  mockInvoke,
  mockCheckForAppUpdates,
  mockAppService,
} = vi.hoisted(() => ({
  mockWriteTextToClipboard: vi.fn(async () => true),
  mockDispatch: vi.fn(),
  mockIsTauriAppPlatform: vi.fn(() => false),
  mockGetOSPlatform: vi.fn(() => 'windows'),
  mockInvoke: vi.fn(),
  mockCheckForAppUpdates: vi.fn(),
  mockAppService: { hasUpdater: true },
}));

vi.mock('@/hooks/useTranslation', () => ({
  useTranslation: () => (s: string, params?: Record<string, unknown>) =>
    params ? s.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => String(params[k] ?? '')) : s,
}));

vi.mock('@/context/EnvContext', () => ({
  useEnv: () => ({ appService: mockAppService }),
}));

vi.mock('@/store/settingsStore', () => ({
  useSettingsStore: () => ({ settings: { updateChannel: 'stable' } }),
}));

vi.mock('@/helpers/updater', () => ({
  checkForAppUpdates: (...args: unknown[]) => mockCheckForAppUpdates(...args),
  checkAppReleaseNotes: vi.fn(),
}));

vi.mock('@/utils/ua', () => ({
  parseWebViewInfo: () => 'Chrome 148',
}));

vi.mock('@/services/environment', () => ({
  isTauriAppPlatform: () => mockIsTauriAppPlatform(),
}));

vi.mock('@/utils/misc', () => ({ getOSPlatform: () => mockGetOSPlatform() }));
vi.mock('@/components/update/UpdateFloatingBadge', () => ({ AutoUpdatePreference: () => null }));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

vi.mock('@/utils/version', () => ({
  getAppVersion: () => '0.11.20',
}));

vi.mock('@/utils/clipboard', () => ({
  writeTextToClipboard: mockWriteTextToClipboard,
}));

vi.mock('@/utils/event', () => ({
  eventDispatcher: { dispatch: mockDispatch, on: vi.fn(), off: vi.fn() },
}));

vi.mock('next/image', () => ({
  default: ({ alt }: { alt: string }) => <span>{alt}</span>,
}));

vi.mock('@/components/SupportLinks', () => ({ default: () => null }));
vi.mock('@/components/LegalLinks', () => ({ default: () => null }));
vi.mock('@/components/Link', () => ({
  default: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock('@/components/Dialog', () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { AboutWindow, setAboutDialogVisible } from '@/components/AboutWindow';

const openDialog = async () => {
  render(
    <>
      <div id='about_window' />
      <AboutWindow />
    </>,
  );
  setAboutDialogVisible(true);
  return screen.findByText(/Version 0\.11\.20/);
};

describe('AboutWindow version label', () => {
  beforeEach(() => {
    mockWriteTextToClipboard.mockClear();
    mockDispatch.mockClear();
    mockIsTauriAppPlatform.mockReturnValue(false);
    mockGetOSPlatform.mockReturnValue('windows');
    mockAppService.hasUpdater = true;
    mockCheckForAppUpdates.mockReset();
    mockInvoke.mockReset();
    mockInvoke.mockResolvedValue(null);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('starts the internal updater from the Windows About dialog', async () => {
    mockIsTauriAppPlatform.mockReturnValue(true);
    mockDispatch.mockImplementation(async (_name: string, detail: unknown) => {
      const request = detail as { onStatus?: (status: string) => void };
      request.onStatus?.('current');
    });
    await openDialog();

    fireEvent.click(screen.getByRole('button', { name: '앱 내부에서 업데이트 확인 및 설치' }));

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith(
        'aieb-check-for-updates',
        expect.objectContaining({ onStatus: expect.any(Function) }),
      );
      expect(screen.getByRole('status').textContent).toContain('현재 최신 버전입니다.');
    });
  });

  it('copies the Setup.exe installer link and ignores ZIP assets', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => [
          {
            draft: false,
            prerelease: false,
            tag_name: 'unified-0.2.8',
            assets: [
              {
                name: 'AI-Educational-Book-Windows-x64.zip',
                browser_download_url: 'https://example.invalid/app.zip',
              },
              {
                name: 'AI-Educational-Book-Setup.exe',
                browser_download_url: 'https://example.invalid/setup.exe',
              },
            ],
          },
        ],
      })),
    );
    await openDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Windows 설치 링크 복사' }));

    await waitFor(() =>
      expect(mockWriteTextToClipboard).toHaveBeenCalledWith('https://example.invalid/setup.exe'),
    );
    expect(mockWriteTextToClipboard).not.toHaveBeenCalledWith('https://example.invalid/app.zip');
  });

  it('copies the version and webview info when clicked', async () => {
    const label = await openDialog();

    fireEvent.click(label);

    await waitFor(() => expect(mockWriteTextToClipboard).toHaveBeenCalledTimes(1));
    expect(mockWriteTextToClipboard).toHaveBeenCalledWith(
      'AI Educational Book 0.11.20 (Chrome 148)',
    );
  });

  it('upgrades the label with the native webview version when available', async () => {
    mockIsTauriAppPlatform.mockReturnValue(true);
    mockInvoke.mockResolvedValue({ engine: 'WebView2', version: '152.0.4191.66' });
    await openDialog();

    const label = await screen.findByText(/WebView2 152\.0\.4191\.66/);
    fireEvent.click(label);

    await waitFor(() => expect(mockWriteTextToClipboard).toHaveBeenCalledTimes(1));
    expect(mockWriteTextToClipboard).toHaveBeenCalledWith(
      'AI Educational Book 0.11.20 (WebView2 152.0.4191.66)',
    );
  });

  it('keeps the UA-derived label when the native query fails', async () => {
    mockIsTauriAppPlatform.mockReturnValue(true);
    mockInvoke.mockRejectedValue(new Error('not allowed'));
    await openDialog();

    const label = await screen.findByText(/Chrome 148/);
    fireEvent.click(label);

    await waitFor(() => expect(mockWriteTextToClipboard).toHaveBeenCalledTimes(1));
    expect(mockWriteTextToClipboard).toHaveBeenCalledWith(
      'AI Educational Book 0.11.20 (Chrome 148)',
    );
  });

  it('shows a toast confirming the copy', async () => {
    const label = await openDialog();

    fireEvent.click(label);

    await waitFor(() =>
      expect(mockDispatch).toHaveBeenCalledWith(
        'toast',
        expect.objectContaining({ message: 'Copied to clipboard' }),
      ),
    );
  });

  it('keeps the plain-text look of the label', async () => {
    const label = await openDialog();

    // Same typography classes as the non-clickable label it replaces, and no
    // daisyUI button chrome that would change how it renders.
    expect(label.className).toContain('text-neutral-content');
    expect(label.className).toContain('text-center');
    expect(label.className).toContain('text-sm');
    expect(label.className).not.toContain('btn');
  });

  it('exposes the label as an accessible control', async () => {
    const label = await openDialog();

    expect(label.tagName).toBe('BUTTON');
    expect(label.getAttribute('title')).toBe('Copy');
  });

  it('checks the signed Tauri feed on macOS when hasUpdater is enabled', async () => {
    mockIsTauriAppPlatform.mockReturnValue(true);
    mockGetOSPlatform.mockReturnValue('macos');
    mockAppService.hasUpdater = true;
    mockCheckForAppUpdates.mockResolvedValue(true);
    await openDialog();

    fireEvent.click(screen.getByRole('button', { name: 'macOS 업데이트 확인' }));

    await waitFor(() => {
      expect(mockCheckForAppUpdates).toHaveBeenCalledWith(expect.any(Function), false);
      expect(screen.getByRole('status').textContent).toContain('새 버전 업데이트 창을 열었습니다.');
    });
  });

  it('shows unsigned DMG guidance and copies the macOS DMG link when hasUpdater is disabled', async () => {
    mockIsTauriAppPlatform.mockReturnValue(true);
    mockGetOSPlatform.mockReturnValue('macos');
    mockAppService.hasUpdater = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => [
          {
            draft: false,
            prerelease: false,
            tag_name: 'unified-0.2.22',
            assets: [
              {
                name: 'AI-Educational-Book-Setup.exe',
                browser_download_url: 'https://example.invalid/setup.exe',
              },
              {
                name: 'AIEB-0.2.22-macos-universal-release.dmg',
                browser_download_url: 'https://example.invalid/aieb.dmg',
              },
            ],
          },
        ],
      })),
    );
    await openDialog();

    expect(screen.queryByRole('button', { name: 'macOS 업데이트 확인' })).toBeNull();
    expect(screen.getByText(/서명되지 않은 macOS 로컬·검토 빌드는 자동 업데이트가 비활성화/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'macOS 설치 링크 복사' }));

    await waitFor(() =>
      expect(mockWriteTextToClipboard).toHaveBeenCalledWith('https://example.invalid/aieb.dmg'),
    );
  });
});
