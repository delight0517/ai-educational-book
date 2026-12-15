'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { isTauriAppPlatform } from '@/services/environment';
import { saveBookWorkspace, type BookDocument, type BookWorkspace } from '@/services/bookDocuments';
import {
  PORTABLE_BOOK_FILE_EXTENSION,
  type ConflictResolutionPolicy,
  createPortableBookPackage,
  importPortableBookPackage,
  parsePortableBookPackage,
  serializePortableBookPackage,
} from '@/services/portableBookPackage';

interface AiRouterGitHubAccount {
  id: string;
  login: string;
  name?: string;
  avatarUrl?: string;
}

interface AiRouterGitHubStatus {
  routerRunning: boolean;
  routerUrl?: string | null;
  connected: boolean;
  accounts: AiRouterGitHubAccount[];
}

interface GitHubPublishRecord {
  gistId: string;
  htmlUrl: string;
  ownerLogin?: string;
  updatedAt?: string;
}

interface AppShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  publicDownloadUrl?: string;
  directZipUrl?: string;
  documentId?: string;
  documentTitle?: string;
  documentBody?: string;
  workspace?: BookWorkspace | null;
  onWorkspaceUpdated?: (workspace: BookWorkspace) => void;
  onSharedNoteJoined?: (payload: {
    shareCode: string;
    permission: 'read' | 'write';
    title: string;
    markdown: string;
    owner: string;
  }) => void;
}

export const OFFICIAL_DOWNLOAD_PAGE = 'https://delight0517.github.io/ai-educational-book/';
export const OFFICIAL_DIRECT_ZIP =
  'https://github.com/delight0517/ai-educational-book/releases/latest/download/AI-Educational-Book-Windows-x64.zip';

const GITHUB_GIST_CACHE_PREFIX = 'aieb_github_gist_v1_';

function loadSavedGist(documentId?: string): GitHubPublishRecord | null {
  if (typeof window === 'undefined' || !documentId) return null;
  try {
    const raw = localStorage.getItem(GITHUB_GIST_CACHE_PREFIX + documentId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GitHubPublishRecord;
    return parsed?.htmlUrl ? parsed : null;
  } catch {
    return null;
  }
}

function saveGistRecord(documentId: string | undefined, record: GitHubPublishRecord) {
  if (typeof window === 'undefined' || !documentId) return;
  try {
    localStorage.setItem(GITHUB_GIST_CACHE_PREFIX + documentId, JSON.stringify(record));
  } catch {
    // ignore storage errors
  }
}

export default function AppShareModal({
  isOpen,
  onClose,
  publicDownloadUrl = OFFICIAL_DOWNLOAD_PAGE,
  directZipUrl = OFFICIAL_DIRECT_ZIP,
  documentId,
  documentTitle = '제목 없는 문서',
  documentBody = '',
  workspace = null,
  onWorkspaceUpdated,
  onSharedNoteJoined,
}: AppShareModalProps) {
  const [copiedType, setCopiedType] = useState<'page' | 'zip' | 'notion' | 'github' | 'share' | 'collab' | null>(
    null,
  );
  const [sharePermission, setSharePermission] = useState<'read' | 'write'>('write');
  const [generatedShareCode, setGeneratedShareCode] = useState<string>('');
  const [joinShareCode, setJoinShareCode] = useState<string>('');
  const [collabBusy, setCollabBusy] = useState(false);
  const [collabMsg, setCollabMsg] = useState<string | null>(null);
  const [routerStatus, setRouterStatus] = useState<AiRouterGitHubStatus | null>(null);
  const [checkingRouter, setCheckingRouter] = useState(false);
  const [publishingGitHub, setPublishingGitHub] = useState(false);
  const [githubError, setGithubError] = useState<string | null>(null);
  const [publishedGist, setPublishedGist] = useState<GitHubPublishRecord | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [packageConflictPolicy, setPackageConflictPolicy] =
    useState<ConflictResolutionPolicy>('keep_both_with_backup');
  const [packageStatusMsg, setPackageStatusMsg] = useState<string | null>(null);
  const packageFileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshGitHubStatus = useCallback(async () => {
    if (!isTauriAppPlatform()) return;
    setCheckingRouter(true);
    setGithubError(null);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const status = await invoke<AiRouterGitHubStatus>('get_ai_router_github_status');
      setRouterStatus(status);
      if (status.accounts.length > 0) {
        setSelectedAccountId((prev) => prev || status.accounts[0]!.id);
      }
    } catch (err) {
      setGithubError(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingRouter(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setPublishedGist(loadSavedGist(documentId));
    setGithubError(null);
    void refreshGitHubStatus();
  }, [isOpen, documentId, refreshGitHubStatus]);

  // Generate web site reader payload url
  const notionSiteUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    try {
      const payload = {
        title: documentTitle,
        content: documentBody,
        theme: 'paper',
        font: 'serif',
      };
      const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
      return `${window.location.origin}/share#data=${b64}`;
    } catch {
      return `${window.location.origin}/share?title=${encodeURIComponent(documentTitle)}`;
    }
  }, [documentTitle, documentBody]);

  if (!isOpen) return null;

  const openInSystemBrowser = async (url: string) => {
    try {
      if (isTauriAppPlatform()) {
        try {
          const { openUrl } = await import('@tauri-apps/plugin-opener');
          await openUrl(url);
          return;
        } catch {
          // fallback
        }
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      console.error('Failed to open external url:', err);
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleCopy = async (
    text: string,
    type: 'page' | 'zip' | 'notion' | 'github' | 'share',
  ) => {
    try {
      if (isTauriAppPlatform()) {
        try {
          const { writeText } = await import('@tauri-apps/plugin-clipboard-manager');
          await writeText(text);
        } catch {
          await navigator.clipboard.writeText(text);
        }
      } else {
        await navigator.clipboard.writeText(text);
      }
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 3000);
    } catch (err) {
      console.error('Failed to copy to clipboard:', err);
    }
  };

  const handlePublishGitHub = async () => {
    if (!isTauriAppPlatform()) return;
    setPublishingGitHub(true);
    setGithubError(null);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const res = await invoke<{
        gistId: string;
        htmlUrl: string;
        ownerLogin: string;
      }>('publish_note_to_github_via_router', {
        title: documentTitle || '제목 없는 문서',
        content: documentBody || '',
        gistId: publishedGist?.gistId || null,
        accountId: selectedAccountId || null,
      });
      const record: GitHubPublishRecord = {
        gistId: res.gistId,
        htmlUrl: res.htmlUrl,
        ownerLogin: res.ownerLogin,
        updatedAt: new Date().toLocaleTimeString(),
      };
      setPublishedGist(record);
      saveGistRecord(documentId, record);
    } catch (err) {
      setGithubError(err instanceof Error ? err.message : String(err));
    } finally {
      setPublishingGitHub(false);
    }
  };

  const handleOpenAiRouter = async () => {
    if (!isTauriAppPlatform()) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_ai_router_dashboard');
    } catch (err) {
      setGithubError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleShareGitHubLink = async () => {
    if (!publishedGist?.htmlUrl) return;
    const shareTitle = documentTitle || 'AI Educational Book 글 공유';
    const shareText = `${shareTitle}\n${publishedGist.htmlUrl}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle,
          text: `${shareTitle} - 누구나 읽을 수 있는 GitHub 공개 글`,
          url: publishedGist.htmlUrl,
        });
        return;
      } catch {
        // Fallback to copying formatted share message
      }
    }
    await handleCopy(shareText, 'share');
  };

  return (
    <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200'>
      <div className='relative w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#1e1b18] text-[#f5efe6] border border-[#383129] p-6 shadow-2xl'>
        {/* Close Button */}
        <button
          type='button'
          onClick={onClose}
          className='btn btn-sm btn-circle btn-ghost absolute right-4 top-4 text-[#a89b8d] hover:text-[#f5efe6]'
          aria-label='닫기'
        >
          ✕
        </button>

        {/* Header */}
        <div className='flex items-center gap-3 border-b border-[#342d25] pb-4'>
          <div className='flex h-10 w-10 items-center justify-center rounded-xl bg-[#d4884e]/20 border border-[#d4884e]/40 text-[#d4884e] text-xl'>
            📖
          </div>
          <div>
            <h3 className='text-lg font-bold leading-tight text-[#f5efe6]'>문서 웹사이트화 & 공유</h3>
            <p className='text-xs text-[#a89b8d]'>
              GitHub 공개 링크 생성·공유(AI Router 연동) 및 웹 뷰어
            </p>
          </div>
        </div>

        {/* Content Box */}
        <div className='space-y-3.5 my-4'>
          {/* Card -1: GitHub Public Link via AI Account Router */}
          <div className='rounded-xl border border-[#d4884e]/50 bg-[#261f18] p-4 transition-all hover:border-[#d4884e]'>
            <div className='flex items-center justify-between gap-2 mb-1.5'>
              <span className='text-sm font-semibold flex items-center gap-1.5 text-[#f5efe6]'>
                🐙 <span>GitHub 공개 링크 생성 · 공유 (누구나 열람 가능)</span>
              </span>
              <span className='rounded px-2 py-0.5 text-[10px] font-bold bg-[#d4884e]/20 text-[#d4884e] border border-[#d4884e]/40'>
                AI Router 연동
              </span>
            </div>
            <p className='text-xs text-[#bfaea0] mb-3'>
              AI Router에 연결된 GitHub 계정을 통해 내 글을 누구나 웹 브라우저에서 바로 읽을 수 있는 공개 링크(GitHub Gist)로 발행합니다.
            </p>

            {isTauriAppPlatform() ? (
              <div className='space-y-2.5'>
                {routerStatus?.connected && routerStatus.accounts.length > 0 ? (
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <div className='flex items-center gap-2 text-xs text-[#8cf0d0]'>
                      <span>✓ 연결된 계정:</span>
                      {routerStatus.accounts.length > 1 ? (
                        <select
                          value={selectedAccountId}
                          onChange={(e) => setSelectedAccountId(e.target.value)}
                          className='select select-xs bg-[#181512] border-[#383129] text-[#f5efe6]'
                        >
                          {routerStatus.accounts.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              @{acc.login}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className='font-semibold'>@{routerStatus.accounts[0]?.login}</span>
                      )}
                    </div>
                    <div className='flex items-center gap-2'>
                      <button
                        type='button'
                        onClick={() => void handlePublishGitHub()}
                        disabled={publishingGitHub}
                        className='btn btn-xs bg-[#d4884e] text-[#181512] hover:bg-[#e09960] border-transparent font-bold'
                      >
                        {publishingGitHub
                          ? '발행 중...'
                          : publishedGist
                            ? '🔄 최신 내용으로 링크 업데이트'
                            : '🌐 GitHub 공개 링크 생성'}
                      </button>
                      <button
                        type='button'
                        onClick={() => void handleOpenAiRouter()}
                        className='btn btn-xs btn-ghost text-[#bfaea0] border border-[#383129]'
                      >
                        계정 관리
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className='flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#181512] border border-[#383129] p-2.5'>
                    <span className='text-xs text-[#bfaea0]'>
                      {checkingRouter
                        ? 'AI Router 연결 상태 확인 중...'
                        : routerStatus?.routerRunning
                          ? 'AI Router에 연결된 GitHub 계정이 없습니다.'
                          : 'AI Router가 실행 중이 아니거나 GitHub가 연결되지 않았습니다.'}
                    </span>
                    <div className='flex items-center gap-1.5'>
                      <button
                        type='button'
                        onClick={() => void handleOpenAiRouter()}
                        className='btn btn-xs bg-[#d4884e] text-[#181512] hover:bg-[#e09960] border-transparent font-semibold'
                      >
                        AI Router에서 GitHub 연결
                      </button>
                      <button
                        type='button'
                        onClick={() => void refreshGitHubStatus()}
                        disabled={checkingRouter}
                        className='btn btn-xs btn-ghost text-[#bfaea0] border border-[#383129]'
                      >
                        새로고침
                      </button>
                    </div>
                  </div>
                )}

                {githubError && (
                  <p className='text-xs text-red-400 bg-red-950/40 border border-red-800/50 rounded px-2.5 py-1.5'>
                    {githubError}
                  </p>
                )}

                {publishedGist?.htmlUrl && (
                  <div className='space-y-2 rounded-lg bg-[#14110e] border border-[#4a3e32] p-2.5'>
                    <div className='flex items-center justify-between text-[11px] text-[#bfaea0]'>
                      <span>누구나 읽을 수 있는 공개 링크</span>
                      {publishedGist.updatedAt && <span>업데이트: {publishedGist.updatedAt}</span>}
                    </div>
                    <div className='flex items-center gap-2'>
                      <input
                        type='text'
                        readOnly
                        value={publishedGist.htmlUrl}
                        className='input input-xs input-bordered w-full font-mono text-xs select-all bg-[#181512] border-[#383129] text-[#f5efe6]'
                      />
                      <button
                        type='button'
                        onClick={() => void handleCopy(publishedGist.htmlUrl, 'github')}
                        className={`btn btn-xs whitespace-nowrap font-medium ${
                          copiedType === 'github'
                            ? 'bg-[#8cf0d0] text-[#0d1a16] border-transparent font-bold'
                            : 'bg-[#2a241e] text-[#f5efe6] border-[#4a3e32] hover:bg-[#342d25]'
                        }`}
                      >
                        {copiedType === 'github' ? '✓ 복사됨' : '링크 복사'}
                      </button>
                      <button
                        type='button'
                        onClick={() => void handleShareGitHubLink()}
                        className={`btn btn-xs whitespace-nowrap font-medium ${
                          copiedType === 'share'
                            ? 'bg-[#d4884e] text-[#181512] border-transparent font-bold'
                            : 'bg-[#34281d] text-[#f5efe6] border-[#d4884e]/50 hover:bg-[#443324]'
                        }`}
                      >
                        {copiedType === 'share' ? '✓ 공유 텍스트 복사됨' : '공유하기'}
                      </button>
                      <button
                        type='button'
                        onClick={() => void openInSystemBrowser(publishedGist.htmlUrl)}
                        className='btn btn-xs btn-ghost text-[#d4884e] border border-[#4a3e32]'
                        title='브라우저에서 열기'
                      >
                        열기 ↗
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className='text-xs text-[#a89b8d]'>
                데스크톱 앱(AIEB)에서 AI Router 연동 GitHub 공개 링크 생성을 지원합니다.
              </p>
            )}
          </div>

          {/* Card 0: Notion-style Web Site Reader Link */}
          <div className='rounded-xl border border-[#8cf0d0]/40 bg-[#162924] p-4 transition-all hover:border-[#8cf0d0]'>
            <div className='flex items-center justify-between gap-2 mb-1.5'>
              <span className='text-sm font-semibold flex items-center gap-1.5 text-[#8cf0d0]'>
                📑 <span>로컬 노션 스타일 웹 뷰어 미리보기</span>
              </span>
              <span className='rounded px-2 py-0.5 text-[10px] font-bold bg-[#8cf0d0]/20 text-[#8cf0d0] border border-[#8cf0d0]/40'>
                내 PC 미리보기
              </span>
            </div>
            <p className='text-xs text-[#a8b8b3] mb-2.5'>
              배경 테마(아이보리/듄/화이트), 명조/고딕 서체, 글자 크기 커스텀이 가능한 웹 뷰어입니다.
            </p>
            <div className='flex items-center gap-2'>
              <input
                type='text'
                readOnly
                value={notionSiteUrl}
                className='input input-xs input-bordered w-full font-mono text-xs select-all bg-[#0d1a16] border-[#22443a] text-[#8cf0d0]'
              />
              <button
                type='button'
                onClick={() => void handleCopy(notionSiteUrl, 'notion')}
                className={`btn btn-xs whitespace-nowrap font-medium ${
                  copiedType === 'notion'
                    ? 'bg-[#8cf0d0] text-[#0d1a16] border-transparent font-bold'
                    : 'bg-[#1b3830] text-[#8cf0d0] border-[#2c584c] hover:bg-[#23463c]'
                }`}
              >
                {copiedType === 'notion' ? '✓ 복사완료' : '링크 복사'}
              </button>
              <button
                type='button'
                onClick={() => void openInSystemBrowser(notionSiteUrl)}
                className='btn btn-xs btn-ghost text-[#8cf0d0] border border-[#2c584c]'
                title='브라우저에서 미리보기'
              >
                미리보기 ↗
              </button>
            </div>
          </div>

          {/* Card 0: Real-Time Cross-PC Note Co-Editing (Read / Read+Write Permission) */}
          <div className='rounded-xl border border-[#d4884e]/50 bg-[#24201c] p-3.5 space-y-2.5'>
            <div className='flex items-center justify-between gap-2'>
              <span className='text-sm font-semibold text-[#f5efe6]'>
                🤝 다른 컴퓨터 AIEB와 함께 쓰기 (권한 설정)
              </span>
              <span className='rounded px-2 py-0.5 text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'>
                Rust 실시간 동기화
              </span>
            </div>

            <div className='flex flex-wrap items-center gap-2 text-xs'>
              <label className='flex items-center gap-1 cursor-pointer'>
                <input
                  type='radio'
                  name='aieb-share-perm'
                  checked={sharePermission === 'read'}
                  onChange={() => setSharePermission('read')}
                />
                <span>👁️ 읽기 전용</span>
              </label>
              <label className='flex items-center gap-1 cursor-pointer'>
                <input
                  type='radio'
                  name='aieb-share-perm'
                  checked={sharePermission === 'write'}
                  onChange={() => setSharePermission('write')}
                />
                <span>✏️ 읽기 + 쓰기 (공동편집)</span>
              </label>
              <button
                type='button'
                disabled={collabBusy}
                onClick={async () => {
                  setCollabBusy(true);
                  setCollabMsg(null);
                  try {
                    const { invoke } = await import('@tauri-apps/api/core');
                    const env = await invoke<{ shareCode: string; permission: 'read' | 'write' }>(
                      'collab_create_shared_note_invite',
                      {
                        title: documentTitle,
                        markdown: documentBody,
                        permission: sharePermission,
                        ownerName: '내 PC',
                      },
                    );
                    setGeneratedShareCode(env.shareCode);
                    setCollabMsg(
                      env.permission === 'write'
                        ? '읽기+쓰기 공동편집 코드가 생성되었습니다! 상대방 AIEB에 붙여넣으세요.'
                        : '읽기 전용 공유 코드가 생성되었습니다.',
                    );
                    onSharedNoteJoined?.({
                      shareCode: env.shareCode,
                      permission: env.permission,
                      title: documentTitle,
                      markdown: documentBody,
                      owner: '내 PC',
                    });
                  } catch (e) {
                    setCollabMsg(e instanceof Error ? e.message : String(e));
                  } finally {
                    setCollabBusy(false);
                  }
                }}
                className='btn btn-xs bg-[#d4884e] text-[#181512] hover:bg-[#e09960] border-transparent ms-auto'
              >
                {collabBusy ? '생성 중...' : '🔗 공유 코드 생성'}
              </button>
            </div>

            {generatedShareCode && (
              <div className='flex items-center gap-2'>
                <input
                  type='text'
                  readOnly
                  value={generatedShareCode}
                  className='input input-xs input-bordered w-full font-mono text-xs select-all bg-[#181512] border-[#383129] text-[#f5efe6]'
                />
                <button
                  type='button'
                  onClick={() => void handleCopy(generatedShareCode, 'share')}
                  className='btn btn-xs bg-[#2a241e] text-[#e8ded2] border-[#4a3e32]'
                >
                  {copiedType === 'share' ? '✓ 복사됨' : '코드 복사'}
                </button>
                <button
                  type='button'
                  onClick={async () => {
                    const nextPerm = sharePermission === 'write' ? 'read' : 'write';
                    setSharePermission(nextPerm);
                    try {
                      const { invoke } = await import('@tauri-apps/api/core');
                      await invoke('collab_update_shared_permission', {
                        shareCode: generatedShareCode,
                        newPermission: nextPerm,
                      });
                      setCollabMsg(`권한이 '${nextPerm === 'write' ? '읽기+쓰기' : '읽기 전용'}'으로 변경되었습니다.`);
                    } catch (e) {
                      setCollabMsg(String(e));
                    }
                  }}
                  className='btn btn-xs btn-outline border-[#4a3e32] text-[#d4884e]'
                >
                  권한 전환
                </button>
              </div>
            )}

            <div className='flex items-center gap-2 pt-1 border-t border-[#342d25]'>
              <input
                type='text'
                value={joinShareCode}
                onChange={(e) => setJoinShareCode(e.target.value)}
                placeholder='상대방 공유 코드 붙여넣기 (AIEB-SHARE:...)'
                className='input input-xs input-bordered w-full font-mono text-xs bg-[#181512] border-[#383129] text-[#e8ded2]'
              />
              <button
                type='button'
                disabled={collabBusy || !joinShareCode.trim()}
                onClick={async () => {
                  setCollabBusy(true);
                  setCollabMsg(null);
                  try {
                    const { invoke } = await import('@tauri-apps/api/core');
                    const env = await invoke<{
                      shareCode: string;
                      permission: 'read' | 'write';
                      title: string;
                      markdown: string;
                      owner: string;
                    }>('collab_join_shared_note', {
                      shareCode: joinShareCode.trim(),
                      displayName: '참여자',
                    });
                    onSharedNoteJoined?.(env);
                    onClose();
                  } catch (e) {
                    setCollabMsg(e instanceof Error ? e.message : String(e));
                  } finally {
                    setCollabBusy(false);
                  }
                }}
                className='btn btn-xs bg-emerald-600 hover:bg-emerald-700 text-white border-transparent whitespace-nowrap'
              >
                참여하기
              </button>
            </div>

            {collabMsg && <div className='text-[11px] text-[#d4884e]'>{collabMsg}</div>}
          </div>

          {/* Card 0.5: Portable Book Package (.aieb-book.json) Export & Backup-Safe Import */}
          <div className='rounded-xl border border-[#383129] bg-[#24201c] p-3.5 space-y-2.5'>
            <div className='flex items-center justify-between gap-2'>
              <span className='text-sm font-semibold text-[#f5efe6]'>
                🗂️ 휴대용 책 패키지 (.aieb-book.json) 내보내기 · 가져오기
              </span>
              <span className='rounded px-2 py-0.5 text-[10px] font-bold bg-[#342d25] text-[#d4884e] border border-[#443a30]'>
                원본 백업 보존
              </span>
            </div>
            <p className='text-xs text-[#bfaea0]'>
              본문, 메타데이터, 인라인 이미지 자산, 버전 이력을 단일 패키지로 저장합니다. 가져오기 시 기존 로컬 원본은 자동 백업됩니다.
            </p>
            <div className='flex flex-wrap items-center gap-2'>
              <select
                aria-label='충돌 해결 정책'
                value={packageConflictPolicy}
                onChange={(e) => setPackageConflictPolicy(e.target.value as ConflictResolutionPolicy)}
                className='select select-xs bg-[#181512] border-[#383129] text-[#e8ded2]'
              >
                <option value='keep_both_with_backup'>충돌 시 양쪽 모두 보존 (사본 생성)</option>
                <option value='prefer_latest_timestamp'>최신 수정 시각 우선</option>
                <option value='prefer_local'>로컬 원본 유지</option>
              </select>
              <button
                type='button'
                onClick={() => {
                  const activeDoc: BookDocument =
                    workspace?.documents.find((d) => d.id === (documentId || workspace.activeId)) ?? {
                      id: documentId || `book-export-${Date.now()}`,
                      title: documentTitle,
                      body: documentBody,
                      createdAt: new Date().toISOString(),
                      updatedAt: new Date().toISOString(),
                      filePath: null,
                      fileDirty: false,
                      legacyMirrorRevision: 'export',
                    };
                  const pkg = createPortableBookPackage(activeDoc, {
                    permission: sharePermission,
                    conflictPolicy: packageConflictPolicy,
                  });
                  const jsonText = serializePortableBookPackage(pkg);
                  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement('a');
                  const safeName = (activeDoc.title || 'book').replace(/[\\/:*?"<>|]/g, '_');
                  link.href = url;
                  link.download = `${safeName}${PORTABLE_BOOK_FILE_EXTENSION}`;
                  link.click();
                  URL.revokeObjectURL(url);
                  setPackageStatusMsg(
                    `패키지 내보내기 완료 (자산 ${pkg.assets.length}개, 버전 이력 ${pkg.versionHistory.length}건 포함).`,
                  );
                }}
                className='btn btn-xs bg-[#d4884e] text-[#181512] hover:bg-[#e09960] border-transparent font-semibold'
              >
                패키지 내보내기
              </button>
              <input
                ref={packageFileInputRef}
                type='file'
                accept='.json,.aieb-book.json'
                className='hidden'
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  try {
                    const text = await file.text();
                    const pkg = parsePortableBookPackage(text);
                    const baseWorkspace: BookWorkspace = workspace ?? {
                      activeId: documentId || '',
                      documents: [],
                    };
                    const result = importPortableBookPackage(baseWorkspace, pkg, {
                      conflictPolicy: packageConflictPolicy,
                    });
                    await saveBookWorkspace(result.workspace);
                    onWorkspaceUpdated?.(result.workspace);
                    setPackageStatusMsg(
                      result.conflictDetected
                        ? `가져오기 완료 (${result.resolution}, 백업 ID: ${result.backupId ?? '저장됨'}).`
                        : `새 책 패키지 '${result.importedDocument.title}'를 가져왔습니다 (원본 백업 완료).`,
                    );
                  } catch (err) {
                    setPackageStatusMsg(err instanceof Error ? err.message : String(err));
                  }
                }}
              />
              <button
                type='button'
                onClick={() => packageFileInputRef.current?.click()}
                className='btn btn-xs bg-[#2a241e] text-[#e8ded2] border-[#4a3e32] hover:bg-[#342d25]'
              >
                패키지 가져오기
              </button>
            </div>
            {packageStatusMsg && <div className='text-[11px] text-[#8cf0d0]'>{packageStatusMsg}</div>}
          </div>

          {/* Card 1: Official Web Page */}
          <div className='rounded-xl border border-[#383129] bg-[#24201c] p-3.5 transition-all hover:border-[#d4884e]/60'>
            <div className='flex items-center justify-between gap-2 mb-1.5'>
              <button
                type='button'
                onClick={() => void openInSystemBrowser(publicDownloadUrl)}
                className='text-sm font-semibold flex items-center gap-1.5 text-[#f5efe6] hover:text-[#d4884e] hover:underline cursor-pointer text-left'
                title='브라우저에서 공식 다운로드 웹사이트 열기'
              >
                <span>🌐</span>
                <span>공식 다운로드 웹사이트 ↗</span>
              </button>
              <span className='rounded px-2 py-0.5 text-[10px] font-bold bg-[#d4884e]/20 text-[#d4884e] border border-[#d4884e]/40'>
                앱 설치 안내
              </span>
            </div>
            <div className='flex items-center gap-2'>
              <button
                type='button'
                onClick={() => void openInSystemBrowser(publicDownloadUrl)}
                className='input input-xs input-bordered w-full font-mono text-xs text-left truncate bg-[#181512] border-[#383129] text-[#e8ded2] hover:border-[#d4884e] hover:text-[#d4884e] cursor-pointer'
                title='클릭하여 브라우저에서 열기'
              >
                {publicDownloadUrl}
              </button>
              <button
                type='button'
                onClick={() => void openInSystemBrowser(publicDownloadUrl)}
                className='btn btn-xs whitespace-nowrap font-semibold bg-[#d4884e] text-[#181512] hover:bg-[#e09960] border-transparent'
              >
                열기 ↗
              </button>
              <button
                type='button'
                onClick={() => void handleCopy(publicDownloadUrl, 'page')}
                className={`btn btn-xs whitespace-nowrap font-medium ${
                  copiedType === 'page'
                    ? 'bg-[#d4884e] text-[#181512] border-transparent font-bold'
                    : 'bg-[#2a241e] text-[#e8ded2] border-[#4a3e32] hover:bg-[#342d25]'
                }`}
              >
                {copiedType === 'page' ? '✓ 복사완료' : '링크 복사'}
              </button>
            </div>
          </div>

          {/* Card 2: Direct Windows Installer Package */}
          <div className='rounded-xl border border-[#383129] bg-[#24201c] p-3.5 transition-all hover:border-[#d4884e]/60'>
            <div className='flex items-center justify-between gap-2 mb-1.5'>
              <span className='text-sm font-semibold flex items-center gap-1.5 text-[#f5efe6]'>
                📦 <span>Windows x64 설치 패키지 직다운로드</span>
              </span>
              <span className='rounded px-2 py-0.5 text-[10px] font-bold bg-[#342d25] text-[#a89b8d] border border-[#443a30]'>
                ZIP 패키지
              </span>
            </div>
            <div className='flex items-center gap-2'>
              <input
                type='text'
                readOnly
                value={directZipUrl}
                className='input input-xs input-bordered w-full font-mono text-xs select-all bg-[#181512] border-[#383129] text-[#e8ded2]'
              />
              <button
                type='button'
                onClick={() => void handleCopy(directZipUrl, 'zip')}
                className={`btn btn-xs whitespace-nowrap font-medium ${
                  copiedType === 'zip'
                    ? 'bg-[#d4884e] text-[#181512] border-transparent font-bold'
                    : 'bg-[#2a241e] text-[#e8ded2] border-[#4a3e32] hover:bg-[#342d25]'
                }`}
              >
                {copiedType === 'zip' ? '✓ 복사완료' : 'ZIP 링크 복사'}
              </button>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className='flex items-center justify-between pt-3 border-t border-[#342d25]'>
          <button
            type='button'
            onClick={() => void openInSystemBrowser(publicDownloadUrl)}
            className='btn btn-xs btn-outline border-[#4a3e32] text-[#d4884e] hover:bg-[#2a241e] gap-1'
          >
            <span>공식 배포 페이지 열기 ↗</span>
          </button>
          <button
            type='button'
            onClick={onClose}
            className='btn btn-xs bg-[#d4884e] text-[#181512] hover:bg-[#e09960] font-semibold px-4 border-transparent'
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
}
