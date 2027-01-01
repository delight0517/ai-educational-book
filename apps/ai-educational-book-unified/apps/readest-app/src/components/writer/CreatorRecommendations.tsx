'use client';

import {useState} from 'react';
import {invoke} from '@tauri-apps/api/core';

type Recommendation = {
  id: string;
  title: string;
  author?: string;
  reason: string;
  exercise?: string;
  url?: string;
  tags?: string[];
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

export default function CreatorRecommendations({disabled, onInsert}: {
  disabled?: boolean;
  onInsert: (section: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [books, setBooks] = useState<Recommendation[]>([]);
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');

  async function refresh() {
    if (!isTauri()) {
      setMessage('플러그인 추천 책장은 AIEB 데스크톱 앱에서 열 수 있습니다.');
      return;
    }
    try {
      const result = await invoke<Recommendation[]>('aieb_creator_recommendations_list');
      setBooks(result);
      setMessage(result.length ? '' : '아직 저장된 추천이 없습니다. AIEB 플러그인으로 추천을 저장한 뒤 새로고침하세요.');
    } catch (error) {
      setMessage('추천 책장을 읽지 못했습니다. ' + String(error));
    }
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
        {books.filter(b=>[b.title,b.author,...(b.tags || [])].join(' ').toLowerCase().includes(query.toLowerCase())).map(b=>
          <article key={b.id} className="rounded border border-base-300 p-3">
            <h3 className="font-semibold">{b.title} {b.author && '· ' + b.author}</h3>
            <p className="text-sm">{b.reason}</p>
            {b.exercise && <p className="text-sm">적용 과제 · {b.exercise}</p>}
            <p className="text-xs opacity-70">{b.tags?.join(' · ')}</p>
            {b.url && /^https:\/\//i.test(b.url) && <a className="link text-sm" href={b.url} target="_blank" rel="noopener noreferrer">도서 정보</a>}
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
