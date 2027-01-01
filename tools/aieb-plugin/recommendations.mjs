import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const clean = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
export function saveRecommendation(dir, input = {}) {
  const title = clean(input.title, 160);
  const author = clean(input.author, 120);
  const reason = clean(input.reason, 1200);
  if (!title || !reason) throw new Error('title과 reason이 필요합니다.');
  const url = clean(input.url, 1000);
  if (url) {
    let parsed;
    try { parsed = new URL(url); } catch { throw new Error('올바른 HTTPS 도서 링크를 입력하세요.'); }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('HTTPS 도서 링크만 허용합니다.');
  }
  const id = 'rec-' + crypto.createHash('sha256').update(title.normalize('NFKC').toLowerCase() + '\n' + author.normalize('NFKC').toLowerCase()).digest('hex').slice(0, 24);
  const folder = path.join(dir, 'creator-recommendations');
  fs.mkdirSync(folder, {recursive:true});
  const file = path.join(folder, id + '.json');
  let previous;
  try { previous = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const now = new Date().toISOString();
  const record = {
    schema:'aieb.creator-recommendation.v1', id, title, author, reason, url,
    exercise:clean(input.exercise, 1200),
    tags:(Array.isArray(input.tags) ? input.tags : []).map(v=>clean(v, 40)).filter(Boolean).slice(0, 8),
    readingStatus: ['want','reading','read'].includes(previous?.readingStatus) ? previous.readingStatus : 'want',
    review: typeof previous?.review === 'string' ? previous.review : '',
    reviewUpdatedAt:previous?.reviewUpdatedAt || null,
    createdAt:previous?.createdAt || now, updatedAt:now
  };
  const tmp = file + '.' + crypto.randomUUID() + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify(record, null, 2), {encoding:'utf8', mode:0o600});
    fs.renameSync(tmp, file);
  } finally { try { fs.unlinkSync(tmp); } catch {} }
  return {ok:true, id, title, updated:!!previous, destination:'AIEB 추천 책장'};
}

export function listRecommendations(dir, {query, limit = 30} = {}) {
  const folder = path.join(dir, 'creator-recommendations');
  if (!fs.existsSync(folder)) return {count:0, recommendations:[]};
  const q = clean(query, 160).toLowerCase();
  const recommendations = fs.readdirSync(folder)
    .filter(f => /^rec-[a-f0-9]{24}\.json$/.test(f))
    .map(f => { try { return JSON.parse(fs.readFileSync(path.join(folder, f), 'utf8')); } catch { return null; } })
    .filter(r => r?.schema === 'aieb.creator-recommendation.v1' && (!q || [r.title,r.author,r.reason,...(r.tags || [])].join(' ').toLowerCase().includes(q)))
    .sort((a,b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
    .slice(0, Math.max(1, Math.min(200, Math.floor(Number(limit) || 30))));
  return {count:recommendations.length, recommendations};
}

export function updateBookReading(dir, {id, status, review} = {}) {
  if (!/^rec-[a-f0-9]{24}$/.test(String(id || ''))) throw Error('올바른 추천 ID가 필요합니다.');
  if (!['want','reading','read'].includes(status)) throw Error('읽기 상태가 올바르지 않습니다.');
  if (review !== undefined && typeof review !== 'string') throw Error('후기는 문자열이어야 합니다.');
  const file=path.join(dir,'creator-recommendations',id+'.json');
  const book=JSON.parse(fs.readFileSync(file,'utf8'));
  if(book.schema!=='aieb.creator-recommendation.v1'||book.id!==id) throw Error('추천 기록이 올바르지 않습니다.');
  book.readingStatus=status;
  if(review!==undefined) {book.review=review.trim().slice(0,8000);book.reviewUpdatedAt=new Date().toISOString();}
  book.updatedAt=new Date().toISOString();
  const tmp=file+'.'+crypto.randomUUID()+'.tmp';
  try{fs.writeFileSync(tmp,JSON.stringify(book,null,2),{mode:0o600});fs.renameSync(tmp,file);}
  finally{try{fs.unlinkSync(tmp)}catch{}}
  return book;
}
