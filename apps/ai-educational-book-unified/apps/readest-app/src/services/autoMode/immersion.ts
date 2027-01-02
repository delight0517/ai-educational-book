// What this person actually gets absorbed in: active seconds per screen over the last 14 days.
// Kept on the device. Used to show only those screens and to weigh the auto mode pick.

export type ImmersionKey = 'book' | 'recall' | 'quiz' | 'night';
export type Immersion = Partial<Record<ImmersionKey, Record<string, number>>>;

const DAY = 86_400_000;
const WINDOW_DAYS = 14;
/** Below this much measured time we have not learned anything yet. */
const LEARNED_SECONDS = 600;
const STARTERS: ImmersionKey[] = ['recall', 'night'];
export const IMMERSION_KEYS: ImmersionKey[] = ['book', 'recall', 'quiz', 'night'];

const dayOf = (ts: number) => new Date(ts).toISOString().slice(0, 10);

export function loadImmersion(raw: string | null): Immersion {
  try {
    const parsed = JSON.parse(raw ?? '') as Immersion;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function addSeconds(
  data: Immersion,
  key: ImmersionKey,
  seconds: number,
  now: number,
): Immersion {
  const oldest = dayOf(now - WINDOW_DAYS * DAY);
  const days = Object.fromEntries(
    Object.entries(data[key] ?? {}).filter(([day]) => day > oldest),
  ) as Record<string, number>;
  days[dayOf(now)] = (days[dayOf(now)] ?? 0) + seconds;
  return { ...data, [key]: days };
}

export function secondsFor(data: Immersion, key: ImmersionKey, now: number): number {
  const oldest = dayOf(now - WINDOW_DAYS * DAY);
  return Object.entries(data[key] ?? {})
    .filter(([day]) => day > oldest)
    .reduce((sum, [, seconds]) => sum + seconds, 0);
}

/** The two screens to keep in view. Everything else stays one click away. */
export function pickVisible(
  data: Immersion,
  now: number,
): { visible: ImmersionKey[]; learned: boolean } {
  const totals = IMMERSION_KEYS.map((key) => ({ key, seconds: secondsFor(data, key, now) }));
  const total = totals.reduce((sum, t) => sum + t.seconds, 0);
  if (total < LEARNED_SECONDS) return { visible: STARTERS, learned: false };
  return {
    visible: totals
      .filter((t) => t.seconds >= 60)
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 2)
      .map((t) => t.key),
    learned: true,
  };
}
