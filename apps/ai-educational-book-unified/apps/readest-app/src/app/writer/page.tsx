'use client';

import { startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { isTauriAppPlatform } from '@/services/environment';
import { useTranslation } from '@/hooks/useTranslation';
import {
  createBookDocument,
  importBookMarkdownDocument,
  loadBookWorkspace,
  saveBookWorkspace,
  selectBookDocument,
  serializeBookDocument,
  updateBookDocument,
  type BookDocument,
  type BookWorkspace,
} from '@/services/bookDocuments';
import { toggleFullScreen } from '@/utils/window';
import { navigateToReader } from '@/utils/nav';
import { useEnv } from '@/context/EnvContext';
import { useSettingsStore } from '@/store/settingsStore';
import SettingsDialog from '@/components/settings/SettingsDialog';
import StenoPanel from '@/components/steno/StenoPanel';
import OnlyChatMiniPanel from '@/components/chat/OnlyChatMiniPanel';
import GoogleDriveSyncModal from '@/components/sync/GoogleDriveSyncModal';
import NotionFloatingToolbar, {
  type FormatType,
  type FloatingToolbarPosition,
} from '@/components/writer/NotionFloatingToolbar';
import NotionTopRibbon from '@/components/writer/NotionTopRibbon';
import HighlightMarkdown from '@/components/writer/HighlightMarkdown';
import UpdateFloatingBadge from '@/components/update/UpdateFloatingBadge';
import AppOnboardingModal, { ONBOARDING_STORAGE_KEY } from '@/components/onboarding/AppOnboardingModal';
import MinimalWindowControls from '@/components/window/MinimalWindowControls';
import AppShareModal from '@/components/share/AppShareModal';
import CollabBookMode from '@/components/writer/CollabBookMode';
import RecallStudioMode from '@/components/writer/RecallStudioMode';
import AllAutoRecallMinigame from '@/components/writer/AllAutoRecallMinigame';
import BlueCloudLoginModal, {
  isDeveloperBlueCloudSession,
  type BlueCloudSession,
} from '@/components/writer/BlueCloudLoginModal';
import NightStarEditor from '@/components/writer/NightStarEditor';
import HandDrawingModal from '@/components/writer/HandDrawingModal';
import AiTutorDrawer from '@/components/writer/AiTutorDrawer';
import PublishStudioModal from '@/components/writer/PublishStudioModal';
import WriterReaderBooksList from '@/components/writer/WriterReaderBooksList';
import GrowthSkillTreeDrawer, { type SkillNode } from '@/components/writer/GrowthSkillTreeDrawer';
import ForestVillage3DModal, { type VillageSkillTreeItem } from '@/components/writer/ForestVillage3DModal';
import WriterImageStrip from '@/components/writer/WriterImageStrip';
import { compactImageTokens, expandImageTokens } from '@/lib/writerImageTokens';
import { invoke } from '@tauri-apps/api/core';
import {
  AiSparkleIcon,
  MoonIcon,
  SunIcon,
  BookShelfIcon,
  PanelLeftIcon,
  PanelRightIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  CloudSyncIcon,
  SettingsGearIcon,
} from '@/components/icons/CustomWriterIcons';
import {
  getGoogleDriveSyncStatus,
  syncBookWorkspaceWithGoogleDrive,
  isGoogleDriveAutoSyncEnabled,
} from '@/services/sync/googleDriveBookSync';
import {
  checkPloverRunning,
} from '@/services/steno/ploverService';
import {
  writeEmergencyMirror,
  flushEmergencyMirror,
  detectUnsavedContentLoss,
  pushSnapshotBackup,
} from '@/services/DocumentRecoveryStore';
import {
  publishCurrentNoteTo3F,
  loadBrunchPublishRecords,
  saveBrunchPublishRecord,
  findPublishRecordForDoc,
  openUrlIn3F,
  get3FBrowserStatus,
  hashNoteContent,
  analyzeRecentNotesAndProposeCandidates,
  searchGoogleImages,
  buildImmersiveArticleWithImages,
  PUBLISH_PLATFORM_LABELS,
  type BrunchPublishRecord,
  type PublishPlatform,
  type PublishCandidate,
  type GoogleImageCandidate,
  type SmartPublishPlan,
} from '@/services/chat/onlyChatService';

type SaveState = 'loading' | 'saved' | 'saving' | 'savingFile' | 'error';
type BackdropTheme = 'dune' | 'slate' | 'paper' | 'white' | 'dark';
type DeskWidth = 'compact' | 'normal' | 'wide' | 'full';

const LAYOUT_STORAGE_KEY = 'aieb_writer_layout_v2';
const SCRATCHPAD_STORAGE_KEY = 'aieb_writer_scratchpad_v1';

const BACKDROP_THEMES: Record<
  BackdropTheme,
  {
    label: string;
    isDark: boolean;
    containerClass: string;
    deskClass: string;
    textClass: string;
    wingClass: string;
    headerClass: string;
  }
> = {
  // Light Modes
  paper: {
    label: '웜 리넨 페이퍼 (라이트)',
    isDark: false,
    containerClass: 'bg-[#f4efe6] text-[#2c241c]',
    deskClass: 'bg-[#fffdfa] text-[#2c241c] border-[#e2d7c7] shadow-xl',
    textClass: 'text-[#2c241c]',
    wingClass: 'bg-[#ede6d9]/95 border-[#dacfc0] text-[#2c241c]',
    headerClass: 'bg-[#faf6f0]/95 border-[#e2d7c7] text-[#2c241c]',
  },
  white: {
    label: '모던 퓨어 화이트 (라이트)',
    isDark: false,
    containerClass: 'bg-[#f8fafc] text-[#0f172a]',
    deskClass: 'bg-[#ffffff] text-[#0f172a] border-[#e2e8f0] shadow-xl',
    textClass: 'text-[#0f172a]',
    wingClass: 'bg-[#f1f5f9]/95 border-[#cbd5e1] text-[#0f172a]',
    headerClass: 'bg-[#ffffff]/95 border-[#e2e8f0] text-[#0f172a]',
  },
  // Dark Modes
  dune: {
    label: '듄 아라키스 (다크)',
    isDark: true,
    containerClass: 'bg-[#181512] text-[#f5efe6]',
    deskClass: 'bg-[#221e1a] text-[#f5efe6] border-[#383129] shadow-2xl',
    textClass: 'text-[#f5efe6]',
    wingClass: 'bg-[#1e1b17]/95 border-[#342d25] text-[#f5efe6]',
    headerClass: 'bg-[#1c1915]/95 border-[#342d25] text-[#f5efe6]',
  },
  slate: {
    label: '슬레이트 흑연 (다크)',
    isDark: true,
    containerClass: 'bg-[#0f172a] text-[#f8fafc]',
    deskClass: 'bg-[#1e293b] text-[#f8fafc] border-[#334155] shadow-2xl',
    textClass: 'text-[#f8fafc]',
    wingClass: 'bg-[#182234]/95 border-[#283548] text-[#f8fafc]',
    headerClass: 'bg-[#131c2e]/95 border-[#283548] text-[#f8fafc]',
  },
  dark: {
    label: '모던 벨벳 딥 블랙 (다크)',
    isDark: true,
    containerClass: 'bg-[#0a0a0c] text-[#f4f4f5]',
    deskClass: 'bg-[#141417] text-[#f4f4f5] border-[#27272a] shadow-2xl',
    textClass: 'text-[#f4f4f5]',
    wingClass: 'bg-[#111113]/95 border-[#27272a] text-[#f4f4f5]',
    headerClass: 'bg-[#101012]/95 border-[#27272a] text-[#f4f4f5]',
  },
};

const DESK_WIDTH_CLASSES: Record<DeskWidth, string> = {
  compact: 'max-w-[820px]',
  normal: 'max-w-[1020px]',
  wide: 'max-w-[1260px]',
  full: 'max-w-none w-full',
};

const toMarkdownFileName = (title: string) => {
  const safeTitle = title
    .trim()
    .replace(/[\\/:*?"<>|]/g, '-')
    .slice(0, 80);
  return `${safeTitle || 'my-book'}.md`;
};

const downloadMarkdown = (markdown: string, title: string) => {
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
  const anchor = window.document.createElement('a');
  anchor.href = url;
  anchor.download = toMarkdownFileName(title);
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function WriterPage() {
  const router = useRouter();
  const _ = useTranslation();
  const { appService } = useEnv();
  const { settings, setSettings, isSettingsDialogOpen, setSettingsDialogOpen } = useSettingsStore();
  const [settingsError, setSettingsError] = useState('');
  const ensureWriterSettings = useCallback(async () => {
    // Writer boots directly, without the library page that normally seeds this store.
    if (settings.globalViewSettings) return;
    if (!appService) throw new Error('Settings service is not ready');
    const loaded = await appService.loadSettings();
    if (!loaded.globalViewSettings) throw new Error('Global settings are unavailable');
    setSettings(loaded);
  }, [appService, settings.globalViewSettings, setSettings]);
  useEffect(() => {
    if (!appService) return;
    let mounted = true;
    void ensureWriterSettings().catch((error) => {
      console.error('Could not initialize writer settings:', error);
      if (mounted) setSettingsError('환경설정을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
    });
    return () => { mounted = false; };
  }, [appService, ensureWriterSettings]);
  const openWriterSettings = useCallback(async () => {
    try {
      await ensureWriterSettings();
      setSettingsError('');
      setSettingsDialogOpen(true);
    } catch (error) {
      console.error('Could not load writer settings:', error);
      setSettingsError('환경설정을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  }, [ensureWriterSettings, setSettingsDialogOpen]);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isBlueCloudModalOpen, setIsBlueCloudModalOpen] = useState(false);
  const [blueCloudSession, setBlueCloudSession] = useState<BlueCloudSession | null>(null);

  useEffect(() => {
    if (!isTauriAppPlatform()) return;
    void (async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const session = await invoke<BlueCloudSession | null>('bluecloud_get_session');
        setBlueCloudSession(session);
      } catch {
        // ignore
      }
    })();
  }, []);

  const [workspace, setWorkspace] = useState<BookWorkspace | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('loading');
  const [viewMode, setViewMode] = useState<'edit' | 'read' | 'book' | 'recall' | 'all-auto'>('read');
  const [headerActionGroup, setHeaderActionGroup] = useState<'publish' | 'view' | null>(null);
  const [publishStudioOpen, setPublishStudioOpen] = useState(false);
  const [fileSaveFailed, setFileSaveFailed] = useState(false);

  // Sliding side and top extension panel states (우측 분할 화면 강제 방지: 기본 단일 페이지 집필)
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  const [topHeaderExpanded, setTopHeaderExpanded] = useState(true);
  const [deskWidth, setDeskWidth] = useState<DeskWidth>('normal');
  const [backdropTheme, setBackdropTheme] = useState<BackdropTheme>('dune');
  const [rightPanelTab, setRightPanelTab] = useState<'preview' | 'stats' | 'steno' | 'chat'>('chat');
  const [ploverRunning, setPloverRunning] = useState<boolean | null>(null);
  const [documentSearch, setDocumentSearch] = useState('');
  const [scratchpad, setScratchpad] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [brunchBatchState, setBrunchBatchState] = useState<{
    status: 'idle' | 'running' | 'needs_login' | 'completed' | 'error';
    current: number;
    total: number;
    currentTitle: string;
    message: string;
  }>({ status: 'idle', current: 0, total: 0, currentTitle: '', message: '' });
  const [brunchRecords, setBrunchRecords] = useState<Record<string, BrunchPublishRecord>>({});
  const [brunchHistoryOpen, setBrunchHistoryOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(ONBOARDING_STORAGE_KEY) !== 'true') {
        setIsOnboardingOpen(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);
  const [lastPublishPlatform, setLastPublishPlatform] = useState<PublishPlatform>('brunch');
  const [customPublishOpen, setCustomPublishOpen] = useState(false);
  const [customPublishUrlInput, setCustomPublishUrlInput] = useState('');
  const [smartPublishOpen, setSmartPublishOpen] = useState(false);
  const [smartPublishLoading, setSmartPublishLoading] = useState(false);
  const [smartPublishPlan, setSmartPublishPlan] = useState<SmartPublishPlan | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [selectedPlatform, setSelectedPlatform] = useState<'brunch' | 'naver'>('brunch');
  const [imageResults, setImageResults] = useState<GoogleImageCandidate[]>([]);
  const [selectedImageUrls, setSelectedImageUrls] = useState<string[]>([]);
  const [imageQueryInput, setImageQueryInput] = useState('');
  const [imageSearching, setImageSearching] = useState(false);

  useEffect(() => {
    setBrunchRecords(loadBrunchPublishRecords());
  }, []);

  // Notion-style floating toolbar selection state
  const [floatingToolbarPos, setFloatingToolbarPos] = useState<FloatingToolbarPosition | null>(null);
  const [selectedSnippet, setSelectedSnippet] = useState<string>('');

  // AIEB Studio Rust-backed modes: Night Star, Hand Drawing, AI Tutor, In-App Library, Ctrl +/- Zoom
  const [isNightStarOpen, setIsNightStarOpen] = useState(false);
  const [isHandDrawingOpen, setIsHandDrawingOpen] = useState(false);
  const [isAiTutorOpen, setIsAiTutorOpen] = useState(false);
  const [isInAppLibraryOpen, setIsInAppLibraryOpen] = useState(false);
  const [isGrowthTreeOpen, setIsGrowthTreeOpen] = useState(false);
  const [is3DForestOpen, setIs3DForestOpen] = useState(false);
  const [sharedNoteSession, setSharedNoteSession] = useState<{
    shareCode: string;
    permission: 'read' | 'write';
    owner: string;
    docId: string;
  } | null>(null);

  useEffect(() => {
    if (!sharedNoteSession || !workspace || workspace.activeId !== sharedNoteSession.docId) return;
    const timer = window.setInterval(() => {
      const localTitle = titleInputRef.current?.value ?? (liveTitleRef.current || '');
      const localMarkdown = bodyTextareaRef.current?.value ?? liveBodyRef.current;
      void invoke<{
        permission: 'read' | 'write';
        title: string;
        markdown: string;
      }>('collab_sync_shared_note', {
        shareCode: sharedNoteSession.shareCode,
        localTitle,
        localMarkdown,
        displayName: '참여자',
        pushEdits: sharedNoteSession.permission === 'write',
      })
        .then((remote) => {
          if (remote.permission !== sharedNoteSession.permission) {
            setSharedNoteSession((prev) => (prev ? { ...prev, permission: remote.permission } : null));
          }
          const cur = bodyTextareaRef.current?.value ?? liveBodyRef.current;
          if (remote.markdown && remote.markdown !== cur) {
            liveBodyRef.current = remote.markdown;
            setLiveBody(remote.markdown);
            if (bodyTextareaRef.current) {
              bodyTextareaRef.current.value = remote.markdown;
            }
            commitBodyChange(remote.markdown);
          }
        })
        .catch(() => {});
    }, 4000);
    return () => window.clearInterval(timer);
  }, [sharedNoteSession, workspace?.activeId]);
  const [villageSkills, setVillageSkills] = useState<VillageSkillTreeItem[]>([
    { id: 'skill_relationship_speech', name: '관계와 말의 온도', logged_hours: 1.5, target_hours: 10000, tree_stage: 2 },
    { id: 'skill_selah_sermon', name: 'Selah 설교 묵상', logged_hours: 0.5, target_hours: 10000, tree_stage: 1 },
  ]);
  const [editorZoomPercent, setEditorZoomPercent] = useState<number>(() => {
    if (typeof window === 'undefined') return 100;
    const saved = Number(window.localStorage.getItem('aieb_editor_zoom_percent') || '100');
    return Number.isFinite(saved) && saved >= 70 && saved <= 200 ? saved : 100;
  });

  const handleChangeZoom = useCallback((delta: number) => {
    setEditorZoomPercent((prev) => {
      const next = Math.min(200, Math.max(70, prev + delta));
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('aieb_editor_zoom_percent', String(next));
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const onZoomKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        handleChangeZoom(10);
      } else if (e.key === '-') {
        e.preventDefault();
        handleChangeZoom(-10);
      } else if (e.key === '0') {
        e.preventDefault();
        setEditorZoomPercent(100);
        if (typeof window !== 'undefined') {
          window.localStorage.setItem('aieb_editor_zoom_percent', '100');
        }
      }
    };
    window.addEventListener('keydown', onZoomKeyDown);
    return () => window.removeEventListener('keydown', onZoomKeyDown);
  }, [handleChangeZoom]);

  // Crash recovery notification banner state
  const [recoveryPrompt, setRecoveryPrompt] = useState<{
    documentId: string;
    title: string;
    body: string;
    timestamp: number;
    charDiff: number;
  } | null>(null);

  // Undo / Redo engine state and refs
  const [history, setHistory] = useState<Array<{ title: string; body: string; timestamp: number; label: string }>>([]);
  const historyRef = useRef<Array<{ title: string; body: string; timestamp: number; label: string }>>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const historyIndexRef = useRef<number>(-1);
  const [, setHistoryFeedback] = useState<string | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const isHistoryApplyingRef = useRef(false);

  // Google Drive cloud sync states
  const [isDriveModalOpen, setIsDriveModalOpen] = useState(false);
  const [driveSyncState, setDriveSyncState] = useState<{
    connected: boolean;
    accountLabel: string | null;
    isSyncing: boolean;
    lastSyncedAt: string | null;
  }>({
    connected: false,
    accountLabel: null,
    isSyncing: false,
    lastSyncedAt: null,
  });

  const checkDriveStatus = useCallback(async () => {
    try {
      const s = await getGoogleDriveSyncStatus();
      setDriveSyncState((prev) => ({
        ...prev,
        connected: s.connected,
        accountLabel: s.accountLabel,
        lastSyncedAt: s.lastSyncedAt,
      }));
    } catch {
      // Ignored
    }
  }, []);

  useEffect(() => {
    void checkDriveStatus();
    const interval = setInterval(() => {
      void checkDriveStatus();
    }, 15000);
    return () => clearInterval(interval);
  }, [checkDriveStatus]);

  // Zero-latency IME-safe text state and DOM refs (eliminates React/DOM/GPU lag while typing)
  const [liveBody, setLiveBody] = useState<string>('');
  const [liveTitle, setLiveTitle] = useState<string>('');
  const liveBodyRef = useRef<string>('');
  const liveTitleRef = useRef<string>('');
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const isBodyComposingRef = useRef(false);
  const isTitleComposingRef = useRef(false);
  const uiSyncBodyTimerRef = useRef<number | null>(null);
  const uiSyncTitleTimerRef = useRef<number | null>(null);
  const syncBodyTimerRef = useRef<number | null>(null);
  const syncTitleTimerRef = useRef<number | null>(null);
  const historyDebounceTimerRef = useRef<number | null>(null);
  const hasSelectionRef = useRef(false);
  const floatingToolbarOpenRef = useRef(false);

  const workspaceRef = useRef<BookWorkspace | null>(null);
  const workspaceRevision = useRef(0);
  const loaded = useRef(false);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const titleInputRef = useRef<HTMLInputElement>(null);
  const focusNewBookTitle = useRef(false);
  const pendingNewBook = useRef(false);
  const creatingBookRef = useRef(false);

  // Restore layout preferences from localStorage
  useEffect(() => {
    try {
      const savedLayout = localStorage.getItem(LAYOUT_STORAGE_KEY);
      if (savedLayout) {
        const parsed = JSON.parse(savedLayout);
        if (typeof parsed.leftPanelOpen === 'boolean') setLeftPanelOpen(parsed.leftPanelOpen);
        // Do not force-open duplicate side preview by default
        if (typeof parsed.rightPanelOpen === 'boolean') {
          if (parsed.rightPanelTab === 'preview') {
            setRightPanelOpen(false);
          } else {
            setRightPanelOpen(parsed.rightPanelOpen);
          }
        }
        if (typeof parsed.topHeaderExpanded === 'boolean') setTopHeaderExpanded(parsed.topHeaderExpanded);
        if (parsed.deskWidth && DESK_WIDTH_CLASSES[parsed.deskWidth as DeskWidth]) {
          setDeskWidth(parsed.deskWidth as DeskWidth);
        }
        if (parsed.backdropTheme && BACKDROP_THEMES[parsed.backdropTheme as BackdropTheme]) {
          const t = parsed.backdropTheme as BackdropTheme;
          setBackdropTheme(t);
          const isDark = BACKDROP_THEMES[t].isDark;
          if (typeof document !== 'undefined') {
            document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
            document.documentElement.classList.toggle('dark', isDark);
          }
        }
        if (
          parsed.rightPanelTab === 'preview' ||
          parsed.rightPanelTab === 'stats' ||
          parsed.rightPanelTab === 'steno' ||
          parsed.rightPanelTab === 'chat'
        ) {
          setRightPanelTab(parsed.rightPanelTab);
        }
      }
      const savedScratch = localStorage.getItem(SCRATCHPAD_STORAGE_KEY);
      if (savedScratch) setScratchpad(savedScratch);
    } catch (e) {
      console.warn('Failed to parse saved writer layout:', e);
    }

    // Check Plover Steno running status
    void checkPloverRunning().then((running) => setPloverRunning(running));
  }, []);

  // Save layout preferences to localStorage
  const persistLayout = useCallback(
    (overrides?: Partial<{
      leftPanelOpen: boolean;
      rightPanelOpen: boolean;
      topHeaderExpanded: boolean;
      deskWidth: DeskWidth;
      backdropTheme: BackdropTheme;
      rightPanelTab: 'preview' | 'stats' | 'steno' | 'chat';
    }>) => {
      try {
        const payload = {
          leftPanelOpen: overrides?.leftPanelOpen ?? leftPanelOpen,
          rightPanelOpen: overrides?.rightPanelOpen ?? rightPanelOpen,
          topHeaderExpanded: overrides?.topHeaderExpanded ?? topHeaderExpanded,
          deskWidth: overrides?.deskWidth ?? deskWidth,
          backdropTheme: overrides?.backdropTheme ?? backdropTheme,
          rightPanelTab: overrides?.rightPanelTab ?? rightPanelTab,
        };
        localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(payload));
      } catch (e) {
        console.warn('Failed to persist writer layout:', e);
      }
    },
    [leftPanelOpen, rightPanelOpen, topHeaderExpanded, deskWidth, backdropTheme, rightPanelTab],
  );

  const toggleLeftPanel = useCallback(() => {
    setLeftPanelOpen((prev) => {
      const next = !prev;
      persistLayout({ leftPanelOpen: next });
      return next;
    });
  }, [persistLayout]);

  const toggleRightPanel = useCallback(() => {
    setRightPanelOpen((prev) => {
      const next = !prev;
      persistLayout({ rightPanelOpen: next });
      return next;
    });
  }, [persistLayout]);

  const toggleTopHeader = useCallback(() => {
    setTopHeaderExpanded((prev) => {
      const next = !prev;
      persistLayout({ topHeaderExpanded: next });
      return next;
    });
  }, [persistLayout]);

  const toggleBothWings = useCallback(() => {
    setLeftPanelOpen((prevLeft) => {
      const next = !prevLeft;
      setRightPanelOpen(next);
      persistLayout({ leftPanelOpen: next, rightPanelOpen: next });
      return next;
    });
  }, [persistLayout]);

  const changeDeskWidth = useCallback(
    (width: DeskWidth) => {
      setDeskWidth(width);
      persistLayout({ deskWidth: width });
    },
    [persistLayout],
  );

  const changeBackdropTheme = useCallback(
    (theme: BackdropTheme) => {
      setBackdropTheme(theme);
      persistLayout({ backdropTheme: theme });
      const isDark = BACKDROP_THEMES[theme]?.isDark ?? true;
      if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
        document.documentElement.classList.toggle('dark', isDark);
      }
    },
    [persistLayout],
  );

  const toggleColorMode = useCallback(() => {
    const currentInfo = BACKDROP_THEMES[backdropTheme];
    const willBeDark = !currentInfo.isDark;
    const nextTheme: BackdropTheme = willBeDark ? 'dune' : 'paper';
    changeBackdropTheme(nextTheme);
  }, [backdropTheme, changeBackdropTheme]);

  const handleScratchpadChange = useCallback((val: string) => {
    setScratchpad(val);
    try {
      localStorage.setItem(SCRATCHPAD_STORAGE_KEY, val);
    } catch {}
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      await toggleFullScreen(appService ?? null);
      setIsFullscreen((prev) => !prev);
    } catch (e) {
      console.error('Fullscreen toggle failed:', e);
    }
  }, [appService]);

  const installWorkspace = useCallback((next: BookWorkspace) => {
    workspaceRef.current = next;
    workspaceRevision.current += 1;
    setWorkspace(next);
  }, []);

  const enqueueSave = useCallback((snapshot: BookWorkspace) => {
    const operation = saveQueue.current.catch(() => undefined).then(() => saveBookWorkspace(snapshot));
    saveQueue.current = operation.catch(() => undefined);
    return operation;
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadBookWorkspace()
      .then((loadedWorkspace) => {
        if (cancelled) return;
        const requestedBookId = new URL(window.location.href).searchParams.get('bookId');
        const selectedWorkspace = requestedBookId
          ? selectBookDocument(loadedWorkspace, requestedBookId)
          : loadedWorkspace;
        if (requestedBookId) {
          focusNewBookTitle.current = true;
          const currentUrl = new URL(window.location.href);
          currentUrl.searchParams.delete('bookId');
          window.history.replaceState(null, '', currentUrl);
        }
        const initialWorkspace = pendingNewBook.current
          ? createBookDocument(selectedWorkspace)
          : selectedWorkspace;
        pendingNewBook.current = false;
        if (initialWorkspace !== selectedWorkspace) {
          focusNewBookTitle.current = true;
          setViewMode('read');
        }
        workspaceRef.current = initialWorkspace;
        setWorkspace(initialWorkspace);
        loaded.current = true;
        setSaveState('saved');

        // Automatically pull latest changes from Google Drive if connected (e.g. edited at the office)
        void getGoogleDriveSyncStatus().then((status) => {
          if (status.connected && isGoogleDriveAutoSyncEnabled()) {
            setDriveSyncState((prev) => ({ ...prev, isSyncing: true }));
            void syncBookWorkspaceWithGoogleDrive(initialWorkspace)
              .then((result) => {
                if (!cancelled) {
                  installWorkspace(result.workspace);
                  setDriveSyncState((prev) => ({
                    ...prev,
                    isSyncing: false,
                    lastSyncedAt: result.syncedAt,
                  }));
                }
              })
              .catch((err) => {
                console.warn('Initial background Google Drive sync failed:', err);
                if (!cancelled) {
                  setDriveSyncState((prev) => ({ ...prev, isSyncing: false }));
                }
              });
          }
        });
      })
      .catch((error: unknown) => {
        console.error('Could not load book documents:', error);
        if (!cancelled) setSaveState('error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const cloudSyncTimerRef = useRef<number | null>(null);
  const triggerCloudAutoSync = useCallback(
    (ws: BookWorkspace) => {
      if (!driveSyncState.connected || !isGoogleDriveAutoSyncEnabled()) return;
      if (cloudSyncTimerRef.current) window.clearTimeout(cloudSyncTimerRef.current);
      cloudSyncTimerRef.current = window.setTimeout(() => {
        setDriveSyncState((prev) => ({ ...prev, isSyncing: true }));
        void syncBookWorkspaceWithGoogleDrive(ws)
          .then((res) => {
            setDriveSyncState((prev) => ({
              ...prev,
              isSyncing: false,
              lastSyncedAt: res.syncedAt,
            }));
          })
          .catch((e) => {
            console.warn('Background auto-sync to Google Drive failed:', e);
            setDriveSyncState((prev) => ({ ...prev, isSyncing: false }));
          });
      }, 3500);
    },
    [driveSyncState.connected],
  );

  useEffect(() => {
    if (!loaded.current || !workspace) return;
    const revision = workspaceRevision.current;
    setSaveState('saving');
    const timeout = window.setTimeout(() => {
      void enqueueSave(workspace)
        .then(() => {
          if (revision === workspaceRevision.current) {
            setSaveState('saved');
            triggerCloudAutoSync(workspace);
          }
        })
        .catch((error: unknown) => {
          console.error('Could not save the local book document:', error);
          if (revision === workspaceRevision.current) setSaveState('error');
        });
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [enqueueSave, workspace, triggerCloudAutoSync]);

  // 10-second periodic rolling time-machine snapshot backup (stable interval; never reset while typing)
  const isWorkspaceLoaded = Boolean(workspace);
  useEffect(() => {
    if (!loaded.current || !isWorkspaceLoaded) return;
    const interval = window.setInterval(() => {
      const cur = workspaceRef.current;
      if (!cur) return;
      const active = cur.documents.find((d) => d.id === cur.activeId);
      const curTitle = titleInputRef.current?.value ?? liveTitleRef.current;
      const curBody = bodyTextareaRef.current?.value ?? liveBodyRef.current;
      if (active && (curBody || curTitle)) {
        pushSnapshotBackup({
          documentId: active.id,
          title: curTitle,
          body: curBody,
          timestamp: Date.now(),
          reason: 'interval',
        });
      }
    }, 10000);
    return () => window.clearInterval(interval);
  }, [isWorkspaceLoaded]);

  useEffect(() => {
    const persistBeforePageHide = () => {
      const current = workspaceRef.current;
      if (loaded.current && current) {
        const active = current.documents.find((d) => d.id === current.activeId);
        if (active) {
          const directTitle = titleInputRef.current?.value ?? liveTitleRef.current;
          const directBody = bodyTextareaRef.current?.value ?? liveBodyRef.current;
          const patched =
            directTitle !== active.title || directBody !== active.body
              ? updateBookDocument(current, active.id, {
                  title: directTitle,
                  body: directBody,
                  fileDirty: Boolean(active.filePath),
                })
              : current;
          workspaceRef.current = patched;
          void enqueueSave(patched);
          writeEmergencyMirror(active.id, directTitle, directBody);
          flushEmergencyMirror(active.id);
          pushSnapshotBackup({
            documentId: active.id,
            title: directTitle,
            body: directBody,
            timestamp: Date.now(),
            reason: 'pagehide',
          });
        } else {
          void enqueueSave(current);
        }
      }
    };
    window.addEventListener('pagehide', persistBeforePageHide);
    window.addEventListener('beforeunload', persistBeforePageHide);
    return () => {
      window.removeEventListener('pagehide', persistBeforePageHide);
      window.removeEventListener('beforeunload', persistBeforePageHide);
    };
  }, [enqueueSave]);

  const activeDocument = workspace?.documents.find((document) => document.id === workspace.activeId) ?? null;

  useEffect(() => {
    if (!activeDocument || !focusNewBookTitle.current) return;
    focusNewBookTitle.current = false;
    titleInputRef.current?.focus();
    titleInputRef.current?.select();
  }, [activeDocument?.id]);

  // Synchronize DOM inputs and live text when active document changes
  useEffect(() => {
    if (uiSyncBodyTimerRef.current) window.clearTimeout(uiSyncBodyTimerRef.current);
    if (uiSyncTitleTimerRef.current) window.clearTimeout(uiSyncTitleTimerRef.current);
    if (syncBodyTimerRef.current) window.clearTimeout(syncBodyTimerRef.current);
    if (syncTitleTimerRef.current) window.clearTimeout(syncTitleTimerRef.current);
    if (activeDocument) {
      const nextBody = activeDocument.body || '';
      const nextTitle = activeDocument.title || '';
      liveBodyRef.current = nextBody;
      liveTitleRef.current = nextTitle;
      setLiveBody(nextBody);
      setLiveTitle(nextTitle);
      if (bodyTextareaRef.current) {
        const compacted = compactImageTokens(nextBody);
        if (bodyTextareaRef.current.value !== compacted) {
          bodyTextareaRef.current.value = compacted;
        }
      }
      if (titleInputRef.current && titleInputRef.current.value !== nextTitle) {
        titleInputRef.current.value = nextTitle;
      }
      // Initialize undo/redo history for newly opened document
      const initialSnapshot = {
        title: nextTitle,
        body: nextBody,
        timestamp: Date.now(),
        label: '원고 열기',
      };
      const initHist = [initialSnapshot];
      historyRef.current = initHist;
      setHistory(initHist);
      historyIndexRef.current = 0;
      setHistoryIndex(0);

      // Check for any unsaved crash recovery data (더 긴 비상 백업이 존재하는지 검사)
      const unsaved = detectUnsavedContentLoss(activeDocument.id, nextTitle, nextBody);
      if (unsaved && (unsaved.charDiff > 0 || (unsaved.body && !nextBody))) {
        setRecoveryPrompt({
          documentId: activeDocument.id,
          title: unsaved.title || nextTitle,
          body: unsaved.body,
          timestamp: unsaved.timestamp,
          charDiff: unsaved.charDiff,
        });
      } else {
        setRecoveryPrompt(null);
      }
    }
  }, [activeDocument?.id]);

  const showHistoryFeedback = useCallback((msg: string) => {
    setHistoryFeedback(msg);
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setHistoryFeedback(null), 3500);
  }, []);

  const recordHistorySnapshot = useCallback((title: string, body: string, label: string) => {
    if (isHistoryApplyingRef.current) return;
    setHistory((prev) => {
      const currentIndex = historyIndexRef.current;
      const base = currentIndex >= 0 ? prev.slice(0, currentIndex + 1) : [];
      const last = base[base.length - 1];
      if (last && last.title === title && last.body === body) return prev;
      const next = [...base, { title, body, timestamp: Date.now(), label }];
      if (next.length > 60) next.shift();
      const newIdx = next.length - 1;
      historyIndexRef.current = newIdx;
      historyRef.current = next;
      setHistoryIndex(newIdx);
      return next;
    });
  }, []);

  const updateActiveDocument = useCallback(
    (changes: Partial<Pick<BookDocument, 'title' | 'body' | 'filePath' | 'fileDirty'>>) => {
      const current = workspaceRef.current;
      if (!current) return;
      installWorkspace(updateBookDocument(current, current.activeId, changes));
      setFileSaveFailed(false);
    },
    [installWorkspace],
  );

  const commitBodyChange = useCallback(
    (newBody: string) => {
      const current = workspaceRef.current;
      if (!current) return;
      const doc = current.documents.find((d) => d.id === current.activeId);
      if (!doc || doc.body === newBody) return;
      updateActiveDocument({
        body: newBody,
        fileDirty: Boolean(doc.filePath),
      });
    },
    [updateActiveDocument],
  );

  const commitTitleChange = useCallback(
    (newTitle: string) => {
      const current = workspaceRef.current;
      if (!current) return;
      const doc = current.documents.find((d) => d.id === current.activeId);
      if (!doc || doc.title === newTitle) return;
      updateActiveDocument({
        title: newTitle,
        fileDirty: Boolean(doc.filePath),
      });
    },
    [updateActiveDocument],
  );

  const handleUndo = useCallback(() => {
    const currentIndex = historyIndexRef.current;
    const hist = historyRef.current;
    if (currentIndex <= 0 || hist.length === 0) {
      showHistoryFeedback('더 이상 되돌릴 이전 내역이 없습니다.');
      return;
    }
    const targetIndex = currentIndex - 1;
    const target = hist[targetIndex];
    if (!target) return;

    isHistoryApplyingRef.current = true;
    historyIndexRef.current = targetIndex;
    setHistoryIndex(targetIndex);

    liveBodyRef.current = target.body;
    liveTitleRef.current = target.title;
    setLiveBody(target.body);
    setLiveTitle(target.title);
    if (bodyTextareaRef.current) {
      bodyTextareaRef.current.value = compactImageTokens(target.body);
      bodyTextareaRef.current.focus();
    }
    if (titleInputRef.current) {
      titleInputRef.current.value = target.title;
    }
    commitBodyChange(target.body);
    commitTitleChange(target.title);

    window.setTimeout(() => {
      isHistoryApplyingRef.current = false;
    }, 80);

    showHistoryFeedback(`↶ [실행 취소] ${target.label} (Ctrl+Y: 다시 실행)`);
  }, [commitBodyChange, commitTitleChange, showHistoryFeedback]);

  const handleRedo = useCallback(() => {
    const currentIndex = historyIndexRef.current;
    const hist = historyRef.current;
    if (currentIndex >= hist.length - 1 || hist.length === 0) {
      showHistoryFeedback('더 이상 다시 실행할 내역이 없습니다.');
      return;
    }
    const targetIndex = currentIndex + 1;
    const target = hist[targetIndex];
    if (!target) return;

    isHistoryApplyingRef.current = true;
    historyIndexRef.current = targetIndex;
    setHistoryIndex(targetIndex);

    liveBodyRef.current = target.body;
    liveTitleRef.current = target.title;
    setLiveBody(target.body);
    setLiveTitle(target.title);
    if (bodyTextareaRef.current) {
      bodyTextareaRef.current.value = compactImageTokens(target.body);
      bodyTextareaRef.current.focus();
    }
    if (titleInputRef.current) {
      titleInputRef.current.value = target.title;
    }
    commitBodyChange(target.body);
    commitTitleChange(target.title);

    window.setTimeout(() => {
      isHistoryApplyingRef.current = false;
    }, 80);

    showHistoryFeedback(`↷ [다시 실행] ${target.label} (Ctrl+Z: 실행 취소)`);
  }, [commitBodyChange, commitTitleChange, showHistoryFeedback]);

  // Handle User Crash Recovery Restoration
  const handleRestoreRecoveryData = useCallback(() => {
    if (!recoveryPrompt) return;
    const { title, body, charDiff } = recoveryPrompt;
    const curTitle = titleInputRef.current?.value ?? liveTitleRef.current ?? activeDocument?.title ?? '';
    const curBody = bodyTextareaRef.current?.value ?? liveBodyRef.current;

    // Backup current state to history first so user can undo if desired
    recordHistorySnapshot(curTitle, curBody, '복구 전 현재 상태');

    // Apply recovered content
    liveBodyRef.current = body;
    liveTitleRef.current = title;
    setLiveBody(body);
    setLiveTitle(title);
    if (bodyTextareaRef.current) {
      bodyTextareaRef.current.value = compactImageTokens(body);
      bodyTextareaRef.current.focus();
    }
    if (titleInputRef.current) {
      titleInputRef.current.value = title;
    }
    commitBodyChange(body);
    commitTitleChange(title);

    // Record recovered snapshot
    recordHistorySnapshot(title, body, '비정상 종료 안전 복구');

    // Dismiss banner and clear prompt
    setRecoveryPrompt(null);
    showHistoryFeedback(`🛡️ 비정상 종료 이전 작성 글 ${Math.abs(charDiff)}자 안전 복구 완료! (Ctrl+Z로 취소 가능)`);
  }, [recoveryPrompt, activeDocument?.title, recordHistorySnapshot, commitBodyChange, commitTitleChange, showHistoryFeedback]);

  const handleDismissRecoveryPrompt = useCallback(() => {
    if (recoveryPrompt) {
      // User explicitly dismissed; clear prompt
      setRecoveryPrompt(null);
      showHistoryFeedback('복구 알림을 닫았습니다.');
    }
  }, [recoveryPrompt, showHistoryFeedback]);

  const handleApplyAiRevision = useCallback(
    (revisedBody: string, actionLabel: string, revisedTitle?: string) => {
      const curTitle = titleInputRef.current?.value ?? liveTitleRef.current ?? activeDocument?.title ?? '';
      const curBody = bodyTextareaRef.current?.value ?? liveBodyRef.current;

      // 1. Record snapshot of original user state before AI replacement
      recordHistorySnapshot(curTitle, curBody, 'AI 교정 전 원본');

      const nextTitle = revisedTitle ?? curTitle;
      const nextBody = revisedBody;

      // 2. Apply to DOM and state
      liveBodyRef.current = nextBody;
      setLiveBody(nextBody);
      if (bodyTextareaRef.current) {
        bodyTextareaRef.current.value = compactImageTokens(nextBody);
        bodyTextareaRef.current.focus();
      }
      commitBodyChange(nextBody);

      if (revisedTitle && revisedTitle !== curTitle) {
        liveTitleRef.current = nextTitle;
        setLiveTitle(nextTitle);
        if (titleInputRef.current) titleInputRef.current.value = nextTitle;
        commitTitleChange(nextTitle);
      }

      // 3. Record snapshot of AI modified state
      recordHistorySnapshot(nextTitle, nextBody, `AI: ${actionLabel}`);

      showHistoryFeedback(`🪄 AI 수정 반영 완료 (${actionLabel}) · Ctrl+Z로 언제든 되돌릴 수 있습니다.`);
    },
    [activeDocument?.title, commitBodyChange, commitTitleChange, recordHistorySnapshot, showHistoryFeedback],
  );

  const handleBodyInput = useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      const val = expandImageTokens(event.target.value);
      liveBodyRef.current = val;
      const currentDocId = workspaceRef.current?.activeId;
      const currentTitle = titleInputRef.current?.value ?? liveTitleRef.current;

      // 1. Leading + 600ms throttled mirror (prevents blocking localStorage IPC on every keystroke)
      if (currentDocId) {
        writeEmergencyMirror(currentDocId, currentTitle, val);
      }

      // 2. Debounced undo/redo history recording during continuous typing
      if (historyDebounceTimerRef.current) window.clearTimeout(historyDebounceTimerRef.current);
      historyDebounceTimerRef.current = window.setTimeout(() => {
        recordHistorySnapshot(titleInputRef.current?.value ?? liveTitleRef.current, liveBodyRef.current, '타이핑 편집');
      }, 700);

      // 3. Defer React UI state updates (metrics/sidebar) so keystrokes render with zero React tree cost
      if (uiSyncBodyTimerRef.current) window.clearTimeout(uiSyncBodyTimerRef.current);
      uiSyncBodyTimerRef.current = window.setTimeout(() => {
        uiSyncBodyTimerRef.current = null;
        startTransition(() => {
          setLiveBody(liveBodyRef.current);
        });
      }, 220);

      // 4. Debounce heavy IndexedDB workspace clone + save outside the active typing burst
      if (syncBodyTimerRef.current) window.clearTimeout(syncBodyTimerRef.current);
      syncBodyTimerRef.current = window.setTimeout(() => {
        syncBodyTimerRef.current = null;
        commitBodyChange(liveBodyRef.current);
      }, isBodyComposingRef.current ? 500 : 450);
    },
    [commitBodyChange, recordHistorySnapshot],
  );

  const handleBodyBlur = useCallback(() => {
    if (uiSyncBodyTimerRef.current) {
      window.clearTimeout(uiSyncBodyTimerRef.current);
      uiSyncBodyTimerRef.current = null;
    }
    if (syncBodyTimerRef.current) {
      window.clearTimeout(syncBodyTimerRef.current);
      syncBodyTimerRef.current = null;
    }
    const val = expandImageTokens(bodyTextareaRef.current?.value ?? liveBodyRef.current);
    liveBodyRef.current = val;
    setLiveBody(val);
    commitBodyChange(val);
    const activeId = workspaceRef.current?.activeId;
    if (activeId) {
      writeEmergencyMirror(activeId, titleInputRef.current?.value ?? liveTitleRef.current, val);
      flushEmergencyMirror(activeId);
    }
  }, [commitBodyChange]);

  const handleBodyCompositionStart = useCallback(() => {
    isBodyComposingRef.current = true;
  }, []);

  const handleBodyCompositionEnd = useCallback(
    (event: React.CompositionEvent<HTMLTextAreaElement>) => {
      isBodyComposingRef.current = false;
      const val = expandImageTokens(event.currentTarget.value);
      liveBodyRef.current = val;
      const currentDocId = workspaceRef.current?.activeId;
      const currentTitle = titleInputRef.current?.value ?? liveTitleRef.current;
      if (currentDocId) {
        writeEmergencyMirror(currentDocId, currentTitle, val);
        recordHistorySnapshot(currentTitle, val, '한글 입력');
      }
      if (uiSyncBodyTimerRef.current) window.clearTimeout(uiSyncBodyTimerRef.current);
      uiSyncBodyTimerRef.current = window.setTimeout(() => {
        uiSyncBodyTimerRef.current = null;
        startTransition(() => {
          setLiveBody(liveBodyRef.current);
        });
      }, 180);
      if (syncBodyTimerRef.current) window.clearTimeout(syncBodyTimerRef.current);
      syncBodyTimerRef.current = window.setTimeout(() => {
        syncBodyTimerRef.current = null;
        commitBodyChange(liveBodyRef.current);
      }, 450);
    },
    [commitBodyChange, recordHistorySnapshot],
  );

  // Notion-style text selection detection & floating bubble position (no-op fast path while typing)
  const handleBodySelect = useCallback((e: React.SyntheticEvent<HTMLTextAreaElement>) => {
    const textarea = e.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    if (start !== end) {
      hasSelectionRef.current = true;
      setSelectedSnippet(textarea.value.slice(start, end));
    } else if (hasSelectionRef.current || floatingToolbarOpenRef.current) {
      hasSelectionRef.current = false;
      floatingToolbarOpenRef.current = false;
      setSelectedSnippet('');
      setFloatingToolbarPos(null);
    }
  }, []);

  const handleBodyMouseUp = useCallback((e: React.MouseEvent<HTMLTextAreaElement>) => {
    const textarea = e.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    if (start !== end) {
      hasSelectionRef.current = true;
      floatingToolbarOpenRef.current = true;
      setSelectedSnippet(textarea.value.slice(start, end));
      setFloatingToolbarPos({
        top: e.clientY - 52,
        left: Math.max(10, e.clientX - 100),
      });
    } else if (hasSelectionRef.current || floatingToolbarOpenRef.current) {
      hasSelectionRef.current = false;
      floatingToolbarOpenRef.current = false;
      setSelectedSnippet('');
      setFloatingToolbarPos(null);
    }
  }, []);

  const handleBodyKeyUp = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.shiftKey) {
      const textarea = e.currentTarget;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      if (start !== end) {
        hasSelectionRef.current = true;
        floatingToolbarOpenRef.current = true;
        setSelectedSnippet(textarea.value.slice(start, end));
        const rect = textarea.getBoundingClientRect();
        setFloatingToolbarPos({
          top: Math.max(10, rect.top + 20),
          left: Math.max(10, rect.left + 40),
        });
        return;
      }
    }
    if (!e.shiftKey && !e.ctrlKey && !e.metaKey && floatingToolbarOpenRef.current) {
      floatingToolbarOpenRef.current = false;
      setFloatingToolbarPos(null);
    }
  }, []);

  // Notion-style formatting engine (Bold, Italic, Underline, Strike, Highlighter colors, Headings, Lists, Quotes)
  const handleApplyFormat = useCallback(
    (format: FormatType) => {
      const textarea = bodyTextareaRef.current;
      if (!textarea) return;

      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const val = textarea.value;
      const selected = val.slice(start, end);

      if (format.startsWith('align-')) {
        const alignment = format.slice('align-'.length) as 'left' | 'center' | 'right';
        const lines = val.split('\n');
        const lineAt = (offset: number) => val.slice(0, offset).split('\n').length - 1;
        const firstSelected = lineAt(start);
        const lastSelected = lineAt(Math.max(start, end - 1));
        let paragraphStart = firstSelected;
        while (
          paragraphStart > 0 &&
          (lines[paragraphStart - 1] ?? '').trim() !== '' &&
          !/^<!-- aieb-align:(left|center|right) -->$/.test(lines[paragraphStart - 1] ?? '')
        ) paragraphStart -= 1;
        const starts = new Set<number>([paragraphStart]);
        for (let line = paragraphStart + 1; line <= lastSelected; line += 1) {
          if (lines[line]?.trim() && !lines[line - 1]?.trim()) starts.add(line);
        }
        const marker = `<!-- aieb-align:${alignment} -->`;
        const insertedMarkersBefore = (offset: number) =>
          [...starts].filter((line) => {
            const lineOffset = lines.slice(0, line).join('\n').length + (line > 0 ? 1 : 0);
            return lineOffset <= offset && !(line > 0 && /^<!-- aieb-align:(left|center|right) -->$/.test(lines[line - 1] ?? ''));
          }).length * (marker.length + 1);
        const insertedBeforeStart = insertedMarkersBefore(start);
        const insertedBeforeEnd = insertedMarkersBefore(end);
        for (const line of [...starts].sort((a, b) => b - a)) {
          if (line > 0 && /^<!-- aieb-align:(left|center|right) -->$/.test(lines[line - 1] ?? '')) lines[line - 1] = marker;
          else lines.splice(line, 0, marker);
        }
        textarea.value = lines.join('\n');
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        textarea.focus();
        textarea.setSelectionRange(start + insertedBeforeStart, end + insertedBeforeEnd);
        return;
      }

      let newText = '';
      let newStart = start;
      let newEnd = end;

      if (format === 'bold') {
        if (selected.startsWith('**') && selected.endsWith('**') && selected.length >= 4) {
          newText = val.slice(0, start) + selected.slice(2, -2) + val.slice(end);
          newEnd = end - 4;
        } else {
          const content = selected || '굵은 텍스트';
          newText = val.slice(0, start) + `**${content}**` + val.slice(end);
          newStart = start + 2;
          newEnd = start + 2 + content.length;
        }
      } else if (format === 'italic') {
        if (selected.startsWith('*') && selected.endsWith('*') && !selected.startsWith('**') && selected.length >= 2) {
          newText = val.slice(0, start) + selected.slice(1, -1) + val.slice(end);
          newEnd = end - 2;
        } else {
          const content = selected || '기울임 텍스트';
          newText = val.slice(0, start) + `*${content}*` + val.slice(end);
          newStart = start + 1;
          newEnd = start + 1 + content.length;
        }
      } else if (format === 'underline') {
        if (selected.startsWith('<u>') && selected.endsWith('</u>') && selected.length >= 7) {
          newText = val.slice(0, start) + selected.slice(3, -4) + val.slice(end);
          newEnd = end - 7;
        } else {
          const content = selected || '밑줄 텍스트';
          newText = val.slice(0, start) + `<u>${content}</u>` + val.slice(end);
          newStart = start + 3;
          newEnd = start + 3 + content.length;
        }
      } else if (format === 'strike') {
        if (selected.startsWith('~~') && selected.endsWith('~~') && selected.length >= 4) {
          newText = val.slice(0, start) + selected.slice(2, -2) + val.slice(end);
          newEnd = end - 4;
        } else {
          const content = selected || '취소선 텍스트';
          newText = val.slice(0, start) + `~~${content}~~` + val.slice(end);
          newStart = start + 2;
          newEnd = start + 2 + content.length;
        }
      } else if (format.startsWith('highlight-')) {
        const color = format.replace('highlight-', '');
        const cleanContent = selected.replace(/^==(?:[a-z]+:)?(.*?)==$/i, '$1') || '형광펜 강조';
        const tag = color === 'yellow' ? `==${cleanContent}==` : `==${color}:${cleanContent}==`;
        newText = val.slice(0, start) + tag + val.slice(end);
        newStart = start;
        newEnd = start + tag.length;
      } else if (format === 'code') {
        if (selected.startsWith('`') && selected.endsWith('`') && selected.length >= 2) {
          newText = val.slice(0, start) + selected.slice(1, -1) + val.slice(end);
          newEnd = end - 2;
        } else {
          const content = selected || '코드';
          newText = val.slice(0, start) + `\`${content}\`` + val.slice(end);
          newStart = start + 1;
          newEnd = start + 1 + content.length;
        }
      } else if (
        format === 'h1' ||
        format === 'h2' ||
        format === 'h3' ||
        format === 'quote' ||
        format === 'bullet' ||
        format === 'number'
      ) {
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const lineEnd = val.indexOf('\n', end);
        const actualLineEnd = lineEnd === -1 ? val.length : lineEnd;
        const fullLine = val.slice(lineStart, actualLineEnd);

        let marker = '# ';
        if (format === 'h2') marker = '## ';
        else if (format === 'h3') marker = '### ';
        else if (format === 'quote') marker = '> ';
        else if (format === 'bullet') marker = '- ';
        else if (format === 'number') marker = '1. ';

        const cleanLine = fullLine.replace(/^(\#{1,6}\s+|>\s+|-\s+|\d+\.\s+)/, '');
        const modifiedLine = marker + cleanLine;
        newText = val.slice(0, lineStart) + modifiedLine + val.slice(actualLineEnd);
        newStart = lineStart + marker.length;
        newEnd = lineStart + modifiedLine.length;
      }

      const curTitle = titleInputRef.current?.value ?? liveTitleRef.current ?? activeDocument?.title ?? '';
      recordHistorySnapshot(curTitle, newText, `노션 서식 적용 (${format})`);

      textarea.value = newText;
      liveBodyRef.current = newText;
      setLiveBody(newText);
      commitBodyChange(newText);

      setTimeout(() => {
        textarea.focus();
        textarea.setSelectionRange(newStart, newEnd);
      }, 10);

      setFloatingToolbarPos(null);
    },
    [activeDocument?.title, commitBodyChange, liveTitle, recordHistorySnapshot],
  );

  const handleTitleInput = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const val = event.target.value;
      liveTitleRef.current = val;
      const currentDocId = workspaceRef.current?.activeId;
      const currentBody = bodyTextareaRef.current?.value ?? liveBodyRef.current;

      // 1. Leading + 600ms throttled crash mirror
      if (currentDocId) {
        writeEmergencyMirror(currentDocId, val, currentBody);
      }

      // 2. Debounced undo/redo history recording for title changes
      if (historyDebounceTimerRef.current) window.clearTimeout(historyDebounceTimerRef.current);
      historyDebounceTimerRef.current = window.setTimeout(() => {
        recordHistorySnapshot(titleInputRef.current?.value ?? liveTitleRef.current, bodyTextareaRef.current?.value ?? liveBodyRef.current, '제목 수정');
      }, 700);

      // 3. Defer React UI state & workspace save outside the active typing burst
      if (uiSyncTitleTimerRef.current) window.clearTimeout(uiSyncTitleTimerRef.current);
      uiSyncTitleTimerRef.current = window.setTimeout(() => {
        uiSyncTitleTimerRef.current = null;
        startTransition(() => {
          setLiveTitle(liveTitleRef.current);
        });
      }, 220);

      if (syncTitleTimerRef.current) window.clearTimeout(syncTitleTimerRef.current);
      syncTitleTimerRef.current = window.setTimeout(() => {
        syncTitleTimerRef.current = null;
        commitTitleChange(liveTitleRef.current);
      }, isTitleComposingRef.current ? 500 : 450);
    },
    [commitTitleChange, recordHistorySnapshot],
  );

  const handleTitleBlur = useCallback(() => {
    if (uiSyncTitleTimerRef.current) {
      window.clearTimeout(uiSyncTitleTimerRef.current);
      uiSyncTitleTimerRef.current = null;
    }
    if (syncTitleTimerRef.current) {
      window.clearTimeout(syncTitleTimerRef.current);
      syncTitleTimerRef.current = null;
    }
    const val = titleInputRef.current?.value ?? liveTitleRef.current;
    liveTitleRef.current = val;
    setLiveTitle(val);
    commitTitleChange(val);
    const activeId = workspaceRef.current?.activeId;
    if (activeId) {
      writeEmergencyMirror(activeId, val, bodyTextareaRef.current?.value ?? liveBodyRef.current);
      flushEmergencyMirror(activeId);
    }
  }, [commitTitleChange]);

  const handleTitleCompositionStart = useCallback(() => {
    isTitleComposingRef.current = true;
  }, []);

  const handleTitleCompositionEnd = useCallback(
    (event: React.CompositionEvent<HTMLInputElement>) => {
      isTitleComposingRef.current = false;
      const val = event.currentTarget.value;
      liveTitleRef.current = val;
      const currentDocId = workspaceRef.current?.activeId;
      const currentBody = bodyTextareaRef.current?.value ?? liveBodyRef.current;
      if (currentDocId) {
        writeEmergencyMirror(currentDocId, val, currentBody);
      }
      if (uiSyncTitleTimerRef.current) window.clearTimeout(uiSyncTitleTimerRef.current);
      uiSyncTitleTimerRef.current = window.setTimeout(() => {
        uiSyncTitleTimerRef.current = null;
        startTransition(() => {
          setLiveTitle(liveTitleRef.current);
        });
      }, 180);
      if (syncTitleTimerRef.current) window.clearTimeout(syncTitleTimerRef.current);
      syncTitleTimerRef.current = window.setTimeout(() => {
        syncTitleTimerRef.current = null;
        commitTitleChange(liveTitleRef.current);
      }, 450);
    },
    [commitTitleChange],
  );

  const flushSave = useCallback(async () => {
    const current = workspaceRef.current;
    if (!current) return false;

    if (uiSyncBodyTimerRef.current) {
      window.clearTimeout(uiSyncBodyTimerRef.current);
      uiSyncBodyTimerRef.current = null;
    }
    if (uiSyncTitleTimerRef.current) {
      window.clearTimeout(uiSyncTitleTimerRef.current);
      uiSyncTitleTimerRef.current = null;
    }
    if (syncBodyTimerRef.current) {
      window.clearTimeout(syncBodyTimerRef.current);
      syncBodyTimerRef.current = null;
    }
    if (syncTitleTimerRef.current) {
      window.clearTimeout(syncTitleTimerRef.current);
      syncTitleTimerRef.current = null;
    }

    // Immediately flush any debounced inputs from real DOM values before saving
    const directBody = bodyTextareaRef.current?.value;
    const directTitle = titleInputRef.current?.value;
    if (directBody !== undefined && directBody !== liveBodyRef.current) {
      liveBodyRef.current = directBody;
      setLiveBody(directBody);
    }
    if (directTitle !== undefined && directTitle !== liveTitleRef.current) {
      liveTitleRef.current = directTitle;
      setLiveTitle(directTitle);
    }
    const activeDoc = current.documents.find((item) => item.id === current.activeId);
    if (activeDoc) {
      const flushTitle = directTitle ?? liveTitleRef.current ?? activeDoc.title;
      const flushBody = directBody ?? liveBodyRef.current ?? activeDoc.body;
      writeEmergencyMirror(activeDoc.id, flushTitle, flushBody);
      flushEmergencyMirror(activeDoc.id);
    }
    let workingWorkspace = current;
    if (activeDoc && (directBody !== undefined || directTitle !== undefined)) {
      const nextBody = directBody ?? activeDoc.body;
      const nextTitle = directTitle ?? activeDoc.title;
      if (nextBody !== activeDoc.body || nextTitle !== activeDoc.title) {
        workingWorkspace = updateBookDocument(current, current.activeId, {
          body: nextBody,
          title: nextTitle,
          fileDirty: Boolean(activeDoc.filePath),
        });
        installWorkspace(workingWorkspace);
      }
    }

    let revision = workspaceRevision.current;
    setSaveState('saving');
    try {
      await enqueueSave(workingWorkspace);
      const document = workingWorkspace.documents.find((item) => item.id === workingWorkspace.activeId);
      if (document?.filePath && document.fileDirty && isTauriAppPlatform()) {
        setSaveState('savingFile');
        const { writeTextFile } = await import('@tauri-apps/plugin-fs');
        await writeTextFile(document.filePath, serializeBookDocument(document));
        const latest = workspaceRef.current;
        if (latest) {
          const updated = updateBookDocument(latest, document.id, { fileDirty: false });
          installWorkspace(updated);
          revision = workspaceRevision.current;
          await enqueueSave(updated);
        }
      }
      if (revision === workspaceRevision.current) setSaveState('saved');
      setFileSaveFailed(false);
      return true;
    } catch (error) {
      console.error('Could not save the book document:', error);
      setFileSaveFailed(true);
      setSaveState('error');
      return false;
    }
  }, [enqueueSave, installWorkspace]);

  const importMarkdownFile = async (
    fileName: string,
    filePath: string | null,
    readText: () => Promise<string>,
  ) => {
    if (!(await flushSave())) return;
    setSaveState('savingFile');
    setFileSaveFailed(false);
    try {
      const markdown = await readText();
      const current = workspaceRef.current;
      if (!current) throw new Error('책 작업 공간이 준비되지 않았습니다.');
      const next = importBookMarkdownDocument(current, filePath, fileName, markdown);
      const document = next.documents.find((item) => item.id === next.activeId);
      if (!document) throw new Error('가져온 책 원고를 찾을 수 없습니다.');

      installWorkspace(next);
      liveTitleRef.current = document.title;
      liveBodyRef.current = document.body;
      setLiveTitle(document.title);
      setLiveBody(document.body);
      const openedHistory = [{ title: document.title, body: document.body, timestamp: Date.now(), label: '파일 열기' }];
      historyRef.current = openedHistory;
      setHistory(openedHistory);
      historyIndexRef.current = 0;
      setHistoryIndex(0);
      await enqueueSave(next);
      setSaveState('saved');
      setFileSaveFailed(false);
      showHistoryFeedback('Markdown 파일을 열었습니다.');
    } catch (error) {
      console.error('Could not import the Markdown book:', error);
      setFileSaveFailed(false);
      setSaveState('error');
    }
  };

  const openMarkdownFile = async () => {
    if (isTauriAppPlatform()) {
      try {
        const { open } = await import('@tauri-apps/plugin-dialog');
        const path = await open({
          multiple: false,
          filters: [{ name: 'Markdown or text', extensions: ['md', 'markdown', 'txt'] }],
        });
        if (!path) return;
        const { readTextFile } = await import('@tauri-apps/plugin-fs');
        await importMarkdownFile(path, path, () => readTextFile(path));
      } catch (error) {
        console.error('Could not open the Markdown book:', error);
        setFileSaveFailed(false);
        setSaveState('error');
      }
      return;
    }

    const input = window.document.createElement('input');
    input.type = 'file';
    input.accept = '.md,.markdown,.txt,text/markdown,text/plain';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file) void importMarkdownFile(file.name, null, () => file.text());
    }, { once: true });
    input.click();
  };

  const saveMarkdownFile = async () => {
    const current = workspaceRef.current;
    const document = current?.documents.find((item) => item.id === current.activeId);
    if (!document) return;
    setSaveState('savingFile');
    setFileSaveFailed(false);
    try {
      if (current) await enqueueSave(current);
      if (isTauriAppPlatform()) {
        const { save } = await import('@tauri-apps/plugin-dialog');
        const path = await save({
          defaultPath: toMarkdownFileName(document.title),
          filters: [{ name: 'Markdown', extensions: ['md'] }],
        });
        if (!path) {
          setSaveState('saved');
          return;
        }
        const { writeTextFile } = await import('@tauri-apps/plugin-fs');
        await writeTextFile(path, serializeBookDocument(document));
        updateActiveDocument({ filePath: path, fileDirty: false });
        const latest = workspaceRef.current;
        if (latest) await enqueueSave(latest);
      } else {
        downloadMarkdown(serializeBookDocument(document), document.title);
      }
      setSaveState('saved');
    } catch (error) {
      console.error('Could not export the Markdown book:', error);
      setFileSaveFailed(true);
      setSaveState('error');
    }
  };

  const createBook = useCallback(async () => {
    if (creatingBookRef.current) return;
    const current = workspaceRef.current;
    if (!current) {
      pendingNewBook.current = true;
      return;
    }

    creatingBookRef.current = true;
    try {
      // Do not switch documents until the current DOM values, emergency mirror,
      // IndexedDB workspace, and any linked Markdown file have all saved.
      if (!(await flushSave())) return;
      const latest = workspaceRef.current;
      if (!latest) return;
      focusNewBookTitle.current = true;
      installWorkspace(createBookDocument(latest));
      setViewMode('read');
    } finally {
      creatingBookRef.current = false;
    }
  }, [flushSave, installWorkspace]);

  const selectBook = (id: string) => {
    const current = workspaceRef.current;
    if (!current) return;
    installWorkspace(selectBookDocument(current, id));
  };

  useEffect(() => {
    window.addEventListener('ai-educational-book:new-book', createBook);
    return () => window.removeEventListener('ai-educational-book:new-book', createBook);
  }, [createBook]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      // Ctrl/Cmd + [ : Toggle Left Panel
      if ((event.ctrlKey || event.metaKey) && event.key === '[') {
        event.preventDefault();
        toggleLeftPanel();
        return;
      }
      // Ctrl/Cmd + ] : Toggle Right Panel
      if ((event.ctrlKey || event.metaKey) && event.key === ']') {
        event.preventDefault();
        toggleRightPanel();
        return;
      }
      // Ctrl/Cmd + \ : Toggle Both Wings (Zen Mode)
      if ((event.ctrlKey || event.metaKey) && event.key === '\\') {
        event.preventDefault();
        toggleBothWings();
        return;
      }
      // Ctrl/Cmd + N belongs to the writer, never the browser. Keep editor
      // fields eligible while letting dialogs and unrelated form controls keep focus.
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        const target = event.target;
        const isWriterEditor = target === bodyTextareaRef.current || target === titleInputRef.current;
        const isFormControl =
          target instanceof HTMLElement &&
          (target.isContentEditable || target.matches('input, textarea, select'));
        const isDialogTarget =
          target instanceof HTMLElement &&
          Boolean(target.closest('[role="dialog"], [aria-modal="true"], dialog'));
        if ((isFormControl || isDialogTarget) && !isWriterEditor) return;
        void createBook();
        return;
      }
      // Ctrl/Cmd + S : Save
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void flushSave();
        return;
      }
      // Ctrl/Cmd + Z : Undo History (Works with AI revisions & writing)
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
        if (historyIndexRef.current > 0) {
          event.preventDefault();
          handleUndo();
          return;
        }
      }
      // Ctrl/Cmd + Y or Ctrl/Cmd + Shift + Z : Redo History
      if (
        ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') ||
        ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'z')
      ) {
        if (historyIndexRef.current < historyRef.current.length - 1) {
          event.preventDefault();
          handleRedo();
          return;
        }
      }
      // Ctrl/Cmd + Shift + L : Toggle Dark / Light Mode
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'l') {
        event.preventDefault();
        toggleColorMode();
        return;
      }
      // Ctrl/Cmd + B : Toggle Bold
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        handleApplyFormat('bold');
        return;
      }
      // Ctrl/Cmd + I : Toggle Italic
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'i') {
        event.preventDefault();
        handleApplyFormat('italic');
        return;
      }
      // Ctrl/Cmd + U : Toggle Underline
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'u') {
        event.preventDefault();
        handleApplyFormat('underline');
        return;
      }
      // Ctrl/Cmd + H : Toggle Highlighter (Yellow)
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'h') {
        event.preventDefault();
        handleApplyFormat('highlight-yellow');
        return;
      }
      // Ctrl/Cmd + , : Open Settings Dialog (환경설정 열기)
      if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault();
        void openWriterSettings();
        return;
      }
      // F11: Fullscreen toggle
      if (event.key === 'F11') {
        event.preventDefault();
        void handleToggleFullscreen();
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [
    createBook,
    flushSave,
    toggleLeftPanel,
    toggleRightPanel,
    toggleBothWings,
    handleToggleFullscreen,
    handleUndo,
    handleRedo,
    toggleColorMode,
    handleApplyFormat,
    openWriterSettings,
  ]);

  const navigateAfterSave = async (path: string) => {
    if (await flushSave()) router.push(path);
  };

  const deferredContent = useDeferredValue(liveBody);
  const documentTitle = liveTitle || activeDocument?.title || '새 책';
  const hasFileChanges = activeDocument?.fileDirty === true;

  const handlePublishActiveNote = useCallback(
    async (platform: PublishPlatform, customUrl?: string) => {
      const docId = activeDocument?.id || 'active';
      const title =
        (titleInputRef.current?.value ?? (liveTitleRef.current || documentTitle || '무제')).trim() || '무제';
      const rawBody = bodyTextareaRef.current?.value ?? liveBodyRef.current ?? activeDocument?.body ?? '';
      const body = expandImageTokens(rawBody);
      const platformLabel = PUBLISH_PLATFORM_LABELS[platform] || '브런치스토리';

      if (!body.trim() && title === '무제') {
        setBrunchBatchState({
          status: 'error',
          current: 0,
          total: 0,
          currentTitle: '',
          message: '현재 보고 있는 노트가 비어 있습니다. 글을 작성한 뒤 다시 눌러 주세요.',
        });
        return;
      }

      setLastPublishPlatform(platform);
      const existingRec = findPublishRecordForDoc(brunchRecords, docId, platform);
      setBrunchBatchState({
        status: 'running',
        current: 1,
        total: 1,
        currentTitle: title,
        message: existingRec
          ? `3F 브라우저에서 "${title}" 글을 ${platformLabel}에 최신 내용으로 덮어쓰는 중...`
          : `3F 브라우저를 열고 현재 노트 "${title}"을(를) ${platformLabel}에 준비 중...`,
      });

      try {
        const res = await publishCurrentNoteTo3F(
          platform,
          { id: docId, title, body },
          customUrl ? { targetUrl: customUrl } : undefined,
        );
        setBrunchRecords(res.records);
        setBrunchBatchState({
          status: res.result.needsLogin ? 'needs_login' : 'completed',
          current: 1,
          total: 1,
          currentTitle: title,
          message: res.result.note,
        });
        if (!res.result.needsLogin) {
          setBrunchHistoryOpen(true);
        }
      } catch (err) {
        setBrunchBatchState({
          status: 'error',
          current: 0,
          total: 1,
          currentTitle: title,
          message: `${platformLabel} 발행 오류: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    },
    [activeDocument?.body, activeDocument?.id, brunchRecords, documentTitle],
  );

  // Text metrics (deferred so typing bursts never pay full-document regex/split cost on keystroke frame)
  const charCountWithSpaces = deferredContent.length;
  const charCountNoSpaces = useMemo(() => deferredContent.replace(/\s+/g, '').length, [deferredContent]);
  const wordCount = useMemo(() => {
    const trimmed = deferredContent.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [deferredContent]);
  const estimatedReadingMinutes = useMemo(() => Math.max(1, Math.ceil(charCountNoSpaces / 500)), [charCountNoSpaces]);

  // Filtered documents for the left sliding drawer
  const filteredDocuments = useMemo(() => {
    if (!workspace?.documents) return [];
    if (!documentSearch.trim()) return workspace.documents;
    const query = documentSearch.toLowerCase();
    return workspace.documents.filter(
      (doc) => doc.title.toLowerCase().includes(query) || doc.body.toLowerCase().includes(query),
    );
  }, [workspace?.documents, documentSearch]);

  const activeTheme = BACKDROP_THEMES[backdropTheme];
  const isCurrentDark = activeTheme.isDark;

  const handleWindowDrag = async (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !isTauriAppPlatform()) return;
    if (event.target instanceof Element && event.target.closest('button,input,textarea,select,a,[role="button"]')) return;
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().startDragging().catch((error: unknown) => {
      console.warn('Could not move the writing window:', error);
    });
  };

  return (
    <main
      data-theme={activeTheme.isDark ? 'dark' : 'light'}
      className={`relative flex h-screen min-h-0 w-screen flex-col overflow-hidden transition-colors duration-300 ${activeTheme.containerClass}`}
    >
      {isTauriAppPlatform() && (
        <div
          data-testid='writer-window-drag-region'
          className={`flex h-8 shrink-0 select-none items-center justify-between border-b px-3 ${activeTheme.headerClass}`}
          onMouseDown={(event) => void handleWindowDrag(event)}
        >
          <span className='text-xs opacity-70'>AI Educational Book</span>
          <MinimalWindowControls onFullscreenToggle={() => void handleToggleFullscreen()} isFullscreen={isFullscreen} />
        </div>
      )}
      {/* ===================== TOP EXTENSION / SLIDING HEADER ===================== */}
      <header
        className={`z-30 shrink-0 border-b transition-colors duration-150 ${
          activeTheme.headerClass
        } ${topHeaderExpanded ? 'py-2.5 px-4 shadow-sm' : 'py-1 px-3 shadow-sm'}`}
      >
        {topHeaderExpanded ? (
          <div className='flex flex-col gap-2'>
            {/* Main Navigation & Actions Row */}
            <div className='flex flex-wrap items-center gap-2'>
              <button
                type='button'
                className='btn btn-sm btn-ghost gap-1'
                onClick={() => void navigateAfterSave('/library')}
                title='서재로 이동'
              >
                ← 서재로
              </button>
              <h1 className='me-1 text-base font-bold tracking-tight md:text-lg'>내 책 원고</h1>

              <label className='sr-only' htmlFor='writer-book-select'>
                책 원고 선택
              </label>
              <select
                id='writer-book-select'
                className='select select-sm max-w-52 border-base-300 font-medium'
                value={workspace?.activeId ?? ''}
                disabled={!workspace}
                onChange={(event) => selectBook(event.target.value)}
              >
                {workspace?.documents.map((document) => (
                  <option key={document.id} value={document.id}>
                    {document.title.trim() || '제목 없는 책'}
                  </option>
                ))}
              </select>

              <button
                type='button'
                className='btn btn-sm btn-outline'
                onClick={createBook}
                disabled={!workspace}
                title='새 노트 작성 (Ctrl+N)'
                aria-keyshortcuts='Control+N Meta+N'
              >
                + 새 노트 (Ctrl+N)
              </button>

              <div className='hidden items-center gap-1 sm:flex'>
                <button
                  type='button'
                  className='btn btn-sm btn-ghost'
                  onClick={() => void navigateAfterSave('/conversations')}
                >
                  대화 보관함
                </button>
                <button
                  type='button'
                  className='btn btn-sm btn-ghost'
                  onClick={() => void navigateAfterSave('/inbox')}
                >
                  {_('Link Inbox')}
                </button>
                <button
                  type='button'
                  className='btn btn-sm btn-ghost'
                  onClick={() => void navigateAfterSave('/notion')}
                >
                  {_('Notion data sync')}
                </button>
                <button
                  type='button'
                  className={`btn btn-sm gap-1.5 ${
                    driveSyncState.connected
                      ? 'btn-ghost text-[#d4884e] font-semibold'
                      : 'btn-outline border-base-300'
                  }`}
                  onClick={() => setIsDriveModalOpen(true)}
                  title='Google Drive 클라우드 동기화 (회사 ↔ 집 연동)'
                >
                  <CloudSyncIcon size={15} color={driveSyncState.connected ? '#8cf0d0' : 'currentColor'} />
                  <span
                    className={`inline-block h-2 w-2 rounded-full ${
                      driveSyncState.connected
                        ? driveSyncState.isSyncing
                          ? 'bg-[#d4884e] animate-spin'
                          : 'bg-[#8cf0d0]'
                        : 'bg-zinc-400'
                    }`}
                  />
                  <span>구글 드라이브 동기화</span>
                </button>
                <button
                  type='button'
                  onClick={toggleColorMode}
                  className='btn btn-sm btn-ghost gap-1.5 font-medium'
                  title={`클릭하여 ${isCurrentDark ? '라이트 모드' : '다크 모드'}로 전환 (단축키: Ctrl+Shift+L)`}
                >
                  {isCurrentDark ? (
                    <MoonIcon size={15} color='#38bdf8' />
                  ) : (
                    <SunIcon size={15} color='#f59e0b' />
                  )}
                  <span className='hidden md:inline'>
                    {isCurrentDark ? '다크 모드' : '라이트 모드'}
                  </span>
                </button>
                <button
                  type='button'
                  onClick={() => void openWriterSettings()}
                  className='btn btn-sm btn-ghost gap-1.5'
                  title='환경설정 열기 (폰트, 테마, 레이아웃) · 단축키: Ctrl+,'
                >
                  <SettingsGearIcon size={15} />
                  <span className='hidden md:inline font-semibold'>설정</span>
                  <kbd className='kbd kbd-xs opacity-60 hidden lg:inline'>Ctrl+,</kbd>
                </button>
              </div>

              <div className='ms-auto flex items-center gap-2'>
                <span className='text-xs opacity-70' role='status' aria-live='polite'>
                  {saveState === 'loading'
                    ? '불러오는 중…'
                    : saveState === 'savingFile'
                      ? '파일 저장 중…'
                      : saveState === 'saving'
                        ? '저장 중…'
                        : saveState === 'error'
                          ? fileSaveFailed
                            ? '저장 오류'
                            : '불러오기 실패'
                          : hasFileChanges
                            ? '저장됨 · 파일 수정됨'
                            : driveSyncState.isSyncing
                              ? '클라우드 동기화 중…'
                              : driveSyncState.connected
                                ? '이 기기 & 클라우드 연동됨'
                                : '이 기기에 저장됨'}
                </span>
                <button
                  type='button'
                  className='btn btn-sm btn-ghost'
                  onClick={() => void openMarkdownFile()}
                  disabled={saveState === 'loading'}
                  title='Markdown 또는 텍스트 원고 열기'
                >
                  파일 열기
                </button>
                <button
                  type='button'
                  className='btn btn-sm btn-primary'
                  onClick={() => void flushSave()}
                  disabled={!activeDocument}
                  title='변경사항 저장 (Ctrl+S)'
                >
                  Ctrl+S 저장
                </button>
                <button
                  type='button'
                  className='btn btn-sm btn-ghost hidden md:inline-flex'
                  onClick={() => void saveMarkdownFile()}
                  disabled={!activeDocument}
                >
                  내보내기
                </button>
                <button
                  type='button'
                  className='btn btn-sm btn-ghost gap-1 font-semibold text-primary hover:bg-primary/10'
                  onClick={toggleTopHeader}
                  title='상단 도구 모음 접기/숨기기'
                >
                  <ChevronUpIcon size={16} />
                  <span className='text-xs'>도구 접기</span>
                </button>
              </div>
            </div>

            {/* Quick Workbench & Sliding Panel Controls Row */}
            <div className='flex flex-wrap items-center justify-between gap-2 border-t border-base-300/40 pt-2 text-xs'>
              {/* Left / Right Panel Sliders */}
              <div className='flex items-center gap-1.5'>
                <button
                  type='button'
                  onClick={toggleLeftPanel}
                  className={`btn btn-xs ${leftPanelOpen ? 'btn-neutral' : 'btn-outline'} gap-1.5 font-semibold`}
                  title='좌측 원고 목록 미닫이 패널 토글 (Ctrl+[)'
                >
                  <PanelLeftIcon size={14} />
                  <span>{leftPanelOpen ? '원고 목록 닫기' : '원고 목록'}</span>
                </button>
                <button
                  type='button'
                  onClick={toggleRightPanel}
                  className={`btn btn-xs ${rightPanelOpen ? 'btn-neutral' : 'btn-outline'} gap-1.5 font-semibold`}
                  title='우측 미리보기/도구 미닫이 패널 토글 (Ctrl+])'
                >
                  <PanelRightIcon size={14} />
                  <span>{rightPanelOpen ? '도구 패널 닫기' : '도구 패널'}</span>
                </button>
                <button
                  type='button'
                  onClick={toggleBothWings}
                  className='btn btn-xs btn-ghost gap-1'
                  title='양쪽 패널 동시 토글 / 초집중 모드 (Ctrl+\)'
                >
                  ⚡ 집중 모드
                </button>
                <button
                  type='button'
                  onClick={() => {
                    setRightPanelTab('steno');
                    setRightPanelOpen(true);
                    persistLayout({ rightPanelOpen: true, rightPanelTab: 'steno' });
                  }}
                  className={`btn btn-xs ${
                    rightPanelOpen && rightPanelTab === 'steno'
                      ? 'bg-[#2a241e] text-[#d4884e] border-[#d4884e] font-semibold'
                      : 'btn-outline border-base-300'
                  } gap-1`}
                  title='Plover 속기(Stenography) 패널 열기'
                >
                  <span
                    className={`inline-block h-2 w-2 rounded-full ${
                      ploverRunning ? 'bg-[#8cf0d0]' : 'bg-zinc-400'
                    }`}
                  />
                  ⌨️ 속기
                </button>
                <button
                  type='button'
                  onClick={() => {
                    setRightPanelTab('chat');
                    setRightPanelOpen(true);
                    persistLayout({ rightPanelOpen: true, rightPanelTab: 'chat' });
                  }}
                  className={`btn btn-xs ${
                    rightPanelOpen && rightPanelTab === 'chat'
                      ? 'bg-[#0284c7] text-white border-[#38bdf8] font-semibold shadow-sm'
                      : 'btn-outline border-sky-400/40 text-sky-400 hover:bg-sky-500/10'
                  } gap-1.5 cursor-pointer`}
                  title='실시간 AI 피드백 및 어시스턴트 열기'
                >
                  <AiSparkleIcon size={13} color={rightPanelOpen && rightPanelTab === 'chat' ? '#ffffff' : '#38bdf8'} />
                  <span>AI 도구함</span>
                </button>
              </div>

              {/* Desk Width & Backdrop Customization Controls */}
              <div className='flex items-center gap-2'>
                <div className='flex items-center gap-1'>
                  <span className='opacity-60'>집필 폭:</span>
                  {(['compact', 'normal', 'wide', 'full'] as DeskWidth[]).map((width) => (
                    <button
                      key={width}
                      type='button'
                      onClick={() => changeDeskWidth(width)}
                      className={`btn btn-xs ${
                        deskWidth === width ? 'btn-primary font-bold' : 'btn-ghost opacity-80'
                      }`}
                    >
                      {width === 'compact'
                        ? '보통'
                        : width === 'normal'
                          ? '표준'
                          : width === 'wide'
                            ? '넓게'
                            : '전체 채우기'}
                    </button>
                  ))}
                </div>

                <div className='hidden items-center gap-1 sm:flex'>
                  <span className='opacity-60'>테마:</span>
                  <button
                    type='button'
                    onClick={toggleColorMode}
                    className={`btn btn-xs gap-1 font-bold ${
                      isCurrentDark ? 'btn-neutral text-yellow-300' : 'btn-outline text-amber-700'
                    }`}
                    title='다크/라이트 모드 빠른 전환 (Ctrl+Shift+L)'
                  >
                    <span>{isCurrentDark ? '🌙' : '☀️'}</span>
                    <span>{isCurrentDark ? '다크' : '라이트'}</span>
                  </button>
                  {([
                    { key: 'paper', label: '☀️ 리넨', dark: false },
                    { key: 'white', label: '☀️ 화이트', dark: false },
                    { key: 'dune', label: '🌙 듄', dark: true },
                    { key: 'slate', label: '🌙 슬레이트', dark: true },
                    { key: 'dark', label: '🌙 블랙', dark: true },
                  ] as const).map(({ key, label }) => (
                    <button
                      key={key}
                      type='button'
                      onClick={() => changeBackdropTheme(key)}
                      className={`btn btn-xs ${
                        backdropTheme === key ? 'btn-accent font-bold' : 'btn-ghost opacity-80'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type='button'
                  onClick={() => void handleToggleFullscreen()}
                  className={`btn btn-xs ${isFullscreen ? 'btn-info' : 'btn-outline'} gap-1`}
                  title='전체화면 배경 가림 토글 (F11)'
                >
                  🖥️ {isFullscreen ? '화면 복귀' : '배경 가림 전체화면'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Compact Minimal Header when collapsed */
          <div className='flex items-center justify-between gap-2 text-xs'>
            <div className='flex items-center gap-2'>
              <button
                type='button'
                className='btn btn-xs btn-ghost'
                onClick={() => void navigateAfterSave('/library')}
              >
                ← 서재
              </button>
              <span className='font-bold'>{documentTitle}</span>
            </div>

            <div className='flex items-center gap-1.5'>
              <button
                type='button'
                onClick={toggleLeftPanel}
                className={`btn btn-xs ${leftPanelOpen ? 'btn-neutral' : 'btn-outline'} gap-1`}
                title='좌측 원고 목록 미닫이 패널 토글 (Ctrl+[)'
              >
                <PanelLeftIcon size={13} />
                <span>{leftPanelOpen ? '목록 닫기' : '목록'}</span>
              </button>
              <button
                type='button'
                onClick={toggleRightPanel}
                className={`btn btn-xs ${rightPanelOpen ? 'btn-neutral' : 'btn-outline'} gap-1`}
                title='우측 미리보기 미닫이 패널 토글 (Ctrl+])'
              >
                <PanelRightIcon size={13} />
                <span>{rightPanelOpen ? '도구 닫기' : '도구'}</span>
              </button>
              {/* Grouped Header Actions: View/Tools & Publish/Share */}
              <div className='relative z-[70]'>
                <button
                  type='button'
                  onClick={() => setHeaderActionGroup((g) => (g === 'view' ? null : 'view'))}
                  className={`btn btn-xs gap-1 ${headerActionGroup === 'view' ? 'btn-neutral' : 'btn-ghost border border-base-300/70'}`}
                  aria-expanded={headerActionGroup === 'view'}
                  title='속기 · 전체화면 · 화면 테마'
                >
                  <span>⚙️ 보기·환경</span>
                  <span className='text-[9px] opacity-70'>{headerActionGroup === 'view' ? '▲' : '▼'}</span>
                </button>
                {headerActionGroup === 'view' && (
                  <div className='absolute right-0 top-full mt-1.5 z-[130] flex flex-col gap-1 rounded-xl border border-black/20 bg-base-100 p-1.5 shadow-2xl min-w-[175px]'>
                    <button
                      type='button'
                      onClick={() => {
                        setHeaderActionGroup(null);
                        setRightPanelTab('steno');
                        setRightPanelOpen(true);
                        persistLayout({ rightPanelOpen: true, rightPanelTab: 'steno' });
                      }}
                      className='btn btn-xs btn-ghost justify-start gap-2'
                    >
                      <span className={`inline-block h-1.5 w-1.5 rounded-full ${ploverRunning ? 'bg-emerald-400' : 'bg-zinc-400'}`} />
                      <span>Plover 속기 패널</span>
                    </button>
                    <button
                      type='button'
                      onClick={() => {
                        setHeaderActionGroup(null);
                        void handleToggleFullscreen();
                      }}
                      className='btn btn-xs btn-ghost justify-start gap-2'
                    >
                      <span>🖥️ 전체화면 (F11)</span>
                    </button>
                    <button
                      type='button'
                      onClick={() => {
                        setHeaderActionGroup(null);
                        toggleColorMode();
                      }}
                      className='btn btn-xs btn-ghost justify-start gap-2'
                    >
                      {isCurrentDark ? <MoonIcon size={13} color='#38bdf8' /> : <SunIcon size={13} color='#f59e0b' />}
                      <span>{isCurrentDark ? '라이트 모드로 전환' : '다크 모드로 전환'}</span>
                    </button>
                  </div>
                )}
              </div>

              <div className='relative z-[70]'>
                <button
                  type='button'
                  onClick={() => setHeaderActionGroup((g) => (g === 'publish' ? null : 'publish'))}
                  className={`btn btn-xs gap-1 ${headerActionGroup === 'publish' ? 'btn-primary font-bold' : 'btn-ghost border border-base-300/70'}`}
                  aria-expanded={headerActionGroup === 'publish'}
                  title='브런치 · 네이버 · 글 출시 · 공유 · Drive'
                >
                  <span>
                    {brunchBatchState.status === 'running'
                      ? `📤 (${brunchBatchState.current}/${brunchBatchState.total})`
                      : '📤 발행·공유'}
                  </span>
                  <span className='text-[9px] opacity-70'>{headerActionGroup === 'publish' ? '▲' : '▼'}</span>
                </button>
                {headerActionGroup === 'publish' && (
                  <div className='absolute right-0 top-full mt-1.5 z-[130] flex flex-col gap-1 rounded-xl border border-black/20 bg-base-100 p-1.5 shadow-2xl min-w-[195px]'>
                    <button
                      type='button'
                      className='btn btn-xs btn-ghost justify-start gap-1.5 font-semibold text-amber-500'
                      onClick={() => {
                        setHeaderActionGroup(null);
                        setPublishStudioOpen(true);
                      }}
                    >
                      <span>🛡 안전 발행 · 연동 스튜디오</span>
                    </button>
                    <button
                      type='button'
                      className={`btn btn-xs justify-start gap-1.5 font-semibold ${smartPublishOpen ? 'btn-primary' : 'btn-ghost text-sky-400'}`}
                      onClick={async () => {
                        setHeaderActionGroup(null);
                        const nextOpen = !smartPublishOpen;
                        setSmartPublishOpen(nextOpen);
                        if (!nextOpen) return;
                        setSmartPublishLoading(true);
                        try {
                          const docs = (workspace?.documents || []).map((doc) => ({
                            id: doc.id,
                            title: doc.id === activeDocument?.id ? (titleInputRef.current?.value ?? (liveTitleRef.current || doc.title || '무제')) : (doc.title || '무제'),
                            body: expandImageTokens(doc.id === activeDocument?.id ? (bodyTextareaRef.current?.value ?? liveBodyRef.current ?? doc.body ?? '') : (doc.body || '')),
                          }));
                          const plan = await analyzeRecentNotesAndProposeCandidates(docs, brunchRecords);
                          setSmartPublishPlan(plan);
                          const first = plan.candidates[0] || null;
                          if (first) {
                            setSelectedCandidateId(first.id);
                            setSelectedPlatform(first.recommendedPlatform);
                            const q = first.imageQueries[0] || first.title;
                            setImageQueryInput(q);
                            setImageSearching(true);
                            const imgs = await searchGoogleImages(q, 6);
                            setImageResults(imgs);
                            setSelectedImageUrls(imgs.slice(0, 2).map((x) => x.url));
                            setImageSearching(false);
                          }
                        } finally {
                          setSmartPublishLoading(false);
                        }
                      }}
                    >
                      <span>✨ AI 글 출시 스튜디오</span>
                    </button>
                    <button
                      type='button'
                      className='btn btn-xs btn-ghost justify-start text-amber-400 font-semibold'
                      disabled={brunchBatchState.status === 'running'}
                      title='현재 보고 있는 노트를 3F 브라우저 브런치 에디터에 형식·이미지와 함께 올리거나 덮어쓰기'
                      onClick={() => {
                        setHeaderActionGroup(null);
                        void handlePublishActiveNote('brunch');
                      }}
                    >
                      <span>{brunchBatchState.status === 'running' && lastPublishPlatform === 'brunch' ? '☕ 브런치 준비 중...' : '☕ 브런치스토리 발행'}</span>
                    </button>
                    {Object.keys(brunchRecords).length > 0 && (
                      <button
                        type='button'
                        className='btn btn-xs btn-ghost justify-start'
                        onClick={() => {
                          setHeaderActionGroup(null);
                          setBrunchHistoryOpen((v) => !v);
                        }}
                      >
                        <span>🔗 발행 바로가기 ({Object.keys(brunchRecords).length})</span>
                      </button>
                    )}
                    <button
                      type='button'
                      className='btn btn-xs btn-ghost justify-start text-emerald-400 font-semibold'
                      disabled={brunchBatchState.status === 'running'}
                      title='현재 보고 있는 노트를 3F 브라우저 네이버 블로그 에디터에 올리거나 덮어쓰기'
                      onClick={() => {
                        setHeaderActionGroup(null);
                        void handlePublishActiveNote('naver');
                      }}
                    >
                      <span>{brunchBatchState.status === 'running' && lastPublishPlatform === 'naver' ? '🟢 네이버 준비 중...' : '🟢 네이버 블로그 발행'}</span>
                    </button>
                    <button
                      type='button'
                      className='btn btn-xs btn-ghost justify-start text-teal-400 font-semibold'
                      disabled={brunchBatchState.status === 'running'}
                      title='현재 보고 있는 노트를 3F 브라우저 벨로그 에디터에 올리거나 덮어쓰기'
                      onClick={() => {
                        setHeaderActionGroup(null);
                        void handlePublishActiveNote('velog');
                      }}
                    >
                      <span>🌐 벨로그 발행</span>
                    </button>
                    <button
                      type='button'
                      className='btn btn-xs btn-ghost justify-start text-indigo-400 font-semibold'
                      disabled={brunchBatchState.status === 'running'}
                      title='티스토리·미디엄·기타 블로그 글쓰기 URL로 현재 노트 발행 및 덮어쓰기'
                      onClick={() => {
                        setHeaderActionGroup(null);
                        const existingCustom = activeDocument?.id
                          ? findPublishRecordForDoc(brunchRecords, activeDocument.id, 'custom')
                          : undefined;
                        if (existingCustom?.url) {
                          setCustomPublishUrlInput(existingCustom.url);
                        }
                        setCustomPublishOpen((v) => !v);
                      }}
                    >
                      <span>🌐 다른 플랫폼(URL) 발행</span>
                    </button>
                    <div className='my-0.5 h-px bg-base-300' />
                    <button
                      type='button'
                      className='btn btn-xs btn-ghost justify-start text-[#8cf0d0]'
                      onClick={() => {
                        setHeaderActionGroup(null);
                        setIsShareModalOpen(true);
                      }}
                    >
                      <span>🎁 이 앱 공유하기</span>
                    </button>
                    <button
                      type='button'
                      className={`btn btn-xs btn-ghost justify-start ${driveSyncState.connected ? 'text-emerald-400 font-semibold' : ''}`}
                      onClick={() => {
                        setHeaderActionGroup(null);
                        setIsDriveModalOpen(true);
                      }}
                    >
                      <span>☁️ Google Drive 동기화</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type='button'
                className={`btn btn-xs gap-1.5 ${
                  rightPanelOpen && rightPanelTab === 'chat'
                    ? 'bg-[#0284c7] text-white border border-[#38bdf8] font-semibold'
                    : 'btn-ghost text-sky-400 hover:bg-sky-500/10'
                }`}
                onClick={() => {
                  setHeaderActionGroup(null);
                  setRightPanelTab('chat');
                  setRightPanelOpen(true);
                  persistLayout({ rightPanelOpen: true, rightPanelTab: 'chat' });
                }}
                title='AI 실시간 피드백 및 어시스턴트'
              >
                <AiSparkleIcon size={13} color={rightPanelOpen && rightPanelTab === 'chat' ? '#ffffff' : '#38bdf8'} />
                <span>AI</span>
              </button>
              <button
                type='button'
                className='btn btn-xs btn-ghost'
                onClick={() => setIsOnboardingOpen(true)}
                title='앱 소개 및 AI 자동 셋업 안내 보기'
              >
                ? 안내
              </button>
              <button
                type='button'
                className='btn btn-xs btn-primary'
                onClick={() => void flushSave()}
                title='저장 (Ctrl+S)'
              >
                Ctrl+S
              </button>
              <button
                type='button'
                className='btn btn-xs btn-circle btn-primary shadow-sm hover:scale-105 transition-transform'
                onClick={toggleTopHeader}
                title='상단 도구 모음 펼치기'
              >
                <ChevronDownIcon size={14} color='#ffffff' />
              </button>
            </div>
          </div>
        )}
      </header>

      {/* ===================== WORKSPACE WITH SLIDING SIDE PANELS ===================== */}
      <div className='relative flex min-h-0 flex-1 flex-row overflow-hidden'>
        {/* ----------------- LEFT SLIDING PANEL (원고 서재 및 목차 드로어) ----------------- */}
        <aside
          className={`relative z-20 flex shrink-0 flex-col overflow-hidden border-e transition-all duration-300 ease-in-out ${
            activeTheme.wingClass
          } ${leftPanelOpen ? 'w-80 md:w-88 shadow-2xl' : 'w-0 border-transparent shadow-none'}`}
        >
          {leftPanelOpen && (
            <div className='flex h-full w-80 md:w-88 flex-col min-h-0 p-4'>
              {/* Panel Header */}
              <div className='flex items-center justify-between border-b border-black/15 pb-3'>
                <div className='flex items-center gap-2'>
                  <span className='text-lg'>📖</span>
                  <h2 className='text-sm font-bold uppercase tracking-wider'>책 원고 서재</h2>
                  <span className='badge badge-sm badge-neutral font-mono'>
                    {workspace?.documents.length ?? 0}
                  </span>
                </div>
                <div className='flex items-center gap-1'>
                  <button
                    type='button'
                    className='btn btn-xs btn-primary'
                    onClick={createBook}
                    title='새 책 생성'
                  >
                    + 새 책
                  </button>
                  <button
                    type='button'
                    className='btn btn-xs btn-ghost'
                    onClick={toggleLeftPanel}
                    title='좌측 미닫이 패널 닫기 (Ctrl+[)'
                  >
                    ◀
                  </button>
                </div>
              </div>

              {/* Search documents */}
              <div className='py-2.5'>
                <input
                  type='text'
                  className='input input-xs w-full bg-base-100/60 border-base-300 placeholder:opacity-50'
                  placeholder='원고 제목 또는 본문 검색…'
                  value={documentSearch}
                  onChange={(e) => setDocumentSearch(e.target.value)}
                />
              </div>

              {/* Manuscript List */}
              <div className='flex-1 min-h-0 space-y-1.5 overflow-y-auto pe-1'>
                {filteredDocuments.map((doc) => {
                  const isSelected = doc.id === workspace?.activeId;
                  const previewSnippet = doc.body.trim().slice(0, 50).replace(/\n/g, ' ');
                  return (
                    <button
                      key={doc.id}
                      type='button'
                      onClick={() => selectBook(doc.id)}
                      className={`w-full text-start rounded-xl p-3 transition-all ${
                        isSelected
                          ? 'bg-primary text-primary-content shadow-md font-semibold'
                          : 'bg-base-100/40 hover:bg-base-100/80 border border-base-300/40 text-inherit'
                      }`}
                    >
                      <div className='flex items-center justify-between gap-1'>
                        <span className='truncate font-medium text-sm'>
                          {doc.title.trim() || '제목 없는 책'}
                        </span>
                        {isSelected && <span className='badge badge-xs badge-accent'>집필 중</span>}
                      </div>
                      <p className='mt-1 line-clamp-2 text-xs opacity-75'>
                        {previewSnippet || '작성된 내용이 없습니다.'}
                      </p>
                      <div className='mt-2 flex items-center justify-between text-[11px] opacity-60'>
                        <span>{doc.body.length.toLocaleString()} 글자</span>
                        <span>{doc.filePath ? '📄 로컬 파일' : '💾 인앱 저장'}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Quick Navigation Footer */}
              <div className='mt-auto border-t border-black/15 pt-3'>
                <div className='grid grid-cols-2 gap-1.5 text-xs'>
                  <button
                    type='button'
                    className='btn btn-xs btn-ghost justify-start truncate'
                    onClick={() => void navigateAfterSave('/conversations')}
                  >
                    💬 대화 보관함
                  </button>
                  <button
                    type='button'
                    className='btn btn-xs btn-ghost justify-start truncate'
                    onClick={() => void navigateAfterSave('/inbox')}
                  >
                    📥 Link Inbox
                  </button>
                  <button
                    type='button'
                    className='btn btn-xs btn-ghost justify-start truncate'
                    onClick={() => void navigateAfterSave('/notion')}
                  >
                    🔄 Notion sync
                  </button>
                  <button
                    type='button'
                    className='btn btn-xs btn-ghost justify-start truncate'
                    onClick={() => void navigateAfterSave('/library')}
                  >
                    📚 책 서재로
                  </button>
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* LEFT FLOATING HANDLE (Visible when Left Panel is closed) - Clean Icon & Moon Aesthetic */}
        {!leftPanelOpen && (
          <button
            type='button'
            onClick={toggleLeftPanel}
            className='absolute left-0 top-1/2 z-30 -translate-y-1/2 rounded-r-2xl border-y border-r border-sky-400/30 bg-[#081826]/95 hover:bg-[#0c2338] px-2.5 py-4 text-sky-300 shadow-xl transition-colors hover:px-3.5 hover:text-white cursor-pointer group'
            title='원고 서재 열기 (Ctrl+[)'
          >
            <div className='flex flex-col items-center gap-2'>
              <BookShelfIcon size={18} color='#38bdf8' className='group-hover:scale-110 transition-transform' />
              <PanelLeftIcon size={14} color='#94a3b8' />
            </div>
          </button>
        )}

        {/* ----------------- CENTER WRITING DESK (코너링 원천 방지 중앙 집필대) ----------------- */}
        <section className='relative z-10 flex min-h-0 flex-1 flex-col items-center justify-start overflow-y-auto p-3 md:p-6'>
          {activeDocument ? (
            <div
              className={`flex min-h-full w-full flex-col rounded-2xl border transition-colors duration-150 ${activeTheme.deskClass} ${DESK_WIDTH_CLASSES[deskWidth]}`}
              style={{ contain: 'layout style' }}
            >
              {/* Desk Top Tab & Controls */}
              {brunchBatchState.status !== 'idle' && (
                <div className='flex items-center justify-between gap-3 bg-amber-500/10 border-b border-amber-500/25 px-5 py-2.5 text-xs text-amber-950 dark:text-amber-100'>
                  <div className='flex items-center gap-2'>
                    <span>📤</span>
                    <span>{brunchBatchState.message}</span>
                  </div>
                  <div className='flex items-center gap-2'>
                    {brunchBatchState.status === 'needs_login' && (
                      <button
                        type='button'
                        className='btn btn-xs btn-warning font-bold'
                        onClick={() => void handlePublishActiveNote(lastPublishPlatform)}
                      >
                        로그인 완료 · 현재 글 바로 채우기
                      </button>
                    )}
                    {brunchBatchState.status !== 'running' && (
                      <button
                        type='button'
                        className='btn btn-xs btn-ghost'
                        onClick={() => setBrunchBatchState({ status: 'idle', current: 0, total: 0, currentTitle: '', message: '' })}
                      >
                        닫기
                      </button>
                    )}
                  </div>
                </div>
              )}
              {customPublishOpen && (
                <div className='flex flex-wrap items-center justify-between gap-2 bg-indigo-500/10 border-b border-indigo-500/25 px-5 py-2 text-xs'>
                  <div className='flex flex-wrap items-center gap-2 flex-1'>
                    <span className='font-semibold'>🌐 외부 플랫폼 글쓰기 URL:</span>
                    <input
                      type='url'
                      className='input input-xs input-bordered flex-1 min-w-[240px]'
                      placeholder='예: https://myblog.tistory.com/manage/newpost 또는 https://medium.com/new-story'
                      value={customPublishUrlInput}
                      onChange={(e) => setCustomPublishUrlInput(e.target.value)}
                    />
                  </div>
                  <div className='flex items-center gap-1.5'>
                    <button
                      type='button'
                      className='btn btn-xs btn-outline'
                      onClick={() => void handlePublishActiveNote('tistory')}
                    >
                      티스토리
                    </button>
                    <button
                      type='button'
                      className='btn btn-xs btn-outline'
                      onClick={() => void handlePublishActiveNote('medium')}
                    >
                      미디엄
                    </button>
                    <button
                      type='button'
                      className='btn btn-xs btn-primary font-bold'
                      disabled={!customPublishUrlInput.trim() || brunchBatchState.status === 'running'}
                      onClick={() => {
                        const url = customPublishUrlInput.trim();
                        if (!url) return;
                        setCustomPublishOpen(false);
                        void handlePublishActiveNote('custom', url);
                      }}
                    >
                      이 주소로 발행·덮어쓰기
                    </button>
                    <button
                      type='button'
                      className='btn btn-xs btn-ghost'
                      onClick={() => setCustomPublishOpen(false)}
                    >
                      닫기
                    </button>
                  </div>
                </div>
              )}
              {smartPublishOpen && (
                <div className='border-b border-primary/25 bg-primary/5 px-5 py-3 text-xs'>
                  <div className='mb-2 flex items-center justify-between gap-2'>
                    <strong className='font-bold text-base-content'>
                      ✨ AI 글 출시 스튜디오 (최근 패턴 학습 · 후보 선택 · 구글 이미지 자동 삽입)
                    </strong>
                    <button type='button' className='btn btn-xs btn-ghost' onClick={() => setSmartPublishOpen(false)}>닫기</button>
                  </div>
                  {smartPublishLoading ? (
                    <div className='py-3 opacity-80'>최근 노트들의 문체·주제 패턴을 익히고 출시 후보와 구글 이미지를 찾고 있어요...</div>
                  ) : smartPublishPlan ? (
                    <div className='grid gap-3'>
                      <div className='rounded-lg border border-primary/20 bg-base-100 px-3 py-2'>
                        <span className='font-semibold text-primary'>최근 글 패턴 요약:</span>{' '}
                        <span>{smartPublishPlan.patternSummary}</span>
                      </div>
                      <div className='grid gap-1.5'>
                        <div className='font-semibold opacity-80'>출시할 후보를 선택해 주세요:</div>
                        <div className='grid gap-1.5 md:grid-cols-2'>
                          {smartPublishPlan.candidates.map((cand: PublishCandidate) => {
                            const active = cand.id === selectedCandidateId;
                            return (
                              <button
                                key={cand.id}
                                type='button'
                                className={`text-left rounded-lg border px-3 py-2 transition ${active ? 'border-primary bg-primary/10' : 'border-base-300 bg-base-100 hover:border-primary/50'}`}
                                onClick={async () => {
                                  setSelectedCandidateId(cand.id);
                                  setSelectedPlatform(cand.recommendedPlatform);
                                  const q = cand.imageQueries[0] || cand.title;
                                  setImageQueryInput(q);
                                  setImageSearching(true);
                                  const imgs = await searchGoogleImages(q, 6);
                                  setImageResults(imgs);
                                  setSelectedImageUrls(imgs.slice(0, 2).map((x) => x.url));
                                  setImageSearching(false);
                                }}
                              >
                                <div className='flex items-center justify-between gap-2 font-bold'>
                                  <span className='truncate'>{cand.title}</span>
                                  <span className='badge badge-xs'>{cand.recommendedPlatform === 'naver' ? '네이버 추천' : '브런치 추천'}</span>
                                </div>
                                <div className='mt-1 opacity-75 line-clamp-2'>{cand.reason}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div className='rounded-lg border border-base-300 bg-base-100 p-2.5'>
                        <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
                          <span className='font-semibold'>🖼️ 구글 이미지 자동 큐레이션 (선택한 이미지가 본문에 자동 배치됩니다)</span>
                          <div className='flex items-center gap-1'>
                            <input
                              type='text'
                              className='input input-xs input-bordered w-48'
                              value={imageQueryInput}
                              onChange={(e) => setImageQueryInput(e.target.value)}
                              placeholder='구글 이미지 검색어'
                            />
                            <button
                              type='button'
                              className='btn btn-xs btn-outline'
                              disabled={imageSearching}
                              onClick={async () => {
                                if (!imageQueryInput.trim()) return;
                                setImageSearching(true);
                                const imgs = await searchGoogleImages(imageQueryInput.trim(), 6);
                                setImageResults(imgs);
                                setSelectedImageUrls(imgs.slice(0, 2).map((x) => x.url));
                                setImageSearching(false);
                              }}
                            >
                              {imageSearching ? '검색 중...' : '🔍 다시 찾기'}
                            </button>
                          </div>
                        </div>
                        {imageSearching ? (
                          <div className='py-2 opacity-70'>구글 이미지에서 관련 사진을 가져오는 중...</div>
                        ) : imageResults.length === 0 ? (
                          <div className='py-1 opacity-60'>검색된 이미지가 없습니다. 위 검색어를 바꿔서 다시 찾아보세요.</div>
                        ) : (
                          <div className='flex flex-wrap gap-2'>
                            {imageResults.map((img) => {
                              const checked = selectedImageUrls.includes(img.url);
                              return (
                                <button
                                  key={img.url}
                                  type='button'
                                  onClick={() => {
                                    setSelectedImageUrls((prev) =>
                                      prev.includes(img.url) ? prev.filter((u) => u !== img.url) : [...prev, img.url],
                                    );
                                  }}
                                  className={`relative overflow-hidden rounded-lg border-2 w-24 h-16 ${checked ? 'border-primary ring-2 ring-primary/30' : 'border-base-300 opacity-70'}`}
                                  title={`${img.source}: ${img.title}`}
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={img.thumbUrl || img.url} alt={img.title} className='w-full h-full object-cover' />
                                  <span className={`absolute top-1 right-1 badge badge-xs ${checked ? 'badge-primary' : 'badge-ghost'}`}>
                                    {checked ? '✓' : '+'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      <div className='flex flex-wrap items-center justify-between gap-2'>
                        <div className='flex items-center gap-2'>
                          <span className='font-semibold'>출시 대상:</span>
                          <button
                            type='button'
                            className={`btn btn-xs ${selectedPlatform === 'brunch' ? 'btn-warning' : 'btn-outline'}`}
                            onClick={() => setSelectedPlatform('brunch')}
                          >
                            ☕ 브런치스토리
                          </button>
                          <button
                            type='button'
                            className={`btn btn-xs ${selectedPlatform === 'naver' ? 'btn-success' : 'btn-outline'}`}
                            onClick={() => setSelectedPlatform('naver')}
                          >
                            🟢 네이버 블로그
                          </button>
                        </div>
                        <button
                          type='button'
                          className='btn btn-xs btn-primary font-bold'
                          disabled={!selectedCandidateId || brunchBatchState.status === 'running'}
                          onClick={async () => {
                            const cand = smartPublishPlan.candidates.find((c) => c.id === selectedCandidateId);
                            if (!cand) return;
                            const chosenImgs = imageResults.filter((img) => selectedImageUrls.includes(img.url));
                            const expandedCandBody = expandImageTokens(cand.body);
                            const enrichedBody = buildImmersiveArticleWithImages(expandedCandBody, chosenImgs);
                            setLastPublishPlatform(selectedPlatform);
                            setBrunchBatchState({
                              status: 'running',
                              current: 1,
                              total: 1,
                              currentTitle: cand.title,
                              message: `✨ "${cand.title}"에 이미지 ${chosenImgs.length}장을 담아 ${selectedPlatform === 'naver' ? '네이버 블로그' : '브런치'}로 자동 출시 중...`,
                            });
                            const docId = cand.docId || activeDocument?.id || 'active';
                            const res = await publishCurrentNoteTo3F(selectedPlatform, {
                              id: docId,
                              title: cand.title,
                              subtitle: cand.subtitle,
                              body: enrichedBody,
                            });
                            setBrunchRecords(res.records);
                            if (!res.result.needsLogin) {
                              setBrunchHistoryOpen(true);
                            }
                            setBrunchBatchState({
                              status: res.result.needsLogin ? 'needs_login' : 'completed',
                              current: 1,
                              total: 1,
                              currentTitle: cand.title,
                              message: res.result.needsLogin
                                ? res.result.note
                                : `✅ "${cand.title}" (이미지 ${chosenImgs.length}장 포함) ${selectedPlatform === 'naver' ? '네이버 블로그' : '브런치'} 자동 입력 완료!`,
                            });
                            setSmartPublishOpen(false);
                          }}
                        >
                          🚀 선택한 글 · 이미지로 자동 출시하기
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
              {brunchHistoryOpen && Object.keys(brunchRecords).length > 0 && (
                <div className='border-b border-amber-500/20 bg-amber-500/5 px-5 py-3 text-xs'>
                  <div className='mb-2 flex items-center justify-between gap-2'>
                    <strong className='font-bold text-amber-950 dark:text-amber-100'>
                      🔗 플랫폼 발행 기록 · 바로가기 ({Object.keys(brunchRecords).length}건)
                    </strong>
                    <div className='flex items-center gap-2'>
                      <button
                        type='button'
                        className='btn btn-xs btn-outline btn-warning'
                        disabled={brunchBatchState.status === 'running'}
                        onClick={() => void handlePublishActiveNote(lastPublishPlatform)}
                      >
                        ↻ 현재 노트 덮어쓰기
                      </button>
                      <button type='button' className='btn btn-xs btn-ghost' onClick={() => setBrunchHistoryOpen(false)}>접기</button>
                    </div>
                  </div>
                  <div className='grid gap-1.5 max-h-44 overflow-y-auto'>
                    {Object.values(brunchRecords).map((rec) => {
                      const plat: PublishPlatform = rec.platform || 'brunch';
                      const platLabel = PUBLISH_PLATFORM_LABELS[plat] || plat;
                      const matchedDoc = workspace?.documents.find((d) => d.id === rec.docId);
                      const curTitle = matchedDoc?.id === activeDocument?.id ? (titleInputRef.current?.value ?? (liveTitleRef.current || matchedDoc?.title || rec.title)) : (matchedDoc?.title || rec.title);
                      const curBodyRaw = matchedDoc?.id === activeDocument?.id ? (bodyTextareaRef.current?.value ?? liveBodyRef.current ?? matchedDoc?.body ?? '') : (matchedDoc?.body || '');
                      const curBody = expandImageTokens(curBodyRaw);
                      const modified = Boolean(matchedDoc && hashNoteContent(curTitle, curBody) !== rec.bodyHash);
                      const recKey = rec.key || `${rec.docId}:${plat}`;
                      return (
                        <div key={recKey} className='flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/20 bg-base-100 px-3 py-1.5'>
                          <div className='flex items-center gap-1.5 min-w-0'>
                            <span className='badge badge-xs badge-outline shrink-0'>{platLabel}</span>
                            <button
                              type='button'
                              className='text-left font-semibold hover:underline truncate max-w-[230px]'
                              onClick={() => matchedDoc && selectBook(matchedDoc.id)}
                              title='이 노트로 이동하기'
                            >
                              {rec.title}
                            </button>
                          </div>
                          <span className='opacity-70 truncate max-w-[260px]'>
                            {modified ? '✏️ 수정됨(덮어쓰기 가능)' : '✓ 최신 동기화'} · {rec.url.replace(/^https?:\/\//, '')}
                          </span>
                          <div className='flex items-center gap-1'>
                            <button
                              type='button'
                              className='btn btn-xs btn-ghost'
                              onClick={async () => {
                                const opened = await openUrlIn3F(rec.url, rec.tabId);
                                if (!opened.ok) {
                                  setBrunchBatchState({
                                    status: 'error',
                                    current: 0,
                                    total: 1,
                                    currentTitle: rec.title,
                                    message: `바로가기 열기 실패: ${opened.error || '3F 브라우저 연결을 확인해 주세요.'}`,
                                  });
                                } else {
                                  setBrunchBatchState({
                                    status: 'completed',
                                    current: 1,
                                    total: 1,
                                    currentTitle: rec.title,
                                    message: `↗ 3F 브라우저에서 "${rec.title}" (${platLabel}) 페이지를 열었습니다.`,
                                  });
                                }
                              }}
                              title='3F 브라우저에서 이 글 바로 열기'
                            >
                              ↗ 바로가기
                            </button>
                            <button
                              type='button'
                              className='btn btn-xs btn-ghost'
                              onClick={async () => {
                                const st = await get3FBrowserStatus();
                                if (st?.activeUrl && /^https?:\/\//i.test(st.activeUrl)) {
                                  const next = saveBrunchPublishRecord({
                                    ...rec,
                                    key: recKey,
                                    platform: plat,
                                    url: st.activeUrl,
                                    tabId: st.tabId || rec.tabId,
                                    uploadedAt: new Date().toISOString(),
                                  });
                                  setBrunchRecords(next);
                                  setBrunchBatchState({ status: 'completed', current: 1, total: 1, currentTitle: rec.title, message: `🔗 "${rec.title}" 바로가기 주소가 ${st.activeUrl} 로 업데이트되었어요.` });
                                } else {
                                  setBrunchBatchState({ status: 'completed', current: 1, total: 1, currentTitle: rec.title, message: '3F 브라우저에서 해당 글 탭을 띄운 뒤 다시 눌러 주세요.' });
                                }
                              }}
                              title='현재 3F 브라우저에 열린 글 주소를 이 노트의 바로가기로 저장'
                            >
                              🔗 주소 연결
                            </button>
                            {matchedDoc && (
                              <button
                                type='button'
                                className='btn btn-xs btn-outline btn-warning'
                                onClick={async () => {
                                  setLastPublishPlatform(plat);
                                  const res = await publishCurrentNoteTo3F(
                                    plat,
                                    { id: matchedDoc.id, title: curTitle, body: curBody },
                                    { targetUrl: rec.url },
                                  );
                                  setBrunchRecords(res.records);
                                  setBrunchBatchState({
                                    status: res.result.needsLogin ? 'needs_login' : 'completed',
                                    current: 1,
                                    total: 1,
                                    currentTitle: curTitle,
                                    message: res.result.note,
                                  });
                                }}
                              >
                                ↻ 덮어쓰기
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              {recoveryPrompt && (
                <div className='flex items-center justify-between gap-3 bg-amber-500/15 border-b border-amber-500/30 px-5 py-2.5 text-xs text-amber-900 dark:text-amber-200 animate-fade-in'>
                  <div className='flex items-center gap-2'>
                    <span className='text-base'>🛡️</span>
                    <div>
                      <strong className='font-bold'>비정상 종료 자동 복구 감지:</strong>{' '}
                      <span>
                        이전 세션에서 저장되지 않고 종료된 {Math.abs(recoveryPrompt.charDiff)}글자의 원고가 발견되었습니다.
                      </span>
                    </div>
                  </div>
                  <div className='flex items-center gap-2'>
                    <button
                      type='button'
                      onClick={handleRestoreRecoveryData}
                      className='btn btn-xs btn-warning font-bold gap-1'
                      title='비정상 종료 전 작성된 원고로 복구합니다'
                    >
                      <span>🔄 즉시 복구</span>
                    </button>
                    <button
                      type='button'
                      onClick={handleDismissRecoveryPrompt}
                      className='btn btn-xs btn-ghost'
                      title='현재 원고 유지'
                    >
                      무시
                    </button>
                  </div>
                </div>
              )}

              <div className='flex shrink-0 flex-wrap items-center justify-between border-b border-black/10 px-5 py-3'>
                <div className='flex items-center gap-2'>
                  <div className='join border border-base-300'>


                    <button
                      type='button'
                      className={`join-item btn btn-xs ${viewMode === 'book' ? 'btn-primary font-bold' : 'btn-ghost'}`}
                      aria-pressed={viewMode === 'book'}
                      onClick={() => setViewMode('book')}
                    >
                      📚 책·공동집필
                    </button>
                    <button
                      type='button'
                      className={`join-item btn btn-xs ${viewMode === 'recall' ? 'btn-primary font-bold' : 'btn-ghost'}`}
                      aria-pressed={viewMode === 'recall'}
                      onClick={() => setViewMode('recall')}
                    >
                      🧠 복기
                    </button>
                    <button
                      type='button'
                      className={`join-item btn btn-xs ${viewMode === 'all-auto' ? 'btn-warning font-bold' : 'btn-ghost'}`}
                      aria-pressed={viewMode === 'all-auto'}
                      onClick={() => setViewMode('all-auto')}
                    >
                      ⚡ 올 오토
                    </button>
                  </div>
                  <button
                    type='button'
                    onClick={() => setIsBlueCloudModalOpen(true)}
                    className={`btn btn-xs gap-1 ${
                      blueCloudSession
                        ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-400/40'
                        : 'btn-ghost border border-base-300'
                    }`}
                    title='블루클라우드 공동집필 계정 로그인'
                  >
                    <span>☁️</span>
                    <span>{blueCloudSession ? `@${blueCloudSession.username}` : '블루클라우드'}</span>
                  </button>
                  {isDeveloperBlueCloudSession(blueCloudSession) && (
                    <button
                      type='button'
                      onClick={() => setIsBlueCloudModalOpen(true)}
                      className='btn btn-xs gap-1 bg-amber-500/20 text-amber-300 border border-amber-400/40 hover:bg-amber-500/30 font-bold'
                      title='개발자 전용: GitHub 최신 버전 + 인스톨러/언인스톨러 출시 (Push Now)'
                    >
                      <span>🚀</span>
                      <span>Push Now</span>
                    </button>
                  )}
                  <span className='hidden text-xs opacity-60 sm:inline'>
                    {viewMode === 'edit'
                      ? rightPanelOpen
                        ? '우측 패널에서 실시간 미리보기가 동작 중입니다.'
                        : '중앙 집중 집필 모드입니다.'
                      : viewMode === 'book'
                        ? '출판 책 형태(페이지 넘김 · 작성자 표시 · #피드백 · 공동집필) 모드입니다.'
                        : viewMode === 'all-auto'
                          ? '별도 설정 없이 1클릭 동의로 #태그·Secom 목표 기반 All-Auto AI 기억 게임을 실행합니다.'
                          : '작성된 원고의 책 레이아웃을 확인합니다.'}
                  </span>
                </div>

                <div className='flex items-center gap-1.5'>
                  <button
                    type='button'
                    onClick={handleRedo}
                    disabled={historyIndex >= history.length - 1}
                    className='btn btn-xs btn-ghost gap-1 disabled:opacity-25'
                    title='다시 실행 (Ctrl+Y / Ctrl+Shift+Z)'
                  >
                    <span>↷</span>
                    <span className='hidden md:inline'>다시 실행</span>
                    <kbd className='kbd kbd-xs opacity-70'>Ctrl+Y</kbd>
                  </button>
                </div>
                <div className='text-xs opacity-75'>완독 약 {estimatedReadingMinutes}분</div>
              </div>

              {/* Desk Main Body */}
              {viewMode === 'all-auto' ? (
                <div className='flex-1 overflow-y-auto bg-[#181512] p-5 md:p-8'>
                  <div className='max-w-4xl mx-auto space-y-4'>
                    <AllAutoRecallMinigame
                      notes={[
                        {
                          id: activeDocument.id,
                          title: titleInputRef.current?.value ?? (liveTitleRef.current || activeDocument.title || '제목 없는 노트'),
                          body: bodyTextareaRef.current?.value ?? liveBodyRef.current,
                        },
                        ...(workspace?.documents || [])
                          .filter((doc) => doc.id !== activeDocument.id)
                          .map((doc) => ({
                            id: doc.id,
                            title: doc.title || '제목 없는 노트',
                            body: doc.body,
                          })),
                      ]}
                    />
                  </div>
                </div>
              ) : viewMode === 'recall' ? (
                <RecallStudioMode
                  activeNote={{
                    id: activeDocument.id,
                    title: titleInputRef.current?.value ?? (liveTitleRef.current || activeDocument.title || '제목 없는 노트'),
                    body: bodyTextareaRef.current?.value ?? liveBodyRef.current,
                  }}
                  allNotes={(workspace?.documents || []).map((doc) => ({
                    id: doc.id,
                    title: doc.title || '제목 없는 노트',
                    body: doc.id === activeDocument.id
                      ? (bodyTextareaRef.current?.value ?? liveBodyRef.current)
                      : doc.body,
                  }))}
                  onAppendToActiveNote={(addition) => {
                    const cur = expandImageTokens(bodyTextareaRef.current?.value ?? liveBodyRef.current);
                    const nextMd = cur + addition;
                    liveBodyRef.current = nextMd;
                    setLiveBody(nextMd);
                    if (bodyTextareaRef.current) {
                      bodyTextareaRef.current.value = compactImageTokens(nextMd);
                    }
                    commitBodyChange(nextMd);
                  }}
                />
              ) : viewMode === 'book' ? (
                <CollabBookMode
                  documentId={activeDocument.id}
                  title={titleInputRef.current?.value ?? (liveTitleRef.current || activeDocument.title || '제목 없는 책')}
                  markdownBody={expandImageTokens(bodyTextareaRef.current?.value ?? liveBodyRef.current)}
                  onSyncMarkdownBack={(nextMd) => {
                    liveBodyRef.current = nextMd;
                    setLiveBody(nextMd);
                    if (bodyTextareaRef.current) {
                      bodyTextareaRef.current.value = compactImageTokens(nextMd);
                    }
                    commitBodyChange(nextMd);
                  }}
                  blueCloudSession={blueCloudSession}
                  onOpenBlueCloudLogin={() => setIsBlueCloudModalOpen(true)}
                />
              ) : viewMode === 'read' || viewMode === 'edit' ? (
                <div className='flex min-h-[500px] flex-1 flex-col'>
                  {/* Notion Top Quick Format Ribbon */}
                  <NotionTopRibbon
                    onApplyFormat={handleApplyFormat}
                                        hasSelection={!!selectedSnippet}
                    onOpenHandDrawing={() => setIsHandDrawingOpen(true)}
                    onOpenNightStar={() => setIsNightStarOpen(true)}
                    onOpenAiTutor={() => setIsAiTutorOpen(true)}
                    onOpenInAppLibrary={() => setIsInAppLibraryOpen(true)}
                    onOpenGrowthTree={() => setIsGrowthTreeOpen(true)}
                    onOpen3DForest={() => {
                      invoke<{ skills: SkillNode[] }>('growth_get_state')
                        .then((st) => setVillageSkills(st.skills))
                        .catch(() => {});
                      setIs3DForestOpen(true);
                    }}
                    zoomPercent={editorZoomPercent}
                    onChangeZoom={handleChangeZoom}
                  />

                  <div className='flex flex-1 flex-col p-5 md:p-8 relative' style={{ contain: 'layout style' }}>
                    <label className='sr-only' htmlFor='writer-title'>
                      책 제목
                    </label>
                    <input
                      id='writer-title'
                      ref={titleInputRef}
                      className='mb-4 w-full border-b border-black/10 bg-transparent pb-3 text-2xl md:text-3xl font-bold tracking-tight outline-none placeholder:opacity-40 font-sans'
                      defaultValue={activeDocument.title}
                      onChange={handleTitleInput}
                      onBlur={handleTitleBlur}
                      onCompositionStart={handleTitleCompositionStart}
                      onCompositionEnd={handleTitleCompositionEnd}
                      placeholder='책 제목을 입력하세요'
                      spellCheck={false}
                      autoComplete='off'
                      autoCorrect='off'
                      autoCapitalize='off'
                      style={{
                        imeMode: 'active',
                        caretColor: 'currentColor',
                        fontSize: `${(16 * editorZoomPercent) / 100}px`,
                      }}
                    />

                    <WriterImageStrip
                      markdownBody={liveBody}
                      onRemoveImage={(img) => {
                        const cur = expandImageTokens(bodyTextareaRef.current?.value ?? liveBodyRef.current);
                        const compactedToken = compactImageTokens(img.rawMatch);
                        const nextMd = cur
                          .replace(img.rawMatch, '')
                          .replace(compactedToken, '')
                          .replace(/\n{3,}/g, '\n\n');
                        liveBodyRef.current = nextMd;
                        setLiveBody(nextMd);
                        if (bodyTextareaRef.current) {
                          bodyTextareaRef.current.value = compactImageTokens(nextMd);
                        }
                        commitBodyChange(nextMd);
                      }}
                    />

                    <label className='sr-only' htmlFor='writer-body'>
                      책 본문
                    </label>
                    <textarea
                      id='writer-body'
                      ref={bodyTextareaRef}
                      readOnly={sharedNoteSession?.docId === activeDocument.id && sharedNoteSession.permission === 'read'}
                      className='min-h-[420px] flex-1 resize-none bg-transparent text-base md:text-lg leading-relaxed outline-none placeholder:opacity-30 font-sans'
                      defaultValue={compactImageTokens(activeDocument.body)}
                      onChange={handleBodyInput}
                      onBlur={handleBodyBlur}
                      onSelect={handleBodySelect}
                      onMouseUp={handleBodyMouseUp}
                      onKeyUp={handleBodyKeyUp}
                      onCompositionStart={handleBodyCompositionStart}
                      onCompositionEnd={handleBodyCompositionEnd}
                      onPaste={(event) => {
                        const items = Array.from(event.clipboardData?.items ?? []);
                        const imageFiles = items
                          .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
                          .map((item) => item.getAsFile())
                          .filter((file): file is File => Boolean(file));
                        const fallbackFiles = Array.from(event.clipboardData?.files ?? []).filter((file) =>
                          file.type.startsWith('image/')
                        );
                        const files = imageFiles.length > 0 ? imageFiles : fallbackFiles;
                        if (files.length === 0) return;
                        event.preventDefault();
                        const textarea = bodyTextareaRef.current;
                        if (!textarea) return;
                        void Promise.all(
                          files.map(
                            (file) =>
                              new Promise<string>((resolve) => {
                                const reader = new FileReader();
                                reader.onload = () => {
                                  const result = typeof reader.result === 'string' ? reader.result : '';
                                  if (result && isTauriAppPlatform()) {
                                    void invoke('studio_save_image_asset', {
                                      dataUrl: result,
                                      sourceKind: 'paste',
                                      preferredName: file.name || 'pasted_image',
                                    }).catch(() => {});
                                  }
                                  resolve(result ? `![${file.name || 'image'}](${result})` : '');
                                };
                                reader.onerror = () => resolve('');
                                reader.readAsDataURL(file);
                              })
                          )
                        ).then((snippets) => {
                          const valid = snippets.filter(Boolean);
                          if (valid.length === 0) return;
                          const insertText = `\n${valid.join('\n')}\n`;
                          const start = textarea.selectionStart ?? textarea.value.length;
                          const end = textarea.selectionEnd ?? textarea.value.length;
                          textarea.setRangeText(compactImageTokens(insertText), start, end, 'end');
                          textarea.dispatchEvent(new Event('input', { bubbles: true }));
                        });
                      }}
                      onDragOver={(event) => {
                        if (Array.from(event.dataTransfer?.types ?? []).includes('Files')) {
                          event.preventDefault();
                        }
                      }}
                      onDrop={(event) => {
                        const files = Array.from(event.dataTransfer?.files ?? []).filter((file) =>
                          file.type.startsWith('image/')
                        );
                        if (files.length === 0) return;
                        event.preventDefault();
                        const textarea = bodyTextareaRef.current;
                        if (!textarea) return;
                        void Promise.all(
                          files.map(
                            (file) =>
                              new Promise<string>((resolve) => {
                                const reader = new FileReader();
                                reader.onload = () => {
                                  const result = typeof reader.result === 'string' ? reader.result : '';
                                  if (result && isTauriAppPlatform()) {
                                    void invoke('studio_save_image_asset', {
                                      dataUrl: result,
                                      sourceKind: 'paste',
                                      preferredName: file.name || 'pasted_image',
                                    }).catch(() => {});
                                  }
                                  resolve(result ? `![${file.name || 'image'}](${result})` : '');
                                };
                                reader.onerror = () => resolve('');
                                reader.readAsDataURL(file);
                              })
                          )
                        ).then((snippets) => {
                          const valid = snippets.filter(Boolean);
                          if (valid.length === 0) return;
                          const insertText = `\n${valid.join('\n')}\n`;
                          const start = textarea.selectionStart ?? textarea.value.length;
                          const end = textarea.selectionEnd ?? textarea.value.length;
                          textarea.setRangeText(compactImageTokens(insertText), start, end, 'end');
                          textarea.dispatchEvent(new Event('input', { bubbles: true }));
                        });
                      }}
                      placeholder={
                        '여기에 자유롭게 글을 작성하세요. 노션처럼 텍스트를 드래그하면 볼드체(B), 형광펜(🖍️), 밑줄(U), 제목(H1/H2), 인용구 등을 바로 적용할 수 있습니다.'
                      }
                      spellCheck={false}
                      autoComplete='off'
                      autoCorrect='off'
                      autoCapitalize='off'
                      style={{
                        imeMode: 'active',
                        caretColor: 'currentColor',
                        fontSize: `${(16 * editorZoomPercent) / 100}px`,
                      }}
                    />

                    {/* Notion Floating Bubble Toolbar (Appears on text selection/drag) */}
                    <NotionFloatingToolbar
                      position={floatingToolbarPos}
                      selectedText={selectedSnippet}
                      onApplyFormat={handleApplyFormat}
                                            onClose={() => {
                        floatingToolbarOpenRef.current = false;
                        setFloatingToolbarPos(null);
                      }}
                    />

                  </div>
                </div>
              ) : (
                /* Read View with Highlighting support */
                <article className='prose prose-neutral dark:prose-invert mx-auto w-full max-w-3xl flex-1 p-6 md:p-12 overflow-y-auto'>
                  <h1 className='text-3xl font-extrabold tracking-tight'>{documentTitle}</h1>
                  {deferredContent ? (
                    <HighlightMarkdown
                      content={deferredContent}
                      onOpenWikilink={(target) => {
                        if (!workspace) return;
                        const norm = target.trim().toLowerCase();
                        const match = workspace.documents.find((d) => d.title.trim().toLowerCase() === norm);
                        if (match) {
                          installWorkspace(selectBookDocument(workspace, match.id));
                          setViewMode('read');
                        } else {
                          const createdWs = createBookDocument(workspace, target.trim());
                          const nextWs = updateBookDocument(createdWs, createdWs.activeId, { body: `# ${target.trim()}\n\n` });
                          installWorkspace(nextWs);
                          setViewMode('read');
                        }
                      }}
                    />
                  ) : (
                    <p className='opacity-60'>아직 작성된 내용이 없습니다. 집필 탭으로 이동하여 글을 시작해 보세요.</p>
                  )}
                </article>
              )}
            </div>
          ) : (
            <div className='flex min-h-0 flex-1 items-center justify-center p-8' role='status'>
              {saveState === 'error'
                ? '저장된 책 원고를 불러오지 못했습니다. 기존 초안은 보존되어 있습니다.'
                : '책 원고를 불러오는 중…'}
            </div>
          )}
        </section>

        {/* RIGHT FLOATING HANDLE (Visible when Right Panel is closed) - Clean AI Sparkle & Tool Icon */}
        {!rightPanelOpen && (
          <button
            type='button'
            onClick={toggleRightPanel}
            className='absolute right-0 top-1/2 z-30 -translate-y-1/2 rounded-l-2xl border-y border-l border-sky-400/30 bg-[#081826]/95 hover:bg-[#0c2338] px-2.5 py-4 text-sky-300 shadow-xl transition-colors hover:px-3.5 hover:text-white cursor-pointer group'
            title='AI 어시스턴트 도구함 열기 (Ctrl+])'
          >
            <div className='flex flex-col items-center gap-2'>
              <AiSparkleIcon size={18} color='#38bdf8' className='group-hover:scale-110 transition-transform' />
              <PanelRightIcon size={14} color='#94a3b8' />
            </div>
          </button>
        )}

        {/* ----------------- RIGHT SLIDING PANEL (Only Chat AI & 집필 도구함) ----------------- */}
        <aside
          className={`relative z-20 flex shrink-0 flex-col overflow-hidden border-s transition-all duration-300 ease-in-out ${
            activeTheme.wingClass
          } ${rightPanelOpen ? 'w-96 md:w-[440px] shadow-2xl' : 'w-0 border-transparent shadow-none'}`}
        >
          {rightPanelOpen && (
            <div className='flex h-full w-96 md:w-[440px] flex-col min-h-0 p-4'>
              {/* Panel Header & Tabs */}
              <div className='flex items-center justify-between border-b border-black/15 pb-3'>
                <div className='flex items-center gap-1'>
                  <div className='join border border-base-300'>
                    <button
                      type='button'
                      className={`join-item btn btn-xs ${
                        rightPanelTab === 'chat' ? 'btn-secondary font-bold' : 'btn-ghost'
                      }`}
                      onClick={() => setRightPanelTab('chat')}
                    >
                      💬 Only Chat
                    </button>
                    <button
                      type='button'
                      className={`join-item btn btn-xs ${
                        rightPanelTab === 'steno' ? 'btn-accent font-bold' : 'btn-ghost'
                      }`}
                      onClick={() => setRightPanelTab('steno')}
                    >
                      ⌨️ 속기
                    </button>
                    <button
                      type='button'
                      className={`join-item btn btn-xs ${
                        rightPanelTab === 'stats' ? 'btn-primary font-bold' : 'btn-ghost'
                      }`}
                      onClick={() => setRightPanelTab('stats')}
                    >
                      📊 통계 / 메모
                    </button>
                    <button
                      type='button'
                      className={`join-item btn btn-xs ${
                        rightPanelTab === 'preview' ? 'btn-neutral font-bold' : 'btn-ghost'
                      }`}
                      onClick={() => setRightPanelTab('preview')}
                    >
                      👁️ 미리보기
                    </button>
                  </div>
                </div>

                <button
                  type='button'
                  className='btn btn-xs btn-ghost'
                  onClick={toggleRightPanel}
                  title='우측 미닫이 패널 닫기 (Ctrl+])'
                >
                  접기 ▶
                </button>
              </div>

              {/* Tab 1: Live Markdown Preview */}
              {rightPanelTab === 'preview' ? (
                <div className='flex-1 min-h-0 overflow-y-auto py-4 pe-1'>
                  <article className='prose prose-neutral dark:prose-invert max-w-none text-sm leading-relaxed'>
                    <h2 className='text-xl font-bold tracking-tight mb-3'>
                      {documentTitle}
                    </h2>
                    {deferredContent ? (
                      <HighlightMarkdown
                      content={deferredContent}
                      onOpenWikilink={(target) => {
                        if (!workspace) return;
                        const norm = target.trim().toLowerCase();
                        const match = workspace.documents.find((d) => d.title.trim().toLowerCase() === norm);
                        if (match) {
                          installWorkspace(selectBookDocument(workspace, match.id));
                          setViewMode('read');
                        } else {
                          const createdWs = createBookDocument(workspace, target.trim());
                          const nextWs = updateBookDocument(createdWs, createdWs.activeId, { body: `# ${target.trim()}\n\n` });
                          installWorkspace(nextWs);
                          setViewMode('read');
                        }
                      }}
                    />
                    ) : (
                      <p className='text-xs opacity-50 italic'>
                        본문에 마크다운을 입력하면 이 패널에 실시간으로 서식이 반영되어 표시됩니다.
                      </p>
                    )}
                  </article>
                </div>
              ) : rightPanelTab === 'stats' ? (
                /* Tab 2: Statistics & Scratchpad */
                <div className='flex-1 min-h-0 flex flex-col gap-4 overflow-y-auto py-3 pe-1'>
                  {/* Detailed Metric Cards */}
                  <div className='grid grid-cols-2 gap-2 text-xs'>



                    <div className='rounded-xl border border-base-300/40 bg-base-100/50 p-3'>
                      <div className='opacity-60'>예상 완독 시간</div>
                      <div className='mt-1 text-sm font-semibold'>
                        약 {estimatedReadingMinutes}분
                      </div>
                    </div>
                  </div>

                  {/* Storage Info */}
                  <div className='rounded-xl border border-base-300/40 bg-base-100/40 p-3 text-xs'>
                    <div className='font-semibold mb-1'>저장 상태</div>
                    <p className='opacity-70 truncate'>
                      경로: {activeDocument?.filePath || '인앱 로컬 데이터베이스 (IndexedDB)'}
                    </p>
                  </div>

                  {/* Quick Idea Scratchpad */}
                  <div className='flex flex-1 min-h-[160px] flex-col rounded-xl border border-base-300/40 bg-base-100/40 p-3'>
                    <div className='flex items-center justify-between text-xs font-semibold mb-1'>
                      <span>💡 빠른 아이디어 메모장</span>
                      <span className='text-[10px] opacity-50'>자동 보존</span>
                    </div>
                    <textarea
                      className='flex-1 resize-none bg-transparent text-xs leading-normal outline-none placeholder:opacity-40'
                      placeholder='집필 중 떠오른 영감이나 메모를 자유롭게 적어 두세요.'
                      value={scratchpad}
                      onChange={(e) => handleScratchpadChange(e.target.value)}
                    />
                  </div>
                </div>
              ) : rightPanelTab === 'steno' ? (
                /* Tab 3: Plover Steno Companion */
                <StenoPanel
                  wordCount={wordCount}
                  charCountWithSpaces={charCountWithSpaces}
                  onInsertText={(text) => {
                    if (!activeDocument) return;
                    const currentVal = expandImageTokens(bodyTextareaRef.current?.value ?? liveBodyRef.current);
                    const nextVal =
                      currentVal + (currentVal.endsWith(' ') ? '' : ' ') + text;
                    if (bodyTextareaRef.current) {
                      bodyTextareaRef.current.value = compactImageTokens(nextVal);
                      bodyTextareaRef.current.focus();
                    }
                    liveBodyRef.current = nextVal;
                    setLiveBody(nextVal);
                    commitBodyChange(nextVal);
                  }}
                />
              ) : (
                /* Tab 4: Only Chat Mini Panel */
                <div className='flex-1 min-h-0 flex flex-col'>
                  <OnlyChatMiniPanel
                    manuscriptTitle={documentTitle}
                    manuscriptBody={deferredContent}
                    onApplyRevision={handleApplyAiRevision}
                    onClose={() => setRightPanelTab('preview')}
                  />
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      <AppShareModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        documentId={activeDocument?.id}
        documentTitle={titleInputRef.current?.value ?? (liveTitleRef.current || activeDocument?.title || '새 책')}
        documentBody={bodyTextareaRef.current?.value ?? liveBodyRef.current}
        workspace={workspace}
        onWorkspaceUpdated={installWorkspace}
        onSharedNoteJoined={({ shareCode, permission, title, markdown, owner }) => {
          if (!workspace) return;
          const existingActive = activeDocument && activeDocument.title === title && activeDocument.body === markdown;
          if (existingActive) {
            setSharedNoteSession({ shareCode, permission, owner, docId: activeDocument.id });
            return;
          }
          const createdWs = createBookDocument(workspace, title);
          const nextWs = updateBookDocument(createdWs, createdWs.activeId, { body: markdown });
          installWorkspace(nextWs);
          setSharedNoteSession({ shareCode, permission, owner, docId: nextWs.activeId });
          setViewMode('read');
        }}
      />

      <BlueCloudLoginModal
        isOpen={isBlueCloudModalOpen}
        onClose={() => setIsBlueCloudModalOpen(false)}
        session={blueCloudSession}
        onSessionChange={setBlueCloudSession}
      />

      {/* Google Drive Cloud Synchronization Modal */}
      <GoogleDriveSyncModal
        isOpen={isDriveModalOpen}
        onClose={() => setIsDriveModalOpen(false)}
        workspace={workspace}
        onWorkspaceSynced={(merged) => {
          installWorkspace(merged);
          setDriveSyncState((prev) => ({
            ...prev,
            lastSyncedAt: new Date().toLocaleTimeString(),
          }));
        }}
      />

      {/* Global Settings Dialog (Ctrl + ,) */}
      {settingsError && <p role='alert'>{settingsError}</p>}
      {isSettingsDialogOpen && settings.globalViewSettings && <SettingsDialog bookKey='' />}

      {/* Night Star Pitch-Black Focus Mode */}
      {isNightStarOpen && activeDocument && (
        <NightStarEditor
          title={titleInputRef.current?.value ?? (liveTitleRef.current || activeDocument.title)}
          body={compactImageTokens(liveBodyRef.current)}
          onChangeBody={(nextMd) => {
            const expanded = expandImageTokens(nextMd);
            liveBodyRef.current = expanded;
            setLiveBody(expanded);
            if (bodyTextareaRef.current) {
              bodyTextareaRef.current.value = compactImageTokens(expanded);
            }
            commitBodyChange(expanded);
          }}
          onExit={() => setIsNightStarOpen(false)}
        />
      )}

      {/* + Hand Drawing Canvas Modal */}
      <HandDrawingModal
        isOpen={isHandDrawingOpen}
        onClose={() => setIsHandDrawingOpen(false)}
        onInsertDrawing={(markdownImage) => {
          const textarea = bodyTextareaRef.current;
          if (textarea) {
            const start = textarea.selectionStart ?? textarea.value.length;
            const end = textarea.selectionEnd ?? textarea.value.length;
            textarea.setRangeText(compactImageTokens(markdownImage), start, end, 'end');
            textarea.dispatchEvent(new Event('input', { bubbles: true }));
          } else {
            const cur = expandImageTokens(liveBodyRef.current || '');
            const nextMd = cur + expandImageTokens(markdownImage);
            liveBodyRef.current = nextMd;
            setLiveBody(nextMd);
            commitBodyChange(nextMd);
          }
        }}
      />

      {/* AI Tutor / Teacher & YouTube DB Drawer */}
      <AiTutorDrawer
        isOpen={isAiTutorOpen}
        onClose={() => setIsAiTutorOpen(false)}
        onExportAsBook={(bookTitle, markdown) => {
          if (!workspace) return;
          const createdWs = createBookDocument(workspace, bookTitle);
          const nextWs = updateBookDocument(createdWs, createdWs.activeId, { body: markdown });
          installWorkspace(nextWs);
          setViewMode('book');
        }}
      />

      {/* In-App Integrated Library (서재) Modal */}
      {isInAppLibraryOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
          <div className="w-full max-w-3xl max-h-[80vh] flex flex-col rounded-2xl border border-base-300 bg-base-100 p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">📚 앱 내 통합 서재</h2>
                <p className="text-xs opacity-60">외부 화면으로 이탈하지 않고 내가 작성한 글과 책을 바로 열어봅니다.</p>
              </div>
              <button type="button" className="btn btn-xs btn-ghost" onClick={() => setIsInAppLibraryOpen(false)}>
                ✕ 닫기
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 overflow-y-auto pr-1">
              {(workspace?.documents ?? []).map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => {
                    if (!workspace) return;
                    installWorkspace(selectBookDocument(workspace, doc.id));
                    setIsInAppLibraryOpen(false);
                    setViewMode('book');
                  }}
                  className={`rounded-xl border p-3 text-left transition-all cursor-pointer hover:border-primary ${
                    doc.id === activeDocument?.id ? 'border-primary bg-primary/10' : 'border-base-300'
                  }`}
                >
                  <div className="text-sm font-bold truncate">{doc.title || '제목 없는 글'}</div>
                  <div className="mt-1 text-xs opacity-65 line-clamp-2">
                    {(doc.body || '').replace(/\s+/g, ' ').slice(0, 110) || '빈 문서'}
                  </div>
                  <div className="mt-2 text-[10px] opacity-50">{(doc.body || '').length}자</div>
                </button>
              ))}
              <WriterReaderBooksList
                onOpenBook={(bookHash) => {
                  setIsInAppLibraryOpen(false);
                  navigateToReader(router, [bookHash]);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* 10,000-Hour Skill Tree, Selah, Notion Filter, & Evolutionary Researchers */}
      <GrowthSkillTreeDrawer
        isOpen={isGrowthTreeOpen}
        onClose={() => setIsGrowthTreeOpen(false)}
        currentText={bodyTextareaRef.current?.value ?? liveBodyRef.current}
        documents={(workspace?.documents ?? []).map((d) => ({
          id: d.id,
          title: d.title,
          body: d.body,
          updatedAt: d.updatedAt,
        }))}
        onJumpToDocument={(docId) => {
          if (!workspace) return;
          installWorkspace(selectBookDocument(workspace, docId));
          setViewMode('read');
        }}
        onOpen3DForest={(skills) => {
          setVillageSkills(skills);
          setIsGrowthTreeOpen(false);
          setIs3DForestOpen(true);
        }}
      />

      {/* 3D Forest & Village Classroom Scene */}
      <ForestVillage3DModal
        isOpen={is3DForestOpen}
        onClose={() => setIs3DForestOpen(false)}
        skills={villageSkills}
      />

      {/* First-run Onboarding & AI Auto-Setup Guide */}
      <AppOnboardingModal
        isOpen={isOnboardingOpen}
        onClose={() => setIsOnboardingOpen(false)}
        onOpenAiPanel={() => {
          setRightPanelTab('chat');
          setRightPanelOpen(true);
          persistLayout({ rightPanelOpen: true, rightPanelTab: 'chat' });
        }}
      />

      {/* Safe Publishing & Service Integration Studio */}
      <PublishStudioModal
        isOpen={publishStudioOpen}
        onClose={() => setPublishStudioOpen(false)}
        doc={{
          id: activeDocument?.id || 'active',
          title: titleInputRef.current?.value ?? (liveTitleRef.current || documentTitle || '무제'),
          body: expandImageTokens(bodyTextareaRef.current?.value ?? liveBodyRef.current ?? ''),
        }}
      />

      {/* Floating Auto-Update Badge (Bottom-Right, only visible when update is available) */}
      <UpdateFloatingBadge />
    </main>
  );
}
