import { describe, expect, it } from 'vitest';
import { createWorkoutPayload } from './workoutImporter.utils';

const exportedWorkout = () => ({
  workoutId: 123,
  ownerId: 456,
  workoutName: 'Intervals',
  createdDate: '2025-01-01',
  author: { displayName: 'someone' },
  estimatedDurationInSecs: 1800,
  sportType: { sportTypeId: 1, sportTypeKey: 'running' },
  workoutSegments: [
    { segmentOrder: 1, workoutSteps: [{ stepId: 11, stepOrder: 1 }, { stepId: 12, stepOrder: 2 }] },
    { segmentOrder: 2, workoutSteps: [{ stepId: 21, stepOrder: 1 }] }
  ]
});

describe('createWorkoutPayload', () => {
  it('removes owner and id fields Garmin assigns itself', () => {
    const payload = createWorkoutPayload(exportedWorkout());
    for (const key of ['workoutId', 'ownerId', 'createdDate', 'author', 'estimatedDurationInSecs']) {
      expect(payload).not.toHaveProperty(key);
    }
  });

  it('keeps the workout definition', () => {
    const payload = createWorkoutPayload(exportedWorkout());
    expect(payload.workoutName).toBe('Intervals');
    expect(payload.sportType).toEqual({ sportTypeId: 1, sportTypeKey: 'running' });
    expect(payload.workoutSegments).toHaveLength(2);
  });

  it('clears every top-level step id so Garmin creates new steps', () => {
    type Segment = { workoutSteps: Array<{ stepId: number | null }> };
    const segments = createWorkoutPayload(exportedWorkout()).workoutSegments as Segment[];
    const stepIds = segments.flatMap((s) => s.workoutSteps.map((st) => st.stepId));
    expect(stepIds).toEqual([null, null, null]);
  });
});

describe('createWorkoutPayload with repeat groups', () => {
  it('clears step ids inside repeat groups at any depth', () => {
    const payload = createWorkoutPayload({
      workoutName: 'Repeats',
      workoutSegments: [{
        workoutSteps: [{
          stepId: 30,
          workoutSteps: [
            { stepId: 31 },
            { stepId: 32 },
            { stepId: 33, workoutSteps: [{ stepId: 34 }] }
          ]
        }]
      }]
    });
    type Step = { stepId: number | null; workoutSteps?: Step[] };
    const ids = (steps: Step[]): Array<number | null> =>
      steps.flatMap((s) => [s.stepId, ...ids(s.workoutSteps ?? [])]);
    const segments = payload.workoutSegments as Array<{ workoutSteps: Step[] }>;
    expect(ids(segments[0].workoutSteps)).toEqual([null, null, null, null, null]);
  });
});
