import { describe, expect, it } from 'vitest';
import {
  defaultPaceSecondsPerKm,
  defaultSecondsForDistance,
  formatDistance,
  formatDuration,
  isOnTarget,
  midpointSpeed,
  paceSecondsPerKm,
  parseDuration,
  secondsFromPace,
  sliderBounds
} from './workoutTreadmill.math';

const mid = (a: number, b: number): number => midpointSpeed(a, b) as number;

describe('midpointSpeed', () => {
  it('averages the two bounds in either order', () => {
    expect(midpointSpeed(1000 / 290, 1000 / 310)).toBeCloseTo(3.33704, 5);
    expect(midpointSpeed(1000 / 310, 1000 / 290)).toBe(midpointSpeed(1000 / 290, 1000 / 310));
  });

  it('uses the single positive value when only one is set', () => {
    expect(midpointSpeed(3.2, 0)).toBe(3.2);
    expect(midpointSpeed(null, 3.2)).toBe(3.2);
  });

  it('is undefined without a positive value', () => {
    expect(midpointSpeed(0, 0)).toBeUndefined();
    expect(midpointSpeed(undefined, null)).toBeUndefined();
  });
});

describe('defaultPaceSecondsPerKm', () => {
  it('rounds the pace to the nearest 5 s/km', () => {
    expect(defaultPaceSecondsPerKm(mid(1000 / 290, 1000 / 310))).toBe(300);
    expect(defaultPaceSecondsPerKm(1000 / 292)).toBe(290);
    expect(defaultPaceSecondsPerKm(1000 / 293)).toBe(295);
  });
});

describe('defaultSecondsForDistance', () => {
  it("reproduces the user's handmade times from their ranges", () => {
    expect(defaultSecondsForDistance(12000, mid(3.333, 3.542))).toBe(3480);
    expect(defaultSecondsForDistance(4000, mid(3.667, 3.917))).toBe(1060);
    expect(defaultSecondsForDistance(1000, mid(2.917, 3.125))).toBe(330);
  });

  it('uses the rounded midpoint where the user picked a different pace', () => {
    expect(defaultSecondsForDistance(1000, mid(2.573, 2.844))).toBe(370);
    expect(defaultSecondsForDistance(2000, mid(2.5, 2.708))).toBe(770);
  });
});

describe('pace and time conversions', () => {
  it('derives pace per km from distance and seconds', () => {
    expect(paceSecondsPerKm(400, 156)).toBe(390);
  });

  it('derives whole seconds from distance and pace', () => {
    expect(secondsFromPace(1500, 330)).toBe(495);
  });
});

describe('formatDuration', () => {
  it('formats m:ss under an hour and h:mm:ss from an hour', () => {
    expect(formatDuration(495)).toBe('8:15');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3725)).toBe('1:02:05');
  });
});

describe('parseDuration', () => {
  it('parses m:ss and h:mm:ss', () => {
    expect(parseDuration(' 8:15 ')).toBe(495);
    expect(parseDuration('1:02:05')).toBe(3725);
  });

  it.each(['', 'abc', '5:75', '0:00', '-1:00', '5', '1:60:00'])('rejects %j', (text) => {
    expect(parseDuration(text)).toBeUndefined();
  });
});

describe('formatDistance', () => {
  it('shows meters under 1 km and km with up to 2 decimals above', () => {
    expect(formatDistance(400)).toBe('400 m');
    expect(formatDistance(1000)).toBe('1 km');
    expect(formatDistance(1500)).toBe('1.5 km');
    expect(formatDistance(21100)).toBe('21.1 km');
  });
});

describe('sliderBounds', () => {
  it('spans the range plus 15 s/km, snapped outward to 5 s', () => {
    expect(sliderBounds([282.33, 300.03])).toEqual({ min: 265, max: 320 });
    expect(sliderBounds([290, 300])).toEqual({ min: 275, max: 315 });
  });

  it('spans a single pace plus and minus 15 s/km', () => {
    expect(sliderBounds([333.33, 333.33])).toEqual({ min: 315, max: 350 });
  });
});

describe('isOnTarget', () => {
  it('includes both ends of the range', () => {
    expect(isOnTarget(282.33, [282.33, 300.03])).toBe(true);
    expect(isOnTarget(300.03, [282.33, 300.03])).toBe(true);
  });

  it('compares at whole seconds, as Garmin stores speeds to 3 decimals', () => {
    expect(isOnTarget(260, [1000 / 3.846, 300])).toBe(true); // bound 260.01 shows as 4:20
    expect(isOnTarget(330, [1000 / 3.03, 1000 / 3.03])).toBe(true); // single target 330.03 shows as 5:30
    expect(isOnTarget(300.19, [282.33, 300.03])).toBe(true); // 1609 m at 5:00 → 483 s
  });

  it('is false outside the range', () => {
    expect(isOnTarget(281, [282.33, 300.03])).toBe(false);
    expect(isOnTarget(301, [282.33, 300.03])).toBe(false);
  });
});
