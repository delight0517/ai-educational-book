'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslation } from '@/hooks/useTranslation';
import { loadBookWorkspace } from '@/services/bookDocuments';
import {
  addKnowledgeLink, applyKnowledgeProfile, captureKnowledgeCard, deleteKnowledgeCard,
  distillKnowledgeCard, exportKnowledgeDraft, isNativeKnowledgeVaultAvailable,
  loadNativeKnowledgeWorkspace, migrateLegacyNavigatorState, saveKnowledgeDraft,
  suggestLocalKnowledgeLinks, updateKnowledgeCard, type CodeStage, type KnowledgeWorkspace,
  type LegacyNavigatorSnapshot, type ParaBucket, type WorkflowProfile,
} from '@/services/aiebKnowledge';
import {
  checkOnlyChatServiceStatus,
  requestManuscriptFeedbackStream,
} from '@/services/chat/onlyChatService';
import styles from './ThoughtNavigator.module.css';

type Thought = {
  id: string;
  title: string;
  body: string;
  tags: string[];
  source: string;
  createdAt: string;
  bucket?: ParaBucket;
  stage?: CodeStage;
  distilledSummaries?: string[];
  sourceUri?: string;
  sourceLocator?: string;
};

type Connection = {
  id: string;
  fromId: string;
  toId: string;
  reason: string;
  bridge: string;
  kind: 'sample' | 'manual' | 'ai' | 'local';
};

type ThoughtState = {
  thoughts: Thought[];
  connections: Connection[];
  draftIds: string[];
  draftText: string;
};

type AISuggestion = {
  targetId: string;
  reason: string;
  bridge: string;
  origin?: 'local' | 'ai';
};

type RelatedThought = {
  thought: Thought;
  connection?: Connection;
  sharedTags: string[];
  sharedWords: string[];
};

const STORAGE_KEY = 'aieb.thought-navigator.v1';
const MIGRATION_KEY = 'aieb.thought-navigator.rust-migration.v1';
const PARA_BUCKETS: ParaBucket[] = ['Projects', 'Areas', 'Resources', 'Archives'];
const EMPTY_STATE: ThoughtState = { thoughts: [], connections: [], draftIds: [], draftText: '' };
const MODULE_LABELS: Record<string, string> = {
  capture: 'Capture',
  organize: 'PARA organization',
  distill: 'Progressive summaries',
  express: 'Writing and export',
  'knowledge-graph': 'Idea graph',
  'ai-link-suggestions': 'Assistant link suggestions',
};

const SAMPLE_THOUGHTS: Thought[] = [
  {
    id: 'sample-question',
    title: '질문',
    body: '관찰을 기록하면 전에는 지나쳤던 작은 변화가 질문이 된다.',
    tags: ['관찰', '탐구'],
    source: 'sample',
    createdAt: '2026-12-02T00:00:00.000Z',
  },
  {
    id: 'sample-observation',
    title: '관찰 노트',
    body: '무엇이 달라졌는지 적어 두면 아이디어가 시작된 순간을 다시 찾을 수 있다.',
    tags: ['관찰', '배움'],
    source: 'sample',
    createdAt: '2026-12-02T00:00:00.000Z',
  },
  {
    id: 'sample-connection',
    title: '연결',
    body: '서로 떨어진 생각 사이에서 겹치는 실마리를 찾으면 새로운 관점이 열린다.',
    tags: ['생각', '글쓰기'],
    source: 'sample',
    createdAt: '2026-12-02T00:00:00.000Z',
  },
  {
    id: 'sample-memory',
    title: '기억의 재구성',
    body: '기억은 조각을 다시 꺼내어 배열할 때 지금의 관점과 만나 새 의미를 만든다.',
    tags: ['배움', '재구성'],
    source: 'sample',
    createdAt: '2026-12-02T00:00:00.000Z',
  },
  {
    id: 'sample-sentence',
    title: '문장 조각',
    body: '짧은 기록의 순서를 바꾸어 보면 문단이 향할 방향이 달라진다.',
    tags: ['글쓰기', '재구성'],
    source: 'sample',
    createdAt: '2026-12-02T00:00:00.000Z',
  },
];

const INITIAL_STATE: ThoughtState = {
  thoughts: SAMPLE_THOUGHTS,
  connections: [
    {
      id: 'sample-link-question-observation',
      fromId: 'sample-question',
      toId: 'sample-observation',
      reason: '관찰에서 질문이 시작됩니다.',
      bridge: '먼저 눈에 들어온 작은 변화부터 살펴보자.',
      kind: 'sample',
    },
    {
      id: 'sample-link-connection-sentence',
      fromId: 'sample-connection',
      toId: 'sample-sentence',
      reason: '생각의 연결을 문장 순서로 실험할 수 있습니다.',
      bridge: '이 두 조각 사이에 어떤 문장이 다리가 될까?',
      kind: 'sample',
    },
    {
      id: 'sample-link-memory-sentence',
      fromId: 'sample-memory',
      toId: 'sample-sentence',
      reason: '다시 배열한다는 공통점이 있습니다.',
      bridge: '기억의 순서를 바꾸는 일은 문장의 순서를 바꾸는 일과 닮았다.',
      kind: 'sample',
    },
  ],
  draftIds: [],
  draftText: '',
};

function makeId(prefix: string) {
  const randomId = globalThis.crypto?.randomUUID?.();
  return prefix + '-' + (randomId || Date.now().toString(36) + Math.random().toString(36).slice(2, 9));
}

function isThought(value: unknown): value is Thought {
  if (!value || typeof value !== 'object') return false;
  const thought = value as Partial<Thought>;
  return (
    typeof thought.id === 'string' &&
    typeof thought.title === 'string' &&
    typeof thought.body === 'string' &&
    Array.isArray(thought.tags) &&
    thought.tags.every((tag) => typeof tag === 'string') &&
    typeof thought.source === 'string' &&
    typeof thought.createdAt === 'string'
  );
}

function readStoredState(): ThoughtState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ThoughtState>;
    if (!Array.isArray(parsed.thoughts) || !Array.isArray(parsed.connections)) return null;

    const thoughts = parsed.thoughts.filter(isThought);
    const connections = parsed.connections.filter((value): value is Connection => {
      if (!value || typeof value !== 'object') return false;
      const connection = value as Partial<Connection>;
      return (
        typeof connection.id === 'string' &&
        typeof connection.fromId === 'string' &&
        typeof connection.toId === 'string' &&
        typeof connection.reason === 'string' &&
        typeof connection.bridge === 'string' &&
        (connection.kind === 'sample' || connection.kind === 'manual' || connection.kind === 'ai' || connection.kind === 'local')
      );
    });

    return {
      thoughts,
      connections,
      draftIds: Array.isArray(parsed.draftIds)
        ? parsed.draftIds.filter((id): id is string => typeof id === 'string')
        : [],
      draftText: typeof parsed.draftText === 'string' ? parsed.draftText : '',
    };
  } catch {
    return null;
  }
}

function mapKnowledgeCard(card: KnowledgeWorkspace['cards'][number]): Thought {
  return {
    id: card.id, title: card.title, body: card.body, tags: [...card.keywords],
    source: card.source.label, sourceUri: card.source.uri ?? undefined,
    sourceLocator: card.source.locator ?? undefined,
    createdAt: new Date(card.createdAtMs).toISOString(), bucket: card.bucket,
    stage: card.stage, distilledSummaries: [...card.distilledSummaries],
  };
}

function mapKnowledgeWorkspace(workspace: KnowledgeWorkspace): ThoughtState {
  return {
    thoughts: workspace.cards.map(mapKnowledgeCard),
    connections: workspace.links.map((link) => ({
      id: link.id, fromId: link.fromId, toId: link.toId, reason: link.reason,
      bridge: link.bridge, kind: link.origin,
    })),
    draftIds: [...workspace.draft.cardIds], draftText: workspace.draft.text,
  };
}

function toLegacySnapshot(state: ThoughtState): LegacyNavigatorSnapshot {
  return {
    thoughts: state.thoughts.map((thought) => ({
      id: thought.id, title: thought.title, body: thought.body, tags: thought.tags,
      source: thought.source, createdAtMs: Date.parse(thought.createdAt) || 0,
    })),
    connections: state.connections.map((connection) => ({
      fromId: connection.fromId, toId: connection.toId, reason: connection.reason,
      bridge: connection.bridge, kind: connection.kind,
    })),
    draftIds: [...state.draftIds], draftText: state.draftText,
  };
}

function hasLegacyUserData(state: ThoughtState): boolean {
  return state.thoughts.some((thought) => thought.source !== 'sample') ||
    state.draftIds.length > 0 || !!state.draftText.trim();
}

function parseAISuggestions(
  text: string,
  focusId: string,
  availableThoughts: Thought[],
): AISuggestion[] {
  const fence = String.fromCharCode(96).repeat(3);
  const cleaned = text.split(fence).join('').trim().replace(/^json\s*/i, '');
  let payload: unknown;

  try {
    payload = JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace < 0 || lastBrace <= firstBrace) return [];
    try {
      payload = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    } catch {
      return [];
    }
  }

  const items =
    Array.isArray(payload) ? payload : (payload as { connections?: unknown })?.connections;
  if (!Array.isArray(items)) return [];

  const availableIds = new Set(availableThoughts.map((thought) => thought.id));
  const seen = new Set<string>();
  return items
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      targetId: typeof item['targetId'] === 'string' ? item['targetId'] : '',
      reason: typeof item['reason'] === 'string' ? item['reason'] : '',
      bridge: typeof item['bridge'] === 'string' ? item['bridge'] : '',
    }))
    .filter((item) => {
      if (!item.targetId || item.targetId === focusId || !availableIds.has(item.targetId)) return false;
      if (seen.has(item.targetId)) return false;
      seen.add(item.targetId);
      return true;
    })
    .slice(0, 3);
}

function getConnection(
  connections: Connection[],
  fromId: string,
  toId: string,
): Connection | undefined {
  return connections.find(
    (connection) =>
      (connection.fromId === fromId && connection.toId === toId) ||
      (connection.fromId === toId && connection.toId === fromId),
  );
}

function sharedTags(first: Thought, second: Thought) {
  const secondTags = new Set(second.tags.map((tag) => tag.toLocaleLowerCase()));
  return first.tags.filter((tag) => secondTags.has(tag.toLocaleLowerCase()));
}

const COMMON_WORDS = new Set([
  '그리고', '하지만', '그래서', '때문에', '있는', '있다', '없다', '것이', '것을', '것은', '것에',
  '으로', '에서', '이다', '하는', '했다', '한다', '수도', 'the', 'this', 'that', 'with', 'from',
  'into', 'will', 'have', 'are', 'you', 'your', 'and', 'for', 'not', 'but', 'can',
]);

function sharedWords(first: Thought, second: Thought) {
  const terms = (first.title + ' ' + first.body).match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  const otherTerms = new Set(
    ((second.title + ' ' + second.body).match(/[\p{L}\p{N}]{2,}/gu) ?? []).map((term) =>
      term.toLocaleLowerCase(),
    ),
  );
  return [...new Set(terms.map((term) => term.toLocaleLowerCase()))]
    .filter((term) => otherTerms.has(term) && !COMMON_WORDS.has(term))
    .slice(0, 3);
}

function getDraftText(thoughts: Thought[], ids: string[]) {
  return ids
    .map((id) => thoughts.find((thought) => thought.id === id))
    .filter((thought): thought is Thought => !!thought)
    .map((thought) => thought.title + '\n' + thought.body)
    .join('\n\n');
}

function BrainIcon() {
  return (
    <svg viewBox='0 0 24 24' aria-hidden='true'>
      <path d='M9.2 4.1a3.3 3.3 0 0 0-5.1 2.7c0 .5.1 1 .3 1.4a3.4 3.4 0 0 0 .6 6.5 3.2 3.2 0 0 0 4.2 4.3V4.1Zm5.6 0a3.3 3.3 0 0 1 5.1 2.7c0 .5-.1 1-.3 1.4a3.4 3.4 0 0 1-.6 6.5 3.2 3.2 0 0 1-4.2 4.3V4.1Z' />
      <path d='M9.2 8.4c1.1 0 1.8.6 1.8 1.7M14.8 8.4c-1.1 0-1.8.6-1.8 1.7M9.2 14.2c1.1 0 1.8-.6 1.8-1.7m3.8 1.7c-1.1 0-1.8-.6-1.8-1.7M12 3v18' />
      <circle cx='4.1' cy='4.2' r='.7' />
      <circle cx='19.9' cy='4.2' r='.7' />
    </svg>
  );
}

function SparkIcon() {
  return (
    <svg viewBox='0 0 24 24' aria-hidden='true'>
      <path d='m12 2 1.6 6.2L20 10l-6.4 1.8L12 18l-1.7-6.2L4 10l6.3-1.8L12 2Zm7 12 .8 2.3L22 17l-2.2.7L19 20l-.8-2.3L16 17l2.2-.7L19 14Z' />
      <path d='m5 15 .6 1.8L7.5 17l-1.9.6L5 19.5l-.6-1.9-1.9-.6 1.9-.2L5 15Z' />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox='0 0 24 24' aria-hidden='true'>
      <path d='m6 6 12 12M18 6 6 18' />
    </svg>
  );
}

function ThoughtNavigator() {
  const pathname = usePathname();
  const isWriter = pathname?.startsWith('/writer') ?? false;
  const _ = useTranslation();

  const [open, setOpen] = useState(false);
  const [model, setModel] = useState<ThoughtState>(INITIAL_STATE);
  const modelRef = useRef(model);
  modelRef.current = model;
  const [nativeMode, setNativeMode] = useState(false);
  const [nativeWorkspace, setNativeWorkspace] = useState<KnowledgeWorkspace | null>(null);
  const nativeWorkspaceRef = useRef<KnowledgeWorkspace | null>(null);
  const nativeMutationQueue = useRef<Promise<void>>(Promise.resolve());
  const initializationRef = useRef<Promise<{
    native: boolean; workspace: KnowledgeWorkspace | null; state: ThoughtState;
  }> | null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const [activeId, setActiveId] = useState(SAMPLE_THOUGHTS[0]?.id ?? '');
  const [trail, setTrail] = useState<string[]>([SAMPLE_THOUGHTS[0]?.id ?? '']);
  const [addThoughtOpen, setAddThoughtOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [newTags, setNewTags] = useState('');
  const [newSource, setNewSource] = useState(_('Direct note'));
  const [newSourceUri, setNewSourceUri] = useState('');
  const [newBucket, setNewBucket] = useState<ParaBucket>('Resources');
  const [distillText, setDistillText] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [stageFilter, setStageFilter] = useState<CodeStage | null>(null);
  const [query, setQuery] = useState('');
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [aiStatus, setAiStatus] = useState<{ connected: boolean; serviceName: string } | null>(
    null,
  );
  const [aiBusy, setAiBusy] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<AISuggestion[]>([]);
  const [aiNarrative, setAiNarrative] = useState('');
  const [aiError, setAiError] = useState('');
  const [copyNotice, setCopyNotice] = useState('');
  const [importNotice, setImportNotice] = useState('');
  const [connectTargetId, setConnectTargetId] = useState('');

  const active = model.thoughts.find((thought) => thought.id === activeId) ?? model.thoughts[0] ?? null;
  const assistantStatusAllowed =
    !nativeMode ||
    (nativeWorkspace?.profile.linkProvider === 'connected_assistant' && featureEnabled('ai-link-suggestions'));

  useEffect(() => {
    if (!isWriter || storageReady) return;
    let cancelled = false;
    const initialize = async () => {
      const native = isNativeKnowledgeVaultAvailable();
      if (!native) return { native: false, workspace: null, state: readStoredState() ?? INITIAL_STATE };
      const loaded = await loadNativeKnowledgeWorkspace();
      if (!loaded) throw new Error(_('The Rust knowledge vault is not ready.'));
      let workspace = loaded;
      const legacy = readStoredState();
      if (legacy && hasLegacyUserData(legacy) && !window.localStorage.getItem(MIGRATION_KEY)) {
        workspace = await migrateLegacyNavigatorState(
          workspace.generation, MIGRATION_KEY, toLegacySnapshot(legacy),
        );
        window.localStorage.setItem(MIGRATION_KEY, 'completed');
      }
      return { native: true, workspace, state: mapKnowledgeWorkspace(workspace) };
    };
    initializationRef.current ??= initialize();
    void initializationRef.current.then((result) => {
      if (cancelled) return;
      setNativeMode(result.native);
      nativeWorkspaceRef.current = result.workspace;
      setNativeWorkspace(result.workspace);
      setModel(result.state);
      setActiveId(result.state.thoughts[0]?.id ?? '');
      setTrail(result.state.thoughts[0] ? [result.state.thoughts[0].id] : []);
      setStorageReady(true);
    }).catch((error: unknown) => {
      if (cancelled) return;
      const native = isNativeKnowledgeVaultAvailable();
      setNativeMode(native);
      setCopyNotice(error instanceof Error ? error.message : _('Could not load the knowledge vault.'));
      setModel(native ? EMPTY_STATE : readStoredState() ?? INITIAL_STATE);
      setStorageReady(true);
    });
    return () => { cancelled = true; };
  }, [isWriter, storageReady, _]);

  useEffect(() => {
    if (!isWriter || !storageReady || nativeMode) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(model));
    } catch {
      setCopyNotice(_('Could not save thoughts on this device.'));
    }
  }, [isWriter, model, storageReady, nativeMode, _]);

  useEffect(() => {
    if (!isWriter || !storageReady) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(model));
    } catch {
      setCopyNotice(_('Could not save thoughts on this device.'));
    }
  }, [isWriter, model, storageReady, _]);

  const commitNative = async (
    mutate: (workspace: KnowledgeWorkspace) => Promise<KnowledgeWorkspace>,
  ): Promise<KnowledgeWorkspace | null> => {
    if (!nativeMode) return null;
    const scheduled = nativeMutationQueue.current.then(async () => {
      let current = nativeWorkspaceRef.current;
      if (!current) throw new Error(_('The Rust knowledge vault is not ready.'));
      const latest = modelRef.current;
      const draft = { cardIds: [...latest.draftIds], text: latest.draftText };
      const changed =
        current.draft.text !== draft.text ||
        current.draft.cardIds.length !== draft.cardIds.length ||
        current.draft.cardIds.some((id, index) => id !== draft.cardIds[index]);
      if (changed) current = await saveKnowledgeDraft(current.generation, draft);
      const updated = await mutate(current);
      nativeWorkspaceRef.current = updated;
      setNativeWorkspace(updated);
      setModel(mapKnowledgeWorkspace(updated));
      return updated;
    });
    nativeMutationQueue.current = scheduled.then(() => undefined, () => undefined);
    try {
      return await scheduled;
    } catch (error) {
      const message = error instanceof Error ? error.message : _('Could not save this change.');
      setCopyNotice(message);
      if (message.includes('STALE_GENERATION')) {
        try {
          const latest = await loadNativeKnowledgeWorkspace();
          if (!latest) throw new Error(_('The Rust knowledge vault is not ready.'));
          nativeWorkspaceRef.current = latest;
          setNativeWorkspace(latest);
          setModel(mapKnowledgeWorkspace(latest));
        } catch {
          // Keep the visible error and preserve the current source state.
        }
      }
      return null;
    }
  };

  function featureEnabled(id: string): boolean {
    return nativeWorkspace?.profile.modules.find((module) => module.id === id)?.enabled ?? true;
  }

  useEffect(() => {
    if (!isWriter || !storageReady || !nativeMode || !nativeWorkspaceRef.current) return;
    const current = nativeWorkspaceRef.current.draft;
    const changed =
      current.text !== model.draftText ||
      current.cardIds.length !== model.draftIds.length ||
      current.cardIds.some((id, index) => id !== model.draftIds[index]);
    if (!changed) return;
    const timer = window.setTimeout(() => {
      void commitNative(async (workspace) => workspace);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [isWriter, storageReady, nativeMode, model.draftIds, model.draftText, nativeWorkspace?.generation, commitNative]);

  useEffect(() => {
    if (!isWriter) setOpen(false);
  }, [isWriter]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setAiStatus(null);
    if (assistantStatusAllowed) {
      void checkOnlyChatServiceStatus().then((status) => {
        if (!cancelled) setAiStatus({ connected: status.connected, serviceName: status.serviceName });
      });
    } else {
      setAiStatus(null);
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setAddThoughtOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, assistantStatusAllowed]);

  useEffect(() => {
    if (!model.thoughts.length) {
      setActiveId('');
      setTrail([]);
      return;
    }
    const firstThought = model.thoughts[0];
    if (!model.thoughts.some((thought) => thought.id === activeId) && firstThought) {
      setActiveId(firstThought.id);
      setTrail([firstThought.id]);
    }
  }, [activeId, model.thoughts]);

  const graphThoughts = useMemo(() => {
    const matches = model.thoughts.filter((thought) => {
      if (stageFilter) {
        const effective = stageFilter === 'express'
          ? (model.draftIds.includes(thought.id) ? 'express' : null)
          : (thought.stage ?? 'capture');
        if (effective !== stageFilter) return false;
      }
      const needle = query.trim().toLocaleLowerCase();
      if (!needle) return true;
      return (
        thought.title.toLocaleLowerCase().includes(needle) ||
        thought.body.toLocaleLowerCase().includes(needle) ||
        thought.tags.some((tag) => tag.toLocaleLowerCase().includes(needle))
      );
    });
    if (active && !matches.some((thought) => thought.id === active.id)) matches.unshift(active);
    return matches.slice(0, 20);
  }, [active, model.draftIds, model.thoughts, query, stageFilter]);

  const relatedThoughts = useMemo<RelatedThought[]>(() => {
    if (!active) return [];
    return model.thoughts
      .filter((thought) => thought.id !== active.id)
      .map((thought) => ({
        thought,
        connection: getConnection(model.connections, active.id, thought.id),
        sharedTags: sharedTags(active, thought),
        sharedWords: sharedWords(active, thought),
      }))
      .filter((entry) => entry.connection || entry.sharedTags.length > 0 || entry.sharedWords.length > 0)
      .sort((a, b) => Number(!!b.connection) - Number(!!a.connection) || Number(b.sharedTags.length > 0) - Number(a.sharedTags.length > 0))
      .slice(0, 8);
  }, [active, model.connections, model.thoughts]);

  const visibleTrail = trail
    .map((id) => model.thoughts.find((thought) => thought.id === id))
    .filter((thought): thought is Thought => !!thought);

  const navigateTo = (id: string) => {
    setActiveId(id);
    setAiSuggestions([]);
    setAiNarrative('');
    setAiError('');
    setTrail((current) => (current[current.length - 1] === id ? current : [...current, id].slice(-8)));
  };

  const saveConnection = async (
    targetId: string,
    reason: string,
    bridge: string,
    kind: Connection['kind'],
  ) => {
    if (!active || targetId === active.id) return;
    if (nativeMode) {
      const origin = kind === 'ai' ? 'ai' : kind === 'local' ? 'local' : 'manual';
      await commitNative((workspace) =>
        addKnowledgeLink(workspace.generation, {
          fromId: active.id, toId: targetId, reason, bridge, origin,
        }),
      );
      return;
    }
    const connection: Connection = {
      id: makeId('connection'), fromId: active.id, toId: targetId, reason, bridge, kind,
    };
    setModel((current) => ({
      ...current,
      connections: [
        ...current.connections.filter((item) =>
          !(
            (item.fromId === active.id && item.toId === targetId) ||
            (item.fromId === targetId && item.toId === active.id)
          ),
        ),
        connection,
      ],
    }));
  };

  const handleAddThought = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = newTitle.trim();
    const body = newBody.trim();
    if (!title || !body) return;
    const tags = newTags.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0, 8);
    let createdId = '';
    if (nativeMode) {
      const before = new Set(nativeWorkspaceRef.current?.cards.map((card) => card.id) ?? []);
      const updated = await commitNative((workspace) =>
        captureKnowledgeCard(workspace.generation, {
          title,
          bucket: newBucket,
          source: {
            label: newSource.trim() || _('Direct note'),
            uri: newSourceUri.trim() || null,
            locator: null,
          },
          body,
          keywords: tags,
        }),
      );
      const created = updated?.cards.find((card) => !before.has(card.id));
      if (!created) return;
      createdId = created.id;
    } else {
      const thought: Thought = {
        id: makeId('thought'), title, body, tags,
        source: newSource.trim() || _('Direct note'),
        sourceUri: newSourceUri.trim() || undefined,
        createdAt: new Date().toISOString(),
        bucket: newBucket, stage: 'capture', distilledSummaries: [],
      };
      setModel((current) => ({ ...current, thoughts: [thought, ...current.thoughts] }));
      createdId = thought.id;
    }
    setNewTitle('');
    setNewBody('');
    setNewTags('');
    setNewSource(_('Direct note'));
    setNewSourceUri('');
    setNewBucket('Resources');
    setAddThoughtOpen(false);
    navigateTo(createdId);
  };

  const handleImportCurrentBook = async () => {
    setImportNotice('');
    try {
      const workspace = await loadBookWorkspace();
      const document =
        workspace.documents.find((item) => item.id === workspace.activeId) ?? workspace.documents[0];
      if (!document?.body.trim()) {
        setImportNotice(_('The current book has no saved text to import yet.'));
        return;
      }
      const pieces = document.body
        .split(/\n+/)
        .flatMap((paragraph) => paragraph.match(/[^.!?。！？]+[.!?。！？]?/g) ?? [paragraph])
        .map((piece) => piece.trim())
        .filter((piece) => piece.length >= 12)
        .slice(0, 14);
      const existing = new Set(model.thoughts.map((thought) => thought.body.trim()));
      const additions = pieces
        .filter((piece) => !existing.has(piece))
        .map((piece, index) => ({
          title: piece.length > 34 ? piece.slice(0, 34).trim() + '…' : piece,
          body: piece,
          locator: _('Passage') + ' ' + (index + 1),
        }));
      if (!additions.length) {
        setImportNotice(_('Those saved passages are already in your thought space.'));
        return;
      }

      if (nativeMode) {
        const before = new Set(nativeWorkspaceRef.current?.cards.map((card) => card.id) ?? []);
        const updated = await commitNative(async (current) => {
          let next = current;
          for (const addition of additions) {
            next = await captureKnowledgeCard(next.generation, {
              title: addition.title,
              bucket: 'Resources',
              source: { label: document.title, uri: null, locator: addition.locator },
              body: addition.body,
              keywords: [],
            });
          }
          return next;
        });
        const created = updated?.cards.find((card) => !before.has(card.id));
        if (!created) return;
        setActiveId(created.id);
        setTrail([created.id]);
      } else {
        const localAdditions: Thought[] = additions.map((addition) => ({
          id: makeId('book-fragment'),
          title: addition.title,
          body: addition.body,
          tags: [],
          source: 'book: ' + document.title,
          sourceLocator: addition.locator,
          createdAt: new Date().toISOString(),
          bucket: 'Resources',
          stage: 'capture',
          distilledSummaries: [],
        }));
        const first = localAdditions[0];
        if (!first) return;
        setModel((current) => ({ ...current, thoughts: [...localAdditions, ...current.thoughts] }));
        navigateTo(first.id);
      }
      setImportNotice(_('Imported passages from the current book: ') + additions.length);
    } catch {
      setImportNotice(_('Could not open the saved book on this device.'));
    }
  };

  const handleConnectThoughts = async () => {
    if (!active || !connectTargetId) return;
    const target = model.thoughts.find((thought) => thought.id === connectTargetId);
    if (!target) return;
    await saveConnection(target.id, _('A connection you made'), '', 'manual');
    setConnectTargetId('');
  };

  const handleLocalSuggestions = async () => {
    if (!active) return;
    setAiError('');
    setAiNarrative('');
    if (nativeMode) {
      try {
        const suggestions = await suggestLocalKnowledgeLinks(active.id);
        setAiSuggestions(suggestions.map((item) => ({
          targetId: item.targetId, reason: item.reason, bridge: item.bridge, origin: 'local',
        })));
        if (!suggestions.length) setAiError(_('No local links were found yet.'));
      } catch {
        setAiError(_('Could not find local connections.'));
      }
      return;
    }
    const suggestions = relatedThoughts
      .filter((item) => !item.connection)
      .slice(0, 6)
      .map((item) => ({
        targetId: item.thought.id,
        origin: 'local' as const,
        reason: item.sharedTags.length
          ? _('These thoughts share a tag.') + ' ' + item.sharedTags.join(', ')
          : _('These thoughts share a word.') + ' ' + item.sharedWords.join(', '),
        bridge: '',
      }));
    setAiSuggestions(suggestions);
    if (!suggestions.length) setAiError(_('No local links were found yet.'));
  };

  const handleAISuggestions = async () => {
    if (!active) return;
    if (
      nativeWorkspace?.profile.linkProvider === 'local_only' ||
      nativeWorkspace?.profile.linkProvider === 'manual_only'
    ) {
      setAiError(_('This workflow does not use an external assistant.'));
      return;
    }
    if (!featureEnabled('ai-link-suggestions')) return;
    setAiBusy(true);
    setAiError('');
    setAiNarrative('');
    setAiSuggestions([]);
    try {
      const status = await checkOnlyChatServiceStatus();
      setAiStatus({ connected: status.connected, serviceName: status.serviceName });
      if (!status.connected) {
        setAiError(_('Connect an AI assistant in Only Chat before asking for ideas.'));
        return;
      }
      const selectedThoughts = model.thoughts.slice(0, 24);
      if (!selectedThoughts.some((thought) => thought.id === active.id)) selectedThoughts.unshift(active);
      const manuscriptBody = JSON.stringify({
        focusId: active.id,
        thoughts: selectedThoughts.map((thought) => ({
          id: thought.id, title: thought.title, text: thought.body.slice(0, 520), tags: thought.tags,
        })),
      });
      const answer = await requestManuscriptFeedbackStream({
        manuscriptTitle: _('Thought connections'),
        manuscriptBody,
        actionType: 'chat',
        prompt:
          '조각 항해 기능의 연결 제안입니다. 제공된 조각만 근거로 초점 조각과 의미 있게 연결되는 다른 조각을 최대 3개 골라 주세요. 사실을 새로 만들지 말고, 연결 이유와 짧은 브리지 문장을 한국어로 작성하세요. 반드시 아래 JSON만 반환하세요: {"connections":[{"targetId":"제공된 id","reason":"연결 이유","bridge":"짧은 연결 문장"}]}. targetId는 입력에 있는 id만 사용하세요.',
        onDelta: (chunk) => setAiNarrative((current) => current + chunk),
      });
      setAiNarrative(answer);
      const suggestions = parseAISuggestions(answer, active.id, selectedThoughts);
      setAiSuggestions(suggestions);
      if (!suggestions.length) setAiError(_('The assistant replied, but did not return usable linked cards.'));
    } catch {
      setAiError(_('The AI request could not be completed. Check the connection and try again.'));
    } finally {
      setAiBusy(false);
    }
  };

  const addToDraft = (id: string) => {
    setModel((current) => ({
      ...current,
      draftIds: current.draftIds.includes(id) ? current.draftIds : [...current.draftIds, id],
    }));
  };

  const removeFromDraft = (id: string) => {
    setModel((current) => ({ ...current, draftIds: current.draftIds.filter((item) => item !== id) }));
  };

  const moveDraftItem = (id: string, direction: -1 | 1) => {
    setModel((current) => {
      const index = current.draftIds.indexOf(id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.draftIds.length) return current;
      const draftIds = [...current.draftIds];
      const currentId = draftIds[index];
      const targetId = draftIds[target];
      if (currentId === undefined || targetId === undefined) return current;
      draftIds[index] = targetId;
      draftIds[target] = currentId;
      return { ...current, draftIds };
    });
  };

  const composeFromTray = () => {
    setModel((current) => ({
      ...current,
      draftText: getDraftText(current.thoughts, current.draftIds),
    }));
  };

  const appendBridgeToDraft = (bridge: string) => {
    if (!bridge.trim()) return;
    setModel((current) => ({
      ...current,
      draftText: current.draftText.trim()
        ? current.draftText.trimEnd() + '\n\n' + bridge.trim()
        : bridge.trim(),
    }));
  };

  const copyDraft = async () => {
    const text = model.draftText.trim() || getDraftText(model.thoughts, model.draftIds).trim();
    if (!text) {
      setCopyNotice(_('Add a thought to your writing tray first.'));
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopyNotice(_('Copied draft. Paste it into your manuscript.'));
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      textarea.remove();
      setCopyNotice(
        copied ? _('Copied draft. Paste it into your manuscript.') : _('Could not access the clipboard.'),
      );
    }
    window.setTimeout(() => setCopyNotice(''), 2600);
  };

  const deleteThought = async (id: string) => {
    if (nativeMode) {
      await commitNative((workspace) => deleteKnowledgeCard(workspace.generation, id));
      return;
    }
    setModel((current) => ({
      ...current,
      thoughts: current.thoughts.filter((thought) => thought.id !== id),
      connections: current.connections.filter(
        (connection) => connection.fromId !== id && connection.toId !== id,
      ),
      draftIds: current.draftIds.filter((item) => item !== id),
    }));
  };

  const changeBucket = async (id: string, bucket: ParaBucket) => {
    if (nativeMode) {
      await commitNative((workspace) =>
        updateKnowledgeCard(workspace.generation, { cardId: id, bucket }),
      );
      return;
    }
    setModel((current) => ({
      ...current,
      thoughts: current.thoughts.map((thought) =>
        thought.id === id ? { ...thought, bucket, stage: 'organize' } : thought,
      ),
    }));
  };

  const distillActiveThought = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const summary = distillText.trim();
    if (!active || !summary) return;
    if (nativeMode) {
      await commitNative((workspace) =>
        distillKnowledgeCard(workspace.generation, active.id, summary),
      );
    } else {
      setModel((current) => ({
        ...current,
        thoughts: current.thoughts.map((thought) =>
          thought.id === active.id
            ? {
                ...thought,
                stage: 'distill',
                distilledSummaries: [...(thought.distilledSummaries ?? []), summary],
              }
            : thought,
        ),
      }));
    }
    setDistillText('');
  };

  const updateProfile = (transform: (profile: WorkflowProfile) => WorkflowProfile) => {
    if (!nativeMode) return;
    void commitNative((workspace) =>
      applyKnowledgeProfile(workspace.generation, transform(workspace.profile)),
    );
  };

  const moveProfileOrder = (
    order: 'codeOrder' | 'paraOrder',
    index: number,
    direction: -1 | 1,
  ) => {
    updateProfile((profile) => {
      const target = index + direction;
      if (order === 'codeOrder') {
        const codeOrder = [...profile.codeOrder];
        if (target < 0 || target >= codeOrder.length) return profile;
        const [item] = codeOrder.splice(index, 1);
        if (item) codeOrder.splice(target, 0, item);
        return { ...profile, codeOrder };
      }
      const paraOrder = [...profile.paraOrder];
      if (target < 0 || target >= paraOrder.length) return profile;
      const [item] = paraOrder.splice(index, 1);
      if (item) paraOrder.splice(target, 0, item);
      return { ...profile, paraOrder };
    });
  };

  const toggleModule = (id: string, enabled: boolean) => {
    updateProfile((profile) => ({
      ...profile,
      modules: profile.modules.map((module) =>
        module.id === id ? { ...module, enabled } : module,
      ),
    }));
  };

  const exportDraft = async () => {
    if (!nativeMode) {
      await copyDraft();
      return;
    }
    const flushed = await commitNative(async (workspace) => workspace);
    if (!flushed) return;
    try {
      const receipt = await exportKnowledgeDraft(
        active?.title ?? _('AIEB writing draft'),
        model.draftIds,
        model.draftText,
      );
      setCopyNotice(_('Saved Markdown draft') + ': ' + receipt.path);
    } catch {
      setCopyNotice(_('Could not export the Markdown draft.'));
    }
  };

  const pointFor = (id: string) => {
    if (id === active?.id) return { x: 50, y: 50, depth: 30 };
    const orbiting = graphThoughts.filter((thought) => thought.id !== active?.id);
    const index = Math.max(0, orbiting.findIndex((thought) => thought.id === id));
    const angle = (Math.PI * 2 * index) / Math.max(orbiting.length, 1) - Math.PI / 2;
    return {
      x: 50 + Math.cos(angle) * 34,
      y: 50 + Math.sin(angle) * 29,
      depth: Math.round(Math.sin(angle * 2) * 22),
    };
  };

  if (!isWriter || !open) return null;

  return (
    <>
      {open ? (
        <div className={styles['scrim']} onMouseDown={() => setOpen(false)}>
          <section
            className={styles['window']}
            style={{ '--navigator-accent': nativeWorkspace?.profile.presentationTokens['accent'] ?? '#8b6d45' } as CSSProperties}
            role='dialog'
            aria-modal='true'
            aria-labelledby='thought-navigator-title'
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header className={styles['header']}>
              <div className={styles['brand']}>
                <span className={styles['brandIcon']}><BrainIcon /></span>
                <div>
                  <div className={styles['eyebrow']}>{_('Idea field · AIEB')}</div>
                  <h2 id='thought-navigator-title'>{nativeWorkspace?.profile.name || _('Thought Navigator')}</h2>
                  <p>{_('Explore your ideas as a living network.')}</p>
                </div>
              </div>
              <div className={styles['headerActions']}>
                {assistantStatusAllowed ? (
                  <span className={aiStatus?.connected ? styles['aiConnected'] : styles['aiOffline']}>
                  <i />
                  {aiStatus
                    ? aiStatus.connected
                      ? _('AI available') + ' · ' + aiStatus.serviceName
                      : _('AI offline')
                    : _('Checking AI…')}
                </span>
                ) : null}
                {nativeMode ? (
                  <button className={styles['secondaryButton']} type='button' onClick={() => setSettingsOpen((value) => !value)}>
                    {_('Customize workflow')}
                  </button>
                ) : null}
                {featureEnabled('capture') ? (
                  <button className={styles['secondaryButton']} type='button' onClick={() => void handleImportCurrentBook()}>
                    {_('Import from current book')}
                  </button>
                ) : null}
                {featureEnabled('capture') ? (
                  <button className={styles['primaryButton']} type='button' onClick={() => setAddThoughtOpen(true)}>
                    <span className={styles['buttonIcon']}>＋</span>{_('Add thought')}
                  </button>
                ) : null}
                <button
                  className={styles['closeButton']}
                  type='button'
                  onClick={() => setOpen(false)}
                  aria-label={_('Close navigator')}
                >
                  <CloseIcon />
                </button>
              </div>
            </header>

            {settingsOpen && nativeWorkspace ? (
              <section className={styles['settingsPanel']} aria-label={_('Workflow customization')}>
                <div className={styles['settingsIntro']}>
                  <div>
                    <div className={styles['eyebrow']}>{_('YOUR WORKFLOW')}</div>
                    <h3>{_('Change direction at any time')}</h3>
                    <p>{_('These choices are saved in the Rust knowledge vault on this device.')}</p>
                  </div>
                  <button className={styles['closeButton']} type='button' onClick={() => setSettingsOpen(false)} aria-label={_('Close')}>
                    <CloseIcon />
                  </button>
                </div>
                <div className={styles['settingsGrid']}>
                  <label>
                    <span>{_('Profile name')}</span>
                    <input
                      value={nativeWorkspace.profile.name}
                      maxLength={80}
                      onChange={(event) => updateProfile((profile) => ({ ...profile, name: event.target.value }))}
                    />
                  </label>
                  <label>
                    <span>{_('Workflow direction')}</span>
                    <select value={nativeWorkspace.profile.mode} onChange={(event) => updateProfile((profile) => ({
                      ...profile,
                      mode: event.target.value as WorkflowProfile['mode'],
                    }))}>
                      <option value='code_para'>{_('CODE + PARA')}</option>
                      <option value='zettelkasten'>{_('Zettelkasten')}</option>
                      <option value='custom'>{_('Custom workflow')}</option>
                    </select>
                  </label>
                  <label>
                    <span>{_('Connection preference')}</span>
                    <select value={nativeWorkspace.profile.linkProvider} onChange={(event) => updateProfile((profile) => ({
                      ...profile,
                      linkProvider: event.target.value as WorkflowProfile['linkProvider'],
                    }))}>
                      <option value='local_only'>{_('Local suggestions only')}</option>
                      <option value='connected_assistant'>{_('Connected assistant when requested')}</option>
                      <option value='manual_only'>{_('Manual links only')}</option>
                    </select>
                  </label>
                  <label>
                    <span>{_('Accent color')}</span>
                    <input
                      type='color'
                      value={nativeWorkspace.profile.presentationTokens['accent'] ?? '#8b6d45'}
                      onChange={(event) => updateProfile((profile) => ({
                        ...profile,
                        presentationTokens: { ...profile.presentationTokens, accent: event.target.value },
                      }))}
                    />
                  </label>
                </div>
                <div className={styles['settingsColumns']}>
                  <fieldset>
                    <legend>{_('CODE order')}</legend>
                    {nativeWorkspace.profile.codeOrder.map((stage, index) => (
                      <div className={styles['orderRow']} key={stage}>
                        <span>{_({ capture: 'Capture', organize: 'Organize', distill: 'Distill', express: 'Express' }[stage])}</span>
                        <div>
                          <button type='button' onClick={() => moveProfileOrder('codeOrder', index, -1)} disabled={index === 0} aria-label={_('Move earlier')}>↑</button>
                          <button type='button' onClick={() => moveProfileOrder('codeOrder', index, 1)} disabled={index === nativeWorkspace.profile.codeOrder.length - 1} aria-label={_('Move later')}>↓</button>
                        </div>
                      </div>
                    ))}
                  </fieldset>
                  <fieldset>
                    <legend>{_('PARA order')}</legend>
                    {nativeWorkspace.profile.paraOrder.map((bucket, index) => (
                      <div className={styles['orderRow']} key={bucket}>
                        <span>{_(bucket)}</span>
                        <div>
                          <button type='button' onClick={() => moveProfileOrder('paraOrder', index, -1)} disabled={index === 0} aria-label={_('Move earlier')}>↑</button>
                          <button type='button' onClick={() => moveProfileOrder('paraOrder', index, 1)} disabled={index === nativeWorkspace.profile.paraOrder.length - 1} aria-label={_('Move later')}>↓</button>
                        </div>
                      </div>
                    ))}
                  </fieldset>
                </div>
                <fieldset className={styles['moduleToggles']}>
                  <legend>{_('Feature modules')}</legend>
                  {nativeWorkspace.profile.modules.map((module) => (
                    <label key={module.id}>
                      <input type='checkbox' checked={module.enabled} onChange={(event) => toggleModule(module.id, event.target.checked)} />
                      <span>{_(MODULE_LABELS[module.id] ?? module.id)}</span>
                    </label>
                  ))}
                </fieldset>
              </section>
            ) : null}

            <nav className={styles['breadcrumbs']} aria-label={_('Navigation path')}>
              <span>{_('Path')}</span>
              {visibleTrail.length ? (
                visibleTrail.map((thought, index) => (
                  <span className={styles['crumbGroup']} key={thought.id + '-' + index}>
                    {index ? <span className={styles['crumbLine']}>/</span> : null}
                    <button
                      className={thought.id === active?.id ? styles['currentCrumb'] : styles['crumb']}
                      type='button'
                      onClick={() => {
                        setActiveId(thought.id);
                        setTrail((current) => current.slice(0, index + 1));
                        setAiSuggestions([]);
                      }}
                    >
                      {thought.title}
                    </button>
                  </span>
                ))
              ) : (
                <span className={styles['emptyCrumb']}>{_('Start by adding a thought')}</span>
              )}
              <div className={styles['searchBox']}>
                <span aria-hidden='true'>⌕</span>
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={_('Search thoughts')}
                  aria-label={_('Search thoughts')}
                />
              </div>
            </nav>

            <div className={styles['workspace']}>
              <main className={styles['graphColumn']}>
                <div className={styles['graphMeta']}>
                  <span><b>01</b> / {model.thoughts.length} {_('thought nodes')}</span>
                  <span>{_('Select a floating word to recenter the map.')}</span>
                </div>
                {nativeWorkspace && nativeWorkspace.profile.mode !== 'zettelkasten' ? (
                  <div className={styles['codePipeline']} aria-label={_('CODE stages')}>
                    {nativeWorkspace.profile.codeOrder.map((stage) => (
                      <button
                        key={stage}
                        type='button'
                        className={stageFilter === stage ? styles['stageActive'] : ''}
                        onClick={() => setStageFilter((current) => current === stage ? null : stage)}
                        aria-pressed={stageFilter === stage}
                      >
                        {_({ capture: 'Capture', organize: 'Organize', distill: 'Distill', express: 'Express' }[stage])}
                      </button>
                    ))}
                  </div>
                ) : null}
                <div
                  className={styles['stage']}
                  onPointerMove={(event) => {
                    const bounds = event.currentTarget.getBoundingClientRect();
                    const rx = ((event.clientY - bounds.top) / bounds.height - 0.5) * -5;
                    const ry = ((event.clientX - bounds.left) / bounds.width - 0.5) * 6;
                    setTilt({ x: rx, y: ry });
                  }}
                  onPointerLeave={() => setTilt({ x: 0, y: 0 })}
                >
                  <div className={styles['stageGrid']} />
                  <div className={styles['orbit'] + ' ' + styles['orbitOne']} />
                  <div className={styles['orbit'] + ' ' + styles['orbitTwo']} />
                  <div className={styles['coreHalo']} />
                  {featureEnabled('knowledge-graph') ? (
                    <div
                    className={styles['graphPlane']}
                    style={{ transform: 'rotateX(' + tilt.x + 'deg) rotateY(' + tilt.y + 'deg)' }}
                  >
                    <svg className={styles['edges']} viewBox='0 0 100 100' preserveAspectRatio='none' aria-hidden='true'>
                      {relatedThoughts
                        .filter((entry) => graphThoughts.some((thought) => thought.id === entry.thought.id))
                        .map((entry) => {
                          const point = pointFor(entry.thought.id);
                          return (
                            <line
                              key={entry.thought.id}
                              x1='50'
                              y1='50'
                              x2={point.x}
                              y2={point.y}
                              className={entry.connection ? styles['edgeSaved'] : styles['edgeSuggested']}
                            />
                          );
                        })}
                    </svg>
                    {graphThoughts.map((thought, index) => {
                      const point = pointFor(thought.id);
                      const selected = thought.id === active?.id;
                      const nodeStyle: CSSProperties = {
                        left: point.x + '%',
                        top: point.y + '%',
                        zIndex: point.depth + 20,
                        animationDelay: index * -0.37 + 's',
                      };
                      return (
                        <button
                          className={selected ? styles['node'] + ' ' + styles['nodeActive'] : styles['node']}
                          key={thought.id}
                          type='button'
                          style={nodeStyle}
                          onClick={() => navigateTo(thought.id)}
                          aria-pressed={selected}
                          title={thought.body}
                        >
                          <span className={styles['nodePulse']} />
                          <span className={styles['nodeWord']}>{thought.title}</span>
                          <span className={styles['nodeTag']}>{thought.tags[0] ?? _('Thought')}</span>
                        </button>
                      );
                    })}
                    </div>
                  ) : (
                    <div className={styles['plainList']}>
                      {graphThoughts.map((thought) => (
                        <button type='button' key={thought.id} onClick={() => navigateTo(thought.id)} aria-current={thought.id === active?.id}>
                          <strong>{thought.title}</strong><span>{thought.tags.join(' · ') || thought.source}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {active ? (
                    <div className={styles['focusLabel']}>
                      <span className={styles['focusDot']} />
                      <span>{_('Focus')}</span>
                      <strong>{active.title}</strong>
                    </div>
                  ) : (
                    <div className={styles['emptyGraph']}>
                      <BrainIcon />
                      <strong>{_('Your thought field is ready.')}</strong>
                      <span>{_('Add a thought or import a saved book passage to begin.')}</span>
                    </div>
                  )}
                  <div className={styles['stageCaption']}>
                    <span>{_('Depth / 3D field')}</span>
                    <span>{_('Local thoughts stay on this device.')}</span>
                  </div>
                </div>
                <div className={styles['importNotice']} role='status'>{importNotice}</div>
              </main>

              <aside className={styles['detailPanel']}>
                {active ? (
                  <>
                    <div className={styles['detailHeader']}>
                      <div>
                        <div className={styles['eyebrow']}>{_('CURRENT THOUGHT')}</div>
                        <h3>{active.title}</h3>
                      </div>
                      <button
                        className={styles['iconAction']}
                        type='button'
                        onClick={() => deleteThought(active.id)}
                        aria-label={_('Delete thought')}
                        title={_('Delete thought')}
                      >
                        <span aria-hidden='true'>×</span>
                      </button>
                    </div>
                    <p className={styles['activeBody']}>{active.body}</p>
                    <div className={styles['tagRow']}>
                      {active.tags.map((tag) => <span key={tag}>{tag}</span>)}
                      {active.source === 'sample' ? <span className={styles['sampleTag']}>{_('Example')}</span> : null}
                      {active.source.startsWith('book:') ? <span className={styles['sourceTag']}>{active.source.slice(6)}</span> : null}
                    </div>

                    <div className={styles['cardMetadata']}>
                      {featureEnabled('organize') ? (
                        <label>
                          <span>{_('PARA bucket')}</span>
                          <select value={active.bucket ?? 'Resources'} onChange={(event) => void changeBucket(active.id, event.target.value as ParaBucket)}>
                            {(nativeWorkspace?.profile.paraOrder ?? PARA_BUCKETS).map((bucket) => <option key={bucket} value={bucket}>{_(bucket)}</option>)}
                          </select>
                        </label>
                      ) : <span>{_(active.bucket ?? 'Resources')}</span>}
                      <span>{_({ capture: 'Capture', organize: 'Organize', distill: 'Distill', express: 'Express' }[active.stage ?? 'capture'])}</span>
                      {active.source !== 'sample' ? <span className={styles['sourceTag']}>{active.source}</span> : null}
                      {active.sourceUri ? <a href={active.sourceUri} target='_blank' rel='noreferrer'>{_('Open source')}</a> : null}
                      {active.sourceLocator ? <span>{active.sourceLocator}</span> : null}
                    </div>
                    {active.distilledSummaries?.length ? (
                      <div className={styles['summaryList']}>
                        <strong>{_('Distilled core')}</strong>
                        {active.distilledSummaries.map((summary, index) => <p key={index}><b>{index + 1}.</b> {summary}</p>)}
                      </div>
                    ) : null}
                    {featureEnabled('distill') ? (
                      <form className={styles['distillForm']} onSubmit={distillActiveThought}>
                        <label htmlFor='thought-distill-input'>{_('Progressive summary')}</label>
                        <textarea
                          id='thought-distill-input'
                          value={distillText}
                          onChange={(event) => setDistillText(event.target.value)}
                          maxLength={4000}
                          placeholder={_('Write one useful essence without changing the source text.')}
                        />
                        <button className={styles['secondaryButton']} type='submit' disabled={!distillText.trim()}>{_('Add summary')}</button>
                      </form>
                    ) : null}

                    <div className={styles['relatedHeader']}>
                      <div>
                        <div className={styles['eyebrow']}>{_('NEXT CONNECTIONS')}</div>
                        <h4>{_('Related thoughts')}</h4>
                      </div>
                      {nativeWorkspace?.profile.linkProvider !== 'manual_only' ? (
                        <button className={styles['secondaryButton']} type='button' onClick={() => void handleLocalSuggestions()}>
                          {_('Find local links')}
                        </button>
                      ) : null}
                      {featureEnabled('ai-link-suggestions') &&
                      nativeWorkspace?.profile.linkProvider !== 'local_only' &&
                      nativeWorkspace?.profile.linkProvider !== 'manual_only' ? (
                        <button className={styles['aiButton']} type='button' onClick={() => void handleAISuggestions()} disabled={aiBusy || !active}>
                          <SparkIcon />{aiBusy ? _('Finding bridges…') : _('Ask AI for bridges')}
                        </button>
                      ) : null}
                    </div>
                    <p className={styles['privacyNote']}>
                      {_('AI uses these thought titles and excerpts only after you request connections.')}
                    </p>
                    <div className={styles['relatedList']}>
                      {relatedThoughts.map(({ thought, connection, sharedTags: tags, sharedWords: words }) => (
                        <article className={styles['relatedCard']} key={thought.id}>
                          <button
                            className={styles['relatedMain']}
                            type='button'
                            onClick={() => navigateTo(thought.id)}
                          >
                            <span className={styles['cardKicker']}>
                              {connection ? _('Saved connection') : tags.length ? _('Shared thread') + ' · ' + tags.join(', ') : _('Shared word') + ' · ' + words.join(', ')}
                            </span>
                            <strong>{thought.title}</strong>
                            <span>{connection?.reason ?? (tags.length ? _('These thoughts share a tag.') : _('These thoughts share a word.'))}</span>
                            {connection?.bridge ? <em>{connection.bridge}</em> : null}
                          </button>
                          <button
                            className={styles['cardAdd']}
                            type='button'
                            onClick={() => addToDraft(thought.id)}
                            aria-label={_('Add to writing tray') + ': ' + thought.title}
                            title={_('Add to writing tray')}
                          >
                            {model.draftIds.includes(thought.id) ? '✓' : '+'}
                          </button>
                        </article>
                      ))}
                      {aiSuggestions.map((suggestion) => {
                        const thought = model.thoughts.find((item) => item.id === suggestion.targetId);
                        if (!thought) return null;
                        return (
                          <article className={styles['aiCard']} key={'ai-' + thought.id}>
                            <div className={styles['cardKicker']}><SparkIcon />{_(suggestion.origin === 'local' ? 'Local link suggestion' : 'AI bridge idea')}</div>
                            <button className={styles['aiCardTitle']} type='button' onClick={() => navigateTo(thought.id)}>
                              {thought.title}
                            </button>
                            <p>{suggestion.reason}</p>
                            {suggestion.bridge ? <blockquote>{suggestion.bridge}</blockquote> : null}
                            <div className={styles['aiCardActions']}>
                              <button
                                className={styles['textButton']}
                                type='button'
                                onClick={() => {
                                  void saveConnection(thought.id, suggestion.reason, suggestion.bridge, suggestion.origin ?? 'ai').then(() => addToDraft(thought.id));
                                }}
                              >
                                {_('Save link and add to tray')}
                              </button>
                              {suggestion.bridge ? (
                                <button className={styles['textButton']} type='button' onClick={() => appendBridgeToDraft(suggestion.bridge)}>
                                  {_('Add bridge to draft')}
                                </button>
                              ) : null}
                            </div>
                          </article>
                        );
                      })}
                      {aiNarrative && !aiSuggestions.length ? (
                        <div className={styles['aiNarrative']}>
                          <span className={styles['cardKicker']}>{_('AI response')}</span>
                          <p>{aiNarrative}</p>
                        </div>
                      ) : null}
                      {aiError ? <p className={styles['inlineError']} role='status'>{aiError}</p> : null}
                      {!relatedThoughts.length && !aiSuggestions.length ? (
                        <p className={styles['emptyRelated']}>{_('No stored links yet. Ask AI or connect a thought below.')}</p>
                      ) : null}
                    </div>

                    <div className={styles['manualLink']}>
                      <select
                        aria-label={_('Choose a thought to connect')}
                        value={connectTargetId}
                        onChange={(event) => setConnectTargetId(event.target.value)}
                      >
                        <option value=''>{_('Choose a thought')}</option>
                        {model.thoughts
                          .filter((thought) => thought.id !== active.id)
                          .map((thought) => <option key={thought.id} value={thought.id}>{thought.title}</option>)}
                      </select>
                      <button className={styles['textButton']} type='button' onClick={handleConnectThoughts} disabled={!connectTargetId}>
                        {_('Connect')}
                      </button>
                      <button
                        className={styles['trayButton']}
                        type='button'
                        onClick={() => addToDraft(active.id)}
                      >
                        {model.draftIds.includes(active.id) ? _('In writing tray') : _('Add to writing tray')}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className={styles['emptyDetail']}>
                    <BrainIcon />
                    <h3>{_('Add your first thought')}</h3>
                    <p>{_('Capture one idea, question, observation, or sentence fragment.')}</p>
                    {featureEnabled('capture') ? (
                      <button className={styles['primaryButton']} type='button' onClick={() => setAddThoughtOpen(true)}>
                        {_('Add thought')}
                      </button>
                    ) : null}
                  </div>
                )}
              </aside>

              {featureEnabled('express') ? (
                <section className={styles['draftTray']} aria-label={_('Writing tray')}>
                <div className={styles['trayHeader']}>
                  <div className={styles['trayTitle']}>
                    <span className={styles['trayIcon']}><span>✎</span></span>
                    <div>
                      <div className={styles['eyebrow']}>{_('FRAGMENT DOCK')}</div>
                      <h3>{_('Writing tray')}</h3>
                    </div>
                    <span className={styles['trayCount']}>{model.draftIds.length}</span>
                  </div>
                  <div className={styles['trayActions']}>
                    <button className={styles['textButton']} type='button' onClick={composeFromTray} disabled={!model.draftIds.length}>
                      {_('Arrange draft')}
                    </button>
                    <button className={styles['secondaryButton']} type='button' onClick={() => void copyDraft()} disabled={!model.draftIds.length && !model.draftText.trim()}>
                      {_('Copy draft')}
                    </button>
                    <button className={styles['secondaryButton']} type='button' onClick={() => void exportDraft()} disabled={!model.draftIds.length && !model.draftText.trim()}>
                      {_('Export Markdown')}
                    </button>
                  </div>
                </div>
                <div className={styles['trayBody']}>
                  <div className={styles['trayItems']}>
                    {model.draftIds.length ? model.draftIds.map((id, index) => {
                      const thought = model.thoughts.find((item) => item.id === id);
                      if (!thought) return null;
                      return (
                        <div className={styles['trayItem']} key={id}>
                          <span className={styles['trayIndex']}>{String(index + 1).padStart(2, '0')}</span>
                          <button type='button' onClick={() => navigateTo(id)} title={thought.body}>{thought.title}</button>
                          <button type='button' onClick={() => moveDraftItem(id, -1)} aria-label={_('Move earlier')} disabled={index === 0}>↑</button>
                          <button type='button' onClick={() => moveDraftItem(id, 1)} aria-label={_('Move later')} disabled={index === model.draftIds.length - 1}>↓</button>
                          <button type='button' onClick={() => removeFromDraft(id)} aria-label={_('Remove from tray')}>×</button>
                        </div>
                      );
                    }) : (
                      <p className={styles['trayEmpty']}>{_('Choose thoughts from the map to collect a writing path.')}</p>
                    )}
                  </div>
                  <textarea
                    className={styles['draftEditor']}
                    value={model.draftText}
                    onChange={(event) => setModel((current) => ({ ...current, draftText: event.target.value }))}
                    placeholder={_('Arrange the fragments here, then copy them into your manuscript.')}
                    aria-label={_('Draft from connected thoughts')}
                  />
                </div>
                {copyNotice ? <div className={styles['toast']} role='status'>{copyNotice}</div> : null}
              </section>
                ) : null}
            </div>

            {addThoughtOpen ? (
              <div className={styles['formScrim']} onMouseDown={() => setAddThoughtOpen(false)}>
                <form
                  className={styles['thoughtForm']}
                  onSubmit={handleAddThought}
                  onMouseDown={(event) => event.stopPropagation()}
                  aria-labelledby='add-thought-title'
                >
                  <div className={styles['formHeader']}>
                    <div>
                      <div className={styles['eyebrow']}>{_('New thought node / 01')}</div>
                      <h3 id='add-thought-title'>{_('Add a thought fragment')}</h3>
                    </div>
                    <button className={styles['closeButton']} type='button' onClick={() => setAddThoughtOpen(false)} aria-label={_('Close')}>
                      <CloseIcon />
                    </button>
                  </div>
                  <label>
                    <span>{_('Title')}</span>
                    <input autoFocus value={newTitle} onChange={(event) => setNewTitle(event.target.value)} maxLength={72} required />
                  </label>
                  <label>
                    <span>{_('Fragment')}</span>
                    <textarea value={newBody} onChange={(event) => setNewBody(event.target.value)} rows={5} maxLength={4000} required />
                  </label>
                  <label>
                    <span>{_('Tags, separated by commas')}</span>
                    <input value={newTags} onChange={(event) => setNewTags(event.target.value)} placeholder={_('Memory, question, image…')} />
                  </label>
                  {featureEnabled('organize') ? (
                    <label>
                      <span>{_('PARA bucket')}</span>
                      <select value={newBucket} onChange={(event) => setNewBucket(event.target.value as ParaBucket)}>
                        {(nativeWorkspace?.profile.paraOrder ?? PARA_BUCKETS).map((bucket) => <option key={bucket} value={bucket}>{_(bucket)}</option>)}
                      </select>
                    </label>
                  ) : null}
                  <label>
                    <span>{_('Source citation')}</span>
                    <input value={newSource} onChange={(event) => setNewSource(event.target.value)} maxLength={180} />
                  </label>
                  <label>
                    <span>{_('Source URL (optional)')}</span>
                    <input value={newSourceUri} onChange={(event) => setNewSourceUri(event.target.value)} type='url' maxLength={1000} />
                  </label>
                  <div className={styles['formActions']}>
                    <button className={styles['secondaryButton']} type='button' onClick={() => setAddThoughtOpen(false)}>{_('Cancel')}</button>
                    <button className={styles['primaryButton']} type='submit'>{_('Save thought')}</button>
                  </div>
                </form>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}
    </>
  );
}

export default ThoughtNavigator;
