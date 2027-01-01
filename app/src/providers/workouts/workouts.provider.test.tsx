import * as React from 'react';
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { Frequency, RRule } from 'rrule';
import { WorkoutsProvider } from './workouts.provider';
import { WorkoutsContext } from './workouts.context';
import { IWorkout, IWorkoutsContext } from './workouts.types';
import { buildBaseOptions, convertToUTCDate } from './workouts.utils';
import { WORKOUTS_MOCK } from './workouts.mock';
import { createGarminApiMock } from '../../test/garminApiMock';

const workout = (workoutId: number): IWorkout => ({ workoutId, workoutName: `w${workoutId}` } as IWorkout);

const setup = (isLocalHost = false) => {
  const api = createGarminApiMock(isLocalHost);
  const ctx: { current: IWorkoutsContext } = { current: {} as IWorkoutsContext };
  const Capture = (): null => {
    ctx.current = React.useContext(WorkoutsContext);
    return null;
  };
  render(<api.Wrapper><WorkoutsProvider><Capture /></WorkoutsProvider></api.Wrapper>);
  return { api, ctx };
};

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((_resolve) => { resolve = _resolve; });
  return { promise, resolve };
};

describe('WorkoutsProvider', () => {
  let s: ReturnType<typeof setup>;
  beforeEach(() => { s = setup(); });

  it('loads the user workouts', async () => {
    s.api.actions.get.mockResolvedValue([workout(1)]);
    await act(() => s.ctx.current.actions.get());
    expect(s.api.actions.get).toHaveBeenCalledWith(expect.stringContaining('/workout-service/workouts?'));
    expect(s.ctx.current.state.workouts).toEqual([workout(1)]);
  });

  it('returns mock workouts on localhost without calling the API', async () => {
    const local = setup(true);
    await act(() => local.ctx.current.actions.get());
    expect(local.api.actions.get).not.toHaveBeenCalled();
    expect(local.ctx.current.state.workouts).toBe(WORKOUTS_MOCK);
  });

  it('toggles workouts selected for deletion', () => {
    act(() => s.ctx.current.actions.setSelectedToDelete(workout(1)));
    act(() => s.ctx.current.actions.setSelectedToDelete(workout(2)));
    expect(s.ctx.current.state.selectedWorkouts).toEqual([1, 2]);
    act(() => s.ctx.current.actions.setSelectedToDelete(workout(1)));
    expect(s.ctx.current.state.selectedWorkouts).toEqual([2]);
  });

  it('waits for every delete to finish before reloading the list', async () => {
    act(() => s.ctx.current.actions.setSelectedToDelete(workout(1)));
    act(() => s.ctx.current.actions.setSelectedToDelete(workout(2)));
    const first = deferred();
    const second = deferred();
    s.api.actions.remove.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    s.api.actions.get.mockResolvedValue([workout(3)]);

    let done = false;
    let deleting!: Promise<void>;
    act(() => { deleting = s.ctx.current.actions.deleteSelectedWorkouts().then(() => { done = true; }); });

    expect(s.api.actions.remove.mock.calls).toEqual([
      ['/workout-service/workout/1'],
      ['/workout-service/workout/2']
    ]);
    first.resolve();
    await act(async () => { await Promise.resolve(); });
    expect(s.api.actions.get).not.toHaveBeenCalled();
    expect(done).toBe(false);

    second.resolve();
    await act(() => deleting);
    expect(s.api.actions.get).toHaveBeenCalledTimes(1);
    expect(s.ctx.current.state.workouts).toEqual([workout(3)]);
    expect(s.ctx.current.state.selectedWorkouts).toEqual([]);
  });

  it('schedules the selected workout on each recurrence date', async () => {
    s.api.actions.post.mockResolvedValue(undefined);
    act(() => s.ctx.current.actions.setSelected(workout(42)));
    act(() => s.ctx.current.actions.changeRruleOptions({
      ...buildBaseOptions(Frequency.WEEKLY, convertToUTCDate(new Date(2025, 2, 3)), convertToUTCDate(new Date(2025, 2, 16))),
      byweekday: [RRule.MO, RRule.WE]
    }));

    await act(() => s.ctx.current.actions.scheduleWorkouts());

    expect(s.api.actions.post.mock.calls).toEqual(
      ['2025-03-03', '2025-03-05', '2025-03-10', '2025-03-12'].map((date) => [
        '/workout-service/schedule/42', { date }
      ])
    );
  });

  it('does not schedule anything without a selected workout', async () => {
    await act(() => s.ctx.current.actions.scheduleWorkouts());
    expect(s.api.actions.post).not.toHaveBeenCalled();
  });

  it('keeps the reloaded list when the selection is cleared right after importing', async () => {
    s.api.actions.post.mockResolvedValue(undefined);
    s.api.actions.get.mockResolvedValue([workout(7)]);
    act(() => s.ctx.current.actions.setSelected(workout(1)));
    const { importWorkout, setSelected } = s.ctx.current.actions;
    await act(async () => {
      await importWorkout({ workoutName: 'x' });
      setSelected();
    });
    expect(s.ctx.current.state.workouts).toEqual([workout(7)]);
    expect(s.ctx.current.state.selected).toBeUndefined();
  });

  it('imports a workout and reloads the list', async () => {
    s.api.actions.post.mockResolvedValue(undefined);
    s.api.actions.get.mockResolvedValue([workout(7)]);
    await act(() => s.ctx.current.actions.importWorkout({ workoutName: 'x' }));
    expect(s.api.actions.post).toHaveBeenCalledWith('/workout-service/workout', { workoutName: 'x' });
    expect(s.ctx.current.state.workouts).toEqual([workout(7)]);
  });
});
