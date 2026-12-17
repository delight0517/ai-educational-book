import { invoke } from '@tauri-apps/api/core';
import {
  getDefaultPublishUrl,
  hashNoteContent,
  type Publish3FResult,
  type PublishPlatform,
  publishCurrentNoteTo3F,
} from '@/services/chat/onlyChatService';
import { isTauriAppPlatform } from '@/services/environment';

export type PublishDestination =
  | 'draft_sandbox'
  | 'brunch'
  | 'naver'
  | 'velog'
  | 'tistory'
  | 'secom_desk';

export interface PublishDestinationMeta {
  id: PublishDestination;
  label: string;
  isExternal: boolean;
  isDraftOnlyByDefault: boolean;
  description: string;
}

export const PUBLISH_DESTINATIONS: PublishDestinationMeta[] = [
  {
    id: 'draft_sandbox',
    label: '🧪 테스트 / 초안 샌드박스 (기본)',
    isExternal: false,
    isDraftOnlyByDefault: true,
    description: '외부 전송 없이 로컬 초안 및 서식 미리보기를 안전하게 검증합니다.',
  },
  {
    id: 'brunch',
    label: '☕ 브런치스토리 (3F 초안 주입)',
    isExternal: true,
    isDraftOnlyByDefault: true,
    description: '3F 브라우저의 브런치 에디터에 제목과 본문을 초안으로 채웁니다.',
  },
  {
    id: 'naver',
    label: '🟢 네이버 블로그 (3F 초안 주입)',
    isExternal: true,
    isDraftOnlyByDefault: true,
    description: '3F 브라우저의 네이버 블로그 에디터에 제목과 본문을 초안으로 채웁니다.',
  },
  {
    id: 'velog',
    label: '🌐 벨로그 (3F 초안 주입)',
    isExternal: true,
    isDraftOnlyByDefault: true,
    description: '3F 브라우저의 벨로그 에디터에 제목과 본문을 초안으로 채웁니다.',
  },
  {
    id: 'tistory',
    label: '📝 티스토리 (3F 초안 주입)',
    isExternal: true,
    isDraftOnlyByDefault: true,
    description: '3F 브라우저의 티스토리 에디터에 제목과 본문을 초안으로 채웁니다.',
  },
  {
    id: 'secom_desk',
    label: '💼 Secom Career Desk (승인 핸드오프)',
    isExternal: true,
    isDraftOnlyByDefault: true,
    description: '승인된 Secom 웹 포스팅 계약이 있을 때만 완성된 글 페이로드를 전달합니다.',
  },
];

export interface ThreeFConnectionState {
  installed: boolean;
  credentialsConfigured: boolean;
  connected: boolean;
  state: 'connected' | 'disconnected' | 'not_installed' | 'credentials_missing';
  activeUrl?: string | null;
  title?: string | null;
  tabId?: string | null;
  message: string;
}

export interface SecomContractState {
  installed: boolean;
  contractApproved: boolean;
  state: 'ready' | 'contract_pending' | 'not_installed';
  endpointType?: string | null;
  bridgeReady?: boolean;
  bridgePort?: number | null;
  message: string;
}

export interface SecomPublishHandoffResult {
  ok: boolean;
  handoffId: string;
  status: string;
  destination: string;
  canonicalUrl: string;
  idempotencyKey: string;
  idempotentHit: boolean;
  message: string;
}

export interface FormattedPublishPreview {
  destination: PublishDestination;
  title: string;
  subtitle: string;
  formattedBody: string;
  charCount: number;
  wordCount: number;
  imageCount: number;
  bodyHash: string;
  idempotencyKey: string;
  isExternal: boolean;
}

export interface PublishAutomationRule {
  enabled: boolean;
  scope: 'manual_only' | 'draft_only';
  stoppedAt: string | null;
}

export type SafePublishStatus =
  | 'draft_saved'
  | 'injected_draft'
  | 'handoff_staged'
  | 'needs_login'
  | 'confirmation_required'
  | 'contract_pending'
  | 'duplicate_in_flight'
  | 'error';

export interface SafePublishRecord {
  idempotencyKey: string;
  docId: string;
  destination: PublishDestination;
  title: string;
  status: SafePublishStatus;
  canonicalUrl: string;
  tabId?: string;
  bodyHash: string;
  updatedAt: string;
  message: string;
}

const AUTOMATION_RULE_KEY = 'aieb_publish_automation_rule_v1';
const SAFE_PUBLISH_RECORDS_KEY = 'aieb_safe_publish_records_v1';
const inFlightKeys = new Set<string>();

export const resetPublishWorkflowStateForTest = (): void => {
  inFlightKeys.clear();
};

export const probe3FConnectionState = async (): Promise<ThreeFConnectionState> => {
  try {
    if (isTauriAppPlatform()) {
      const res = await invoke<ThreeFConnectionProbeRaw>('probe_3f_browser_connection');
      if (res && typeof res.state === 'string') {
        return {
          installed: Boolean(res.installed),
          credentialsConfigured: Boolean(res.credentialsConfigured),
          connected: Boolean(res.connected),
          state: normalize3FState(res.state),
          activeUrl: res.activeUrl ?? null,
          title: res.title ?? null,
          tabId: res.tabId ?? null,
          message: res.message || '3F Browser 상태 확인 완료',
        };
      }
    }
  } catch (err) {
    return {
      installed: false,
      credentialsConfigured: false,
      connected: false,
      state: 'disconnected',
      message: `3F Browser 연결 확인 실패: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
  return {
    installed: false,
    credentialsConfigured: false,
    connected: false,
    state: 'not_installed',
    message: '웹 미리보기 환경에서는 3F Browser 로컬 파이프에 연결할 수 없습니다.',
  };
};

interface ThreeFConnectionProbeRaw {
  installed?: boolean;
  credentialsConfigured?: boolean;
  connected?: boolean;
  state?: string;
  activeUrl?: string | null;
  title?: string | null;
  tabId?: string | null;
  message?: string;
}

const normalize3FState = (state: string): ThreeFConnectionState['state'] => {
  if (state === 'connected' || state === 'disconnected' || state === 'credentials_missing') {
    return state;
  }
  return 'not_installed';
};

export const probeSecomContractState = async (): Promise<SecomContractState> => {
  try {
    if (isTauriAppPlatform()) {
      const res = await invoke<SecomContractProbeRaw>('probe_secom_publish_contract');
      if (res && typeof res.state === 'string') {
        return {
          installed: Boolean(res.installed),
          contractApproved: Boolean(res.contractApproved),
          state:
            res.state === 'ready' || res.state === 'contract_pending'
              ? res.state
              : 'not_installed',
          endpointType: res.endpointType ?? null,
          bridgeReady: Boolean(res.bridgeReady),
          bridgePort: typeof res.bridgePort === 'number' ? res.bridgePort : null,
          message: res.message || 'Secom Career Desk 계약 상태 확인 완료',
        };
      }
    }
  } catch (err) {
    return {
      installed: false,
      contractApproved: false,
      state: 'contract_pending',
      bridgeReady: false,
      bridgePort: null,
      message: `Secom 계약 확인 오류: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
  return {
    installed: false,
    contractApproved: false,
    state: 'not_installed',
    bridgeReady: false,
    bridgePort: null,
    message: 'Secom Career Desk 승인된 웹 포스팅 계약이 아직 연결되지 않았습니다.',
  };
};

interface SecomContractProbeRaw {
  installed?: boolean;
  contractApproved?: boolean;
  state?: string;
  endpointType?: string | null;
  bridgeReady?: boolean;
  bridgePort?: number | null;
  message?: string;
}

export const handoffPostToSecom = async (payload: {
  idempotencyKey: string;
  docId: string;
  title: string;
  subtitle: string;
  body: string;
  platform?: string;
  targetUrl?: string;
}): Promise<SecomPublishHandoffResult> => {
  if (!isTauriAppPlatform()) {
    throw new Error('웹 미리보기 환경에서는 Secom Career Desk 로컬 브리지에 연결할 수 없습니다.');
  }
  return invoke<SecomPublishHandoffResult>('handoff_post_to_secom', {
    idempotencyKey: payload.idempotencyKey,
    docId: payload.docId,
    title: payload.title,
    subtitle: payload.subtitle,
    body: payload.body,
    platform: payload.platform ?? 'secom_desk',
    targetUrl: payload.targetUrl ?? null,
  });
};

export const buildIdempotencyKey = (
  docId: string,
  destination: PublishDestination,
  bodyHash: string,
): string => `${docId}:${destination}:${bodyHash}`;

export const buildFormattedPublishPreview = (
  doc: { id: string; title: string; subtitle?: string; body: string },
  destination: PublishDestination,
): FormattedPublishPreview => {
  const title = (doc.title || '무제').trim() || '무제';
  const subtitle = (doc.subtitle || '').trim();
  const formattedBody = (doc.body || '').replace(/\r\n/g, '\n').trim();
  const charCount = formattedBody.replace(/\s+/g, '').length;
  const wordCount = formattedBody ? formattedBody.split(/\s+/).length : 0;
  const imageMatches = formattedBody.match(/!\[[^\]]*\]\([^)]+\)/g);
  const imageCount = imageMatches ? imageMatches.length : 0;
  const bodyHash = hashNoteContent(title, formattedBody);
  const meta = PUBLISH_DESTINATIONS.find((d) => d.id === destination);

  return {
    destination,
    title,
    subtitle,
    formattedBody,
    charCount,
    wordCount,
    imageCount,
    bodyHash,
    idempotencyKey: buildIdempotencyKey(doc.id || 'active', destination, bodyHash),
    isExternal: meta?.isExternal ?? true,
  };
};

export const loadPublishAutomationRule = (): PublishAutomationRule => {
  if (typeof window === 'undefined') {
    return { enabled: false, scope: 'manual_only', stoppedAt: null };
  }
  try {
    const raw = window.localStorage.getItem(AUTOMATION_RULE_KEY);
    if (!raw) return { enabled: false, scope: 'manual_only', stoppedAt: null };
    const parsed = JSON.parse(raw) as Partial<PublishAutomationRule>;
    return {
      enabled: Boolean(parsed.enabled) && parsed.scope === 'draft_only',
      scope: parsed.scope === 'draft_only' ? 'draft_only' : 'manual_only',
      stoppedAt: typeof parsed.stoppedAt === 'string' ? parsed.stoppedAt : null,
    };
  } catch {
    return { enabled: false, scope: 'manual_only', stoppedAt: null };
  }
};

export const savePublishAutomationRule = (rule: PublishAutomationRule): PublishAutomationRule => {
  const normalized: PublishAutomationRule = {
    enabled: rule.enabled && rule.scope === 'draft_only',
    scope: rule.scope === 'draft_only' ? 'draft_only' : 'manual_only',
    stoppedAt: rule.stoppedAt,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AUTOMATION_RULE_KEY, JSON.stringify(normalized));
    } catch {}
  }
  return normalized;
};

export const stopPublishAutomationRule = (): PublishAutomationRule =>
  savePublishAutomationRule({
    enabled: false,
    scope: 'manual_only',
    stoppedAt: new Date().toISOString(),
  });

export const loadSafePublishRecords = (): Record<string, SafePublishRecord> => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SAFE_PUBLISH_RECORDS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, SafePublishRecord>) : {};
  } catch {
    return {};
  }
};

export const saveSafePublishRecord = (
  rec: SafePublishRecord,
): Record<string, SafePublishRecord> => {
  const all = loadSafePublishRecords();
  all[`${rec.docId}:${rec.destination}`] = rec;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SAFE_PUBLISH_RECORDS_KEY, JSON.stringify(all));
    } catch {}
  }
  return all;
};

export interface ExecuteSafePublishInput {
  doc: { id: string; title: string; subtitle?: string; body: string };
  destination: PublishDestination;
  confirmed: boolean;
  targetUrl?: string;
  automationRule?: PublishAutomationRule;
}

export interface ExecuteSafePublishDeps {
  publishTo3F?: typeof publishCurrentNoteTo3F;
  probeSecom?: typeof probeSecomContractState;
  handoffToSecom?: typeof handoffPostToSecom;
}

export const executeSafePublish = async (
  input: ExecuteSafePublishInput,
  deps?: ExecuteSafePublishDeps,
): Promise<{
  record: SafePublishRecord;
  records: Record<string, SafePublishRecord>;
  isIdempotentHit: boolean;
}> => {
  const preview = buildFormattedPublishPreview(input.doc, input.destination);
  const existingRecords = loadSafePublishRecords();
  const existing = existingRecords[`${input.doc.id}:${input.destination}`];
  const isIdempotentHit = Boolean(
    existing &&
      existing.idempotencyKey === preview.idempotencyKey &&
      (existing.status === 'draft_saved' ||
        existing.status === 'injected_draft' ||
        existing.status === 'handoff_staged'),
  );

  if (inFlightKeys.has(preview.idempotencyKey)) {
    const record: SafePublishRecord = {
      idempotencyKey: preview.idempotencyKey,
      docId: input.doc.id,
      destination: input.destination,
      title: preview.title,
      status: 'duplicate_in_flight',
      canonicalUrl: existing?.canonicalUrl || '',
      bodyHash: preview.bodyHash,
      updatedAt: new Date().toISOString(),
      message: '동일한 원고에 대한 발행 요청이 이미 진행 중입니다.',
    };
    return { record, records: existingRecords, isIdempotentHit };
  }

  const rule = input.automationRule ?? loadPublishAutomationRule();
  const autoDraftPermitted = rule.enabled && rule.scope === 'draft_only';

  if (preview.isExternal && !input.confirmed && !autoDraftPermitted) {
    const record: SafePublishRecord = {
      idempotencyKey: preview.idempotencyKey,
      docId: input.doc.id,
      destination: input.destination,
      title: preview.title,
      status: 'confirmation_required',
      canonicalUrl: existing?.canonicalUrl || '',
      bodyHash: preview.bodyHash,
      updatedAt: new Date().toISOString(),
      message: '외부 플랫폼으로 전송하기 전에 명시적 사용자 확인이 필요합니다.',
    };
    return { record, records: existingRecords, isIdempotentHit };
  }

  if (input.destination === 'draft_sandbox') {
    const canonicalUrl = `aieb://draft/${encodeURIComponent(input.doc.id || 'active')}`;
    const record: SafePublishRecord = {
      idempotencyKey: preview.idempotencyKey,
      docId: input.doc.id,
      destination: 'draft_sandbox',
      title: preview.title,
      status: 'draft_saved',
      canonicalUrl,
      bodyHash: preview.bodyHash,
      updatedAt: new Date().toISOString(),
      message: isIdempotentHit
        ? '동일한 로컬 초안이 이미 최신 상태로 검증되었습니다 (안전 재시도).'
        : '로컬 테스트/초안 샌드박스에 안전하게 저장되었습니다.',
    };
    const records = saveSafePublishRecord(record);
    return { record, records, isIdempotentHit };
  }

  if (input.destination === 'secom_desk') {
    const probeSecom = deps?.probeSecom ?? probeSecomContractState;
    const secomState = await probeSecom();
    if (!secomState.contractApproved) {
      const record: SafePublishRecord = {
        idempotencyKey: preview.idempotencyKey,
        docId: input.doc.id,
        destination: 'secom_desk',
        title: preview.title,
        status: 'contract_pending',
        canonicalUrl: '',
        bodyHash: preview.bodyHash,
        updatedAt: new Date().toISOString(),
        message: secomState.message,
      };
      const records = saveSafePublishRecord(record);
      return { record, records, isIdempotentHit };
    }

    inFlightKeys.add(preview.idempotencyKey);
    try {
      const handoffFn = deps?.handoffToSecom ?? handoffPostToSecom;
      const res = await handoffFn({
        idempotencyKey: preview.idempotencyKey,
        docId: input.doc.id,
        title: preview.title,
        subtitle: preview.subtitle,
        body: preview.formattedBody,
        platform: 'secom_desk',
        targetUrl: input.targetUrl,
      });
      const record: SafePublishRecord = {
        idempotencyKey: preview.idempotencyKey,
        docId: input.doc.id,
        destination: 'secom_desk',
        title: preview.title,
        status: 'handoff_staged',
        canonicalUrl: res.canonicalUrl || '',
        bodyHash: preview.bodyHash,
        updatedAt: new Date().toISOString(),
        message: res.message || 'Secom Career Desk 핸드오프 완료',
      };
      const records = saveSafePublishRecord(record);
      return {
        record,
        records,
        isIdempotentHit: isIdempotentHit || Boolean(res.idempotentHit),
      };
    } catch (err) {
      const record: SafePublishRecord = {
        idempotencyKey: preview.idempotencyKey,
        docId: input.doc.id,
        destination: 'secom_desk',
        title: preview.title,
        status: 'error',
        canonicalUrl: existing?.canonicalUrl || '',
        bodyHash: preview.bodyHash,
        updatedAt: new Date().toISOString(),
        message: err instanceof Error ? err.message : String(err),
      };
      const records = saveSafePublishRecord(record);
      return { record, records, isIdempotentHit };
    } finally {
      inFlightKeys.delete(preview.idempotencyKey);
    }
  }

  inFlightKeys.add(preview.idempotencyKey);
  try {
    const publishFn = deps?.publishTo3F ?? publishCurrentNoteTo3F;
    const platform = input.destination as PublishPlatform;
    const res = await publishFn(
      platform,
      {
        id: input.doc.id,
        title: preview.title,
        subtitle: preview.subtitle,
        body: preview.formattedBody,
      },
      input.targetUrl ? { targetUrl: input.targetUrl } : undefined,
    );

    const pubResult: Publish3FResult = res.result;
    const status: SafePublishStatus = pubResult.needsLogin
      ? 'needs_login'
      : pubResult.injected || pubResult.success
        ? 'injected_draft'
        : 'error';
    const canonicalUrl = pubResult.url || res.record.url || getDefaultPublishUrl(platform);
    const record: SafePublishRecord = {
      idempotencyKey: preview.idempotencyKey,
      docId: input.doc.id,
      destination: input.destination,
      title: preview.title,
      status,
      canonicalUrl,
      tabId: pubResult.tabId || res.record.tabId,
      bodyHash: preview.bodyHash,
      updatedAt: new Date().toISOString(),
      message: pubResult.note || '3F 브라우저 초안 주입 완료',
    };
    const records = saveSafePublishRecord(record);
    return { record, records, isIdempotentHit };
  } catch (err) {
    const record: SafePublishRecord = {
      idempotencyKey: preview.idempotencyKey,
      docId: input.doc.id,
      destination: input.destination,
      title: preview.title,
      status: 'error',
      canonicalUrl: existing?.canonicalUrl || '',
      bodyHash: preview.bodyHash,
      updatedAt: new Date().toISOString(),
      message: err instanceof Error ? err.message : String(err),
    };
    const records = saveSafePublishRecord(record);
    return { record, records, isIdempotentHit };
  } finally {
    inFlightKeys.delete(preview.idempotencyKey);
  }
};
