import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listDocuments, readDocument, listOutbox, confirmDelivery, proposeTodo } from '../lib.mjs';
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
  assert.ok(list.result.tools.some(t => t.name === 'aieb_save_book_recommendation'));
  const bad = handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'aieb_read_document', arguments: { id: 'zzz' } } }, dir);
  assert.equal(bad.result.isError, true);
  const ok = handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'aieb_list_documents', arguments: { date: '2026-12-18' } } }, dir);
  assert.match(ok.result.content[0].text, /book-1/);
});


test('book recommendations persist, deduplicate and validate', () => {
  const dir = fixture();
  const call = (name, args) => handle({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}},dir).result;
  const book = {title:'바쿠만',author:'오바 츠구미',reason:'연재 기획',tags:['만화'],url:'https://example.com/book'};
  assert.equal(call('aieb_save_book_recommendation',book).isError, undefined);
  const second = JSON.parse(call('aieb_save_book_recommendation',{...book,reason:'새 메모'}).content[0].text);
  assert.equal(second.updated,true);
  const list = JSON.parse(call('aieb_list_book_recommendations',{query:'바쿠만'}).content[0].text);
  assert.equal(list.count,1);
  assert.equal(list.recommendations[0].reason,'새 메모');
  assert.equal(call('aieb_save_book_recommendation',{...book,url:'file:///etc/passwd'}).isError,true);
  assert.equal(call('aieb_save_book_recommendation',{title:'x'}).isError,true);
});

test('creator reading list seeds five books without duplicates', () => {
  const dir = fixture();
  const call = name => handle({jsonrpc:'2.0',id:1,method:'tools/call',params:{name}},dir).result;
  assert.equal(call('aieb_add_creator_reading_list').isError, undefined);
  call('aieb_add_creator_reading_list');
  const list = JSON.parse(call('aieb_list_book_recommendations').content[0].text);
  assert.equal(list.count,5);
  assert.ok(list.recommendations.some(b=>b.title==='바쿠만'));
});

test('reading feedback persists and changes recommendations', () => {
  const dir=fixture();
  const call=(name,args={})=>handle({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}},dir).result;
  const save=call('aieb_save_reading_feedback',{id:'review-1',titles:['바쿠만','은슈조'],review:'목표와 적대가 뚜렷한 편 선호',weights:{goal:2,antagonist:2,conflict:2}});
  assert.equal(save.isError,undefined);
  const profile=JSON.parse(call('aieb_read_reader_profile').content[0].text);
  assert.equal(profile.feedbacks.length,1);
  const rec=JSON.parse(call('aieb_recommend_manga').content[0].text);
  assert.equal(rec.weights.antagonist,2);
  assert.ok(rec.recommendations.length>0);
  call('aieb_save_reading_feedback',{id:'review-1',titles:['바쿠만'],review:'수정',weights:{mystery:1}});
  assert.equal(JSON.parse(call('aieb_read_reader_profile').content[0].text).feedbacks.length,1);
  assert.equal(call('aieb_save_reading_feedback',{review:'x',weights:{}}).isError,true);
});

test('reading state and review survive recommendation refresh',()=>{
  const dir=fixture();
  const call=(name,args)=>handle({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}},dir).result;
  const saved=JSON.parse(call('aieb_save_book_recommendation',{title:'테스트',reason:'추천'}).content[0].text);
  assert.equal(call('aieb_update_book_reading',{id:saved.id,status:'read',review:'내 독후감'}).isError,undefined);
  call('aieb_save_book_recommendation',{title:'테스트',reason:'갱신'});
  const books=JSON.parse(call('aieb_list_book_recommendations',{}).content[0].text).recommendations;
  assert.equal(books[0].readingStatus,'read');assert.equal(books[0].review,'내 독후감');
  assert.equal(call('aieb_update_book_reading',{id:'../x',status:'read'}).isError,true);
});

test('recommended manga are added to want list',()=>{
  const dir=fixture();
  const call=(name,args={})=>handle({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}},dir).result;
  const rec=JSON.parse(call('aieb_recommend_manga',{limit:2}).content[0].text);
  const books=JSON.parse(call('aieb_list_book_recommendations',{}).content[0].text).recommendations;
  assert.equal(books.length,2);
  assert.ok(books.every(b=>b.readingStatus==='want'));
  assert.ok(rec.recommendations.every(b=>books.some(x=>x.id===b.id)));
});
