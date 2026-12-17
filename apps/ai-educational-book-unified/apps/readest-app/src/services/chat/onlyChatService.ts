import { invoke } from '@tauri-apps/api/core';

export interface OnlyChatEndpoint {
  url: string;
  pid: number;
  port: number;
}

export type FeedbackActionType =
  | 'polish' | 'critique' | 'enrich' | 'concise' | 'chat'
  | 'publish_brunch' | 'publish_naver';

export type PublishPlatform = 'brunch' | 'naver' | 'tistory' | 'velog' | 'medium' | 'custom';

export const PUBLISH_PLATFORM_LABELS: Record<PublishPlatform, string> = {
  brunch: '브런치스토리',
  naver: '네이버 블로그',
  velog: '벨로그',
  tistory: '티스토리',
  medium: '미디엄',
  custom: '외부 블로그',
};

export const getDefaultPublishUrl = (platform: PublishPlatform): string => {
  switch (platform) {
    case 'naver':
      return 'https://blog.naver.com/GoBlogWrite.naver';
    case 'velog':
      return 'https://velog.io/write';
    case 'medium':
      return 'https://medium.com/new-story';
    case 'tistory':
      return 'https://www.tistory.com/';
    case 'brunch':
    default:
      return 'https://brunch.co.kr/write';
  }
};

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actionType?: FeedbackActionType;
  suggestedText?: string | null;
  timestamp: number;
  attachedDocNames?: string[];
}

const ACTION_PROMPTS: Record<FeedbackActionType, string> = {
  polish:
    '당신은 출판 전문 윤문 에디터입니다. 아래 집필 중인 책의 원고를 분석하여 맞춤법, 띄어쓰기, 어색한 조사 및 비문을 바로잡고, 문맥이 매끄럽고 신뢰감 있게 흐르도록 교정해 주세요. 교정된 전체 본문은 반드시 ```markdown 코드 블록 안에 담아 제시해 주세요.',
  critique:
    '당신은 숙련된 도서 기획자 및 편집장입니다. 아래 책 원고의 구성, 논리 전개, 독자 몰입도, 문단의 호흡을 냉철하게 분석하고 구체적인 피드백과 개선 방향을 친절하게 제시해 주세요. 만약 대안 본문이 있다면 ```markdown 코드 블록에 담아주세요.',
  enrich:
    '당신은 베스트셀러 작가이자 문장가입니다. 아래 원고의 표현을 더욱 생생하고 감성적이며 지적인 어휘로 풍부하게 다듬어 주세요. 은유와 감각적인 묘사를 자연스럽게 가미해 주시고, 수정된 전체 본문은 반드시 ```markdown 코드 블록 안에 담아 제시해 주세요.',
  concise:
    '당신은 간결하고 명확한 문장을 추구하는 전문 교열자입니다. 아래 원고의 중복된 표현, 군더더기, 불필요하게 늘어지는 문장을 깔끔하고 전달력 높게 압축해 주세요. 압축된 전체 본문은 반드시 ```markdown 코드 블록 안에 담아 제시해 주세요.',
  chat:
    '당신은 작가의 집필을 돕는 친절하고 명민한 AI 파트너 Only Chat입니다. 사용자의 질문과 요구사항에 성실하고 통찰력 있게 답변해 주세요. 원고 수정안이 있다면 ```markdown 코드 블록에 담아주세요.',
  publish_brunch:
    '브런치스토리 발행을 준비하도록 원고를 제목, 부제, 인트로, 본문 소제목 구조로 다듬어 주세요. 최종 원고를 ```markdown 코드 블록에 담고 로그인, 원고 붙여넣기, 발행 옵션 확인 절차를 안내하세요. 실제 발행은 사용자가 확인합니다.',
  publish_naver:
    '네이버 블로그 발행을 준비하도록 원고를 제목, 핵심 요약, 읽기 쉬운 문단과 소제목으로 다듬어 주세요. 최종 원고를 ```markdown 코드 블록에 담고 로그인, 원고 붙여넣기, 카테고리와 태그 확인 절차를 안내하세요. 실제 발행은 사용자가 확인합니다.',
};

export interface Publish3FResult {
  success: boolean;
  injected: boolean;
  needsLogin?: boolean;
  waitingForLogin?: boolean;
  autoLoginAttempted?: boolean;
  tabId?: string;
  imageCount?: number;
  url: string;
  note: string;
}

export interface Publish3FOptions {
  targetUrl?: string;
  tabId?: string;
  noteId?: string;
  overwrite?: boolean;
  autoLogin?: boolean;
}

/** Opens 3F.Browser at Brunch/Naver/other platform and auto-injects title & formatted manuscript body into the editor. */
export const publishManuscriptTo3F = async (
  platform: PublishPlatform,
  title: string,
  body: string,
  subtitle = '',
  targetUrlOrOptions?: string | Publish3FOptions,
): Promise<Publish3FResult> => {
  const opts: Publish3FOptions =
    typeof targetUrlOrOptions === 'string'
      ? { targetUrl: targetUrlOrOptions }
      : (targetUrlOrOptions ?? {});
  try {
    const { isTauriAppPlatform } = await import('@/services/environment');
    if (isTauriAppPlatform()) {
      const res = await invoke<Publish3FResult>('publish_to_brunch_via_3f', {
        platform,
        title,
        subtitle,
        body,
        ...(opts.targetUrl ? { targetUrl: opts.targetUrl } : {}),
        ...(opts.tabId ? { tabId: opts.tabId } : {}),
        ...(opts.noteId ? { noteId: opts.noteId } : {}),
        overwrite: opts.overwrite ?? true,
        autoLogin: opts.autoLogin ?? true,
      });
      if (res) {
        return res;
      }
    }
  } catch (err) {
    console.warn('[onlyChatService] publish_to_brunch_via_3f failed, falling back:', err);
  }
  const fallback = await launch3FPublishTarget(platform, opts.targetUrl);
  return {
    success: fallback.success,
    injected: false,
    needsLogin: false,
    url: fallback.url,
    note: fallback.note,
  };
};

export interface BrunchPublishRecord {
  key?: string;
  docId: string;
  platform?: PublishPlatform;
  title: string;
  url: string;
  tabId?: string;
  bodyHash: string;
  uploadedAt: string;
  injected: boolean;
}

export type PublishRecord = BrunchPublishRecord;

const BRUNCH_RECORDS_KEY = 'aieb_brunch_publish_records_v1';
const PUBLISH_RECORDS_V2_KEY = 'aieb_publish_records_v2';

export const getPublishRecordKey = (docId: string, platform: PublishPlatform = 'brunch'): string =>
  `${docId}:${platform}`;

const isLoginRedirectUrl = (url: string): boolean => {
  const lower = (url || '').toLowerCase();
  return (
    lower.includes('accounts.kakao.com') ||
    lower.includes('kauth.kakao.com') ||
    lower.includes('nid.naver.com') ||
    lower.includes('logins.daum.net') ||
    lower.includes('/login') ||
    lower.includes('/signin') ||
    lower.includes('/auth')
  );
};

export const hashNoteContent = (title: string, body: string): string => {
  const s = `${title.trim()}\n---\n${body.trim()}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${s.length}:${(h >>> 0).toString(16)}`;
};

export const loadBrunchPublishRecords = (): Record<string, BrunchPublishRecord> => {
  if (typeof window === 'undefined') return {};
  try {
    const rawV2 = window.localStorage.getItem(PUBLISH_RECORDS_V2_KEY);
    if (rawV2) {
      const parsedV2 = JSON.parse(rawV2);
      if (parsedV2 && typeof parsedV2 === 'object') {
        return parsedV2 as Record<string, BrunchPublishRecord>;
      }
    }
    const rawV1 = window.localStorage.getItem(BRUNCH_RECORDS_KEY);
    const parsedV1 = rawV1 ? JSON.parse(rawV1) : {};
    if (parsedV1 && typeof parsedV1 === 'object') {
      const migrated: Record<string, BrunchPublishRecord> = {};
      for (const [k, rec] of Object.entries(parsedV1 as Record<string, BrunchPublishRecord>)) {
        if (!rec || typeof rec !== 'object') continue;
        const docId = rec.docId || k;
        const platform: PublishPlatform = rec.platform || 'brunch';
        const recKey = getPublishRecordKey(docId, platform);
        migrated[recKey] = {
          ...rec,
          key: recKey,
          docId,
          platform,
        };
      }
      if (Object.keys(migrated).length > 0) {
        try {
          window.localStorage.setItem(PUBLISH_RECORDS_V2_KEY, JSON.stringify(migrated));
        } catch {}
      }
      return migrated;
    }
    return {};
  } catch {
    return {};
  }
};

export const findPublishRecordForDoc = (
  records: Record<string, BrunchPublishRecord>,
  docId: string,
  platform: PublishPlatform = 'brunch',
): BrunchPublishRecord | undefined => {
  const recKey = getPublishRecordKey(docId, platform);
  return records[recKey] ?? (platform === 'brunch' ? records[docId] : undefined);
};

export const saveBrunchPublishRecord = (rec: BrunchPublishRecord): Record<string, BrunchPublishRecord> => {
  const all = loadBrunchPublishRecords();
  const platform: PublishPlatform = rec.platform || 'brunch';
  const recKey = rec.key || getPublishRecordKey(rec.docId, platform);
  all[recKey] = {
    ...rec,
    key: recKey,
    platform,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PUBLISH_RECORDS_V2_KEY, JSON.stringify(all));
    } catch {}
  }
  return all;
};

export const publishCurrentNoteTo3F = async (
  platform: PublishPlatform,
  note: { id: string; title: string; body: string; subtitle?: string },
  options?: { targetUrl?: string },
): Promise<{
  result: Publish3FResult;
  record: PublishRecord;
  records: Record<string, PublishRecord>;
  isUpdate: boolean;
}> => {
  const existingAll = loadBrunchPublishRecords();
  const prevRec = findPublishRecordForDoc(existingAll, note.id, platform);
  const isUpdate = Boolean(prevRec);

  const cleanTitle = String(note.title || '무제').trim() || '무제';
  const cleanBody = String(note.body || '');

  const preferredUrl =
    options?.targetUrl ||
    (prevRec?.url && !isLoginRedirectUrl(prevRec.url) ? prevRec.url : undefined);

  const result = await publishManuscriptTo3F(platform, cleanTitle, cleanBody, note.subtitle ?? '', {
    targetUrl: preferredUrl,
    tabId: prevRec?.tabId,
    noteId: note.id,
    overwrite: true,
    autoLogin: true,
  });

  const resolvedUrl =
    result.url && !isLoginRedirectUrl(result.url)
      ? result.url
      : preferredUrl || getDefaultPublishUrl(platform);

  const nextRecord: PublishRecord = {
    key: getPublishRecordKey(note.id, platform),
    docId: note.id,
    platform,
    title: cleanTitle,
    url: resolvedUrl,
    tabId: result.tabId || prevRec?.tabId,
    bodyHash: hashNoteContent(cleanTitle, cleanBody),
    uploadedAt: new Date().toISOString(),
    injected: result.injected,
  };

  const records = saveBrunchPublishRecord(nextRecord);
  return { result, record: nextRecord, records, isUpdate };
};

export const openUrlIn3F = async (
  url: string,
  tabId?: string,
): Promise<{ ok: boolean; url: string; error?: string }> => {
  try {
    const { isTauriAppPlatform } = await import('@/services/environment');
    if (isTauriAppPlatform()) {
      const opened = await invoke<string>('open_url_in_3f', {
        url,
        ...(tabId ? { tabId } : {}),
      });
      return { ok: true, url: opened || url };
    }
  } catch (err) {
    return { ok: false, url, error: err instanceof Error ? err.message : String(err) };
  }
  if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer');
  return { ok: true, url };
};

export const get3FBrowserStatus = async (): Promise<{ activeUrl?: string; title?: string; tabId?: string } | null> => {
  try {
    const { isTauriAppPlatform } = await import('@/services/environment');
    if (isTauriAppPlatform()) {
      const data = await invoke<Record<string, unknown>>('get_3f_browser_status');
      const tabs = Array.isArray(data?.['tabs']) ? (data['tabs'] as Array<Record<string, unknown>>) : [];
      const activeTabFromList = tabs.find((t) => Boolean(t?.['active'])) ?? null;
      const tab = (data?.['activeTab'] && typeof data['activeTab'] === 'object')
        ? (data['activeTab'] as Record<string, unknown>)
        : activeTabFromList;
      const activeUrl =
        (typeof data?.['url'] === 'string' && data['url']) ||
        (typeof data?.['activeUrl'] === 'string' && data['activeUrl']) ||
        (typeof tab?.['url'] === 'string' && tab['url']) ||
        '';
      const title =
        (typeof data?.['title'] === 'string' && data['title']) ||
        (typeof tab?.['title'] === 'string' && tab['title']) ||
        '';
      const tabId =
        (typeof data?.['tabId'] === 'string' && data['tabId']) ||
        (typeof tab?.['tabId'] === 'string' && tab['tabId']) ||
        '';
      return { activeUrl, title, ...(tabId ? { tabId } : {}) };
    }
  } catch {}
  return null;
};

export interface BatchBrunchProgress {
  current: number;
  total: number;
  title: string;
  injected: boolean;
}

export interface BatchBrunchResult {
  status: 'empty' | 'needs_login' | 'completed';
  mode: 'single_reupload' | 'batch_diff';
  completedCount: number;
  totalCount: number;
  injectedCount: number;
  records: Record<string, BrunchPublishRecord>;
  note: string;
}

/** Smart Brunch 3F publisher (kept for batch retry compatibility). */
export const publishAllNotesToBrunch3F = async (
  notes: Array<{ id: string; title: string; body: string }>,
  onProgress?: (p: BatchBrunchProgress) => void,
  options?: { activeDocId?: string; forceAll?: boolean },
): Promise<BatchBrunchResult> => {
  const valid = notes
    .map((n) => ({
      id: n.id,
      title: String(n.title || '제목 없는 노트').trim() || '제목 없는 노트',
      body: String(n.body || '').trim(),
    }))
    .filter((n) => n.body.length > 0 || n.title !== '제목 없는 노트');

  let records = loadBrunchPublishRecords();

  if (!valid.length) {
    return {
      status: 'empty',
      mode: 'batch_diff',
      completedCount: 0,
      totalCount: 0,
      injectedCount: 0,
      records,
      note: '올릴 노트가 비어 있습니다. 노트에 내용을 작성한 뒤 다시 눌러 주세요.',
    };
  }

  let targets = valid;
  let mode: 'single_reupload' | 'batch_diff' = 'batch_diff';

  if (!options?.forceAll && options?.activeDocId) {
    const activeItem = valid.find((n) => n.id === options.activeDocId);
    if (activeItem) {
      targets = [activeItem];
      mode = 'single_reupload';
    }
  }

  let injectedCount = 0;
  for (let i = 0; i < targets.length; i += 1) {
    const item = targets[i]!;
    onProgress?.({ current: i + 1, total: targets.length, title: item.title, injected: false });
    const prevRec = findPublishRecordForDoc(records, item.id, 'brunch');
    const res = await publishManuscriptTo3F('brunch', item.title, item.body, '', {
      targetUrl: prevRec?.url && !isLoginRedirectUrl(prevRec.url) ? prevRec.url : undefined,
      tabId: prevRec?.tabId,
      noteId: item.id,
      overwrite: true,
      autoLogin: true,
    });
    if (res.needsLogin) {
      return {
        status: 'needs_login',
        mode,
        completedCount: i,
        totalCount: targets.length,
        injectedCount,
        records,
        note: res.note,
      };
    }
    if (res.injected) injectedCount += 1;
    records = saveBrunchPublishRecord({
      key: getPublishRecordKey(item.id, 'brunch'),
      docId: item.id,
      platform: 'brunch',
      title: item.title,
      url: res.url && !isLoginRedirectUrl(res.url) ? res.url : (prevRec?.url || 'https://brunch.co.kr/write'),
      tabId: res.tabId || prevRec?.tabId,
      bodyHash: hashNoteContent(item.title, item.body),
      uploadedAt: new Date().toISOString(),
      injected: res.injected,
    });
    onProgress?.({ current: i + 1, total: targets.length, title: item.title, injected: res.injected });
    if (i < targets.length - 1) {
      await new Promise((r) => setTimeout(r, 600));
    }
  }

  return {
    status: 'completed',
    mode,
    completedCount: targets.length,
    totalCount: targets.length,
    injectedCount,
    records,
    note: mode === 'single_reupload'
      ? `✅ "${targets[0]?.title}" 노트를 브런치 에디터에 최신 내용으로 올렸습니다! 아래 바로가기로 언제든 이동할 수 있어요.`
      : `✅ 총 ${targets.length}개 노트를 3F 브라우저 브런치 에디터에 자동 입력했습니다 (${injectedCount}개 본문 주입 완료). 아래 바로가기 목록에 저장되었어요.`,
  };
};

/** Opens the restored publishing destination. It never submits a post. */
export const launch3FPublishTarget = async (
  platform: PublishPlatform,
  customUrl?: string,
): Promise<{ success: boolean; url: string; note: string }> => {
  const url = customUrl || getDefaultPublishUrl(platform);
  try {
    const { isTauriAppPlatform } = await import('@/services/environment');
    if (isTauriAppPlatform()) {
      const { openWebBrowser } = await import('@/services/webBrowser/webBrowser');
      const { getWebBrowserOptions } = await import('@/services/webBrowser/webBrowserOptions');
      await openWebBrowser(url, getWebBrowserOptions((key) => key, false));
      return { success: true, url, note: '인앱 글쓰기 창을 닫았습니다.' };
    }
    if (typeof window !== 'undefined') {
      const opened = window.open(url, '_blank');
      if (opened) {
        opened.opener = null;
        return { success: true, url, note: '글쓰기 창을 열었습니다.' };
      }
    }
    return { success: false, url, note: '글쓰기 창을 열지 못했습니다.' };
  } catch {
    return { success: false, url, note: '글쓰기 창을 열지 못했습니다.' };
  }
};

let cachedEndpoint: OnlyChatEndpoint | null = null;
let activeSessionId: string | null = null;

export const discoverEndpoint = async (): Promise<OnlyChatEndpoint> => {
  if (cachedEndpoint) {
    try {
      const res = await fetch(`${cachedEndpoint.url}/api/health`, {
        headers: { Origin: cachedEndpoint.url },
      });
      if (res.ok) return cachedEndpoint;
    } catch {
      cachedEndpoint = null;
    }
  }

  // 1. Try Tauri invoke command
  try {
    const ep = await invoke<OnlyChatEndpoint>('get_only_chat_endpoint');
    if (ep?.url) {
      cachedEndpoint = ep;
      return ep;
    }
  } catch {
    // Continue to standard fallback
  }

  // 2. Try common local endpoints
  const candidates = [
    'http://127.0.0.1:50471',
    'http://127.0.0.1:18880',
    'http://127.0.0.1:54321',
  ];

  for (const candidate of candidates) {
    try {
      const res = await fetch(`${candidate}/api/health`, {
        headers: { Origin: candidate },
        signal: AbortSignal.timeout(3500),
      });
      if (res.ok) {
        const ep: OnlyChatEndpoint = { url: candidate, pid: 0, port: 0 };
        cachedEndpoint = ep;
        return ep;
      }
    } catch {
      // Continue
    }
  }

  // 3. Fallback to router port
  return { url: 'http://127.0.0.1:18880', pid: 0, port: 18880 };
};

export interface AiSetupStatus {
  routerInstalled: boolean;
  routerRunning: boolean;
  routerUrl: string;
  routerVersion?: string | null;
  readyAccountsCount: number;
  onlyChatInstalled: boolean;
  onlyChatRunning: boolean;
}

export interface AiSetupResult {
  ok: boolean;
  installed: boolean;
  running: boolean;
  source: string;
  downloadPageUrl?: string | null;
  message: string;
}

export interface AccountChainEntry {
  id: string;
  name?: string;
  rank: number;
  enabled: boolean;
  provider: string;
  model: string;
  remainingPercent?: number | null;
  usageState?: string | null;
  quotaCheckedAt?: number | null;
  quotaErrorCode?: string | null;
  availability?: string | null;
}

export interface AccountChainResponse {
  apiVersion?: number;
  revision?: number;
  enabled?: boolean;
  thresholdPercent?: number;
  activeAccountId?: string | null;
  accounts: AccountChainEntry[];
}

const ACCOUNT_COOLDOWN_MS = 60_000;
const failedAccountUntil = new Map<string, { until: number; revision?: number }>();

const BLOCKED_AVAILABILITY_STATES = new Set([
  'authentication_required',
  'auth_required',
  'unavailable',
  'exhausted',
  'error',
  'disabled',
]);

const BLOCKED_USAGE_STATES = new Set([
  'authentication_required',
  'auth_required',
  'unavailable',
  'exhausted',
]);

const BLOCKED_QUOTA_ERROR_CODES = new Set([
  'authentication_required',
  'auth_required',
  'refresh_failed',
  'quota_exceeded',
]);

export const resetAccountChainFallbackStateForTest = (): void => {
  failedAccountUntil.clear();
};

export const isAccountChainEntryUsable = (
  entry: AccountChainEntry,
  thresholdPercent = 10,
): { usable: boolean; reason?: string } => {
  if (!entry.enabled) {
    return { usable: false, reason: 'disabled' };
  }
  const availability = (entry.availability || '').trim().toLowerCase();
  if (BLOCKED_AVAILABILITY_STATES.has(availability)) {
    return { usable: false, reason: availability };
  }
  const usageState = (entry.usageState || '').trim().toLowerCase();
  if (BLOCKED_USAGE_STATES.has(usageState)) {
    return { usable: false, reason: usageState };
  }
  const quotaErrorCode = (entry.quotaErrorCode || '').trim().toLowerCase();
  if (BLOCKED_QUOTA_ERROR_CODES.has(quotaErrorCode)) {
    return { usable: false, reason: quotaErrorCode };
  }
  if (typeof entry.remainingPercent === 'number' && entry.remainingPercent <= thresholdPercent) {
    return { usable: false, reason: 'below_threshold' };
  }
  return { usable: true };
};

export const selectAccountChainCandidates = (
  chain: AccountChainResponse | null | undefined,
): AccountChainEntry[] => {
  if (!chain || chain.enabled === false || !Array.isArray(chain.accounts)) {
    return [];
  }
  const threshold = typeof chain.thresholdPercent === 'number' ? chain.thresholdPercent : 10;
  return [...chain.accounts]
    .sort((a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER))
    .filter((entry) => isAccountChainEntryUsable(entry, threshold).usable);
};

export const formatRouterModelId = (entry: Pick<AccountChainEntry, 'provider' | 'model'>): string => {
  const model = (entry.model || '').trim();
  const provider = (entry.provider || '').trim();
  if (!model) return provider ? `${provider}/auto` : 'codex-app-server/auto';
  if (model.includes('/')) return model;
  return provider ? `${provider}/${model}` : model;
};

export const fetchAccountChain = async (): Promise<AccountChainResponse | null> => {
  try {
    return await aiRouterProxy<AccountChainResponse>('GET', '/api/v1/account-chain');
  } catch {
    return null;
  }
};

export const callAiRouterWithFallback = async (
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  defaultModel = 'codex-app-server/auto',
): Promise<{ content: string; modelUsed: string; accountId?: string }> => {
  const chain = await fetchAccountChain();
  const candidates = selectAccountChainCandidates(chain);
  const now = Date.now();
  const revision = chain?.revision;

  const isInCooldown = (accountId: string): boolean => {
    const rec = failedAccountUntil.get(accountId);
    if (!rec) return false;
    if (revision !== undefined && rec.revision !== undefined && rec.revision !== revision) {
      failedAccountUntil.delete(accountId);
      return false;
    }
    if (now >= rec.until) {
      failedAccountUntil.delete(accountId);
      return false;
    }
    return true;
  };

  const activeCandidates = candidates.filter((c) => !isInCooldown(c.id));
  const ordered = activeCandidates.length > 0 ? activeCandidates : candidates;

  const attempts: Array<{ model: string; accountId?: string }> =
    ordered.length > 0
      ? ordered.map((c) => ({ model: formatRouterModelId(c), accountId: c.id }))
      : [{ model: defaultModel }];

  let lastError: unknown = null;
  for (const attempt of attempts) {
    try {
      const data = await aiRouterProxy<{
        choices?: Array<{ message?: { content?: string } }>;
      }>('POST', '/v1/chat/completions', {
        model: attempt.model,
        messages,
        stream: false,
        ...(attempt.accountId ? { accountId: attempt.accountId } : {}),
      });
      const content = data.choices?.[0]?.message?.content;
      if (typeof content === 'string' && content.trim().length > 0) {
        if (attempt.accountId) {
          failedAccountUntil.delete(attempt.accountId);
        }
        return { content, modelUsed: attempt.model, accountId: attempt.accountId };
      }
      throw new Error(`Empty router response for ${attempt.model}`);
    } catch (err) {
      lastError = err;
      if (attempt.accountId) {
        failedAccountUntil.set(attempt.accountId, {
          until: Date.now() + ACCOUNT_COOLDOWN_MS,
          revision,
        });
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('All AI Router account-chain candidates failed');
};

export const aiRouterProxy = async <T = Record<string, unknown>>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> => {
  const { isTauriAppPlatform } = await import('@/services/environment');
  if (isTauriAppPlatform()) {
    return invoke<T>('ai_router_proxy', {
      method,
      path,
      ...(body !== undefined ? { body } : {}),
    });
  }
  const res = await fetch(`http://127.0.0.1:18880${path}`, {
    method,
    ...(body !== undefined
      ? {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!res.ok) {
    throw new Error(`AI Router HTTP ${res.status}`);
  }
  return (await res.json()) as T;
};

export const getAiSetupStatus = async (): Promise<AiSetupStatus> => {
  try {
    const { isTauriAppPlatform } = await import('@/services/environment');
    if (isTauriAppPlatform()) {
      return await invoke<AiSetupStatus>('get_ai_setup_status');
    }
  } catch {}
  try {
    const disc = await aiRouterProxy<{ packageVersion?: string }>('GET', '/api/v1/discovery');
    return {
      routerInstalled: true,
      routerRunning: true,
      routerUrl: 'http://127.0.0.1:18880',
      routerVersion: disc.packageVersion ?? null,
      readyAccountsCount: 0,
      onlyChatInstalled: false,
      onlyChatRunning: false,
    };
  } catch {
    return {
      routerInstalled: false,
      routerRunning: false,
      routerUrl: 'http://127.0.0.1:18880',
      routerVersion: null,
      readyAccountsCount: 0,
      onlyChatInstalled: false,
      onlyChatRunning: false,
    };
  }
};

export const installOrSetupAiApp = async (): Promise<AiSetupResult> => {
  const { isTauriAppPlatform } = await import('@/services/environment');
  if (isTauriAppPlatform()) {
    return invoke<AiSetupResult>('install_or_setup_ai_app');
  }
  return {
    ok: false,
    installed: false,
    running: false,
    source: 'web',
    downloadPageUrl: 'https://github.com/delight0517/only-chat/releases',
    message: '데스크톱 앱(Windows)에서 자동 설치 및 셋업을 지원합니다.',
  };
};

export const checkOnlyChatServiceStatus = async (): Promise<{
  connected: boolean;
  serviceName: string;
  url: string;
}> => {
  try {
    const ep = await discoverEndpoint();
    if (!ep.url.includes('18880')) {
      const res = await fetch(`${ep.url}/api/health`, {
        headers: { Origin: ep.url },
      }).catch(() => null);
      if (res?.ok) {
        return { connected: true, serviceName: 'Only Chat', url: ep.url };
      }
    }
    const routerDisc = await aiRouterProxy<{ service?: string }>('GET', '/api/v1/discovery').catch(() => null);
    if (routerDisc) {
      return { connected: true, serviceName: 'AI Router 연결됨', url: 'http://127.0.0.1:18880' };
    }
    return { connected: false, serviceName: 'AI 미연결 (클릭해 설정)', url: ep.url };
  } catch {
    return { connected: false, serviceName: '오프라인 (클릭해 설정)', url: '' };
  }
};

const getOnlyChatSession = async (endpoint: OnlyChatEndpoint): Promise<string> => {
  if (activeSessionId) return activeSessionId;
  const res = await fetch(`${endpoint.url}/api/sessions/new`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: endpoint.url,
    },
    body: JSON.stringify({}),
    signal: AbortSignal.timeout(3500),
  });
  if (!res.ok) {
    throw new Error(`Only Chat session creation failed (${res.status})`);
  }
  const data = (await res.json()) as { session?: { sessionId?: string } };
  const sid = data.session?.sessionId;
  if (!sid) throw new Error('No session ID returned from Only Chat');
  activeSessionId = sid;
  return sid;
};

export const extractSuggestedManuscript = (
  text: string,
): { explanation: string; suggestedText: string | null } => {
  if (!text) return { explanation: '', suggestedText: null };

  // Match ```markdown ... ``` or ``` ... ```
  const codeBlockRegex = /```(?:markdown|md)?\s*([\s\S]*?)```/i;
  const match = text.match(codeBlockRegex);

  if (match && match[1]?.trim()) {
    const suggestedText = match[1].trim();
    // Explanation is the surrounding text without the code block
    const explanation = text.replace(codeBlockRegex, '').trim();
    return { explanation, suggestedText };
  }

  return { explanation: text, suggestedText: null };
};

export interface AiActionBlock {
  type: 'PUBLISH_BRUNCH' | 'PUBLISH_NAVER' | 'UPDATE_SETTINGS';
  payload: Record<string, unknown>;
}

export const extractAiActionBlocks = (text: string): AiActionBlock[] => {
  if (!text) return [];
  const actions: AiActionBlock[] = [];
  const regex = /<<<AIEB_ACTION:(PUBLISH_BRUNCH|PUBLISH_NAVER|UPDATE_SETTINGS)>>>([\s\S]*?)<<<END_AIEB_ACTION>>>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const type = match[1] as AiActionBlock['type'];
    const rawJson = (match[2] || '').trim();
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        actions.push({ type, payload: parsed as Record<string, unknown> });
      }
    } catch {
      // Ignore malformed action block
    }
  }
  return actions;
};

export interface AttachedDocumentContext {
  name: string;
  content: string;
  pageCount?: number;
}

export const requestManuscriptFeedbackStream = async ({
  manuscriptTitle,
  manuscriptBody,
  prompt,
  actionType,
  conversationHistory,
  pastContextSnippets,
  attachedDocuments,
  onDelta,
}: {
  manuscriptTitle: string;
  manuscriptBody: string;
  prompt: string;
  actionType: FeedbackActionType;
  conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
  pastContextSnippets?: string[];
  attachedDocuments?: AttachedDocumentContext[];
  onDelta: (chunk: string) => void;
}): Promise<string> => {
  const ep = await discoverEndpoint();
  const systemInstruction = ACTION_PROMPTS[actionType] || ACTION_PROMPTS.chat;

  const promptSections = [
    `[지시사항]\n${systemInstruction}\n\n[전체 제어 권한 안내]\n당신은 AIEB(AI Educational Book)의 모든 기능(원고 수정, 브런치 출간, 네이버 블로그 출간, 앱 설정 변경)을 직접 실행할 수 있는 최고 권한 AI입니다. 사용자가 출간이나 설정 변경을 요청하면, 설명과 함께 아래 형식의 JSON 액션 블록을 출력하세요.\n- 브런치 출간/채우기: <<<AIEB_ACTION:PUBLISH_BRUNCH>>>{"title":"제목","subtitle":"부제","body":"본문"}<<<END_AIEB_ACTION>>>\n- 네이버 출간/채우기: <<<AIEB_ACTION:PUBLISH_NAVER>>>{"title":"제목","body":"본문"}<<<END_AIEB_ACTION>>>\n- 앱 설정 변경(예: themeMode, isDarkMode 등): <<<AIEB_ACTION:UPDATE_SETTINGS>>>{"themeMode":"dark"}<<<END_AIEB_ACTION>>>`,
    `[현재 책 제목]\n${manuscriptTitle || '무제'}`,
    `[현재 집필 중인 원고 본문]\n${manuscriptBody || '(본문이 아직 비어 있습니다)'}`,
  ];

  if (attachedDocuments && attachedDocuments.length > 0) {
    const docsBlock = attachedDocuments
      .map(
        (doc, idx) =>
          `--- 첨부 PDF ${idx + 1}: ${doc.name}${doc.pageCount ? ` (${doc.pageCount}p)` : ''} ---\n${doc.content}`,
      )
      .join('\n\n');
    promptSections.push(`[첨부된 PDF 문서 내용]\n${docsBlock}`);
  }

  if (pastContextSnippets && pastContextSnippets.length > 0) {
    promptSections.push(
      `[관련된 과거 대화 기록]\n${pastContextSnippets.map((s, i) => `(${i + 1}) ${s}`).join('\n\n')}`,
    );
  }

  if (conversationHistory && conversationHistory.length > 0) {
    const recentBlock = conversationHistory
      .slice(-8)
      .map((m) => `${m.role === 'user' ? '사용자' : 'AI'}: ${m.content.slice(0, 600)}`)
      .join('\n');
    promptSections.push(`[현재 대화 최근 맥락]\n${recentBlock}`);
  }

  promptSections.push(
    `[사용자 추가 요청]\n${prompt || '위 원고에 대해 적절한 피드백과 교정안을 제시해 주세요.'}`,
  );

  const fullPrompt = promptSections.join('\n\n');

  // If connected to Only Chat daemon
  if (!ep.url.includes('18880')) {
    try {
      const sid = await getOnlyChatSession(ep);
      const res = await fetch(`${ep.url}/api/turn`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: ep.url,
        },
        body: JSON.stringify({
          sessionId: sid,
          prompt: fullPrompt,
          managerMode: true,
          sandboxPolicy: 'danger-full-access',
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) {
        throw new Error(`Only Chat HTTP ${res.status}`);
      }

      if (!res.body) throw new Error('No response body stream');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();
          if (!raw) continue;
          try {
            const event = JSON.parse(raw) as {
              type?: string;
              delta?: string;
              error?: string;
              message?: string;
            };
            if (event.type === 'message_delta' && typeof event.delta === 'string') {
              fullText += event.delta;
              onDelta(event.delta);
            }
            if (event.type === 'error') {
              throw new Error(event.message || event.error || 'Only Chat error');
            }
          } catch (e: unknown) {
            if (e instanceof Error && e.message.includes('Only Chat error')) throw e;
          }
        }
      }

      if (fullText.trim()) return fullText.trim();
    } catch (e) {
      console.warn('Only Chat direct turn failed, falling back to router:', e);
    }
  }

  // Fallback 1: AI Router port 18880 with /api/v1/account-chain priority & automatic recovery
  try {
    const routerResult = await callAiRouterWithFallback([
      {
        role: 'system',
        content: systemInstruction,
      },
      {
        role: 'user',
        content: fullPrompt,
      },
    ]);
    if (routerResult.content?.trim()) {
      onDelta(routerResult.content);
      return routerResult.content;
    }
  } catch (routerErr) {
    console.warn('AI Router failed, falling back to local CLI/API fallback:', routerErr);
  }

  // Fallback 2: Tauri direct Groq / Gemini / Codex CLI fallback
  const { isTauriAppPlatform } = await import('@/services/environment');
  if (isTauriAppPlatform()) {
    const fallbackAnswer = await invoke<string>('ai_cli_fallback_chat', {
      systemPrompt: systemInstruction,
      userPrompt: fullPrompt,
    });
    if (fallbackAnswer?.trim()) {
      onDelta(fallbackAnswer);
      return fallbackAnswer;
    }
  }

  throw new Error('OnlyChat, AI Router(18880), 및 로컬 폴백 AI에서 응답을 받지 못했습니다.');
};

export interface GoogleImageCandidate {
  url: string;
  thumbUrl: string;
  title: string;
  source: string;
}

export interface PublishCandidate {
  id: string;
  docId?: string;
  title: string;
  subtitle: string;
  reason: string;
  recommendedPlatform: 'brunch' | 'naver';
  imageQueries: string[];
  body: string;
}

export interface SmartPublishPlan {
  patternSummary: string;
  candidates: PublishCandidate[];
}

export const searchGoogleImages = async (
  query: string,
  limit = 6,
): Promise<GoogleImageCandidate[]> => {
  try {
    const { isTauriAppPlatform } = await import('@/services/environment');
    if (isTauriAppPlatform()) {
      const res = await invoke<GoogleImageCandidate[]>('search_google_images', {
        query,
        limit,
      });
      if (Array.isArray(res)) return res;
    }
  } catch (err) {
    console.warn('[onlyChatService] search_google_images failed:', err);
  }
  return [];
};

export const analyzeRecentNotesAndProposeCandidates = async (
  notes: Array<{ id: string; title: string; body: string }>,
  brunchRecords: Record<string, BrunchPublishRecord>,
): Promise<SmartPublishPlan> => {
  const validNotes = notes
    .map((n) => ({
      id: n.id,
      title: (n.title || '무제').trim(),
      body: (n.body || '').trim(),
    }))
    .filter((n) => n.title.length > 0 && n.body.length > 0);

  const recentSlice = validNotes.slice(0, 6);
  const fallbackCandidates: PublishCandidate[] = recentSlice.slice(0, 4).map((n, idx) => {
    const uploaded = Boolean(findPublishRecordForDoc(brunchRecords, n.id, 'brunch'));
    const cleanSnippet = n.body.replace(/\s+/g, ' ').slice(0, 80);
    return {
      id: `cand-${n.id}-${idx}`,
      docId: n.id,
      title: n.title,
      subtitle: cleanSnippet,
      reason: uploaded
        ? '최근 브런치 업로드 이력이 있어 수정본 재출시·시리즈 연재에 적합합니다.'
        : '최근 작성된 원고 중 구조와 분량이 가장 탄탄해 바로 출시하기 좋습니다.',
      recommendedPlatform: idx % 2 === 0 ? 'brunch' : 'naver',
      imageQueries: [n.title, `${n.title} 배경`],
      body: n.body,
    };
  });

  const fallbackPlan: SmartPublishPlan = {
    patternSummary:
      recentSlice.length > 0
        ? `최근 ${recentSlice.length}개 노트(${recentSlice.map((n) => `"${n.title}"`).slice(0, 3).join(', ')})를 바탕으로 에세이·인사이트 중심의 서사 흐름과 소제목 구성을 파악했습니다.`
        : '현재 열린 노트를 기준으로 에세이형 도입부와 몰입형 이미지 구성을 추천합니다.',
    candidates: fallbackCandidates,
  };

  if (recentSlice.length === 0) return fallbackPlan;

  const notesContext = recentSlice
    .map(
      (n, i) =>
        `[${i + 1}] id=${n.id} | 제목="${n.title}" | 기발행=${findPublishRecordForDoc(brunchRecords, n.id, 'brunch') ? '예' : '아니오'}\n본문요약: ${n.body.slice(0, 500)}`,
    )
    .join('\n\n');

  const prompt = [
    '아래는 사용자의 최근 노트 목록입니다.',
    '1) 최근 글들의 문체·주제·전개 패턴을 2문장 이내로 요약하고(patternSummary),',
    '2) 이 패턴을 살려 지금 바로 출시하면 좋을 글 후보 3~4개를 제안하세요(candidates).',
    '각 후보는 기존 노트를 다듬거나 확장한 형태여야 하며, docId는 반드시 위 목록의 id 중 하나를 매칭하세요.',
    'JSON으로만 답하세요 (코드블록 없이 순수 JSON):',
    '{"patternSummary":"...","candidates":[{"docId":"...","title":"...","subtitle":"...","reason":"...","recommendedPlatform":"brunch|naver","imageQueries":["검색어1","검색어2"]}]}',
    '',
    notesContext,
  ].join('\n');

  try {
    let rawAnswer = '';
    const ep = await discoverEndpoint().catch(() => null);
    if (ep && !ep.url.includes('18880')) {
      const sid = await getOnlyChatSession(ep);
      const res = await fetch(`${ep.url}/api/turn`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ep.url },
        body: JSON.stringify({
          sessionId: sid,
          prompt,
          managerMode: false,
          sandboxPolicy: 'read-only',
        }),
      });
      if (res.ok && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split('\n');
          buf = lines.pop() ?? '';
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            try {
              const ev = JSON.parse(line.slice(5).trim()) as { type?: string; delta?: string };
              if (ev.type === 'message_delta' && typeof ev.delta === 'string') {
                rawAnswer += ev.delta;
              }
            } catch {}
          }
        }
      }
    } else {
      const routerResult = await callAiRouterWithFallback([
        { role: 'user', content: prompt },
      ]).catch(() => null);
      if (routerResult) {
        rawAnswer = routerResult.content;
      }
    }

    const jsonMatch = rawAnswer.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as {
        patternSummary?: string;
        candidates?: Array<{
          docId?: string;
          title?: string;
          subtitle?: string;
          reason?: string;
          recommendedPlatform?: string;
          imageQueries?: string[];
        }>;
      };
      if (Array.isArray(parsed.candidates) && parsed.candidates.length > 0) {
        const mapped: PublishCandidate[] = parsed.candidates.map((c, idx) => {
          const doc =
            validNotes.find((n) => n.id === c.docId) ??
            recentSlice[idx % recentSlice.length]!;
          return {
            id: `ai-cand-${doc.id}-${idx}`,
            docId: doc.id,
            title: (c.title || doc.title).trim(),
            subtitle: (c.subtitle || '').trim(),
            reason: (c.reason || '최근 글 패턴과 잘 맞습니다.').trim(),
            recommendedPlatform: c.recommendedPlatform === 'naver' ? 'naver' : 'brunch',
            imageQueries:
              Array.isArray(c.imageQueries) && c.imageQueries.length > 0
                ? c.imageQueries.slice(0, 3)
                : [c.title || doc.title],
            body: doc.body,
          };
        });
        return {
          patternSummary: parsed.patternSummary?.trim() || fallbackPlan.patternSummary,
          candidates: mapped,
        };
      }
    }
  } catch (err) {
    console.warn('[onlyChatService] analyzeRecentNotesAndProposeCandidates fallback:', err);
  }

  return fallbackPlan;
};

export const buildImmersiveArticleWithImages = (
  body: string,
  images: GoogleImageCandidate[],
): string => {
  const cleanBody = (body || '').trim();
  if (!images || images.length === 0) return cleanBody;
  const paragraphs = cleanBody.split(/\n{2,}/);
  if (paragraphs.length <= 1) {
    const hero = images[0]!;
    const rest = images.slice(1);
    const tail = rest.map((img) => `\n\n![${img.title}](${img.url})`).join('');
    return `![${hero.title}](${hero.url})\n\n${cleanBody}${tail}`;
  }
  const result: string[] = [];
  const step = Math.max(1, Math.floor(paragraphs.length / images.length));
  let imgIdx = 0;
  for (let i = 0; i < paragraphs.length; i += 1) {
    const para = paragraphs[i];
    if (para === undefined) continue;
    if (imgIdx < images.length && (i === 0 || (i % step === 0 && i < paragraphs.length - 1))) {
      const img = images[imgIdx++];
      if (img) result.push(`![${img.title}](${img.url})`);
    }
    result.push(para);
  }
  while (imgIdx < images.length) {
    const img = images[imgIdx++];
    if (img) result.push(`![${img.title}](${img.url})`);
  }
  return result.join('\n\n');
};
