'use client';

import { useState, useEffect } from 'react';
import type { BookWorkspace } from '@/services/bookDocuments';
import {
  getGoogleDriveSyncStatus,
  connectGoogleDrive,
  disconnectGoogleDrive,
  syncBookWorkspaceWithGoogleDrive,
  setGoogleDriveAutoSyncEnabled,
  type GoogleDriveSyncStatus,
} from '@/services/sync/googleDriveBookSync';

interface GoogleDriveSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspace: BookWorkspace | null;
  prepareSync: () => Promise<BookWorkspace>;
  onWorkspaceSynced: (snapshot: BookWorkspace, newWorkspace: BookWorkspace) => void;
}

export default function GoogleDriveSyncModal({
  isOpen,
  onClose,
  workspace,
  prepareSync,
  onWorkspaceSynced,
}: GoogleDriveSyncModalProps) {
  const [status, setStatus] = useState<GoogleDriveSyncStatus>({
    connected: false,
    accountLabel: null,
    lastSyncedAt: null,
    autoSyncEnabled: true,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'info' | 'success' | 'error'; message: string } | null>(null);

  const refreshStatus = async () => {
    try {
      const s = await getGoogleDriveSyncStatus();
      setStatus(s);
    } catch (e) {
      console.warn('Failed to load drive status:', e);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void refreshStatus();
      setFeedback(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleConnect = async () => {
    setIsLoading(true);
    setFeedback({ type: 'info', message: '브라우저에서 Google 계정 로그인 및 권한 승인을 진행해 주세요...' });
    try {
      const res = await connectGoogleDrive();
      await refreshStatus();
      setFeedback({
        type: 'success',
        message: `Google Drive 계정(${res.accountLabel || '승인 완료'})이 성공적으로 연결되었습니다.`,
      });
      // Run an immediate initial sync if workspace is present
      if (workspace) {
        void handleSync();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '연결 중 오류가 발생했습니다.';
      setFeedback({ type: 'error', message: `연결 실패: ${msg}` });
    } finally {
      setIsLoading(false);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm('Google Drive 연결을 해제하시겠습니까? (로컬에 저장된 원고는 유지됩니다)')) return;
    setIsLoading(true);
    try {
      await disconnectGoogleDrive();
      await refreshStatus();
      setFeedback({ type: 'info', message: 'Google Drive 연결이 해제되었습니다.' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '연결 해제 실패';
      setFeedback({ type: 'error', message: msg });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSync = async () => {
    if (!workspace) {
      setFeedback({ type: 'error', message: '동기화할 원고 작업공간이 없습니다.' });
      return;
    }
    setIsSyncing(true);
    setFeedback({ type: 'info', message: 'Google Drive 클라우드와 양방향 동기화 중...' });
    try {
      const snapshot = await prepareSync();
      const result = await syncBookWorkspaceWithGoogleDrive(snapshot);
      onWorkspaceSynced(snapshot, result.workspace);
      await refreshStatus();
      setFeedback({
        type: 'success',
        message: `${result.message} (동기화 시각: ${result.syncedAt})`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '동기화 중 오류가 발생했습니다.';
      setFeedback({ type: 'error', message: `동기화 실패: ${msg}` });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleToggleAutoSync = (checked: boolean) => {
    setGoogleDriveAutoSyncEnabled(checked);
    setStatus((prev) => ({ ...prev, autoSyncEnabled: checked }));
  };

  return (
    <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-fade-in'>
      <div className='relative w-full max-w-lg rounded-2xl border border-base-300 bg-base-100 p-6 shadow-2xl text-base-content'>
        {/* Header */}
        <div className='flex items-center justify-between border-b border-base-300/60 pb-3'>
          <div className='flex items-center gap-2'>
            <span className='text-2xl'>☁️</span>
            <div>
              <h2 className='text-lg font-bold'>Google Drive 클라우드 동기화</h2>
              <p className='text-xs opacity-60'>회사 ↔ 집 어디서든 끊김 없이 이어지는 원고 연동</p>
            </div>
          </div>
          <button
            type='button'
            onClick={onClose}
            className='btn btn-sm btn-circle btn-ghost'
            title='닫기'
          >
            ✕
          </button>
        </div>

        {/* Content Body */}
        <div className='my-4 space-y-4 text-xs'>
          {/* Status Box */}
          <div
            className={`rounded-xl border p-4 transition-all ${
              status.connected
                ? 'border-emerald-500/30 bg-emerald-500/10'
                : 'border-base-300 bg-base-200/50'
            }`}
          >
            <div className='flex items-center justify-between'>
              <div className='flex items-center gap-2'>
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    status.connected ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-400'
                  }`}
                />
                <span className='font-bold text-sm'>
                  {status.connected ? '클라우드 동기화 활성화됨' : 'Google Drive 미연결'}
                </span>
              </div>
              {status.connected && (
                <span className='rounded bg-emerald-600/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300'>
                  양방향 스마트 동기화
                </span>
              )}
            </div>

            {status.connected ? (
              <div className='mt-2.5 space-y-1 opacity-90'>
                <div className='flex items-center gap-1.5'>
                  <span className='opacity-60'>연결 계정:</span>
                  <span className='font-semibold'>{status.accountLabel}</span>
                </div>
                <div className='flex items-center gap-1.5'>
                  <span className='opacity-60'>마지막 동기화:</span>
                  <span className='font-mono'>{status.lastSyncedAt || '동기화 기록 없음'}</span>
                </div>
              </div>
            ) : (
              <p className='mt-2 leading-relaxed opacity-75'>
                Google 계정으로 로그인하면 <strong>회사 컴퓨터와 집 컴퓨터, 노트북 등 모든 기기</strong>
                에서 작성 중인 책 원고가 완전히 실시간 동기화됩니다. 낮에 회사에서 쓰던 글을 퇴근 후
                집에서 그대로 이어서 집필하세요.
              </p>
            )}
          </div>

          {/* Feedback Banner */}
          {feedback && (
            <div
              className={`rounded-lg p-3 text-xs leading-relaxed border ${
                feedback.type === 'success'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : feedback.type === 'error'
                    ? 'border-error/30 bg-error/10 text-error'
                    : 'border-info/30 bg-info/10 text-info'
              }`}
            >
              {feedback.message}
            </div>
          )}

          {/* Options */}
          {status.connected && (
            <div className='space-y-3 rounded-xl border border-base-300/60 bg-base-100 p-3'>
              <label className='flex cursor-pointer items-center justify-between'>
                <div className='space-y-0.5'>
                  <div className='font-semibold'>원고 저장 시 자동 클라우드 백업</div>
                  <div className='text-[11px] opacity-60'>
                    Ctrl+S 저장이나 자동 저장 시 구글 드라이브에 즉시 동기화합니다.
                  </div>
                </div>
                <input
                  type='checkbox'
                  className='toggle toggle-primary toggle-sm'
                  checked={status.autoSyncEnabled}
                  onChange={(e) => handleToggleAutoSync(e.target.checked)}
                />
              </label>
            </div>
          )}

          {/* Device Sync Explanation */}
          <div className='rounded-xl border border-primary/20 bg-primary/5 p-3 text-[11px] leading-relaxed'>
            <div className='font-bold text-primary mb-1'>💡 회사 ↔ 집 동기화 작동 방식</div>
            <ul className='list-disc list-inside space-y-0.5 opacity-80'>
              <li>회사에서 쓴 글은 클라우드에 최신 시간으로 자동 저장됩니다.</li>
              <li>집에서 앱을 열면 클라우드의 최신 변경사항을 자동으로 감지하여 원고에 반영합니다.</li>
              <li>어느 쪽에서 새로 만든 책도 삭제되지 않고 양방향으로 안전하게 병합됩니다.</li>
            </ul>
          </div>
        </div>

        {/* Action Buttons */}
        <div className='flex items-center justify-between border-t border-base-300/60 pt-4'>
          {status.connected ? (
            <>
              <button
                type='button'
                onClick={handleDisconnect}
                disabled={isLoading || isSyncing}
                className='btn btn-xs btn-ghost text-error'
              >
                연결 해제
              </button>
              <div className='flex items-center gap-2'>
                <button
                  type='button'
                  onClick={onClose}
                  className='btn btn-sm btn-ghost'
                >
                  닫기
                </button>
                <button
                  type='button'
                  onClick={handleSync}
                  disabled={isSyncing || isLoading}
                  className='btn btn-sm btn-primary gap-1 font-bold'
                >
                  {isSyncing ? (
                    <>
                      <span className='loading loading-spinner loading-xs' />
                      <span>동기화 중...</span>
                    </>
                  ) : (
                    <>
                      <span>🔄</span>
                      <span>지금 즉시 동기화</span>
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type='button'
                onClick={onClose}
                className='btn btn-sm btn-ghost'
              >
                취소
              </button>
              <button
                type='button'
                onClick={handleConnect}
                disabled={isLoading}
                className='btn btn-sm btn-primary gap-1 font-bold shadow-md'
              >
                {isLoading ? (
                  <>
                    <span className='loading loading-spinner loading-xs' />
                    <span>브라우저 인증 대기 중...</span>
                  </>
                ) : (
                  <>
                    <span>☁️</span>
                    <span>Google 계정 로그인하여 동기화</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

