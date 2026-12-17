import type { BookDocument, BookWorkspace } from '@/services/bookDocuments';
import type { FileSyncProvider } from './file/provider';
import { expandImageTokens } from '@/lib/writerImageTokens';

const ROOT = '/AI-Educational-Book';
const DOCUMENTS = ROOT + '/documents-v1';
const MARKER = '_schema.json';
const LEGACY = ROOT + '/manuscripts_workspace.json';
const CACHE_PREFIX = 'aieb_document_sync_v1:';

type PortableDocument = Pick<BookDocument, 'id' | 'title' | 'body' | 'createdAt' | 'updatedAt' | 'parentId'>;
type SyncEntry = { hash: string; modified?: string };
type SyncCache = Record<string, SyncEntry>;
type DocumentStore = Pick<FileSyncProvider, 'list' | 'readText' | 'writeText' | 'ensureDir'>;

const portable = (doc: BookDocument): PortableDocument => ({
  id: doc.id,
  ...(doc.parentId ? { parentId: doc.parentId } : {}),
  title: doc.title,
  body: expandImageTokens(doc.body),
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

const validId = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id);

const parseDocument = (value: unknown): PortableDocument => {
  if (!value || typeof value !== 'object') throw new Error('클라우드 원고 형식이 올바르지 않습니다.');
  const doc = value as Partial<PortableDocument>;
  if (!validId(doc.id) || typeof doc.title !== 'string' || typeof doc.body !== 'string' ||
      typeof doc.createdAt !== 'string' || typeof doc.updatedAt !== 'string') {
    throw new Error('클라우드 원고 형식이 올바르지 않습니다.');
  }
  return { id: doc.id, ...(validId(doc.parentId) ? { parentId: doc.parentId } : {}), title: doc.title, body: doc.body, createdAt: doc.createdAt, updatedAt: doc.updatedAt };
};

const toLocal = (doc: PortableDocument, previous?: BookDocument): BookDocument => ({
  ...doc,
  filePath: previous?.filePath ?? null,
  fileDirty: Boolean(previous?.filePath),
  legacyMirrorRevision: '',
});

const fingerprint = async (doc: PortableDocument): Promise<string> => {
  const bytes = new TextEncoder().encode(JSON.stringify(doc));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const readCache = (account: string): SyncCache => {
  try {
    if (typeof localStorage === 'undefined') return {};
    return JSON.parse(localStorage.getItem(CACHE_PREFIX + account) || '{}') as SyncCache;
  } catch {
    return {};
  }
};

const writeCache = (account: string, cache: SyncCache) => {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CACHE_PREFIX + account, JSON.stringify(cache));
  } catch {
    // Cache is an optimization. The remote documents remain authoritative.
  }
};

export const clearBookSyncCache = (account: string) => {
  if (typeof localStorage !== 'undefined') localStorage.removeItem(CACHE_PREFIX + account);
};

export const syncBookDocuments = async (
  provider: DocumentStore,
  workspace: BookWorkspace,
  account: string,
): Promise<{ workspace: BookWorkspace; pulledCount: number; pushedCount: number }> => {
  for (const doc of workspace.documents) {
    if (!validId(doc.id)) throw new Error('원고 ID가 올바르지 않습니다.');
    if (expandImageTokens(doc.body).includes('aieb-img://')) {
      throw new Error('원고의 이미지 원본을 찾을 수 없습니다. 이미지 복구 후 동기화해 주세요.');
    }
  }
  const cache = readCache(account);
  const nextCache: SyncCache = {};
  const entries = await provider.list(DOCUMENTS);
  const files = new Map<string, { modified?: string }>();
  let migrated = false;
  for (const entry of entries) {
    if (entry.isDirectory) continue;
    if (entry.name === MARKER) {
      migrated = true;
      continue;
    }
    if (!entry.name.endsWith('.json')) continue;
    const id = entry.name.slice(0, -5);
    if (!validId(id)) throw new Error('클라우드 원고 ID가 올바르지 않습니다.');
    if (files.has(id)) throw new Error('같은 ID의 클라우드 원고가 여러 개 있습니다. 동기화를 중단했습니다.');
    files.set(id, { modified: entry.lastModified });
  }

  const remote = new Map<string, PortableDocument>();
  if (!migrated) {
    // A failed read must never be treated as an empty cloud workspace.
    const legacy = await provider.readText(LEGACY);
    if (legacy !== null) {
      const parsed = JSON.parse(legacy) as { documents?: unknown };
      if (!Array.isArray(parsed.documents)) throw new Error('기존 클라우드 작업공간 형식이 올바르지 않습니다.');
      for (const value of parsed.documents) {
        const doc = parseDocument(value);
        if (remote.has(doc.id)) throw new Error('기존 클라우드 원고 ID가 중복되었습니다.');
        remote.set(doc.id, doc);
      }
    }
  }

  const local = new Map(workspace.documents.map((doc) => [doc.id, doc]));
  const result = new Map(local);
  let pulledCount = 0;
  let pushedCount = 0;
  const pending = new Map<string, PortableDocument>();

  for (const [id, file] of files) {
    const previous = cache[id];
    const localDoc = local.get(id);
    if (file.modified && previous?.modified === file.modified && localDoc) {
      const hash = await fingerprint(portable(localDoc));
      if (hash !== previous.hash) pending.set(id, portable(localDoc));
      else nextCache[id] = previous;
      remote.delete(id);
      continue;
    }
    const raw = await provider.readText(DOCUMENTS + '/' + id + '.json');
    if (raw === null) throw new Error('동기화 중 클라우드 원고가 변경되었습니다. 다시 시도해 주세요.');
    const envelope = JSON.parse(raw) as { version?: unknown; document?: unknown };
    if (envelope.version !== 1) throw new Error('지원하지 않는 클라우드 원고 버전입니다.');
    const doc = parseDocument(envelope.document);
    if (doc.id !== id) throw new Error('클라우드 원고 ID가 일치하지 않습니다.');
    remote.set(id, doc);
  }

  for (const [id, remoteDoc] of remote) {
    const localDoc = local.get(id);
    const remoteHash = await fingerprint(remoteDoc);
    const localHash = localDoc ? await fingerprint(portable(localDoc)) : null;
    const base = cache[id]?.hash;
    if (!localDoc) {
      result.set(id, toLocal(remoteDoc));
      pulledCount++;
    } else if (localHash !== remoteHash) {
      if (base && remoteHash === base) {
        pending.set(id, portable(localDoc));
        continue;
      }
      if (base && localHash === base) {
        result.set(id, toLocal(remoteDoc, localDoc));
        pulledCount++;
      } else {
        // Preserve both edits when there is no common baseline or both sides changed.
        const conflictId = 'book-conflict-' + localHash;
        const conflict = { ...portable(localDoc), id: conflictId, title: localDoc.title + ' (충돌 사본)' };
        if (!result.has(conflictId)) result.set(conflictId, toLocal(conflict));
        result.set(id, toLocal(remoteDoc, localDoc));
        pending.set(conflictId, conflict);
        pulledCount++;
      }
    }
    const modified = files.get(id)?.modified;
    if (localHash === remoteHash) {
      nextCache[id] = { hash: remoteHash, ...(modified ? { modified } : {}) };
    } else if (cache[id]) {
      // Keep the previous baseline until the pulled version is saved locally.
      nextCache[id] = cache[id];
    }
    // Legacy documents are copied into the new layout before marking migration complete.
    if (!files.has(id)) pending.set(id, remoteDoc);
  }

  for (const [id, doc] of local) {
    if (!files.has(id) && !remote.has(id)) pending.set(id, portable(doc));
  }

  if (pending.size || !migrated) await provider.ensureDir([ROOT, DOCUMENTS]);
  for (const [id, doc] of pending) {
    await provider.writeText(DOCUMENTS + '/' + id + '.json', JSON.stringify({ version: 1, document: doc }), 'application/json');
    nextCache[id] = { hash: await fingerprint(doc) };
    pushedCount++;
  }
  if (!migrated) {
    await provider.writeText(DOCUMENTS + '/' + MARKER, JSON.stringify({ version: 1 }), 'application/json');
  }
  writeCache(account, nextCache);
  const documents = Array.from(result.values());
  const activeId = result.has(workspace.activeId) ? workspace.activeId : documents[0]?.id || '';
  return { workspace: { activeId, documents }, pulledCount, pushedCount };
};

// Keep edits made while a network request was in flight.
export const reconcileBookSync = (
  snapshot: BookWorkspace,
  current: BookWorkspace,
  incoming: BookWorkspace,
): BookWorkspace => {
  const before = new Map(snapshot.documents.map((doc) => [doc.id, doc]));
  const documents = new Map(current.documents.map((doc) => [doc.id, doc]));
  const same = (a: BookDocument | undefined, b: BookDocument | undefined) =>
    a === b || Boolean(a && b && JSON.stringify(portable(a)) === JSON.stringify(portable(b)));
  for (const doc of incoming.documents) {
    const local = documents.get(doc.id);
    const base = before.get(doc.id);
    if (same(local, base)) {
      documents.set(doc.id, doc);
    } else if (!same(doc, base) && !same(local, doc)) {
      // Keep the live editor untouched and retain the incoming version separately.
      const id = 'book-conflict-' + crypto.randomUUID();
      documents.set(id, { ...doc, id, title: doc.title + ' (충돌 사본)', filePath: null, fileDirty: false });
    }
  }
  return { activeId: current.activeId, documents: Array.from(documents.values()) };
};
