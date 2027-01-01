'use client';

import {useRouter} from 'next/navigation';

export default function CreatorStudioPage() {
  const router = useRouter();
  return (
    <main className="flex h-dvh flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-base-300 px-3 py-2">
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => router.push('/writer')}>
          ← AIEB 원고로
        </button>
        <span className="text-sm font-semibold">크리에이터 기획실</span>
      </div>
      <iframe title="윤서 PD 크리에이터 기획실" src="/creator-studio/index.html" className="min-h-0 w-full flex-1 border-0" />
    </main>
  );
}
