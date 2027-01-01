'use client';

import {useState} from 'react';
import {invoke} from '@tauri-apps/api/core';

const dimensions = [
  ['goal','뚜렷한 목표'], ['conflict','갈등'], ['antagonist','적대 인물'],
  ['mystery','수수께끼'], ['stakes','선택의 결과'], ['learning','배울 점'],
] as const;

type Feedback = {id:string; titles:string[]; review:string; weights:Record<string,number>};
type Recommendation = {
  id: string;
  title: string;
  author?: string;
  reason: string;
  exercise?: string;
  url?: string;
  tags?: string[];
  readingStatus?: "want" | "reading" | "read";
  review?: string;
};

const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function toMarkdown(book: Recommendation) {
  return [
    '## 추천 도서 — ' + book.title,
    book.author ? '저자: ' + book.author : '',
    '추천 이유: ' + (book.reason || ''),
    book.exercise ? '적용 과제: ' + book.exercise : '',
    book.url && /^https:\/\//i.test(book.url) ? '도서 정보: ' + book.url : '',
    book.tags?.length ? '태그: ' + book.tags.join(', ') : '',
  ].filter(Boolean).join('\n');
}

function ReadingControls({book, onSaved, onQuiz}: {
  book:Recommendation; onSaved:(book:Recommendation)=>void; onQuiz:(book:Recommendation)=>Promise<void>;
}) {
  const [status,setStatus]=useState(book.readingStatus || 'want');
  const [review,setReview]=useState(book.review || '');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  async function save() {
    setBusy(true);
    try {
      const result=await invoke<Recommendation>('aieb_book_reading_update',{id:book.id,status,review});
      onSaved(result);setMessage('읽기 기록을 저장했습니다.');
    } catch(e) {setMessage('저장 실패 · '+String(e));}
    finally {setBusy(false);}
  }
  return <div className="mt-2 space-y-2">
    <label className="flex items-center gap-2 text-sm">읽기 상태
      <select className="select select-sm select-bordered" value={status} onChange={e=>setStatus(e.target.value as typeof status)}>
        <option value="want">읽고 싶은 책</option><option value="reading">읽는 중</option><option value="read">읽은 책</option>
      </select>
    </label>
    {status==='read' && <textarea className="textarea textarea-bordered w-full" value={review}
      placeholder="독후감 · 기억에 남은 점, 아쉬운 점, 적용할 점" onChange={e=>setReview(e.target.value)} />}
    <button type="button" className="btn btn-sm" disabled={busy} onClick={()=>void save()}>읽기 기록 저장</button>
    <button type="button" className="btn btn-sm" disabled={busy || book.readingStatus!=='read' || !book.review?.trim() || status!=='read' || review!==book.review}
      onClick={()=>void onQuiz(book).catch(e=>setMessage('복습 열기 실패 · '+String(e)))}>독후감으로 복습 퀴즈</button>
    {message && <p role="status" className="text-sm">{message}</p>}
  </div>;
}

export default function CreatorRecommendations({disabled, onInsert, onQuiz}: {
  disabled?: boolean;
  onInsert: (section: string) => void;
  onQuiz: (book:Recommendation) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [books, setBooks] = useState<Recommendation[]>([]);
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [titles, setTitles] = useState('');
  const [review, setReview] = useState('');
  const [weights, setWeights] = useState<Record<string,number>>({});
  const [editingId, setEditingId] = useState<string | undefined>(undefined);

  async function refresh() {
    if (!isTauri()) {
      setMessage('플러그인 추천 책장은 AIEB 데스크톱 앱에서 열 수 있습니다.');
      return;
    }
    try {
      const result = await invoke<Recommendation[]>('aieb_creator_recommendations_list');
      setBooks(result);
      const profile = await invoke<{feedbacks:Feedback[]}>('aieb_reader_profile_get');
      setFeedbacks(profile.feedbacks);
      setMessage(result.length ? '' : '아직 저장된 추천이 없습니다. AIEB 플러그인으로 추천을 저장한 뒤 새로고침하세요.');
    } catch (error) {
      setMessage('추천 책장을 읽지 못했습니다. ' + String(error));
    }
  }

  async function saveReview() {
    if (!isTauri()) return;
    try {
      await invoke('aieb_reader_feedback_save', {feedback:{
        id:editingId, titles:titles.split(',').map(s=>s.trim()).filter(Boolean), review, weights
      }});
      setTitles(''); setReview(''); setWeights({}); setEditingId(undefined);
      await refresh(); setMessage('후기를 저장했습니다. 플러그인의 만화 추천에 반영됩니다.');
    } catch (error) { setMessage('후기 저장 실패 · ' + String(error)); }
  }

  return (
    <section className="my-2 rounded-lg border border-base-300 p-3">
      <button type="button" className="btn btn-sm btn-outline" onClick={() => {
        setOpen(!open);
        if (!open) void refresh();
      }}>📚 플러그인 추천 책장 {open ? '접기' : '열기'}</button>
      {open && <div className="mt-3 space-y-3">
        <div className="flex flex-wrap gap-2">
          <input className="input input-sm input-bordered" placeholder="제목·저자·태그 검색" value={query} onChange={e=>setQuery(e.target.value)} />
          <button type="button" className="btn btn-sm" onClick={()=>void refresh()}>새로고침</button>
        </div>
        {message && <p role="status" className="text-sm">{message}</p>}
        <details className="rounded border border-base-300 p-3">
          <summary className="cursor-pointer font-semibold">개인 독서 후기와 추천 기준</summary>
          <div className="mt-3 space-y-2">
            <label className="text-sm">후기 JSON 불러오기
              <input type="file" accept=".json,application/json" className="file-input file-input-sm block"
                onChange={async e=>{
                  const file=e.target.files?.[0]; if (!file) return;
                  try {
                    const data=JSON.parse(await file.text());
                    if (typeof data.review!=='string' || !Array.isArray(data.titles) || !data.weights) throw Error('형식 오류');
                    setEditingId(typeof data.id==='string' && /^[A-Za-z0-9_-]{1,80}$/.test(data.id) ? data.id : undefined); setTitles(data.titles.filter((v:unknown)=>typeof v==='string').join(', '));
                    setReview(data.review); setWeights(data.weights); setMessage('후기를 불러왔습니다. 확인 후 저장하세요.');
                  } catch { setMessage('후기 JSON 형식을 확인하세요.'); }
                  e.target.value='';
                }} />
            </label>
            <input className="input input-bordered w-full" placeholder="작품명 (쉼표로 구분)" value={titles} onChange={e=>setTitles(e.target.value)} />
            <textarea className="textarea textarea-bordered w-full" placeholder="어떤 점이 재미있었거나 아쉬웠나요?" value={review} onChange={e=>setReview(e.target.value)} />
            {dimensions.map(([key,label])=><label key={key} className="flex items-center gap-2 text-sm">
              {label}<select className="select select-sm select-bordered" value={weights[key] || 0}
                onChange={e=>setWeights({...weights,[key]:Number(e.target.value)})}>
                <option value={-2}>매우 덜 중요</option><option value={-1}>덜 중요</option>
                <option value={0}>중립</option><option value={1}>중요</option><option value={2}>매우 중요</option>
              </select>
            </label>)}
            <button type="button" className="btn btn-sm" disabled={!review.trim() || !Object.values(weights).some(Boolean) || !isTauri()} onClick={()=>void saveReview()}>후기 저장</button>
            {editingId && <button type="button" className="btn btn-sm" onClick={()=>{setEditingId(undefined);setTitles('');setReview('');setWeights({});}}>편집 취소</button>}
            {feedbacks.map(f=><article key={f.id} className="rounded border border-base-300 p-2">
              <b>{f.titles.join(', ') || '독서 후기'}</b><p className="text-sm">{f.review}</p>
              <button type="button" className="btn btn-xs" onClick={()=>{setEditingId(f.id);setTitles(f.titles.join(', '));setReview(f.review);setWeights(f.weights);}}>수정</button>
            </article>)}
          </div>
        </details>
        {books.filter(b=>[b.title,b.author,...(b.tags || [])].join(' ').toLowerCase().includes(query.toLowerCase())).map(b=>
          <article key={b.id} className="rounded border border-base-300 p-3">
            <h3 className="font-semibold">{b.title} {b.author && '· ' + b.author}</h3>
            <p className="text-sm">{b.reason}</p>
            {b.exercise && <p className="text-sm">적용 과제 · {b.exercise}</p>}
            <p className="text-xs opacity-70">{b.tags?.join(' · ')}</p>
            {b.url && /^https:\/\//i.test(b.url) && <a className="link text-sm" href={b.url} target="_blank" rel="noopener noreferrer">도서 정보</a>}
            <ReadingControls book={b} onSaved={updated=>setBooks(prev=>prev.map(item=>item.id===updated.id?updated:item))} onQuiz={onQuiz} />
            <button type="button" className="btn btn-sm ml-2" disabled={disabled} onClick={()=>{
              onInsert(toMarkdown(b));
              setMessage('현재 원고에 추천 메모를 추가했습니다.');
            }}>원고에 넣기</button>
          </article>
        )}
      </div>}
    </section>
  );
}
