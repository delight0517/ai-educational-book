// AIEB plugin core: read-only document access + approval-gated TODO proposals.
// Zero dependencies. All state lives in the app's `ai_export` folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;

export function defaultExportDir(env = process.env) {
  if (env.AIEB_EXPORT_DIR) return env.AIEB_EXPORT_DIR;
  const appData = env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appData, 'com.delight0517.ai-educational-book', 'ai_export');
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function loadDocuments(dir) {
  const file = path.join(dir, 'documents.json');
  if (!fs.existsSync(file)) {
    throw new Error('documents.json이 없습니다. AIEB 앱을 한 번 실행하고 작성기를 열어 주세요.');
  }
  const snap = readJson(file);
  return { exportedAt: snap.exportedAt, documents: Array.isArray(snap.documents) ? snap.documents : [] };
}

const dayOf = (iso) => (typeof iso === 'string' ? iso.slice(0, 10) : '');

export function listDocuments(dir, { date, since, until, query, limit = 50 } = {}) {
  const { exportedAt, documents } = loadDocuments(dir);
  const q = query ? String(query).toLowerCase() : '';
  const out = documents
    .filter((d) => {
      if (date && dayOf(d.createdAt) !== date && dayOf(d.updatedAt) !== date) return false;
      if (since && String(d.updatedAt || '') < since) return false;
      if (until && String(d.createdAt || '') > until) return false;
      if (q && !`${d.title}\n${d.body}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
    .slice(0, Math.max(1, Math.min(Number(limit) || 50, 200)))
    .map((d) => ({
      id: d.id,
      title: d.title,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      parentId: d.parentId ?? null,
      chars: (d.body || '').length,
    }));
  return { exportedAt, count: out.length, documents: out };
}

export function readDocument(dir, id, maxChars = 20000) {
  const { exportedAt, documents } = loadDocuments(dir);
  const doc = documents.find((d) => d.id === id);
  if (!doc) throw new Error(`문서를 찾지 못했습니다: ${id}`);
  const body = doc.body || '';
  const cap = Math.max(1, Number(maxChars) || 20000);
  return {
    exportedAt,
    id: doc.id,
    title: doc.title,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    parentId: doc.parentId ?? null,
    chars: body.length,
    truncated: body.length > cap,
    body: body.slice(0, cap),
  };
}

function listRecords(subdir) {
  if (!fs.existsSync(subdir)) return [];
  return fs
    .readdirSync(subdir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try {
        return readJson(path.join(subdir, f));
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
}

export function listOutbox(dir, status) {
  const records = listRecords(path.join(dir, 'outbox')).filter((r) => !status || r.status === status);
  return { count: records.length, requests: records };
}

/**
 * Called by an AI session AFTER it wrote `section` into the For AI note with
 * for_ai_notes_upsert. The app then marks the lines as ✅TODO.
 */
export function confirmDelivery(dir, { requestId, noteId, revision }) {
  if (!SAFE_ID.test(String(requestId || ''))) throw new Error('request_id가 올바르지 않습니다.');
  if (!noteId || typeof noteId !== 'string') throw new Error('note_id(For AI 노트 id)가 필요합니다.');
  const file = path.join(dir, 'outbox', `${requestId}.json`);
  if (!fs.existsSync(file)) throw new Error(`대기열에 없는 요청입니다: ${requestId}`);
  const rec = readJson(file);
  if (rec.status !== 'pending') throw new Error(`이미 처리된 요청입니다 (${rec.status}).`);
  rec.status = 'delivered';
  rec.deliveredAt = new Date().toISOString();
  rec.deliveredNoteId = noteId;
  if (revision !== undefined) rec.deliveredRevision = revision;
  writeAtomic(file, rec);
  return { ok: true, requestId, status: rec.status };
}

/**
 * AI-initiated write: only drops a proposal file. Nothing reaches For AI until
 * the user approves it inside the AIEB app.
 */
export function proposeTodo(dir, { docId, items, reason }) {
  const list = (Array.isArray(items) ? items : [])
    .map((s) => String(s).trim())
    .filter(Boolean)
    .slice(0, 50);
  if (list.length === 0) throw new Error('items가 비어 있습니다.');
  let docTitle = '';
  if (docId) {
    const doc = loadDocuments(dir).documents.find((d) => d.id === docId);
    if (!doc) throw new Error(`문서를 찾지 못했습니다: ${docId}`);
    docTitle = doc.title || '';
  }
  const id = `prop-${crypto.randomUUID().replace(/-/g, '')}`;
  const record = {
    id,
    status: 'proposed',
    createdAt: new Date().toISOString(),
    docId: docId || null,
    docTitle,
    items: list,
    reason: reason ? String(reason).slice(0, 300) : '',
    source: 'aieb-plugin',
  };
  writeAtomic(path.join(dir, 'proposals', `${id}.json`), record);
  return { ok: true, proposalId: id, status: 'proposed', note: 'AIEB 앱에서 사용자가 승인하면 For AI에 기록됩니다.' };
}

/**
 * 독서 토론 노트: AI가 요약한 결과를 책 이름·범위와 함께 Markdown 파일로 남긴다.
 * For AI나 앱 문서는 건드리지 않고 ai_export/discussions 아래에 새 파일만 만든다.
 */
export function saveDiscussion(dir, { title, book, range, summary, transcript }) {
  const clean = (s, n) => String(s ?? '').trim().slice(0, n);
  const one = (s) => clean(s, 200).replace(/\s+/g, ' ');
  const data = {
    id: `talk-${crypto.randomUUID().replace(/-/g, '')}`,
    createdAt: new Date().toISOString(),
    title: one(title) || '독서 토론',
    book: one(book),
    range: one(range),
    summary: clean(summary, 20000),
    transcript: clean(transcript, 200000),
  };
  if (!data.summary && !data.transcript) throw new Error('summary나 transcript가 필요합니다.');
  const folder = path.join(dir, 'discussions');
  writeAtomic(path.join(folder, `${data.id}.json`), data);
  const md = [
    `# ${data.title}`, '', data.createdAt.slice(0, 10),
    ...(data.book ? [`책: ${data.book}`] : []), ...(data.range ? [`범위: ${data.range}`] : []),
    '', '## 요약', data.summary, '', '## 받아 적은 글', data.transcript, '',
  ].join('\n');
  fs.writeFileSync(path.join(folder, `${data.id}.md`), md, 'utf8');
  return { ok: true, id: data.id, file: path.join(folder, `${data.id}.md`) };
}

export function listDiscussions(dir, { book } = {}) {
  const notes = listRecords(path.join(dir, 'discussions')).filter((n) => !book || String(n.book).includes(book));
  return { count: notes.length, notes };
}

export const TOOLS = [
  {
    name: 'aieb_save_discussion',
    description: '독서 토론 받아쓰기를 요약한 노트를 저장(쓰기). 책 이름(book)과 언급된 쪽/장 범위(range)를 함께 남긴다. 없는 내용은 만들지 말 것.',
    inputSchema: {
      type: 'object',
      properties: { title: { type: 'string' }, book: { type: 'string' }, range: { type: 'string' }, summary: { type: 'string' }, transcript: { type: 'string' } },
    },
    run: (dir, a) => saveDiscussion(dir, a),
  },
  {
    name: 'aieb_list_discussions',
    description: '저장한 독서 토론 노트 목록(읽기 전용). book으로 거를 수 있다.',
    inputSchema: { type: 'object', properties: { book: { type: 'string' } } },
    run: (dir, a) => listDiscussions(dir, a),
  },
  {
    name: 'aieb_list_documents',
    description: 'AIEB 작성기 문서 목록(읽기 전용). date=YYYY-MM-DD(생성/수정일), since/until=ISO, query=본문·제목 검색.',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string' },
        since: { type: 'string' },
        until: { type: 'string' },
        query: { type: 'string' },
        limit: { type: 'number' },
      },
    },
    run: (dir, a) => listDocuments(dir, a),
  },
  {
    name: 'aieb_read_document',
    description: 'AIEB 작성기 문서 본문 읽기(읽기 전용).',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, max_chars: { type: 'number' } },
      required: ['id'],
    },
    run: (dir, a) => readDocument(dir, a.id, a.max_chars),
  },
  {
    name: 'aieb_list_outbox',
    description: 'For AI로 아직 전달되지 않은(pending) TODO 요청 목록. section 필드가 For AI 노트에 넣을 마크다운이다.',
    inputSchema: { type: 'object', properties: { status: { type: 'string' } } },
    run: (dir, a) => listOutbox(dir, a.status),
  },
  {
    name: 'aieb_confirm_delivery',
    description:
      'pending 요청의 section을 for_ai_notes_upsert로 For AI "AIEB" 노트에 실제로 기록한 뒤에만 호출. 앱이 해당 줄을 ✅TODO로 표시한다.',
    inputSchema: {
      type: 'object',
      properties: { request_id: { type: 'string' }, note_id: { type: 'string' }, revision: {} },
      required: ['request_id', 'note_id'],
    },
    run: (dir, a) => confirmDelivery(dir, { requestId: a.request_id, noteId: a.note_id, revision: a.revision }),
  },
  {
    name: 'aieb_propose_todo',
    description: 'AIEB 문서에서 TODO로 옮길 항목을 제안(쓰기). 사용자가 앱에서 승인해야 For AI에 기록된다.',
    inputSchema: {
      type: 'object',
      properties: { doc_id: { type: 'string' }, items: { type: 'array', items: { type: 'string' } }, reason: { type: 'string' } },
      required: ['items'],
    },
    run: (dir, a) => proposeTodo(dir, { docId: a.doc_id, items: a.items, reason: a.reason }),
  },
];
