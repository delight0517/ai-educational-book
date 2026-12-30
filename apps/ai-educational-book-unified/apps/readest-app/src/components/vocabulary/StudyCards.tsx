import React, { useEffect, useMemo, useState } from 'react';
import type { AppService } from '@/types/system';
import type { VocabularyEntry } from '@/services/vocabulary/types';
import { isTauriAppPlatform } from '@/services/environment';
import { supabase } from '@/utils/supabase';
import { openExternalUrl } from '@/utils/open';
import {
  cardCloudEnabled, cloudflareOrigin, setCloudflareToken, hasCloudflareToken, clearCloudflareToken, listCloudProposals, resolveCloudProposal,
} from '@/services/aiebCardCloud';
import {
  FLASHCARD_FILE,
  dueCards,
  makeCard,
  mergeStudyCards,
  parseStudyFile,
  parseCardRows,
  quizOptions,
  rateCard,
  type Rating,
  type StudyCard,
} from '@/services/flashcards';

interface CardProposal {
  id: string;
  docTitle: string;
  excerpt: string;
  deck: string;
  cards: { front: string; back: string }[];
  cloud?: boolean;
}

function validProposal(p: CardProposal): boolean {
  return (
    typeof p?.id === 'string' &&
    /^[A-Za-z0-9_-]{1,80}$/.test(p.id) &&
    typeof p.docTitle === 'string' &&
    typeof p.excerpt === 'string' &&
    typeof p.deck === 'string' &&
    Array.isArray(p.cards) &&
    p.cards.length > 0 &&
    p.cards.length <= 100 &&
    p.cards.every(
      (c) =>
        typeof c?.front === 'string' &&
        c.front.trim().length > 0 &&
        c.front.length <= 4000 &&
        typeof c.back === 'string' &&
        c.back.trim().length > 0 &&
        c.back.length <= 12000,
    )
  );
}

interface Props {
  appService: AppService | null | undefined;
  vocabulary: VocabularyEntry[];
}

const ratings: { value: Rating; label: string }[] = [
  { value: 'again', label: '다시' },
  { value: 'hard', label: '어려움' },
  { value: 'good', label: '좋음' },
  { value: 'easy', label: '쉬움' },
];
const button = 'btn btn-contrast eink-bordered min-h-11';
const secondary = 'btn btn-ghost eink-bordered min-h-11';

export default function StudyCards({ appService, vocabulary }: Props) {
  const [cards, setCards] = useState<StudyCard[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [mode, setMode] = useState<'cards' | 'review' | 'quiz'>('cards');
  const [deck, setDeck] = useState('');
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [newDeck, setNewDeck] = useState('기본');
  const [rows, setRows] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmBatch, setConfirmBatch] = useState(false);
  const [proposals, setProposals] = useState<CardProposal[]>([]);
  const [cloudUser, setCloudUser] = useState('');
  const [connectionKey, setConnectionKey] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [choice, setChoice] = useState('');
  const [walk, setWalk] = useState(false);
  const [audio, setAudio] = useState(false);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    let active = true;
    setLoaded(false);
    setError('');
    if (!appService) return;
    void (async () => {
      try {
        const data = (await appService.exists(FLASHCARD_FILE, 'Data'))
          ? parseStudyFile((await appService.readFile(FLASHCARD_FILE, 'Data', 'text')) as string)
              .cards
          : [];
        if (active) {
          setCards(data);
          setLoaded(true);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : String(cause));
      }
    })();
    return () => {
      active = false;
    };
  }, [appService]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const decks = useMemo(() => [...new Set(cards.map((card) => card.deck))].sort(), [cards]);
  const filtered = useMemo(
    () => cards.filter((card) => !deck || card.deck === deck),
    [cards, deck],
  );
  const due = useMemo(() => dueCards(cards, now, deck), [cards, now, deck]);
  const current = due[0];
  const options = current ? quizOptions(current, filtered) : [];

  useEffect(() => {
    setRevealed(false);
    setChoice('');
  }, [current?.id, mode]);

  useEffect(() => {
    if (!audio || mode === 'cards' || !current || !('speechSynthesis' in window)) return;
    const utterance = new SpeechSynthesisUtterance(revealed ? current.back : current.front);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    return () => window.speechSynthesis.cancel();
  }, [audio, mode, current, revealed]);

  const save = async (next: StudyCard[]) => {
    if (!appService || !loaded || busy) return false;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await appService.writeFile(
        FLASHCARD_FILE,
        'Data',
        JSON.stringify({ version: 1, cards: next }),
      );
      setCards(next);
      setNow(Date.now());
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return false;
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!cardCloudEnabled) return;
    if (cloudflareOrigin) {
      setCloudUser(hasCloudflareToken() ? 'cloudflare' : '');
      return;
    }
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (active) setCloudUser(data.user?.id || '');
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_, session) => {
      setCloudUser(session?.user.id || '');
      setProposals((list) => list.filter((p) => !p.cloud));
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  const signInCloud = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      setPassword('');
      setMessage('카드 클라우드 계정에 로그인했습니다.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const refreshCloud = async () => {
    try {
      const list = await listCloudProposals();
      const mapped = list.map((p) => ({
        id: p.id, deck: p.deck, cards: p.cards, docTitle: p.aieb_passages.title,
        excerpt: p.aieb_passages.body, cloud: true,
      })).filter(validProposal);
      setProposals((existing) => [...existing.filter((p) => !p.cloud), ...mapped]);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const refreshProposals = async () => {
    if (!isTauriAppPlatform()) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const list = await invoke<CardProposal[]>('aieb_card_proposals_list');
      setProposals(list.filter(validProposal));
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  useEffect(() => {
    if (loaded && isTauriAppPlatform()) void refreshProposals();
  }, [loaded]);

  const resolveProposal = async (proposal: CardProposal, approve: boolean) => {
    if (busy) return;
    try {
      if (approve) {
        const sources = new Set(cards.map((card) => card.source));
        const incoming = proposal.cards.flatMap((card, index) => {
          const source = `plugin:${proposal.id}:${index}`;
          return sources.has(source)
            ? []
            : [makeCard(card.front, card.back, proposal.deck, source)];
        });
        if (incoming.length && !(await save([...incoming, ...cards]))) return;
      }
      if (proposal.cloud) {
        await resolveCloudProposal(proposal.id, approve);
      } else {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('aieb_card_proposal_resolve', { id: proposal.id, approve });
      }
      setProposals((list) => list.filter((p) => p.id !== proposal.id));
      setMessage(approve ? '제안 카드를 저장했습니다.' : '제안을 거절했습니다.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!front.trim() || !back.trim()) return;
    const next = editing
      ? cards.map((card) =>
          card.id === editing
            ? { ...card, front: front.trim(), back: back.trim(), deck: newDeck.trim() || '기본' }
            : card,
        )
      : [makeCard(front, back, newDeck), ...cards];
    if (await save(next)) {
      setFront('');
      setBack('');
      setEditing(null);
      setMessage('카드를 저장했습니다.');
    }
  };

  const addRows = async () => {
    try {
      const incoming = parseCardRows(rows, newDeck);
      if (await save([...incoming, ...cards])) {
        setRows('');
        setMessage(`${incoming.length}개 카드를 저장했습니다.`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const importWords = async () => {
    const sources = new Set(cards.map((card) => card.source));
    const incoming = vocabulary
      .filter(
        (entry) =>
          !entry.deletedAt && !!entry.hint?.trim() && !sources.has(`vocabulary:${entry.id}`),
      )
      .map((entry) => makeCard(entry.word, entry.hint!, '독서 단어', `vocabulary:${entry.id}`));
    if (!incoming.length) {
      setMessage('새로 가져올 뜻이 저장된 단어가 없습니다.');
      return;
    }
    if (await save([...incoming, ...cards]))
      setMessage(`${incoming.length}개 단어를 카드로 가져왔습니다.`);
  };

  const importFile = async (file: File) => {
    try {
      const incoming = parseStudyFile(await file.text()).cards;
      const next = mergeStudyCards(cards, incoming);
      if (await save(next))
        setMessage(`${next.length - cards.length}개 카드를 가져왔습니다. 기존 ID는 유지합니다.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const exportFile = async () => {
    if (!appService) return;
    try {
      const saved = await appService.saveFile(
        'study-cards.json',
        JSON.stringify({ version: 1, cards }, null, 2),
        { mimeType: 'application/json' },
      );
      if (saved) setMessage('백업을 저장했습니다.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const rate = async (rating: Rating) => {
    if (!current || !revealed) return;
    await save(
      cards.map((card) => (card.id === current.id ? rateCard(card, rating, Date.now()) : card)),
    );
  };

  if (error && !loaded) return <p role='alert'>카드를 읽을 수 없습니다. {error}</p>;
  if (!loaded) return <p role='status'>카드를 불러오는 중입니다.</p>;

  return (
    <section className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-1'>
      <div className='flex flex-wrap gap-2' aria-label='학습 화면'>
        {(
          [
            ['cards', '카드 모음'],
            ['review', '복습'],
            ['quiz', '객관식 학습'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type='button'
            className={mode === value ? button : secondary}
            aria-pressed={mode === value}
            onClick={() => {
              setMode(value);
              setMessage('');
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p role='alert' className='text-error'>
          {error}
        </p>
      )}
      {message && <p role='status'>{message}</p>}
      <label className='flex items-center gap-2'>
        카드 묶음
        <select
          className='select eink-bordered flex-1'
          value={deck}
          onChange={(e) => setDeck(e.target.value)}
        >
          <option value=''>전체</option>
          {decks.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <p role='status' className='text-sm'>
        전체 {filtered.length}개 · 지금 복습 {due.length}개
      </p>
      {mode === 'cards' ? (
        <>
          <form
            onSubmit={(e) => void add(e)}
            className='eink-bordered flex flex-col gap-2 rounded-xl p-3'
          >
            <h3 className='font-semibold'>{editing ? '카드 수정' : '새 카드 만들기'}</h3>
            <input
              className='input eink-bordered'
              aria-label='카드 묶음 이름'
              placeholder='묶음 이름'
              value={newDeck}
              onChange={(e) => setNewDeck(e.target.value)}
            />
            <textarea
              className='textarea eink-bordered'
              aria-label='질문 또는 단어'
              placeholder='질문 또는 단어'
              value={front}
              onChange={(e) => setFront(e.target.value)}
              required
            />
            <textarea
              className='textarea eink-bordered'
              aria-label='답 또는 뜻'
              placeholder='답 또는 뜻'
              value={back}
              onChange={(e) => setBack(e.target.value)}
              required
            />
            <div className='flex gap-2'>
              <button className={button} disabled={busy || !front.trim() || !back.trim()}>
                {editing ? '수정 저장' : '카드 추가'}
              </button>
              {editing && (
                <button
                  type='button'
                  className={secondary}
                  onClick={() => {
                    setEditing(null);
                    setFront('');
                    setBack('');
                  }}
                >
                  취소
                </button>
              )}
            </div>
          </form>
          <details className='eink-bordered rounded-lg p-3'>
            <summary className='cursor-pointer font-semibold'>여러 카드 한 번에 추가</summary>
            <p className='my-2 text-sm'>
              한 줄에 질문과 답을 탭으로 구분해 붙여 넣으세요. 위의 묶음 이름을 사용합니다.
            </p>
            <textarea
              className='textarea eink-bordered w-full'
              aria-label='탭으로 구분한 카드'
              value={rows}
              onChange={(e) => setRows(e.target.value)}
            />
            <button
              className={button}
              disabled={busy || !rows.trim()}
              onClick={() => void addRows()}
            >
              일괄 추가
            </button>
          </details>
          <div className='flex flex-wrap gap-2'>
            <button className={secondary} disabled={busy} onClick={() => void importWords()}>
              독서 단어 가져오기
            </button>
            <button className={secondary} disabled={busy} onClick={() => void exportFile()}>
              JSON 백업
            </button>
            <label className={secondary}>
              백업 가져오기
              <input
                type='file'
                accept='.json,application/json'
                className='sr-only'
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void importFile(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          {cardCloudEnabled && (
            <section className='eink-bordered rounded-lg p-3'>
              <h3 className='font-semibold'>GPT 계정 연결</h3>
              {cloudflareOrigin ? (
                cloudUser ? (
                  <div className='flex flex-wrap gap-2'>
                    <button className={secondary} onClick={() => void refreshCloud()}>클라우드 제안 불러오기</button>
                    <button className={secondary} onClick={() => {
                      clearCloudflareToken(); setCloudUser(''); setProposals(list => list.filter(p => !p.cloud));
                    }}>연결 해제</button>
                  </div>
                ) : (
                  <form className='flex flex-col gap-2' onSubmit={e => {
                    e.preventDefault();
                    try {
                      setCloudflareToken(connectionKey.trim()); setConnectionKey(''); setCloudUser('cloudflare');
                      setMessage('연결 키를 이 세션에 저장했습니다.');
                    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
                  }}>
                    <button type='button' className={secondary} onClick={() => openExternalUrl(cloudflareOrigin + '/account')}>
                      Google 로그인 및 연결 키 만들기
                    </button>
                    <input type='password' autoComplete='off' className='input eink-bordered'
                      aria-label='Cloudflare 연결 키' value={connectionKey} onChange={e => setConnectionKey(e.target.value)} required />
                    <button className={button}>연결</button>
                  </form>
                )
              ) : cloudUser ? (
                <button className={secondary} onClick={() => void refreshCloud()}>클라우드 제안 불러오기</button>
              ) : (
                <form className='flex flex-col gap-2' onSubmit={(e) => void signInCloud(e)}>
                  <input className='input eink-bordered' type='email' autoComplete='username'
                    aria-label='클라우드 이메일' value={email} onChange={(e) => setEmail(e.target.value)} required />
                  <input className='input eink-bordered' type='password' autoComplete='current-password'
                    aria-label='클라우드 비밀번호' value={password} onChange={(e) => setPassword(e.target.value)} required />
                  <button className={button}>계정 로그인</button>
                </form>
              )}
            </section>
          )}
          {proposals.some((p) => p.cloud) && (
            <section className='eink-bordered rounded-lg p-3'>
              <h3 className='font-semibold'>클라우드 카드 제안</h3>
              {proposals.filter((p) => p.cloud).map((p) => (
                <article key={p.id} className='my-2 border-t p-2'>
                  <p>{p.docTitle} · {p.deck}</p>
                  <blockquote className='max-h-32 overflow-y-auto text-sm'>{p.excerpt}</blockquote>
                  <ul>{p.cards.map((c, index) => <li key={index}>{c.front} — {c.back}</li>)}</ul>
                  <button className={button} disabled={busy} onClick={() => void resolveProposal(p, true)}>추가 승인</button>
                  <button className={secondary} disabled={busy} onClick={() => void resolveProposal(p, false)}>거절</button>
                </article>
              ))}
            </section>
          )}
          {isTauriAppPlatform() && (
            <section className='eink-bordered rounded-lg p-3'>
              <div className='flex flex-wrap items-center gap-2'>
                <h3 className='font-semibold'>GPT 카드 제안</h3>
                <button
                  className={secondary}
                  disabled={busy}
                  onClick={() => void refreshProposals()}
                >
                  제안 새로고침
                </button>
              </div>
              {proposals.length === 0 && (
                <p className='text-sm'>연결된 로컬 플러그인의 제안이 없습니다.</p>
              )}
              {proposals.filter((p) => !p.cloud).map((proposal) => (
                <article key={proposal.id} className='my-2 border-t p-2'>
                  <p className='font-semibold'>
                    {proposal.docTitle} · {proposal.deck}
                  </p>
                  <blockquote className='max-h-32 overflow-y-auto text-sm'>
                    {proposal.excerpt}
                  </blockquote>
                  <ul>
                    {proposal.cards.map((card, index) => (
                      <li key={index} className='py-1 text-sm'>
                        {card.front} — {card.back}
                      </li>
                    ))}
                  </ul>
                  <div className='flex gap-2'>
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() => void resolveProposal(proposal, true)}
                    >
                      추가 승인
                    </button>
                    <button
                      className={secondary}
                      disabled={busy}
                      onClick={() => void resolveProposal(proposal, false)}
                    >
                      거절
                    </button>
                  </div>
                </article>
              ))}
            </section>
          )}
          {filtered.length > 0 && (
            <div className='flex flex-wrap items-center gap-2'>
              <span>{selected.length}개 선택</span>
              {selected.length > 0 &&
                (confirmBatch ? (
                  <>
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() => {
                        void save(cards.filter((card) => !selected.includes(card.id))).then(
                          (ok) => {
                            if (ok) {
                              setSelected([]);
                              setConfirmBatch(false);
                              setMessage('선택한 카드를 삭제했습니다.');
                            }
                          },
                        );
                      }}
                    >
                      선택 삭제 확인
                    </button>
                    <button className={secondary} onClick={() => setConfirmBatch(false)}>
                      취소
                    </button>
                  </>
                ) : (
                  <button className={secondary} onClick={() => setConfirmBatch(true)}>
                    선택 삭제
                  </button>
                ))}
            </div>
          )}
          <ul className='flex flex-col gap-2'>
            {filtered.map((card) => (
              <li key={card.id} className='eink-bordered rounded-lg p-3'>
                <label className='flex items-start gap-2'>
                  <input
                    type='checkbox'
                    checked={selected.includes(card.id)}
                    onChange={(e) => {
                      setConfirmBatch(false);
                      setSelected((ids) =>
                        e.target.checked ? [...ids, card.id] : ids.filter((id) => id !== card.id),
                      );
                    }}
                  />
                  <span className='break-words font-semibold'>{card.front}</span>
                </label>
                <p className='break-words text-sm'>{card.back}</p>
                <p className='text-xs'>
                  {card.deck} · 복습 {card.reviews}회 · {new Date(card.dueAt).toLocaleDateString()}
                </p>
                <div className='mt-2 flex gap-2'>
                  <button
                    className={secondary}
                    disabled={busy}
                    onClick={() => {
                      setEditing(card.id);
                      setFront(card.front);
                      setBack(card.back);
                      setNewDeck(card.deck);
                    }}
                  >
                    수정
                  </button>
                  <button
                    className={secondary}
                    disabled={busy}
                    onClick={() => {
                      if (deleting !== card.id) setDeleting(card.id);
                      else
                        void save(cards.filter((item) => item.id !== card.id)).then((ok) => {
                          if (ok) {
                            setDeleting(null);
                            setSelected((ids) => ids.filter((id) => id !== card.id));
                            if (editing === card.id) {
                              setEditing(null);
                              setFront('');
                              setBack('');
                            }
                          }
                        });
                    }}
                  >
                    {deleting === card.id ? '삭제 확인' : '삭제'}
                  </button>
                  {deleting === card.id && (
                    <button className={secondary} onClick={() => setDeleting(null)}>
                      취소
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <div className='flex flex-wrap gap-3 text-sm'>
            <label className='flex items-center gap-2'>
              <input type='checkbox' checked={walk} onChange={(e) => setWalk(e.target.checked)} />{' '}
              이동 모드
            </label>
            <label className='flex items-center gap-2'>
              <input
                type='checkbox'
                checked={audio}
                disabled={typeof window === 'undefined' || !('speechSynthesis' in window)}
                onChange={(e) => setAudio(e.target.checked)}
              />{' '}
              소리로 읽기
            </label>
          </div>
          {walk && (
            <p className='text-sm'>
              주변을 살피고 안전한 곳에서 조작하세요. 음성은 화면에서 켤 수 있습니다.
            </p>
          )}
          {!current ? (
            <p role='status'>
              지금 복습할 카드가 없습니다. 새 카드를 추가하거나 나중에 다시 확인하세요.
            </p>
          ) : (
            <>
              <div
                className={
                  'eink-bordered flex flex-col items-center justify-center gap-4 rounded-xl p-5 text-center ' +
                  (walk ? 'min-h-52' : 'min-h-32')
                }
              >
                <p className='text-sm'>{current.deck}</p>
                <h3 className='break-words text-2xl font-bold'>{current.front}</h3>
                {revealed && <p className='break-words text-xl'>{current.back}</p>}
              </div>
              {mode === 'quiz' && !revealed && options.length > 1 ? (
                <div className='grid gap-2'>
                  {options.map((option) => (
                    <button
                      key={option}
                      className={secondary}
                      onClick={() => {
                        setChoice(option);
                        setRevealed(true);
                      }}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              ) : (
                !revealed && (
                  <button className={button + ' min-h-14'} onClick={() => setRevealed(true)}>
                    답 보기
                  </button>
                )
              )}
              {revealed && (
                <>
                  {choice && (
                    <p role='status'>
                      {choice === current.back ? '정답입니다.' : '다시 기억해 보세요.'}
                    </p>
                  )}
                  <div className='grid grid-cols-2 gap-2'>
                    {ratings.map(({ value, label }) => (
                      <button
                        key={value}
                        className={button + ' min-h-14'}
                        disabled={busy}
                        onClick={() => void rate(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
