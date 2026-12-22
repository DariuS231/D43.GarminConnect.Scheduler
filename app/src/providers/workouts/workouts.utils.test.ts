import { describe, expect, it } from 'vitest';
import { Frequency, RRule } from 'rrule';
import { buildBaseOptions, convertFromUTCDate, convertToUTCDate } from './workouts.utils';
import { getDateFormat } from '../garminApi';

const scheduledDays = (start: Date, end: Date, byweekday: number[]): string[] => {
  const rrule = new RRule({
    ...buildBaseOptions(Frequency.WEEKLY, convertToUTCDate(start), convertToUTCDate(end)),
    byweekday
  });
  return rrule.all().map((d) => getDateFormat(convertFromUTCDate(d)));
};

describe('convertToUTCDate', () => {
  it('keeps the local calendar day as UTC midnight', () => {
    const local = new Date(2025, 2, 3, 23, 30);
    expect(convertToUTCDate(local).toISOString()).toBe('2025-03-03T00:00:00.000Z');
  });
});

describe('convertFromUTCDate', () => {
  it('returns local midnight of the same calendar day', () => {
    const result = convertFromUTCDate(new Date(Date.UTC(2025, 2, 3)));
    expect([result.getFullYear(), result.getMonth(), result.getDate(), result.getHours()])
      .toEqual([2025, 2, 3, 0]);
  });

  it('round-trips a local date', () => {
    const local = new Date(2025, 11, 31);
    expect(convertFromUTCDate(convertToUTCDate(local)).getTime()).toBe(local.getTime());
  });
});

describe('buildBaseOptions', () => {
  it('builds a single-interval rule without weekdays', () => {
    const start = new Date(Date.UTC(2025, 0, 1));
    const end = new Date(Date.UTC(2025, 1, 1));
    expect(buildBaseOptions(Frequency.DAILY, start, end)).toEqual({
      freq: Frequency.DAILY,
      dtstart: start,
      until: end,
      interval: 1,
      byweekday: []
    });
  });
});

describe('recurrence to Garmin dates', () => {
  it('yields the picked weekdays, including across a DST change', () => {
    // US DST starts 2025-03-09; EU DST starts 2025-03-30.
    expect(scheduledDays(new Date(2025, 2, 3), new Date(2025, 2, 16), [RRule.MO.weekday, RRule.WE.weekday]))
      .toEqual(['2025-03-03', '2025-03-05', '2025-03-10', '2025-03-12']);
  });

  it('includes the start and end days when they match', () => {
    expect(scheduledDays(new Date(2025, 2, 1), new Date(2025, 2, 31), [RRule.SA.weekday, RRule.MO.weekday]))
      .toEqual(['2025-03-01', '2025-03-03', '2025-03-08', '2025-03-10', '2025-03-15',
        '2025-03-17', '2025-03-22', '2025-03-24', '2025-03-29', '2025-03-31']);
  });
});
