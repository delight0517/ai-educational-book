'use client';

import { useState, useRef, useEffect } from 'react';
import { AiSparkleIcon } from '@/components/icons/CustomWriterIcons';

export type FormatType =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'highlight-yellow'
  | 'highlight-green'
  | 'highlight-orange'
  | 'highlight-pink'
  | 'highlight-blue'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'quote'
  | 'code'
  | 'bullet'
  | 'number';

export interface FloatingToolbarPosition {
  top: number;
  left: number;
}

interface NotionFloatingToolbarProps {
  position: FloatingToolbarPosition | null;
  selectedText: string;
  onApplyFormat: (format: FormatType) => void;
  onAiFeedback: (text: string) => void;
  onClose: () => void;
}

export const HIGHLIGHT_COLORS = [
  { id: 'highlight-yellow', label: '노랑 형광펜', color: '#fef08a', border: '#facc15' },
  { id: 'highlight-green', label: '초록 형광펜', color: '#bbf7d0', border: '#4ade80' },
  { id: 'highlight-orange', label: '주황 형광펜', color: '#fed7aa', border: '#fb923c' },
  { id: 'highlight-pink', label: '분홍 형광펜', color: '#fbcfe8', border: '#f472b6' },
  { id: 'highlight-blue', label: '하늘 형광펜', color: '#bae6fd', border: '#38bdf8' },
] as const;

export default function NotionFloatingToolbar({
  position,
  selectedText,
  onApplyFormat,
  onAiFeedback,
  onClose,
}: NotionFloatingToolbarProps) {
  const [showColorPicker, setShowColorPicker] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);

  // Close color picker if position changes or selection lost
  useEffect(() => {
    setShowColorPicker(false);
  }, [position]);

  if (!position || !selectedText.trim()) {
    return null;
  }

  return (
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label="노션 서식 도구 모음"
      className="fixed z-50 flex items-center gap-0.5 rounded-xl border border-black/15 bg-base-100/95 p-1 shadow-2xl backdrop-blur-md transition-opacity duration-150 animate-fade-in"
      style={{
        top: `${Math.max(10, position.top)}px`,
        left: `${Math.max(10, Math.min(window.innerWidth - 380, position.left))}px`,
      }}
      onMouseDown={(e) => {
        // Prevent textarea from losing focus/selection
        e.preventDefault();
      }}
    >
      {/* Heading Group */}
      <button
        type="button"
        className="btn btn-xs btn-ghost px-2 font-bold hover:bg-base-200"
        onClick={() => onApplyFormat('h1')}
        title="대제목 (H1, #)"
      >
        H1
      </button>
      <button
        type="button"
        className="btn btn-xs btn-ghost px-2 font-bold hover:bg-base-200"
        onClick={() => onApplyFormat('h2')}
        title="중제목 (H2, ##)"
      >
        H2
      </button>

      <div className="h-4 w-px bg-base-300 mx-0.5" />

      {/* Bold (Ctrl+B) */}
      <button
        type="button"
        className="btn btn-xs btn-ghost px-2 font-black hover:bg-base-200"
        onClick={() => onApplyFormat('bold')}
        title="굵게 (Bold, Ctrl+B)"
      >
        B
      </button>

      {/* Italic (Ctrl+I) */}
      <button
        type="button"
        className="btn btn-xs btn-ghost px-2 italic font-serif hover:bg-base-200"
        onClick={() => onApplyFormat('italic')}
        title="기울임 (Italic, Ctrl+I)"
      >
        I
      </button>

      {/* Underline (Ctrl+U) */}
      <button
        type="button"
        className="btn btn-xs btn-ghost px-2 underline underline-offset-2 hover:bg-base-200"
        onClick={() => onApplyFormat('underline')}
        title="밑줄 (Underline, Ctrl+U)"
      >
        U
      </button>

      {/* Strikethrough */}
      <button
        type="button"
        className="btn btn-xs btn-ghost px-2 line-through opacity-70 hover:bg-base-200"
        onClick={() => onApplyFormat('strike')}
        title="취소선 (Strikethrough, ~~)"
      >
        S
      </button>

      <div className="h-4 w-px bg-base-300 mx-0.5" />

      {/* Highlighter Picker Dropdown Button */}
      <div className="relative">
        <button
          type="button"
          className="btn btn-xs btn-ghost gap-1 px-1.5 font-medium hover:bg-base-200 text-amber-500"
          onClick={() => setShowColorPicker((prev) => !prev)}
          title="형광펜 하이라이트 색상 선택"
        >
          <span>🖍️</span>
          <span className="text-[10px]">▼</span>
        </button>

        {showColorPicker && (
          <div
            className="absolute left-0 top-full mt-1.5 flex flex-col gap-1 rounded-xl border border-black/15 bg-base-100 p-2 shadow-2xl backdrop-blur-md"
            style={{ width: '130px' }}
            onMouseDown={(e) => e.preventDefault()}
          >
            <div className="px-1 text-[10px] font-bold opacity-60">형광펜 색상</div>
            {HIGHLIGHT_COLORS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="flex items-center gap-2 rounded-lg px-2 py-1 text-left text-xs hover:bg-base-200 font-medium transition-colors"
                onClick={() => {
                  onApplyFormat(item.id);
                  setShowColorPicker(false);
                }}
              >
                <span
                  className="h-3.5 w-3.5 rounded-full border shadow-sm shrink-0"
                  style={{ backgroundColor: item.color, borderColor: item.border }}
                />
                <span className="truncate">{item.label.split(' ')[0]}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Quote */}
      <button
        type="button"
        className="btn btn-xs btn-ghost px-2 font-serif text-sm hover:bg-base-200"
        onClick={() => onApplyFormat('quote')}
        title="인용구 (>)"
      >
        “ ”
      </button>

      {/* Inline Code */}
      <button
        type="button"
        className="btn btn-xs btn-ghost px-2 font-mono text-xs hover:bg-base-200"
        onClick={() => onApplyFormat('code')}
        title="인라인 코드 (`code`)"
      >
        &lt;/&gt;
      </button>

      {/* Bullet List */}
      <button
        type="button"
        className="btn btn-xs btn-ghost px-1.5 text-xs hover:bg-base-200"
        onClick={() => onApplyFormat('bullet')}
        title="글머리 기호 목록 (-)"
      >
        • 목록
      </button>

      <div className="h-4 w-px bg-base-300 mx-0.5" />

      {/* AI Assistant Feedback Button - Clean Blue & White */}
      <button
        type="button"
        className="btn btn-xs gap-1.5 px-2.5 font-semibold rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white border border-[#38bdf8]/40 shadow-sm shadow-sky-500/20 active:scale-95 transition-all"
        onClick={() => onAiFeedback(selectedText)}
        title="선택한 문장 AI 실시간 피드백 및 다듬기 요청"
      >
        <AiSparkleIcon size={12} color="#ffffff" className="animate-pulse" />
        <span className="text-[11px]">AI 피드백</span>
      </button>

      {/* Close button */}
      <button
        type="button"
        className="btn btn-xs btn-circle btn-ghost ms-1 text-[11px] opacity-50 hover:opacity-100"
        onClick={onClose}
        title="서식 툴바 닫기"
      >
        ✕
      </button>
    </div>
  );
}

