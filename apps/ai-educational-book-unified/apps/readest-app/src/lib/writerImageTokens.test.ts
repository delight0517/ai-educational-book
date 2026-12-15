import { describe, expect, it } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import {
  compactImageTokens,
  expandImageTokens,
  extractMarkdownImages,
} from './writerImageTokens';
import HighlightMarkdown from '@/components/writer/HighlightMarkdown';

const SAMPLE_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('writerImageTokens & HighlightMarkdown data:image rendering', () => {
  it('compacts long data URLs into short tokens and expands back losslessly', () => {
    const md = `본문 시작\n\n![손그림 스케치](${SAMPLE_PNG})\n\n본문 끝`;
    const compacted = compactImageTokens(md);

    expect(compacted).not.toContain('base64,iVBOR');
    expect(compacted).toMatch(/!\[손그림 스케치\]\(aieb-img:\/\/img_[a-z0-9]+\)/);

    const expanded = expandImageTokens(compacted);
    expect(expanded).toBe(md);
  });

  it('extracts images with resolved data URLs from both compacted and raw markdown', () => {
    const md = `![손그림 스케치](${SAMPLE_PNG})`;
    const compacted = compactImageTokens(md);

    const fromRaw = extractMarkdownImages(md);
    const fromCompacted = extractMarkdownImages(compacted);

    expect(fromRaw).toHaveLength(1);
    expect(fromCompacted).toHaveLength(1);
    expect(fromRaw[0]?.src).toBe(SAMPLE_PNG);
    expect(fromCompacted[0]?.src).toBe(SAMPLE_PNG);
  });

  it('renders data:image hand drawings in HighlightMarkdown (reading & preview modes)', () => {
    const md = `테스트 문서\n\n![손그림 스케치](${SAMPLE_PNG})`;
    render(React.createElement(HighlightMarkdown, { content: md }));
    const img = screen.getByRole('img', { name: '손그림 스케치' }) as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.getAttribute('src')).toBe(SAMPLE_PNG);
  });
});
