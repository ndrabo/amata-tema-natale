/**
 * Resolve the UTC offset (in hours) for an IANA timezone at a specific local
 * date/time. DST-aware. Works for historical dates (Intl's tz database
 * generally covers 1970+, and approximates earlier dates with the post-1970
 * rules — fine for natal use cases).
 *
 * Approach: build a Date at the given local wall-clock, formatted as if it
 * were in UTC, then format the same instant in the target timezone and
 * compute the difference.
 */
export function utcOffsetHoursForLocalTime(
  ianaTz: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): number {
  // Construct a UTC Date matching the wall-clock components
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, 0);

  // Get the formatted parts of that same instant in the target timezone
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: ianaTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(asUtc));

  const get = (type: string): number => {
    const part = parts.find((p) => p.type === type);
    if (!part) return 0;
    // Intl can emit "24" for midnight in hour12=false mode
    const n = parseInt(part.value, 10);
    return type === 'hour' && n === 24 ? 0 : n;
  };

  const tzAsUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );

  // Difference: how many ms ahead the target tz wall-clock is vs UTC
  const diffMs = tzAsUtc - asUtc;
  return diffMs / (1000 * 60 * 60);
}

/** Wall-clock time of an instant in `ianaTz`, expressed as a UTC millisecond count
 * (the wall clock read as if it were UTC). */
function wallClockMs(ianaTz: string, instantMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: ianaTz,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(instantMs));
  const get = (type: string): number => {
    const n = parseInt(parts.find((p) => p.type === type)?.value ?? '0', 10);
    return type === 'hour' && n === 24 ? 0 : n;
  };
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
}

export type LocalTimeResolution =
  | { kind: 'ok'; offsetHours: number }
  /** the time never happened: the clocks jumped over it (start of summer time) */
  | { kind: 'gap'; offsetBefore: number; offsetAfter: number }
  /** the time happened twice: the clocks went back over it (end of summer time).
   * `offsetHours` is the documented choice — the FIRST occurrence (the larger
   * offset, still on summer time); `otherOffset` is the second. */
  | { kind: 'overlap'; offsetHours: number; otherOffset: number };

/**
 * Local wall-clock time → UTC offset, telling apart the two clock-change cases that
 * utcOffsetHoursForLocalTime() silently guesses (0.5.1, QA F10):
 *  - a time inside the spring-forward gap never existed (Rome 28/03/1993 02:30);
 *  - a time inside the fall-back overlap happened twice (Rome 26/09/1993 02:30).
 * Method: take the offsets in force a day and a half either side and at the time
 * itself, and keep each one whose instant really shows that wall-clock time.
 */
export function resolveLocalTime(
  ianaTz: string, year: number, month: number, day: number, hour: number, minute: number,
): LocalTimeResolution {
  const wall = Date.UTC(year, month - 1, day, hour, minute, 0);
  const H = 3600_000;
  const offsetAt = (instant: number): number => wallClockMs(ianaTz, instant) - instant;
  const candidates = new Set<number>([offsetAt(wall - 36 * H), offsetAt(wall), offsetAt(wall + 36 * H)]);
  const valid = [...candidates].filter((o) => wallClockMs(ianaTz, wall - o) === wall).sort((a, b) => b - a);
  if (valid.length === 0) {
    return { kind: 'gap', offsetBefore: offsetAt(wall - 36 * H) / H, offsetAfter: offsetAt(wall + 36 * H) / H };
  }
  if (valid.length >= 2) {
    return { kind: 'overlap', offsetHours: valid[0]! / H, otherOffset: valid[valid.length - 1]! / H };
  }
  return { kind: 'ok', offsetHours: valid[0]! / H };
}

/** Format a UTC offset as "+2", "-5.5", "+0" for display. */
export function formatUtcOffset(hours: number): string {
  const sign = hours >= 0 ? '+' : '−';
  const abs = Math.abs(hours);
  if (Number.isInteger(abs)) return `${sign}${abs}`;
  const h = Math.floor(abs);
  const m = Math.round((abs - h) * 60);
  return `${sign}${h}:${String(m).padStart(2, '0')}`;
}
