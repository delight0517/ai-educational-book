import { describe, expect, it } from 'vitest';
import {
  applyHeaderStabilization,
  computeCounterFontSizePx,
} from './writerHeaderStabilizer';

describe('writerHeaderStabilizer', () => {
  it('scales counter font size down smoothly as character/word counts grow', () => {
    expect(computeCounterFontSizePx('(12단어 · 40자)')).toBe(12);
    expect(computeCounterFontSizePx('(1,464단어 · 4,350자)')).toBe(11);
    expect(computeCounterFontSizePx('(12,464단어 · 45,350자)')).toBe(10);
    expect(computeCounterFontSizePx('(1,234,567단어 · 9,876,543자)')).toBe(9.5);
  });

  it('prevents wrapping and stabilizes compact writer header layout via font sizing only', () => {
    const outer = document.createElement('div');
    const left = document.createElement('div');
    const backBtn = document.createElement('button');
    backBtn.textContent = '← 서재';
    const title = document.createElement('span');
    title.className = 'font-bold';
    title.textContent = '집에 오는 차의 길 나는 고상한 생각을 하였다.';
    const counter = document.createElement('span');
    counter.className = 'opacity-60';
    counter.textContent = '(1,464단어 · 4,350자)';

    const right = document.createElement('div');
    const listBtn = document.createElement('button');
    listBtn.textContent = '목록';
    right.appendChild(listBtn);

    left.append(backBtn, title, counter);
    outer.append(left, right);

    const applied = applyHeaderStabilization(outer);
    expect(applied).toBe(true);
    expect(counter.style.whiteSpace).toBe('nowrap');
    expect(counter.style.fontVariantNumeric).toBe('tabular-nums');
    expect(counter.style.fontSize).toBe('11px');
    expect(title.style.whiteSpace).toBe('nowrap');
    expect(title.style.textOverflow).toBe('ellipsis');
    expect(outer.style.flexWrap).toBe('nowrap');
    expect(right.style.flexShrink).toBe('0');
  });
});
