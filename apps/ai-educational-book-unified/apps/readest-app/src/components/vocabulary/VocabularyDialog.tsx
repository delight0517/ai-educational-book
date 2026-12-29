import React, { useEffect, useState } from 'react';
import Dialog from '@/components/Dialog';
import { useEnv } from '@/context/EnvContext';
import { useTranslation } from '@/hooks/useTranslation';
import { useVocabularyStore } from '@/store/vocabularyStore';
import { initVocabularySync } from '@/services/vocabulary/vocabularySync';
import VocabularyView from './VocabularyView';
import StudyCards from './StudyCards';

const DIALOG_ID = 'vocabulary_window';

export const setVocabularyDialogVisible = (visible: boolean, tab: 'words' | 'cards' = 'words') => {
  document
    .getElementById(DIALOG_ID)
    ?.dispatchEvent(new CustomEvent('setDialogVisibility', { detail: { visible, tab } }));
};

/** The vocabulary builder window (#789): review looked-up words and export them. */
export const VocabularyDialog: React.FC = () => {
  const _ = useTranslation();
  const { appService } = useEnv();
  const [isOpen, setIsOpen] = useState(false);
  const [tab, setTab] = useState<'words' | 'cards'>('words');
  const entries = useVocabularyStore((state) => state.entries);

  useEffect(() => {
    const el = document.getElementById(DIALOG_ID);
    const handle = (event: Event) => {
      const { visible, tab: requestedTab } = (
        event as CustomEvent<{
          visible: boolean;
          tab?: 'words' | 'cards';
        }>
      ).detail;
      setTab(requestedTab === 'cards' ? 'cards' : 'words');
      setIsOpen(visible);
    };
    el?.addEventListener('setDialogVisibility', handle);
    return () => el?.removeEventListener('setDialogVisibility', handle);
  }, []);

  useEffect(() => {
    if (!isOpen || !appService) return;
    void useVocabularyStore
      .getState()
      .load(appService)
      .then(() => initVocabularySync());
  }, [isOpen, appService]);

  return (
    <Dialog
      id={DIALOG_ID}
      isOpen={isOpen}
      title={_('Vocabulary')}
      onClose={() => {
        setIsOpen(false);
        setTab('words');
      }}
      boxClassName='sm:h-[85%]! sm:w-[760px]! sm:max-w-[90vw]!'
      contentClassName='px-4! sm:px-6! flex flex-col min-h-0'
    >
      {isOpen && (
        <>
          <div className='mb-3 flex flex-wrap gap-2' role='group' aria-label='단어와 학습 카드'>
            <button
              type='button'
              aria-pressed={tab === 'words'}
              className={tab === 'words' ? 'btn btn-contrast' : 'btn btn-ghost eink-bordered'}
              onClick={() => setTab('words')}
            >
              {_('Vocabulary')}
            </button>
            <button
              type='button'
              aria-pressed={tab === 'cards'}
              className={tab === 'cards' ? 'btn btn-contrast' : 'btn btn-ghost eink-bordered'}
              onClick={() => setTab('cards')}
            >
              플래시 카드
            </button>
          </div>
          {tab === 'words' ? (
            <VocabularyView onOpenBook={() => setIsOpen(false)} />
          ) : (
            <StudyCards appService={appService} vocabulary={Object.values(entries)} />
          )}
        </>
      )}
    </Dialog>
  );
};

export default VocabularyDialog;
