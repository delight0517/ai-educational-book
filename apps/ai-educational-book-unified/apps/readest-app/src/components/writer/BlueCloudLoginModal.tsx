'use client';

import React, { useState } from 'react';
import { isTauriAppPlatform } from '@/services/environment';
import BlueCloudNotesSyncSection from './BlueCloudNotesSyncSection';
import { isBlueCloudNotesSyncEnabled, syncBlueCloudNotesNow } from '@/services/bluecloud/notesSync';

export interface BlueCloudSession {
  username: string;
  pin: string;
  displayName: string;
  loggedInAt: number;
}

const DEVELOPER_BLUECLOUD_USERNAMES = new Set(['rogan2534', 'delight0517']);

export function isDeveloperBlueCloudSession(session: BlueCloudSession | null): boolean {
  if (!session?.username) return false;
  return DEVELOPER_BLUECLOUD_USERNAMES.has(session.username.trim().toLowerCase());
}

interface BlueCloudLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: BlueCloudSession | null;
  onSessionChange: (session: BlueCloudSession | null) => void;
}

export default function BlueCloudLoginModal({
  isOpen,
  onClose,
  session,
  onSessionChange,
}: BlueCloudLoginModalProps) {
  const [username, setUsername] = useState(session?.username || '');
  const [pin, setPin] = useState(session?.pin || '');
  const [displayName, setDisplayName] = useState(session?.displayName || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bumpPatch, setBumpPatch] = useState(true);
  const [pushingRelease, setPushingRelease] = useState(false);
  const [pushResult, setPushResult] = useState<{
    version: string;
    tag: string;
    releaseUrl: string;
  } | null>(null);

  if (!isOpen) return null;

  const isDeveloper = isDeveloperBlueCloudSession(session);

  const handlePushNow = async () => {
    if (!isTauriAppPlatform() || !isDeveloper) return;
    setPushingRelease(true);
    setError(null);
    setPushResult(null);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const res = await invoke<{
        ok: boolean;
        version: string;
        tag: string;
        releaseUrl: string;
      }>('bluecloud_push_github_release', { bumpPatch });
      setPushResult({
        version: res.version,
        tag: res.tag,
        releaseUrl: res.releaseUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPushingRelease(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isTauriAppPlatform()) {
      setError('블루클라우드 공동집필 로그인은 AIEB 데스크톱 앱에서 지원됩니다.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const next = await invoke<BlueCloudSession>('bluecloud_login', {
        username,
        pin,
        displayName: displayName.trim() || null,
      });
      onSessionChange(next);
      // First sync right after signing in so notes appear without waiting for
      // the library's timer. Fire-and-forget: login must not depend on it.
      if (isBlueCloudNotesSyncEnabled()) void syncBlueCloudNotesNow().catch(() => {});
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    if (!isTauriAppPlatform()) return;
    setLoading(true);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('bluecloud_logout');
      onSessionChange(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4'>
      <div className='relative w-full max-w-md rounded-2xl bg-[#1e1b18] text-[#f5efe6] border border-[#383129] p-6 shadow-2xl'>
        <button
          type='button'
          onClick={onClose}
          className='btn btn-sm btn-circle btn-ghost absolute right-4 top-4 text-[#a89b8d] hover:text-[#f5efe6]'
          aria-label='닫기'
        >
          ✕
        </button>

        <div className='flex items-center gap-3 border-b border-[#342d25] pb-4 mb-4'>
          <div className='flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-300 text-xl'>
            ☁️
          </div>
          <div>
            <h3 className='text-lg font-bold text-[#f5efe6]'>블루클라우드(BlueCloud) 로그인</h3>
            <p className='text-xs text-[#a89b8d]'>
              공동 집필 · 실시간 CRDT 병합 및 피드백 동기화 계정
            </p>
          </div>
        </div>

        {session ? (
          <div className='space-y-4'>
            <div className='rounded-xl border border-sky-400/30 bg-sky-950/30 p-4 space-y-1'>
              <div className='text-xs text-sky-300 font-semibold'>현재 로그인된 블루클라우드 계정</div>
              <div className='text-base font-bold text-[#f5efe6]'>
                {session.displayName} <span className='text-xs font-normal text-[#bfaea0]'>(@{session.username})</span>
              </div>
            </div>

            {session && <BlueCloudNotesSyncSection />}

            {isDeveloper && (
              <div className='rounded-xl border border-amber-400/30 bg-amber-950/20 p-4 space-y-3'>
                <div className='flex items-center justify-between gap-2'>
                  <div>
                    <div className='text-xs font-bold text-amber-300'>🚀 개발자 GitHub 출시 (Push Now)</div>
                    <p className='text-[11px] text-[#bfaea0]'>
                      최신 버전 + Setup 인스톨러 + Install/Uninstall 스크립트 + SHA256SUMS를 GitHub Releases에 업로드합니다.
                    </p>
                  </div>
                </div>
                <label className='flex items-center gap-2 text-xs text-[#e8ded2] cursor-pointer'>
                  <input
                    type='checkbox'
                    checked={bumpPatch}
                    onChange={(e) => setBumpPatch(e.target.checked)}
                    className='checkbox checkbox-xs checkbox-warning'
                  />
                  <span>패치 버전 자동 올리기 (+0.0.1)</span>
                </label>
                <button
                  type='button'
                  disabled={pushingRelease}
                  onClick={() => void handlePushNow()}
                  className='btn btn-sm w-full bg-amber-500 hover:bg-amber-400 text-[#181512] border-transparent font-bold'
                >
                  {pushingRelease ? 'GitHub 출시 업로드 중...' : '🚀 Push Now (GitHub 최신 버전 출시)'}
                </button>
                {pushResult && (
                  <div className='rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-2.5 text-[11px] text-emerald-200 space-y-1'>
                    <div className='font-bold'>✅ GitHub 출시 완료: {pushResult.tag} (v{pushResult.version})</div>
                    <div className='break-all opacity-90'>{pushResult.releaseUrl}</div>
                  </div>
                )}
              </div>
            )}

            {error && (
              <p className='text-xs text-red-400 bg-red-950/40 border border-red-800/50 rounded px-3 py-2'>
                {error}
              </p>
            )}
            <div className='flex justify-end gap-2'>
              <button
                type='button'
                onClick={() => void handleLogout()}
                disabled={loading}
                className='btn btn-sm btn-outline border-red-500/50 text-red-300 hover:bg-red-950/40'
              >
                로그아웃
              </button>
              <button
                type='button'
                onClick={onClose}
                className='btn btn-sm bg-[#d4884e] text-[#181512] border-transparent font-semibold'
              >
                확인
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleLogin(e)} className='space-y-3.5'>
            <div>
              <label className='block text-xs font-semibold text-[#bfaea0] mb-1'>
                블루클라우드 아이디 (Username)
              </label>
              <input
                type='text'
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder='예: rogan2534'
                required
                className='input input-sm input-bordered w-full bg-[#14110e] border-[#383129] text-[#f5efe6]'
              />
            </div>
            <div>
              <label className='block text-xs font-semibold text-[#bfaea0] mb-1'>
                PIN 번호
              </label>
              <input
                type='password'
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder='PIN 입력'
                required
                className='input input-sm input-bordered w-full bg-[#14110e] border-[#383129] text-[#f5efe6]'
              />
            </div>
            <div>
              <label className='block text-xs font-semibold text-[#bfaea0] mb-1'>
                공동 집필 표시 이름 (선택)
              </label>
              <input
                type='text'
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder='책에 표시될 작가 이름 (예: 로건)'
                className='input input-sm input-bordered w-full bg-[#14110e] border-[#383129] text-[#f5efe6]'
              />
            </div>

            {error && (
              <p className='text-xs text-red-400 bg-red-950/40 border border-red-800/50 rounded px-3 py-2'>
                {error}
              </p>
            )}

            <div className='flex justify-end gap-2 pt-2'>
              <button
                type='button'
                onClick={onClose}
                className='btn btn-sm btn-ghost text-[#a89b8d]'
              >
                취소
              </button>
              <button
                type='submit'
                disabled={loading}
                className='btn btn-sm bg-sky-500 hover:bg-sky-400 text-[#0b1520] border-transparent font-bold'
              >
                {loading ? '연결 중...' : '블루클라우드 로그인'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
