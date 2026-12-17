'use client';

import { useEffect, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import { extractTextFromPdfFile } from '@/services/chat/chatContextService';
import {
  buildMeaningCards,
  shuffleCards,
  type MeaningCard,
} from '@/services/quiz/benjaminFranklin';
import styles from './BenjaminFranklinMode.module.css';

interface SavedText {
  id: string;
  title: string;
  body: string;
}

interface BenjaminFranklinModeProps {
  activeNote: SavedText;
  allNotes: SavedText[];
  onClose: () => void;
}

const STORAGE_KEY = 'aieb:benjamin-franklin:last-text';
const MAX_SAVED_TEXT = 120_000;
const RECOMMENDED_TEXT = {
  title: '추천 연습 글: 작은 관찰에서 시작하기',
  body: [
    '어느 날 한 사람이 길가의 작은 씨앗을 발견했다.',
    '그는 씨앗을 흙에 심고, 비가 오지 않는 날에는 물을 주었다.',
    '며칠 뒤 뿌리가 아래로 뻗고, 새싹은 햇빛을 향해 올라왔다.',
    '작은 돌봄이 이어지자 씨앗은 마침내 그늘을 드리우는 나무가 되었다.',
  ].join('\n\n'),
};

const PALETTES = [styles['pink'], styles['blue'], styles['mint'], styles['lilac'], styles['peach']];

export default function BenjaminFranklinMode({
  activeNote,
  allNotes,
  onClose,
}: BenjaminFranklinModeProps) {
  const [title, setTitle] = useState(activeNote.title || '새 글');
  const [text, setText] = useState('');
  const [deck, setDeck] = useState<MeaningCard[]>([]);
  const [assembled, setAssembled] = useState<MeaningCard[]>([]);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [imageName, setImageName] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved) as { title?: unknown; text?: unknown };
      if (typeof parsed.title === 'string' && typeof parsed.text === 'string') {
        setTitle(parsed.title);
        setText(parsed.text);
      }
    } catch {
      // Ignore an invalid local draft and keep the current note available.
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ title, text: text.slice(0, MAX_SAVED_TEXT) }),
      );
    } catch {
      // Storage can be unavailable in private browsing; the game still works in memory.
    }
  }, [title, text]);

  useEffect(() => {
    if (!imageUrl) return;
    return () => URL.revokeObjectURL(imageUrl);
  }, [imageUrl]);

  const isComplete = deck.length === 0 && assembled.length > 0;

  const startFrom = (nextTitle: string, nextText: string) => {
    setTitle(nextTitle);
    setText(nextText);
    setDeck([]);
    setAssembled([]);
    setError('');
    setStatus('');
  };

  const handlePdf = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const extracted = await extractTextFromPdfFile(file);
      if (!extracted.content.trim()) {
        setError(
          'PDF에서 선택 가능한 텍스트를 찾지 못했습니다. 스캔 PDF라면 OCR로 변환한 텍스트를 붙여넣어 주세요.',
        );
        return;
      }
      startFrom(file.name.replace(/\.pdf$/iu, '') || 'PDF 글', extracted.content);
      setStatus('PDF 텍스트를 이 기기에서 추출했습니다.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'PDF를 읽지 못했습니다.');
    } finally {
      setBusy(false);
      if (pdfInputRef.current) pdfInputRef.current.value = '';
    }
  };

  const handleImage = (file?: File) => {
    if (!file) return;
    setImageName(file.name);
    setImageUrl(URL.createObjectURL(file));
    setError(
      '현재 앱에는 이미지 OCR 기능이 없습니다. 이미지에서 텍스트를 복사한 뒤 아래 글 상자에 붙여넣으면 이어서 플레이할 수 있습니다.',
    );
  };

  const prepareGame = () => {
    const cards = buildMeaningCards(text);
    if (cards.length < 2) {
      setError(
        '글의 흐름을 맞추려면 의미 카드가 2장 이상 필요합니다. 문단을 나누거나 글을 더 추가해 주세요.',
      );
      return;
    }
    setDeck(shuffleCards(cards));
    setAssembled([]);
    setError('');
    setStatus(`${cards.length}장의 카드가 펼쳐졌습니다. 첫 문장부터 이어 보세요.`);
  };

  const connectCard = (cardId: string) => {
    const card = deck.find((item) => item.id === cardId);
    if (!card) return;
    const expectedIndex = assembled.length;
    if (card.index !== expectedIndex) {
      setStatus('아직 이 카드가 이어질 차례가 아닙니다. 앞뒤 흐름을 살펴보세요.');
      return;
    }

    setAssembled((current) => [...current, card]);
    setDeck((current) => current.filter((item) => item.id !== cardId));
    setStatus(
      expectedIndex + 1 === assembled.length + deck.length
        ? '글의 흐름을 모두 완성했습니다!'
        : '좋아요. 카드가 부드럽게 이어졌습니다.',
    );
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (draggedId) connectCard(draggedId);
    setDraggedId(null);
  };

  return (
    <div className={styles['backdrop']}>
      <section className={styles['panel']} aria-labelledby='benjamin-franklin-title'>
        <header className={styles['header']}>
          <div>
            <p className={styles['eyebrow']}>읽은 글의 흐름을 다시 잇는 게임</p>
            <h1 id='benjamin-franklin-title'>📜 벤저민 프랭클린 모드</h1>
          </div>
          <button
            type='button'
            className={styles['close']}
            onClick={onClose}
            aria-label='모드 닫기'
          >
            닫기
          </button>
        </header>

        {deck.length === 0 ? (
          <div className={styles['setup']}>
            <p className={styles['intro']}>
              글을 의미 단위 카드로 나누고, 원래 흐름에 맞게 연결해 보세요.
            </p>
            <div className={styles['sources']}>
              <button
                type='button'
                onClick={() => startFrom(activeNote.title, activeNote.body)}
                disabled={!activeNote.body.trim()}
              >
                현재 노트 이어하기
              </button>
              <label>
                이전 글 이어하기
                <select
                  value=''
                  onChange={(event) => {
                    const note = allNotes.find((item) => item.id === event.target.value);
                    if (note) startFrom(note.title, note.body);
                  }}
                >
                  <option value=''>저장된 글 선택</option>
                  {allNotes
                    .filter((note) => note.body.trim())
                    .map((note) => (
                      <option key={note.id} value={note.id}>
                        {note.title || '제목 없는 글'}
                      </option>
                    ))}
                </select>
              </label>
              <button
                type='button'
                onClick={() => startFrom(RECOMMENDED_TEXT.title, RECOMMENDED_TEXT.body)}
              >
                ✨ 추천 연습 글로 시작하기
              </button>
              <button type='button' onClick={() => pdfInputRef.current?.click()} disabled={busy}>
                {busy ? 'PDF 읽는 중…' : 'PDF 가져오기'}
              </button>
              <input
                ref={pdfInputRef}
                className={styles['hiddenInput']}
                type='file'
                accept='.pdf,application/pdf'
                onChange={(event) => void handlePdf(event.target.files?.[0])}
              />
              <button type='button' onClick={() => imageInputRef.current?.click()}>
                스크린샷 / 이미지 가져오기
              </button>
              <input
                ref={imageInputRef}
                className={styles['hiddenInput']}
                type='file'
                accept='image/*'
                onChange={(event) => handleImage(event.target.files?.[0])}
              />
            </div>

            {imageName && (
              <div className={styles['imageImport']}>
                {imageUrl && <img src={imageUrl} alt={`가져온 이미지: ${imageName}`} />}
                <p className={styles['helper']}>
                  선택한 이미지: {imageName}. 앱에 로컬 OCR이 없어, 이미지에서 복사한 텍스트를 글
                  상자에 붙여넣어 주세요.
                </p>
              </div>
            )}
            <label className={styles['titleLabel']}>
              글 제목
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={160}
              />
            </label>
            <label className={styles['textLabel']}>
              글 본문 붙여넣기
              <textarea
                value={text}
                onChange={(event) => setText(event.target.value)}
                rows={9}
                placeholder='읽은 글을 붙여넣으세요. 빈 줄로 문단을 구분하면 문단 단위 카드가 만들어집니다.'
              />
            </label>
            {error && (
              <p className={styles['error']} role='alert'>
                {error}
              </p>
            )}
            {status && (
              <p className={styles['status']} role='status'>
                {status}
              </p>
            )}
            <button
              type='button'
              className={styles['primary']}
              onClick={prepareGame}
              disabled={busy || !text.trim()}
            >
              카드 펼치기
            </button>
          </div>
        ) : (
          <div className={styles['game']}>
            <div className={styles['gameMeta']}>
              <p>
                {title} · 연결 {assembled.length}/{assembled.length + deck.length}
              </p>
              <button
                type='button'
                onClick={() => {
                  setDeck([]);
                  setAssembled([]);
                  setStatus('');
                }}
              >
                글 바꾸기
              </button>
            </div>
            {status && (
              <p className={styles['status']} role='status' aria-live='polite'>
                {status}
              </p>
            )}
            {!isComplete ? (
              <>
                <div className={styles['table']}>
                  <div className={styles['spread']} aria-label='순서를 고를 카드'>
                    {deck.map((card, index) => (
                      <button
                        key={card.id}
                        type='button'
                        draggable
                        onDragStart={() => setDraggedId(card.id)}
                        onDragEnd={() => setDraggedId(null)}
                        onClick={() => connectCard(card.id)}
                        className={`${styles['card']} ${PALETTES[card.group % PALETTES.length]}`}
                        style={{ '--card-index': index } as CSSProperties}
                        aria-label={`카드 ${index + 1}: ${card.text}`}
                      >
                        {card.text}
                      </button>
                    ))}
                  </div>
                  <div
                    className={styles['dropZone']}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={handleDrop}
                    aria-label='여기에 다음 카드를 놓거나 아래 카드 버튼을 선택하세요'
                  >
                    <span>여기로 카드를 끌어 연결</span>
                    <strong>{assembled.length + 1}번째 흐름 카드</strong>
                  </div>
                </div>
                <div className={styles['sequence']} aria-label='지금까지 이어 붙인 카드'>
                  {assembled.map((card, index) => (
                    <div
                      key={card.id}
                      className={`${styles['card']} ${PALETTES[card.group % PALETTES.length]} ${styles['snapped']}`}
                    >
                      <small>{index + 1}</small>
                      {card.text}
                    </div>
                  ))}
                </div>
                <p className={styles['helper']}>
                  카드를 선택하거나 테이블 아래로 끌어 놓으세요. 키보드 사용 시 탭한 뒤 Enter 또는
                  Space를 누르면 연결됩니다.
                </p>
              </>
            ) : (
              <div className={styles['complete']}>
                <h2>글의 흐름을 완성했어요!</h2>
                <p>{assembled.length}장의 카드가 원래 순서로 이어졌습니다.</p>
                <button type='button' className={styles['primary']} onClick={prepareGame}>
                  다시 섞어 플레이
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
