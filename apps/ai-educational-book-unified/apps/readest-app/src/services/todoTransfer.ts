/**
 * "TODO로 옮김" helpers for the writer.
 *
 * A body line that starts with TODO_MARKER was already copied into a For AI
 * TODO note. The editor renders such lines in a different colour so the user
 * can delete them in one click once they are safely recorded elsewhere.
 */

export const TODO_MARKER = '✅TODO';

const MARKER_RE = /^\s*✅TODO(?:\s|$)/;

export const isMovedLine = (line: string): boolean => MARKER_RE.test(line);

export const countMovedLines = (body: string): number =>
  body.split('\n').filter(isMovedLine).length;

/** Lines (trimmed, non-empty, not yet moved) found in a selected snippet. */
export const extractTodoItems = (snippet: string): string[] =>
  snippet
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !isMovedLine(l));

export interface MarkResult {
  body: string;
  marked: number;
  /** Items that matched no body line (nothing was changed for them). */
  unmatched: string[];
}

const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * Prefix every body line that matches one of `items` with the marker. A line
 * matches when its text (ignoring leading list/quote/heading syntax) equals the
 * item. Each body line is marked at most once.
 */
export const markMovedLines = (body: string, items: string[]): MarkResult => {
  const lines = body.split('\n');
  const used = new Set<number>();
  const unmatched: string[] = [];
  let marked = 0;
  for (const item of items) {
    const want = normalize(item);
    let hit = -1;
    for (let i = 0; i < lines.length; i++) {
      if (used.has(i) || isMovedLine(lines[i]!)) continue;
      const have = normalize(lines[i]!);
      if (have === want || normalize(lines[i]!.replace(/^(#{1,3}\s+|>\s?|[-*]\s+|\d+\.\s+)/, '')) === want) {
        hit = i;
        break;
      }
    }
    if (hit < 0) {
      unmatched.push(item);
      continue;
    }
    used.add(hit);
    lines[hit] = `${TODO_MARKER} ${lines[hit]}`;
    marked += 1;
  }
  return { body: lines.join('\n'), marked, unmatched };
};

export interface RemoveResult {
  body: string;
  removed: number;
}

/** Delete every moved line (and a blank line left directly behind it). */
export const removeMovedLines = (body: string): RemoveResult => {
  const lines = body.split('\n');
  const out: string[] = [];
  let removed = 0;
  for (let i = 0; i < lines.length; i++) {
    if (isMovedLine(lines[i]!)) {
      removed += 1;
      if (lines[i + 1] !== undefined && lines[i + 1]!.trim() === '' && out[out.length - 1]?.trim() === '') {
        i += 1;
      }
      continue;
    }
    out.push(lines[i]!);
  }
  return { body: out.join('\n'), removed };
};

/** Markdown section appended to the For AI "AIEB" note. */
export const buildForAiTodoSection = (docTitle: string, items: string[], dateLabel: string): string => {
  const head = `## ✍️ 작성기에서 옮긴 TODO — ${dateLabel} (${docTitle || '무제'})`;
  return [head, ...items.map((i) => `- [ ] ${i}`)].join('\n');
};
