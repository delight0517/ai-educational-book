export interface PersistedChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actionType?: string;
  suggestedText?: string | null;
  timestamp: number;
  attachedDocNames?: string[];
}

export interface ChatSession {
  id: string;
  title: string;
  manuscriptTitle?: string;
  updatedAt: number;
  messages: PersistedChatMessage[];
}

export interface AttachedPdfDocument {
  id: string;
  name: string;
  pageCount: number;
  charCount: number;
  content: string;
  truncated?: boolean;
}

const CHAT_SESSIONS_STORAGE_KEY = 'aieb_onlychat_sessions_v1';
const MAX_SAVED_SESSIONS = 30;
const MAX_MESSAGES_PER_SESSION = 80;
export const MAX_PDF_EXTRACT_CHARS = 12000;

export function loadChatSessions(): ChatSession[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(CHAT_SESSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (s): s is ChatSession =>
          Boolean(s) &&
          typeof s.id === 'string' &&
          typeof s.title === 'string' &&
          typeof s.updatedAt === 'number' &&
          Array.isArray(s.messages),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function saveChatSessions(sessions: ChatSession[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const trimmed = sessions
      .slice()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_SAVED_SESSIONS)
      .map((s) => ({
        ...s,
        messages: s.messages.slice(-MAX_MESSAGES_PER_SESSION),
      }));
    window.localStorage.setItem(CHAT_SESSIONS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export function createNewChatSession(manuscriptTitle?: string): ChatSession {
  const now = Date.now();
  return {
    id: `session-${now}-${Math.random().toString(36).slice(2, 7)}`,
    title: '새 대화',
    manuscriptTitle,
    updatedAt: now,
    messages: [],
  };
}

export function deriveSessionTitle(messages: PersistedChatMessage[], fallback = '새 대화'): string {
  const firstUser = messages.find(
    (m) => m.role === 'user' && m.content.trim().length > 0,
  );
  if (!firstUser) return fallback;
  const cleaned = firstUser.content.replace(/\s+/g, ' ').trim();
  return cleaned.length > 36 ? `${cleaned.slice(0, 36)}…` : cleaned;
}

export function upsertChatSession(
  sessions: ChatSession[],
  session: ChatSession,
): ChatSession[] {
  const nextTitle =
    session.title === '새 대화' || !session.title
      ? deriveSessionTitle(session.messages, '새 대화')
      : session.title;
  const updated: ChatSession = {
    ...session,
    title: nextTitle,
  };
  const filtered = sessions.filter((s) => s.id !== updated.id);
  const next = [updated, ...filtered].sort((a, b) => b.updatedAt - a.updatedAt);
  saveChatSessions(next);
  return next;
}

export function deleteChatSession(sessions: ChatSession[], sessionId: string): ChatSession[] {
  const next = sessions.filter((s) => s.id !== sessionId);
  saveChatSessions(next);
  return next;
}

function tokenizeQueryTerms(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .match(/[\p{L}\p{N}]{2,}/gu) ?? [],
    ),
  );
}

/**
 * Retrieves relevant snippets from past conversation sessions (excluding currentSessionId)
 * based on keyword overlap and recency, so users can ask questions grounded in prior chats.
 */
export function retrieveRelevantPastConversations(
  query: string,
  sessions: ChatSession[],
  currentSessionId?: string,
  maxSnippets = 4,
): string[] {
  const otherSessions = sessions.filter(
    (s) =>
      s.id !== currentSessionId &&
      s.messages.some((m) => m.id !== 'welcome' && m.content.trim().length > 0),
  );
  if (otherSessions.length === 0) return [];

  const queryTerms = tokenizeQueryTerms(query);
  const scored: Array<{ score: number; updatedAt: number; snippet: string }> = [];

  for (const session of otherSessions) {
    const usableMessages = session.messages.filter((m) => m.id !== 'welcome');
    for (let i = 0; i < usableMessages.length; i += 1) {
      const msg = usableMessages[i]!;
      const lower = msg.content.toLowerCase();
      let termHits = 0;
      for (const term of queryTerms) {
        if (lower.includes(term)) termHits += 1;
      }

      // Include recent turns even if query is broad (e.g. "지금까지 대화 요약해줘")
      const recencyBoost = Math.max(0, 1 - (Date.now() - msg.timestamp) / (1000 * 60 * 60 * 24 * 14));
      const score = termHits * 3 + recencyBoost;

      if (termHits > 0 || queryTerms.length === 0 || scored.length < maxSnippets) {
        const pairParts = [`[${session.title}] ${msg.role === 'user' ? '사용자' : 'AI'}: ${msg.content.slice(0, 320)}`];
        if (msg.role === 'user' && usableMessages[i + 1]?.role === 'assistant') {
          pairParts.push(`AI: ${usableMessages[i + 1]!.content.slice(0, 360)}`);
        }
        scored.push({
          score,
          updatedAt: msg.timestamp,
          snippet: pairParts.join('\n'),
        });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt);

  const seen = new Set<string>();
  const results: string[] = [];
  for (const item of scored) {
    if (seen.has(item.snippet)) continue;
    seen.add(item.snippet);
    results.push(item.snippet);
    if (results.length >= maxSnippets) break;
  }
  return results;
}

interface PdfJsLike {
  GlobalWorkerOptions?: { workerSrc?: string };
  getDocument: (src: { data: Uint8Array; useWorkerFetch?: boolean; isEvalSupported?: boolean }) => {
    promise: Promise<{
      numPages: number;
      getPage: (pageNumber: number) => Promise<{
        getTextContent: () => Promise<{ items: Array<{ str?: string }> }>;
      }>;
      destroy?: () => Promise<void>;
    }>;
  };
}

/**
 * Extracts plain text from a PDF File using pdfjs-dist (@pdfjs/pdf.min.mjs).
 */
export async function extractTextFromPdfFile(
  file: File,
  maxChars = MAX_PDF_EXTRACT_CHARS,
): Promise<AttachedPdfDocument> {
  const isPdfName = file.name.toLowerCase().endsWith('.pdf');
  const isPdfType = !file.type || file.type === 'application/pdf';
  if (!isPdfName && !isPdfType) {
    throw new Error('PDF 파일(.pdf)만 첨부할 수 있습니다.');
  }

  if (!(globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker) {
    try {
      // @ts-expect-error pdfjs worker bundle has no .d.ts declaration
      (globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker = await import('@pdfjs/pdf.worker.min.mjs');
    } catch {
      // Fall back to workerSrc if bundled worker import is unavailable
    }
  }
  await import('@pdfjs/pdf.min.mjs');
  const pdfjsLib = (globalThis as unknown as { pdfjsLib?: PdfJsLike }).pdfjsLib;
  if (!pdfjsLib?.getDocument) {
    throw new Error('PDF 파서(pdfjsLib)를 초기화하지 못했습니다.');
  }

  if (
    pdfjsLib.GlobalWorkerOptions &&
    !pdfjsLib.GlobalWorkerOptions.workerSrc &&
    !(globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker &&
    typeof location !== 'undefined'
  ) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('/vendor/pdfjs/pdf.worker.min.mjs', location.href).href;
  }

  const buffer = await file.arrayBuffer();
  const data = new Uint8Array(buffer);
  const loadingTask = pdfjsLib.getDocument({
    data,
    useWorkerFetch: false,
    isEvalSupported: false,
  });
  const pdf = await loadingTask.promise;

  try {
    const pageTexts: string[] = [];
    let totalLength = 0;
    let truncated = false;

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item) => (typeof item.str === 'string' ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (pageText) {
        const formatted = `[p.${pageNum}] ${pageText}`;
        if (totalLength + formatted.length > maxChars) {
          const remaining = Math.max(0, maxChars - totalLength);
          if (remaining > 0) {
            pageTexts.push(formatted.slice(0, remaining));
          }
          truncated = true;
          break;
        }
        pageTexts.push(formatted);
        totalLength += formatted.length + 1;
      }
    }

    const joined = pageTexts.join('\n').trim();
    if (!joined) {
      throw new Error('PDF에서 추출할 수 있는 텍스트가 없습니다. (스캔 이미지 전용 PDF일 수 있습니다)');
    }

    return {
      id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      pageCount: pdf.numPages,
      charCount: joined.length,
      content: joined,
      truncated,
    };
  } finally {
    await pdf.destroy?.();
  }
}
