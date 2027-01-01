'use client';

import { useEffect, useState } from 'react';
import { openExternalUrl } from '@/utils/open';

export default function StudyPauseReminder() {
  const [hidden, setHidden] = useState(true);
  const [language, setLanguage] = useState('en');
  useEffect(() => {
    try { setHidden(window.localStorage.getItem('study-pause-dismissed') === '1'); }
    catch { setHidden(false); }
    setLanguage(navigator.language.toLowerCase().split('-')[0] || 'en');
  }, []);
  const text = language === 'ko'
    ? ['공부 중 잠깐 멈춤', '다음 영상 전에 방금 배운 것을 한 문장으로 떠올려 보세요.', '10초 연습', '닫기']
    : language === 'ja'
      ? ['勉強中のひと休み', '次の動画の前に、学んだことを一文で思い出しましょう。', '10秒練習', '閉じる']
      : ['Study pause', 'Before the next clip, recall one thing you just learned.', 'Try 10 seconds', 'Dismiss'];
  if (hidden) return null;
  return (
    <aside className='mx-4 my-2 flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm' aria-label={text[0]}>
      <div className='grow'>
        <strong>{text[0]}</strong>
        <p>{text[1]}</p>
      </div>
      <button type='button' className='btn btn-sm' onClick={() => openExternalUrl('https://reflection-detox-lab.rogan2534.chatgpt.site/campaign/' + (['ko', 'ja'].includes(language) ? language : 'en') + '/study?src=aieb')}>{text[2]}</button>
      <button type='button' className='btn btn-sm' onClick={() => {
        setHidden(true);
        try { window.localStorage.setItem('study-pause-dismissed', '1'); } catch {}
      }}>{text[3]}</button>
    </aside>
  );
}
