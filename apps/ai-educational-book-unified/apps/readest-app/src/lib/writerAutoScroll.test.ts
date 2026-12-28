import { describe, expect, it, vi } from 'vitest';
import {
  applyTextareaScroll,
  computeAutoScrollTarget,
  countNonEmptyParagraphs,
  DEFAULT_AUTO_SCROLL_CONFIG,
  normalizeAutoScrollConfig,
  type WriterAutoScrollConfig,
} from './writerAutoScroll';

describe('writerAutoScroll', () => {
  it('counts non-empty paragraphs reliably', () => {
    expect(countNonEmptyParagraphs('')).toBe(0);
    expect(countNonEmptyParagraphs('첫 번째 문단\n\n두 번째 문단\n  \n세 번째 문단')).toBe(3);
  });

  it('normalizes persisted configs with safe fallbacks', () => {
    expect(normalizeAutoScrollConfig(undefined)).toEqual(DEFAULT_AUTO_SCROLL_CONFIG);
    expect(
      normalizeAutoScrollConfig({
        mode: 'typewriter',
        anchor: 'lower',
        animation: 'direct',
        minParagraphs: 4,
      }),
    ).toEqual({
      mode: 'typewriter',
      anchor: 'lower',
      animation: 'direct',
      minParagraphs: 4,
    });
  });

  it('Mod 1 (page-flip): flips down only once caret approaches bottom 78% threshold', () => {
    const cfg: WriterAutoScrollConfig = {
      mode: 'page-flip',
      anchor: 'center',
      animation: 'smooth',
      minParagraphs: 3,
    };

    const stayed = computeAutoScrollTarget({
      config: cfg,
      text: 'p1\np2\np3',
      caretTopPx: 250,
      lineHeightPx: 28,
      scrollTop: 0,
      clientHeight: 500,
      scrollHeight: 2000,
    });
    expect(stayed).toBeNull();

    const flipped = computeAutoScrollTarget({
      config: cfg,
      text: 'p1\np2\np3\np4',
      caretTopPx: 410,
      lineHeightPx: 28,
      scrollTop: 0,
      clientHeight: 500,
      scrollHeight: 2000,
    });
    expect(flipped).toBe(320); // 410 - 500*0.18 = 320
  });

  it('Mod 2 (typewriter): stays inactive under 3 paragraphs above anchor and follows center or lower once >= 3 paragraphs', () => {
    const centerCfg: WriterAutoScrollConfig = {
      mode: 'typewriter',
      anchor: 'center',
      animation: 'smooth',
      minParagraphs: 3,
    };

    const earlySkip = computeAutoScrollTarget({
      config: centerCfg,
      text: 'one\ntwo',
      caretTopPx: 120,
      lineHeightPx: 28,
      scrollTop: 0,
      clientHeight: 500,
      scrollHeight: 1600,
    });
    expect(earlySkip).toBeNull();

    const centerTarget = computeAutoScrollTarget({
      config: centerCfg,
      text: 'p1\np2\np3',
      caretTopPx: 600,
      lineHeightPx: 28,
      scrollTop: 100,
      clientHeight: 500,
      scrollHeight: 1600,
    });
    expect(centerTarget).toBe(360); // 600 - 500*0.48

    const lowerTarget = computeAutoScrollTarget({
      config: { ...centerCfg, anchor: 'lower' },
      text: 'p1\np2\np3',
      caretTopPx: 600,
      lineHeightPx: 28,
      scrollTop: 100,
      clientHeight: 500,
      scrollHeight: 1600,
    });
    expect(lowerTarget).toBe(260); // 600 - 500*0.68
  });

  it('Mod 3 (animation): uses smooth scrollTo for smooth and direct scrollTop assignment for direct', () => {
    const scrollTo = vi.fn();
    const fakeTextarea = {
      scrollTop: 0,
      scrollTo,
    } as unknown as HTMLTextAreaElement;

    applyTextareaScroll(fakeTextarea, 320, 'smooth');
    expect(scrollTo).toHaveBeenCalledWith({ top: 320, behavior: 'smooth' });
    expect(fakeTextarea.scrollTop).toBe(0);

    applyTextareaScroll(fakeTextarea, 420, 'direct');
    expect(fakeTextarea.scrollTop).toBe(420);
  });
});
