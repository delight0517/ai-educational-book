import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookWorkspace } from '@/services/bookDocuments';

const dependencies = vi.hoisted(() => ({
  load: vi.fn(), save: vi.fn(), dialog: vi.fn(), write: vi.fn(),
  settings: vi.fn(), push: vi.fn(), drag: vi.fn(), loadSettings: vi.fn(), seedSettings: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: dependencies.push }) }));
vi.mock('@/hooks/useTranslation', () => ({ useTranslation: () => (text: string) => text }));
vi.mock('@/services/environment', () => ({ isTauriAppPlatform: () => true }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ startDragging: dependencies.drag }) }));
vi.mock('@/context/EnvContext', () => {
  const appService = { loadSettings: dependencies.loadSettings };
  return { useEnv: () => ({ appService }) };
});
vi.mock('@/store/settingsStore', () => ({
  useSettingsStore: () => ({ settings: {}, setSettings: dependencies.seedSettings, isSettingsDialogOpen: false, setSettingsDialogOpen: dependencies.settings }),
}));
vi.mock('@/components/settings/SettingsDialog', () => ({ default: () => null }));
vi.mock('@/components/steno/StenoPanel', () => ({ default: () => null }));
vi.mock('@/components/chat/OnlyChatMiniPanel', () => ({ default: () => null }));
vi.mock('@/components/sync/GoogleDriveSyncModal', () => ({ default: () => null }));
vi.mock('@/components/writer/NotionFloatingToolbar', () => ({ default: () => null }));
vi.mock('@/components/writer/NotionTopRibbon', () => ({ default: () => null }));
vi.mock('@/components/writer/HighlightMarkdown', () => ({ default: () => null }));
vi.mock('@/components/update/UpdateFloatingBadge', () => ({ default: () => null }));
vi.mock('@/components/share/AppShareModal', () => ({
  default: ({ isOpen, documentBody }: { isOpen: boolean; documentBody: string }) =>
    isOpen ? <div data-testid='shared-body'>{documentBody}</div> : null,
}));
vi.mock('@/services/steno/ploverService', () => ({
  checkPloverRunning: async () => false, CORE_STENO_DICTIONARY: [],
}));
vi.mock('@/services/sync/googleDriveBookSync', () => ({
  getGoogleDriveSyncStatus: async () => ({ connected: false }),
  isGoogleDriveAutoSyncEnabled: () => false,
  syncBookWorkspaceWithGoogleDrive: vi.fn(),
}));
vi.mock('@/services/chat/onlyChatService', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/services/chat/onlyChatService')>(),
  launch3FPublishTarget: vi.fn(),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ save: dependencies.dialog }));
vi.mock('@tauri-apps/plugin-fs', () => ({ writeTextFile: dependencies.write }));
vi.mock('@/services/bookDocuments', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/services/bookDocuments')>(),
  loadBookWorkspace: dependencies.load,
  saveBookWorkspace: dependencies.save,
}));

import WriterPage from '@/app/writer/page';
import {
  clearEmergencyMirror,
  readEmergencyMirror,
  writeEmergencyMirror,
} from '@/services/DocumentRecoveryStore';

// Exercise the real editor and recovery store against synthetic persistence.
// These tests do not claim to verify native file IO or the real IndexedDB.
describe('restored writer recovery and saves', () => {
  const workspace = (): BookWorkspace => ({
    activeId: 'synthetic-book',
    documents: [{
      id: 'synthetic-book', title: 'Original title', body: 'Original body',
      createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString(),
      filePath: 'C:/Synthetic/book.md', fileDirty: false, legacyMirrorRevision: 'synthetic',
    }],
  });

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    clearEmergencyMirror('synthetic-book');
    dependencies.load.mockResolvedValue(workspace());
    dependencies.save.mockImplementation(async (value: BookWorkspace) => value);
    dependencies.dialog.mockResolvedValue('C:/Synthetic/book.md');
    dependencies.write.mockResolvedValue(undefined);
    dependencies.drag.mockResolvedValue(undefined);
    dependencies.loadSettings.mockResolvedValue({ globalViewSettings: { defaultFont: 'serif' } });
  });
  afterEach(() => cleanup());

  it('mirrors the newest keystroke before the asynchronous save and saves that text with Ctrl+S', async () => {
    render(<WriterPage />);
    const body = await screen.findByLabelText('책 본문');
    fireEvent.change(body, { target: { value: 'Newest unsaved body' } });
    expect(readEmergencyMirror('synthetic-book')?.body).toBe('Newest unsaved body');
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    await waitFor(() => expect(dependencies.write).toHaveBeenCalledWith(
      'C:/Synthetic/book.md', '# Original title\n\nNewest unsaved body',
    ));
    expect(dependencies.dialog).not.toHaveBeenCalled();
    fireEvent.change(body, { target: { value: 'Second revision' } });
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    await waitFor(() => expect(dependencies.write).toHaveBeenLastCalledWith(
      'C:/Synthetic/book.md', '# Original title\n\nSecond revision',
    ));
    expect(dependencies.dialog).not.toHaveBeenCalled();
  });

  it('throttles synchronous localStorage mirror writes during rapid typing and flushes on blur or Ctrl+S', async () => {
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    render(<WriterPage />);
    const body = await screen.findByLabelText('책 본문');
    setItemSpy.mockClear();

    for (let i = 1; i <= 15; i += 1) {
      fireEvent.change(body, { target: { value: `Fast burst typing step ${i}` } });
    }

    const mirrorWritesDuringBurst = setItemSpy.mock.calls.filter(
      ([key]) => key === 'aieb_emergency_mirror_v1_synthetic-book',
    ).length;
    expect(mirrorWritesDuringBurst).toBeLessThanOrEqual(2);
    expect(readEmergencyMirror('synthetic-book')?.body).toBe('Fast burst typing step 15');

    fireEvent.blur(body);
    const mirrorWritesAfterBlur = setItemSpy.mock.calls.filter(
      ([key]) => key === 'aieb_emergency_mirror_v1_synthetic-book',
    ).length;
    expect(mirrorWritesAfterBlur).toBeGreaterThanOrEqual(mirrorWritesDuringBurst);
    expect(JSON.parse(window.localStorage.getItem('aieb_emergency_mirror_v1_synthetic-book') ?? '{}').body)
      .toBe('Fast burst typing step 15');
    setItemSpy.mockRestore();
  });

  it('offers a crash mirror for the same document and restores it on request', async () => {
    writeEmergencyMirror('synthetic-book', 'Recovered title', 'Longer text from before the crash');
    render(<WriterPage />);
    await screen.findByText('비정상 종료 자동 복구 감지:');
    fireEvent.click(screen.getByTitle('비정상 종료 전 작성된 원고로 복구합니다'));
    await waitFor(() => expect((screen.getByLabelText('책 본문') as HTMLTextAreaElement).value)
      .toBe('Longer text from before the crash'));
    expect((screen.getByLabelText('책 제목') as HTMLInputElement).value).toBe('Recovered title');
  });

  it('retains the synchronous crash mirror when file saving fails', async () => {
    dependencies.write.mockRejectedValueOnce(new Error('synthetic permission failure'));
    render(<WriterPage />);
    fireEvent.change(await screen.findByLabelText('책 본문'), { target: { value: 'Keep after failure' } });
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    await waitFor(() => expect(dependencies.write).toHaveBeenCalled());
    expect(readEmergencyMirror('synthetic-book')?.body).toBe('Keep after failure');
    expect((screen.getByLabelText('책 본문') as HTMLTextAreaElement).value).toBe('Keep after failure');
  });

  it('passes the actual document body to sharing and opens settings once for Ctrl+,', async () => {
    render(<WriterPage />);
    fireEvent.change(await screen.findByLabelText('책 본문'), { target: { value: 'Share this body' } });
    fireEvent.click(screen.getByTitle('상단 도구 모음 접기/숨기기'));
    fireEvent.click(await screen.findByTitle('이 앱 공유하기'));
    expect(screen.getByTestId('shared-body').textContent).toBe('Share this body');
    fireEvent.keyDown(window, { key: ',', ctrlKey: true });
    await waitFor(() => expect(dependencies.settings).toHaveBeenCalledTimes(1));
    expect(dependencies.seedSettings).toHaveBeenCalledWith({ globalViewSettings: { defaultFont: 'serif' } });
    expect(dependencies.seedSettings.mock.invocationCallOrder[0]).toBeLessThan(dependencies.settings.mock.invocationCallOrder[0]!);
  });

  it('keeps the editor available and reports a settings load failure without opening a broken dialog', async () => {
    dependencies.loadSettings.mockRejectedValue(new Error('Synthetic settings read failure'));
    render(<WriterPage />);
    await screen.findByLabelText('책 본문');
    fireEvent.keyDown(window, { key: ',', ctrlKey: true });
    expect((await screen.findByRole('alert')).textContent).toContain('환경설정을 불러오지 못했습니다');
    expect(dependencies.settings).not.toHaveBeenCalled();
    expect((screen.getByLabelText('책 본문') as HTMLTextAreaElement).value).toBe('Original body');
  });

  it('initializes global settings on direct Writer startup without opening the dialog', async () => {
    render(<WriterPage />);
    await screen.findByLabelText('책 본문');
    await waitFor(() => expect(dependencies.seedSettings).toHaveBeenCalledWith({ globalViewSettings: { defaultFont: 'serif' } }));
    expect(dependencies.settings).not.toHaveBeenCalled();
  });

  it('scopes control colors to the current writing theme on first render and theme changes', async () => {
    render(<WriterPage />);
    await screen.findByLabelText('책 본문');
    expect(document.querySelector('main')?.getAttribute('data-theme')).toBe('dark');
    fireEvent.keyDown(window, { key: 'l', ctrlKey: true, shiftKey: true });
    expect(document.querySelector('main')?.getAttribute('data-theme')).toBe('light');
  });

  it('moves the frameless window from the title bar while retaining its close control', async () => {
    render(<WriterPage />);
    await screen.findByLabelText('책 본문');
    fireEvent.mouseDown(screen.getByTestId('writer-window-drag-region'), { button: 0 });
    await waitFor(() => expect(dependencies.drag).toHaveBeenCalledTimes(1));
    fireEvent.mouseDown(screen.getByLabelText('닫기'), { button: 0 });
    expect(dependencies.drag).toHaveBeenCalledTimes(1);
  });

  it('saves the live draft durably before Ctrl+N switches to a new document', async () => {
    render(<WriterPage />);
    const body = await screen.findByLabelText('책 본문');
    fireEvent.change(body, { target: { value: 'Draft typed just before Ctrl+N' } });

    const shortcut = createEvent.keyDown(body, { key: 'n', ctrlKey: true });
    fireEvent(body, shortcut);

    expect(shortcut.defaultPrevented).toBe(true);
    await waitFor(() => expect(dependencies.save).toHaveBeenCalled());
    expect(dependencies.save.mock.calls[0]?.[0].documents.find(
      (document: BookWorkspace['documents'][number]) => document.id === 'synthetic-book',
    )?.body).toBe('Draft typed just before Ctrl+N');
    await waitFor(() => expect((screen.getByLabelText('책 본문') as HTMLTextAreaElement).value).toBe(''));
    expect(dependencies.save.mock.calls[0]?.[0].documents).toHaveLength(1);
  });

  it('keeps the current document and text when the Ctrl+N save fails', async () => {
    dependencies.save.mockRejectedValueOnce(new Error('synthetic IndexedDB failure'));
    render(<WriterPage />);
    const body = await screen.findByLabelText('책 본문');
    fireEvent.change(body, { target: { value: 'Must stay in the current editor' } });

    fireEvent.keyDown(body, { key: 'n', ctrlKey: true });

    await waitFor(() => expect(dependencies.save).toHaveBeenCalled());
    expect((screen.getByLabelText('책 본문') as HTMLTextAreaElement).value)
      .toBe('Must stay in the current editor');
    expect(screen.queryByText('비정상 종료 자동 복구 감지:')).toBeNull();
  });

  it('handles Ctrl+N once in the writer but ignores modal form fields', async () => {
    render(<WriterPage />);
    const body = await screen.findByLabelText('책 본문');
    const shortcut = createEvent.keyDown(body, { key: 'n', ctrlKey: true });
    fireEvent(body, shortcut);
    await waitFor(() => expect(dependencies.save).toHaveBeenCalledTimes(1));

    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    const input = document.createElement('input');
    dialog.append(input);
    document.body.append(dialog);
    const modalShortcut = createEvent.keyDown(input, { key: 'n', ctrlKey: true });
    fireEvent(input, modalShortcut);
    expect(modalShortcut.defaultPrevented).toBe(true);
    expect(dependencies.save).toHaveBeenCalledTimes(1);
    dialog.remove();
  });

});
