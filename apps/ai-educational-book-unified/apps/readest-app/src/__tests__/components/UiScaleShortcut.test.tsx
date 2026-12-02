import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import UiScaleShortcut from '@/components/UiScaleShortcut';

const STORAGE_KEY = 'aieb_ui_scale_percent';

const restoreScale = () => {
  localStorage.removeItem(STORAGE_KEY);
  document.documentElement.style.fontSize = '';
};

afterEach(() => {
  cleanup();
  restoreScale();
});

describe('UiScaleShortcut', () => {
  it('restores the saved whole-UI scale and updates it with Ctrl plus/minus', async () => {
    localStorage.setItem(STORAGE_KEY, '110');
    render(<UiScaleShortcut />);

    await waitFor(() => expect(document.documentElement.style.fontSize).toBe('17.6px'));

    const plus = new KeyboardEvent('keydown', {
      key: '+',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    fireEvent(window, plus);
    expect(plus.defaultPrevented).toBe(true);
    expect(document.documentElement.style.fontSize).toBe('19.2px');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('120');

    fireEvent.keyDown(window, { key: '-', ctrlKey: true });
    expect(document.documentElement.style.fontSize).toBe('17.6px');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('110');
  });

  it('clamps a saved scale and resets to 100 percent with Ctrl+0', async () => {
    localStorage.setItem(STORAGE_KEY, '500');
    render(<UiScaleShortcut />);

    await waitFor(() => expect(document.documentElement.style.fontSize).toBe('32px'));
    fireEvent.keyDown(window, { key: '0', ctrlKey: true });
    expect(document.documentElement.style.fontSize).toBe('16px');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('100');
  });
});
