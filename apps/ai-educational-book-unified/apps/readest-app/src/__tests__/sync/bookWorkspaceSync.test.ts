import { webcrypto } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canMoveBookDocument, listBookPages, moveBookDocument, type BookDocument, type BookWorkspace } from '@/services/bookDocuments';
import { reconcileBookSync, syncBookDocuments } from '@/services/sync/bookWorkspaceSync';

const root = '/AI-Educational-Book';
const folder = root + '/documents-v1';
const legacy = root + '/manuscripts_workspace.json';

const doc = (id: string, body: string): BookDocument => ({
  id, title: id, body, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
  filePath: 'C:/private/' + id, fileDirty: false, legacyMirrorRevision: 'private',
});
const workspace = (...documents: BookDocument[]): BookWorkspace => ({
  activeId: documents[0]?.id || '', documents,
});

class MemoryStore {
  files = new Map<string, { text: string; modified: string }>();
  writes: string[] = [];
  reads: string[] = [];
  tick = 0;
  async list(path: string) {
    return Array.from(this.files.entries())
      .filter(([key]) => key.startsWith(path + '/'))
      .map(([key, value]) => ({
        name: key.slice(path.length + 1), path: key, isDirectory: false, lastModified: value.modified,
      }));
  }
  async readText(path: string) {
    this.reads.push(path);
    return this.files.get(path)?.text ?? null;
  }
  async writeText(path: string, text: string) {
    this.writes.push(path);
    this.files.set(path, { text, modified: String(++this.tick) });
  }
  async ensureDir() {}
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
});

describe('page hierarchy', () => {
  it('moves subtrees and rejects missing parents and cycles', () => {
    const initial = workspace(doc('a', ''), doc('b', ''), doc('c', ''));
    const nested = moveBookDocument(moveBookDocument(initial, 'b', 'a'), 'c', 'b');
    expect(listBookPages(nested.documents).map((p) => [p.document.id, p.depth])).toEqual([['a', 0], ['b', 1], ['c', 2]]);
    expect(canMoveBookDocument(nested, 'a', 'c')).toBe(false);
    expect(moveBookDocument(nested, 'a', 'missing')).toBe(nested);
    expect(listBookPages([{ ...doc('a', ''), parentId: 'b' }, { ...doc('b', ''), parentId: 'a' }, { ...doc('c', ''), parentId: 'missing' }]).map((p) => p.depth)).toEqual([0, 0, 0]);
  });
  it('preserves divergent parent moves in a conflict copy', async () => {
    const store = new MemoryStore();
    const initial = workspace(doc('a', ''), doc('b', ''), doc('c', ''));
    await syncBookDocuments(store, initial, 'account');
    const envelope = JSON.parse(store.files.get(folder + '/b.json')!.text);
    envelope.document.parentId = 'c';
    await store.writeText(folder + '/b.json', JSON.stringify(envelope));
    const result = await syncBookDocuments(store, moveBookDocument(initial, 'b', 'a'), 'account');
    expect(result.workspace.documents.find((d) => d.id === 'b')?.parentId).toBe('c');
    expect(result.workspace.documents.find((d) => d.id.startsWith('book-conflict-'))?.parentId).toBe('a');
  });
  it('syncs parent changes and reads legacy root pages', async () => {
    const store = new MemoryStore();
    const initial = workspace(doc('a', ''), doc('b', ''));
    await syncBookDocuments(store, initial, 'account');
    const moved = moveBookDocument(initial, 'b', 'a');
    expect((await syncBookDocuments(store, moved, 'account')).pushedCount).toBe(1);
    localStorage.clear();
    const pulled = await syncBookDocuments(store, workspace(), 'other');
    expect(pulled.workspace.documents.find((d) => d.id === 'b')?.parentId).toBe('a');
    expect(pulled.workspace.documents.find((d) => d.id === 'a')?.parentId).toBeUndefined();
  });
});

describe('AIEB document sync', () => {
  it('uploads independent pages without local paths and skips unchanged pages', async () => {
    const store = new MemoryStore();
    const initial = workspace(doc('book-a', 'A'), doc('book-b', 'B'));
    const first = await syncBookDocuments(store, initial, 'account');
    expect(first.pushedCount).toBe(2);
    expect(store.files.get(folder + '/book-a.json')?.text).not.toContain('C:/private');
    store.writes = [];
    store.reads = [];
    const second = await syncBookDocuments(store, initial, 'account');
    expect(second.pushedCount).toBe(0);
    expect(store.writes).toEqual([]);
    // The first pass after upload obtains Drive's modification timestamps.
    store.reads = [];
    await syncBookDocuments(store, initial, 'account');
    expect(store.reads).toEqual([]);
    const changed = workspace(doc('book-a', 'changed'), doc('book-b', 'B'));
    const third = await syncBookDocuments(store, changed, 'account');
    expect(third.pushedCount).toBe(1);
    expect(store.writes).toEqual([folder + '/book-a.json']);
  });

  it('pulls remote edits and retains local file bindings', async () => {
    const store = new MemoryStore();
    const initial = workspace(doc('book-a', 'A'));
    await syncBookDocuments(store, initial, 'account');
    await syncBookDocuments(store, initial, 'account');
    const envelope = JSON.parse(store.files.get(folder + '/book-a.json')!.text);
    envelope.document.body = 'remote';
    await store.writeText(folder + '/book-a.json', JSON.stringify(envelope));
    const result = await syncBookDocuments(store, initial, 'account');
    expect(result.pulledCount).toBe(1);
    expect(result.workspace.documents[0]).toMatchObject({ body: 'remote', filePath: 'C:/private/book-a', fileDirty: true });
  });

  it('keeps both versions when two devices edit the same page', async () => {
    const store = new MemoryStore();
    const initial = workspace(doc('book-a', 'A'));
    await syncBookDocuments(store, initial, 'account');
    await syncBookDocuments(store, initial, 'account');
    const envelope = JSON.parse(store.files.get(folder + '/book-a.json')!.text);
    envelope.document.body = 'remote';
    await store.writeText(folder + '/book-a.json', JSON.stringify(envelope));
    const result = await syncBookDocuments(store, workspace(doc('book-a', 'local')), 'account');
    expect(result.workspace.documents.map((d) => d.body).sort()).toEqual(['local', 'remote']);
    expect(result.pushedCount).toBe(1);
  });

  it('migrates the legacy workspace without deleting it', async () => {
    const store = new MemoryStore();
    await store.writeText(legacy, JSON.stringify(workspace(doc('book-a', 'A'), doc('book-b', 'B'))));
    const result = await syncBookDocuments(store, workspace(doc('book-a', 'A')), 'account');
    expect(result.workspace.documents.map((d) => d.id).sort()).toEqual(['book-a', 'book-b']);
    expect(store.files.has(legacy)).toBe(true);
    expect(store.files.has(folder + '/_schema.json')).toBe(true);
  });

  it('does not seed or mark migration after a failed legacy read', async () => {
    const store = new MemoryStore();
    store.readText = async () => { throw new Error('offline'); };
    await expect(syncBookDocuments(store, workspace(doc('book-a', 'A')), 'account')).rejects.toThrow('offline');
    expect(store.writes).toEqual([]);
  });

  it('rejects corrupt remote documents before writing', async () => {
    const store = new MemoryStore();
    await store.writeText(folder + '/_schema.json', '{}');
    await store.writeText(folder + '/book-a.json', '{');
    store.writes = [];
    await expect(syncBookDocuments(store, workspace(doc('book-a', 'A')), 'account')).rejects.toThrow();
    expect(store.writes).toEqual([]);
  });

  it('preserves edits made while syncing', () => {
    const snapshot = workspace(doc('book-a', 'A'));
    const current = workspace(doc('book-a', 'typing'));
    const incoming = workspace(doc('book-a', 'remote'));
    const result = reconcileBookSync(snapshot, current, incoming);
    expect(result.documents.map((d) => d.body).sort()).toEqual(['remote', 'typing']);
  });
});
