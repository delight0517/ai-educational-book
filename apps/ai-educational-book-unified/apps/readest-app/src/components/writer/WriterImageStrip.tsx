'use client';

import React, { useMemo, useState } from 'react';
import { Image as ImageIcon, Maximize2, Trash2, X } from 'lucide-react';
import { extractMarkdownImages, type ExtractedWriterImage } from '@/lib/writerImageTokens';

interface WriterImageStripProps {
  markdownBody: string;
  onRemoveImage: (image: ExtractedWriterImage) => void;
}

export default function WriterImageStrip({ markdownBody, onRemoveImage }: WriterImageStripProps) {
  const images = useMemo(() => extractMarkdownImages(markdownBody), [markdownBody]);
  const [lightboxImg, setLightboxImg] = useState<ExtractedWriterImage | null>(null);

  if (images.length === 0) return null;

  return (
    <>
      <div className="mb-3 rounded-xl border border-base-300/70 bg-base-200/35 px-3 py-2.5">
        <div className="mb-2 flex items-center justify-between text-[11px] font-semibold opacity-75">
          <span className="inline-flex items-center gap-1.5">
            <ImageIcon className="h-3.5 w-3.5 text-primary" />
            <span>삽입된 손그림 · 이미지 ({images.length})</span>
          </span>
          <span className="opacity-60">클릭하면 크게 보기 · 본문에서는 짧은 토큰으로 깔끔하게 유지됩니다</span>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {images.map((img) => (
            <div
              key={img.id}
              className="group relative flex flex-col overflow-hidden rounded-lg border border-base-300/80 bg-base-100/90 shadow-sm transition-all hover:border-primary/50 hover:shadow"
            >
              <button
                type="button"
                onClick={() => setLightboxImg(img)}
                className="relative h-24 w-36 overflow-hidden bg-base-200/40 cursor-pointer"
                title={`${img.alt} 크게 보기`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.src}
                  alt={img.alt}
                  className="h-full w-full object-contain transition-transform duration-150 group-hover:scale-105"
                />
                <span className="pointer-events-none absolute bottom-1 right-1 rounded bg-black/55 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100">
                  <Maximize2 className="h-3 w-3" />
                </span>
              </button>
              <div className="flex items-center justify-between gap-1 px-2 py-1 text-[10px]">
                <span className="max-w-[96px] truncate opacity-75">{img.alt}</span>
                <button
                  type="button"
                  onClick={() => onRemoveImage(img)}
                  className="rounded p-0.5 text-error/70 hover:bg-error/15 hover:text-error transition-colors cursor-pointer"
                  title="문서에서 이 이미지 삭제"
                  aria-label={`${img.alt} 삭제`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {lightboxImg && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setLightboxImg(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-[90vw] overflow-hidden rounded-2xl border border-white/15 bg-base-100 p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between gap-4 px-1">
              <span className="text-xs font-bold">{lightboxImg.alt}</span>
              <button
                type="button"
                onClick={() => setLightboxImg(null)}
                className="btn btn-xs btn-ghost btn-circle"
                aria-label="닫기"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxImg.src}
              alt={lightboxImg.alt}
              className="max-h-[78vh] max-w-[85vw] rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </>
  );
}
