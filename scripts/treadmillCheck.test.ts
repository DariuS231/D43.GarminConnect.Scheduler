import { describe, expect, it } from 'vitest';
import original from '../app/src/components/workoutTreadmill/__fixtures__/original.json';
import handmadeTreadmill from '../app/src/components/workoutTreadmill/__fixtures__/handmadeTreadmill.json';
import { applyEdits, convertToTreadmill } from '../app/src/components/workoutTreadmill/workoutTreadmill.utils';
import { createWorkoutPayload } from '../app/src/components/workoutImporter/workoutImporter.utils';
import { compareTreadmillCopy, convertibleStepCount, parseTime } from './treadmillCheck.lib.mjs';

const extensionCopy = (seconds?: Record<string, number>) => {
  const conversion = convertToTreadmill(original);
  const defaults = Object.fromEntries(conversion.rows.filter((r) => r.converted).map((r) => [r.key, r.seconds as number]));
  return createWorkoutPayload({ ...applyEdits(conversion, { ...defaults, ...seconds }), workoutName: 'copy' });
};
const DEFAULT_TIMES = [770, 27, 3480, 1060, 330, 1060, 370];

describe('compareTreadmillCopy', () => {
  it('finds no problems in the copy the extension builds', () => {
    expect(compareTreadmillCopy(original, extensionCopy(), DEFAULT_TIMES)).toEqual([]);
  });

  it('accepts times edited in the review screen', () => {
    const copy = extensionCopy({ '0.0': 738 });
    expect(compareTreadmillCopy(original, copy, [738, ...DEFAULT_TIMES.slice(1)])).toEqual([]);
  });

  it('reports a converted step whose time differs from the review screen', () => {
    const problems = compareTreadmillCopy(original, extensionCopy(), [700, ...DEFAULT_TIMES.slice(1)]);
    expect(problems).toEqual([expect.stringMatching(/step 1 .*700.*770/)]);
  });

  it('reports a missing step, as in the handmade copy without the lap button', () => {
    const problems = compareTreadmillCopy(original, handmadeTreadmill, DEFAULT_TIMES);
    expect(problems.some((p) => /10 steps.*9/.test(p))).toBe(true);
  });

  it('reports a changed repeat count', () => {
    const copy = extensionCopy();
    copy.workoutSegments[0].workoutSteps[1].numberOfIterations = 8;
    expect(compareTreadmillCopy(original, copy, DEFAULT_TIMES)).toEqual([expect.stringMatching(/repeat.*10.*8/)]);
  });

  it('reports a changed step that should have stayed as it was', () => {
    const copy = extensionCopy();
    copy.workoutSegments[0].workoutSteps[7].endCondition = { conditionTypeKey: 'time' };
    expect(compareTreadmillCopy(original, copy, DEFAULT_TIMES)).toEqual([expect.stringMatching(/step 10 .*changed/)]);
  });

  it('reports a lost pace target and a missing pace note', () => {
    const copy = extensionCopy();
    const step = copy.workoutSegments[0].workoutSteps[0];
    step.targetType = { workoutTargetTypeKey: 'no.target' };
    step.description = 'Warm up';
    const problems = compareTreadmillCopy(original, copy, DEFAULT_TIMES);
    expect(problems).toEqual([
      expect.stringMatching(/step 1 .*pace target/),
      expect.stringMatching(/step 1 .*note/)
    ]);
  });

  it('accepts pace bounds Garmin stored in the other order', () => {
    const copy = extensionCopy();
    const step = copy.workoutSegments[0].workoutSteps[0];
    [step.targetValueOne, step.targetValueTwo] = [step.targetValueTwo, step.targetValueOne];
    expect(compareTreadmillCopy(original, copy, DEFAULT_TIMES)).toEqual([]);
  });
});

describe('convertibleStepCount', () => {
  it('counts distance steps with a pace range', () => {
    expect(convertibleStepCount(original)).toBe(7);
  });
});

describe('parseTime', () => {
  it('parses m:ss and h:mm:ss', () => {
    expect(parseTime('12:50')).toBe(770);
    expect(parseTime('1:02:05')).toBe(3725);
  });
});
