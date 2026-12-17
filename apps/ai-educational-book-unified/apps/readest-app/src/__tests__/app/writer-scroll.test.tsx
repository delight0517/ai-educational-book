import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookWorkspace } from '@/services/bookDocuments';

const dependencies = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(),
  push: vi.fn(),
  drag: vi.fn(),
  loadSettings: vi.fn(),
  seedSettings: vi.fn(),
  settings: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: dependencies.push }) }));
vi.mock('@/hooks/useTranslation', () => ({ useTranslation: () => (text: string) => text }));
vi.mock('@/services/environment', () => ({ isTauriAppPlatform: () => true }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ startDragging: dependencies.drag }) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn().mockResolvedValue(null) }));
vi.mock('@/context/EnvContext', () => {
  const appService = { loadSettings: dependencies.loadSettings };
  return { useEnv: () => ({ appService }) };
});
vi.mock('@/store/settingsStore', () => ({
  useSettingsStore: () => ({
    settings: {},
    setSettings: dependencies.seedSettings,
    isSettingsDialogOpen: false,
    setSettingsDialogOpen: dependencies.settings,
  }),
}));
vi.mock('@/components/settings/SettingsDialog', () => ({ default: () => null }));
vi.mock('@/components/steno/StenoPanel', () => ({ default: () => null }));
vi.mock('@/components/chat/OnlyChatMiniPanel', () => ({ default: () => null }));
vi.mock('@/components/sync/GoogleDriveSyncModal', () => ({ default: () => null }));
vi.mock('@/components/writer/NotionFloatingToolbar', () => ({ default: () => null }));
vi.mock('@/components/writer/NotionTopRibbon', () => ({ default: () => null }));
vi.mock('@/components/writer/HighlightMarkdown', () => ({ default: () => null }));
vi.mock('@/components/update/UpdateFloatingBadge', () => ({ default: () => null }));
vi.mock('@/components/onboarding/AppOnboardingModal', () => ({
  default: () => null,
  ONBOARDING_STORAGE_KEY: 'aieb-onboarding-completed-v1',
}));
vi.mock('@/components/window/MinimalWindowControls', () => ({ default: () => null }));
vi.mock('@/components/share/AppShareModal', () => ({ default: () => null }));
vi.mock('@/components/writer/CollabBookMode', () => ({ default: () => null }));
vi.mock('@/components/writer/RecallStudioMode', () => ({ default: () => null }));
vi.mock('@/components/writer/AllAutoRecallMinigame', () => ({ default: () => null }));
vi.mock('@/components/writer/BlueCloudLoginModal', () => ({
  default: () => null,
  isDeveloperBlueCloudSession: () => false,
}));
vi.mock('@/components/writer/NightStarEditor', () => ({ default: () => null }));
vi.mock('@/components/writer/HandDrawingModal', () => ({ default: () => null }));
vi.mock('@/components/writer/AiTutorDrawer', () => ({ default: () => null }));
vi.mock('@/components/writer/PublishStudioModal', () => ({ default: () => null }));
vi.mock('@/components/writer/WriterReaderBooksList', () => ({ default: () => null }));
vi.mock('@/components/writer/GrowthSkillTreeDrawer', () => ({ default: () => null }));
vi.mock('@/components/writer/ForestVillage3DModal', () => ({ default: () => null }));
vi.mock('@/components/writer/WriterImageStrip', () => ({ default: () => null }));
vi.mock('@/services/steno/ploverService', () => ({
  checkPloverRunning: async () => false,
  CORE_STENO_DICTIONARY: [],
}));
vi.mock('@/services/sync/googleDriveBookSync', () => ({
  getGoogleDriveSyncStatus: async () => ({ connected: false }),
  isGoogleDriveAutoSyncEnabled: () => false,
  syncBookWorkspaceWithGoogleDrive: vi.fn(),
}));
vi.mock('@/services/bookDocuments', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/services/bookDocuments')>(),
  loadBookWorkspace: dependencies.load,
  saveBookWorkspace: dependencies.save,
}));

import WriterPage from '@/app/writer/page';

describe('writer vertical scroll layout', () => {
  const workspace = (): BookWorkspace => ({
    activeId: 'scroll-book',
    documents: [
      {
        id: 'scroll-book',
        title: 'Long manuscript',
        body: Array.from({ length: 80 }, (_, idx) => `Paragraph ${idx + 1}`).join('\n'),
        createdAt: new Date(0).toISOString(),
        updatedAt: new Date(0).toISOString(),
        filePath: null,
        fileDirty: false,
        legacyMirrorRevision: 'scroll-test',
      },
    ],
  });

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.localStorage.setItem('aieb-onboarding-completed-v1', 'true');
    dependencies.load.mockResolvedValue(workspace());
    dependencies.save.mockImplementation(async (value: BookWorkspace) => value);
    dependencies.loadSettings.mockResolvedValue({ globalViewSettings: { defaultFont: 'serif' } });
  });

  afterEach(() => cleanup());

  it('keeps the center desk expandable without layout containment so scroll-down works', async () => {
    render(<WriterPage />);
    const body = await screen.findByLabelText('책 본문');
    const scroller = screen.getByTestId('writer-desk-scroller');
    const deskCard = scroller.firstElementChild as HTMLElement | null;

    expect(scroller.className).toContain('overflow-y-auto');
    expect(scroller.className).toContain('min-h-0');
    expect(deskCard).not.toBeNull();
    expect(deskCard?.className).toContain('shrink-0');
    expect(deskCard?.className).toContain('min-h-full');
    expect(deskCard?.style.contain).not.toContain('layout');

    expect(body.className).toContain('flex-auto');
    expect(body.className).not.toContain('flex-1');
    const editorWrapper = body.parentElement as HTMLElement | null;
    expect(editorWrapper?.className).toContain('flex-auto');
    expect(editorWrapper?.style.contain).not.toContain('layout');
  });
});
