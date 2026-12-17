import { useEffect, useRef } from 'react';
import { useEnv } from '@/context/EnvContext';
import { useSettingsStore } from '@/store/settingsStore';
import { isTauriAppPlatform } from '@/services/environment';
import {
  BLUECLOUD_NOTES_SYNC_INTERVAL_MS,
  isBlueCloudNotesSyncEnabled,
  syncBlueCloudNotes,
} from '@/services/bluecloud/notesSync';

/**
 * Library-scoped automatic BlueCloud note sync. Runs once shortly after the
 * library opens and then every few minutes, but only when the user is signed
 * in to BlueCloud and has not switched notes sync off in Settings. Never
 * runs while a sync is already in flight; failures are silent (the Settings
 * panel's "Sync now" surfaces errors).
 */
export const useBlueCloudNotesSync = (libraryLoaded: boolean) => {
  const { appService } = useEnv();
  const { settings } = useSettingsStore();
  const runningRef = useRef(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    if (!libraryLoaded || !appService || !isTauriAppPlatform()) return;
    let cancelled = false;

    const run = async () => {
      if (runningRef.current || cancelled || !isBlueCloudNotesSyncEnabled()) return;
      runningRef.current = true;
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const session = await invoke<unknown>('bluecloud_get_session');
        if (!session || !settingsRef.current) return;
        await syncBlueCloudNotes(appService, settingsRef.current);
      } catch {
        // Offline / not signed in / transient server error — retry next tick.
      } finally {
        runningRef.current = false;
      }
    };

    const first = setTimeout(run, 60000);
    const timer = setInterval(run, BLUECLOUD_NOTES_SYNC_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [libraryLoaded, appService]);
};
