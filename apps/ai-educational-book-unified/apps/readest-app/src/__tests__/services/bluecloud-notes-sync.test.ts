import { describe, expect, it } from 'vitest';
import type { BookNote } from '@/types/book';
import { applyMergedNotes } from '@/services/bluecloud/notesSync';

const note = (over: Partial<BookNote>): BookNote => ({
  id: 'n1',
  type: 'annotation',
  cfi: 'epubcfi(/6/2)',
  note: '',
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

describe('applyMergedNotes', () => {
  it('returns null when nothing changed', () => {
    const cur = [note({ id: 'a', updatedAt: 10 })];
    expect(applyMergedNotes(cur, [{ ...cur[0]!, bookHash: 'h' }], 'h')).toBeNull();
  });

  it('adds notes that only exist in the cloud and strips the implicit bookHash', () => {
    const next = applyMergedNotes([], [note({ id: 'cloud', bookHash: 'h', updatedAt: 5 })], 'h');
    expect(next).toHaveLength(1);
    expect(next![0]!.id).toBe('cloud');
    expect(next![0]!.bookHash).toBeUndefined();
  });

  it('takes a newer cloud edit over the local copy', () => {
    const cur = [note({ id: 'a', note: 'old', updatedAt: 10 })];
    const next = applyMergedNotes(cur, [note({ id: 'a', bookHash: 'h', note: 'new', updatedAt: 20 })], 'h');
    expect(next![0]!.note).toBe('new');
  });

  it('keeps a newer local edit over an older cloud copy', () => {
    const cur = [note({ id: 'a', note: 'local', updatedAt: 30 })];
    const next = applyMergedNotes(cur, [note({ id: 'a', bookHash: 'h', note: 'cloud', updatedAt: 20 })], 'h');
    expect(next).toBeNull();
  });

  it('applies a cloud deletion that is newer than the local edit', () => {
    const cur = [note({ id: 'a', updatedAt: 10 })];
    const next = applyMergedNotes(cur, [note({ id: 'a', bookHash: 'h', updatedAt: 10, deletedAt: 40 })], 'h');
    expect(next![0]!.deletedAt).toBe(40);
  });
});
