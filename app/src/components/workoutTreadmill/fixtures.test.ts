import { describe, expect, it } from 'vitest';
import original from './__fixtures__/original.json';
import handmadeTreadmill from './__fixtures__/handmadeTreadmill.json';
import {
  DISTANCE_CONDITION_KEY,
  PACE_TARGET_KEY,
  REPEAT_STEP_TYPE,
  TIME_END_CONDITION
} from './workoutTreadmill.garmin';

type Step = {
  type: string;
  workoutSteps?: Step[];
  endCondition?: { conditionTypeKey: string };
  targetType?: { workoutTargetTypeKey: string } | null;
  targetValueOne?: number | null;
  targetValueTwo?: number | null;
};
type Workout = { workoutSegments: Array<{ workoutSteps: Step[] }> };

const allSteps = (workout: Workout): Step[] => {
  const walk = (steps: Step[]): Step[] =>
    steps.flatMap((s) => [s, ...(s.workoutSteps ? walk(s.workoutSteps) : [])]);
  return workout.workoutSegments.flatMap((seg) => walk(seg.workoutSteps));
};

describe('Garmin workout samples', () => {
  it('original has a repeat group with distance steps and a pace range', () => {
    const steps = allSteps(original as Workout);
    expect(steps.some((s) => s.type === REPEAT_STEP_TYPE && Array.isArray(s.workoutSteps))).toBe(true);
    const paced = steps.filter((s) => s.endCondition?.conditionTypeKey === DISTANCE_CONDITION_KEY &&
      s.targetType?.workoutTargetTypeKey === PACE_TARGET_KEY);
    expect(paced.length).toBeGreaterThan(0);
    expect(paced.every((s) => (s.targetValueOne ?? 0) > 0 && (s.targetValueTwo ?? 0) > 0)).toBe(true);
  });

  it('handmade treadmill copy uses TIME_END_CONDITION for its converted steps', () => {
    const timed = allSteps(handmadeTreadmill as Workout).filter((s) => s.endCondition?.conditionTypeKey === 'time');
    expect(timed.length).toBe(8);
    for (const s of timed) {
      expect(s.endCondition).toEqual(TIME_END_CONDITION);
    }
  });
});
