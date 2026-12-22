import { describe, expect, it } from 'vitest';
import { getDateFormat } from './garminApi.utils';

describe('getDateFormat', () => {
  it('formats the local date as YYYY-MM-DD with zero padding', () => {
    expect(getDateFormat(new Date(2025, 0, 5))).toBe('2025-01-05');
  });

  it('uses the local day, not the UTC day', () => {
    expect(getDateFormat(new Date(2025, 11, 31, 23, 59))).toBe('2025-12-31');
    expect(getDateFormat(new Date(2025, 0, 1, 0, 1))).toBe('2025-01-01');
  });
});
