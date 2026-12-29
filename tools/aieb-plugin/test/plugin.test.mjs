import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listDocuments, readDocument, listOutbox, confirmDelivery, proposeTodo, proposeCards } from '../lib.mjs';
import { handle } from '../server.mjs';

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aieb-plugin-'));
  fs.writeFileSync(
    path.join(dir, 'documents.json'),
    JSON.stringify({
      exportedAt: '2026-12-18T10:00:00.000Z',
      documents: [
        { id: 'book-1', title: '후원', body: 'buy me a coffee', createdAt: '2026-12-18T05:39:41.500Z', updatedAt: '2026-12-18T07:40:24.933Z', parentId: null },
        { id: 'book-2', title: '옛 글', body: '예전', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z', parentId: 'book-1' },
      ],
    }),
  );
  return dir;
}

test('lists today documents by date and searches body', () => {
  const dir = fixture();
  assert.deepEqual(listDocuments(dir, { date: '2026-12-18' }).documents.map((d) => d.id), ['book-1']);
  assert.equal(listDocuments(dir, { query: '예전' }).count, 1);
  assert.equal(listDocuments(dir, { query: '예전' }).documents[0].parentId, 'book-1');
});

test('reads one document and truncates on request', () => {
  const dir = fixture();
  const r = readDocument(dir, 'book-1', 5);
  assert.equal(r.body, 'buy m');
  assert.equal(r.truncated, true);
  assert.throws(() => readDocument(dir, 'nope'));
});

test('proposal only writes a proposed file and needs a known document', () => {
  const dir = fixture();
  const r = proposeTodo(dir, { docId: 'book-1', items: ['a', ' b '], reason: 'test' });
  const rec = JSON.parse(fs.readFileSync(path.join(dir, 'proposals', `${r.proposalId}.json`), 'utf8'));
  assert.equal(rec.status, 'proposed');
  assert.deepEqual(rec.items, ['a', 'b']);
  assert.equal(rec.docTitle, '후원');
  assert.throws(() => proposeTodo(dir, { docId: 'missing', items: ['x'] }));
  assert.throws(() => proposeTodo(dir, { items: [] }));
});

test('confirm_delivery flips only pending requests and validates ids', () => {
  const dir = fixture();
  fs.mkdirSync(path.join(dir, 'outbox'));
  fs.writeFileSync(path.join(dir, 'outbox', 'req-1.json'), JSON.stringify({ id: 'req-1', status: 'pending', createdAt: '2026-12-18T00:00:00.000Z', items: ['a'] }));
  assert.equal(listOutbox(dir, 'pending').count, 1);
  assert.throws(() => confirmDelivery(dir, { requestId: '../x', noteId: 'n' }));
  assert.throws(() => confirmDelivery(dir, { requestId: 'req-1', noteId: '' }));
  assert.equal(confirmDelivery(dir, { requestId: 'req-1', noteId: 'note-9', revision: 7 }).status, 'delivered');
  assert.equal(listOutbox(dir, 'pending').count, 0);
  assert.throws(() => confirmDelivery(dir, { requestId: 'req-1', noteId: 'note-9' }));
});

test('mcp handler lists tools and returns tool errors as isError', () => {
  const dir = fixture();
  const list = handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, dir);
  assert.equal(list.result.tools.length, 6);
  const bad = handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'aieb_read_document', arguments: { id: 'zzz' } } }, dir);
  assert.equal(bad.result.isError, true);
  const ok = handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'aieb_list_documents', arguments: { date: '2026-12-18' } } }, dir);
  assert.match(ok.result.content[0].text, /book-1/);
});

test('card proposals require a real excerpt and valid cards', () => {
  const dir = fixture();
  const result = proposeCards(dir, { docId: 'book-1', excerpt: 'buy me', cards: [{ front: '뜻?', back: '나를 사라' }] });
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'card-proposals', result.proposalId + '.json'), 'utf8'));
  assert.equal(saved.status, 'proposed');
  assert.equal(saved.cards.length, 1);
  assert.throws(() => proposeCards(dir, { docId: 'book-1', excerpt: 'invented', cards: [{ front: 'Q', back: 'A' }] }));
  assert.throws(() => proposeCards(dir, { docId: 'book-1', excerpt: 'buy me', cards: [{ front: '', back: 'A' }] }));
});
