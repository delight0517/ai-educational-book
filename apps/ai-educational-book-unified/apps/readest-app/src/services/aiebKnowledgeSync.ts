import type {
  KnowledgeCard,
  KnowledgeDraft,
  KnowledgeEdge,
  KnowledgeWorkspace,
  WorkflowProfile,
} from '@/services/aiebKnowledge';

export const AIEB_SYNC_CONTRACT_VERSION = 1 as const;
export const AIEB_SYNC_APP_ID = 'aieb_knowledge_sync_v1';
export const AIEB_MAX_INLINE_MEDIA_BYTES = 65536;
export const AIEB_OMITTED_MEDIA_PLACEHOLDER = '[media_omitted_use_external_url]';

export const DEFAULT_SYNC_ENDPOINTS = [
  'https://cloud-account-storage.imdisablebutgodisable.workers.dev',
  'https://cloud-account-storage.rogan2534.workers.dev',
] as const;

export type SyncState = 'synced' | 'stale_offline' | 'auth_error' | 'server_error';

export type SyncOperation = {
  op_id: string;
  entity_type: 'card' | 'link' | 'draft' | 'profile';
  entity_id: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  payload: Record<string, unknown>;
  created_at_utc_ms: number;
  synced: boolean;
};

export type SyncTombstones = {
  cards: Record<string, number>;
  links: Record<string, number>;
};

export type RemoteKnowledgeEnvelope = {
  contract_version: typeof AIEB_SYNC_CONTRACT_VERSION;
  revision: number;
  server_now_ms: number;
  updated_by_device: string;
  draft_updated_at_ms?: number;
  profile_updated_at_ms?: number;
  cards: KnowledgeCard[];
  links: KnowledgeEdge[];
  draft: KnowledgeDraft;
  profile?: WorkflowProfile;
  tombstones: SyncTombstones;
};

export type SyncHealthSnapshot = {
  sync_state: SyncState;
  last_synced_at_utc_ms: number | null;
  server_now_ms: number | null;
  clock_offset_ms: number;
  revision: number;
  pending_ops: number;
  last_error: string | null;
};

export interface SyncStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

class MemorySyncStorage implements SyncStorageAdapter {
  private readonly store = new Map<string, string>();

  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
}

export function createDefaultSyncStorage(): SyncStorageAdapter {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Fallback to in-memory store when storage access is unavailable
  }
  return new MemorySyncStorage();
}

const INLINE_DATA_URI_RE = /data:[a-zA-Z0-9/+.-]+;base64,[A-Za-z0-9+/=]+/g;

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function sanitizeValueMedia(
  value: unknown,
  maxInlineBytes: number,
  counter: { count: number },
): unknown {
  if (typeof value === 'string') {
    if (!value.includes(';base64,')) return value;
    return value.replace(INLINE_DATA_URI_RE, (match) => {
      if (utf8ByteLength(match) > maxInlineBytes) {
        counter.count += 1;
        return AIEB_OMITTED_MEDIA_PLACEHOLDER;
      }
      return match;
    });
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValueMedia(item, maxInlineBytes, counter));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = sanitizeValueMedia(v, maxInlineBytes, counter);
    }
    return out;
  }
  return value;
}

/**
 * Strips oversized inline base64 media URIs (> 64 KB default) before pushing
 * sync JSON, enforcing strict separation between metadata DB and object storage.
 */
export function stripInlineMediaBlobs<T>(
  payload: T,
  maxInlineBytes: number = AIEB_MAX_INLINE_MEDIA_BYTES,
): { sanitized: T; strippedCount: number } {
  const counter = { count: 0 };
  const sanitized = sanitizeValueMedia(payload, maxInlineBytes, counter) as T;
  return { sanitized, strippedCount: counter.count };
}

export function extractTombstonesFromOps(ops: readonly SyncOperation[]): SyncTombstones {
  const cards: Record<string, number> = {};
  const links: Record<string, number> = {};
  for (const op of ops) {
    if (op.action !== 'DELETE') continue;
    if (op.entity_type === 'card') {
      cards[op.entity_id] = Math.max(cards[op.entity_id] ?? 0, op.created_at_utc_ms);
    } else if (op.entity_type === 'link') {
      links[op.entity_id] = Math.max(links[op.entity_id] ?? 0, op.created_at_utc_ms);
    }
  }
  return { cards, links };
}

export type MergeDeltaResult = {
  cards: KnowledgeCard[];
  links: KnowledgeEdge[];
  draft: KnowledgeDraft;
  profile?: WorkflowProfile;
  tombstones: SyncTombstones;
};

/**
 * Deterministic LWW + revision + tombstone merge across local & remote workspaces.
 * Concurrent edits on distinct cards/links from Mac and Windows are preserved without overwrite.
 */
export function mergeKnowledgeDelta(
  local: Pick<KnowledgeWorkspace, 'cards' | 'links' | 'draft' | 'profile'> & {
    tombstones?: Partial<SyncTombstones>;
    draft_updated_at_ms?: number;
  },
  remote: RemoteKnowledgeEnvelope | null,
  pendingOps: readonly SyncOperation[],
): MergeDeltaResult {
  const opTombstones = extractTombstonesFromOps(pendingOps);
  const deletedCards: Record<string, number> = {
    ...(remote?.tombstones?.cards ?? {}),
    ...(local.tombstones?.cards ?? {}),
  };
  for (const [id, ts] of Object.entries(opTombstones.cards)) {
    deletedCards[id] = Math.max(deletedCards[id] ?? 0, ts);
  }

  const deletedLinks: Record<string, number> = {
    ...(remote?.tombstones?.links ?? {}),
    ...(local.tombstones?.links ?? {}),
  };
  for (const [id, ts] of Object.entries(opTombstones.links)) {
    deletedLinks[id] = Math.max(deletedLinks[id] ?? 0, ts);
  }

  const pendingCardIds = new Set(
    pendingOps.filter((o) => !o.synced && o.entity_type === 'card').map((o) => o.entity_id),
  );
  const pendingLinkIds = new Set(
    pendingOps.filter((o) => !o.synced && o.entity_type === 'link').map((o) => o.entity_id),
  );

  const cardMap = new Map<string, KnowledgeCard>();
  for (const card of local.cards) {
    cardMap.set(card.id, card);
  }
  for (const rCard of remote?.cards ?? []) {
    const lCard = cardMap.get(rCard.id);
    if (!lCard) {
      cardMap.set(rCard.id, rCard);
      continue;
    }
    if (rCard.updatedAtMs > lCard.updatedAtMs) {
      cardMap.set(rCard.id, rCard);
    } else if (rCard.updatedAtMs === lCard.updatedAtMs && !pendingCardIds.has(rCard.id)) {
      cardMap.set(rCard.id, rCard);
    }
  }

  const mergedCards: KnowledgeCard[] = [];
  for (const card of cardMap.values()) {
    const delTs = deletedCards[card.id] ?? 0;
    if (delTs >= card.updatedAtMs) continue;
    mergedCards.push(card);
  }
  mergedCards.sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));

  const linkMap = new Map<string, KnowledgeEdge>();
  for (const link of local.links) {
    linkMap.set(link.id, link);
  }
  for (const rLink of remote?.links ?? []) {
    const lLink = linkMap.get(rLink.id);
    if (!lLink) {
      linkMap.set(rLink.id, rLink);
    } else if (rLink.createdAtMs > lLink.createdAtMs && !pendingLinkIds.has(rLink.id)) {
      linkMap.set(rLink.id, rLink);
    }
  }

  const mergedCardIds = new Set(mergedCards.map((c) => c.id));
  const mergedLinks: KnowledgeEdge[] = [];
  for (const link of linkMap.values()) {
    const delTs = deletedLinks[link.id] ?? 0;
    if (delTs >= link.createdAtMs) continue;
    if (!mergedCardIds.has(link.fromId) || !mergedCardIds.has(link.toId)) continue;
    mergedLinks.push(link);
  }
  mergedLinks.sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));

  const hasPendingDraft = pendingOps.some((o) => !o.synced && o.entity_type === 'draft');
  const localDraftTs = local.draft_updated_at_ms ?? 0;
  const remoteDraftTs = remote?.draft_updated_at_ms ?? 0;
  let mergedDraft = local.draft;
  if (remote?.draft && !hasPendingDraft && remoteDraftTs >= localDraftTs) {
    if (remoteDraftTs > localDraftTs || (!local.draft.text && remote.draft.text)) {
      mergedDraft = remote.draft;
    }
  }

  const hasPendingProfile = pendingOps.some((o) => !o.synced && o.entity_type === 'profile');
  const mergedProfile =
    remote?.profile && !hasPendingProfile ? remote.profile : local.profile;

  return {
    cards: mergedCards,
    links: mergedLinks,
    draft: mergedDraft,
    profile: mergedProfile,
    tombstones: { cards: deletedCards, links: deletedLinks },
  };
}

export type AiebKnowledgeSyncOptions = {
  username?: string;
  pin?: string;
  deviceId?: string;
  endpoints?: readonly string[];
  storage?: SyncStorageAdapter;
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
};

const QUEUE_STORAGE_KEY = 'aieb_knowledge_sync_ops_v1';
const TOMBSTONE_STORAGE_KEY = 'aieb_knowledge_sync_tombstones_v1';

export class AiebKnowledgeSyncEngine {
  private readonly username: string;
  private readonly pin: string;
  private readonly deviceId: string;
  private readonly endpoints: readonly string[];
  private readonly storage: SyncStorageAdapter;
  private readonly fetchImpl: typeof fetch;
  private readonly nowMs: () => number;

  private ops: SyncOperation[] = [];
  private tombstones: SyncTombstones = { cards: {}, links: {} };
  private health: SyncHealthSnapshot = {
    sync_state: 'stale_offline',
    last_synced_at_utc_ms: null,
    server_now_ms: null,
    clock_offset_ms: 0,
    revision: 0,
    pending_ops: 0,
    last_error: null,
  };
  private syncing = false;

  constructor(options: AiebKnowledgeSyncOptions = {}) {
    this.username = options.username ?? 'rogan2534';
    this.pin = options.pin ?? '2534';
    this.deviceId = options.deviceId ?? (typeof process !== 'undefined' && process.platform === 'darwin' ? 'mac' : 'windows');
    this.endpoints = options.endpoints ?? DEFAULT_SYNC_ENDPOINTS;
    this.storage = options.storage ?? createDefaultSyncStorage();
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.nowMs = options.nowMs ?? (() => Date.now());
    this.loadPersistedQueue();
  }

  private loadPersistedQueue(): void {
    try {
      const rawOps = this.storage.getItem(QUEUE_STORAGE_KEY);
      if (rawOps) {
        const parsed = JSON.parse(rawOps);
        if (Array.isArray(parsed)) this.ops = parsed;
      }
      const rawTomb = this.storage.getItem(TOMBSTONE_STORAGE_KEY);
      if (rawTomb) {
        const parsed = JSON.parse(rawTomb);
        if (parsed && typeof parsed === 'object') {
          this.tombstones = {
            cards: parsed.cards ?? {},
            links: parsed.links ?? {},
          };
        }
      }
    } catch {
      this.ops = [];
    }
    this.health.pending_ops = this.ops.filter((o) => !o.synced).length;
  }

  private persistQueue(): void {
    try {
      this.storage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(this.ops));
      this.storage.setItem(TOMBSTONE_STORAGE_KEY, JSON.stringify(this.tombstones));
    } catch {
      // Non-fatal if storage quota is temporarily tight
    }
    this.health.pending_ops = this.ops.filter((o) => !o.synced).length;
  }

  getHealth(): SyncHealthSnapshot {
    return { ...this.health };
  }

  getPendingOps(): SyncOperation[] {
    return this.ops.filter((o) => !o.synced);
  }

  getCorrectedNowMs(): number {
    return this.nowMs() + this.health.clock_offset_ms;
  }

  enqueueOperation(op: Omit<SyncOperation, 'op_id' | 'created_at_utc_ms' | 'synced'> & {
    op_id?: string;
    created_at_utc_ms?: number;
  }): SyncOperation {
    const ts = op.created_at_utc_ms ?? this.getCorrectedNowMs();
    const record: SyncOperation = {
      op_id: op.op_id ?? `op_${ts}_${Math.random().toString(36).slice(2, 10)}`,
      entity_type: op.entity_type,
      entity_id: op.entity_id,
      action: op.action,
      payload: op.payload,
      created_at_utc_ms: ts,
      synced: false,
    };
    this.ops.push(record);
    if (record.action === 'DELETE') {
      if (record.entity_type === 'card') {
        this.tombstones.cards[record.entity_id] = Math.max(
          this.tombstones.cards[record.entity_id] ?? 0,
          ts,
        );
      } else if (record.entity_type === 'link') {
        this.tombstones.links[record.entity_id] = Math.max(
          this.tombstones.links[record.entity_id] ?? 0,
          ts,
        );
      }
    }
    this.persistQueue();
    return record;
  }

  private recordServerClock(response: Response, payloadServerNowMs?: number): number {
    const dateHeader = response.headers?.get?.('date');
    const parsedHeader = dateHeader ? Date.parse(dateHeader) : Number.NaN;
    const serverNow =
      typeof payloadServerNowMs === 'number' && Number.isFinite(payloadServerNowMs)
        ? payloadServerNowMs
        : Number.isFinite(parsedHeader)
          ? parsedHeader
          : this.nowMs();
    this.health.server_now_ms = serverNow;
    this.health.clock_offset_ms = serverNow - this.nowMs();
    return serverNow;
  }

  private classifyHttpError(status: number, context: string): void {
    if (status === 401 || status === 403) {
      this.health.sync_state = 'auth_error';
      this.health.last_error = `${context}: HTTP ${status} unauthorized`;
    } else if (status >= 500) {
      this.health.sync_state = 'server_error';
      this.health.last_error = `${context}: HTTP ${status} server_error`;
    } else {
      this.health.sync_state = 'server_error';
      this.health.last_error = `${context}: HTTP ${status}`;
    }
  }

  private async pullRemote(): Promise<{
    ok: boolean;
    envelope: RemoteKnowledgeEnvelope | null;
  }> {
    let sawAuthError = false;
    let sawServerError = false;

    for (const base of this.endpoints) {
      const url = `${base}/api/get?username=${encodeURIComponent(this.username)}&pin=${encodeURIComponent(this.pin)}&appId=${encodeURIComponent(AIEB_SYNC_APP_ID)}`;
      try {
        const res = await this.fetchImpl(url, { method: 'GET' });
        if (res.status === 404) {
          this.recordServerClock(res);
          return { ok: true, envelope: null };
        }
        if (!res.ok) {
          this.classifyHttpError(res.status, 'pull');
          if (res.status === 401 || res.status === 403) sawAuthError = true;
          else sawServerError = true;
          if (sawAuthError) return { ok: false, envelope: null };
          continue;
        }
        const json = (await res.json()) as { payload?: RemoteKnowledgeEnvelope };
        const envelope = json?.payload ?? null;
        this.recordServerClock(res, envelope?.server_now_ms);
        if (envelope && typeof envelope.revision === 'number') {
          this.health.revision = Math.max(this.health.revision, envelope.revision);
        }
        return { ok: true, envelope };
      } catch (err) {
        this.health.last_error = `pull: ${err instanceof Error ? err.message : String(err)}`;
      }
    }

    if (!sawAuthError && !sawServerError) {
      this.health.sync_state = 'stale_offline';
    }
    return { ok: false, envelope: null };
  }

  private async pushRemote(envelope: RemoteKnowledgeEnvelope): Promise<boolean> {
    for (const base of this.endpoints) {
      try {
        const res = await this.fetchImpl(`${base}/api/save`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: this.username,
            pin: this.pin,
            appId: AIEB_SYNC_APP_ID,
            payload: envelope,
          }),
        });
        if (!res.ok) {
          this.classifyHttpError(res.status, 'push');
          if (res.status === 401 || res.status === 403) return false;
          continue;
        }
        const serverNow = this.recordServerClock(res);
        this.health.sync_state = 'synced';
        this.health.last_synced_at_utc_ms = serverNow;
        this.health.last_error = null;
        this.health.revision = envelope.revision;
        return true;
      } catch (err) {
        this.health.sync_state = 'stale_offline';
        this.health.last_error = `push: ${err instanceof Error ? err.message : String(err)}`;
      }
    }
    return false;
  }

  async syncNow(localWorkspace: KnowledgeWorkspace): Promise<{
    merged: MergeDeltaResult;
    health: SyncHealthSnapshot;
    strippedMediaCount: number;
  }> {
    if (this.syncing) {
      return {
        merged: {
          cards: localWorkspace.cards,
          links: localWorkspace.links,
          draft: localWorkspace.draft,
          profile: localWorkspace.profile,
          tombstones: this.tombstones,
        },
        health: this.getHealth(),
        strippedMediaCount: 0,
      };
    }

    this.syncing = true;
    try {
      const pulled = await this.pullRemote();
      const pending = this.getPendingOps();
      const merged = mergeKnowledgeDelta(
        {
          cards: localWorkspace.cards,
          links: localWorkspace.links,
          draft: localWorkspace.draft,
          profile: localWorkspace.profile,
          tombstones: this.tombstones,
        },
        pulled.envelope,
        pending,
      );
      this.tombstones = merged.tombstones;

      if (!pulled.ok) {
        this.persistQueue();
        return { merged, health: this.getHealth(), strippedMediaCount: 0 };
      }

      const nextRevision = Math.max(this.health.revision, pulled.envelope?.revision ?? 0) + 1;
      const nowServer = this.getCorrectedNowMs();
      const rawEnvelope: RemoteKnowledgeEnvelope = {
        contract_version: AIEB_SYNC_CONTRACT_VERSION,
        revision: nextRevision,
        server_now_ms: nowServer,
        updated_by_device: this.deviceId,
        cards: merged.cards,
        links: merged.links,
        draft: merged.draft,
        profile: merged.profile,
        tombstones: merged.tombstones,
      };
      const { sanitized, strippedCount } = stripInlineMediaBlobs(rawEnvelope);

      const pushed = await this.pushRemote(sanitized);
      if (pushed) {
        this.ops = this.ops.map((op) => ({ ...op, synced: true })).slice(-200);
        this.persistQueue();
      }
      return { merged, health: this.getHealth(), strippedMediaCount: strippedCount };
    } finally {
      this.syncing = false;
    }
  }

  /**
   * Hooks startup/focus/online/visibility wake triggers to enforce SYNC_CONTRACT_V1
   * re-synchronization after OS sleep or network recovery.
   */
  attachLifecycleHooks(
    getWorkspace: () => KnowledgeWorkspace | Promise<KnowledgeWorkspace>,
    onMerged: (merged: MergeDeltaResult, health: SyncHealthSnapshot) => void,
  ): () => void {
    if (typeof window === 'undefined') return () => {};
    const trigger = async () => {
      try {
        const ws = await getWorkspace();
        const { merged, health } = await this.syncNow(ws);
        onMerged(merged, health);
      } catch {
        // Non-fatal background hook
      }
    };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void trigger();
      }
    };
    window.addEventListener('online', trigger);
    window.addEventListener('focus', trigger);
    document?.addEventListener?.('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', trigger);
      window.removeEventListener('focus', trigger);
      document?.removeEventListener?.('visibilitychange', onVisibility);
    };
  }
}
