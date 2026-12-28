'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { loadBookWorkspace } from '@/services/bookDocuments';

export default function HomePage() {
  const router = useRouter();
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadBookWorkspace().then((workspace) => {
      if (cancelled) return;
      const active = workspace.documents.find((document) => document.id === workspace.activeId);
      const targetId = active?.id || workspace.documents[0]?.id;
      router.replace(targetId ? `/writer?bookId=${encodeURIComponent(targetId)}` : '/writer');
    }).catch(() => {
      if (!cancelled) setError(true);
    });
    return () => { cancelled = true; };
  }, [router]);

  return (
    <main className='flex min-h-screen items-center justify-center'>
      <p role={error ? 'alert' : 'status'}>
        {error ? '원고를 불러오지 못했습니다. 앱을 다시 열어 주세요.' : '원고를 불러오는 중…'}
      </p>
    </main>
  );
}
