// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import NightStarEditor from './NightStarEditor';

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('NightStarEditor', () => {
  it('renders the entire note rather than slicing away earlier sentences', () => {
    const longBody = [
      '첫 번째 문단입니다.',
      '두 번째 문단입니다.',
      '세 번째 문단입니다.',
      '네 번째 문단입니다.',
      '다섯 번째 문단입니다.',
      '여섯 번째 문단입니다.',
    ].join('\n');

    render(
      <NightStarEditor
        title="테스트 노트"
        body={longBody}
        onChangeBody={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: '밤하늘 별빛 집중 집필 모드' });
    expect(dialog.textContent).toContain('첫 번째 문단입니다.');
    expect(dialog.textContent).toContain('여섯 번째 문단입니다.');
  });

  it('undoes only the latest edit on Ctrl+Z instead of wiping out the entire note', async () => {
    const onChangeBody = vi.fn();
    render(
      <NightStarEditor
        title="테스트 노트"
        body="기존에 작성한 글."
        onChangeBody={onChangeBody}
        onExit={vi.fn()}
      />,
    );

    const textarea = screen.getByLabelText('별빛 모드 글쓰기 입력') as HTMLTextAreaElement;

    await act(async () => {
      fireEvent.change(textarea, {
        target: { value: '기존에 작성한 글. 첫 번째 추가.', selectionStart: 20 },
      });
      await vi.advanceTimersByTimeAsync(400);
    });

    await act(async () => {
      fireEvent.change(textarea, {
        target: { value: '기존에 작성한 글. 첫 번째 추가. 두 번째 추가.', selectionStart: 29 },
      });
      await vi.advanceTimersByTimeAsync(400);
    });

    await act(async () => {
      fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true });
    });

    expect(textarea.value).toBe('기존에 작성한 글. 첫 번째 추가.');
    expect(onChangeBody).toHaveBeenLastCalledWith('기존에 작성한 글. 첫 번째 추가.');

    await act(async () => {
      fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true, shiftKey: true });
    });

    expect(textarea.value).toBe('기존에 작성한 글. 첫 번째 추가. 두 번째 추가.');
  });
});
