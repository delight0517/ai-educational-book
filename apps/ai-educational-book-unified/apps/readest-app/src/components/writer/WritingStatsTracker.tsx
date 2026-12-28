'use client';

import { useEffect } from 'react';

const RECENT_BOOK_KEY = 'aieb:recent-book-for-writing-time:v1';
const PENDING_WRITING_KEY = 'aieb:pending-writing-time:v1';
const RECENT_BOOK_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const NOTE_EDITOR_SELECTOR = '#writer-title, #writer-body';

interface RecentBook {
  bookHash: string;
  updatedAt: number;
}

interface PendingWritingTime {
  id: string;
  bookHash: string;
  startTime: number;
  duration: number;
}

const readRecentBook = (): RecentBook | null => {
  try {
    const value = localStorage.getItem(RECENT_BOOK_KEY);
    if (!value) return null;
    const parsed = JSON.parse(value) as Partial<RecentBook>;
    const age = Date.now() - Number(parsed.updatedAt);
    if (
      typeof parsed.bookHash !== 'string' ||
      !parsed.bookHash ||
      !Number.isFinite(age) ||
      age < 0 ||
      age > RECENT_BOOK_MAX_AGE_MS
    ) {
      return null;
    }
    return { bookHash: parsed.bookHash, updatedAt: Number(parsed.updatedAt) };
  } catch {
    return null;
  }
};

const appendWritingTime = (entry: PendingWritingTime) => {
  try {
    const value = localStorage.getItem(PENDING_WRITING_KEY);
    const parsed: unknown = value ? JSON.parse(value) : [];
    const current = Array.isArray(parsed) ? (parsed as PendingWritingTime[]) : [];
    localStorage.setItem(PENDING_WRITING_KEY, JSON.stringify([...current, entry]));
  } catch (error) {
    console.warn('[stats] could not queue note-writing time:', error);
  }
};

export default function WritingStatsTracker() {
  useEffect(() => {
    let activeBookHash: string | null = null;
    let lastSavedAtMs = 0;

    const hasEditorFocus = () =>
      document.activeElement instanceof HTMLElement &&
      document.activeElement.matches(NOTE_EDITOR_SELECTOR);

    const flush = () => {
      if (!activeBookHash || !lastSavedAtMs) return;
      const now = Date.now();
      const duration = Math.floor((now - lastSavedAtMs) / 1000);
      if (duration < 1) return;
      const startTime = Math.floor(lastSavedAtMs / 1000);
      appendWritingTime({
        id: `${activeBookHash}:${startTime}:${now}`,
        bookHash: activeBookHash,
        startTime,
        duration,
      });
      lastSavedAtMs += duration * 1000;
    };

    const stop = () => {
      flush();
      activeBookHash = null;
      lastSavedAtMs = 0;
    };

    const startIfWriting = () => {
      if (
        activeBookHash ||
        document.visibilityState !== 'visible' ||
        !document.hasFocus() ||
        !hasEditorFocus()
      ) {
        return;
      }
      const recentBook = readRecentBook();
      if (!recentBook) return;
      activeBookHash = recentBook.bookHash;
      lastSavedAtMs = Date.now();
    };

    const onFocusIn = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && event.target.matches(NOTE_EDITOR_SELECTOR)) {
        startIfWriting();
      }
    };
    const onFocusOut = () => {
      window.setTimeout(() => {
        if (!hasEditorFocus()) stop();
        else startIfWriting();
      }, 0);
    };
    const onWindowFocus = () => startIfWriting();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stop();
      else startIfWriting();
    };
    const interval = window.setInterval(flush, 10_000);

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('blur', stop);
    window.addEventListener('pagehide', stop);
    startIfWriting();

    return () => {
      stop();
      window.clearInterval(interval);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('blur', stop);
      window.removeEventListener('pagehide', stop);
    };
  }, []);

  return null;
}
