'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { type FormatType, HIGHLIGHT_COLORS } from './NotionFloatingToolbar';
import {
  DEFAULT_AUTO_SCROLL_CONFIG,
  loadAutoScrollConfig,
  normalizeAutoScrollConfig,
  runWriterAutoScroll,
  saveAutoScrollConfig,
  type WriterAutoScrollConfig,
} from '@/lib/writerAutoScroll';
import { stabilizeCompactWriterHeader } from '@/lib/writerHeaderStabilizer';

interface NotionTopRibbonProps {
  onApplyFormat: (format: FormatType) => void;
  hasSelection: boolean;
  onOpenHandDrawing?: () => void;
  onOpenNightStar?: () => void;
  onOpenAiTutor?: () => void;
  onOpenInAppLibrary?: () => void;
  onOpenGrowthTree?: () => void;
  onOpen3DForest?: () => void;
  zoomPercent?: number;
  onChangeZoom?: (delta: number) => void;
  autoScrollConfig?: WriterAutoScrollConfig;
  onChangeAutoScroll?: (patch: Partial<WriterAutoScrollConfig>) => void;
}

type RibbonGroup = 'format' | 'creative' | 'growth' | 'autoscroll' | null;

export default function NotionTopRibbon({
  onApplyFormat,
  hasSelection,
  onOpenHandDrawing,
  onOpenNightStar,
  onOpenAiTutor,
  onOpenInAppLibrary,
  onOpenGrowthTree,
  onOpen3DForest,
  zoomPercent,
  onChangeZoom,
  autoScrollConfig,
  onChangeAutoScroll,
}: NotionTopRibbonProps) {
  const [openGroup, setOpenGroup] = useState<RibbonGroup>(null);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [internalScrollConfig, setInternalScrollConfig] = useState<WriterAutoScrollConfig>(() =>
    typeof window === 'undefined' ? { ...DEFAULT_AUTO_SCROLL_CONFIG } : loadAutoScrollConfig(),
  );

  const resolvedScrollConfig = autoScrollConfig ?? internalScrollConfig;
  const scrollConfigRef = useRef<WriterAutoScrollConfig>(resolvedScrollConfig);
  scrollConfigRef.current = resolvedScrollConfig;

  const handleChangeAutoScroll = useCallback(
    (patch: Partial<WriterAutoScrollConfig>) => {
      if (onChangeAutoScroll) {
        onChangeAutoScroll(patch);
        return;
      }
      setInternalScrollConfig((prev) => {
        const next = normalizeAutoScrollConfig({ ...prev, ...patch });
        saveAutoScrollConfig(next);
        return next;
      });
    },
    [onChangeAutoScroll],
  );

  useEffect(() => stabilizeCompactWriterHeader(), []);

  useEffect(() => {
    if (onChangeAutoScroll || typeof document === 'undefined') return;
    const el = document.getElementById('writer-body') as HTMLTextAreaElement | null;
    if (!el) return;

    const activeMode = resolvedScrollConfig.mode;
    el.style.paddingBottom = activeMode === 'off' ? '' : '55vh';
    if (activeMode === 'off') {
      return () => {
        el.style.paddingBottom = '';
      };
    }

    let rafId: number | null = null;
    const scheduleScroll = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        runWriterAutoScroll(el, scrollConfigRef.current);
      });
    };

    const onInput = () => scheduleScroll();
    const onCompositionEnd = () => scheduleScroll();
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        e.key === 'Enter' ||
        e.key === 'Backspace' ||
        e.key === 'Delete' ||
        e.key.length === 1
      ) {
        scheduleScroll();
      }
    };

    el.addEventListener('input', onInput);
    el.addEventListener('compositionend', onCompositionEnd);
    el.addEventListener('keyup', onKeyUp);
    scheduleScroll();

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      el.removeEventListener('input', onInput);
      el.removeEventListener('compositionend', onCompositionEnd);
      el.removeEventListener('keyup', onKeyUp);
      el.style.paddingBottom = '';
    };
  }, [onChangeAutoScroll, resolvedScrollConfig.mode, resolvedScrollConfig.anchor, resolvedScrollConfig.animation]);

  const toggleGroup = (group: Exclude<RibbonGroup, null>) => {
    setOpenGroup((prev) => (prev === group ? null : group));
    setShowColorPicker(false);
  };

  const scrollButtonLabel =
    resolvedScrollConfig.mode === 'page-flip'
      ? 'Mod 1 · 페이지넘김'
      : resolvedScrollConfig.mode === 'typewriter'
        ? `Mod 2 · ${resolvedScrollConfig.anchor === 'lower' ? '하단추적' : '중앙추적'}`
        : '자동 스크롤';

  return (
    <div
      role="toolbar"
      aria-label="상단 카테고리별 도구 모음"
      className="relative z-50 flex flex-wrap items-center gap-1.5 border-b border-black/10 px-4 py-1.5 text-xs bg-base-100/95"
      onMouseDown={(e) => {
        // Prevent losing textarea focus/selection
        e.preventDefault();
      }}
    >
      {/* Category 1: Formatting (Collapsible) */}
      <div className="relative">
        <button
          type="button"
          className={`btn btn-xs gap-1 px-2.5 ${
            openGroup === 'format'
              ? 'btn-primary font-bold'
              : 'btn-ghost border border-base-300/70 opacity-85 hover:opacity-100'
          }`}
          aria-expanded={openGroup === 'format'}
          onClick={() => toggleGroup('format')}
          title="제목 · 굵게 · 형광펜 · 목록 서식 열기/접기"
        >
          <span className="font-serif font-bold">Aa</span>
          <span>서식</span>
          <span className="text-[9px] opacity-70">{openGroup === 'format' ? '▲' : '▼'}</span>
        </button>

        {openGroup === 'format' && (
          <div
            className="absolute left-0 top-full mt-1.5 z-[120] flex flex-wrap items-center gap-1 rounded-xl border border-black/20 bg-base-100 p-2 shadow-2xl w-[min(34rem,calc(100vw-2rem))]"
            onMouseDown={(e) => e.preventDefault()}
          >
            {(['h1', 'h2', 'h3'] as const).map((h) => (
              <button
                key={h}
                type="button"
                className="btn btn-xs btn-ghost px-2 font-bold"
                onClick={() => onApplyFormat(h)}
              >
                {h.toUpperCase()}
              </button>
            ))}
            <div className="h-4 w-px bg-base-300 mx-0.5" />
            <button type="button" className="btn btn-xs btn-ghost px-2 font-black" onClick={() => onApplyFormat('bold')} title="굵게 (Ctrl+B)">B</button>
            <button type="button" className="btn btn-xs btn-ghost px-2 italic font-serif" onClick={() => onApplyFormat('italic')} title="기울임 (Ctrl+I)">I</button>
            <button type="button" className="btn btn-xs btn-ghost px-2 underline" onClick={() => onApplyFormat('underline')} title="밑줄 (Ctrl+U)">U</button>
            <button type="button" className="btn btn-xs btn-ghost px-2 line-through opacity-75" onClick={() => onApplyFormat('strike')} title="취소선">S</button>
            <div className="h-4 w-px bg-base-300 mx-0.5" />
            <div className="relative">
              <button
                type="button"
                className="btn btn-xs btn-ghost gap-1 px-2 text-amber-500 font-semibold"
                onClick={() => setShowColorPicker((prev) => !prev)}
              >
                <span>🖍️ 형광펜</span>
                <span className="text-[9px]">▼</span>
              </button>
              {showColorPicker && (
                <div className="absolute left-0 top-full mt-1 z-50 flex flex-col gap-1 rounded-xl border border-black/15 bg-base-100 p-2 shadow-2xl w-32">
                  {HIGHLIGHT_COLORS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="flex items-center gap-2 rounded-lg px-2 py-1 text-left text-xs hover:bg-base-200"
                      onClick={() => {
                        onApplyFormat(item.id);
                        setShowColorPicker(false);
                      }}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border shrink-0"
                        style={{ backgroundColor: item.color, borderColor: item.border }}
                      />
                      <span className="truncate">{item.label.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="h-4 w-px bg-base-300 mx-0.5" />
            <button type="button" className="btn btn-xs btn-ghost px-2 font-serif" onClick={() => onApplyFormat('quote')}>“ ” 인용</button>
            <button type="button" className="btn btn-xs btn-ghost px-2 font-mono" onClick={() => onApplyFormat('code')}>&lt;/&gt;</button>
            <button type="button" className="btn btn-xs btn-ghost px-2" onClick={() => onApplyFormat('bullet')}>• 목록</button>
            <button type="button" className="btn btn-xs btn-ghost px-2" onClick={() => onApplyFormat('number')}>1. 번호</button>
            <div className="h-4 w-px bg-base-300 mx-0.5" />
            <button type="button" className="btn btn-xs btn-ghost px-2" onClick={() => onApplyFormat('align-left')} title="왼쪽 정렬" aria-label="왼쪽 정렬">≡←</button>
            <button type="button" className="btn btn-xs btn-ghost px-2" onClick={() => onApplyFormat('align-center')} title="가운데 정렬" aria-label="가운데 정렬">≡</button>
            <button type="button" className="btn btn-xs btn-ghost px-2" onClick={() => onApplyFormat('align-right')} title="오른쪽 정렬" aria-label="오른쪽 정렬">→≡</button>
          </div>
        )}
      </div>

      {/* Always-visible night-sky focus writing entry (no dropdown needed) */}
      {onOpenNightStar && (
        <button
          type="button"
          className="btn btn-xs gap-1 px-2.5 bg-zinc-900 text-amber-200 hover:bg-black border border-amber-400/40 font-bold"
          onClick={() => {
            setOpenGroup(null);
            onOpenNightStar();
          }}
          title="밤하늘 별빛 집중 글쓰기 모드 (검은 화면 · 등불 집중)"
        >
          🌙 밤하늘 글쓰기
        </button>
      )}

      {/* Category 2: Creative & Focus Modes (Collapsible) */}
      {(onOpenHandDrawing || onOpenNightStar) && (
        <div className="relative">
          <button
            type="button"
            className={`btn btn-xs gap-1 px-2.5 ${
              openGroup === 'creative'
                ? 'bg-amber-500/20 text-amber-300 border-amber-400/40 font-bold'
                : 'btn-ghost border border-base-300/70 opacity-85 hover:opacity-100'
            }`}
            aria-expanded={openGroup === 'creative'}
            onClick={() => toggleGroup('creative')}
            title="손그림 · 밤하늘 글쓰기"
          >
            <span>🎨 그림·집중모드</span>
            <span className="text-[9px] opacity-70">{openGroup === 'creative' ? '▲' : '▼'}</span>
          </button>

          {openGroup === 'creative' && (
            <div
              className="absolute left-0 top-full mt-1.5 z-[120] flex flex-col gap-1 rounded-xl border border-black/20 bg-base-100 p-1.5 shadow-2xl min-w-[170px]"
              onMouseDown={(e) => e.preventDefault()}
            >
              {onOpenNightStar && (
                <button
                  type="button"
                  className="btn btn-xs justify-start bg-zinc-900 text-amber-200 hover:bg-black border border-amber-400/30"
                  onClick={() => {
                    setOpenGroup(null);
                    onOpenNightStar();
                  }}
                >
                  🌙 밤하늘 글쓰기 (별빛 집중 등불)
                </button>
              )}
              {onOpenHandDrawing && (
                <button
                  type="button"
                  className="btn btn-xs btn-ghost justify-start"
                  onClick={() => {
                    setOpenGroup(null);
                    onOpenHandDrawing();
                  }}
                >
                  + 🎨 손그림 캔버스
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Category 3: Learning & Growth World (Collapsible) */}
      {(onOpenAiTutor || onOpenInAppLibrary || onOpenGrowthTree || onOpen3DForest) && (
        <div className="relative">
          <button
            type="button"
            className={`btn btn-xs gap-1 px-2.5 ${
              openGroup === 'growth'
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40 font-bold'
                : 'btn-ghost border border-base-300/70 opacity-85 hover:opacity-100'
            }`}
            aria-expanded={openGroup === 'growth'}
            onClick={() => toggleGroup('growth')}
            title="AI선생님 · 서재 · 스킬트리 · 3D 숲마을"
          >
            <span>🌱 학습·성장</span>
            <span className="text-[9px] opacity-70">{openGroup === 'growth' ? '▲' : '▼'}</span>
          </button>

          {openGroup === 'growth' && (
            <div
              className="absolute left-0 top-full mt-1.5 z-[120] flex flex-col gap-1 rounded-xl border border-black/20 bg-base-100 p-1.5 shadow-2xl min-w-[190px]"
              onMouseDown={(e) => e.preventDefault()}
            >
              {onOpenAiTutor && (
                <button
                  type="button"
                  className="btn btn-xs btn-ghost justify-start"
                  onClick={() => {
                    setOpenGroup(null);
                    onOpenAiTutor();
                  }}
                >
                  🎓 AI선생님 · 유튜브 DB
                </button>
              )}
              {onOpenInAppLibrary && (
                <button
                  type="button"
                  className="btn btn-xs btn-ghost justify-start"
                  onClick={() => {
                    setOpenGroup(null);
                    onOpenInAppLibrary();
                  }}
                >
                  📚 통합 서재 열기
                </button>
              )}
              {onOpenGrowthTree && (
                <button
                  type="button"
                  className="btn btn-xs btn-ghost justify-start text-emerald-600 dark:text-emerald-300"
                  onClick={() => {
                    setOpenGroup(null);
                    onOpenGrowthTree();
                  }}
                >
                  🌱 1만 시간 스킬트리
                </button>
              )}
              {onOpen3DForest && (
                <button
                  type="button"
                  className="btn btn-xs justify-start bg-emerald-700 hover:bg-emerald-800 text-white border-transparent"
                  onClick={() => {
                    setOpenGroup(null);
                    onOpen3DForest();
                  }}
                >
                  🌲 3D 숲마을 교실
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Category 4: Auto-Scroll Mods (Mod 1 / Mod 2 / Mod 3) */}
      <div className="relative">
        <button
          type="button"
          className={`btn btn-xs gap-1 px-2.5 ${
            openGroup === 'autoscroll' || resolvedScrollConfig.mode !== 'off'
              ? 'bg-[#d4884e]/20 text-[#d4884e] border-[#d4884e]/45 font-bold'
              : 'btn-ghost border border-base-300/70 opacity-85 hover:opacity-100'
          }`}
          aria-expanded={openGroup === 'autoscroll'}
          onClick={() => toggleGroup('autoscroll')}
          title="자동 스크롤 모드 (Mod 1 페이지 넘김 · Mod 2 문단 추적 · Mod 3 애니메이션)"
        >
          <span>↕ {scrollButtonLabel}</span>
          <span className="text-[9px] opacity-70">{openGroup === 'autoscroll' ? '▲' : '▼'}</span>
        </button>

        {openGroup === 'autoscroll' && (
          <div
            className="absolute left-0 top-full mt-1.5 z-[120] flex flex-col gap-2 rounded-xl border border-[#d4884e]/35 bg-[#181512] text-[#f5efe6] p-3 shadow-2xl min-w-[270px]"
            onMouseDown={(e) => e.preventDefault()}
          >
            <div className="text-[11px] font-bold text-[#d4884e] tracking-wide">
              집필 자동 스크롤 Mod
            </div>
            <div className="flex flex-col gap-1">
              <button
                type="button"
                className={`btn btn-xs justify-start ${
                  resolvedScrollConfig.mode === 'off'
                    ? 'bg-[#d4884e] text-[#181512] font-bold border-transparent'
                    : 'btn-ghost text-[#f5efe6]/85 hover:bg-white/10'
                }`}
                onClick={() => handleChangeAutoScroll({ mode: 'off' })}
              >
                꺼짐 (수동 스크롤)
              </button>
              <button
                type="button"
                className={`btn btn-xs justify-start ${
                  resolvedScrollConfig.mode === 'page-flip'
                    ? 'bg-[#d4884e] text-[#181512] font-bold border-transparent'
                    : 'btn-ghost text-[#f5efe6]/85 hover:bg-white/10'
                }`}
                onClick={() => handleChangeAutoScroll({ mode: 'page-flip' })}
              >
                Mod 1 · 페이지 넘김 (하단 도달 시 한 페이지 내림)
              </button>
              <button
                type="button"
                className={`btn btn-xs justify-start ${
                  resolvedScrollConfig.mode === 'typewriter'
                    ? 'bg-[#d4884e] text-[#181512] font-bold border-transparent'
                    : 'btn-ghost text-[#f5efe6]/85 hover:bg-white/10'
                }`}
                onClick={() => handleChangeAutoScroll({ mode: 'typewriter' })}
              >
                Mod 2 · 문단 추적 (3문단 이상 따라옴)
              </button>
            </div>

            {resolvedScrollConfig.mode === 'typewriter' && (
              <div className="border-t border-[#f5efe6]/15 pt-2 flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#bfaea0]">Mod 2 추적 위치</span>
                <div className="join">
                  <button
                    type="button"
                    className={`join-item btn btn-xs ${
                      resolvedScrollConfig.anchor === 'center'
                        ? 'bg-[#d4884e] text-[#181512] font-bold border-transparent'
                        : 'btn-ghost text-[#f5efe6]/80 border border-[#f5efe6]/20'
                    }`}
                    onClick={() => handleChangeAutoScroll({ anchor: 'center' })}
                  >
                    중앙
                  </button>
                  <button
                    type="button"
                    className={`join-item btn btn-xs ${
                      resolvedScrollConfig.anchor === 'lower'
                        ? 'bg-[#d4884e] text-[#181512] font-bold border-transparent'
                        : 'btn-ghost text-[#f5efe6]/80 border border-[#f5efe6]/20'
                    }`}
                    onClick={() => handleChangeAutoScroll({ anchor: 'lower' })}
                  >
                    하단
                  </button>
                </div>
              </div>
            )}

            <div className="border-t border-[#f5efe6]/15 pt-2 flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#bfaea0]">Mod 3 애니메이션</span>
              <div className="join">
                <button
                  type="button"
                  className={`join-item btn btn-xs ${
                    resolvedScrollConfig.animation === 'smooth'
                      ? 'bg-[#d4884e] text-[#181512] font-bold border-transparent'
                      : 'btn-ghost text-[#f5efe6]/80 border border-[#f5efe6]/20'
                  }`}
                  onClick={() => handleChangeAutoScroll({ animation: 'smooth' })}
                >
                  Smooth
                </button>
                <button
                  type="button"
                  className={`join-item btn btn-xs ${
                    resolvedScrollConfig.animation === 'direct'
                      ? 'bg-[#d4884e] text-[#181512] font-bold border-transparent'
                      : 'btn-ghost text-[#f5efe6]/80 border border-[#f5efe6]/20'
                  }`}
                  onClick={() => handleChangeAutoScroll({ animation: 'direct' })}
                >
                  Direct
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Selection Active Status Indicator */}
      {hasSelection && (
        <span className="hidden md:inline-flex items-center gap-1 text-[10px] text-amber-500 font-semibold bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">
          ✨ 선택 영역 서식 가능
        </span>
      )}

      {/* Right-aligned Essential Controls */}
      <div className="ms-auto flex items-center gap-1.5">
        {onChangeZoom && (
          <div className="join border border-base-300/80">
            <button
              type="button"
              className="join-item btn btn-xs btn-ghost px-1.5"
              onClick={() => onChangeZoom(-10)}
              title="축소 (Ctrl -)"
            >
              -
            </button>
            <span className="join-item px-1.5 text-[10px] flex items-center opacity-70">
              {zoomPercent ?? 100}%
            </span>
            <button
              type="button"
              className="join-item btn btn-xs btn-ghost px-1.5"
              onClick={() => onChangeZoom(10)}
              title="확대 (Ctrl +)"
            >
              +
            </button>
          </div>
        )}

        
      </div>
    </div>
  );
}
