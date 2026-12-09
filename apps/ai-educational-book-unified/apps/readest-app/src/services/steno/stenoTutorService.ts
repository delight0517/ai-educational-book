import {
  aiRouterProxy,
  discoverEndpoint,
  type OnlyChatEndpoint,
} from '@/services/chat/onlyChatService';
import { CORE_STENO_DICTIONARY } from './ploverService';
import {
  BEGINNER_STENO_CHECKPOINTS,
  getCourseCompletionPercent,
  type StenoCourseProgress,
} from './stenoCourse';

export interface RouterAccountInfo {
  id: string;
  name?: string;
  provider?: string;
  availability?: string;
  model?: string;
}

export interface StenoTutorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  modelUsed?: string;
  source?: 'ai-router' | 'onlychat' | 'offline-guide';
  createdAt: string;
}

export interface StenoTutorConnectionStatus {
  connected: boolean;
  backend: 'ai-router' | 'onlychat' | 'offline';
  selectedModel: string;
  modelTier: 'cost-effective' | 'default';
  statusLabel: string;
  readyAccountsCount: number;
}

export const STENO_TUTOR_STARTER_QUESTIONS: string[] = [
  'Plover 속기 키보드 처음 셋업은 어떻게 시작하나요?',
  '일반 QWERTY 키보드로도 속기 연습을 할 수 있나요?',
  '"book" 단어를 속기 코드로 한 번에 치는 법 알려줘',
  '손가락 홈 포지션과 별표(*) 키 역할이 궁금해요',
];

const COST_EFFECTIVE_MODEL_PRIORITY = [
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash-lite',
  'flash-lite',
  'gemini-flash',
  'deepseek-chat',
  'deepseek',
  'gpt-4.1-mini',
  'gpt-4o-mini',
  'gpt-5-mini',
  'haiku',
  'ollama',
  'qwen',
  'llama',
];

export function selectCostEffectiveModel(accounts: RouterAccountInfo[]): {
  model: string;
  tier: 'cost-effective' | 'default';
} {
  const ready = accounts.filter((acc) => {
    const avail = (acc.availability || '').toLowerCase();
    return avail === '' || avail === 'ready' || avail === 'available' || avail === 'ok';
  });

  const pool = ready.length > 0 ? ready : accounts;

  for (const keyword of COST_EFFECTIVE_MODEL_PRIORITY) {
    const match = pool.find((acc) => {
      const m = (acc.model || '').toLowerCase();
      const p = (acc.provider || '').toLowerCase();
      return m.includes(keyword) || p.includes(keyword);
    });
    if (match?.model) {
      return { model: match.model, tier: 'cost-effective' };
    }
  }

  return {
    model: 'gemini-2.5-flash-lite',
    tier: 'cost-effective',
  };
}

export async function getStenoTutorConnectionStatus(): Promise<StenoTutorConnectionStatus> {
  // 1. Prefer AI Account Router (http://127.0.0.1:18880) with cost-effective auto-routing
  try {
    const disc = await aiRouterProxy<{ service?: string }>('GET', '/api/v1/discovery');
    if (disc) {
      let accounts: RouterAccountInfo[] = [];
      try {
        const prov = await aiRouterProxy<{ accounts?: RouterAccountInfo[] }>(
          'GET',
          '/api/v1/providers/status',
        );
        accounts = Array.isArray(prov.accounts) ? prov.accounts : [];
      } catch {
        accounts = [];
      }
      const picked = selectCostEffectiveModel(accounts);
      return {
        connected: true,
        backend: 'ai-router',
        selectedModel: picked.model,
        modelTier: picked.tier,
        statusLabel: `AI Router 자동 연결 · 가성비 기본 (${picked.model})`,
        readyAccountsCount: accounts.length,
      };
    }
  } catch {
    // Try OnlyChat daemon fallback
  }

  // 2. Fallback to OnlyChat local daemon
  try {
    const ep: OnlyChatEndpoint = await discoverEndpoint();
    if (ep?.url && !ep.url.includes('18880')) {
      const res = await fetch(`${ep.url}/api/health`, {
        headers: { Origin: ep.url },
      }).catch(() => null);
      if (res?.ok) {
        return {
          connected: true,
          backend: 'onlychat',
          selectedModel: 'onlychat-local',
          modelTier: 'cost-effective',
          statusLabel: `OnlyChat 튜터 연결됨 (${ep.url})`,
          readyAccountsCount: 1,
        };
      }
    }
  } catch {
    // Offline fallback
  }

  return {
    connected: false,
    backend: 'offline',
    selectedModel: 'gemini-2.5-flash-lite',
    modelTier: 'cost-effective',
    statusLabel: '오프라인 가이드 모드 (AI Router 미실행)',
    readyAccountsCount: 0,
  };
}

function buildStenoTutorSystemPrompt(
  ploverRunning: boolean | null,
  courseProgress: StenoCourseProgress,
): string {
  const completedTitles = BEGINNER_STENO_CHECKPOINTS.filter((cp) =>
    courseProgress.completedIds.includes(cp.id),
  )
    .map((cp) => `${cp.stepNumber}. ${cp.title}`)
    .join(', ');

  const sampleDict = CORE_STENO_DICTIONARY.slice(0, 12)
    .map((d) => `${d.translation}: ${d.chord}`)
    .join(', ');

  return [
    '당신은 AI Educational Book 내장 "OnlyChat 속기 키보드(Plover Steno) 튜터"입니다.',
    '초보자도 디바이스 셋업부터 첫 속기 단어 입력까지 막힘 없이 완주할 수 있도록 친절하고 간결하게 한국어로 안내하세요.',
    `현재 Plover 엔진 상태: ${ploverRunning ? '실행 중(연결됨)' : '대기 중(미실행)'}`,
    `사용자 디바이스 모드: ${courseProgress.deviceMode === 'plover-nkro' ? 'Plover + NKRO 속기/기계식 키보드' : '일반 QWERTY 키보드 연습 모드'}`,
    `체크포인트 코스 진행률: ${getCourseCompletionPercent(courseProgress)}% (완료: ${completedTitles || '없음'})`,
    `내장 핵심 속기 코드 예시: ${sampleDict}`,
    '답변은 3~6줄 이내로 핵심 행동(어떤 키를 동시에 누르는지, 앱에서 무엇을 클릭해야 하는지) 위주로 작성하세요.',
  ].join('\n');
}

export function buildOfflineTutorFallback(question: string): string {
  const q = question.toLowerCase();
  if (q.includes('book') || q.includes('책') || q.includes('단어')) {
    return [
      '📖 **"book"**은 속기 코드 **`PWAOBG`**로 한 번에 입력합니다.',
      '• QWERTY 기준: `E(P) + D(W) + C(A) + V(O) + K(-B) + L(-G)`를 피아노 코드처럼 동시에 누르세요.',
      '• 초보자 코스 4단계 연습 입력창에 `book` 또는 `PWAOBG`를 입력해 바로 테스트할 수 있습니다.',
    ].join('\n');
  }
  if (q.includes('qwerty') || q.includes('일반') || q.includes('키보드') || q.includes('셋업')) {
    return [
      '⌨️ **디바이스 셋업 가이드**:',
      '1. 상단 `⚡ Plover Steno 켜기`로 엔진을 실행하거나, 미설치 상태라면 **일반 키보드 연습 모드**로 시작하세요.',
      '2. 일반 키보드는 동시 입력(NKRO)이 제한될 수 있으므로 `the (-T / P키)`, `read (R-D / F+[)` 같은 1~2키 코드부터 익히는 것을 권장합니다.',
    ].join('\n');
  }
  if (q.includes('포지션') || q.includes('손가락') || q.includes('*') || q.includes('별표')) {
    return [
      '🖐️ **홈 포지션 & 별표(*) 안내**:',
      '• 왼손(`Q~R`, `A~F`)은 **초성**, 양 엄지(`C, V`, `N, M`)는 **모음**, 오른손(`U~[`, `J~\'`)은 **종성**입니다.',
      '• 중앙 **`*` (별표, `T/Y/G/H`)**를 누르면 방금 친 단어 전체가 즉시 취소(Undo)됩니다.',
    ].join('\n');
  }
  return [
    '💡 현재 AI Router(포트 18880) 및 OnlyChat 데몬이 오프라인 상태여서 내장 가이드를 표시합니다.',
    '• `초보자 코스` 탭에서 1단계(셋업) → 2단계(키맵) → 3단계(첫 화음) → 4단계(첫 단어) 순서로 진행해 보세요.',
    '• AI Router를 실행하면 저가형 가성비 모델(`gemini-2.5-flash-lite` 등)로 실시간 맞춤 Q&A가 자동 연결됩니다.',
  ].join('\n');
}

export async function askStenoTutor(params: {
  question: string;
  ploverRunning: boolean | null;
  courseProgress: StenoCourseProgress;
  history?: StenoTutorMessage[];
}): Promise<{
  answer: string;
  modelUsed: string;
  source: 'ai-router' | 'onlychat' | 'offline-guide';
}> {
  const { question, ploverRunning, courseProgress, history = [] } = params;
  const systemPrompt = buildStenoTutorSystemPrompt(ploverRunning, courseProgress);
  const status = await getStenoTutorConnectionStatus();

  if (status.backend === 'ai-router') {
    try {
      const recentMessages = history.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const res = await aiRouterProxy<{
        choices?: Array<{ message?: { content?: string } }>;
        model?: string;
      }>('POST', '/v1/chat/completions', {
        model: status.selectedModel,
        messages: [
          { role: 'system', content: systemPrompt },
          ...recentMessages,
          { role: 'user', content: question },
        ],
        stream: false,
      });
      const content = res.choices?.[0]?.message?.content?.trim();
      if (content) {
        return {
          answer: content,
          modelUsed: res.model || status.selectedModel,
          source: 'ai-router',
        };
      }
    } catch {
      // Fall through to OnlyChat or offline guide
    }
  }

  if (status.backend === 'onlychat') {
    try {
      const ep = await discoverEndpoint();
      const sessionRes = await fetch(`${ep.url}/api/sessions/new`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ep.url },
        body: JSON.stringify({ title: 'Steno Tutor' }),
      });
      if (sessionRes.ok) {
        const sessionData = (await sessionRes.json()) as { sessionId?: string };
        if (sessionData.sessionId) {
          const turnRes = await fetch(`${ep.url}/api/turn`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: ep.url },
            body: JSON.stringify({
              sessionId: sessionData.sessionId,
              prompt: `${systemPrompt}\n\n[사용자 질문]\n${question}`,
              managerMode: false,
              sandboxPolicy: 'read-only',
            }),
          });
          if (turnRes.ok && turnRes.body) {
            const reader = turnRes.body.getReader();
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
                  const ev = JSON.parse(raw) as { type?: string; delta?: string };
                  if (ev.type === 'message_delta' && typeof ev.delta === 'string') {
                    fullText += ev.delta;
                  }
                } catch {
                  // Ignore malformed SSE chunk
                }
              }
            }
            if (fullText.trim()) {
              return {
                answer: fullText.trim(),
                modelUsed: 'onlychat-local',
                source: 'onlychat',
              };
            }
          }
        }
      }
    } catch {
      // Fall through to offline guide
    }
  }

  return {
    answer: buildOfflineTutorFallback(question),
    modelUsed: 'offline-guide',
    source: 'offline-guide',
  };
}
