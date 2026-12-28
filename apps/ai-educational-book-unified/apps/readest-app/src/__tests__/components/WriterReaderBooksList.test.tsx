import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book } from '@/types/book';
import { useLibraryStore } from '@/store/libraryStore';
import WriterReaderBooksList from '@/components/writer/WriterReaderBooksList';

const makeBook = (hash: string, title: string, deletedAt?: number | null) =>
  ({
    hash,
    title,
    author: 'Test author',
    format: 'EPUB',
    createdAt: 0,
    updatedAt: 0,
    deletedAt,
  }) as Book;

describe('WriterReaderBooksList', () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    useLibraryStore.setState({
      library: [
        makeBook('reader-book', 'Reader book'),
        makeBook('deleted-book', 'Deleted book', 1),
      ],
    });
  });

  it('shows active Reader books and opens the selected book by its hash', () => {
    const onOpenBook = vi.fn();
    render(<WriterReaderBooksList onOpenBook={onOpenBook} />);

    expect(screen.getByRole('heading', { name: '서재의 책·자료' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '읽기 서재에서 열기: Reader book' })).toBeTruthy();
    expect(screen.queryByText('Deleted book')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '읽기 서재에서 열기: Reader book' }));
    expect(onOpenBook).toHaveBeenCalledWith('reader-book');
  });

  it('explains when the Reader library has no active books', () => {
    useLibraryStore.setState({ library: [] });
    render(<WriterReaderBooksList onOpenBook={vi.fn()} />);

    expect(screen.getByText('읽기 서재에 저장된 책이나 자료가 없습니다.')).toBeTruthy();
  });
});
