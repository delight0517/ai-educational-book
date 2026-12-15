import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke, isTauriAppPlatform } = vi.hoisted(() => ({
  invoke: vi.fn(),
  isTauriAppPlatform: vi.fn(() => true),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@/services/environment', () => ({ isTauriAppPlatform }));

import {
  buildFormattedPublishPreview,
  executeSafePublish,
  loadPublishAutomationRule,
  probe3FConnectionState,
  probeSecomContractState,
  resetPublishWorkflowStateForTest,
  savePublishAutomationRule,
  stopPublishAutomationRule,
} from './publishingWorkflow';

describe('publishingWorkflow', () => {
  beforeEach(() => {
    window.localStorage.clear();
    invoke.mockReset();
    isTauriAppPlatform.mockReturnValue(true);
    resetPublishWorkflowStateForTest();
  });

  it('probes 3F Browser connection state truthfully without side effects', async () => {
    invoke.mockResolvedValueOnce({
      installed: true,
      credentialsConfigured: true,
      connected: true,
      state: 'connected',
      activeUrl: 'https://brunch.co.kr/write',
      title: 'Brunch',
      tabId: 'tab-1',
      message: '3F Browser와 로컬 Named Pipe 브리지로 연결되었습니다.',
    });

    const connected = await probe3FConnectionState();
    expect(invoke).toHaveBeenCalledWith('probe_3f_browser_connection');
    expect(connected.connected).toBe(true);
    expect(connected.state).toBe('connected');
    expect(connected.activeUrl).toBe('https://brunch.co.kr/write');

    invoke.mockResolvedValueOnce({
      installed: true,
      credentialsConfigured: false,
      connected: false,
      state: 'credentials_missing',
      message: '자격 증명 미구성',
    });

    const missingCreds = await probe3FConnectionState();
    expect(missingCreds.connected).toBe(false);
    expect(missingCreds.state).toBe('credentials_missing');
  });

  it('probes Secom Career Desk contract state truthfully', async () => {
    invoke.mockResolvedValueOnce({
      installed: true,
      contractApproved: false,
      state: 'contract_pending',
      endpointType: null,
      message: '승인된 웹 포스팅 계약 대기 중',
    });

    const secom = await probeSecomContractState();
    expect(invoke).toHaveBeenCalledWith('probe_secom_publish_contract');
    expect(secom.installed).toBe(true);
    expect(secom.contractApproved).toBe(false);
    expect(secom.state).toBe('contract_pending');
  });

  it('builds formatted preview with metrics and deterministic idempotency key', () => {
    const preview = buildFormattedPublishPreview(
      {
        id: 'doc-1',
        title: '  테스트 도서 제목  ',
        subtitle: '부제',
        body: '첫 문단입니다.\r\n\r\n![cover](https://example.com/a.png)\r\n두 번째 문단',
      },
      'draft_sandbox',
    );

    expect(preview.title).toBe('테스트 도서 제목');
    expect(preview.imageCount).toBe(1);
    expect(preview.isExternal).toBe(false);
    expect(preview.formattedBody).not.toContain('\r\n');
    expect(preview.idempotencyKey).toBe(`doc-1:draft_sandbox:${preview.bodyHash}`);
  });

  it('saves to draft_sandbox locally without external calls and supports idempotent retry', async () => {
    const first = await executeSafePublish({
      doc: { id: 'doc-2', title: '초안 테스트', body: '로컬 초안 내용' },
      destination: 'draft_sandbox',
      confirmed: false,
    });
    expect(first.record.status).toBe('draft_saved');
    expect(first.record.canonicalUrl).toBe('aieb://draft/doc-2');
    expect(first.isIdempotentHit).toBe(false);

    const retry = await executeSafePublish({
      doc: { id: 'doc-2', title: '초안 테스트', body: '로컬 초안 내용' },
      destination: 'draft_sandbox',
      confirmed: false,
    });
    expect(retry.record.status).toBe('draft_saved');
    expect(retry.isIdempotentHit).toBe(true);
  });

  it('requires explicit confirmation for external destinations until scoped rule is enabled and respects stop control', async () => {
    const publishTo3F = vi.fn().mockResolvedValue({
      result: {
        success: true,
        injected: true,
        needsLogin: false,
        url: 'https://brunch.co.kr/write?draft=77',
        tabId: 'tab-77',
        note: '브런치 초안 주입 완료',
      },
      record: {
        docId: 'doc-3',
        platform: 'brunch',
        title: '외부 글',
        url: 'https://brunch.co.kr/write?draft=77',
        tabId: 'tab-77',
        bodyHash: 'h',
        uploadedAt: new Date().toISOString(),
        injected: true,
      },
      records: {},
      isUpdate: false,
    });

    const blocked = await executeSafePublish(
      {
        doc: { id: 'doc-3', title: '외부 글', body: '본문' },
        destination: 'brunch',
        confirmed: false,
      },
      { publishTo3F },
    );
    expect(blocked.record.status).toBe('confirmation_required');
    expect(publishTo3F).not.toHaveBeenCalled();

    const confirmedRes = await executeSafePublish(
      {
        doc: { id: 'doc-3', title: '외부 글', body: '본문' },
        destination: 'brunch',
        confirmed: true,
      },
      { publishTo3F },
    );
    expect(confirmedRes.record.status).toBe('injected_draft');
    expect(confirmedRes.record.canonicalUrl).toBe('https://brunch.co.kr/write?draft=77');
    expect(publishTo3F).toHaveBeenCalledTimes(1);

    // Enable scoped draft-only rule, then stop it
    savePublishAutomationRule({ enabled: true, scope: 'draft_only', stoppedAt: null });
    expect(loadPublishAutomationRule().enabled).toBe(true);

    const stopped = stopPublishAutomationRule();
    expect(stopped.enabled).toBe(false);
    expect(stopped.scope).toBe('manual_only');
    expect(stopped.stoppedAt).toBeTruthy();

    const blockedAfterStop = await executeSafePublish(
      {
        doc: { id: 'doc-3', title: '외부 글', body: '본문' },
        destination: 'brunch',
        confirmed: false,
      },
      { publishTo3F },
    );
    expect(blockedAfterStop.record.status).toBe('confirmation_required');
    expect(publishTo3F).toHaveBeenCalledTimes(1);
  });

  it('handles secom_desk truthfully as contract_pending when not approved', async () => {
    const res = await executeSafePublish(
      {
        doc: { id: 'doc-4', title: '완성 도서', body: '본문' },
        destination: 'secom_desk',
        confirmed: true,
      },
      {
        probeSecom: async () => ({
          installed: true,
          contractApproved: false,
          state: 'contract_pending',
          message: '승인된 Secom 웹 포스팅 계약 대기 중',
        }),
      },
    );

    expect(res.record.status).toBe('contract_pending');
    expect(res.record.message).toContain('승인된 Secom');
  });

  it('hands off finished-book payload to secom_desk when contract is approved and supports idempotent retry', async () => {
    const handoffToSecom = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        handoffId: 'sh_abc123def456',
        status: 'draft_staged',
        destination: 'secom_desk',
        canonicalUrl: 'secom://draft-handoff/sh_abc123def456',
        idempotencyKey: 'doc-5:secom_desk:h1',
        idempotentHit: false,
        message: 'Secom Career Desk에 완성 도서 포스팅 초안 페이로드가 안전하게 전달되었습니다.',
      })
      .mockResolvedValueOnce({
        ok: true,
        handoffId: 'sh_abc123def456',
        status: 'draft_staged',
        destination: 'secom_desk',
        canonicalUrl: 'secom://draft-handoff/sh_abc123def456',
        idempotencyKey: 'doc-5:secom_desk:h1',
        idempotentHit: true,
        message: 'Secom Career Desk에 동일한 도서 발행 초안이 이미 스테이징되어 있습니다 (멱등 재시도).',
      });

    const probeSecom = async () => ({
      installed: true,
      contractApproved: true,
      state: 'ready' as const,
      endpointType: 'local_http_bearer',
      bridgeReady: true,
      bridgePort: 51234,
      message: 'Secom Career Desk 웹 포스팅 핸드오프 계약 및 로컬 브리지가 연결되었습니다.',
    });

    const first = await executeSafePublish(
      {
        doc: { id: 'doc-5', title: '완성 도서', subtitle: '부제', body: '본문 내용' },
        destination: 'secom_desk',
        confirmed: true,
      },
      { probeSecom, handoffToSecom },
    );

    expect(first.record.status).toBe('handoff_staged');
    expect(first.record.canonicalUrl).toBe('secom://draft-handoff/sh_abc123def456');
    expect(first.isIdempotentHit).toBe(false);
    expect(handoffToSecom).toHaveBeenCalledTimes(1);

    const retry = await executeSafePublish(
      {
        doc: { id: 'doc-5', title: '완성 도서', subtitle: '부제', body: '본문 내용' },
        destination: 'secom_desk',
        confirmed: true,
      },
      { probeSecom, handoffToSecom },
    );

    expect(retry.record.status).toBe('handoff_staged');
    expect(retry.isIdempotentHit).toBe(true);
    expect(handoffToSecom).toHaveBeenCalledTimes(2);
  });
});
