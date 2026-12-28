'use client';

import { useMemo } from 'react';
import { useLibraryStore } from '@/store/libraryStore';

interface WriterReaderBooksListProps {
  onOpenBook: (bookHash: string) => void;
}

export default function WriterReaderBooksList({ onOpenBook }: WriterReaderBooksListProps) {
  const library = useLibraryStore((state) => state.library);
  const books = useMemo(() => library.filter((book) => !book.deletedAt), [library]);

  return (
    <section className='col-span-full rounded-xl border border-base-300 p-3'>
      <h3 className='mb-2 text-sm font-semibold'>서재의 책·자료</h3>
      {books.length === 0 ? (
        <p className='text-xs opacity-60'>읽기 서재에 저장된 책이나 자료가 없습니다.</p>
      ) : (
        <ul className='grid grid-cols-1 gap-2 sm:grid-cols-2'>
          {books.map((book) => (
            <li key={book.hash}>
              <button
                type='button'
                onClick={() => onOpenBook(book.hash)}
                className='w-full rounded-lg border border-base-300 px-3 py-2 text-left hover:border-primary'
                aria-label={`읽기 서재에서 열기: ${book.title}`}
              >
                <span className='block truncate text-sm font-medium'>{book.title}</span>
                <span className='mt-1 block truncate text-xs opacity-60'>
                  {[book.author, book.format].filter(Boolean).join(' · ')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
