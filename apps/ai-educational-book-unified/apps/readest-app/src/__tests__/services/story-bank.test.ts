import { describe, expect, it } from 'vitest';
import {
  addConceptImage,
  addUserBlock,
  blockAuthor,
  editBlock,
  importChapters,
  loadStoryChapter,
  newChapter,
  parseChapter,
  parseIndex,
  renderChapter,
  renderIndex,
  rowFromChapter,
  saveStoryChapter,
  STORY_BANK_DIR,
  uploadConceptImage,
  type StoryDrive,
} from '@/services/storyBank';

const CHAPTER = `---
id: demo-01
title: Demo
game: demo
status: idea
summary: a demo chapter
updated: 2026-12-18T00:00:00Z
---

<!-- block author=user at=2026-12-18T00:00:00Z src=cmsg_x -->
사용자 원문

<!-- block author=ai at=2026-12-18T01:00:00Z -->
AI 메모
`;

const memoryDrive = () => {
  const files = new Map<string, string | ArrayBuffer>();
  const drive: StoryDrive = {
    readText: async (p) => (typeof files.get(p) === 'string' ? (files.get(p) as string) : null),
    writeText: async (p, body) => void files.set(p, body),
    readBinary: async (p) => (files.get(p) instanceof ArrayBuffer ? (files.get(p) as ArrayBuffer) : null),
    writeBinary: async (p, body) => void files.set(p, body),
  };
  return { files, drive };
};

describe('storyBank format', () => {
  it('parses and renders a chapter without changes', () => {
    const chapter = parseChapter(CHAPTER, 'demo/demo-01.md');
    expect(chapter.meta['id']).toBe('demo-01');
    expect(chapter.blocks.map(blockAuthor)).toEqual(['user', 'ai']);
    expect(renderChapter(chapter)).toBe(CHAPTER);
  });

  it('round-trips the index table written by story_bank.py', () => {
    const rows = [rowFromChapter(parseChapter(CHAPTER, 'demo/demo-01.md'))];
    expect(parseIndex(renderIndex(rows))).toEqual(rows);
    expect(rows[0]!.userEdit).toBe('2026-12-18T00:00');
  });

  it('marks an edited AI block as the user’s text with a new time', () => {
    const chapter = parseChapter(CHAPTER, 'demo/demo-01.md');
    const next = editBlock(chapter, 1, 'AI 메모를 내가 고침', '2026-12-19T00:00:00Z');
    expect(next.blocks[1]!.attrs).toEqual({ author: 'user', at: '2026-12-19T00:00:00Z', 'edited-from': 'ai' });
    expect(next.meta['updated']).toBe('2026-12-19T00:00:00Z');
    expect(editBlock(chapter, 1, 'AI 메모')).toBe(chapter);
  });

  it('adds user text and concept images as user blocks', () => {
    const chapter = addUserBlock(parseChapter(CHAPTER, 'demo/demo-01.md'), '새 장면', '2026-12-19T00:00:00Z');
    const { chapter: withImage, imagePath } = addConceptImage(chapter, 'Snow Man.PNG', '2026-12-19T00:00:01Z');
    expect(chapter.blocks.at(-1)).toEqual({ attrs: { author: 'user', at: '2026-12-19T00:00:00Z' }, text: '새 장면' });
    expect(imagePath).toBe('demo/assets/demo-01/20261219000001-snow-man.png');
    expect(withImage.blocks.at(-1)!.text).toBe('![Snow Man.PNG](assets/demo-01/20261219000001-snow-man.png)');
  });

  it('makes unique ids for new chapters', () => {
    const chapter = newChapter({ title: '오크 은행', game: 'lobby' }, ['lobby-오크-은행']);
    expect(chapter.meta['id']).toBe('lobby-오크-은행-2');
    expect(chapter.path).toBe('lobby/lobby-오크-은행-2.md');
  });
});

describe('storyBank drive sync', () => {
  it('saves a chapter, keeps index rows added elsewhere, and reads only that chapter', async () => {
    const { files, drive } = memoryDrive();
    const other = rowFromChapter(newChapter({ title: 'other', game: 'rpg' }, []));
    files.set(`${STORY_BANK_DIR}/INDEX.md`, renderIndex([other]));
    const chapter = parseChapter(CHAPTER, 'demo/demo-01.md');
    const rows = await saveStoryChapter(drive, chapter, []);
    expect(rows.map((r) => r.id).sort()).toEqual(['demo-01', 'rpg-other']);
    expect(await loadStoryChapter(drive, { path: 'demo/demo-01.md' })).toEqual(chapter);
  });

  it('uploads a concept image next to the chapter', async () => {
    const { files, drive } = memoryDrive();
    const chapter = parseChapter(CHAPTER, 'demo/demo-01.md');
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    const result = await uploadConceptImage(drive, chapter, { name: 'a.png', type: 'image/png', bytes }, [], '2026-12-19T00:00:00Z');
    expect(files.get(`${STORY_BANK_DIR}/demo/assets/demo-01/20261219000000-a.png`)).toBe(bytes);
    expect(result.chapter.blocks.at(-1)!.attrs['kind']).toBe('image');
  });

  it('imports chapter files without overwriting existing ones', async () => {
    const { files, drive } = memoryDrive();
    const existing = parseChapter(CHAPTER, 'demo/demo-01.md');
    await saveStoryChapter(drive, existing, []);
    const fresh = renderChapter(newChapter({ title: 'snow', game: 'lobby' }, [], '2026-12-19T00:00:00Z'));
    const result = await importChapters(
      drive,
      [
        { name: 'demo-01.md', text: CHAPTER.replace('a demo chapter', 'changed') },
        { name: 'lobby-snow.md', text: fresh },
        { name: 'README.md', text: '# readme' },
      ],
      [],
    );
    expect(result.added).toEqual(['lobby-snow']);
    expect(result.skipped).toEqual(['demo-01.md', 'README.md']);
    expect(files.get(`${STORY_BANK_DIR}/demo/demo-01.md`)).toBe(renderChapter(existing));
    expect(result.rows.map((r) => r.id).sort()).toEqual(['demo-01', 'lobby-snow']);
  });
});
