import * as React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ScheduleProvider } from './schedule.provider';
import { ScheduleContext } from './schedule.context';
import { ICalendarItem, IScheduleContext } from './schedule.types';
import { createGarminApiMock } from '../../test/garminApiMock';

const item = (id: number, date: string, itemType = 'workout'): ICalendarItem =>
  ({ id, date, itemType } as ICalendarItem);

const setup = () => {
  const api = createGarminApiMock();
  const ctx: { current: IScheduleContext } = { current: {} as IScheduleContext };
  const Capture = (): null => {
    ctx.current = React.useContext(ScheduleContext);
    return null;
  };
  render(<api.Wrapper><ScheduleProvider><Capture /></ScheduleProvider></api.Wrapper>);
  return { api, ctx };
};

describe('ScheduleProvider', () => {
  it('keeps only workouts that fall in the requested month', async () => {
    const { api, ctx } = setup();
    api.actions.get.mockResolvedValue({
      month: 2,
      year: 2025,
      calendarItems: [
        item(1, '2025-02-28'),
        item(2, '2025-03-01'),
        item(3, '2025-03-15', 'activity'),
        item(4, '2025-03-31'),
        item(5, '2025-04-01')
      ]
    });

    const result = await ctx.current.actions.getAll(2025, 2);

    expect(api.actions.get).toHaveBeenCalledWith('/calendar-service/year/2025/month/2');
    expect(result.calendarItems.map((ci) => ci.id)).toEqual([2, 4]);
  });

  it('parses calendar dates as local days', async () => {
    const { api, ctx } = setup();
    api.actions.get.mockResolvedValue({ calendarItems: [item(1, '2025-03-01')] });

    const [first] = (await ctx.current.actions.getAll(2025, 2)).calendarItems;

    expect([first.localDate.getFullYear(), first.localDate.getMonth(), first.localDate.getDate()])
      .toEqual([2025, 2, 1]);
  });

  it('deletes a scheduled entry by id', async () => {
    const { api, ctx } = setup();
    api.actions.remove.mockResolvedValue(undefined);
    await ctx.current.actions.remove(99);
    expect(api.actions.remove).toHaveBeenCalledWith('/workout-service/schedule/99');
  });
});
