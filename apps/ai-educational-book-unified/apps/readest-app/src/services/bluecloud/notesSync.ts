import type { AppService } from '@/types/system';
import type { Book, BookNote } from '@/types/book';
import type { SystemSettings } from '@/types/settings';
import { incomingNoteWins } from '@/utils/booknoteStamp';
import { getInitializedAppService } from '@/services/environment';
import { useSettingsStore } from '@/store/settingsStore';

/** localStorage keys: the BlueCloud notes-sync preference and last result. */
export const BLUECLOUD_NOTES_SYNC_PREF_KEY = 'aieb_bluecloud_notes_sync';
export const BLUECLOUD_NOTES_LAST_SYNC_KEY = 'aieb_bluecloud_notes_last_sync';
export const BLUECLOUD_NOTES_SYNC_INTERVAL_MS = 30 * 60 * 1000;

/** Notes sync is ON by default once the user is signed in to BlueCloud. */
export const isBlueCloudNotesSyncEnabled = (): boolean => {
  try {
    return localStorage.getItem(BLUECLOUD_NOTES_SYNC_PREF_KEY) !== '0';
  } catch {
    return true;
  }
};

export const setBlueCloudNotesSyncEnabled = (enabled: boolean): void => {
  try {
    localStorage.setItem(BLUECLOUD_NOTES_SYNC_PREF_KEY, enabled ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
};

export interface BlueCloudNotesSyncSummary {
  books: number;
  localNotes: number;
  pulledFromCloud: number;
  pushedToCloud: number;
  booksUpdated: number;
  syncedAt: number;
}

export const getLastBlueCloudNotesSync = (): BlueCloudNotesSyncSummary | null => {
  try {
    const raw = localStorage.getItem(BLUECLOUD_NOTES_LAST_SYNC_KEY);
    return raw ? (JSON.parse(raw) as BlueCloudNotesSyncSummary) : null;
  } catch {
    return null;
  }
};

interface RustSyncResult {
  notes: BookNote[];
  pulledFromRemote: number;
  pushedToRemote: number;
  total: number;
  syncedAt: number;
}

const latestChange = (n: BookNote) => Math.max(n.updatedAt ?? 0, n.deletedAt ?? 0);

/**
 * Pure helper: the notes a book should hold after a sync. Starts from the
 * book's current notes and applies every merged note for the book with the
 * app's own latest-change-wins rule. Returns `null` when nothing changed.
 */
export const applyMergedNotes = (
  current: BookNote[] | undefined,
  merged: BookNote[],
  bookHash: string,
): BookNote[] | null => {
  const byId = new Map<string, BookNote>();
  for (const n of current ?? []) byId.set(n.id, n);
  let changed = false;
  for (const m of merged) {
    // `bookHash` equal to this book is implicit in the config; keep it off
    // so the stored shape matches notes created locally.
    const incoming: BookNote =
      m.bookHash === bookHash ? (({ bookHash: _drop, ...rest }) => rest as BookNote)(m) : m;
    const existing = byId.get(incoming.id);
    if (!existing || incomingNoteWins(existing, incoming)) {
      if (!existing || latestChange(existing) !== latestChange(incoming)) {
        byId.set(incoming.id, incoming);
        changed = true;
      }
    }
  }
  return changed ? Array.from(byId.values()) : null;
};

/**
 * Two-way note sync with the signed-in BlueCloud account across the whole
 * library. Only book config files are touched (never the library list), and
 * only the `booknotes` of books whose notes actually changed.
 */
export const syncBlueCloudNotes = async (
  appService: AppService,
  settings: SystemSettings,
  books?: Book[],
): Promise<BlueCloudNotesSyncSummary> => {
  const { invoke } = await import('@tauri-apps/api/core');
  const library = (books ?? (await appService.loadLibraryBooks())).filter(
    (b) => !b.deletedAt && !!b.hash,
  );

  const configs = new Map<string, Awaited<ReturnType<AppService['loadBookConfig']>>>();
  const outgoing: BookNote[] = [];
  for (const book of library) {
    try {
      const config = await appService.loadBookConfig(book, settings);
      configs.set(book.hash, config);
      for (const n of config.booknotes ?? []) {
        if (!n?.id) continue;
        outgoing.push({ ...n, bookHash: n.bookHash || book.hash });
      }
    } catch {
      // A book whose config can't be read is skipped, not fatal.
    }
  }

  const res = await invoke<RustSyncResult>('bluecloud_notes_sync', { notes: outgoing });

  const byBook = new Map<string, BookNote[]>();
  for (const n of res.notes) {
    if (!n.bookHash) continue;
    const list = byBook.get(n.bookHash) ?? [];
    list.push(n);
    byBook.set(n.bookHash, list);
  }

  let booksUpdated = 0;
  for (const book of library) {
    const config = configs.get(book.hash);
    const merged = byBook.get(book.hash);
    if (!config || !merged) continue;
    const next = applyMergedNotes(config.booknotes, merged, book.hash);
    if (!next) continue;
    await appService.saveBookConfig(book, { ...config, booknotes: next }, settings);
    booksUpdated++;
  }

  const summary: BlueCloudNotesSyncSummary = {
    books: library.length,
    localNotes: outgoing.length,
    pulledFromCloud: res.pulledFromRemote,
    pushedToCloud: res.pushedToRemote,
    booksUpdated,
    syncedAt: res.syncedAt || Date.now(),
  };
  try {
    localStorage.setItem(BLUECLOUD_NOTES_LAST_SYNC_KEY, JSON.stringify(summary));
  } catch {
    /* storage unavailable */
  }
  return summary;
};

/**
 * Hook-free entry point for UI code (Settings button, post-login): resolves
 * the app service and settings itself. Throws a readable Error on failure.
 */
export const syncBlueCloudNotesNow = async (): Promise<BlueCloudNotesSyncSummary> => {
  const appService = getInitializedAppService();
  const settings = useSettingsStore.getState().settings;
  if (!appService || !settings) {
    throw new Error('앱이 아직 준비되지 않았습니다. 잠시 후 다시 시도하세요.');
  }
  return syncBlueCloudNotes(appService, settings);
};
