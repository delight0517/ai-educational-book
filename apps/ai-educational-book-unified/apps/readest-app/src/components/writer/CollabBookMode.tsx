'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { isTauriAppPlatform } from '@/services/environment';
import HighlightMarkdown from '@/components/writer/HighlightMarkdown';
import type { BlueCloudSession } from './BlueCloudLoginModal';

export interface CollabBlock {
  id: string;
  orderKey: number;
  content: string;
  author: string;
  authorColor: string;
  lamportClock: number;
  updatedAt: number;
  deleted?: boolean;
}

export interface CollabFeedback {
  id: string;
  blockId: string;
  pageNumber: number;
  tag: string;
  text: string;
  author: string;
  createdAt: number;
  resolved: boolean;
}

export interface CollabBookState {
  bookRoomId: string;
  title: string;
  subtitle: string;
  lamportClock: number;
  blocks: CollabBlock[];
  feedbacks: CollabFeedback[];
  contributors: string[];
}

export interface BookPage {
  pageNumber: number;
  chapterTitle: string;
  blocks: CollabBlock[];
  charCount: number;
  wordCount: number;
  isCover: boolean;
  feedbackCount: number;
}

export interface PaginatedBook {
  totalPages: number;
  pages: BookPage[];
}

interface CollabBookModeProps {
  documentId: string;
  title: string;
  markdownBody: string;
  onSyncMarkdownBack: (nextMarkdown: string) => void;
  blueCloudSession: BlueCloudSession | null;
  onOpenBlueCloudLogin: () => void;
}

const FEEDBACK_TAGS = ['#피드백', '#수정제안', '#메모', '#질문'];

export default function CollabBookMode({
  documentId,
  title,
  markdownBody,
  onSyncMarkdownBack,
  blueCloudSession,
  onOpenBlueCloudLogin,
}: CollabBookModeProps) {
  const authorName =
    blueCloudSession?.displayName || blueCloudSession?.username || '나(로컬 작가)';

  const [roomId, setRoomId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(`aieb_collab_room_${documentId}`) || documentId.slice(0, 16);
    }
    return documentId.slice(0, 16);
  });
  const [collabState, setCollabState] = useState<CollabBookState | null>(null);
  const [paginated, setPaginated] = useState<PaginatedBook>({ totalPages: 1, pages: [] });
  const [currentSpreadIndex, setCurrentSpreadIndex] = useState(0);
  const [flipDirection, setFlipDirection] = useState<'next' | 'prev' | null>(null);
  const [showAttribution, setShowAttribution] = useState(true);
  const [showFeedbackDrawer, setShowFeedbackDrawer] = useState(true);
  const [autoSync, setAutoSync] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string>('');
  const [syncing, setSyncing] = useState(false);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [feedbackTargetBlockId, setFeedbackTargetBlockId] = useState<string>('general');
  const [feedbackTag, setFeedbackTag] = useState<string>('#피드백');
  const [feedbackText, setFeedbackText] = useState('');
  const [charsPerPage, setCharsPerPage] = useState(600);
  const stateRef = useRef<CollabBookState | null>(null);
  stateRef.current = collabState;

  const repaginate = useCallback(
    async (state: CollabBookState, cpp = charsPerPage) => {
      if (!isTauriAppPlatform()) return;
      const { invoke } = await import('@tauri-apps/api/core');
      const nextPaginated = await invoke<PaginatedBook>('collab_paginate_book', {
        state,
        charsPerPage: cpp,
      });
      setPaginated(nextPaginated);
    },
    [charsPerPage],
  );

  // Initialize Rust CollabBookState from current manuscript
  useEffect(() => {
    if (!isTauriAppPlatform()) return;
    let cancelled = false;
    void (async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const initial = await invoke<CollabBookState>('collab_init_from_markdown', {
          roomId,
          title,
          markdown: markdownBody,
          author: authorName,
        });
        if (cancelled) return;
        setCollabState(initial);
        await repaginate(initial, charsPerPage);
      } catch (err) {
        console.error('Failed to init collab book:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Only re-init when switching documentId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId]);

  const applyAndExport = useCallback(
    async (nextState: CollabBookState) => {
      setCollabState(nextState);
      await repaginate(nextState, charsPerPage);
      if (isTauriAppPlatform()) {
        const { invoke } = await import('@tauri-apps/api/core');
        const md = await invoke<string>('collab_export_markdown', { state: nextState });
        onSyncMarkdownBack(md);
      }
    },
    [charsPerPage, onSyncMarkdownBack, repaginate],
  );

  const handleSaveBlockEdit = async (blockId: string) => {
    if (!collabState || !isTauriAppPlatform()) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const next = await invoke<CollabBookState>('collab_edit_block', {
        state: collabState,
        blockId,
        newContent: editingText,
        author: authorName,
      });
      setEditingBlockId(null);
      await applyAndExport(next);
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : String(err));
    }
  };

  const handleInsertBlock = async (afterBlockId: string | null) => {
    if (!collabState || !isTauriAppPlatform()) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const next = await invoke<CollabBookState>('collab_insert_block', {
        state: collabState,
        afterBlockId,
        content: '새로운 문단을 여기에 작성하세요.',
        author: authorName,
      });
      await applyAndExport(next);
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collabState || !feedbackText.trim() || !isTauriAppPlatform()) return;
    const currentPageNum = paginated.pages[currentSpreadIndex]?.pageNumber || 1;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const next = await invoke<CollabBookState>('collab_add_feedback', {
        state: collabState,
        blockId: feedbackTargetBlockId,
        pageNumber: currentPageNum,
        tag: feedbackTag,
        text: feedbackText,
        author: authorName,
      });
      setFeedbackText('');
      setCollabState(next);
      await repaginate(next, charsPerPage);
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleFeedbackResolved = async (feedbackId: string) => {
    if (!collabState || !isTauriAppPlatform()) return;
    const { invoke } = await import('@tauri-apps/api/core');
    const next = await invoke<CollabBookState>('collab_toggle_feedback_resolved', {
      state: collabState,
      feedbackId,
    });
    setCollabState(next);
    await repaginate(next, charsPerPage);
  };

  const handleSyncBlueCloud = useCallback(async () => {
    if (!stateRef.current || !isTauriAppPlatform()) return;
    if (!blueCloudSession) {
      onOpenBlueCloudLogin();
      return;
    }
    setSyncing(true);
    setSyncStatus('블루클라우드 CRDT 병합 중...');
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(`aieb_collab_room_${documentId}`, roomId);
      }
      const { invoke } = await import('@tauri-apps/api/core');
      const res = await invoke<{
        state: CollabBookState;
        paginated: PaginatedBook;
        syncedAt: number;
        mergedRemoteBlocks: number;
      }>('collab_sync_bluecloud', {
        state: stateRef.current,
        roomId,
        roomUsername: null,
        roomPin: null,
        charsPerPage,
      });
      setCollabState(res.state);
      setPaginated(res.paginated);
      const md = await invoke<string>('collab_export_markdown', { state: res.state });
      onSyncMarkdownBack(md);
      setSyncStatus(
        res.mergedRemoteBlocks > 0
          ? `✓ 공동집필 병합 완료 (원격 ${res.mergedRemoteBlocks}개 블록 반영 · ${new Date().toLocaleTimeString()})`
          : `✓ 최신 상태 동기화 완료 (${new Date().toLocaleTimeString()})`,
      );
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncing(false);
    }
  }, [blueCloudSession, charsPerPage, documentId, onOpenBlueCloudLogin, onSyncMarkdownBack, roomId]);

  useEffect(() => {
    if (!autoSync || !blueCloudSession) return;
    const timer = setInterval(() => {
      void handleSyncBlueCloud();
    }, 8000);
    return () => clearInterval(timer);
  }, [autoSync, blueCloudSession, handleSyncBlueCloud]);

  const totalPages = paginated.pages.length || 1;
  const safeIndex = Math.min(currentSpreadIndex, Math.max(0, totalPages - 1));
  const leftPage = paginated.pages[safeIndex];
  const rightPage = paginated.pages[safeIndex + 1];

  const turnPage = (dir: 'next' | 'prev') => {
    if (dir === 'next' && safeIndex + 2 < totalPages) {
      setFlipDirection('next');
      setTimeout(() => {
        setCurrentSpreadIndex((i) => Math.min(i + 2, totalPages - 1));
        setFlipDirection(null);
      }, 240);
    } else if (dir === 'prev' && safeIndex > 0) {
      setFlipDirection('prev');
      setTimeout(() => {
        setCurrentSpreadIndex((i) => Math.max(0, i - 2));
        setFlipDirection(null);
      }, 240);
    }
  };

  const renderPageContent = (page: BookPage | undefined) => {
    if (!page) {
      return (
        <div className='flex h-full items-center justify-center text-xs text-[#9c8c7c] italic'>
          책의 마지막 페이지입니다.
        </div>
      );
    }

    if (page.isCover) {
      return (
        <div className='flex h-full flex-col items-center justify-center text-center px-6 py-10 border-2 border-[#d4884e]/30 rounded-lg bg-gradient-to-b from-[#fffdfa] to-[#f4ece0]'>
          <span className='text-[11px] tracking-[0.25em] uppercase text-[#a67c52] font-semibold mb-4'>
            AI EDUCATIONAL BOOK · EDITION
          </span>
          <h1 className='text-2xl md:text-3xl font-serif font-bold text-[#2c241c] leading-snug mb-4'>
            {page.chapterTitle || title}
          </h1>
          <div className='w-16 h-0.5 bg-[#d4884e] my-3' />
          <p className='text-xs text-[#6e5d4f] mt-2'>
            공동 집필자: {(collabState?.contributors || [authorName]).join(', ')}
          </p>
          <p className='text-[11px] text-[#9c8c7c] mt-6'>
            총 {totalPages}페이지 · 페이지를 넘겨 원고 전개를 확인하세요
          </p>
        </div>
      );
    }

    return (
      <div className='flex h-full flex-col justify-between'>
        <div>
          <div className='flex items-center justify-between border-b border-[#e8dfd3] pb-2 mb-4 text-[11px] text-[#8c7a6b]'>
            <span className='truncate max-w-[70%] font-medium'>{page.chapterTitle}</span>
            <span>{page.wordCount}단어</span>
          </div>

          <div className='space-y-4'>
            {page.blocks.map((block) => {
              const isEditing = editingBlockId === block.id;
              const blockFeedbacks = (collabState?.feedbacks || []).filter(
                (f) => f.blockId === block.id && !f.resolved,
              );
              return (
                <div
                  key={block.id}
                  className='group relative rounded-lg p-2 transition-colors hover:bg-[#f7f1e7]/70'
                  style={
                    showAttribution
                      ? {
                          borderLeft: `3px solid ${block.authorColor}`,
                          paddingLeft: '10px',
                        }
                      : undefined
                  }
                >
                  {showAttribution && (
                    <div className='mb-1 flex items-center justify-between gap-2'>
                      <span
                        className='inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white'
                        style={{ backgroundColor: block.authorColor }}
                      >
                        @{block.author}
                      </span>
                      <div className='opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1'>
                        <button
                          type='button'
                          onClick={() => {
                            setFeedbackTargetBlockId(block.id);
                            setShowFeedbackDrawer(true);
                          }}
                          className='btn btn-ghost btn-xs h-5 min-h-5 px-1.5 text-[10px] text-[#8c5a2b]'
                        >
                          #피드백
                        </button>
                        <button
                          type='button'
                          onClick={() => void handleInsertBlock(block.id)}
                          className='btn btn-ghost btn-xs h-5 min-h-5 px-1.5 text-[10px] text-[#5c4d3c]'
                        >
                          +문단
                        </button>
                      </div>
                    </div>
                  )}

                  {isEditing ? (
                    <div className='space-y-2'>
                      <textarea
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        rows={4}
                        autoFocus
                        className='textarea textarea-bordered w-full bg-white text-[#2c241c] text-sm font-serif leading-relaxed'
                      />
                      <div className='flex justify-end gap-1.5'>
                        <button
                          type='button'
                          onClick={() => setEditingBlockId(null)}
                          className='btn btn-xs btn-ghost text-[#6e5d4f]'
                        >
                          취소
                        </button>
                        <button
                          type='button'
                          onClick={() => void handleSaveBlockEdit(block.id)}
                          className='btn btn-xs bg-[#d4884e] text-[#181512] border-transparent font-bold'
                        >
                          적용
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => {
                        setEditingBlockId(block.id);
                        setEditingText(block.content);
                      }}
                      className='cursor-text font-serif text-[14px] leading-[1.85] text-[#2c241c]'
                      title='클릭하여 이 문단 직접 수정'
                    >
                      <HighlightMarkdown content={block.content} />
                    </div>
                  )}

                  {blockFeedbacks.length > 0 && (
                    <div className='mt-1.5 flex flex-wrap gap-1'>
                      {blockFeedbacks.map((fb) => (
                        <span
                          key={fb.id}
                          className='inline-flex items-center gap-1 rounded bg-[#d4884e]/15 border border-[#d4884e]/40 px-1.5 py-0.5 text-[10px] text-[#8c4b1e]'
                        >
                          <strong>{fb.tag}</strong> {fb.text}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className='mt-4 pt-2 border-t border-[#e8dfd3] flex items-center justify-between text-[11px] text-[#8c7a6b]'>
          <span>- {page.pageNumber} -</span>
          {page.feedbackCount > 0 && (
            <span className='text-[#b85d19] font-semibold'># 피드백 {page.feedbackCount}건</span>
          )}
        </div>
      </div>
    );
  };

  const unresolvedFeedbacks = (collabState?.feedbacks || []).filter((f) => !f.resolved);

  return (
    <div className='flex flex-1 flex-col bg-[#1b1714] text-[#f5efe6] min-h-[600px]'>
      {/* Collab Book Mode Control Bar */}
      <div className='flex flex-wrap items-center justify-between gap-2 border-b border-[#342d25] bg-[#221d19] px-4 py-2.5 text-xs'>
        <div className='flex flex-wrap items-center gap-2'>
          <span className='font-bold text-[#d4884e]'>📚 출판 책 · 공동집필 모드 (Rust CRDT)</span>

          <label className='inline-flex items-center gap-1.5 cursor-pointer rounded-lg bg-[#181512] border border-[#383129] px-2.5 py-1'>
            <input
              type='checkbox'
              checked={showAttribution}
              onChange={(e) => setShowAttribution(e.target.checked)}
              className='checkbox checkbox-xs checkbox-warning'
            />
            <span>👥 작성자 표시</span>
          </label>

          <button
            type='button'
            onClick={() => setShowFeedbackDrawer((v) => !v)}
            className={`btn btn-xs ${
              showFeedbackDrawer
                ? 'bg-[#d4884e] text-[#181512] border-transparent font-bold'
                : 'btn-ghost border border-[#383129]'
            }`}
          >
            # 피드백·메모 ({unresolvedFeedbacks.length})
          </button>

          <select
            value={charsPerPage}
            onChange={(e) => {
              const nextCpp = Number(e.target.value);
              setCharsPerPage(nextCpp);
              if (collabState) void repaginate(collabState, nextCpp);
            }}
            className='select select-xs bg-[#181512] border-[#383129] text-[#f5efe6]'
            title='페이지당 글자 수(판형 밀도)'
          >
            <option value={450}>문고판 (450자/p)</option>
            <option value={600}>신국판 (600자/p)</option>
            <option value={850}>대형판 (850자/p)</option>
          </select>
        </div>

        <div className='flex flex-wrap items-center gap-2'>
          <input
            type='text'
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            placeholder='공동집필 방 코드'
            className='input input-xs input-bordered w-32 bg-[#181512] border-[#383129] text-[#f5efe6] font-mono'
            title='같은 방 코드를 입력하면 공동 집필자와 같은 책을 동시에 수정·병합할 수 있습니다'
          />
          <button
            type='button'
            onClick={() => void handleSyncBlueCloud()}
            disabled={syncing}
            className='btn btn-xs bg-sky-500 hover:bg-sky-400 text-[#0b1520] border-transparent font-bold'
          >
            {syncing ? '병합 중...' : '☁️ 블루클라우드 동기화'}
          </button>
          <label className='inline-flex items-center gap-1 cursor-pointer text-[11px] text-[#bfaea0]'>
            <input
              type='checkbox'
              checked={autoSync}
              onChange={(e) => setAutoSync(e.target.checked)}
              className='checkbox checkbox-xs checkbox-info'
            />
            <span>자동</span>
          </label>
          {!blueCloudSession && (
            <button
              type='button'
              onClick={onOpenBlueCloudLogin}
              className='btn btn-xs btn-outline border-sky-400/50 text-sky-300'
            >
              로그인
            </button>
          )}
        </div>
      </div>

      {syncStatus && (
        <div className='bg-[#181512] border-b border-[#342d25] px-4 py-1 text-[11px] text-sky-300'>
          {syncStatus}
        </div>
      )}

      {/* Main Book Spread + Feedback Drawer */}
      <div className='flex flex-1 overflow-hidden'>
        <div className='flex flex-1 flex-col items-center justify-between p-4 md:p-6 overflow-y-auto'>
          {/* 3D Page-Flipping Book Spread */}
          <div
            className='relative w-full max-w-5xl flex-1 grid grid-cols-1 md:grid-cols-2 rounded-xl shadow-[0_24px_60px_rgba(0,0,0,0.65)] overflow-hidden border border-[#4a3e32] bg-[#fffdfa] transition-transform duration-300'
            style={{
              perspective: '1800px',
              transform:
                flipDirection === 'next'
                  ? 'rotateY(-6deg) scale(0.99)'
                  : flipDirection === 'prev'
                    ? 'rotateY(6deg) scale(0.99)'
                    : 'rotateY(0deg)',
            }}
          >
            {/* Left Page */}
            <div className='p-6 md:p-8 min-h-[460px] bg-[#fffdfa] border-b md:border-b-0 md:border-r border-[#e4d9c8] shadow-[inset_-12px_0_24px_rgba(60,40,20,0.05)]'>
              {renderPageContent(leftPage)}
            </div>
            {/* Right Page */}
            <div className='p-6 md:p-8 min-h-[460px] bg-[#fcf8f0] shadow-[inset_12px_0_24px_rgba(60,40,20,0.05)]'>
              {renderPageContent(rightPage)}
            </div>
          </div>

          {/* Page Turn Controls + Page Flow Minimap */}
          <div className='mt-4 flex w-full max-w-5xl flex-wrap items-center justify-between gap-3'>
            <button
              type='button'
              onClick={() => turnPage('prev')}
              disabled={safeIndex <= 0}
              className='btn btn-sm bg-[#2a241e] text-[#f5efe6] border-[#4a3e32] disabled:opacity-30'
            >
              ◀ 이전 페이지 넘기기
            </button>

            <div className='flex items-center gap-1 overflow-x-auto max-w-md py-1'>
              {paginated.pages.map((p, idx) => {
                const isActive = idx === safeIndex || idx === safeIndex + 1;
                return (
                  <button
                    key={p.pageNumber}
                    type='button'
                    onClick={() => setCurrentSpreadIndex(idx % 2 === 0 ? idx : idx - 1)}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono transition ${
                      isActive
                        ? 'bg-[#d4884e] text-[#181512] font-bold'
                        : 'bg-[#2a241e] text-[#bfaea0] hover:bg-[#383129]'
                    }`}
                  >
                    {p.isCover ? '표지' : `${p.pageNumber}p`}
                    {p.feedbackCount > 0 ? '•' : ''}
                  </button>
                );
              })}
            </div>

            <button
              type='button'
              onClick={() => turnPage('next')}
              disabled={safeIndex + 2 >= totalPages}
              className='btn btn-sm bg-[#2a241e] text-[#f5efe6] border-[#4a3e32] disabled:opacity-30'
            >
              다음 페이지 넘기기 ▶
            </button>
          </div>
        </div>

        {/* # Feedback & Notes Drawer */}
        {showFeedbackDrawer && (
          <aside className='w-72 md:w-80 border-l border-[#342d25] bg-[#1e1a16] flex flex-col p-4 overflow-y-auto'>
            <h4 className='text-sm font-bold text-[#f5efe6] mb-1'># 피드백 &amp; 공동집필 노트</h4>
            <p className='text-[11px] text-[#a89b8d] mb-3'>
              #태그로 페이지나 문단에 피드백·메모를 남기면 블루클라우드로 함께 동기화됩니다.
            </p>

            <form onSubmit={(e) => void handleAddFeedback(e)} className='space-y-2 mb-4 pb-4 border-b border-[#342d25]'>
              <div className='flex flex-wrap gap-1'>
                {FEEDBACK_TAGS.map((t) => (
                  <button
                    key={t}
                    type='button'
                    onClick={() => setFeedbackTag(t)}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                      feedbackTag === t
                        ? 'bg-[#d4884e] text-[#181512]'
                        : 'bg-[#2a241e] text-[#bfaea0]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <textarea
                value={feedbackText}
                onChange={(e) => setFeedbackText(e.target.value)}
                rows={2}
                placeholder='예: 이 부분 전개를 좀 더 극적으로 다듬어 볼까요?'
                className='textarea textarea-xs textarea-bordered w-full bg-[#14110e] border-[#383129] text-[#f5efe6]'
              />
              <button
                type='submit'
                className='btn btn-xs w-full bg-[#d4884e] text-[#181512] border-transparent font-bold'
              >
                {feedbackTag} 남기기 (p.{leftPage?.pageNumber || 1})
              </button>
            </form>

            <div className='space-y-2.5 flex-1 overflow-y-auto'>
              {(collabState?.feedbacks || []).length === 0 ? (
                <p className='text-xs text-[#7c6f62] text-center py-6'>
                  아직 남겨진 # 피드백이 없습니다.
                </p>
              ) : (
                (collabState?.feedbacks || []).map((fb) => (
                  <div
                    key={fb.id}
                    className={`rounded-lg border p-2.5 text-xs ${
                      fb.resolved
                        ? 'border-[#2c2620] bg-[#171411] opacity-50'
                        : 'border-[#4a3e32] bg-[#26201b]'
                    }`}
                  >
                    <div className='flex items-center justify-between gap-1 mb-1'>
                      <span className='font-bold text-[#d4884e]'>{fb.tag}</span>
                      <span className='text-[10px] text-[#a89b8d]'>
                        p.{fb.pageNumber} · @{fb.author}
                      </span>
                    </div>
                    <p className='text-[#f5efe6] leading-relaxed mb-2'>{fb.text}</p>
                    <button
                      type='button'
                      onClick={() => void handleToggleFeedbackResolved(fb.id)}
                      className='btn btn-ghost btn-xs h-5 min-h-5 px-1.5 text-[10px] text-[#8cf0d0]'
                    >
                      {fb.resolved ? '✓ 해결됨 (다시 열기)' : '해결 완료 처리'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
