// AIEB plugin core: read-only document access + approval-gated TODO proposals.
// Zero dependencies. All state lives in the app's `ai_export` folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {saveRecommendation, listRecommendations, updateBookReading} from './recommendations.mjs';
import {addCreatorReadingList} from './creator-reading-list.mjs';

export const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;

export function defaultExportDir(env = process.env) {
  if (env.AIEB_EXPORT_DIR) return env.AIEB_EXPORT_DIR;
  const appData = process.platform === 'win32'
    ? (env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'))
    : process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Application Support')
      : (env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'));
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


export const DIMENSIONS = ['goal','conflict','antagonist','mystery','stakes','learning'];
const clean = (v,n) => typeof v === 'string' ? v.trim().slice(0,n) : '';
const aliases = {'은슈조':'은수저','은수조':'은수저'};
export function normalizeTitle(v) {
  const s = clean(v,160).normalize('NFKC').toLowerCase().replace(/\s+/g,'');
  return aliases[s] || s;
}
export function readProfile(dir) {
  const file=path.join(dir,'reader-profile.json');
  if (!fs.existsSync(file)) return {schema:'aieb.reader-profile.v1',feedbacks:[]};
  const p=JSON.parse(fs.readFileSync(file,'utf8'));
  if(p.schema!=='aieb.reader-profile.v1'||!Array.isArray(p.feedbacks)) throw Error('지원하지 않는 독서 프로필입니다.');
  return p;
}
export function saveFeedback(dir, input={}) {
  const titles=(Array.isArray(input.titles)?input.titles:[]).map(t=>clean(t,160)).filter(Boolean).slice(0,30);
  const review=clean(input.review,4000);
  if(!review) throw Error('review가 필요합니다.');
  const weights={};
  for(const d of DIMENSIONS) {
    const n=input.weights?.[d];
    if(typeof n==='number' && Number.isFinite(n)) weights[d]=Math.max(-2,Math.min(2,n));
  }
  if(!Object.keys(weights).length) throw Error('추천에 적용할 weights를 지정하세요.');
  const id=clean(input.id,80)||crypto.randomUUID();
  if(!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw Error('잘못된 후기 ID입니다.');
  const profile=readProfile(dir);
  const rec={id,titles,review,weights,updatedAt:new Date().toISOString()};
  profile.feedbacks=profile.feedbacks.filter(f=>f.id!==id).concat(rec).slice(-200);
  fs.mkdirSync(dir,{recursive:true});
  const target=path.join(dir,'reader-profile.json'), tmp=target+'.'+crypto.randomUUID()+'.tmp';
  try {fs.writeFileSync(tmp,JSON.stringify(profile,null,2),{mode:0o600});fs.renameSync(tmp,target);}
  finally {try{fs.unlinkSync(tmp)}catch{}}
  return {ok:true,id,feedbackCount:profile.feedbacks.length};
}

// Editorial estimates on a 0–3 scale. They are subjective and can be revised.
export const CATALOG = [
  {title:'강철의 연금술사',author:'아라카와 히로무',url:'https://m.yes24.com/goods/detail/1383126',scores:[3,3,3,2,3,3],why:'몸을 되찾으려는 목표와 국가의 음모가 연결되고, 힘의 대가를 묻습니다.',caution:'초반에는 에피소드형 사건도 있습니다.'},
  {title:'데스 노트',author:'오바 츠구미·오바타 타케시',url:'https://www.yes24.com/Product/Goods/3012758',scores:[3,3,3,3,3,1],why:'라이토와 L의 목표가 충돌하며 규칙과 추리가 다음 선택을 만듭니다.',caution:'도덕적 판단이 모호하고 대화·두뇌 싸움의 비중이 큽니다.'},
  {title:'약속의 네버랜드',author:'시라이 카이우·데미즈 포스카',url:'https://www.yes24.com/product/goods/51342163',scores:[3,3,3,3,3,2],why:'고아원에서 탈출하려는 아이들과 이를 막는 상대의 전략이 맞붙습니다.',caution:'초반 탈출 이후에는 전개 방식이 달라집니다.'},
  {title:'진격의 거인',author:'이사야마 하지메',url:'https://www.yes24.com/product/goods/8938578',scores:[3,3,3,3,3,2],why:'생존 목표와 세계의 비밀이 결합되며 적대 관계가 복잡해집니다.',caution:'잔혹한 장면과 전쟁 묘사가 많습니다.'},
  {title:'20세기 소년',author:'우라사와 나오키',url:'https://m.yes24.com/goods/detail/67346069',scores:[3,3,3,3,3,2],why:'과거의 기억과 현재의 사건을 연결하며 정체불명의 적을 추적합니다.',caution:'인물과 시간대가 많아 전개가 느리게 느껴질 수 있습니다.'},
];
export function recommendManga(dir,{limit=5,exclude=[]}={}) {
  const profile=readProfile(dir);
  const weights=Object.fromEntries(DIMENSIONS.map(d=>[d,0]));
  const seen=new Set((Array.isArray(exclude)?exclude:[]).map(normalizeTitle));
  for(const f of profile.feedbacks) {
    for(const t of f.titles||[]) seen.add(normalizeTitle(t));
    for(const d of DIMENSIONS) if(Number.isFinite(f.weights?.[d])) weights[d]+=Math.max(-2,Math.min(2,f.weights[d]));
  }
  for(const d of DIMENSIONS) weights[d]=Math.max(-4,Math.min(4,weights[d]));
  const recommendations=CATALOG.filter(b=>!seen.has(normalizeTitle(b.title)))
    .map(b=>({...b,score:b.scores.reduce((s,v,i)=>s+v*(1+weights[DIMENSIONS[i]]),0)}))
    .sort((a,b)=>b.score-a.score).slice(0,Math.max(1,Math.min(20,Math.floor(Number(limit)||5))));
  return {feedbackCount:profile.feedbacks.length,weights,recommendations,
    note:'점수는 서사 요소에 대한 편집상 추정이며 취향에 따라 달라집니다.'};
}


export const DIMENSIONS = ['goal','conflict','antagonist','mystery','stakes','learning'];
const clean = (v,n) => typeof v === 'string' ? v.trim().slice(0,n) : '';
const aliases = {'은슈조':'은수저','은수조':'은수저'};
export function normalizeTitle(v) {
  const s = clean(v,160).normalize('NFKC').toLowerCase().replace(/\s+/g,'');
  return aliases[s] || s;
}
export function readProfile(dir) {
  const file=path.join(dir,'reader-profile.json');
  if (!fs.existsSync(file)) return {schema:'aieb.reader-profile.v1',feedbacks:[]};
  const p=JSON.parse(fs.readFileSync(file,'utf8'));
  if(p.schema!=='aieb.reader-profile.v1'||!Array.isArray(p.feedbacks)) throw Error('지원하지 않는 독서 프로필입니다.');
  return p;
}
export function saveFeedback(dir, input={}) {
  const titles=(Array.isArray(input.titles)?input.titles:[]).map(t=>clean(t,160)).filter(Boolean).slice(0,30);
  const review=clean(input.review,4000);
  if(!review) throw Error('review가 필요합니다.');
  const weights={};
  for(const d of DIMENSIONS) {
    const n=input.weights?.[d];
    if(typeof n==='number' && Number.isFinite(n)) weights[d]=Math.max(-2,Math.min(2,n));
  }
  if(!Object.keys(weights).length) throw Error('추천에 적용할 weights를 지정하세요.');
  const id=clean(input.id,80)||crypto.randomUUID();
  if(!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw Error('잘못된 후기 ID입니다.');
  const profile=readProfile(dir);
  const rec={id,titles,review,weights,updatedAt:new Date().toISOString()};
  profile.feedbacks=profile.feedbacks.filter(f=>f.id!==id).concat(rec).slice(-200);
  fs.mkdirSync(dir,{recursive:true});
  const target=path.join(dir,'reader-profile.json'), tmp=target+'.'+crypto.randomUUID()+'.tmp';
  try {fs.writeFileSync(tmp,JSON.stringify(profile,null,2),{mode:0o600});fs.renameSync(tmp,target);}
  finally {try{fs.unlinkSync(tmp)}catch{}}
  return {ok:true,id,feedbackCount:profile.feedbacks.length};
}

// Editorial estimates on a 0–3 scale. They are subjective and can be revised.
export const CATALOG = [
  {title:'강철의 연금술사',author:'아라카와 히로무',url:'https://m.yes24.com/goods/detail/1383126',scores:[3,3,3,2,3,3],why:'몸을 되찾으려는 목표와 국가의 음모가 연결되고, 힘의 대가를 묻습니다.',caution:'초반에는 에피소드형 사건도 있습니다.'},
  {title:'데스 노트',author:'오바 츠구미·오바타 타케시',url:'https://www.yes24.com/Product/Goods/3012758',scores:[3,3,3,3,3,1],why:'라이토와 L의 목표가 충돌하며 규칙과 추리가 다음 선택을 만듭니다.',caution:'도덕적 판단이 모호하고 대화·두뇌 싸움의 비중이 큽니다.'},
  {title:'약속의 네버랜드',author:'시라이 카이우·데미즈 포스카',url:'https://www.yes24.com/product/goods/51342163',scores:[3,3,3,3,3,2],why:'고아원에서 탈출하려는 아이들과 이를 막는 상대의 전략이 맞붙습니다.',caution:'초반 탈출 이후에는 전개 방식이 달라집니다.'},
  {title:'진격의 거인',author:'이사야마 하지메',url:'https://www.yes24.com/product/goods/8938578',scores:[3,3,3,3,3,2],why:'생존 목표와 세계의 비밀이 결합되며 적대 관계가 복잡해집니다.',caution:'잔혹한 장면과 전쟁 묘사가 많습니다.'},
  {title:'20세기 소년',author:'우라사와 나오키',url:'https://m.yes24.com/goods/detail/67346069',scores:[3,3,3,3,3,2],why:'과거의 기억과 현재의 사건을 연결하며 정체불명의 적을 추적합니다.',caution:'인물과 시간대가 많아 전개가 느리게 느껴질 수 있습니다.'},
];
export function recommendManga(dir,{limit=5,exclude=[]}={}) {
  const profile=readProfile(dir);
  const weights=Object.fromEntries(DIMENSIONS.map(d=>[d,0]));
  const seen=new Set((Array.isArray(exclude)?exclude:[]).map(normalizeTitle));
  for(const f of profile.feedbacks) {
    for(const t of f.titles||[]) seen.add(normalizeTitle(t));
    for(const d of DIMENSIONS) if(Number.isFinite(f.weights?.[d])) weights[d]+=Math.max(-2,Math.min(2,f.weights[d]));
  }
  for(const d of DIMENSIONS) weights[d]=Math.max(-4,Math.min(4,weights[d]));
  const recommendations=CATALOG.filter(b=>!seen.has(normalizeTitle(b.title)))
    .map(b=>({...b,score:b.scores.reduce((s,v,i)=>s+v*(1+weights[DIMENSIONS[i]]),0)}))
    .sort((a,b)=>b.score-a.score).slice(0,Math.max(1,Math.min(20,Math.floor(Number(limit)||5))));
  return {feedbackCount:profile.feedbacks.length,weights,recommendations,
    note:'점수는 서사 요소에 대한 편집상 추정이며 취향에 따라 달라집니다.'};
}

export const TOOLS = [
  {
    name:'aieb_update_book_reading',
    description:'추천 도서를 읽고 싶은 책, 읽는 중, 읽음으로 표시하고 개인 독후감을 저장합니다.',
    inputSchema:{type:'object',properties:{id:{type:'string'},status:{type:'string',enum:['want','reading','read']},review:{type:'string'}},required:['id','status']},
    run:(dir,a)=>updateBookReading(dir,a)
  },
  {
    name:'aieb_save_reading_feedback',
    description:'사용자가 제공한 개인 독서 후기를 로컬에 저장합니다. 작품별 평가를 추정하지 말고 명시된 취향을 weights에 -2~2로 지정하세요.',
    inputSchema:{type:'object',properties:{
      id:{type:'string'}, titles:{type:'array',items:{type:'string'}}, review:{type:'string'},
      weights:{type:'object',properties:Object.fromEntries(DIMENSIONS.map(d=>[d,{type:'number',minimum:-2,maximum:2}]))}
    },required:['review','weights']},
    run:(dir,a)=>saveFeedback(dir,a)
  },
  {
    name:'aieb_read_reader_profile',
    description:'로컬 개인 독서 후기와 선호 기준을 조회합니다.',
    inputSchema:{type:'object',properties:{}},
    run:(dir)=>readProfile(dir)
  },
  {
    name:'aieb_recommend_manga',
    description:'저장된 개인 후기의 선호 가중치로 만화 추천 순위를 다시 계산합니다. 이미 후기 남긴 작품은 제외합니다.',
    inputSchema:{type:'object',properties:{limit:{type:'number'},exclude:{type:'array',items:{type:'string'}}}},
    run:(dir,a)=>recommendManga(dir,a)
  },
  {
    name:'aieb_add_creator_reading_list',
    description:'사용자가 윤서 PD 만화 추천 목록 저장을 요청하면 다섯 권의 추천과 적용 과제를 AIEB 책장에 저장합니다. 같은 제목·저자는 갱신합니다.',
    inputSchema:{type:'object',properties:{}},
    run:(dir)=>addCreatorReadingList(dir)
  },
  {
    name: 'aieb_save_book_recommendation',
    description: '사용자가 저장을 요청한 책 추천을 AIEB 로컬 추천 책장에 저장합니다. 같은 제목·저자는 갱신합니다. 실제 도서 정보와 개인별 추천 이유를 사용하세요.',
    inputSchema: {
      type:'object',
      properties:{
        title:{type:'string'}, author:{type:'string'}, reason:{type:'string'},
        url:{type:'string'}, exercise:{type:'string'}, tags:{type:'array',items:{type:'string'}}
      },
      required:['title','reason']
    },
    run:(dir,a)=>saveRecommendation(dir,a)
  },
  {
    name:'aieb_list_book_recommendations',
    description:'AIEB 로컬 추천 책장을 검색합니다. 본문 전체 없이 추천 메타데이터와 적용 과제를 반환합니다.',
    inputSchema:{type:'object',properties:{query:{type:'string'},limit:{type:'number'}}},
    run:(dir,a)=>listRecommendations(dir,a)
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

