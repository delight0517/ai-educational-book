// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const { mockGetAiSetupStatus, mockInstallOrSetupAiApp, mockAiRouterProxy } = vi.hoisted(() => ({
  mockGetAiSetupStatus: vi.fn(),
  mockInstallOrSetupAiApp: vi.fn(),
  mockAiRouterProxy: vi.fn(),
}));

vi.mock('@/services/environment', () => ({ isTauriAppPlatform: () => true }));
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: vi.fn() }));
vi.mock('@/services/chat/onlyChatService', () => ({
  getAiSetupStatus: mockGetAiSetupStatus,
  installOrSetupAiApp: mockInstallOrSetupAiApp,
  aiRouterProxy: mockAiRouterProxy,
}));

import AppOnboardingModal, { ONBOARDING_STORAGE_KEY } from './AppOnboardingModal';

beforeEach(() => {
  window.localStorage.clear();
  mockGetAiSetupStatus.mockResolvedValue({
    routerInstalled: false,
    routerRunning: false,
    routerUrl: 'http://127.0.0.1:18880',
    routerVersion: null,
    readyAccountsCount: 0,
    onlyChatInstalled: false,
    onlyChatRunning: false,
  });
  mockInstallOrSetupAiApp.mockResolvedValue({
    ok: true,
    installed: true,
    running: true,
    source: 'local',
    downloadPageUrl: null,
    message: '이미 설치된 AI Account Router를 자동으로 실행하고 연결했습니다!',
  });
});

afterEach(() => {
  cleanup();
});

describe('AppOnboardingModal', () => {
  it('explains app intent, runs 1-click AI setup on step 2, and marks onboarding completed', async () => {
    const onClose = vi.fn();
    render(<AppOnboardingModal isOpen onClose={onClose} />);

    expect(screen.getByText('생각을 한 권의 책으로 엮는 로컬 집필 스튜디오')).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '다음 →' }));
    });

    expect(screen.getByText('클릭 한 번으로 AI 앱 설치 및 계정 연결하기')).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /AI를 위한 앱 다운 받기/ }));
    });

    expect(mockInstallOrSetupAiApp).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status').textContent).toContain('자동으로 실행하고 연결했습니다');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '다음 →' }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '집필 시작하기 ✓' }));
    });

    expect(window.localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBe('true');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
