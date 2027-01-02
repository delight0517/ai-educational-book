'use client';

import { useEffect, useRef, useState } from 'react';

import {
  addSeconds,
  loadImmersion,
  pickVisible,
  type Immersion,
  type ImmersionKey,
} from '@/services/autoMode/immersion';

const STORAGE_KEY = 'aieb.immersion.v1';
const TICK_SECONDS = 10;
const IDLE_MS = 60_000;

export const readImmersion = (): Immersion => {
  try {
    return loadImmersion(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return {};
  }
};

/** While auto mode is on, measure absorption and keep only the screens this person uses. */
export function useLightScreen(current: ImmersionKey | null, enabled: boolean) {
  const [visible, setVisible] = useState<ImmersionKey[]>([]);
  const [expanded, setExpanded] = useState(false);
  const lastInput = useRef(0);

  // Chosen once per session so buttons do not move around while someone is working.
  useEffect(() => {
    if (enabled) setVisible(pickVisible(readImmersion(), Date.now()).visible);
    else setExpanded(false);
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !current) return;
    const touch = () => {
      lastInput.current = Date.now();
    };
    touch();
    const events = ['keydown', 'pointerdown', 'pointermove', 'wheel'];
    events.forEach((name) => window.addEventListener(name, touch, true));
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || Date.now() - lastInput.current > IDLE_MS) {
        return;
      }
      try {
        const next = addSeconds(readImmersion(), current, TICK_SECONDS, Date.now());
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Without storage nothing is learned; the screen stays as it was.
      }
    }, TICK_SECONDS * 1000);
    return () => {
      window.clearInterval(timer);
      events.forEach((name) => window.removeEventListener(name, touch, true));
    };
  }, [current, enabled]);

  return {
    shows: (key: ImmersionKey) => !enabled || expanded || key === current || visible.includes(key),
    expanded,
    toggle: () => setExpanded((v) => !v),
  };
}
