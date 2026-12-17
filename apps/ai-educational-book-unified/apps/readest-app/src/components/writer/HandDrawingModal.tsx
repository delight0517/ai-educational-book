'use client';

import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

interface HandDrawingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertDrawing: (markdownImage: string) => void;
}

const PEN_COLORS = ['#1e293b', '#d97706', '#0284c7', '#059669', '#dc2626', '#ffffff'];

export default function HandDrawingModal({
  isOpen,
  onClose,
  onInsertDrawing,
}: HandDrawingModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [penColor, setPenColor] = useState('#1e293b');
  const [lineWidth, setLineWidth] = useState(3);
  const [bgDark, setBgDark] = useState(false);
  const [saving, setSaving] = useState(false);

  const resetCanvas = (dark: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = dark ? '#181512' : '#fcfaf6';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  useEffect(() => {
    if (isOpen) {
      resetCanvas(bgDark);
    }
  }, [isOpen, bgDark]);

  if (!isOpen) return null;

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const { x, y } = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const handleInsert = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaving(true);
    try {
      const dataUrl = canvas.toDataURL('image/png');
      try {
        await invoke('studio_save_image_asset', {
          dataUrl,
          sourceKind: 'drawing',
          preferredName: 'hand_drawing',
        });
      } catch {
        // Fallback still inserts inline dataUrl even outside Tauri runtime
      }
      onInsertDrawing(`\n![손그림 스케치](${dataUrl})\n`);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-base-300 bg-base-100 p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold">🎨 + 손그림 캔버스</h3>
            <p className="text-[11px] opacity-60">마우스/펜으로 스케치한 뒤 문서에 바로 삽입합니다 (Rust 에셋 저장).</p>
          </div>
          <button type="button" className="btn btn-xs btn-ghost" onClick={onClose}>
            ✕ 닫기
          </button>
        </div>

        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1">
            {PEN_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setPenColor(c)}
                className={`h-5 w-5 rounded-full border cursor-pointer ${
                  penColor === c ? 'ring-2 ring-primary ring-offset-1' : 'border-black/20'
                }`}
                style={{ backgroundColor: c }}
                aria-label={`펜 색상 ${c}`}
              />
            ))}
          </div>
          <label className="flex items-center gap-1.5 ml-2">
            <span className="opacity-70">굵기</span>
            <input
              type="range"
              min={1}
              max={14}
              value={lineWidth}
              onChange={(e) => setLineWidth(Number(e.target.value))}
              className="range range-xs w-24"
            />
          </label>
          <button
            type="button"
            className="btn btn-xs btn-ghost ml-auto"
            onClick={() => {
              const next = !bgDark;
              setBgDark(next);
              if (next && penColor === '#1e293b') setPenColor('#ffffff');
              if (!next && penColor === '#ffffff') setPenColor('#1e293b');
            }}
          >
            {bgDark ? '☀️ 밝은 종이' : '🌙 어두운 칠판'}
          </button>
          <button type="button" className="btn btn-xs btn-outline" onClick={() => resetCanvas(bgDark)}>
            지우기
          </button>
        </div>

        <canvas
          ref={canvasRef}
          width={860}
          height={460}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full rounded-xl border border-base-300 touch-none cursor-crosshair"
        />

        <div className="mt-3 flex justify-end gap-2">
          <button type="button" className="btn btn-xs btn-ghost" onClick={onClose}>
            취소
          </button>
          <button
            type="button"
            disabled={saving}
            className="btn btn-xs btn-primary"
            onClick={() => void handleInsert()}
          >
            {saving ? '저장 중...' : '문서에 삽입'}
          </button>
        </div>
      </div>
    </div>
  );
}
