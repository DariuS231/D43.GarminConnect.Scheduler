import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMonthName } from './utils';

const monthName = (month: number): string =>
  new Date(2024, month, 1).toLocaleString(undefined, { month: 'long' });

describe('getMonthName', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the name of every month', () => {
    for (let m = 0; m < 12; m++) {
      expect(getMonthName(m)).toBe(monthName(m));
    }
  });

  it('does not depend on the current day of the month', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2025, 0, 31));
    expect(getMonthName(1)).toBe(monthName(1));
    expect(getMonthName(3)).toBe(monthName(3));
  });
});
