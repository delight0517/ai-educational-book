'use client';

import React, { useState } from 'react';
import {
  getLastBlueCloudNotesSync,
  isBlueCloudNotesSyncEnabled,
  setBlueCloudNotesSyncEnabled,
  syncBlueCloudNotesNow,
  type BlueCloudNotesSyncSummary,
} from '@/services/bluecloud/notesSync';

const formatTime = (ms: number) => {
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return String(ms);
  }
};

/**
 * Settings → BlueCloud account: notes sync switch + "Sync now". Shown only
 * while signed in. The library syncs automatically (on open and every few
 * minutes) when the switch is on.
 */
export default function BlueCloudNotesSyncSection() {
  const [enabled, setEnabled] = useState(isBlueCloudNotesSyncEnabled());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<BlueCloudNotesSyncSummary | null>(getLastBlueCloudNotesSync());

  const toggle = (next: boolean) => {
    setEnabled(next);
    setBlueCloudNotesSyncEnabled(next);
  };

  const syncNow = async () => {
    setBusy(true);
    setError(null);
    try {
      setLast(await syncBlueCloudNotesNow());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className='rounded-xl border border-sky-400/30 bg-sky-950/20 p-4 space-y-3'>
      <div>
        <div className='text-xs font-bold text-sky-300'>📝 노트 동기화</div>
        <p className='text-[11px] text-[#bfaea0]'>
          하이라이트·메모·북마크를 블루클라우드 계정과 양방향으로 동기화합니다. 다른 기기에서도 같은
          계정으로 로그인하면 같은 노트가 보입니다.
        </p>
      </div>
      <label className='flex items-center gap-2 text-xs text-[#e8ded2] cursor-pointer'>
        <input
          type='checkbox'
          checked={enabled}
          onChange={(e) => toggle(e.target.checked)}
          className='checkbox checkbox-xs checkbox-info'
        />
        <span>자동 동기화 (라이브러리를 열 때 + 5분마다)</span>
      </label>
      <button
        type='button'
        disabled={busy}
        onClick={() => void syncNow()}
        className='btn btn-sm w-full bg-sky-500 hover:bg-sky-400 text-[#0b1520] border-transparent font-bold'
      >
        {busy ? '동기화 중...' : '지금 노트 동기화'}
      </button>
      {last && (
        <div className='text-[11px] text-sky-200/90 space-y-0.5'>
          <div>마지막 동기화: {formatTime(last.syncedAt)}</div>
          <div>
            책 {last.books}권 · 내 노트 {last.localNotes}개 · 클라우드에서 받음 {last.pulledFromCloud}개 ·
            올림 {last.pushedToCloud}개 · 갱신된 책 {last.booksUpdated}권
          </div>
        </div>
      )}
      {error && (
        <p className='text-xs text-red-400 bg-red-950/40 border border-red-800/50 rounded px-3 py-2'>
          {error}
        </p>
      )}
    </div>
  );
}
