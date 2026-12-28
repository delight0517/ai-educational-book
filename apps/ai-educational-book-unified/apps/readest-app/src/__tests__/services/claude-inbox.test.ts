// @vitest-environment node
import { describe, expect, test, vi } from 'vitest';
import type { BookDocument, BookWorkspace } from '@/services/bookDocuments';
import {
  CLAUDE_INBOX_DIR,
  buildClaudeInboxMarkdown,
  exportClaudeInbox,
  extractTags,
  hasClaudeTag,
} from '@/services/claudeInbox';

const doc = (over: Partial<BookDocument> = {}): BookDocument => ({
  id: 'doc-1',
  title: '오늘의 숙제',
  body: '첫 문장 #claude #개발일기',
  createdAt: '2026-12-15T13:00:00.000Z',
  updatedAt: '2026-12-15T14:00:00.000Z',
  filePath: null,
  fileDirty: false,
  legacyMirrorRevision: 'r1',
  ...over,
});

const workspace = (documents: BookDocument[]): BookWorkspace => ({
  activeId: documents[0]?.id ?? '',
  documents,
});

describe('hasClaudeTag', () => {
  test('finds #claude in the body or the title, any case', () => {
    expect(hasClaudeTag(doc())).toBe(true);
    expect(hasClaudeTag(doc({ title: '숙제 #Claude', body: '본문' }))).toBe(true);
  });

  test('ignores longer tags, emails and plain words', () => {
    expect(hasClaudeTag(doc({ body: '#claudes #claude_x claude me@x.com#claude' }))).toBe(false);
  });
});

describe('extractTags', () => {
  test('returns each tag once, lowercased, in order', () => {
    expect(extractTags('#Claude 글 #개발일기 #claude\n#회고')).toEqual(['claude', '개발일기', '회고']);
  });
});

describe('buildClaudeInboxMarkdown', () => {
  test('writes front matter with title, dates and tags, then the note', () => {
    const md = buildClaudeInboxMarkdown(doc({ title: '따옴표 "있는" 제목' }));
    expect(md).toBe(
      [
        '---',
        'title: "따옴표 \\"있는\\" 제목"',
        'created: 2026-12-15T13:00:00.000Z',
        'updated: 2026-12-15T14:00:00.000Z',
        'tags: ["claude","개발일기"]',
        'source: AIEB',
        '---',
        '',
        '# 따옴표 "있는" 제목',
        '',
        '첫 문장 #claude #개발일기',
      ].join('\n'),
    );
  });
});

describe('exportClaudeInbox', () => {
  test('writes only tagged notes that changed since the last export', async () => {
    const writeText = vi.fn(async (_path: string, _body: string, _contentType?: string) => {});
    const tagged = doc();
    const unchanged = doc({ id: 'doc-2', updatedAt: '2026-12-14T00:00:00.000Z' });
    const untagged = doc({ id: 'doc-3', body: '그냥 메모' });

    const exported = await exportClaudeInbox({ writeText }, workspace([tagged, unchanged, untagged]), {
      'doc-2': '2026-12-14T00:00:00.000Z',
    });

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(
      `${CLAUDE_INBOX_DIR}/2026-12-15-doc-1.md`,
      buildClaudeInboxMarkdown(tagged),
      'text/markdown',
    );
    expect(exported).toEqual({
      'doc-1': '2026-12-15T14:00:00.000Z',
      'doc-2': '2026-12-14T00:00:00.000Z',
    });
  });

  test('keeps unsafe ids out of the file name', async () => {
    const writeText = vi.fn(async (_path: string, _body: string, _contentType?: string) => {});
    await exportClaudeInbox({ writeText }, workspace([doc({ id: '../a/b' })]), {});
    expect(writeText.mock.calls[0]?.[0]).toBe(`${CLAUDE_INBOX_DIR}/2026-12-15-___a_b.md`);
  });
});
