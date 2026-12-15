'use client';

import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { resolveImageUrl } from '@/lib/writerImageTokens';

interface HighlightTheme {
  bg: string;
  text: string;
  border: string;
}

const DEFAULT_HIGHLIGHT: HighlightTheme = { bg: '#fef08a', text: '#713f12', border: '#facc15' };

const HIGHLIGHT_MAP: Record<string, HighlightTheme> = {
  yellow: DEFAULT_HIGHLIGHT,
  green: { bg: '#bbf7d0', text: '#14532d', border: '#4ade80' },
  orange: { bg: '#fed7aa', text: '#7c2d12', border: '#fb923c' },
  pink: { bg: '#fbcfe8', text: '#831843', border: '#f472b6' },
  blue: { bg: '#bae6fd', text: '#0c4a6e', border: '#38bdf8' },
};

const getHighlightColor = (key?: string): HighlightTheme => {
  if (!key) return DEFAULT_HIGHLIGHT;
  const lookup = key.toLowerCase();
  return HIGHLIGHT_MAP[lookup] ?? DEFAULT_HIGHLIGHT;
};

/**
 * Preprocesses markdown to convert Notion/Obsidian style `==color:text==` or `==text==`
 * into identifiable tokens or custom markers, ensuring smooth display in ReactMarkdown.
 */
export function renderHighlightedText(
  text: string,
  onOpenWikilink?: (target: string) => void
): React.ReactNode[] {
  // Regex to match [[target|alias]], ==(color:)?text==, <mark>...</mark>, or <u>text</u>
  const regex = /\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]|==(?:(yellow|green|orange|pink|blue):)?(.*?)==|<mark(?:\s+class="[^"]*")?(?:\s+style="[^"]*")?>(.*?)<\/mark>|<u>(.*?)<\/u>/gi;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    if (match[1] !== undefined) {
      // [[target]] or [[target|alias]] Obsidian/Notion wikilink
      const target = match[1].trim();
      const label = (match[2] ?? target).trim();
      nodes.push(
        <button
          key={match.index}
          type="button"
          onClick={() => onOpenWikilink?.(target)}
          className="inline-flex items-center gap-1 rounded-md border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[0.92em] font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 transition-colors cursor-pointer mx-0.5"
          title={`노트 연결: ${target}`}
        >
          <span className="opacity-70">[[</span>
          <span>{label}</span>
          <span className="opacity-70">]]</span>
        </button>
      );
    } else if (match[4] !== undefined) {
      // ==color:text== or ==text==
      const color = getHighlightColor(match[3]);
      const content = match[4];
      nodes.push(
        <mark
          key={match.index}
          className="rounded px-1.5 py-0.5 font-medium transition-colors inline-block my-0.5"
          style={{
            backgroundColor: color.bg,
            color: color.text,
            boxShadow: `0 1px 0 ${color.border}`,
          }}
        >
          {content}
        </mark>
      );
    } else if (match[5] !== undefined) {
      // <mark>...</mark>
      const color = DEFAULT_HIGHLIGHT;
      nodes.push(
        <mark
          key={match.index}
          className="rounded px-1.5 py-0.5 font-medium transition-colors inline-block my-0.5"
          style={{
            backgroundColor: color.bg,
            color: color.text,
            boxShadow: `0 1px 0 ${color.border}`,
          }}
        >
          {match[5]}
        </mark>
      );
    } else if (match[6] !== undefined) {
      // <u>...</u>
      nodes.push(
        <u key={match.index} className="underline decoration-primary decoration-2 underline-offset-4 font-medium">
          {match[6]}
        </u>
      );
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [text];
}

interface HighlightMarkdownProps {
  content: string;
  onOpenWikilink?: (target: string) => void;
}

const safeMarkdownUrlTransform = (url: string): string => {
  const trimmed = url.trim();
  if (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('aieb-img://') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('asset:') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('#')
  ) {
    return trimmed;
  }
  return '';
};

export default function HighlightMarkdown({ content, onOpenWikilink }: HighlightMarkdownProps) {
  const paragraphAlignment = new Map<number, 'left' | 'center' | 'right'>();
  content.split(/\r?\n/).forEach((line, index) => {
    const match = line.match(/^<!-- aieb-align:(left|center|right) -->$/);
    if (match) paragraphAlignment.set(index + 2, match[1] as 'left' | 'center' | 'right');
  });
  const renderedContent = content.replace(
    /<!-- aieb-align:(?:left|center|right) -->/g,
    (marker) => ' '.repeat(marker.length),
  );

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      urlTransform={safeMarkdownUrlTransform}
      components={{
        img: ({ src, alt }) => {
          const resolvedSrc = typeof src === 'string' ? resolveImageUrl(src) : '';
          if (!resolvedSrc) return null;
          return (
            <span className="my-4 block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolvedSrc}
                alt={alt || '삽입된 이미지'}
                className="max-h-[540px] max-w-full rounded-xl border border-base-300/60 bg-base-200/20 object-contain shadow-sm"
                loading="lazy"
              />
            </span>
          );
        },
        p: ({ children, node }) => {
          const textAlign = paragraphAlignment.get(node?.position?.start.line ?? 0);
          const style = textAlign ? { textAlign } : undefined;
          if (typeof children === 'string') {
            return <p className="mb-4 leading-relaxed" style={style}>{renderHighlightedText(children, onOpenWikilink)}</p>;
          }
          if (Array.isArray(children)) {
            const mapped = children.map((child, idx) => {
              if (typeof child === 'string') {
                return <React.Fragment key={idx}>{renderHighlightedText(child, onOpenWikilink)}</React.Fragment>;
              }
              return child;
            });
            return <p className="mb-4 leading-relaxed" style={style}>{mapped}</p>;
          }
          return <p className="mb-4 leading-relaxed" style={style}>{children}</p>;
        },
        li: ({ children }) => {
          if (typeof children === 'string') {
            return <li>{renderHighlightedText(children, onOpenWikilink)}</li>;
          }
          if (Array.isArray(children)) {
            const mapped = children.map((child, idx) => {
              if (typeof child === 'string') {
                return <React.Fragment key={idx}>{renderHighlightedText(child, onOpenWikilink)}</React.Fragment>;
              }
              return child;
            });
            return <li>{mapped}</li>;
          }
          return <li>{children}</li>;
        },
      }}
    >
      {renderedContent}
    </ReactMarkdown>
  );
}

