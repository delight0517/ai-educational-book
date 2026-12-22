import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke, isTauriAppPlatform } = vi.hoisted(() => ({
  invoke: vi.fn(),
  isTauriAppPlatform: vi.fn(() => true),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@/services/environment', () => ({ isTauriAppPlatform }));

import { resetPublishWorkflowStateForTest } from '@/services/publish/publishingWorkflow';
import PublishStudioModal from './PublishStudioModal';

describe('PublishStudioModal', () => {
  afterEach(() => {
    cleanup();
  });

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

  it('requires a new confirmation when the document changes', async () => {
    const doc = { id: 'book-1', title: '테스트 책', body: '첫 본문' };
    const { rerender } = render(<PublishStudioModal isOpen onClose={() => {}} doc={doc} />);
    fireEvent.change(screen.getByLabelText(/발행 대상/i), { target: { value: 'brunch' } });
    const submit = screen.getByRole('button', { name: /확인 후 전달/i }) as HTMLButtonElement;
    fireEvent.click(screen.getByRole('checkbox'));
    expect(submit.disabled).toBe(false);

    rerender(<PublishStudioModal isOpen onClose={() => {}} doc={{ ...doc, body: '수정한 본문' }} />);
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(submit.disabled).toBe(false);
  });

  it('hands off finished book payload to Secom Career Desk when approved contract is active', async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'probe_3f_browser_connection') {
        return { installed: false, credentialsConfigured: false, connected: false, state: 'not_installed', message: '미설치' };
      }
      if (cmd === 'probe_secom_publish_contract') {
        return {
          installed: true,
          contractApproved: true,
          state: 'ready',
          endpointType: 'local_http_bearer',
          bridgeReady: true,
          bridgePort: 54321,
          message: 'Secom Career Desk 웹 포스팅 핸드오프 계약 및 로컬 브리지가 연결되었습니다.',
        };
      }
      if (cmd === 'handoff_post_to_secom') {
        return {
          ok: true,
          handoffId: 'sh_modal_001',
          status: 'draft_staged',
          destination: 'secom_desk',
          canonicalUrl: 'secom://draft-handoff/sh_modal_001',
          idempotencyKey: 'book-2:secom_desk:123',
          idempotentHit: false,
          message: 'Secom Career Desk에 완성 도서 포스팅 초안 페이로드가 안전하게 전달되었습니다.',
        };
      }
      return null;
    });

    render(
      <PublishStudioModal
        isOpen
        onClose={() => {}}
        doc={{ id: 'book-2', title: 'Secom 연동 테스트 도서', body: '완성 본문' }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('secom-connection-badge').textContent).toBe('계약 준비됨');
    });

    fireEvent.change(screen.getByLabelText(/발행 대상/i), { target: { value: 'secom_desk' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /확인 후 전달/i }));

    await waitFor(() => {
      expect(screen.getByTestId('canonical-post-url').textContent).toBe(
        'secom://draft-handoff/sh_modal_001',
      );
    });
    expect(invoke).toHaveBeenCalledWith(
      'handoff_post_to_secom',
      expect.objectContaining({
        docId: 'book-2',
        title: 'Secom 연동 테스트 도서',
        platform: 'secom_desk',
      }),
    );
  });
});
