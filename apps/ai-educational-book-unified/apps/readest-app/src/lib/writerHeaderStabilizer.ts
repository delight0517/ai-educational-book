export const WRITER_COUNTER_PATTERN = /^\([\d,]+단어\s*·\s*[\d,]+자\)$/;

export function computeCounterFontSizePx(text: string): number {
  const len = text.trim().length;
  if (len <= 14) return 12;
  if (len <= 18) return 11;
  if (len <= 22) return 10;
  return 9.5;
}

export function applyHeaderStabilization(root: ParentNode = document): boolean {
  if (typeof HTMLElement === 'undefined') return false;
  let appliedAny = false;
  const spans = Array.from(root.querySelectorAll('span'));

  for (const span of spans) {
    if (!(span instanceof HTMLElement)) continue;
    const text = (span.textContent ?? '').trim();
    if (!WRITER_COUNTER_PATTERN.test(text)) continue;

    const leftRow = span.parentElement;
    if (!leftRow) continue;
    const titleSpan = leftRow.querySelector(':scope > span.font-bold');
    const backBtn = leftRow.querySelector(':scope > button');
    if (!(titleSpan instanceof HTMLElement) || !(backBtn instanceof HTMLElement)) continue;

    span.style.whiteSpace = 'nowrap';
    span.style.flexShrink = '0';
    span.style.fontVariantNumeric = 'tabular-nums';
    span.style.lineHeight = '1.2';
    span.style.fontSize = `${computeCounterFontSizePx(text)}px`;

    leftRow.style.minWidth = '0';
    leftRow.style.flex = '1 1 0%';
    leftRow.style.flexWrap = 'nowrap';
    leftRow.style.overflow = 'hidden';

    titleSpan.style.minWidth = '0';
    titleSpan.style.overflow = 'hidden';
    titleSpan.style.textOverflow = 'ellipsis';
    titleSpan.style.whiteSpace = 'nowrap';
    titleSpan.style.display = 'block';

    backBtn.style.flexShrink = '0';
    backBtn.style.whiteSpace = 'nowrap';

    const outerRow = leftRow.parentElement;
    if (outerRow) {
      outerRow.style.flexWrap = 'nowrap';
      outerRow.style.minHeight = '28px';
      const rightRow = outerRow.lastElementChild;
      if (rightRow instanceof HTMLElement && rightRow !== leftRow) {
        rightRow.style.flexShrink = '0';
        rightRow.style.whiteSpace = 'nowrap';
      }
    }

    appliedAny = true;
  }

  return appliedAny;
}

export function stabilizeCompactWriterHeader(root?: ParentNode): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }
  const targetRoot: ParentNode = root ?? document;
  applyHeaderStabilization(targetRoot);

  const observeTarget =
    targetRoot instanceof Document ? (targetRoot.body ?? targetRoot.documentElement) : targetRoot;
  if (!observeTarget || typeof MutationObserver === 'undefined') {
    return () => {};
  }

  let rafId: number | null = null;
  const scheduleApply = () => {
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    rafId = window.requestAnimationFrame(() => {
      rafId = null;
      applyHeaderStabilization(targetRoot);
    });
  };

  const observer = new MutationObserver(() => {
    scheduleApply();
  });

  observer.observe(observeTarget, {
    subtree: true,
    childList: true,
    characterData: true,
  });

  return () => {
    observer.disconnect();
    if (rafId !== null) window.cancelAnimationFrame(rafId);
  };
}
