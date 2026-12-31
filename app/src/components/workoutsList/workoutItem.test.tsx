import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WorkoutItem } from './workoutItem';
import { IWorkout, IWorkoutsContext, WorkoutsContext } from '../../providers/workouts';
import { IWorkoutsManagementContext, WorkoutScreen, WorkoutsManagementContext } from '../../providers/workoutsManagement';

describe('WorkoutItem', () => {
  it('opens the treadmill screen for its workout', () => {
    const workout = { workoutId: 5, workoutName: 'Tempo' } as IWorkout;
    const workouts = {
      state: { selectedWorkouts: [] },
      actions: { setSelected: vi.fn(), setSelectedToDelete: vi.fn() }
    };
    const management = { state: { activeScreen: WorkoutScreen.List }, actions: { setActive: vi.fn() } };
    render(
      <WorkoutsContext.Provider value={workouts as unknown as IWorkoutsContext}>
        <WorkoutsManagementContext.Provider value={management as IWorkoutsManagementContext}>
          <WorkoutItem workout={workout} />
        </WorkoutsManagementContext.Provider>
      </WorkoutsContext.Provider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Treadmill version' }));

    expect(workouts.actions.setSelected).toHaveBeenCalledWith(workout);
    expect(management.actions.setActive).toHaveBeenCalledWith(WorkoutScreen.Treadmill);
    expect(workouts.actions.setSelectedToDelete).not.toHaveBeenCalled();
  });
});
