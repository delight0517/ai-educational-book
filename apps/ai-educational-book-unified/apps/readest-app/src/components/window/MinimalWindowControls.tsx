import React from 'react';
import {
  tauriHandleMinimize,
  tauriHandleToggleMaximize,
  tauriHandleClose,
} from '@/utils/window';
import { isTauriAppPlatform } from '@/services/environment';

interface MinimalWindowControlsProps {
  className?: string;
  onFullscreenToggle?: () => void;
  isFullscreen?: boolean;
}

export const MinimalWindowControls: React.FC<MinimalWindowControlsProps> = ({
  className = '',
  onFullscreenToggle,
  isFullscreen = false,
}) => {
  const handleMinimize = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      if (isTauriAppPlatform()) {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        await getCurrentWindow().minimize();
      } else {
        tauriHandleMinimize();
      }
    } catch {
      tauriHandleMinimize();
    }
  };

  const handleMaximizeOrRestore = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      if (isTauriAppPlatform()) {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        await getCurrentWindow().toggleMaximize();
      } else {
        tauriHandleToggleMaximize();
      }
    } catch {
      tauriHandleToggleMaximize();
    }
  };

  const handleClose = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      if (isTauriAppPlatform()) {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        await getCurrentWindow().close();
      } else {
        tauriHandleClose();
      }
    } catch {
      tauriHandleClose();
    }
  };

  const handleFullscreen = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onFullscreenToggle) {
      onFullscreenToggle();
    } else {
      void handleMaximizeOrRestore(e);
    }
  };

  return (
    <div
      className={`window-controls-minimal inline-flex items-center gap-1 select-none ${className}`}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* 1. 최소화 버튼 (-) */}
      <button
        type='button'
        onClick={handleMinimize}
        title='최소화'
        aria-label='최소화'
        className='group flex h-6 w-6 items-center justify-center rounded-md text-base-content/60 transition-colors hover:bg-base-content/10 hover:text-base-content active:scale-95'
      >
        <svg
          className='h-3 w-3 transition-transform group-hover:scale-110'
          fill='none'
          stroke='currentColor'
          strokeWidth='2'
          strokeLinecap='round'
          viewBox='0 0 24 24'
        >
          <line x1='5' y1='12' x2='19' y2='12' />
        </svg>
      </button>

      {/* 2. 전체화면 / 최대화 버튼 (⛶) */}
      <button
        type='button'
        onClick={handleFullscreen}
        title={isFullscreen ? '이전 크기로 복원' : '전체화면 / 최대화'}
        aria-label='전체화면'
        className='group flex h-6 w-6 items-center justify-center rounded-md text-base-content/60 transition-colors hover:bg-base-content/10 hover:text-base-content active:scale-95'
      >
        {isFullscreen ? (
          <svg
            className='h-3 w-3 transition-transform group-hover:scale-110'
            fill='none'
            stroke='currentColor'
            strokeWidth='2'
            strokeLinecap='round'
            strokeLinejoin='round'
            viewBox='0 0 24 24'
          >
            <polyline points='4 14 10 14 10 20' />
            <polyline points='20 10 14 10 14 4' />
            <line x1='14' y1='10' x2='21' y2='3' />
            <line x1='3' y1='21' x2='10' y2='14' />
          </svg>
        ) : (
          <svg
            className='h-3 w-3 transition-transform group-hover:scale-110'
            fill='none'
            stroke='currentColor'
            strokeWidth='2'
            strokeLinecap='round'
            strokeLinejoin='round'
            viewBox='0 0 24 24'
          >
            <polyline points='15 3 21 3 21 9' />
            <polyline points='9 21 3 21 3 15' />
            <line x1='21' y1='3' x2='14' y2='10' />
            <line x1='3' y1='21' x2='10' y2='14' />
          </svg>
        )}
      </button>

      {/* 3. 닫기 버튼 (✕) */}
      <button
        type='button'
        onClick={handleClose}
        title='닫기'
        aria-label='닫기'
        className='group flex h-6 w-6 items-center justify-center rounded-md text-base-content/60 transition-colors hover:bg-red-500/20 hover:text-red-500 active:scale-95'
      >
        <svg
          className='h-3.5 w-3.5 transition-transform group-hover:scale-110'
          fill='none'
          stroke='currentColor'
          strokeWidth='2'
          strokeLinecap='round'
          viewBox='0 0 24 24'
        >
          <line x1='18' y1='6' x2='6' y2='18' />
          <line x1='6' y1='6' x2='18' y2='18' />
        </svg>
      </button>
    </div>
  );
};

export default MinimalWindowControls;
