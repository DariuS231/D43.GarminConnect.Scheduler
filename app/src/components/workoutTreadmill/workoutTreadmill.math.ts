// Pace and time math. Speeds are m/s (Garmin's unit), paces are seconds per km.

const isPositive = (v?: number | null): v is number => typeof v === 'number' && v > 0;

/** Middle of a pace range given as two speeds, in either order. */
export const midpointSpeed = (a?: number | null, b?: number | null): number | undefined => {
  if (isPositive(a) && isPositive(b)) {
    return (a + b) / 2;
  }
  if (isPositive(a)) {
    return a;
  }
  return isPositive(b) ? b : undefined;
};

/** Pace for a speed, rounded to the nearest 5 s/km. */
export const defaultPaceSecondsPerKm = (speed: number): number =>
  Math.round((1000 / speed) / 5) * 5;

export const secondsFromPace = (distanceMeters: number, paceSecondsPerKm: number): number =>
  Math.round(distanceMeters * paceSecondsPerKm / 1000);

export const defaultSecondsForDistance = (distanceMeters: number, speed: number): number =>
  secondsFromPace(distanceMeters, defaultPaceSecondsPerKm(speed));

export const paceSecondsPerKm = (distanceMeters: number, seconds: number): number =>
  seconds * 1000 / distanceMeters;

const pad = (n: number): string => n.toString().padStart(2, '0');

/** `m:ss` under an hour, `h:mm:ss` from an hour. */
export const formatDuration = (seconds: number): string => {
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};

/** Parses `m:ss` or `h:mm:ss` into seconds; undefined if invalid or not positive. */
export const parseDuration = (text: string): number | undefined => {
  const match = /^(\d+):([0-5]\d)(?::([0-5]\d))?$/.exec(text.trim());
  if (!match) {
    return undefined;
  }
  const [, first, second, third] = match;
  const total = third === undefined
    ? Number(first) * 60 + Number(second)
    : Number(first) * 3600 + Number(second) * 60 + Number(third);
  return total > 0 ? total : undefined;
};

export const formatDistance = (meters: number): string =>
  meters < 1000 ? `${Math.round(meters)} m` : `${Number((meters / 1000).toFixed(2))} km`;

/** Pace slider bounds: the target range plus `margin` s/km each side, snapped outward to 5 s. */
export const sliderBounds = ([fast, slow]: [number, number], margin = 15): { min: number; max: number } => ({
  min: Math.floor((fast - margin) / 5) * 5,
  max: Math.ceil((slow + margin) / 5) * 5
});

/**
 * Whether a pace (s/km) is within the target range, ends included, compared at whole seconds as displayed:
 * Garmin stores speeds to 3 decimals, so a "4:20" bound is 260.01 s/km.
 */
export const isOnTarget = (pace: number, [fast, slow]: [number, number]): boolean =>
  Math.round(pace) >= Math.round(fast) && Math.round(pace) <= Math.round(slow);
