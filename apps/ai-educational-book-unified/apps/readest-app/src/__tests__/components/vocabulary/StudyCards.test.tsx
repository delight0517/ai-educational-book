import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import StudyCards from '@/components/vocabulary/StudyCards';
import type { AppService } from '@/types/system';

describe('StudyCards', () => {
  it('creates a card, reveals it and persists the review', async () => {
    const writeFile = vi.fn().mockResolvedValue(undefined);
    const service = {
      exists: vi.fn().mockResolvedValue(false),
      writeFile,
    } as unknown as AppService;
    render(<StudyCards appService={service} vocabulary={[]} />);
    await screen.findByLabelText('질문 또는 단어');
    fireEvent.change(screen.getByLabelText('질문 또는 단어'), { target: { value: '물의 화학식' } });
    fireEvent.change(screen.getByLabelText('답 또는 뜻'), { target: { value: 'H2O' } });
    fireEvent.click(screen.getByRole('button', { name: '카드 추가' }));
    await screen.findByText('카드를 저장했습니다.');
    fireEvent.click(screen.getByRole('button', { name: '복습' }));
    fireEvent.click(screen.getByLabelText('이동 모드'));
    expect(screen.queryByText('H2O')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '답 보기' }));
    expect(screen.getByText('H2O')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '좋음' }));
    await screen.findByText(/지금 복습할 카드가 없습니다/);
    const saved = JSON.parse(writeFile.mock.calls.at(-1)![2]);
    expect(saved.cards[0].reviews).toBe(1);
    expect(saved.cards[0].dueAt).toBeGreaterThan(Date.now());
  });

  it('does not overwrite an unreadable existing file', async () => {
    const writeFile = vi.fn();
    const service = {
      exists: vi.fn().mockResolvedValue(true),
      readFile: vi.fn().mockResolvedValue('broken'),
      writeFile,
    } as unknown as AppService;
    render(<StudyCards appService={service} vocabulary={[]} />);
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(writeFile).not.toHaveBeenCalled();
  });
});
