'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import { invoke } from '@tauri-apps/api/core';
import AiRouterModal from './AiRouterModal';
import { AiSparkleIcon } from '@/components/icons/CustomWriterIcons';
import {
  type BlueCloudSession,
  isDeveloperBlueCloudSession,
} from '@/components/writer/BlueCloudLoginModal';
import { useSettingsStore } from '@/store/settingsStore';
import {
  type ChatMessage,
  type FeedbackActionType,
  checkOnlyChatServiceStatus,
  extractAiActionBlocks,
  extractSuggestedManuscript,
  publishManuscriptTo3F,
  requestManuscriptFeedbackStream,
} from '@/services/chat/onlyChatService';
import {
  type AttachedPdfDocument,
  type ChatSession,
  createNewChatSession,
  deleteChatSession,
  extractTextFromPdfFile,
  loadChatSessions,
  retrieveRelevantPastConversations,
  upsertChatSession,
} from '@/services/chat/chatContextService';

interface OnlyChatMiniPanelProps {
  manuscriptTitle: string;
  manuscriptBody: string;
  onApplyRevision: (revisedText: string, actionLabel: string) => void;
  onClose?: () => void;
  onImmersiveChange?: (immersive: boolean) => void;
}

const ACTION_BUTTONS: Array<{
  type: FeedbackActionType;
  label: string;
  shortDesc: string;
  icon: string;
}> = [
  {
    type: 'chat',
    label: '자유 질의 및 대화',
    shortDesc: '과거 대화와 PDF 자료를 바탕으로 자유롭게 질문',
    icon: '💬',
  },
  {
    type: 'polish',
    label: '문장 교정 및 윤문',
    shortDesc: '맞춤법, 띄어쓰기, 자연스러운 어휘 교정',
    icon: '✍️',
  },
  {
    type: 'critique',
    label: '구성 및 논리 피드백',
    shortDesc: '글의 흐름, 전개, 독자 몰입도 분석',
    icon: '💡',
  },
  {
    type: 'enrich',
    label: '표현 풍부화',
    shortDesc: '생생하고 감성적인 묘사, 다채로운 어휘',
    icon: '✨',
  },
  {
    type: 'concise',
    label: '핵심 요약 및 축약',
    shortDesc: '군더더기 제거, 간결하고 명확한 문장',
    icon: '✂️',
  },
  {
    type: 'publish_brunch',
    label: '브런치 발행 준비',
    shortDesc: '브런치스토리 형식 다듬기 및 자동 입력',
    icon: '☕',
  },
  {
    type: 'publish_naver',
    label: '네이버 발행 준비',
    shortDesc: '네이버 블로그 형식 다듬기 및 자동 입력',
    icon: '🟢',
  },
];

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    '안녕하세요! **몰입형 AI 대화창**입니다.\n\n- **집중 모드 (`Ctrl+Shift+Z`)**: 불필요한 툴바를 숨기고 대화에만 온전히 집중할 수 있습니다.\n- **빠른 명령 (`/`)**: 입력창에 `/`를 입력해 교정·비평·요약·새 대화를 즉시 실행하세요.\n- **PDF & 과거 대화**: PDF를 드래그해 올리거나 이전 대화 맥락을 이어서 질문할 수 있습니다.',
  timestamp: Date.now(),
};

const STARTER_PROMPTS: Array<{
  id: string;
  icon: string;
  label: string;
  prompt: string;
  action: FeedbackActionType;
}> = [
  {
    id: 'summary',
    icon: '📝',
    label: '원고 핵심 요약',
    prompt: '현재 원고의 핵심 내용을 3줄로 요약하고 가장 먼저 보완할 점을 짚어주세요.',
    action: 'critique',
  },
  {
    id: 'polish',
    icon: '✍️',
    label: '문장 윤문·교정',
    prompt: '현재 원고의 어색한 문장과 맞춤법을 자연스럽고 매끄럽게 교정해 주세요.',
    action: 'polish',
  },
  {
    id: 'flow',
    icon: '💡',
    label: '독자 몰입도 분석',
    prompt: '독자 입장에서 도입부의 흡입력과 전체 전개 호흡을 분석해 주세요.',
    action: 'critique',
  },
  {
    id: 'enrich',
    icon: '✨',
    label: '표현·비유 확장',
    prompt: '핵심 메시지가 더 생생하게 와닿도록 감각적인 비유와 묘사를 제안해 주세요.',
    action: 'enrich',
  },
];

interface SlashCommandItem {
  id: string;
  command: string;
  label: string;
  desc: string;
  kind: 'action' | 'zen' | 'new';
  action?: FeedbackActionType;
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'chat',
    command: '/chat',
    label: '자유 질의 모드',
    desc: '과거 대화와 PDF 기반 자유 질문',
    kind: 'action',
    action: 'chat',
  },
  {
    id: 'polish',
    command: '/polish',
    label: '문장 교정 및 윤문',
    desc: '맞춤법·어휘·문맥 즉시 교정',
    kind: 'action',
    action: 'polish',
  },
  {
    id: 'critique',
    command: '/critique',
    label: '구성 및 논리 피드백',
    desc: '전개 흐름과 독자 몰입도 분석',
    kind: 'action',
    action: 'critique',
  },
  {
    id: 'enrich',
    command: '/enrich',
    label: '표현 풍부화',
    desc: '생생한 묘사와 다채로운 어휘 제안',
    kind: 'action',
    action: 'enrich',
  },
  {
    id: 'concise',
    command: '/concise',
    label: '핵심 요약 및 축약',
    desc: '군더더기를 덜어낸 간결한 문장',
    kind: 'action',
    action: 'concise',
  },
  {
    id: 'zen',
    command: '/zen',
    label: '몰입 모드 전환',
    desc: '집중 대화 화면 켜기/끄기 (Ctrl+Shift+Z)',
    kind: 'zen',
  },
  {
    id: 'new',
    command: '/new',
    label: '새 대화 시작',
    desc: '현재 대화를 저장하고 새 세션 열기',
    kind: 'new',
  },
];

const ZEN_LARGE_TEXT_KEY = 'onlychat_zen_large_text';

function extractTextFromReactNode(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractTextFromReactNode).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractTextFromReactNode(node.props.children);
  }
  return '';
}

function MarkdownPreBlock({ children, ...props }: React.HTMLAttributes<HTMLPreElement>) {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = () => {
    const raw = extractTextFromReactNode(children).replace(/\n$/, '');
    if (!raw) return;
    void navigator.clipboard?.writeText(raw).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className='group/code relative my-3 overflow-hidden rounded-xl border border-base-300/60 bg-base-300/35'>
      <div className='flex items-center justify-between border-b border-base-300/40 bg-base-200/70 px-3 py-1 text-[10px] opacity-75'>
        <span className='font-mono'>코드</span>
        <button
          type='button'
          data-testid='code-copy-btn'
          onClick={handleCopyCode}
          className='rounded px-1.5 py-0.5 font-medium hover:bg-base-300/80 hover:text-primary transition-colors'
        >
          {copied ? '✓ 복사됨' : '📋 복사'}
        </button>
      </div>
      <pre {...props} className='!my-0 overflow-x-auto p-3 text-xs leading-relaxed'>
        {children}
      </pre>
    </div>
  );
}

const MARKDOWN_COMPONENTS = {
  pre: MarkdownPreBlock,
};

function OnlyChatMiniPanel({
  manuscriptTitle,
  manuscriptBody,
  onApplyRevision,
  onClose,
  onImmersiveChange,
}: OnlyChatMiniPanelProps) {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [inputText, setInputText] = useState('');
  const [selectedAction, setSelectedAction] = useState<FeedbackActionType>('chat');
  const [isLoading, setIsLoading] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [appliedMessageId, setAppliedMessageId] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [isPublishing3F, setIsPublishing3F] = useState(false);
  const [isRouterModalOpen, setIsRouterModalOpen] = useState(false);

  // Immersive Focus (Zen) Mode & Context Controls
  const [isImmersive, setIsImmersive] = useState(false);
  const [showZenTools, setShowZenTools] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [historyQuery, setHistoryQuery] = useState('');
  const [includePastContext, setIncludePastContext] = useState(true);
  const [lastReferencedPastCount, setLastReferencedPastCount] = useState(0);
  const [zenLargeText, setZenLargeText] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(ZEN_LARGE_TEXT_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);

  // PDF Attachments
  const [attachedPdfs, setAttachedPdfs] = useState<AttachedPdfDocument[]>([]);
  const [isExtractingPdf, setIsExtractingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [feedbackSentMap, setFeedbackSentMap] = useState<Record<string, string>>({});

  const [serviceStatus, setServiceStatus] = useState<{
    connected: boolean;
    serviceName: string;
    url: string;
  }>({
    connected: false,
    serviceName: '연결 확인 중...',
    url: '',
  });

  const chatEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const historyToggleBtnRef = useRef<HTMLButtonElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const generationIdRef = useRef(0);
  const streamingTextRef = useRef('');
  const stopGenerationRef = useRef<() => void>(() => {});

  const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const copyMessageContent = useCallback(async (messageId: string, content: string) => {
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(content);
      setCopiedMessageId(messageId);
      if (copyResetTimerRef.current) clearTimeout(copyResetTimerRef.current);
      copyResetTimerRef.current = setTimeout(() => {
        setCopiedMessageId((prev) => (prev === messageId ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  }, []);

  // Auto-resize composer textarea cleanly up to a bounded height
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    if (el.scrollHeight > 0) {
      el.style.height = `${Math.min(el.scrollHeight, isImmersive ? 200 : 140)}px`;
    }
  }, [inputText, isImmersive]);

  // Auto-focus composer when entering immersive mode (false -> true transition only)
  const prevImmersiveRef = useRef(isImmersive);
  useEffect(() => {
    const wasImmersive = prevImmersiveRef.current;
    prevImmersiveRef.current = isImmersive;
    if (!wasImmersive && isImmersive) {
      textareaRef.current?.focus();
    }
  }, [isImmersive]);

  // Load persisted chat sessions on mount
  useEffect(() => {
    const saved = loadChatSessions();
    if (saved.length > 0) {
      setSessions(saved);
      const latest = saved[0]!;
      setActiveSessionId(latest.id);
      setMessages(
        latest.messages.length > 0 ? (latest.messages as ChatMessage[]) : [WELCOME_MESSAGE],
      );
    } else {
      const fresh = createNewChatSession(manuscriptTitle);
      setSessions([fresh]);
      setActiveSessionId(fresh.id);
      setMessages([WELCOME_MESSAGE]);
    }
  }, []);

  // Poll service status
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const status = await checkOnlyChatServiceStatus();
      if (!cancelled) setServiceStatus(status);
    };
    void check();
    const interval = setInterval(check, 10000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  const handleMessagesScroll = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 80;
    isNearBottomRef.current = nearBottom;
    setShowScrollToBottom(!nearBottom);
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    isNearBottomRef.current = true;
    setShowScrollToBottom(false);
    chatEndRef.current?.scrollIntoView({ behavior });
  }, []);

  // Smart auto-scroll: only scroll if user hasn't scrolled up to read earlier messages
  useEffect(() => {
    if (isNearBottomRef.current) {
      chatEndRef.current?.scrollIntoView({ behavior: streamingText ? 'auto' : 'smooth' });
    }
  }, [messages, streamingText]);

  // Auto-resize textarea based on content
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const minH = isImmersive ? 64 : 44;
    const maxH = isImmersive ? 200 : 160;
    el.style.height = `${Math.min(Math.max(el.scrollHeight, minH), maxH)}px`;
  }, [inputText, isImmersive]);

  // Auto-focus chat input, auto-hide sidebar, and notify parent when entering immersive Zen mode
  useEffect(() => {
    onImmersiveChange?.(isImmersive);
    if (isImmersive) {
      setShowHistoryDrawer(false);
      textareaRef.current?.focus();
    }
  }, [isImmersive, onImmersiveChange]);

  // Persist Zen typography preference
  useEffect(() => {
    try {
      window.localStorage.setItem(ZEN_LARGE_TEXT_KEY, zenLargeText ? 'true' : 'false');
    } catch {}
  }, [zenLargeText]);

  // Global keyboard shortcuts for Zen mode & efficient flow
  // Ctrl+Shift+Z: toggle Zen, Ctrl+B: toggle sidebar, Ctrl+Shift+N: new chat, /: focus input, Esc: close drawer or exit Zen
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setIsImmersive((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        textareaRef.current?.focus();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
        const lastAssistant = [...messages]
          .reverse()
          .find((m) => m.role === 'assistant' && m.id !== 'welcome');
        if (lastAssistant) {
          e.preventDefault();
          void copyMessageContent(lastAssistant.id, lastAssistant.content);
        }
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setShowHistoryDrawer((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        const fresh = createNewChatSession(manuscriptTitle);
        setActiveSessionId(fresh.id);
        setMessages([WELCOME_MESSAGE]);
        setSessions((prev) => upsertChatSession(prev, fresh));
        setShowHistoryDrawer(false);
        setLastReferencedPastCount(0);
        textareaRef.current?.focus();
      } else if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'INPUT'
      ) {
        e.preventDefault();
        textareaRef.current?.focus();
      } else if (e.key === 'Escape' && !isRouterModalOpen) {
        if (isLoading) {
          e.preventDefault();
          stopGenerationRef.current();
        } else if (showHistoryDrawer) {
          e.preventDefault();
          setShowHistoryDrawer(false);
          historyToggleBtnRef.current?.focus();
        } else if (isImmersive) {
          e.preventDefault();
          setIsImmersive(false);
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [
    copyMessageContent,
    isImmersive,
    isLoading,
    isRouterModalOpen,
    manuscriptTitle,
    messages,
    showHistoryDrawer,
  ]);

  const persistMessages = useCallback(
    (nextMessages: ChatMessage[], targetSessionId?: string) => {
      const sid = targetSessionId || activeSessionId || `session-${Date.now()}`;
      if (!activeSessionId) setActiveSessionId(sid);
      setSessions((prev) => {
        const existing = prev.find((s) => s.id === sid);
        const sessionObj: ChatSession = existing
          ? {
              ...existing,
              manuscriptTitle: manuscriptTitle || existing.manuscriptTitle,
              updatedAt: Date.now(),
              messages: nextMessages,
            }
          : {
              id: sid,
              title: '새 대화',
              manuscriptTitle,
              updatedAt: Date.now(),
              messages: nextMessages,
            };
        return upsertChatSession(prev, sessionObj);
      });
    },
    [activeSessionId, manuscriptTitle],
  );

  const handleNewChat = () => {
    const fresh = createNewChatSession(manuscriptTitle);
    setActiveSessionId(fresh.id);
    setMessages([WELCOME_MESSAGE]);
    setSessions((prev) => upsertChatSession(prev, fresh));
    setShowHistoryDrawer(false);
    setLastReferencedPastCount(0);
    textareaRef.current?.focus();
  };

  const handleSelectSession = (session: ChatSession) => {
    setActiveSessionId(session.id);
    setMessages(
      session.messages.length > 0 ? (session.messages as ChatMessage[]) : [WELCOME_MESSAGE],
    );
    setShowHistoryDrawer(false);
    setLastReferencedPastCount(0);
  };

  const handleDeleteSession = (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = deleteChatSession(sessions, sessionId);
    setSessions(next);
    if (sessionId === activeSessionId) {
      if (next.length > 0) {
        setActiveSessionId(next[0]!.id);
        setMessages(
          next[0]!.messages.length > 0 ? (next[0]!.messages as ChatMessage[]) : [WELCOME_MESSAGE],
        );
      } else {
        handleNewChat();
      }
    }
  };

  const handlePdfFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setPdfError(null);
    setIsExtractingPdf(true);
    try {
      const extracted: AttachedPdfDocument[] = [];
      for (const file of files) {
        const doc = await extractTextFromPdfFile(file);
        extracted.push(doc);
      }
      setAttachedPdfs((prev) => [...prev, ...extracted]);
    } catch (err: unknown) {
      setPdfError(err instanceof Error ? err.message : 'PDF 텍스트 추출 중 오류가 발생했습니다.');
    } finally {
      setIsExtractingPdf(false);
      if (pdfInputRef.current) pdfInputRef.current.value = '';
    }
  };

  const handleSendMessage = async (
    customPrompt?: string,
    actionTypeOverride?: FeedbackActionType,
  ) => {
    if (isLoading) return;
    const action = actionTypeOverride || selectedAction;
    const userPrompt = (customPrompt !== undefined ? customPrompt : inputText).trim();

    if (!userPrompt && action === 'chat' && attachedPdfs.length === 0) return;

    const actionInfo = ACTION_BUTTONS.find((b) => b.type === action);
    const pdfNames = attachedPdfs.map((p) => p.name);
    const displayUserText =
      userPrompt ||
      (pdfNames.length > 0
        ? `📄 첨부 PDF(${pdfNames.join(', ')}) 내용을 분석해 주세요.`
        : `${actionInfo?.icon || ''} ${actionInfo?.label || '피드백 요청'}`);

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: displayUserText,
      actionType: action,
      timestamp: Date.now(),
      attachedDocNames: pdfNames.length > 0 ? pdfNames : undefined,
    };

    const nextWithUser = [...messages, userMessage];
    setMessages(nextWithUser);
    persistMessages(nextWithUser);
    setInputText('');
    setIsLoading(true);
    setStreamingText('');
    streamingTextRef.current = '';
    const genId = ++generationIdRef.current;

    const pastSnippets = includePastContext
      ? retrieveRelevantPastConversations(displayUserText, sessions, activeSessionId, 4)
      : [];
    setLastReferencedPastCount(pastSnippets.length);

    const recentTurns = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    const attachedSnapshot = attachedPdfs.map((doc) => ({
      name: doc.name,
      content: doc.content,
      pageCount: doc.pageCount,
    }));

    try {
      let accumulated = '';
      const fullResponse = await requestManuscriptFeedbackStream({
        manuscriptTitle,
        manuscriptBody,
        prompt: displayUserText,
        actionType: action,
        conversationHistory: recentTurns,
        pastContextSnippets: pastSnippets,
        attachedDocuments: attachedSnapshot,
        onDelta: (chunk) => {
          if (generationIdRef.current !== genId) return;
          accumulated += chunk;
          streamingTextRef.current = accumulated;
          setStreamingText(accumulated);
        },
      });

      if (generationIdRef.current !== genId) return;

      const { suggestedText } = extractSuggestedManuscript(fullResponse);
      const aiActions = extractAiActionBlocks(fullResponse);
      const executedNotes: string[] = [];

      for (const act of aiActions) {
        if (act.type === 'PUBLISH_BRUNCH' || act.type === 'PUBLISH_NAVER') {
          const platform = act.type === 'PUBLISH_BRUNCH' ? 'brunch' : 'naver';
          const rawTitle = act.payload['title'];
          const rawSubtitle = act.payload['subtitle'];
          const rawBody = act.payload['body'];
          const title =
            typeof rawTitle === 'string' && rawTitle.trim() ? rawTitle.trim() : manuscriptTitle;
          const subtitle = typeof rawSubtitle === 'string' ? rawSubtitle.trim() : '';
          const body =
            typeof rawBody === 'string' && rawBody.trim()
              ? rawBody.trim()
              : suggestedText || manuscriptBody;
          try {
            const pubRes = await publishManuscriptTo3F(platform, title, body, subtitle);
            executedNotes.push(
              pubRes.success
                ? `✅ ${platform === 'brunch' ? '브런치' : '네이버 블로그'} 자동 입력 실행 완료 (${pubRes.note})`
                : `⚠️ ${platform} 실행 실패: ${pubRes.note}`,
            );
          } catch (pubErr) {
            executedNotes.push(
              `⚠️ ${platform} 실행 오류: ${pubErr instanceof Error ? pubErr.message : String(pubErr)}`,
            );
          }
        } else if (act.type === 'UPDATE_SETTINGS') {
          try {
            const currentSettings = useSettingsStore.getState().settings;
            useSettingsStore.getState().setSettings({ ...currentSettings, ...act.payload });
            executedNotes.push(
              `✅ 앱 설정 변경 반영 완료 (${Object.keys(act.payload).join(', ')})`,
            );
          } catch (setErr) {
            executedNotes.push(
              `⚠️ 설정 변경 실패: ${setErr instanceof Error ? setErr.message : String(setErr)}`,
            );
          }
        }
      }

      const displayContent =
        executedNotes.length > 0
          ? `${fullResponse}\n\n---\n${executedNotes.join('\n')}`
          : fullResponse;

      const assistantMessage: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: displayContent,
        actionType: action,
        suggestedText,
        timestamp: Date.now(),
      };

      const nextWithAssistant = [...nextWithUser, assistantMessage];
      setMessages(nextWithAssistant);
      persistMessages(nextWithAssistant);
    } catch (err: unknown) {
      if (generationIdRef.current !== genId) return;
      const errorMsg = err instanceof Error ? err.message : '알 수 없는 오류가 발생했습니다.';
      let autoTodoNote = '';
      try {
        const session = await invoke<BlueCloudSession | null>('bluecloud_get_session');
        if (isDeveloperBlueCloudSession(session) && session?.username) {
          await invoke<string>('aieb_append_developer_todo', {
            username: session.username,
            errorSummary: errorMsg,
            context: `OnlyChatMiniPanel/${action}`,
          });
          autoTodoNote = `\n\n✅ 개발자 계정(@${session.username}) 감지: TODO.md에 자동 등록되었습니다.`;
        }
      } catch {
        // Best-effort developer TODO registration
      }
      const nextWithError: ChatMessage[] = [
        ...nextWithUser,
        {
          id: `error-${Date.now()}`,
          role: 'assistant',
          content: `⚠️ 피드백 생성 실패: ${errorMsg}\n\nOnly Chat 데몬이나 로컬 AI 라우터(18880) 상태를 확인해 주세요.${autoTodoNote}`,
          timestamp: Date.now(),
        },
      ];
      setMessages(nextWithError);
      persistMessages(nextWithError);
    } finally {
      if (generationIdRef.current === genId) {
        setIsLoading(false);
        setStreamingText('');
        streamingTextRef.current = '';
      }
    }
  };

  const handleStopGeneration = () => {
    generationIdRef.current += 1;
    const partial = streamingTextRef.current.trim();
    if (partial) {
      const stoppedMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: `${partial}\n\n_(응답 생성이 중지되었습니다)_`,
        actionType: selectedAction,
        timestamp: Date.now(),
      };
      const next = [...messages, stoppedMsg];
      setMessages(next);
      persistMessages(next);
    }
    setIsLoading(false);
    setStreamingText('');
    streamingTextRef.current = '';
    textareaRef.current?.focus();
  };
  stopGenerationRef.current = handleStopGeneration;

  const handleRetryFromAssistant = (assistantIdx: number) => {
    if (isLoading) return;
    for (let i = assistantIdx - 1; i >= 0; i--) {
      const candidate = messages[i];
      if (candidate?.role === 'user') {
        void handleSendMessage(candidate.content, candidate.actionType || 'chat');
        return;
      }
    }
  };

  const handleQuickAction = (action: FeedbackActionType) => {
    setSelectedAction(action);
    if (action !== 'chat') {
      void handleSendMessage('', action);
    } else {
      textareaRef.current?.focus();
    }
  };

  const handleApply = (msg: ChatMessage) => {
    if (!msg.suggestedText) return;
    const actionInfo = ACTION_BUTTONS.find((b) => b.type === msg.actionType);
    const label = actionInfo?.label || 'AI 수정안';
    onApplyRevision(msg.suggestedText, label);
    setAppliedMessageId(msg.id);
    setTimeout(() => setAppliedMessageId(null), 4000);
  };

  const isSlashOpen = inputText.startsWith('/') && !inputText.includes('\n') && !isLoading;
  const slashQuery = isSlashOpen ? inputText.slice(1).trim().toLowerCase() : '';
  const filteredSlashCommands = isSlashOpen
    ? SLASH_COMMANDS.filter(
        (cmd) =>
          cmd.command.toLowerCase().includes(`/${slashQuery}`) ||
          cmd.label.toLowerCase().includes(slashQuery),
      )
    : [];

  const executeSlashCommand = (cmd: SlashCommandItem) => {
    setInputText('');
    setSlashIndex(0);
    if (cmd.kind === 'zen') {
      setIsImmersive((prev) => !prev);
      return;
    }
    if (cmd.kind === 'new') {
      handleNewChat();
      return;
    }
    if (cmd.action) {
      setSelectedAction(cmd.action);
      textareaRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (isSlashOpen && filteredSlashCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((prev) => (prev + 1) % filteredSlashCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex(
          (prev) => (prev - 1 + filteredSlashCommands.length) % filteredSlashCommands.length,
        );
        return;
      }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault();
        const chosen = filteredSlashCommands[slashIndex] ?? filteredSlashCommands[0];
        if (chosen) executeSlashCommand(chosen);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setInputText('');
        setSlashIndex(0);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (isLoading) return;
      void handleSendMessage();
    } else if (e.key === 'ArrowUp' && !inputText) {
      const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
      if (lastUserMsg) {
        e.preventDefault();
        setInputText(lastUserMsg.content);
      }
    }
  };

  const pastSessionCount = sessions.filter((s) =>
    s.messages.some((m) => m.id !== 'welcome'),
  ).length;

  const normalizedHistoryQuery = historyQuery.trim().toLowerCase();
  const filteredSessions = normalizedHistoryQuery
    ? sessions.filter(
        (s) =>
          s.title.toLowerCase().includes(normalizedHistoryQuery) ||
          s.messages.some(
            (m) => m.id !== 'welcome' && m.content.toLowerCase().includes(normalizedHistoryQuery),
          ),
      )
    : sessions;

  return (
    <div
      data-testid='onlychat-panel'
      data-immersive={isImmersive ? 'true' : 'false'}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDraggingOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingOver(false);
        if (e.dataTransfer.files?.length) {
          void handlePdfFiles(e.dataTransfer.files);
        }
      }}
      className={
        isImmersive
          ? 'fixed inset-0 z-[90] flex h-screen w-screen overflow-hidden bg-base-100 text-base-content'
          : 'relative flex h-full w-full flex-col overflow-hidden bg-base-100 text-base-content'
      }
    >
      {/* PDF Drag-and-Drop Overlay */}
      {isDraggingOver && (
        <div className='pointer-events-none absolute inset-0 z-50 flex flex-col items-center justify-center border-2 border-dashed border-primary bg-base-100/90 backdrop-blur-sm'>
          <div className='text-2xl mb-2'>📄</div>
          <p className='text-sm font-bold text-primary'>PDF 파일을 여기에 놓으세요</p>
          <p className='text-xs opacity-70 mt-1'>텍스트를 자동 추출해 대화 컨텍스트에 추가합니다</p>
        </div>
      )}

      {/* Left-Edge Auto-Reveal Sidebar Trigger in Immersive Mode */}
      {isImmersive && !showHistoryDrawer && (
        <button
          type='button'
          data-testid='sidebar-edge-trigger'
          onClick={() => setShowHistoryDrawer(true)}
          onMouseEnter={() => setShowHistoryDrawer(true)}
          aria-label='대화 기록 사이드바 열기'
          title='대화 기록 열기 (Ctrl+B)'
          className='fixed left-0 top-1/2 z-[95] -translate-y-1/2 flex h-16 w-2.5 items-center justify-center rounded-r-lg bg-base-300/40 hover:w-5 hover:bg-primary/25 transition-all duration-200 group'
        >
          <span className='text-[10px] opacity-0 group-hover:opacity-100 text-primary font-bold'>
            ›
          </span>
        </button>
      )}

      {/* Collapsible Past Conversations Drawer */}
      {showHistoryDrawer && (
        <aside
          data-testid='chat-history-drawer'
          className={`${
            isImmersive
              ? 'absolute inset-y-0 left-0 z-40 w-72 border-r shadow-2xl'
              : 'absolute inset-y-0 left-0 z-40 w-64 border-r shadow-xl'
          } flex flex-col border-base-300/60 bg-base-200/95 backdrop-blur-md`}
        >
          <div className='flex items-center justify-between border-b border-base-300/50 px-3 py-2.5'>
            <span className='text-xs font-bold'>🕒 과거 대화 ({sessions.length})</span>
            <div className='flex items-center gap-1'>
              <button type='button' onClick={handleNewChat} className='btn btn-xs btn-primary'>
                + 새 대화
              </button>
              <button
                type='button'
                onClick={() => setShowHistoryDrawer(false)}
                className='btn btn-xs btn-ghost btn-circle'
                aria-label='기록 닫기'
              >
                ✕
              </button>
            </div>
          </div>
          <div className='border-b border-base-300/40 px-2.5 py-2'>
            <input
              type='search'
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder='과거 대화 검색...'
              aria-label='과거 대화 검색'
              className='input input-xs input-bordered w-full bg-base-100/80 text-xs'
            />
          </div>
          <div className='flex-1 overflow-y-auto p-2 space-y-1'>
            {filteredSessions.length === 0 ? (
              <div className='px-2 py-4 text-center text-[11px] opacity-60'>
                검색어와 일치하는 대화가 없습니다.
              </div>
            ) : (
              filteredSessions.map((session) => {
                const isActive = session.id === activeSessionId;
                const msgCount = session.messages.filter((m) => m.id !== 'welcome').length;
                return (
                  <div
                    key={session.id}
                    onClick={() => handleSelectSession(session)}
                    className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-primary/15 text-primary font-semibold border border-primary/30'
                        : 'hover:bg-base-300/50'
                    }`}
                  >
                    <div className='min-w-0 flex-1'>
                      <div className='truncate'>{session.title || '새 대화'}</div>
                      <div className='text-[10px] opacity-60 mt-0.5'>
                        메시지 {msgCount}개 · {new Date(session.updatedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <button
                      type='button'
                      onClick={(e) => handleDeleteSession(session.id, e)}
                      className='btn btn-ghost btn-xs opacity-0 group-hover:opacity-100 px-1 text-error'
                      title='대화 삭제'
                    >
                      🗑
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Main Conversation Column */}
      <div className='flex flex-1 min-w-0 flex-col overflow-hidden'>
        {/* Top Header (Minimal Auto-Dimming Toolbar in Immersive Mode) */}
        <div
          data-testid='chat-top-toolbar'
          className={`flex items-center justify-between border-b border-base-300/50 px-3 py-2 transition-opacity duration-200 ${
            isImmersive
              ? 'bg-base-100/75 backdrop-blur-md opacity-70 hover:opacity-100 focus-within:opacity-100'
              : 'bg-base-200/50'
          }`}
        >
          <div className='flex items-center gap-2 min-w-0'>
            <button
              ref={historyToggleBtnRef}
              type='button'
              onClick={() => setShowHistoryDrawer((prev) => !prev)}
              aria-expanded={showHistoryDrawer}
              className='btn btn-xs btn-ghost gap-1 px-1.5'
              aria-label='과거 대화 목록 열기'
              title='과거 대화 목록 열기 (Ctrl+B)'
            >
              <span>🕒</span>
              <span className='hidden sm:inline text-[11px]'>기록({pastSessionCount})</span>
            </button>

            <div className='flex items-center gap-1.5 font-bold text-sky-400 shrink-0'>
              <AiSparkleIcon size={16} color='#38bdf8' />
              <span className='text-sm'>{isImmersive ? '몰입 대화' : 'AI 어시스턴트'}</span>
            </div>

            {(!isImmersive || showZenTools) && (
              <button
                type='button'
                onClick={() => setIsRouterModalOpen(true)}
                className='flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium border border-sky-400/40 bg-sky-950/40 hover:bg-sky-900/60 text-sky-200 transition-colors cursor-pointer shadow-sm truncate'
                title='클릭하여 AI Router 로그인 및 계정 연동 상태 관리'
              >
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    serviceStatus.connected ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                <span className='opacity-90 truncate'>{serviceStatus.serviceName}</span>
              </button>
            )}
          </div>

          <div className='flex items-center gap-1 shrink-0'>
            <button
              type='button'
              onClick={handleNewChat}
              className='btn btn-xs btn-ghost text-[11px]'
              title='새 대화 시작 (Ctrl+Shift+N)'
            >
              + 새 대화
            </button>

            {isImmersive && (
              <>
                <button
                  type='button'
                  data-testid='reading-comfort-toggle'
                  onClick={() => setZenLargeText((prev) => !prev)}
                  className={`btn btn-xs ${zenLargeText ? 'btn-primary' : 'btn-ghost'} text-[11px] font-serif`}
                  title='가독성 글자 크기 전환 (보통 / 크게)'
                >
                  Aa
                </button>
                <button
                  type='button'
                  onClick={() => setShowZenTools((prev) => !prev)}
                  className={`btn btn-xs ${showZenTools ? 'btn-primary' : 'btn-ghost'} text-[11px]`}
                  title='원고 연동 및 빠른 도구 표시'
                >
                  도구
                </button>
              </>
            )}

            <button
              type='button'
              onClick={() => setIsImmersive((prev) => !prev)}
              aria-pressed={isImmersive}
              className={`btn btn-xs gap-1 ${isImmersive ? 'btn-primary' : 'btn-outline border-base-300'}`}
              title='몰입형 대화창 전환 (Ctrl+Shift+Z / Esc)'
            >
              <span>{isImmersive ? '↙ 집중 해제' : '⛶ 몰입 모드'}</span>
            </button>

            {onClose && !isImmersive && (
              <button
                type='button'
                onClick={onClose}
                className='btn btn-xs btn-circle btn-ghost'
                title='채팅창 닫기'
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Manuscript Context Strip & Quick Action Chips (Hidden in Zen Mode unless toggled) */}
        {(!isImmersive || showZenTools) && (
          <>
            <div className='flex items-center justify-between border-b border-base-300/30 bg-primary/5 px-3 py-1.5 text-[11px]'>
              <div className='flex items-center gap-1 truncate'>
                <span className='font-bold text-primary'>📖 연동 원고:</span>
                <span className='truncate font-medium opacity-85'>{manuscriptTitle || '무제'}</span>
              </div>
              <div className='flex items-center gap-1.5 shrink-0 opacity-85'>
                <span>{manuscriptBody.length.toLocaleString()}자</span>
                <button
                  type='button'
                  disabled={isPublishing3F}
                  onClick={async () => {
                    setIsPublishing3F(true);
                    try {
                      const res = await publishManuscriptTo3F(
                        'brunch',
                        manuscriptTitle || '무제',
                        manuscriptBody || '',
                      );
                      const next = [
                        ...messages,
                        {
                          id: `pub-${Date.now()}`,
                          role: 'assistant' as const,
                          content: res.success
                            ? `☕ **브런치 3F 연동 완료**\n\n${res.note}`
                            : `⚠️ 브런치 열기 실패: ${res.note}`,
                          timestamp: Date.now(),
                        },
                      ];
                      setMessages(next);
                      persistMessages(next);
                    } finally {
                      setIsPublishing3F(false);
                    }
                  }}
                  className='btn btn-xs btn-warning btn-outline h-5 min-h-0 px-1.5 text-[10px]'
                  title='현재 원고를 3F 브라우저 브런치 에디터에 바로 채우기'
                >
                  {isPublishing3F ? '전송 중…' : '☕ 브런치 채우기'}
                </button>
              </div>
            </div>

            <div className='flex items-center gap-1 overflow-x-auto border-b border-base-300/40 bg-base-100 px-2 py-2 no-scrollbar'>
              {ACTION_BUTTONS.map((btn) => (
                <button
                  key={btn.type}
                  type='button'
                  onClick={() => handleQuickAction(btn.type)}
                  disabled={isLoading}
                  className={`btn btn-xs whitespace-nowrap gap-1 ${
                    selectedAction === btn.type
                      ? 'btn-primary font-bold'
                      : 'btn-ghost border border-base-300/60'
                  }`}
                  title={btn.shortDesc}
                >
                  <span>{btn.icon}</span>
                  <span>{btn.label}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {/* Centered Immersive Chat Messages Body */}
        <div
          ref={messagesContainerRef}
          onScroll={handleMessagesScroll}
          className={`relative flex-1 overflow-y-auto ${isImmersive ? 'px-6 py-8' : 'px-3 py-4'}`}
        >
          <div
            className={
              isImmersive
                ? `mx-auto w-full ${zenLargeText ? 'max-w-[74ch]' : 'max-w-[68ch]'} space-y-6`
                : 'space-y-3'
            }
          >
            {messages.map((msg, msgIdx) => (
              <div
                key={msg.id}
                className={`group/msg flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  data-testid={`chat-message-${msg.role}`}
                  className={`${
                    isImmersive
                      ? msg.role === 'user'
                        ? `max-w-[78%] px-4 py-2.5 ${zenLargeText ? 'text-base leading-7' : 'text-[15px] leading-[1.7]'} rounded-2xl bg-primary text-primary-content font-medium rounded-tr-sm shadow-sm`
                        : `w-full px-1 py-1 ${zenLargeText ? 'text-base leading-[1.85]' : 'text-[15px] leading-[1.78]'} tracking-[-0.01em] text-base-content/95`
                      : `max-w-[90%] px-3.5 py-2.5 text-xs leading-relaxed rounded-2xl ${
                          msg.role === 'user'
                            ? 'bg-primary text-primary-content font-medium rounded-tr-none'
                            : 'bg-base-200/80 border border-base-300/50 rounded-tl-none shadow-sm'
                        }`
                  }`}
                >
                  {msg.role === 'user' ? (
                    <div className='space-y-1.5'>
                      {msg.attachedDocNames && msg.attachedDocNames.length > 0 && (
                        <div className='flex flex-wrap gap-1'>
                          {msg.attachedDocNames.map((docName) => (
                            <span
                              key={docName}
                              className='inline-flex items-center gap-1 rounded-full bg-primary-content/15 px-2 py-0.5 text-[10px] font-medium'
                            >
                              📄 {docName}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className='whitespace-pre-wrap'>{msg.content}</div>
                    </div>
                  ) : (
                    <div
                      className={`prose prose-neutral dark:prose-invert max-w-none prose-p:my-2 prose-pre:my-3 prose-ul:my-2 prose-ol:my-2 ${
                        isImmersive
                          ? zenLargeText
                            ? 'text-base leading-[1.85]'
                            : 'text-[15px] leading-[1.78]'
                          : 'text-xs'
                      }`}
                    >
                      <ReactMarkdown components={MARKDOWN_COMPONENTS}>{msg.content}</ReactMarkdown>
                    </div>
                  )}
                </div>

                {/* AI Revision Apply Button Card */}
                {msg.role === 'assistant' && msg.suggestedText && (
                  <div className='mt-2 w-[95%] rounded-xl border border-primary/30 bg-primary/10 p-2.5 shadow-sm'>
                    <div className='flex items-center justify-between mb-1.5'>
                      <div className='flex items-center gap-1 text-[11px] font-bold text-primary'>
                        <span>🪄 AI 원고 수정 제안</span>
                        <span className='opacity-60 font-normal'>
                          ({msg.suggestedText.length.toLocaleString()}자)
                        </span>
                      </div>
                      <div className='flex items-center gap-1'>
                        <button
                          type='button'
                          disabled={isPublishing3F}
                          onClick={async () => {
                            if (!msg.suggestedText) return;
                            setIsPublishing3F(true);
                            try {
                              const res = await publishManuscriptTo3F(
                                'brunch',
                                manuscriptTitle || '무제',
                                msg.suggestedText,
                              );
                              const next = [
                                ...messages,
                                {
                                  id: `pub-${Date.now()}`,
                                  role: 'assistant' as const,
                                  content: res.success
                                    ? `☕ **브런치 3F 자동 입력 결과**\n\n${res.note}`
                                    : `⚠️ 브런치 자동 입력 실패: ${res.note}`,
                                  timestamp: Date.now(),
                                },
                              ];
                              setMessages(next);
                              persistMessages(next);
                            } finally {
                              setIsPublishing3F(false);
                            }
                          }}
                          className='btn btn-xs btn-warning btn-outline gap-1 font-bold'
                          title='이 다듬어진 원고를 3F 브라우저 브런치에 자동 입력'
                        >
                          <span>☕ 브런치에 채우기</span>
                        </button>
                        <button
                          type='button'
                          onClick={() => handleApply(msg)}
                          className='btn btn-xs btn-primary gap-1 shadow-sm font-bold'
                        >
                          <span>
                            {appliedMessageId === msg.id ? '✓ 적용 완료!' : '🪄 본문에 적용하기'}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className='max-h-28 overflow-y-auto rounded bg-base-100/80 p-2 text-[11px] font-mono leading-relaxed opacity-90 border border-base-300/40 select-all'>
                      {msg.suggestedText.slice(0, 300)}
                      {msg.suggestedText.length > 300 ? '...' : ''}
                    </div>

                    <div className='mt-1.5 flex items-center justify-between text-[10px] opacity-60'>
                      <span>💡 적용 즉시 원고에 반영됩니다</span>
                      <span className='font-semibold text-secondary'>
                        Ctrl+Z 로 언제든 되돌리기 가능
                      </span>
                    </div>
                  </div>
                )}

                <div className='mt-1 flex items-center gap-2 px-1'>
                  <span className='text-[9px] opacity-40'>
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {msg.role === 'user' && (
                    <button
                      type='button'
                      data-testid='user-edit-resend-btn'
                      onClick={() => {
                        setInputText(msg.content);
                        textareaRef.current?.focus();
                      }}
                      className='text-[10px] opacity-0 group-hover/msg:opacity-80 hover:!opacity-100 hover:text-primary transition-opacity'
                      title='이 질문을 입력창으로 불러와 수정 후 재전송'
                    >
                      ✎ 수정
                    </button>
                  )}
                  {msg.role === 'assistant' && msg.id.startsWith('error-') && (
                    <button
                      type='button'
                      onClick={async () => {
                        try {
                          const session = await invoke<BlueCloudSession | null>(
                            'bluecloud_get_session',
                          );
                          if (isDeveloperBlueCloudSession(session) && session?.username) {
                            await invoke<string>('aieb_append_developer_todo', {
                              username: session.username,
                              errorSummary: msg.content.slice(0, 300),
                              context: 'OnlyChatMiniPanel/manual_feedback',
                            });
                            setFeedbackSentMap((prev) => ({
                              ...prev,
                              [msg.id]: 'TODO.md 등록 완료 ✓',
                            }));
                            return;
                          }
                        } catch {}
                        try {
                          await navigator.clipboard?.writeText(
                            `[AIEB 오류 피드백]\n${msg.content}`,
                          );
                          setFeedbackSentMap((prev) => ({
                            ...prev,
                            [msg.id]: '피드백 복사 완료 ✓',
                          }));
                        } catch {
                          setFeedbackSentMap((prev) => ({ ...prev, [msg.id]: '전송됨 ✓' }));
                        }
                      }}
                      className='btn btn-xs btn-error btn-outline gap-1 text-[10px]'
                      title='오류 내용을 개발자 TODO 또는 피드백으로 즉시 전송'
                    >
                      <span>📩 {feedbackSentMap[msg.id] || '바로 피드백 전송하기'}</span>
                    </button>
                  )}
                  {msg.role === 'assistant' && msg.id !== 'welcome' && (
                    <div className='flex items-center gap-2 opacity-60 group-hover/msg:opacity-100 transition-opacity'>
                      <button
                        type='button'
                        onClick={() => void copyMessageContent(msg.id, msg.content)}
                        className='text-[10px] hover:text-primary transition-colors'
                        title='답변 내용 복사 (최근 답변: Ctrl+Shift+C)'
                      >
                        {copiedMessageId === msg.id ? '✓ 복사됨' : '📋 복사'}
                      </button>
                      <button
                        type='button'
                        onClick={() => handleRetryFromAssistant(msgIdx)}
                        disabled={isLoading}
                        className='text-[10px] hover:text-primary transition-colors'
                        title='직전 질문으로 답변 다시 생성'
                      >
                        ↻ 다시 생성
                      </button>
                      <button
                        type='button'
                        onClick={() => {
                          const excerpt = msg.content.replace(/\s+/g, ' ').slice(0, 120);
                          setInputText(`"${excerpt}..." 부분에 대해 이어서 질문: `);
                          textareaRef.current?.focus();
                        }}
                        className='text-[10px] hover:text-primary transition-colors'
                        title='이 답변을 인용해 이어서 질문'
                      >
                        ↩ 이어서 질문
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {/* 1-Click Starter Prompts on Fresh Session */}
            {messages.length === 1 && messages[0]?.id === 'welcome' && !isLoading && (
              <div
                data-testid='starter-prompts'
                className={`grid gap-2 pt-1 ${isImmersive ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`}
              >
                {STARTER_PROMPTS.map((starter) => (
                  <button
                    key={starter.id}
                    type='button'
                    onClick={() => {
                      setSelectedAction(starter.action);
                      void handleSendMessage(starter.prompt, starter.action);
                    }}
                    className='flex items-start gap-2 rounded-xl border border-base-300/60 bg-base-200/40 px-3 py-2 text-left text-xs transition-all hover:border-primary/50 hover:bg-primary/5'
                  >
                    <span className='text-sm shrink-0'>{starter.icon}</span>
                    <div className='min-w-0'>
                      <div className='font-semibold text-[11px] text-base-content'>
                        {starter.label}
                      </div>
                      <div className='text-[10px] opacity-60 truncate'>{starter.prompt}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Live Streaming Indicator */}
            {isLoading && (
              <div className='flex flex-col items-start'>
                <div
                  className={`${
                    isImmersive
                      ? `w-full px-1 py-1 ${zenLargeText ? 'text-base leading-[1.85]' : 'text-[15px] leading-[1.78]'} tracking-[-0.01em]`
                      : 'max-w-[90%] p-3 text-xs rounded-2xl rounded-tl-none bg-base-200/80 border border-base-300/50 shadow-sm'
                  }`}
                >
                  {streamingText ? (
                    <div>
                      <div
                        className={`prose prose-neutral dark:prose-invert max-w-none prose-p:my-2 prose-pre:my-3 ${
                          isImmersive
                            ? zenLargeText
                              ? 'text-base leading-[1.85]'
                              : 'text-[15px] leading-[1.78]'
                            : 'text-xs'
                        }`}
                      >
                        <ReactMarkdown components={MARKDOWN_COMPONENTS}>
                          {streamingText}
                        </ReactMarkdown>
                      </div>
                      <div className='mt-1.5 flex items-center gap-2'>
                        <span
                          data-testid='streaming-cursor'
                          aria-hidden='true'
                          className='inline-block w-2 h-4 align-middle bg-primary/80 animate-pulse rounded-sm'
                        />
                        <span className='text-[10px] opacity-55 tabular-nums'>
                          생성 중 · {streamingText.length.toLocaleString()}자 · Esc 중지
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className='flex items-center gap-2 text-primary font-medium'>
                      <span className='loading loading-dots loading-xs' />
                      <span>맥락을 분석하고 답변을 생성하고 있습니다...</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>
        </div>

        {/* Floating Scroll-to-Bottom Button when user scrolled up */}
        {showScrollToBottom && (
          <div className='relative flex justify-center'>
            <button
              type='button'
              data-testid='scroll-to-bottom-btn'
              onClick={() => scrollToBottom('smooth')}
              className='absolute -top-9 z-30 btn btn-xs rounded-full border border-base-300/80 bg-base-100/95 shadow-md backdrop-blur-sm text-[11px] hover:bg-primary hover:text-primary-content gap-1.5'
            >
              {isLoading && <span className='h-1.5 w-1.5 rounded-full bg-primary animate-ping' />}
              <span>{isLoading ? '답변 생성 중 · 최신으로 ↓' : '↓ 최신 답변으로'}</span>
            </button>
          </div>
        )}

        {/* Bottom Input Area */}
        <div
          className={`group/composer border-t border-base-300/50 ${isImmersive ? 'bg-base-100/80 backdrop-blur-md px-4 py-3' : 'bg-base-200/40 p-2.5'}`}
        >
          <div
            className={
              isImmersive
                ? `relative mx-auto w-full ${zenLargeText ? 'max-w-[74ch]' : 'max-w-[68ch]'}`
                : 'relative'
            }
          >
            {/* Slash Command Palette */}
            {isSlashOpen && filteredSlashCommands.length > 0 && (
              <div
                data-testid='slash-command-menu'
                role='listbox'
                aria-label='빠른 명령 메뉴'
                className='absolute bottom-full left-0 right-0 z-40 mb-2 overflow-hidden rounded-xl border border-base-300/80 bg-base-100/95 shadow-xl backdrop-blur-md'
              >
                <div className='border-b border-base-300/40 px-3 py-1.5 text-[10px] font-semibold opacity-60'>
                  빠른 명령 (↑↓ 이동 · Enter 실행 · Esc 닫기)
                </div>
                <div className='max-h-48 overflow-y-auto p-1'>
                  {filteredSlashCommands.map((cmd, idx) => (
                    <button
                      key={cmd.id}
                      type='button'
                      role='option'
                      aria-selected={idx === slashIndex}
                      onClick={() => executeSlashCommand(cmd)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                        idx === slashIndex
                          ? 'bg-primary/15 text-primary font-semibold'
                          : 'hover:bg-base-200/70'
                      }`}
                    >
                      <div className='flex items-center gap-2 min-w-0'>
                        <code className='rounded bg-base-200 px-1.5 py-0.5 text-[11px] font-mono text-primary'>
                          {cmd.command}
                        </code>
                        <span className='truncate'>{cmd.label}</span>
                      </div>
                      <span className='text-[10px] opacity-60 truncate ml-2'>{cmd.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {/* Context Pills: Past Chat Memory + Attached PDFs */}
            <div className='mb-1.5 flex flex-wrap items-center gap-1.5'>
              <button
                type='button'
                onClick={() => setIncludePastContext((prev) => !prev)}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium border transition-colors ${
                  includePastContext
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-base-300/60 bg-base-100/60 opacity-60'
                }`}
                title='이전 대화 세션의 관련 내용을 자동으로 검색해 질문 맥락에 포함합니다'
              >
                <span>🧠 과거 대화 참조 {includePastContext ? 'ON' : 'OFF'}</span>
                {lastReferencedPastCount > 0 && includePastContext && (
                  <span className='opacity-75'>({lastReferencedPastCount}건)</span>
                )}
              </button>

              {attachedPdfs.map((doc) => (
                <span
                  key={doc.id}
                  className='inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-300'
                  title={`${doc.pageCount}페이지 · ${doc.charCount.toLocaleString()}자 추출됨`}
                >
                  <span>📄 {doc.name}</span>
                  <span className='opacity-70'>
                    ({doc.pageCount}p · {doc.charCount.toLocaleString()}자
                    {doc.truncated ? ' · 일부 발췌' : ''})
                  </span>
                  <button
                    type='button'
                    onClick={() => setAttachedPdfs((prev) => prev.filter((p) => p.id !== doc.id))}
                    className='ml-0.5 hover:text-error'
                    aria-label={`${doc.name} 첨부 제거`}
                  >
                    ✕
                  </button>
                </span>
              ))}

              {isExtractingPdf && (
                <span className='inline-flex items-center gap-1 text-[10px] text-primary'>
                  <span className='loading loading-spinner loading-xs' />
                  PDF 텍스트 추출 중...
                </span>
              )}
              {pdfError && <span className='text-[10px] text-error'>⚠️ {pdfError}</span>}
            </div>

            <div
              className={`relative flex items-end gap-1.5 border border-base-300/60 bg-base-100 p-1.5 focus-within:border-primary/60 ${
                isImmersive ? 'rounded-2xl shadow-lg p-2' : 'rounded-xl shadow-inner'
              }`}
            >
              <input
                ref={pdfInputRef}
                type='file'
                accept='.pdf,application/pdf'
                multiple
                className='hidden'
                data-testid='pdf-file-input'
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handlePdfFiles(e.target.files);
                  }
                }}
              />
              <button
                type='button'
                onClick={() => pdfInputRef.current?.click()}
                disabled={isLoading || isExtractingPdf}
                className='btn btn-xs btn-ghost border border-base-300/60 shrink-0'
                title='PDF 파일 첨부 (또는 대화창에 드래그앤드롭)'
              >
                📎 PDF
              </button>

              <textarea
                ref={textareaRef}
                rows={isImmersive ? 3 : 2}
                className={`flex-1 resize-none overflow-y-auto bg-transparent px-2 py-1 outline-none placeholder:opacity-40 leading-relaxed font-sans ${
                  isImmersive ? 'text-sm max-h-[200px]' : 'text-xs max-h-[140px]'
                }`}
                placeholder={
                  isLoading
                    ? '답변 생성 중... 다음 질문을 미리 입력해 둘 수 있습니다 (Esc 중지)'
                    : '지금까지의 대화나 첨부한 PDF, 원고에 대해 자유롭게 질문하세요 (/ 명령어 · Enter 전송)'
                }
                value={inputText}
                onChange={(e) => {
                  setInputText(e.target.value);
                  setSlashIndex(0);
                }}
                onKeyDown={handleKeyDown}
              />
              {isLoading ? (
                <button
                  type='button'
                  data-testid='stop-generation-btn'
                  onClick={handleStopGeneration}
                  className='btn btn-xs btn-error btn-outline font-bold shrink-0'
                  title='응답 생성 즉시 중지'
                >
                  ■ 중지
                </button>
              ) : (
                <button
                  type='button'
                  onClick={() => void handleSendMessage()}
                  disabled={
                    isExtractingPdf ||
                    (!inputText.trim() && selectedAction === 'chat' && attachedPdfs.length === 0)
                  }
                  className='btn btn-xs btn-primary font-bold shrink-0'
                >
                  전송 ➔
                </button>
              )}
            </div>

            <div
              className={`mt-1.5 flex items-center justify-between px-1 text-[10px] transition-opacity ${
                isImmersive
                  ? 'opacity-0 group-hover/composer:opacity-75 group-focus-within/composer:opacity-75'
                  : 'opacity-60'
              }`}
            >
              <span>
                Enter 전송 · Shift+Enter 줄바꿈 · Ctrl+Shift+Z 몰입 · Ctrl+Shift+Y 입력창 ·
                Ctrl+Shift+C 복사 · Ctrl+B 기록 · Ctrl+Shift+N 새 대화 · ↑ 이전 질문
              </span>
              <span className='text-primary font-medium'>PDF 드래그앤드롭 지원</span>
            </div>
          </div>
        </div>
      </div>

      {/* AI Router Modal Dialog */}
      <AiRouterModal
        isOpen={isRouterModalOpen}
        onClose={() => setIsRouterModalOpen(false)}
        onStatusChange={(connected) => {
          if (connected) {
            void checkOnlyChatServiceStatus().then(setServiceStatus);
          }
        }}
      />
    </div>
  );
}

export default React.memo(OnlyChatMiniPanel);
