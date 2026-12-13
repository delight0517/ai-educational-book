import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke, isTauriAppPlatform } = vi.hoisted(() => ({
  invoke: vi.fn(),
  isTauriAppPlatform: vi.fn(() => true),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@/services/environment', () => ({ isTauriAppPlatform }));

import { resetPublishWorkflowStateForTest } from '@/services/publish/publishingWorkflow';
import PublishStudioModal from './PublishStudioModal';

describe('PublishStudioModal', () => {
  beforeEach(() => {
    window.localStorage.clear();
    invoke.mockReset();
    isTauriAppPlatform.mockReturnValue(true);
    resetPublishWorkflowStateForTest();

    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'probe_3f_browser_connection') {
        return {
          installed: true,
          credentialsConfigured: true,
          connected: true,
          state: 'connected',
          activeUrl: 'https://brunch.co.kr/write',
          message: '3F Browser와 연결되었습니다.',
        };
      }
      if (cmd === 'probe_secom_publish_contract') {
        return {
          installed: true,
          contractApproved: false,
          state: 'contract_pending',
          message: '승인된 Secom 웹 포스팅 계약 대기 중',
        };
      }
      if (cmd === 'publish_to_brunch_via_3f') {
        return {
          success: true,
          injected: true,
          needsLogin: false,
          waitingForLogin: false,
          autoLoginAttempted: false,
          tabId: 'tab-99',
          imageCount: 0,
          url: 'https://brunch.co.kr/write?draft=99',
          note: '브런치 초안 주입 완료',
        };
      }
      return null;
    });
  });

  it('displays truthful connection states, defaults to draft_sandbox, and requires explicit confirmation for external destinations', async () => {
    render(
      <PublishStudioModal
        isOpen
        onClose={() => {}}
        doc={{ id: 'book-1', title: '테스트 책', body: '본문 내용입니다.' }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('threef-connection-badge').textContent).toBe('연결됨');
      expect(screen.getByTestId('secom-connection-badge').textContent).toBe('계약 대기 중');
    });

    const select = screen.getByLabelText(/발행 대상/i) as HTMLSelectElement;
    expect(select.value).toBe('draft_sandbox');

    // Save local draft sandbox
    fireEvent.click(screen.getByRole('button', { name: /초안 저장 · 검증/i }));
    await waitFor(() => {
      expect(screen.getByTestId('canonical-post-url').textContent).toBe('aieb://draft/book-1');
    });

    // Switch to external destination (brunch)
    fireEvent.change(select, { target: { value: 'brunch' } });
    const submitBtn = screen.getByRole('button', { name: /확인 후 전달/i }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    // Confirm explicitly
    const confirmCheckbox = screen.getByRole('checkbox');
    fireEvent.click(confirmCheckbox);
    expect(submitBtn.disabled).toBe(false);

    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(screen.getByTestId('canonical-post-url').textContent).toBe(
        'https://brunch.co.kr/write?draft=99',
      );
    });

    // Enable scoped rule and verify stop button disables it
    fireEvent.click(screen.getByRole('button', { name: /초안 전용 규칙 켜기/i }));
    expect(screen.getByTestId('automation-rule-status').textContent).toContain('초안 전용 자동 허용 활성');
    fireEvent.click(screen.getByRole('button', { name: /자동화 중지/i }));
    expect(screen.getByTestId('automation-rule-status').textContent).toContain('수동 확인 필수');
  });
});
