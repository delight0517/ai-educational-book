'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, SlidersHorizontal, ZoomIn, ZoomOut } from 'lucide-react';

interface NightStarEditorProps {
  title: string;
  body: string;
  onChangeBody: (next: string) => void;
  onExit: () => void;
}

type StarTextAlignment = 'left' | 'center' | 'right';

interface StarValves {
  visibleSentences: number;
  traceFadeMs: number;
  liquidSpread: number;
  glowIntensity: number;
  fontScale: number;
  textAlignment: StarTextAlignment;
}

const DEFAULT_VALVES: StarValves = {
  visibleSentences: 4,
  traceFadeMs: 1800,
  liquidSpread: 12,
  glowIntensity: 1.0,
  fontScale: 1.0,
  textAlignment: 'center',
};

const VALVES_STORAGE_KEY = 'aieb-night-star-valves-v1';

const STAR_SEEDS = [
  { x: '12%', y: '18%', size: 2, opacity: 0.35, delay: '0s' },
  { x: '27%', y: '11%', size: 1.5, opacity: 0.22, delay: '1.2s' },
  { x: '74%', y: '16%', size: 2, opacity: 0.32, delay: '0.6s' },
  { x: '86%', y: '29%', size: 1.5, opacity: 0.25, delay: '2.1s' },
  { x: '18%', y: '76%', size: 1.5, opacity: 0.24, delay: '1.7s' },
  { x: '82%', y: '79%', size: 2, opacity: 0.3, delay: '0.9s' },
  { x: '63%', y: '86%', size: 1.5, opacity: 0.2, delay: '2.6s' },
  { x: '34%', y: '82%', size: 1.5, opacity: 0.22, delay: '1.4s' },
];

interface HistoryEntry {
  text: string;
  caret: number;
}

function loadSavedValves(): StarValves {
  try {
    const raw = window.localStorage.getItem(VALVES_STORAGE_KEY);
    if (!raw) return DEFAULT_VALVES;
    const parsed = JSON.parse(raw) as Partial<StarValves>;
    return {
      visibleSentences: Math.max(1, Math.min(6, Number(parsed.visibleSentences) || DEFAULT_VALVES.visibleSentences)),
      traceFadeMs: Math.max(300, Math.min(4000, Number(parsed.traceFadeMs) || DEFAULT_VALVES.traceFadeMs)),
      liquidSpread: Math.max(4, Math.min(28, Number(parsed.liquidSpread) || DEFAULT_VALVES.liquidSpread)),
      glowIntensity: Math.max(0.4, Math.min(1.5, Number(parsed.glowIntensity) || DEFAULT_VALVES.glowIntensity)),
      fontScale: Math.max(0.7, Math.min(2.0, Number(parsed.fontScale) || DEFAULT_VALVES.fontScale)),
      textAlignment:
        parsed.textAlignment === 'left' || parsed.textAlignment === 'right'
          ? parsed.textAlignment
          : 'center',
    };
  } catch {
    return DEFAULT_VALVES;
  }
}

export default function NightStarEditor({
  title,
  body,
  onChangeBody,
  onExit,
}: NightStarEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const isComposingRef = useRef(false);
  const heatMapRef = useRef<Map<number, number>>(new Map());
  const tiltTimerRef = useRef<number | null>(null);

  // Dedicated undo/redo stack so Ctrl+Z never wipes controlled textarea text
  const historyRef = useRef<HistoryEntry[]>([{ text: body, caret: body.length }]);
  const historyIndexRef = useRef<number>(0);
  const historyTimerRef = useRef<number | null>(null);
  const isApplyingHistoryRef = useRef(false);

  const [localText, setLocalText] = useState<string>(body);
  const [caretPos, setCaretPos] = useState<number>(body.length);
  const [lanternTilt, setLanternTilt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [valves, setValves] = useState<StarValves>(() => loadSavedValves());
  const [valvesOpen, setValvesOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));

  const updateValves = useCallback((patch: Partial<StarValves>) => {
    setValves((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(VALVES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const pushHistoryImmediate = useCallback((text: string, caret: number) => {
    if (isApplyingHistoryRef.current) return;
    const hist = historyRef.current;
    const idx = historyIndexRef.current;
    const current = hist[idx];
    if (current && current.text === text) return;
    const nextHist = hist.slice(0, idx + 1);
    nextHist.push({ text, caret });
    if (nextHist.length > 120) {
      nextHist.shift();
    }
    historyRef.current = nextHist;
    historyIndexRef.current = nextHist.length - 1;
  }, []);

  const scheduleHistorySnapshot = useCallback(
    (text: string, caret: number) => {
      if (historyTimerRef.current) {
        window.clearTimeout(historyTimerRef.current);
      }
      historyTimerRef.current = window.setTimeout(() => {
        historyTimerRef.current = null;
        pushHistoryImmediate(text, caret);
      }, 380);
    },
    [pushHistoryImmediate],
  );

  // Sync external body prop changes only when they didn't originate from undo/redo or composition
  useEffect(() => {
    if (!isComposingRef.current && !isApplyingHistoryRef.current) {
      setLocalText(body);
    }
  }, [body]);

  // Stamp liquid afterglow heat around caret whenever caret or text moves
  const stampHeat = useCallback(
    (pos: number) => {
      const now = performance.now();
      const radius = Math.max(2, Math.round(valves.liquidSpread * 0.65));
      const minIdx = Math.max(0, pos - radius);
      const maxIdx = pos + radius;
      for (let i = minIdx; i <= maxIdx; i += 1) {
        const dist = Math.abs(i - pos);
        const lagOffset = dist * 28;
        const prev = heatMapRef.current.get(i) ?? 0;
        const candidate = now - lagOffset;
        if (candidate > prev) {
          heatMapRef.current.set(i, candidate);
        }
      }
      setNowMs(now);
    },
    [valves.liquidSpread],
  );

  const syncScrollFromTextarea = useCallback(() => {
    const ta = textareaRef.current;
    const ov = overlayRef.current;
    if (ta && ov) {
      ov.scrollTop = ta.scrollTop;
    }
  }, []);

  const handleUndo = useCallback(() => {
    if (historyTimerRef.current) {
      window.clearTimeout(historyTimerRef.current);
      historyTimerRef.current = null;
      pushHistoryImmediate(
        textareaRef.current?.value ?? localText,
        textareaRef.current?.selectionStart ?? caretPos,
      );
    }
    const idx = historyIndexRef.current;
    if (idx <= 0) return;
    const targetIdx = idx - 1;
    const target = historyRef.current[targetIdx];
    if (!target) return;

    isApplyingHistoryRef.current = true;
    historyIndexRef.current = targetIdx;
    setLocalText(target.text);
    setCaretPos(target.caret);
    stampHeat(target.caret);
    onChangeBody(target.text);

    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(target.caret, target.caret);
        syncScrollFromTextarea();
      }
      isApplyingHistoryRef.current = false;
    });
  }, [caretPos, localText, onChangeBody, pushHistoryImmediate, stampHeat, syncScrollFromTextarea]);

  const handleRedo = useCallback(() => {
    const idx = historyIndexRef.current;
    if (idx >= historyRef.current.length - 1) return;
    const targetIdx = idx + 1;
    const target = historyRef.current[targetIdx];
    if (!target) return;

    isApplyingHistoryRef.current = true;
    historyIndexRef.current = targetIdx;
    setLocalText(target.text);
    setCaretPos(target.caret);
    stampHeat(target.caret);
    onChangeBody(target.text);

    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(target.caret, target.caret);
        syncScrollFromTextarea();
      }
      isApplyingHistoryRef.current = false;
    });
  }, [onChangeBody, stampHeat, syncScrollFromTextarea]);

  // Smooth ~25fps afterglow decay loop (runs only while any trace heat remains)
  useEffect(() => {
    let rafId = 0;
    let lastTick = 0;
    const tick = (ts: number) => {
      if (ts - lastTick >= 40) {
        lastTick = ts;
        let hasActive = false;
        const cutoff = ts - valves.traceFadeMs;
        heatMapRef.current.forEach((stampedAt, key) => {
          if (stampedAt < cutoff) {
            heatMapRef.current.delete(key);
          } else {
            hasActive = true;
          }
        });
        setNowMs(ts);
        if (!hasActive) return;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    if (heatMapRef.current.size > 0) {
      rafId = window.requestAnimationFrame(tick);
    }
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [caretPos, localText, valves.traceFadeMs]);

  const syncCaret = useCallback(
    (dx = 0, dy = 0) => {
      if (isComposingRef.current) return;
      const el = textareaRef.current;
      if (!el) return;
      const pos = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
      setCaretPos(pos);
      stampHeat(pos);
      syncScrollFromTextarea();
      if (dx !== 0 || dy !== 0) {
        setLanternTilt({ x: dx, y: dy });
        if (tiltTimerRef.current) window.clearTimeout(tiltTimerRef.current);
        tiltTimerRef.current = window.setTimeout(() => {
          setLanternTilt({ x: 0, y: 0 });
        }, 280);
      }
    },
    [stampHeat, syncScrollFromTextarea],
  );

  useEffect(() => {
    const el = textareaRef.current;
    if (el) {
      el.focus();
      const end = el.value.length;
      el.setSelectionRange(end, end);
      el.scrollTop = el.scrollHeight;
      setCaretPos(end);
      stampHeat(end);
      syncScrollFromTextarea();
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (valvesOpen) {
          setValvesOpen(false);
          textareaRef.current?.focus();
        } else {
          onExit();
        }
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        const lowerKey = e.key.toLowerCase();
        if (lowerKey === 'z' && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          handleUndo();
          return;
        }
        if (lowerKey === 'y' || (lowerKey === 'z' && e.shiftKey)) {
          e.preventDefault();
          e.stopPropagation();
          handleRedo();
          return;
        }
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          updateValves({ fontScale: Math.min(2.0, Number((valves.fontScale + 0.1).toFixed(2))) });
        } else if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          updateValves({ fontScale: Math.max(0.7, Number((valves.fontScale - 0.1).toFixed(2))) });
        } else if (e.key === '0') {
          e.preventDefault();
          updateValves({ fontScale: 1.0 });
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      if (tiltTimerRef.current) window.clearTimeout(tiltTimerRef.current);
      if (historyTimerRef.current) window.clearTimeout(historyTimerRef.current);
    };
  }, [handleRedo, handleUndo, onExit, stampHeat, syncScrollFromTextarea, updateValves, valves.fontScale, valvesOpen]);

  const { safeCaret, relX, relY } = useMemo(() => {
    const safePos = Math.max(0, Math.min(caretPos, localText.length));
    const lineStart = localText.lastIndexOf('\n', Math.max(0, safePos - 1)) + 1;
    const lineEndIdx = localText.indexOf('\n', safePos);
    const lineEnd = lineEndIdx === -1 ? localText.length : lineEndIdx;
    const lineLen = Math.max(1, lineEnd - lineStart);
    const ratioX = (safePos - lineStart) / lineLen;
    return {
      safeCaret: safePos,
      relX: (ratioX - 0.5) * 48,
      relY: 0,
    };
  }, [caretPos, localText]);

  const lanternOffsetX = relX + lanternTilt.x * 20;
  const lanternOffsetY = relY + lanternTilt.y * 16;
  const fontSizePx = Math.round(24 * valves.fontScale);

  const renderChar = (ch: string, globalIdx: number) => {
    const dist = Math.abs(globalIdx - safeCaret);
    const proxRaw = Math.max(0, 1 - dist / (valves.liquidSpread + 1));
    const proxGlow = Math.pow(proxRaw, 1.4);
    const stampedAt = heatMapRef.current.get(globalIdx) ?? 0;
    const age = Math.max(0, nowMs - stampedAt);
    const traceGlow =
      stampedAt > 0 && age < valves.traceFadeMs
        ? Math.pow(1 - age / valves.traceFadeMs, 1.65) * 0.82
        : 0;

    const lum = Math.min(1.25, Math.max(proxGlow, traceGlow) * valves.glowIntensity);
    // Keep the entire note readable (min opacity 0.30) so user can scroll up and review/edit anytime
    const opacity = Math.min(1, 0.3 + lum * 0.7);
    const blurGlow =
      lum > 0.08
        ? `0 0 ${Math.round(6 + lum * 16)}px rgba(255, 224, 130, ${(0.25 + lum * 0.65).toFixed(2)})`
        : 'none';

    return (
      <span
        key={globalIdx}
        style={{
          opacity,
          color: lum > 0.55 ? '#fffdf2' : '#fff3cc',
          textShadow: blurGlow,
          transition: 'opacity 140ms ease-out, text-shadow 220ms ease-out',
        }}
      >
        {ch}
      </span>
    );
  };

  const renderFullNoteNodes = () => {
    const chars = Array.from(localText);
    const nodes: React.ReactNode[] = [];
    let runningOffset = 0;

    chars.forEach((ch) => {
      const idx = runningOffset;
      if (idx === safeCaret) {
        nodes.push(
          <span key={`caret-${idx}`} className="relative inline-flex items-center justify-center align-middle">
            <span
              className="pointer-events-none absolute h-14 w-14 rounded-full blur-xl"
              style={{
                background:
                  'radial-gradient(circle, rgba(255, 232, 160, 0.45) 0%, rgba(251, 191, 36, 0.16) 55%, transparent 75%)',
              }}
            />
            <span
              className="relative inline-block w-[2px] -mx-[1px] rounded-full bg-[#fff9df] animate-pulse"
              style={{
                height: `${Math.round(fontSizePx * 1.15)}px`,
                boxShadow:
                  '0 0 10px rgba(255, 240, 185, 0.98), 0 0 22px rgba(255, 210, 110, 0.85)',
                animationDuration: '1.1s',
              }}
            />
          </span>,
        );
      }
      nodes.push(renderChar(ch, idx));
      runningOffset += ch.length;
    });

    if (safeCaret === localText.length) {
      nodes.push(
        <span key="caret-end" className="relative inline-flex items-center justify-center align-middle">
          <span
            className="pointer-events-none absolute h-14 w-14 rounded-full blur-xl"
            style={{
              background:
                'radial-gradient(circle, rgba(255, 232, 160, 0.45) 0%, rgba(251, 191, 36, 0.16) 55%, transparent 75%)',
            }}
          />
          <span
            className="relative inline-block w-[2px] -mx-[1px] rounded-full bg-[#fff9df] animate-pulse"
            style={{
              height: `${Math.round(fontSizePx * 1.15)}px`,
              boxShadow:
                '0 0 10px rgba(255, 240, 185, 0.98), 0 0 22px rgba(255, 210, 110, 0.85)',
              animationDuration: '1.1s',
            }}
          />
        </span>,
      );
    }

    return nodes;
  };

  const sharedTypographyStyle: React.CSSProperties = {
    fontSize: `${fontSizePx}px`,
    lineHeight: 1.75,
    letterSpacing: '0.02em',
    textAlign: valves.textAlignment,
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex flex-col justify-between overflow-hidden bg-[#030306] text-[#fff8e1] select-none cursor-text"
      role="dialog"
      aria-label="밤하늘 별빛 집중 집필 모드"
      onClick={() => textareaRef.current?.focus()}
    >
      {/* Subtle SVG liquid glow filter + distant stars */}
      <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
        <defs>
          <filter id="star-liquid-aura">
            <feGaussianBlur in="SourceGraphic" stdDeviation="12" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7"
            />
          </filter>
        </defs>
      </svg>

      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {STAR_SEEDS.map((star, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-[#fff5cc] animate-pulse"
            style={{
              left: star.x,
              top: star.y,
              width: `${star.size}px`,
              height: `${star.size}px`,
              opacity: star.opacity,
              animationDelay: star.delay,
              animationDuration: '5s',
              boxShadow: '0 0 6px rgba(255, 236, 179, 0.45)',
            }}
          />
        ))}
        <div
          className="absolute left-1/2 top-1/2 h-80 w-[38rem] rounded-full blur-3xl transition-transform duration-500 ease-out"
          style={{
            filter: 'url(#star-liquid-aura)',
            transform: `translate(calc(-50% + ${lanternOffsetX}px), calc(-50% + ${lanternOffsetY}px))`,
            background: `radial-gradient(circle, rgba(255, 224, 140, ${(0.14 * valves.glowIntensity).toFixed(2)}) 0%, rgba(255, 198, 88, 0.05) 48%, transparent 74%)`,
          }}
        />
      </div>

      {/* Top controls: Title, Undo/Redo hint, Zoom badge, Valve customization, ESC exit */}
      <div className="relative z-20 flex items-center justify-between px-7 py-5 text-[11px] text-[#fff3cc]/45">
        <span className="truncate max-w-xs">{title || '밤하늘 별빛'}</span>
        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <span className="hidden md:inline text-[#fff3cc]/35">
            전체 노트 스크롤 · Ctrl+Z 실행취소
          </span>
          <span className="hidden sm:inline text-[#fff3cc]/30">
            {Math.round(valves.fontScale * 100)}% (Ctrl -/+)
          </span>
          <button
            type="button"
            onClick={() => setValvesOpen((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] border transition-colors cursor-pointer ${
              valvesOpen
                ? 'border-amber-300/50 bg-amber-400/15 text-amber-100'
                : 'border-[#fff3cc]/15 text-[#fff3cc]/55 hover:text-[#fff3cc]'
            }`}
            title="별빛 액체·잔광 밸브 설정"
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>밸브</span>
          </button>
          <button
            type="button"
            onClick={onExit}
            className="px-2 py-1 text-[11px] text-[#fff3cc]/45 hover:text-[#fff3cc]/90 transition-opacity cursor-pointer"
          >
            ESC 나가기
          </button>
        </div>
      </div>

      {/* Liquid & Trace Customization Valve Panel */}
      {valvesOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-7 top-14 z-30 w-72 rounded-2xl border border-amber-300/25 bg-[#120f0b]/92 p-4 text-xs text-[#f5efe6] shadow-2xl backdrop-blur-md space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-amber-200">🎛️ 별빛 액체·잔광 밸브</span>
            <button
              type="button"
              onClick={() => updateValves(DEFAULT_VALVES)}
              className="inline-flex items-center gap-1 text-[10px] text-[#bfaea0] hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              초기화
            </button>
          </div>

          <div className="space-y-1">
            <div className="text-[11px] text-[#bfaea0]">글 위치</div>
            <div className="grid grid-cols-3 gap-1" role="group" aria-label="글 위치">
              {([
                ['left', '왼쪽'],
                ['center', '가운데'],
                ['right', '오른쪽'],
              ] as const).map(([alignment, label]) => (
                <button
                  key={alignment}
                  type="button"
                  aria-pressed={valves.textAlignment === alignment}
                  onClick={() => updateValves({ textAlignment: alignment })}
                  className={`rounded border px-2 py-1.5 text-[11px] transition-colors ${
                    valves.textAlignment === alignment
                      ? 'border-amber-300/50 bg-amber-400/15 text-amber-100'
                      : 'border-white/15 text-[#bfaea0] hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] text-[#bfaea0]">
              <span>잔광(Trace) 서서히 사라짐</span>
              <span className="text-amber-200">{(valves.traceFadeMs / 1000).toFixed(1)}초</span>
            </div>
            <input
              type="range"
              min={300}
              max={4000}
              step={100}
              value={valves.traceFadeMs}
              onChange={(e) => updateValves({ traceFadeMs: Number(e.target.value) })}
              className="range range-xs range-warning w-full"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] text-[#bfaea0]">
              <span>액체 퍼짐 반경</span>
              <span className="text-amber-200">{valves.liquidSpread}자</span>
            </div>
            <input
              type="range"
              min={4}
              max={28}
              step={1}
              value={valves.liquidSpread}
              onChange={(e) => updateValves({ liquidSpread: Number(e.target.value) })}
              className="range range-xs range-warning w-full"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] text-[#bfaea0]">
              <span>등불 밝기</span>
              <span className="text-amber-200">{Math.round(valves.glowIntensity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.4}
              max={1.5}
              step={0.05}
              value={valves.glowIntensity}
              onChange={(e) => updateValves({ glowIntensity: Number(e.target.value) })}
              className="range range-xs range-warning w-full"
            />
          </label>

          <div className="flex items-center justify-between pt-1 border-t border-white/10">
            <span className="text-[11px] text-[#bfaea0]">글자 크기 (Ctrl -/+)</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => updateValves({ fontScale: Math.max(0.7, Number((valves.fontScale - 0.1).toFixed(2))) })}
                className="rounded border border-white/15 p-1 hover:bg-white/10"
              >
                <ZoomOut className="h-3 w-3" />
              </button>
              <span className="w-10 text-center text-[11px] text-amber-200">
                {Math.round(valves.fontScale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => updateValves({ fontScale: Math.min(2.0, Number((valves.fontScale + 0.1).toFixed(2))) })}
                className="rounded border border-white/15 p-1 hover:bg-white/10"
              >
                <ZoomIn className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Center: Full unified scrollable note with liquid trace luminance */}
      <div className="relative z-10 mx-auto flex min-h-0 w-full max-w-3xl flex-1 px-6">
        <div
          ref={overlayRef}
          aria-hidden="true"
          className="pointer-events-none h-full w-full overflow-y-auto py-16 px-4 font-light whitespace-pre-wrap break-words"
          style={sharedTypographyStyle}
        >
          {localText.length === 0 ? (
            <span
              className="text-[#fff5cc]/35 text-lg md:text-xl font-normal tracking-wide"
              style={{
                textShadow: '0 0 14px rgba(255, 224, 140, 0.35)',
              }}
            >
              ✦ 눈을 감고 떠오르는 생각을 적어보세요…
            </span>
          ) : (
            renderFullNoteNodes()
          )}
        </div>

        {/* Seamless aligned full-note textarea: preserves Korean IME, scroll, click-to-place caret, and Ctrl+Z */}
        <textarea
          ref={textareaRef}
          aria-label="별빛 모드 글쓰기 입력"
          lang="ko"
          inputMode="text"
          value={localText}
          onScroll={syncScrollFromTextarea}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={(e) => {
            isComposingRef.current = false;
            const next = e.currentTarget.value;
            const pos = e.currentTarget.selectionStart ?? next.length;
            setLocalText(next);
            setCaretPos(pos);
            stampHeat(pos);
            syncScrollFromTextarea();
            scheduleHistorySnapshot(next, pos);
            onChangeBody(next);
          }}
          onChange={(e) => {
            const composing = isComposingRef.current || Boolean((e.nativeEvent as InputEvent)?.isComposing);
            if (composing) return;

            const next = e.target.value;
            const pos = e.target.selectionStart ?? next.length;
            setLocalText(next);
            setCaretPos(pos);
            stampHeat(pos);
            syncScrollFromTextarea();
            if (next.endsWith('\n') || next.endsWith('.') || next.endsWith('!') || next.endsWith('?')) {
              pushHistoryImmediate(next, pos);
            } else {
              scheduleHistorySnapshot(next, pos);
            }
            onChangeBody(next);
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && !isComposingRef.current) {
              const lowerKey = e.key.toLowerCase();
              if (lowerKey === 'z' && !e.shiftKey) {
                e.preventDefault();
                e.stopPropagation();
                handleUndo();
                return;
              }
              if (lowerKey === 'y' || (lowerKey === 'z' && e.shiftKey)) {
                e.preventDefault();
                e.stopPropagation();
                handleRedo();
                return;
              }
            }
            if (isComposingRef.current || e.nativeEvent.isComposing || e.key === 'Process') return;
            const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
            const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
            requestAnimationFrame(() => syncCaret(dx, dy));
          }}
          onKeyUp={(e) => {
            if (isComposingRef.current || e.nativeEvent.isComposing || e.key === 'Process') return;
            syncCaret();
          }}
          onSelect={() => syncCaret()}
          onClick={() => syncCaret()}
          onFocus={() => syncCaret()}
          spellCheck={false}
          style={{
            ...sharedTypographyStyle,
            imeMode: 'active',
          } as React.CSSProperties}
          className="absolute inset-0 h-full w-full resize-none overflow-y-auto bg-transparent py-16 px-10 font-light text-transparent caret-transparent outline-none border-0 opacity-[0.01]"
        />
      </div>

      {/* Quiet bottom whisper */}
      <div className="relative z-10 pb-6 text-center text-[10px] tracking-widest text-[#fff3cc]/18">
        ✦
      </div>
    </div>
  );
}
