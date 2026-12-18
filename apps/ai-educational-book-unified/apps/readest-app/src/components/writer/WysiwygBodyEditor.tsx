'use client';

import React, { useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import type { FormatType } from './NotionFloatingToolbar';
import { isMovedLine } from '@/services/todoTransfer';

export interface WysiwygBodyEditorHandle {
  focus: () => void;
  applyFormat: (format: FormatType) => void;
  getMarkdown: () => string;
  setMarkdown: (md: string) => void;
}

interface WysiwygBodyEditorProps {
  id?: string;
  value: string;
  readOnly?: boolean;
  className?: string;
  style?: React.CSSProperties;
  placeholder?: string;
  onChangeMarkdown: (markdown: string) => void;
  onBlurMarkdown?: (markdown: string) => void;
  onSelectionChange?: (selectedText: string, rect?: DOMRect) => void;
  onCompositionStart?: () => void;
  onCompositionEnd?: () => void;
  onPasteFiles?: (files: File[]) => void;
  onDropFiles?: (files: File[]) => void;
}

const MOVED_LINE_STYLE = 'color:#16a34a;background:rgba(22,163,74,0.10);border-radius:4px;padding:0 4px';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function markdownToEditorHtml(markdown: string): string {
  if (!markdown) return '';
  const lines = markdown.split('\n');
  const htmlLines = lines.map((line) => {
    if (line.trim() === '') return '<div><br></div>';

    // Preserve <u>...</u> and <mark>...</mark> by temporarily tokenizing them
    const tokens: string[] = [];
    let processed = line.replace(
      /<(u|mark|s|b|strong|i|em)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi,
      (match) => {
        const idx = tokens.length;
        tokens.push(match);
        return `@@HTML_TOKEN_${idx}@@`;
      }
    );

    processed = escapeHtml(processed);

    // Headings
    const h3 = processed.match(/^###\s+(.*)$/);
    const h2 = !h3 ? processed.match(/^##\s+(.*)$/) : null;
    const h1 = !h3 && !h2 ? processed.match(/^#\s+(.*)$/) : null;
    const quote = !h3 && !h2 && !h1 ? processed.match(/^&gt;\s?(.*)$/) : null;

    let tag = 'div';
    if (h3) {
      tag = 'h3';
      processed = h3[1] ?? '';
    } else if (h2) {
      tag = 'h2';
      processed = h2[1] ?? '';
    } else if (h1) {
      tag = 'h1';
      processed = h1[1] ?? '';
    } else if (quote) {
      tag = 'blockquote';
      processed = quote[1] ?? '';
    }

    // Inline markdown
    processed = processed
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
      .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
      .replace(/`([^`\n]+)`/g, '<code>$1</code>');

    // Restore preserved HTML tokens
    processed = processed.replace(/@@HTML_TOKEN_(\d+)@@/g, (_, idx) => tokens[Number(idx)] ?? '');

    // Lines already moved to a For AI TODO note get a distinct colour so the
    // user can spot (and bulk-delete) them.
    const attrs = isMovedLine(line) ? ` data-todo-moved="1" style="${MOVED_LINE_STYLE}"` : '';
    return `<${tag}${attrs}>${processed || '<br>'}</${tag}>`;
  });

  return htmlLines.join('');
}

function serializeInlineNodes(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? '').replace(/\u00a0/g, ' ');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') return '\n';

  const inner = Array.from(el.childNodes).map(serializeInlineNodes).join('');

  if (tag === 'strong' || tag === 'b') {
    return inner ? `**${inner}**` : '';
  }
  if (tag === 'em' || tag === 'i') {
    return inner ? `*${inner}*` : '';
  }
  if (tag === 'u') {
    return inner ? `<u>${inner}</u>` : '';
  }
  if (tag === 'mark') {
    return inner ? `<mark>${inner}</mark>` : '';
  }
  if (tag === 's' || tag === 'del' || tag === 'strike') {
    return inner ? `~~${inner}~~` : '';
  }
  if (tag === 'code') {
    return inner ? `\`${inner}\`` : '';
  }
  return inner;
}

export function editorHtmlToMarkdown(root: HTMLElement): string {
  const lines: string[] = [];

  const pushBlock = (el: HTMLElement) => {
    const tag = el.tagName.toLowerCase();
    const text = serializeInlineNodes(el).replace(/\n+$/g, '');
    if (tag === 'h1') {
      lines.push(`# ${text}`);
    } else if (tag === 'h2') {
      lines.push(`## ${text}`);
    } else if (tag === 'h3') {
      lines.push(`### ${text}`);
    } else if (tag === 'blockquote') {
      lines.push(`> ${text}`);
    } else if (tag === 'ul' || tag === 'ol') {
      Array.from(el.children).forEach((li, idx) => {
        const liText = serializeInlineNodes(li).replace(/\n+$/g, '');
        lines.push(tag === 'ol' ? `${idx + 1}. ${liText}` : `- ${liText}`);
      });
    } else {
      lines.push(text);
    }
  };

  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const t = (child.textContent ?? '').replace(/\u00a0/g, ' ');
      if (t) lines.push(t);
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      pushBlock(child as HTMLElement);
    }
  }

  return lines.join('\n');
}

const WysiwygBodyEditor = React.forwardRef<WysiwygBodyEditorHandle, WysiwygBodyEditorProps>(
  function WysiwygBodyEditor(
    {
      id,
      value,
      readOnly = false,
      className = '',
      style,
      placeholder,
      onChangeMarkdown,
      onBlurMarkdown,
      onSelectionChange,
      onCompositionStart,
      onCompositionEnd,
      onPasteFiles,
      onDropFiles,
    },
    ref
  ) {
    const editorRef = useRef<HTMLDivElement>(null);
    const lastEmittedRef = useRef<string>(value);
    const isComposingRef = useRef(false);

    useEffect(() => {
      const el = editorRef.current;
      if (!el || isComposingRef.current) return;
      if (value !== lastEmittedRef.current || el.innerHTML === '') {
        lastEmittedRef.current = value;
        el.innerHTML = markdownToEditorHtml(value);
      }
    }, [value]);

    const emitChange = useCallback(() => {
      const el = editorRef.current;
      if (!el) return;
      const md = editorHtmlToMarkdown(el);
      lastEmittedRef.current = md;
      onChangeMarkdown(md);
    }, [onChangeMarkdown]);

    const applyFormat = useCallback(
      (format: FormatType) => {
        const el = editorRef.current;
        if (!el || readOnly) return;
        el.focus();

        if (format === 'bold') {
          document.execCommand('bold');
        } else if (format === 'italic') {
          document.execCommand('italic');
        } else if (format === 'underline') {
          document.execCommand('underline');
        } else if (format === 'strike') {
          document.execCommand('strikeThrough');
        } else if (format === 'highlight-yellow') {
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
            const range = sel.getRangeAt(0);
            const mark = document.createElement('mark');
            mark.className = 'bg-yellow-200/80 dark:bg-yellow-500/40 px-0.5 rounded';
            try {
              range.surroundContents(mark);
            } catch {
              const frag = range.extractContents();
              mark.appendChild(frag);
              range.insertNode(mark);
            }
          }
        } else if (format === 'h1' || format === 'h2' || format === 'h3' || format === 'quote') {
          const blockTag = format === 'quote' ? 'blockquote' : format;
          document.execCommand('formatBlock', false, blockTag);
        } else if (format === 'bullet') {
          document.execCommand('insertUnorderedList');
        } else if (format === 'align-left') {
          document.execCommand('justifyLeft');
        } else if (format === 'align-center') {
          document.execCommand('justifyCenter');
        } else if (format === 'align-right') {
          document.execCommand('justifyRight');
        }

        emitChange();
      },
      [emitChange, readOnly]
    );

    useImperativeHandle(
      ref,
      () => ({
        focus: () => editorRef.current?.focus(),
        applyFormat,
        getMarkdown: () => (editorRef.current ? editorHtmlToMarkdown(editorRef.current) : lastEmittedRef.current),
        setMarkdown: (md: string) => {
          lastEmittedRef.current = md;
          if (editorRef.current) {
            editorRef.current.innerHTML = markdownToEditorHtml(md);
          }
        },
      }),
      [applyFormat]
    );

    const handleSelectionCheck = useCallback(() => {
      if (!onSelectionChange) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        onSelectionChange('');
        return;
      }
      const text = sel.toString().trim();
      const rect = sel.rangeCount > 0 ? sel.getRangeAt(0).getBoundingClientRect() : undefined;
      onSelectionChange(text, rect);
    }, [onSelectionChange]);

    return (
      <div
        id={id}
        ref={editorRef}
        role="textbox"
        aria-multiline="true"
        aria-label="책 본문"
        contentEditable={!readOnly}
        suppressContentEditableWarning
        data-placeholder={placeholder}
        className={`${className} [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:my-2 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:my-1.5 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:my-1 [&_blockquote]:border-l-4 [&_blockquote]:border-amber-500/50 [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:opacity-85 [&_u]:underline [&_mark]:bg-yellow-200/80 dark:[&_mark]:bg-yellow-500/40 [&_mark]:px-0.5 [&_mark]:rounded [&_code]:bg-black/10 dark:[&_code]:bg-white/10 [&_code]:px-1 [&_code]:rounded [&_code]:font-mono [&_code]:text-[0.9em] empty:before:content-[attr(data-placeholder)] empty:before:opacity-30`}
        style={style}
        onInput={() => {
          if (!isComposingRef.current) {
            emitChange();
          }
        }}
        onBlur={() => {
          const el = editorRef.current;
          if (!el) return;
          const md = editorHtmlToMarkdown(el);
          lastEmittedRef.current = md;
          onBlurMarkdown?.(md);
        }}
        onMouseUp={handleSelectionCheck}
        onKeyUp={handleSelectionCheck}
        onCompositionStart={() => {
          isComposingRef.current = true;
          onCompositionStart?.();
        }}
        onCompositionEnd={() => {
          isComposingRef.current = false;
          emitChange();
          onCompositionEnd?.();
        }}
        onPaste={(event) => {
          if (!onPasteFiles) return;
          const items = Array.from(event.clipboardData?.items ?? []);
          const files = items
            .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
            .map((item) => item.getAsFile())
            .filter((file): file is File => Boolean(file));
          if (files.length > 0) {
            event.preventDefault();
            onPasteFiles(files);
          }
        }}
        onDragOver={(event) => {
          if (Array.from(event.dataTransfer?.types ?? []).includes('Files')) {
            event.preventDefault();
          }
        }}
        onDrop={(event) => {
          if (!onDropFiles) return;
          const files = Array.from(event.dataTransfer?.files ?? []).filter((file) =>
            file.type.startsWith('image/')
          );
          if (files.length > 0) {
            event.preventDefault();
            onDropFiles(files);
          }
        }}
      />
    );
  }
);

export default WysiwygBodyEditor;
