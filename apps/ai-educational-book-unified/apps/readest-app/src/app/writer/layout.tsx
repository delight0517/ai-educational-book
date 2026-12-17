import type { ReactNode } from 'react';
import WritingStatsTracker from '@/components/writer/WritingStatsTracker';

export default function WriterLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <WritingStatsTracker />
    </>
  );
}
