'use client';

import React, { useState, useEffect, useMemo } from 'react';
import HighlightMarkdown from '@/components/writer/HighlightMarkdown';

export type ReaderTheme = 'dune' | 'paper' | 'white' | 'dark' | 'nord';
export type ReaderFont = 'serif' | 'sans' | 'mono';

const THEMES: Record<
  ReaderTheme,
  {
    name: string;
    bg: string;
    text: string;
    cardBg: string;
    border: string;
    accent: string;
  }
> = {
  paper: {
    name: '웜 리넨 페이퍼 (아이보리)',
    bg: 'bg-[#f4efe6]',
    text: 'text-[#2c241c]',
    cardBg: 'bg-[#fffdfa]',
    border: 'border-[#e2d7c7]',
    accent: '#d4884e',
  },
  dune: {
    name: '듄 아라키스 (다크 웜)',
    bg: 'bg-[#181512]',
    text: 'text-[#f5efe6]',
    cardBg: 'bg-[#221e1a]',
    border: 'border-[#383129]',
    accent: '#d4884e',
  },
  white: {
    name: '퓨어 모던 화이트',
    bg: 'bg-[#ffffff]',
    text: 'text-[#0f172a]',
    cardBg: 'bg-[#f8fafc]',
    border: 'border-[#e2e8f0]',
    accent: '#2563eb',
  },
  dark: {
    name: '미드나잇 다크',
    bg: 'bg-[#0f172a]',
    text: 'text-[#f8fafc]',
    cardBg: 'bg-[#1e293b]',
    border: 'border-[#334155]',
    accent: '#38bdf8',
  },
  nord: {
    name: '노르딕 세이지',
    bg: 'bg-[#2e3440]',
    text: 'text-[#eceff4]',
    cardBg: 'bg-[#3b4252]',
    border: 'border-[#4c566a]',
    accent: '#88c0d0',
  },
};

const FONTS: Record<ReaderFont, { name: string; class: string }> = {
  serif: {
    name: '명조 / 리터러리 (Serif)',
    class: 'font-serif leading-relaxed tracking-normal',
  },
  sans: {
    name: '고딕 / 깔끔한 본문 (Sans)',
    class: 'font-sans leading-normal tracking-tight',
  },
  mono: {
    name: '모노 / 기술 문서 (Monospace)',
    class: 'font-mono leading-normal text-sm',
  },
};

export default function ShareSitePage() {
  const [title, setTitle] = useState('제목 없는 문서');
  const [content, setContent] = useState('');
  const [theme, setTheme] = useState<ReaderTheme>('paper');
  const [font, setFont] = useState<ReaderFont>('serif');
  const [fontSize, setFontSize] = useState<number>(18);
  const [contentWidth, setContentWidth] = useState<'normal' | 'wide' | 'compact'>('normal');

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // 1. Try URL Hash / Query Parameter decompression
    const params = new URLSearchParams(window.location.search);
    const rawTitle = params.get('title');
    const rawTheme = params.get('theme') as ReaderTheme;
    const rawFont = params.get('font') as ReaderFont;

    if (rawTitle) setTitle(decodeURIComponent(rawTitle));
    if (rawTheme && THEMES[rawTheme]) setTheme(rawTheme);
    if (rawFont && FONTS[rawFont]) setFont(rawFont);

    // Hash-based payload: #data=<base64_encoded_utf8>
    const hash = window.location.hash;
    if (hash.startsWith('#data=')) {
      try {
        const b64 = hash.replace('#data=', '');
        const decoded = decodeURIComponent(escape(atob(b64)));
        const parsed = JSON.parse(decoded);
        if (parsed.title) setTitle(parsed.title);
        if (parsed.content) setContent(parsed.content);
        if (parsed.theme && THEMES[parsed.theme as ReaderTheme]) setTheme(parsed.theme);
        if (parsed.font && FONTS[parsed.font as ReaderFont]) setFont(parsed.font);
        if (parsed.fontSize) setFontSize(parsed.fontSize);
        return;
      } catch (e) {
        console.warn('Failed to parse hash payload:', e);
      }
    }

    // Default sample content if empty
    setContent(
      `# AI 시대를 살아가는 인간의 지혜\n\n기술의 발전은 인간의 한계를 시험하고, 새로운 차원의 질문을 던집니다.\n\n> "변화는 피할 수 없지만, 적응과 통찰은 우리의 선택이다."\n\n## 1. 노션 사이트형 웹 공유\n이 페이지는 독자가 앱 설치 없이 브라우저에서 바로 읽을 수 있는 노션 스타일의 웹 뷰어입니다.\n\n- **테마 커스텀**: 아이보리, 듄 다크, 퓨어 화이트 등 자유롭게 변경\n- **서체 선택**: 명조체, 고딕체, 코딩용 모노스페이스 지원\n- **반응형 최적화**: 모바일, 태블릿, 데스크톱 어디서나 완벽한 가독성\n\n원고 작성을 마치고 상단의 링크 복사 버튼을 눌러 소중한 분들에게 공유해 보세요.`
    );
  }, []);

  const activeTheme = THEMES[theme];
  const activeFont = FONTS[font];

  const widthClass = useMemo(() => {
    if (contentWidth === 'compact') return 'max-w-xl';
    if (contentWidth === 'wide') return 'max-w-4xl';
    return 'max-w-2xl md:max-w-3xl';
  }, [contentWidth]);

  return (
    <div className={`min-h-screen transition-colors duration-200 ${activeTheme.bg} ${activeTheme.text}`}>
      {/* Top Floating Reader Customization Bar */}
      <header className='sticky top-0 z-30 border-b border-black/10 backdrop-blur-md bg-opacity-80 px-4 py-2 flex flex-wrap items-center justify-between gap-3'>
        <div className='flex items-center gap-2'>
          <span className='text-sm font-bold opacity-80'>📖 Web Reader</span>
          <span className='text-xs opacity-50'>|</span>
          <span className='text-xs truncate max-w-[200px] font-medium'>{title}</span>
        </div>

        {/* Customization Controls */}
        <div className='flex items-center gap-2 text-xs'>
          {/* Theme Selector */}
          <div className='dropdown dropdown-end'>
            <button tabIndex={0} className='btn btn-xs btn-ghost border border-black/15 gap-1'>
              🎨 {activeTheme.name.split(' ')[0]}
            </button>
            <ul tabIndex={0} className='dropdown-content z-40 menu p-2 shadow-xl bg-base-100 rounded-box w-52 text-xs border border-base-300'>
              {(Object.keys(THEMES) as ReaderTheme[]).map((tKey) => (
                <li key={tKey}>
                  <button
                    onClick={() => setTheme(tKey)}
                    className={theme === tKey ? 'active font-bold' : ''}
                  >
                    {THEMES[tKey].name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Font Selector */}
          <div className='dropdown dropdown-end'>
            <button tabIndex={0} className='btn btn-xs btn-ghost border border-black/15 gap-1'>
              🔤 {activeFont.name.split(' ')[0]}
            </button>
            <ul tabIndex={0} className='dropdown-content z-40 menu p-2 shadow-xl bg-base-100 rounded-box w-48 text-xs border border-base-300'>
              {(Object.keys(FONTS) as ReaderFont[]).map((fKey) => (
                <li key={fKey}>
                  <button
                    onClick={() => setFont(fKey)}
                    className={font === fKey ? 'active font-bold' : ''}
                  >
                    {FONTS[fKey].name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Font Size Adjuster */}
          <div className='join border border-black/15'>
            <button
              onClick={() => setFontSize((s) => Math.max(14, s - 1))}
              className='join-item btn btn-xs btn-ghost px-2 font-bold'
              title='글자 축소'
            >
              A-
            </button>
            <span className='join-item btn btn-xs btn-ghost px-2 pointer-events-none opacity-80'>
              {fontSize}px
            </span>
            <button
              onClick={() => setFontSize((s) => Math.min(26, s + 1))}
              className='join-item btn btn-xs btn-ghost px-2 font-bold'
              title='글자 확대'
            >
              A+
            </button>
          </div>

          {/* Width Adjuster */}
          <button
            onClick={() => {
              if (contentWidth === 'normal') setContentWidth('wide');
              else if (contentWidth === 'wide') setContentWidth('compact');
              else setContentWidth('normal');
            }}
            className='btn btn-xs btn-ghost border border-black/15'
            title='본문 너비 조절'
          >
            ↔️ {contentWidth === 'normal' ? '기본 너비' : contentWidth === 'wide' ? '넓은 너비' : '슬림 너비'}
          </button>
        </div>
      </header>

      {/* Main Notion-like Article Canvas */}
      <main className='flex flex-col items-center justify-start p-4 sm:p-8 md:p-14'>
        <article className={`w-full ${widthClass} transition-all duration-300`}>
          {/* Article Header */}
          <div className='border-b border-black/10 pb-6 mb-8'>
            <h1 className='text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight mb-4'>
              {title}
            </h1>
            <div className='flex items-center gap-3 text-xs opacity-60'>
              <span>웹 발행 문서</span>
              <span>·</span>
              <span>노션 스타일 뷰어</span>
              <span>·</span>
              <span>글자 크기 {fontSize}px</span>
            </div>
          </div>

          {/* Article Body */}
          <div
            className={`article-content ${activeFont.class}`}
            style={{ fontSize: `${fontSize}px`, lineHeight: 1.8 }}
          >
            <HighlightMarkdown content={content} />
          </div>

          {/* Footer */}
          <footer className='mt-20 pt-8 border-t border-black/10 flex items-center justify-between text-xs opacity-60'>
            <span>Published via AI Educational Book</span>
            <span>Designed with Notion Simplicity</span>
          </footer>
        </article>
      </main>
    </div>
  );
}
