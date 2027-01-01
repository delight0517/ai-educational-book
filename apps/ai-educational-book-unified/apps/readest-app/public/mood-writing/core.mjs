// Win-rate learning and 72h reverse calculation, same math as mood_action_engine.js.
export const DECAY = 0.94;
export const WINDOW_H = 72;
export const emptyState = () => ({ v: 1, logs: [] });

/** Replays the log over the seed cards. State keeps only events, so it stays consistent. */
export function stats(cards, logs) {
  const m = new Map(cards.map((c) => [c.id, { a: c.a, b: c.b, trials: 0 }]));
  for (const log of [...logs].sort((x, y) => x.ts - y.ts)) {
    if (log.type === 'result') {
      const s = m.get(log.id);
      if (!s) continue;
      const y = log.ok ? 1 : 0;
      s.a = Math.max(0.5, s.a * DECAY + y);
      s.b = Math.max(0.5, s.b * DECAY + (1 - y));
      s.trials += 1;
    } else if (log.type === 'breakthrough') {
      for (const h of fermentation(logs, log.ts)) {
        const s = m.get(h.id);
        if (s) s.a += 0.6 * h.weight;
      }
    }
  }
  return m;
}

export const pct = (s) => Math.round((100 * s.a) / (s.a + s.b));

export function recommend(cards, logs, mood, top = 3) {
  const s = stats(cards, logs);
  return cards
    .filter((c) => c.mood === mood)
    .map((c) => ({ ...c, pct: pct(s.get(c.id)), trials: s.get(c.id).trials }))
    .sort((x, y) => y.pct - x.pct)
    .slice(0, top);
}

/** Helpful actions in the 72 hours before ts, newest weighted most: exp(-hours/24). */
export function fermentation(logs, ts) {
  return logs
    .filter((l) => l.type === 'result' && l.ok && ts >= l.ts && ts - l.ts <= WINDOW_H * 3600e3)
    .map((l) => ({ id: l.id, hours: (ts - l.ts) / 3600e3, weight: Math.exp(-(ts - l.ts) / 3600e3 / 24) }))
    .sort((x, y) => y.weight - x.weight);
}

export function load(raw) {
  try {
    const s = JSON.parse(raw);
    return s && s.v === 1 && Array.isArray(s.logs) ? s : emptyState();
  } catch {
    return emptyState();
  }
}

export function toMarkdown(cards, logs) {
  return logs
    .filter((l) => l.type === 'result' && l.text)
    .map((l) => {
      const c = cards.find((x) => x.id === l.id);
      return `## ${new Date(l.ts).toLocaleString('ko-KR')} · ${c?.mood ?? ''}\n${c?.prompt ?? ''}\n\n${l.text}\n`;
    })
    .join('\n');
}
