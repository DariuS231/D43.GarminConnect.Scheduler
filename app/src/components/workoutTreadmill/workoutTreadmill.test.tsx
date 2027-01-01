import * as React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import original from './__fixtures__/original.json';
import { WorkoutTreadmill } from './workoutTreadmill';
import { IWorkout, IWorkoutsContext, WorkoutsContext } from '../../providers/workouts';
import { ILoadingContext, LoadingContext } from '../../providers/loading';
import { IWorkoutsManagementContext, WorkoutScreen, WorkoutsManagementContext } from '../../providers/workoutsManagement';
import { IGarminStep, IGarminWorkout } from './workoutTreadmill.types';

const pace = { workoutTargetTypeId: 6, workoutTargetTypeKey: 'pace.zone', displayOrder: 6 };
const distance = { conditionTypeId: 3, conditionTypeKey: 'distance', displayOrder: 3, displayable: true };
const lapButton = { conditionTypeId: 1, conditionTypeKey: 'lap.button', displayOrder: 1, displayable: true };

const small = (): IGarminWorkout => ({
  workoutId: 5,
  ownerId: 7,
  workoutName: 'Easy',
  workoutSegments: [{
    segmentOrder: 1,
    workoutSteps: [
      {
        type: 'ExecutableStepDTO',
        stepId: 11,
        stepType: { stepTypeKey: 'interval' },
        endCondition: distance,
        endConditionValue: 1500,
        preferredEndConditionUnit: null,
        targetType: pace,
        targetValueOne: 1000 / 330,
        targetValueTwo: 1000 / 330,
        description: 'Steady'
      },
      {
        type: 'ExecutableStepDTO',
        stepId: 12,
        stepType: { stepTypeKey: 'cooldown' },
        endCondition: lapButton,
        endConditionValue: null,
        targetType: null,
        description: null
      }
    ]
  }]
});

const setup = (options: { details?: unknown; fail?: boolean; screen?: WorkoutScreen } = {}) => {
  const workouts = {
    state: { selected: { workoutId: 5, workoutName: 'Easy' } as IWorkout, workouts: [], selectedWorkouts: [] },
    actions: {
      getWorkoutDetails: options.fail
        ? vi.fn().mockRejectedValue(new Error('offline'))
        : vi.fn().mockResolvedValue(options.details ?? small()),
      importWorkout: vi.fn().mockResolvedValue(undefined),
      setSelected: vi.fn()
    }
  };
  const loading = { state: { isLoading: false, message: '' }, actions: { show: vi.fn(), hide: vi.fn() } };
  const management = { state: { activeScreen: options.screen ?? WorkoutScreen.Treadmill }, actions: { setActive: vi.fn() } };
  render(
    <WorkoutsContext.Provider value={workouts as unknown as IWorkoutsContext}>
      <LoadingContext.Provider value={loading as ILoadingContext}>
        <WorkoutsManagementContext.Provider value={management as IWorkoutsManagementContext}>
          <WorkoutTreadmill />
        </WorkoutsManagementContext.Provider>
      </LoadingContext.Provider>
    </WorkoutsContext.Provider>
  );
  return { workouts, loading, management };
};

/** Step blocks containing `text`, innermost only (a repeat block contains its steps' blocks). */
const blocksWith = async (text: string): Promise<HTMLElement[]> => {
  const matching = (await screen.findAllByRole('group')).filter((b) => b.textContent?.includes(text));
  return matching.filter((b) => !matching.some((other) => other !== b && b.contains(other)));
};
const blockWith = async (text: string): Promise<HTMLElement> => {
  const [block] = await blocksWith(text);
  if (!block) throw new Error(`no step block containing ${text}`);
  return block;
};
const field = (row: HTMLElement, label: 'Pace' | 'Time'): HTMLInputElement =>
  within(row).getByLabelText(label);
const saveButton = (): HTMLElement => screen.getByRole('button', { name: 'Save' });

describe('WorkoutTreadmill', () => {
  it('renders nothing on other screens', () => {
    const { workouts } = setup({ screen: WorkoutScreen.List });
    expect(screen.queryByText(/Treadmill version/)).toBeNull();
    expect(workouts.actions.getWorkoutDetails).not.toHaveBeenCalled();
  });

  it('shows converted rows with pace and time, and unchanged rows as not converted', async () => {
    const { loading } = setup({ details: original });
    const active = await blockWith('12 km');
    expect(field(active, 'Pace').value).toBe('4:50');
    expect(field(active, 'Time').value).toBe('58:00');
    expect((await blockWith('Repeat 10x')).textContent).toContain('Repeat 10x');
    expect((await blockWith('not converted (not a distance step)'))).toBeTruthy();
    expect(loading.actions.show).toHaveBeenCalledWith('Loading workout...');
    expect(loading.actions.hide).toHaveBeenCalled();
    expect(screen.getByLabelText(/Workout name/)).toHaveProperty('value', 'Tzn-Z2 + Tempo (Treadmill)');
  });

  it('names the workout in the title and explains the screen, like the other dialogs', async () => {
    setup({ details: original });
    expect(await screen.findByText('Treadmill version of Tzn-Z2 + Tempo')).toBeTruthy();
    expect(screen.getByText(/Distance steps with a pace range are converted to time/)).toBeTruthy();
  });

  it('shows readable step names with the step note', async () => {
    setup({ details: original });
    const warmUp = await blockWith('2 km');
    expect(within(warmUp).getByText('Warm up')).toBeTruthy();
    const unchanged = await blocksWith('not converted (not a distance step)');
    expect(within(unchanged[0]).getByText('Rest')).toBeTruthy();
    expect(within(unchanged[0]).getByText('Easy')).toBeTruthy();
    expect(within(unchanged[unchanged.length - 1]).getByText('Cool down')).toBeTruthy();
  });

  it('shows each step in its own block, with repeated steps inside the repeat block', async () => {
    setup({ details: original });
    const blocks = await screen.findAllByRole('group');
    const topLevel = blocks.filter((b) => !blocks.some((other) => other !== b && other.contains(b)));
    expect(topLevel.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Warm up', 'Repeat 10x', 'Run', 'Run', 'Rest', 'Run', 'Cool down', 'Cool down'
    ]);
    const repeat = topLevel[1];
    expect(within(repeat).getAllByRole('group').map((b) => b.getAttribute('aria-label'))).toEqual(['Run', 'Rest']);
  });

  it('recomputes time when pace is edited and the total follows', async () => {
    setup();
    const row = await blockWith('1.5 km');
    expect(screen.getByText('Converted total ≈ 8:15')).toBeTruthy();
    fireEvent.change(field(row, 'Pace'), { target: { value: '6:00' } });
    expect(field(row, 'Time').value).toBe('9:00');
    expect(screen.getByText('Converted total ≈ 9:00')).toBeTruthy();
  });

  it('recomputes pace when time is edited', async () => {
    setup();
    const row = await blockWith('1.5 km');
    fireEvent.change(field(row, 'Time'), { target: { value: '7:30' } });
    expect(field(row, 'Pace').value).toBe('5:00');
  });

  it.each(['', '0:00', '5:75', 'abc', '-1:00'])('disables Save for invalid input %j', async (text) => {
    setup();
    const row = await blockWith('1.5 km');
    expect(saveButton()).toHaveProperty('disabled', false);
    fireEvent.change(field(row, 'Time'), { target: { value: text } });
    expect(field(row, 'Time').getAttribute('aria-invalid')).toBe('true');
    expect(saveButton()).toHaveProperty('disabled', true);
    expect(screen.getByText('Converted total ≈ 8:15')).toBeTruthy();
  });

  it('disables Save and explains when nothing is convertible', async () => {
    const details = small();
    details.workoutSegments[0].workoutSteps = [(details.workoutSegments[0].workoutSteps as IGarminStep[])[1]];
    setup({ details });
    expect((await screen.findByRole('alert')).textContent).toBe('This workout has no distance steps with a pace target to convert.');
    expect(saveButton()).toHaveProperty('disabled', true);
  });

  it('shows an error and hides the loading overlay when loading fails', async () => {
    const { loading, workouts } = setup({ fail: true });
    expect((await screen.findByRole('alert')).textContent).toBe("Couldn't load this workout from Garmin Connect.");
    expect(loading.actions.hide).toHaveBeenCalled();
    expect(saveButton()).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', false);
    expect(workouts.actions.importWorkout).not.toHaveBeenCalled();
  });

  it('saves a copy with edited times, the new name and no ids', async () => {
    const { workouts, management, loading } = setup();
    const row = await blockWith('1.5 km');
    fireEvent.change(field(row, 'Time'), { target: { value: '9:00' } });
    fireEvent.change(screen.getByLabelText(/Workout name/), { target: { value: 'Easy treadmill' } });
    fireEvent.click(saveButton());

    await waitFor(() => expect(workouts.actions.importWorkout).toHaveBeenCalledTimes(1));
    const payload = workouts.actions.importWorkout.mock.calls[0][0] as IGarminWorkout;
    const steps = payload.workoutSegments[0].workoutSteps as IGarminStep[];
    expect(payload.workoutName).toBe('Easy treadmill');
    expect(payload).not.toHaveProperty('workoutId');
    expect(payload).not.toHaveProperty('ownerId');
    expect(steps[0].endConditionValue).toBe(540);
    expect(steps[0].description).toBe('Steady @ 6:00');
    expect(steps.map((s) => s.stepId)).toEqual([null, null]);
    expect(loading.actions.show).toHaveBeenCalledWith('Saving treadmill workout...');
    expect(workouts.actions.setSelected).toHaveBeenCalledWith();
    expect(management.actions.setActive).toHaveBeenCalledWith(WorkoutScreen.List);
  });

  it('stays on the screen and reports the error when saving fails', async () => {
    const { workouts, management, loading } = setup();
    workouts.actions.importWorkout.mockRejectedValue(new Error('offline'));
    await blockWith('1.5 km');
    fireEvent.click(saveButton());

    expect((await screen.findByRole('alert')).textContent).toBe("Couldn't save the treadmill workout to Garmin Connect.");
    expect(loading.actions.hide).toHaveBeenCalledTimes(2);
    expect(management.actions.setActive).not.toHaveBeenCalled();
    expect(saveButton()).toHaveProperty('disabled', false);
  });

  const paceSlider = async (): Promise<HTMLInputElement> =>
    (await screen.findAllByRole('slider', { name: 'Pace slider' }))[0] as HTMLInputElement;

  it('shows a pace slider for each converted step', async () => {
    setup({ details: original });
    expect(await screen.findAllByRole('slider', { name: 'Pace slider' })).toHaveLength(7);
  });

  it('moves the time when the slider moves', async () => {
    setup();
    const row = await blockWith('1.5 km');
    fireEvent.change(await paceSlider(), { target: { value: 340 } });
    expect(field(row, 'Time').value).toBe('8:30');
    expect(field(row, 'Pace').value).toBe('5:40');
    expect(screen.getByText('Converted total ≈ 8:30')).toBeTruthy();
  });

  it('moves the slider one second per km at a time', async () => {
    setup();
    const row = await blockWith('1.5 km');
    const slider = await paceSlider();
    expect(slider.getAttribute('step')).toBe('1');
    fireEvent.change(slider, { target: { value: 333 } });
    expect(field(row, 'Time').value).toBe('8:20');
    expect(field(row, 'Pace').value).toBe('5:33');
  });

  it('moves the slider when a pace is typed', async () => {
    setup();
    const row = await blockWith('1.5 km');
    fireEvent.change(field(row, 'Pace'), { target: { value: '5:20' } });
    expect((await paceSlider()).getAttribute('aria-valuenow')).toBe('320');
  });

  it('pins the slider to its end for a typed pace beyond the margin', async () => {
    setup();
    const row = await blockWith('1.5 km');
    fireEvent.change(field(row, 'Pace'), { target: { value: '4:00' } });
    expect((await paceSlider()).getAttribute('aria-valuenow')).toBe('315');
    expect(field(row, 'Time').value).toBe('6:00');
  });

  it('keeps the slider at the last valid pace on invalid input', async () => {
    setup();
    const row = await blockWith('1.5 km');
    fireEvent.change(field(row, 'Time'), { target: { value: 'abc' } });
    expect((await paceSlider()).getAttribute('aria-valuenow')).toBe('330');
  });

  it('starts on target for a single Garmin-rounded pace', async () => {
    const details = small();
    const paced = (details.workoutSegments[0].workoutSteps as IGarminStep[])[0];
    paced.targetValueOne = 3.03;
    paced.targetValueTwo = 3.03;
    setup({ details });
    const slider = await paceSlider();
    expect(slider.closest('.MuiSlider-root')?.classList.contains('MuiSlider-colorPrimary')).toBe(true);
  });

  it('turns the slider orange off target', async () => {
    setup();
    const slider = await paceSlider();
    const root = (): Element => slider.closest('.MuiSlider-root') as Element;
    expect(root().classList.contains('MuiSlider-colorPrimary')).toBe(true);
    fireEvent.change(slider, { target: { value: 340 } });
    expect(root().classList.contains('MuiSlider-colorWarning')).toBe(true);
  });

  it('cancel returns to the list without saving', async () => {
    const { workouts, management } = setup();
    await blockWith('1.5 km');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(workouts.actions.importWorkout).not.toHaveBeenCalled();
    expect(workouts.actions.setSelected).toHaveBeenCalledWith();
    expect(management.actions.setActive).toHaveBeenCalledWith(WorkoutScreen.List);
  });
});
