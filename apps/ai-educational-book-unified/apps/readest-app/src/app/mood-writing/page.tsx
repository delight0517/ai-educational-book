'use client';

import { useRouter } from 'next/navigation';

export default function MoodWritingPage() {
  const router = useRouter();
  return (
    <main className='flex h-dvh flex-col'>
      <div className='border-base-300 flex shrink-0 items-center gap-3 border-b px-3 py-2'>
        <button type='button' className='btn btn-sm btn-ghost' onClick={() => router.push('/writer')}>
          ← AIEB 원고로
        </button>
        <span className='text-sm font-semibold'>기분 글쓰기</span>
      </div>
      <iframe title='기분 글쓰기' src='/mood-writing/index.html' className='min-h-0 w-full flex-1 border-0' />
    </main>
  );
}
