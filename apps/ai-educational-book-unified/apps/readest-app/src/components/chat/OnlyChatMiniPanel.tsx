'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import AiRouterModal from './AiRouterModal';
import { AiSparkleIcon } from '@/components/icons/CustomWriterIcons';
import {
  type ChatMessage,
  type FeedbackActionType,
  checkOnlyChatServiceStatus,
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
    '안녕하세요! **몰입형 AI 대화창**입니다.\n\n- **집중 모드 (`Ctrl+Shift+Z`)**: 불필요한 툴바를 숨기고 대화에만 온전히 집중할 수 있습니다.\n- **과거 대화 기반 질의**: 지금까지 나눈 대화 기록을 바탕으로 이어서 질문할 수 있습니다.\n- **PDF 첨부 (`📎 PDF` 또는 드래그앤드롭)**: PDF 문서를 올려 내용 기반 질의응답을 바로 진행할 수 있습니다.',
  timestamp: Date.now(),
};

function OnlyChatMiniPanel({
  manuscriptTitle,
  manuscriptBody,
  onApplyRevision,
  onClose,
}: OnlyChatMiniPanelProps) {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [inputText, setInputText] = useState('');
  const [selectedAction, setSelectedAction] = useState<FeedbackActionType>('chat');
  const [isLoading, setIsLoading] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [appliedMessageId, setAppliedMessageId] = useState<string | null>(null);
  const [isPublishing3F, setIsPublishing3F] = useState(false);
  const [isRouterModalOpen, setIsRouterModalOpen] = useState(false);

  // Immersive Focus (Zen) Mode & Context Controls
  const [isImmersive, setIsImmersive] = useState(false);
  const [showZenTools, setShowZenTools] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [historyQuery, setHistoryQuery] = useState('');
  const [includePastContext, setIncludePastContext] = useState(true);
  const [lastReferencedPastCount, setLastReferencedPastCount] = useState(0);

  // PDF Attachments
  const [attachedPdfs, setAttachedPdfs] = useState<AttachedPdfDocument[]>([]);
  const [isExtractingPdf, setIsExtractingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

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
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  // Load persisted chat sessions on mount
  useEffect(() => {
    const saved = loadChatSessions();
    if (saved.length > 0) {
      setSessions(saved);
      const latest = saved[0]!;
      setActiveSessionId(latest.id);
      setMessages(latest.messages.length > 0 ? (latest.messages as ChatMessage[]) : [WELCOME_MESSAGE]);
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

  // Auto-scroll on new messages or streaming
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  // Global keyboard shortcuts for Zen mode (Ctrl+Shift+Z toggle, Esc exit)
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setIsImmersive((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        const fresh = createNewChatSession(manuscriptTitle);
        setActiveSessionId(fresh.id);
        setMessages([WELCOME_MESSAGE]);
        setSessions((prev) => upsertChatSession(prev, fresh));
        setShowHistoryDrawer(false);
        setLastReferencedPastCount(0);
        textareaRef.current?.focus();
      } else if (e.key === 'Escape' && isImmersive && !isRouterModalOpen) {
        e.preventDefault();
        setIsImmersive(false);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [isImmersive, isRouterModalOpen]);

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
    setMessages(session.messages.length > 0 ? (session.messages as ChatMessage[]) : [WELCOME_MESSAGE]);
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
        setMessages(next[0]!.messages.length > 0 ? (next[0]!.messages as ChatMessage[]) : [WELCOME_MESSAGE]);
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

  const handleSendMessage = async (customPrompt?: string, actionTypeOverride?: FeedbackActionType) => {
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
          accumulated += chunk;
          setStreamingText(accumulated);
        },
      });

      const { suggestedText } = extractSuggestedManuscript(fullResponse);

      const assistantMessage: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: fullResponse,
        actionType: action,
        suggestedText,
        timestamp: Date.now(),
      };

      const nextWithAssistant = [...nextWithUser, assistantMessage];
      setMessages(nextWithAssistant);
      persistMessages(nextWithAssistant);
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : '알 수 없는 오류가 발생했습니다.';
      const nextWithError: ChatMessage[] = [
        ...nextWithUser,
        {
          id: `error-${Date.now()}`,
          role: 'assistant',
          content: `⚠️ 피드백 생성 실패: ${errorMsg}\n\nOnly Chat 데몬이나 로컬 AI 라우터(18880) 상태를 확인해 주세요.`,
          timestamp: Date.now(),
        },
      ];
      setMessages(nextWithError);
      persistMessages(nextWithError);
    } finally {
      setIsLoading(false);
      setStreamingText('');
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendMessage();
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

      {/* Collapsible Past Conversations Drawer */}
      {showHistoryDrawer && (
        <aside
          data-testid='chat-history-drawer'
          className={`${
            isImmersive ? 'w-72 shrink-0 border-r' : 'absolute inset-y-0 left-0 z-40 w-64 border-r shadow-xl'
          } flex flex-col border-base-300/60 bg-base-200/95 backdrop-blur-md`}
        >
          <div className='flex items-center justify-between border-b border-base-300/50 px-3 py-2.5'>
            <span className='text-xs font-bold'>🕒 과거 대화 ({sessions.length})</span>
            <div className='flex items-center gap-1'>
              <button
                type='button'
                onClick={handleNewChat}
                className='btn btn-xs btn-primary'
              >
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
        {/* Top Header */}
        <div
          className={`flex items-center justify-between border-b border-base-300/50 px-3 py-2 ${
            isImmersive ? 'bg-base-100/80 backdrop-blur-sm' : 'bg-base-200/50'
          }`}
        >
          <div className='flex items-center gap-2 min-w-0'>
            <button
              type='button'
              onClick={() => setShowHistoryDrawer((prev) => !prev)}
              className='btn btn-xs btn-ghost gap-1 px-1.5'
              title='과거 대화 목록 열기'
            >
              <span>🕒</span>
              <span className='hidden sm:inline text-[11px]'>기록({pastSessionCount})</span>
            </button>

            <div className='flex items-center gap-1.5 font-bold text-sky-400 shrink-0'>
              <AiSparkleIcon size={16} color='#38bdf8' />
              <span className='text-sm'>{isImmersive ? '몰입 대화' : 'AI 어시스턴트'}</span>
            </div>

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
          </div>

          <div className='flex items-center gap-1 shrink-0'>
            <button
              type='button'
              onClick={handleNewChat}
              className='btn btn-xs btn-ghost text-[11px]'
              title='새 대화 시작'
            >
              + 새 대화
            </button>

            {isImmersive && (
              <button
                type='button'
                onClick={() => setShowZenTools((prev) => !prev)}
                className={`btn btn-xs ${showZenTools ? 'btn-primary' : 'btn-ghost'} text-[11px]`}
                title='원고 연동 및 빠른 도구 표시'
              >
                도구
              </button>
            )}

            <button
              type='button'
              onClick={() => setIsImmersive((prev) => !prev)}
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
        <div className='flex-1 overflow-y-auto px-3 py-4'>
          <div className={isImmersive ? 'mx-auto w-full max-w-3xl space-y-5' : 'space-y-3'}>
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`${
                    isImmersive ? 'max-w-[85%] px-4 py-3 text-sm leading-7' : 'max-w-[90%] px-3.5 py-2.5 text-xs leading-relaxed'
                  } rounded-2xl ${
                    msg.role === 'user'
                      ? 'bg-primary text-primary-content font-medium rounded-tr-none'
                      : isImmersive
                        ? 'bg-base-200/50 border border-base-300/40 rounded-tl-none'
                        : 'bg-base-200/80 border border-base-300/50 rounded-tl-none shadow-sm'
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
                      className={`prose prose-neutral dark:prose-invert max-w-none ${
                        isImmersive ? 'text-sm leading-7' : 'text-xs'
                      }`}
                    >
                      <ReactMarkdown>{msg.content}</ReactMarkdown>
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
                          <span>{appliedMessageId === msg.id ? '✓ 적용 완료!' : '🪄 본문에 적용하기'}</span>
                        </button>
                      </div>
                    </div>

                    <div className='max-h-28 overflow-y-auto rounded bg-base-100/80 p-2 text-[11px] font-mono leading-relaxed opacity-90 border border-base-300/40 select-all'>
                      {msg.suggestedText.slice(0, 300)}
                      {msg.suggestedText.length > 300 ? '...' : ''}
                    </div>

                    <div className='mt-1.5 flex items-center justify-between text-[10px] opacity-60'>
                      <span>💡 적용 즉시 원고에 반영됩니다</span>
                      <span className='font-semibold text-secondary'>Ctrl+Z 로 언제든 되돌리기 가능</span>
                    </div>
                  </div>
                )}

                <span className='mt-1 text-[9px] opacity-40 px-1'>
                  {new Date(msg.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}

            {/* Live Streaming Indicator */}
            {isLoading && (
              <div className='flex flex-col items-start'>
                <div
                  className={`${
                    isImmersive ? 'max-w-[85%] p-4 text-sm leading-7' : 'max-w-[90%] p-3 text-xs'
                  } rounded-2xl rounded-tl-none bg-base-200/80 border border-base-300/50 shadow-sm`}
                >
                  {streamingText ? (
                    <div
                      className={`prose prose-neutral dark:prose-invert max-w-none ${
                        isImmersive ? 'text-sm leading-7' : 'text-xs'
                      }`}
                    >
                      <ReactMarkdown>{streamingText}</ReactMarkdown>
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

        {/* Bottom Input Area */}
        <div className='border-t border-base-300/50 bg-base-200/40 p-2.5'>
          <div className={isImmersive ? 'mx-auto w-full max-w-3xl' : ''}>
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
                    ({doc.pageCount}p · {doc.charCount.toLocaleString()}자{doc.truncated ? ' · 일부 발췌' : ''})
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

            <div className='relative flex items-end gap-1.5 rounded-xl border border-base-300/60 bg-base-100 p-1.5 shadow-inner focus-within:border-primary/60'>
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
                className={`flex-1 resize-none bg-transparent px-2 py-1 outline-none placeholder:opacity-40 leading-relaxed font-sans ${
                  isImmersive ? 'text-sm' : 'text-xs'
                }`}
                placeholder='지금까지의 대화나 첨부한 PDF, 원고에 대해 자유롭게 질문하세요 (Enter: 전송, Shift+Enter: 줄바꿈)'
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isLoading}
              />
              <button
                type='button'
                onClick={() => void handleSendMessage()}
                disabled={
                  isLoading ||
                  isExtractingPdf ||
                  (!inputText.trim() && selectedAction === 'chat' && attachedPdfs.length === 0)
                }
                className='btn btn-xs btn-primary font-bold shrink-0'
              >
                {isLoading ? <span className='loading loading-spinner loading-xs' /> : '전송 ➔'}
              </button>
            </div>

            <div className='mt-1.5 flex items-center justify-between px-1 text-[10px] opacity-60'>
              <span>Enter 전송 · Shift+Enter 줄바꿈 · Ctrl+Shift+Z 몰입 모드 · Ctrl+Shift+N 새 대화</span>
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
