export type AutoScrollMode = 'off' | 'page-flip' | 'typewriter';
export type TypewriterAnchor = 'center' | 'lower';
export type AutoScrollAnimation = 'smooth' | 'direct';

export interface WriterAutoScrollConfig {
  mode: AutoScrollMode;
  anchor: TypewriterAnchor;
  animation: AutoScrollAnimation;
  minParagraphs: number;
}

export const AUTO_SCROLL_STORAGE_KEY = 'aieb-writer-autoscroll-v1';

export const DEFAULT_AUTO_SCROLL_CONFIG: WriterAutoScrollConfig = {
  mode: 'typewriter',
  anchor: 'center',
  animation: 'smooth',
  minParagraphs: 3,
};

export function normalizeAutoScrollConfig(
  raw: Partial<WriterAutoScrollConfig> | null | undefined,
): WriterAutoScrollConfig {
  const mode: AutoScrollMode =
    raw?.mode === 'off' || raw?.mode === 'page-flip' || raw?.mode === 'typewriter' ? raw.mode : 'typewriter';
  const anchor: TypewriterAnchor = raw?.anchor === 'lower' ? 'lower' : 'center';
  const animation: AutoScrollAnimation =
    raw?.animation === 'direct' ? 'direct' : 'smooth';
  const parsedMin = Number(raw?.minParagraphs);
  const minParagraphs =
    Number.isFinite(parsedMin) && parsedMin >= 1 && parsedMin <= 20
      ? Math.round(parsedMin)
      : DEFAULT_AUTO_SCROLL_CONFIG.minParagraphs;
  return { mode, anchor, animation, minParagraphs };
}

export function loadAutoScrollConfig(): WriterAutoScrollConfig {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_AUTO_SCROLL_CONFIG };
  }
  try {
    const raw = window.localStorage.getItem(AUTO_SCROLL_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUTO_SCROLL_CONFIG };
    const parsed = JSON.parse(raw) as Partial<WriterAutoScrollConfig>;
    return normalizeAutoScrollConfig(parsed);
  } catch {
    return { ...DEFAULT_AUTO_SCROLL_CONFIG };
  }
}

export function saveAutoScrollConfig(config: WriterAutoScrollConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      AUTO_SCROLL_STORAGE_KEY,
      JSON.stringify(normalizeAutoScrollConfig(config)),
    );
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

export function countNonEmptyParagraphs(text: string): number {
  if (!text) return 0;
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0).length;
}

export interface ComputeAutoScrollParams {
  config: WriterAutoScrollConfig;
  text: string;
  caretTopPx: number;
  lineHeightPx: number;
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}

export function computeAutoScrollTarget({
  config,
  text,
  caretTopPx,
  lineHeightPx,
  scrollTop,
  clientHeight,
  scrollHeight,
}: ComputeAutoScrollParams): number | null {
  if (config.mode === 'off' || clientHeight <= 0) {
    return null;
  }

  const maxScrollTop = Math.max(0, scrollHeight - clientHeight);
  if (maxScrollTop <= 0) {
    return null;
  }

  const clampTarget = (rawTop: number): number =>
    Math.max(0, Math.min(maxScrollTop, Math.round(rawTop)));

  if (config.mode === 'page-flip') {
    const relativeCaret = caretTopPx - scrollTop;
    const lowerTrigger = clientHeight * 0.78;
    const upperTrigger = Math.max(8, lineHeightPx);
    if (relativeCaret < lowerTrigger && relativeCaret >= upperTrigger) {
      return null;
    }
    const nextTop = clampTarget(caretTopPx - clientHeight * 0.18);
    return Math.abs(nextTop - scrollTop) <= 4 ? null : nextTop;
  }

  // Mod 2: typewriter follow once minimum paragraph count is reached or caret passes anchor line.
  const anchorRatio = config.anchor === 'lower' ? 0.68 : 0.48;
  const paragraphs = countNonEmptyParagraphs(text);
  if (paragraphs < config.minParagraphs && caretTopPx <= clientHeight * anchorRatio) {
    return null;
  }

  const nextTop = clampTarget(caretTopPx - clientHeight * anchorRatio);
  return Math.abs(nextTop - scrollTop) <= 4 ? null : nextTop;
}

const MIRROR_STYLE_PROPS = [
  'boxSizing',
  'width',
  'overflowX',
  'overflowY',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'fontStyle',
  'fontVariant',
  'fontWeight',
  'fontStretch',
  'fontSize',
  'fontSizeAdjust',
  'lineHeight',
  'fontFamily',
  'textAlign',
  'textTransform',
  'textIndent',
  'textDecoration',
  'letterSpacing',
  'wordSpacing',
  'tabSize',
] as const;

let cachedMirrorEl: HTMLDivElement | null = null;

function getOrCreateMirror(): HTMLDivElement {
  if (cachedMirrorEl && typeof document !== 'undefined' && document.body.contains(cachedMirrorEl)) {
    return cachedMirrorEl;
  }
  const div = document.createElement('div');
  div.setAttribute('aria-hidden', 'true');
  div.style.position = 'fixed';
  div.style.top = '-9999px';
  div.style.left = '-9999px';
  div.style.visibility = 'hidden';
  div.style.pointerEvents = 'none';
  div.style.whiteSpace = 'pre-wrap';
  div.style.wordWrap = 'break-word';
  div.style.overflowWrap = 'break-word';
  div.style.height = 'auto';
  document.body.appendChild(div);
  cachedMirrorEl = div;
  return div;
}

export function measureCaretOffsetY(
  textarea: HTMLTextAreaElement,
): { caretTopPx: number; lineHeightPx: number } {
  const computed = window.getComputedStyle(textarea);
  const parsedLineHeight = Number.parseFloat(computed.lineHeight);
  const parsedFontSize = Number.parseFloat(computed.fontSize) || 16;
  const lineHeightPx =
    Number.isFinite(parsedLineHeight) && parsedLineHeight > 0
      ? parsedLineHeight
      : parsedFontSize * 1.5;

  const caretIndex = Math.max(0, textarea.selectionEnd ?? textarea.selectionStart ?? 0);
  const mirror = getOrCreateMirror();
  for (const prop of MIRROR_STYLE_PROPS) {
    (mirror.style as unknown as Record<string, string>)[prop] = computed[prop] || '';
  }
  mirror.style.width = `${textarea.clientWidth || parseFloat(computed.width) || 600}px`;
  mirror.textContent = textarea.value.slice(0, caretIndex);

  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  mirror.appendChild(marker);

  const caretTopPx = marker.offsetTop;
  return { caretTopPx, lineHeightPx };
}

export function applyTextareaScroll(
  textarea: HTMLTextAreaElement,
  targetTop: number,
  animation: AutoScrollAnimation,
): void {
  if (animation === 'smooth' && typeof textarea.scrollTo === 'function') {
    textarea.scrollTo({ top: targetTop, behavior: 'smooth' });
    return;
  }
  textarea.scrollTop = targetTop;
}

export function runWriterAutoScroll(
  textarea: HTMLTextAreaElement,
  config: WriterAutoScrollConfig,
): number | null {
  if (config.mode === 'off') return null;
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  // Do not yank viewport away while the user has a text range selected.
  if (
    typeof textarea.selectionStart === 'number' &&
    typeof textarea.selectionEnd === 'number' &&
    textarea.selectionStart !== textarea.selectionEnd
  ) {
    return null;
  }

  const { caretTopPx, lineHeightPx } = measureCaretOffsetY(textarea);
  const targetTop = computeAutoScrollTarget({
    config,
    text: textarea.value,
    caretTopPx,
    lineHeightPx,
    scrollTop: textarea.scrollTop,
    clientHeight: textarea.clientHeight,
    scrollHeight: textarea.scrollHeight,
  });

  if (targetTop === null) return null;
  applyTextareaScroll(textarea, targetTop, config.animation);
  return targetTop;
}
