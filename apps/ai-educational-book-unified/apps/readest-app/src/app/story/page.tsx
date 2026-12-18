'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useRouter } from 'next/navigation';
import { buildGoogleDriveProvider } from '@/services/sync/providers/gdrive/buildGoogleDriveProvider';
import {
  addUserBlock,
  blockAuthor,
  editBlock,
  extractStoryImages,
  importChapters,
  loadStoryChapter,
  loadStoryIndex,
  newChapter,
  resolveImagePath,
  saveStoryChapter,
  STORY_BANK_DIR,
  uploadConceptImage,
  type StoryChapter,
  type StoryDrive,
  type StoryIndexRow,
} from '@/services/storyBank';

// User text and AI text get different colors so both the user and an AI can tell them apart.
const USER_STYLE = 'border-l-4 border-sky-500 bg-sky-500/5 text-sky-800 dark:text-sky-200';
const AI_STYLE = 'border-l-4 border-base-300 text-base-content/80';

type Status = { kind: 'idle' | 'busy' | 'error' | 'offline'; message?: string };

function StoryImage({ drive, chapter, src, alt }: { drive: StoryDrive; chapter: StoryChapter; src: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const imagePath = resolveImagePath(chapter, src);
  useEffect(() => {
    if (!imagePath) return;
    let objectUrl: string | null = null;
    let alive = true;
    void drive.readBinary(`${STORY_BANK_DIR}/${imagePath}`).then((bytes) => {
      if (!alive || !bytes) return;
      objectUrl = URL.createObjectURL(new Blob([bytes]));
      setUrl(objectUrl);
    });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [drive, imagePath]);
  if (!imagePath) return <div className='text-xs opacity-60'>이 이미지 주소는 열 수 없어요: {alt}</div>;
  if (!url) return <div className='text-xs opacity-60'>이미지 불러오는 중: {alt}</div>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className='my-2 max-h-80 rounded-lg border border-base-300 object-contain' />;
}

function BlockBody({ drive, chapter, text }: { drive: StoryDrive; chapter: StoryChapter; text: string }) {
  const images = extractStoryImages(text);
  const plain = text.replace(/!\[[^\]]*\]\([^)\s]+\)/g, '').trim();
  return (
    <>
      {plain && <div className='whitespace-pre-wrap leading-relaxed'>{plain}</div>}
      {images.map((img) => (
        <StoryImage key={img.src} drive={drive} chapter={chapter} src={img.src} alt={img.alt} />
      ))}
    </>
  );
}

export default function StoryBankPage() {
  const router = useRouter();
  const [drive, setDrive] = useState<StoryDrive | null>(null);
  const [rows, setRows] = useState<StoryIndexRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [chapter, setChapter] = useState<StoryChapter | null>(null);
  const [editing, setEditing] = useState<{ index: number; text: string } | null>(null);
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'busy', message: '스토리 목차를 불러오는 중…' });
  const fileInput = useRef<HTMLInputElement>(null);
  const importInput = useRef<HTMLInputElement>(null);

  const refreshIndex = useCallback(async (d: StoryDrive) => {
    setStatus({ kind: 'busy', message: '스토리 목차를 불러오는 중…' });
    try {
      setRows(await loadStoryIndex(d));
      setStatus({ kind: 'idle' });
    } catch (e) {
      setStatus({ kind: 'error', message: `목차를 읽지 못했어요: ${String(e)}` });
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const provider = await buildGoogleDriveProvider();
      if (!provider) {
        setStatus({ kind: 'offline', message: 'Google Drive가 연결되어 있지 않아요. 글쓰기 화면의 Drive 동기화에서 먼저 연결해 주세요.' });
        return;
      }
      const d = provider as unknown as StoryDrive;
      setDrive(d);
      await refreshIndex(d);
    })();
  }, [refreshIndex]);

  // Chapter-only read: only the chosen chapter file is downloaded.
  const openChapter = useCallback(
    async (row: StoryIndexRow) => {
      if (!drive) return;
      setSelectedId(row.id);
      setEditing(null);
      setChapter(null);
      setStatus({ kind: 'busy', message: `${row.title} 불러오는 중…` });
      try {
        setChapter(await loadStoryChapter(drive, row));
        setStatus({ kind: 'idle' });
      } catch (e) {
        setStatus({ kind: 'error', message: `챕터를 읽지 못했어요: ${String(e)}` });
      }
    },
    [drive],
  );

  const persist = useCallback(
    async (next: StoryChapter) => {
      if (!drive) return;
      setChapter(next);
      setStatus({ kind: 'busy', message: '저장 중…' });
      try {
        setRows(await saveStoryChapter(drive, next, rows));
        setStatus({ kind: 'idle', message: '저장했어요' });
      } catch (e) {
        setStatus({ kind: 'error', message: `저장하지 못했어요: ${String(e)}` });
      }
    },
    [drive, rows],
  );

  const addImages = useCallback(
    async (files: FileList | File[]) => {
      if (!drive || !chapter) return;
      let current = chapter;
      let currentRows = rows;
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue;
        setStatus({ kind: 'busy', message: `${file.name} 올리는 중…` });
        try {
          const result = await uploadConceptImage(
            drive,
            current,
            { name: file.name, type: file.type, bytes: await file.arrayBuffer() },
            currentRows,
          );
          current = result.chapter;
          currentRows = result.rows;
        } catch (e) {
          setStatus({ kind: 'error', message: `${file.name}을(를) 올리지 못했어요: ${String(e)}` });
          return;
        }
      }
      setChapter(current);
      setRows(currentRows);
      setStatus({ kind: 'idle', message: '컨셉 이미지를 넣었어요' });
    },
    [drive, chapter, rows],
  );

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length) void addImages(e.dataTransfer.files);
  };

  const createChapter = async () => {
    const title = window.prompt('새 챕터 제목');
    if (!title?.trim()) return;
    const game = window.prompt('어느 게임인가요? (예: lobby, pangpang, lava, rpg)', 'lobby') ?? 'story';
    const created = newChapter({ title, game }, rows.map((r) => r.id));
    setSelectedId(created.meta['id'] ?? null);
    await persist(created);
  };

  const importFiles = async (files: FileList | null) => {
    if (!drive || !files?.length) return;
    setStatus({ kind: 'busy', message: '챕터 파일을 가져오는 중…' });
    try {
      const list = await Promise.all(
        Array.from(files).map(async (f) => ({ name: f.name, text: await f.text() })),
      );
      const result = await importChapters(drive, list, rows);
      setRows(result.rows);
      setStatus({
        kind: 'idle',
        message: `${result.added.length}개 가져옴, 이미 있거나 챕터가 아닌 ${result.skipped.length}개는 그대로 둠`,
      });
    } catch (e) {
      setStatus({ kind: 'error', message: `가져오지 못했어요: ${String(e)}` });
    }
  };

  const grouped = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const map = new Map<string, StoryIndexRow[]>();
    for (const row of rows) {
      if (q && !`${row.id} ${row.title} ${row.summary}`.toLowerCase().includes(q)) continue;
      map.set(row.game, [...(map.get(row.game) ?? []), row]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [rows, filter]);

  return (
    <div className='flex h-dvh flex-col bg-base-100 text-base-content'>
      <header className='flex items-center gap-2 border-b border-base-300 px-4 py-2'>
        <button type='button' className='btn btn-sm btn-ghost' onClick={() => router.push('/writer')}>
          ← 글쓰기
        </button>
        <h1 className='text-base font-semibold'>스토리 보관함</h1>
        <span className='ml-2 inline-flex items-center gap-2 text-xs opacity-70'>
          <span className={`inline-block h-3 w-3 rounded-sm ${USER_STYLE}`} /> 내 글
          <span className={`inline-block h-3 w-3 rounded-sm ${AI_STYLE}`} /> AI 글
        </span>
        <span className='ml-auto text-xs opacity-70'>{status.message}</span>
        {drive && (
          <button type='button' className='btn btn-sm btn-ghost' onClick={() => void refreshIndex(drive)}>
            새로고침
          </button>
        )}
      </header>

      {status.kind === 'offline' ? (
        <p className='p-6 text-sm'>{status.message}</p>
      ) : (
        <div className='flex min-h-0 flex-1'>
          <aside className='flex w-72 shrink-0 flex-col border-r border-base-300'>
            <div className='flex gap-1 p-2'>
              <input
                className='input input-sm input-bordered w-full'
                placeholder='챕터 찾기'
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              <button type='button' className='btn btn-sm btn-primary' onClick={() => void createChapter()}>
                새 챕터
              </button>
              <button
                type='button'
                className='btn btn-sm btn-ghost'
                title='다른 곳에 있는 챕터 .md 파일을 가져와요. 이미 있는 챕터는 덮어쓰지 않아요.'
                onClick={() => importInput.current?.click()}
              >
                가져오기
              </button>
              <input
                ref={importInput}
                type='file'
                accept='.md,text/markdown'
                multiple
                hidden
                onChange={(e) => {
                  void importFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
            <nav className='min-h-0 flex-1 overflow-y-auto px-2 pb-4'>
              {grouped.map(([game, list]) => (
                <div key={game} className='mb-3'>
                  <div className='px-1 text-[11px] font-semibold uppercase opacity-60'>{game}</div>
                  {list.map((row) => (
                    <button
                      key={row.id}
                      type='button'
                      onClick={() => void openChapter(row)}
                      className={`block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-base-200 ${
                        selectedId === row.id ? 'bg-base-200 font-medium' : ''
                      }`}
                      title={row.summary}
                    >
                      {row.title}
                      <span className='block truncate text-[11px] opacity-60'>{row.summary}</span>
                    </button>
                  ))}
                </div>
              ))}
              {rows.length === 0 && status.kind === 'idle' && (
                <p className='p-2 text-xs opacity-60'>아직 챕터가 없어요. Drive의 AI-Educational-Book/Story Bank 폴더를 확인해 주세요.</p>
              )}
            </nav>
          </aside>

          <main
            className={`min-h-0 flex-1 overflow-y-auto p-6 ${dragOver ? 'outline-dashed outline-2 outline-sky-500' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              if (chapter) setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
          >
            {!chapter || !drive ? (
              <p className='text-sm opacity-60'>왼쪽에서 챕터를 고르면 그 챕터만 불러와요.</p>
            ) : (
              <article className='mx-auto max-w-3xl'>
                <h2 className='text-xl font-bold'>{chapter.meta['title']}</h2>
                <p className='mb-4 text-xs opacity-60'>
                  {chapter.meta['id']} · {chapter.meta['game']} · {chapter.meta['status']} · {chapter.meta['summary']}
                </p>

                {chapter.blocks.map((block, index) => {
                  const user = blockAuthor(block) === 'user';
                  const isEditing = editing?.index === index;
                  return (
                    <section key={`${index}-${block.attrs['at']}`} className={`mb-3 rounded-r-lg px-4 py-3 ${user ? USER_STYLE : AI_STYLE}`}>
                      <div className='mb-1 flex items-center gap-2 text-[11px] opacity-70'>
                        <span className='font-semibold'>{user ? '내 글' : 'AI'}</span>
                        <span>{block.attrs['at']}</span>
                        {block.attrs['edited-from'] === 'ai' && <span>(AI 글을 고침)</span>}
                        {!isEditing && block.attrs['kind'] !== 'image' && (
                          <button
                            type='button'
                            className='btn btn-ghost btn-xs ml-auto'
                            onClick={() => setEditing({ index, text: block.text })}
                          >
                            고치기
                          </button>
                        )}
                      </div>
                      {isEditing ? (
                        <>
                          <textarea
                            className='textarea textarea-bordered min-h-40 w-full text-sm'
                            value={editing.text}
                            onChange={(e) => setEditing({ index, text: e.target.value })}
                          />
                          <div className='mt-2 flex gap-2'>
                            <button
                              type='button'
                              className='btn btn-sm btn-primary'
                              onClick={() => {
                                const next = editBlock(chapter, index, editing.text);
                                setEditing(null);
                                if (next !== chapter) void persist(next);
                              }}
                            >
                              저장
                            </button>
                            <button type='button' className='btn btn-sm btn-ghost' onClick={() => setEditing(null)}>
                              취소
                            </button>
                          </div>
                        </>
                      ) : (
                        <BlockBody drive={drive} chapter={chapter} text={block.text} />
                      )}
                    </section>
                  );
                })}

                <div className={`mt-6 rounded-lg p-3 ${USER_STYLE}`}>
                  <div className='mb-1 text-[11px] font-semibold opacity-70'>내 글 더하기</div>
                  <textarea
                    className='textarea textarea-bordered min-h-28 w-full bg-base-100 text-sm'
                    placeholder='이어지는 장면, 대사, 바꾸고 싶은 점을 적어 주세요. 컨셉 이미지는 이 화면에 끌어다 놓으면 돼요.'
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <div className='mt-2 flex gap-2'>
                    <button
                      type='button'
                      className='btn btn-sm btn-primary'
                      disabled={!draft.trim()}
                      onClick={() => {
                        const next = addUserBlock(chapter, draft);
                        setDraft('');
                        void persist(next);
                      }}
                    >
                      더하기
                    </button>
                    <button type='button' className='btn btn-sm btn-ghost' onClick={() => fileInput.current?.click()}>
                      컨셉 이미지 넣기
                    </button>
                    <input
                      ref={fileInput}
                      type='file'
                      accept='image/*'
                      multiple
                      hidden
                      onChange={(e) => {
                        if (e.target.files) void addImages(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>
              </article>
            )}
          </main>
        </div>
      )}
    </div>
  );
}
