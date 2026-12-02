'use client';

import { useEffect } from 'react';

const STORAGE_KEY = 'aieb_ui_scale_percent';
const MIN_SCALE = 70;
const MAX_SCALE = 200;
const SCALE_STEP = 10;

const getStoredScale = () => {
  const value = Number(window.localStorage.getItem(STORAGE_KEY) ?? '100');
  return Number.isFinite(value) ? Math.min(MAX_SCALE, Math.max(MIN_SCALE, value)) : 100;
};

const applyScale = (scale: number) => {
  document.documentElement.style.fontSize = `${(16 * scale) / 100}px`;
};

const UiScaleShortcut = () => {
  useEffect(() => {
    let scale = getStoredScale();
    applyScale(scale);

    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;

      let next: number | null = null;
      if (event.key === '+' || event.key === '=' || event.key === 'Add') {
        next = Math.min(MAX_SCALE, scale + SCALE_STEP);
      } else if (event.key === '-' || event.key === '_' || event.key === 'Subtract') {
        next = Math.max(MIN_SCALE, scale - SCALE_STEP);
      } else if (event.key === '0') {
        next = 100;
      }
      if (next === null || next === scale) return;

      event.preventDefault();
      scale = next;
      window.localStorage.setItem(STORAGE_KEY, String(scale));
      applyScale(scale);
      window.dispatchEvent(
        new CustomEvent('aieb-ui-scale-changed', { detail: { scalePercent: scale } }),
      );
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return null;
};

export default UiScaleShortcut;
