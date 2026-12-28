import { describe, expect, it } from 'vitest';
import {
  TODO_MARKER,
  buildForAiTodoSection,
  countMovedLines,
  extractTodoItems,
  isMovedLine,
  markMovedLines,
  removeMovedLines,
} from '@/services/todoTransfer';
import { markdownToEditorHtml } from '@/components/writer/WysiwygBodyEditor';

describe('todoTransfer', () => {
  it('extracts trimmed, non-empty, not-yet-moved lines from a snippet', () => {
    expect(extractTodoItems(' 하나 \n\n둘\n✅TODO 셋')).toEqual(['하나', '둘']);
  });

  it('marks matching lines once and reports unmatched items', () => {
    const body = '# 제목\n하나\n- 둘\n하나';
    const r = markMovedLines(body, ['하나', '둘', '없음']);
    expect(r.marked).toBe(2);
    expect(r.unmatched).toEqual(['없음']);
    expect(r.body).toBe(`# 제목\n${TODO_MARKER} 하나\n${TODO_MARKER} - 둘\n하나`);
  });

  it('does not mark an already moved line twice', () => {
    const once = markMovedLines('하나', ['하나']).body;
    const twice = markMovedLines(once, ['하나']);
    expect(twice.marked).toBe(0);
    expect(twice.body).toBe(once);
  });

  it('counts and removes moved lines without touching others', () => {
    const body = `앞\n\n${TODO_MARKER} 하나\n\n뒤\n${TODO_MARKER} 둘`;
    expect(countMovedLines(body)).toBe(2);
    const r = removeMovedLines(body);
    expect(r.removed).toBe(2);
    expect(r.body).toBe('앞\n\n뒤');
    expect(isMovedLine(r.body)).toBe(false);
  });

  it('builds a For AI checklist section', () => {
    expect(buildForAiTodoSection('후원', ['a', 'b'], '2026-12-18')).toBe(
      '## ✍️ 작성기에서 옮긴 TODO — 2026-12-18 (후원)\n- [ ] a\n- [ ] b',
    );
  });

  it('renders moved lines with a distinct colour in the editor html', () => {
    const html = markdownToEditorHtml(`보통\n${TODO_MARKER} 옮김`);
    expect(html).toContain('<div>보통</div>');
    expect(html).toContain('data-todo-moved="1"');
    expect(html).toContain('color:#16a34a');
  });
});
