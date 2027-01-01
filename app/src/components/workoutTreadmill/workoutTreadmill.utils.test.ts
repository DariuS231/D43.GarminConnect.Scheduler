import { describe, expect, it } from 'vitest';
import original from './__fixtures__/original.json';
import handmadeTreadmill from './__fixtures__/handmadeTreadmill.json';
import { applyEdits, appendPaceNote, convertedTotalSeconds, convertToTreadmill, groupRows } from './workoutTreadmill.utils';
import { TIME_END_CONDITION } from './workoutTreadmill.garmin';
import { IGarminStep, IGarminWorkout } from './workoutTreadmill.types';

const paceTarget = { workoutTargetTypeId: 6, workoutTargetTypeKey: 'pace.zone', displayOrder: 6 };
const hrTarget = { workoutTargetTypeId: 4, workoutTargetTypeKey: 'heart.rate.zone', displayOrder: 4 };
const noTarget = { workoutTargetTypeId: 1, workoutTargetTypeKey: 'no.target', displayOrder: 1 };
const distance = { conditionTypeId: 3, conditionTypeKey: 'distance', displayOrder: 3, displayable: true };
const lapButton = { conditionTypeId: 1, conditionTypeKey: 'lap.button', displayOrder: 1, displayable: true };

const step = (overrides: Partial<IGarminStep> = {}): IGarminStep => ({
  type: 'ExecutableStepDTO',
  stepId: 1,
  stepType: { stepTypeId: 3, stepTypeKey: 'interval', displayOrder: 3 },
  endCondition: distance,
  endConditionValue: 1000,
  preferredEndConditionUnit: null,
  targetType: paceTarget,
  targetValueOne: 1000 / 310,
  targetValueTwo: 1000 / 290,
  secondaryTargetType: null,
  secondaryTargetValueOne: null,
  secondaryTargetValueTwo: null,
  description: 'Active',
  ...overrides
});

const repeat = (iterations: number, steps: IGarminStep[]): IGarminStep => ({
  type: 'RepeatGroupDTO',
  stepId: 9,
  stepType: { stepTypeId: 6, stepTypeKey: 'repeat', displayOrder: 6 },
  numberOfIterations: iterations,
  endConditionValue: iterations,
  workoutSteps: steps
});

const workoutOf = (...steps: IGarminStep[]): IGarminWorkout => ({
  workoutName: 'Test',
  workoutSegments: [{ segmentOrder: 1, workoutSteps: steps }]
});

const stepsOf = (w: unknown): IGarminStep[] => (w as IGarminWorkout).workoutSegments[0].workoutSteps ?? [];
const firstStep = (w: unknown): IGarminStep => stepsOf(w)[0];

describe('convertToTreadmill', () => {
  it('converts distance steps with a pace range to time and keeps the target', () => {
    const input = workoutOf(step());
    const { workout, rows } = convertToTreadmill(input);
    const s = firstStep(workout);
    expect(s.endCondition).toEqual(TIME_END_CONDITION);
    expect(s.endConditionValue).toBe(300);
    expect(s.preferredEndConditionUnit).toBeNull();
    expect(s.targetType).toEqual(paceTarget);
    expect([s.targetValueOne, s.targetValueTwo]).toEqual([1000 / 310, 1000 / 290]);
    expect(s.description).toBe('Active');
    expect(rows).toEqual([expect.objectContaining({
      key: '0.0',
      path: [0, 0],
      kind: 'step',
      depth: 0,
      label: 'interval',
      multiplier: 1,
      distanceMeters: 1000,
      seconds: 300,
      description: 'Active',
      converted: true
    })]);
  });

  it('keeps the lap-button step', () => {
    const { workout, rows } = convertToTreadmill(original);
    const lastIn = stepsOf(original).at(-1);
    const lastOut = stepsOf(workout).at(-1);
    expect(lastOut).toEqual(lastIn);
    expect(rows.at(-1)).toEqual(expect.objectContaining({ converted: false, reason: 'not-distance' }));
  });

  it('gives the same seconds when the range bounds are reversed', () => {
    const a = convertToTreadmill(workoutOf(step({ targetValueOne: 3.333, targetValueTwo: 3.542, endConditionValue: 12000 })));
    const b = convertToTreadmill(workoutOf(step({ targetValueOne: 3.542, targetValueTwo: 3.333, endConditionValue: 12000 })));
    expect(a.rows[0].seconds).toBe(3480);
    expect(b.rows[0].seconds).toBe(3480);
  });

  it('leaves lap-button, time, heart-rate and untargeted steps unchanged with the right reason', () => {
    const steps = [
      step({ endCondition: lapButton, endConditionValue: null }),
      step({ endCondition: TIME_END_CONDITION, endConditionValue: 30 }),
      step({ targetType: hrTarget, targetValueOne: 140, targetValueTwo: 150 }),
      step({ targetType: noTarget, targetValueOne: null, targetValueTwo: null }),
      step({ targetType: null, targetValueOne: null, targetValueTwo: null })
    ];
    const { workout, rows } = convertToTreadmill(workoutOf(...steps));
    expect(stepsOf(workout)).toEqual(steps);
    expect(rows.map((r) => [r.converted, r.reason])).toEqual([
      [false, 'not-distance'],
      [false, 'not-distance'],
      [false, 'no-pace-target'],
      [false, 'no-pace-target'],
      [false, 'no-pace-target']
    ]);
  });

  it('treats pace as secondary target only as not convertible', () => {
    const s = step({ targetType: hrTarget, targetValueOne: 140, targetValueTwo: 150, secondaryTargetType: paceTarget, secondaryTargetValueOne: 3.2, secondaryTargetValueTwo: 3.4 });
    const { workout, rows } = convertToTreadmill(workoutOf(s));
    expect(firstStep(workout)).toEqual(s);
    expect(rows[0]).toEqual(expect.objectContaining({ converted: false, reason: 'no-pace-target' }));
  });

  it.each([[0, 0], [null, null], [0, null]])('does not convert a pace target with values %j and %j', (one, two) => {
    const s = step({ targetValueOne: one, targetValueTwo: two, zoneNumber: 3 });
    const { workout, rows } = convertToTreadmill(workoutOf(s));
    expect(firstStep(workout)).toEqual(s);
    expect(rows[0]).toEqual(expect.objectContaining({ converted: false, reason: 'pace-zone' }));
    expect(JSON.stringify({ workout, rows })).not.toMatch(/NaN|Infinity|null,"seconds"/);
  });

  it('converts steps inside nested repeats and keeps the structure', () => {
    const input = workoutOf(repeat(2, [repeat(3, [step({ endConditionValue: 500 })])]));
    const { workout, rows } = convertToTreadmill(input);
    const outer = firstStep(workout);
    const inner = (outer.workoutSteps ?? [])[0];
    expect(outer.numberOfIterations).toBe(2);
    expect(inner.numberOfIterations).toBe(3);
    expect(inner.workoutSteps).toHaveLength(1);
    const innerStep = (inner.workoutSteps ?? [])[0];
    expect(innerStep.endCondition).toEqual(TIME_END_CONDITION);
    expect(innerStep.endConditionValue).toBe(150);
    expect(rows).toEqual([
      expect.objectContaining({ key: '0.0', kind: 'repeat', depth: 0, label: 'Repeat 2x', iterations: 2, multiplier: 1, converted: false }),
      expect.objectContaining({ key: '0.0.0', kind: 'repeat', depth: 1, label: 'Repeat 3x', iterations: 3, multiplier: 2, converted: false }),
      expect.objectContaining({ key: '0.0.0.0', path: [0, 0, 0, 0], kind: 'step', depth: 2, multiplier: 6, seconds: 150, converted: true })
    ]);
  });

  it('does not mutate its input', () => {
    const before = structuredClone(original);
    convertToTreadmill(original);
    expect(original).toEqual(before);
  });

  it("matches the user's handmade copy where their pace was the rounded midpoint", () => {
    const { workout, rows } = convertToTreadmill(original);
    expect(rows.filter((r) => r.kind === 'step' && r.converted)).toHaveLength(7);
    expect(rows.filter((r) => r.kind === 'step' && !r.converted)).toHaveLength(2);
    const valueAt = (w: unknown, order: number): number | null | undefined =>
      stepsOf(w).flatMap((s) => s.workoutSteps ?? [s]).find((s) => s.stepOrder === order)?.endConditionValue;
    for (const order of [5, 6, 7, 8]) {
      expect(valueAt(workout, order)).toBe(valueAt(handmadeTreadmill, order));
    }
    expect([5, 6, 7, 8].map((o) => valueAt(workout, o))).toEqual([3480, 1060, 330, 1060]);
  });
});

describe('paceRange', () => {
  it.each([[3.333, 3.542], [3.542, 3.333]])('is [fast, slow] in s/km for values %s and %s', (one, two) => {
    const [row] = convertToTreadmill(workoutOf(step({ targetValueOne: one, targetValueTwo: two }))).rows;
    const [fast, slow] = row.paceRange as [number, number];
    expect(fast).toBeCloseTo(282.33, 1);
    expect(slow).toBeCloseTo(300.03, 1);
  });

  it('is a single pace for a single-bound target', () => {
    const [row] = convertToTreadmill(workoutOf(step({ targetValueOne: 3.0, targetValueTwo: 0 }))).rows;
    const [fast, slow] = row.paceRange as [number, number];
    expect(fast).toBeCloseTo(333.33, 1);
    expect(slow).toBeCloseTo(333.33, 1);
  });

  it('is absent on unchanged rows', () => {
    const [row] = convertToTreadmill(workoutOf(step({ endCondition: lapButton, endConditionValue: null }))).rows;
    expect(row.paceRange).toBeUndefined();
  });
});

describe('appendPaceNote', () => {
  it('appends the pace to the note', () => {
    expect(appendPaceNote(' Active ', 290)).toBe('Active @ 4:50');
  });

  it('uses only the pace when there is no note', () => {
    expect(appendPaceNote(null, 290)).toBe('@ 4:50');
    expect(appendPaceNote('', 290.4)).toBe('@ 4:50');
  });
});

describe('applyEdits', () => {
  it('writes edited seconds and appends the pace to notes', () => {
    const conversion = convertToTreadmill(workoutOf(
      step({ endConditionValue: 12000, targetValueOne: 3.333, targetValueTwo: 3.542 }),
      step({ endConditionValue: 1500, description: 'Long' }),
      step({ endConditionValue: 12000, targetValueOne: 3.333, targetValueTwo: 3.542, description: null })
    ));
    const before = structuredClone(conversion);
    const seconds = { '0.0': 3480, 0.1: 540, 0.2: 3480 };
    const steps = stepsOf(applyEdits(conversion, seconds));
    expect(steps.map((s) => [s.endConditionValue, s.description])).toEqual([
      [3480, 'Active @ 4:50'],
      [540, 'Long @ 6:00'],
      [3480, '@ 4:50']
    ]);
    expect(conversion).toEqual(before);
  });

  it('matches the handmade notes', () => {
    const conversion = convertToTreadmill(original);
    const seconds = Object.fromEntries(conversion.rows.filter((r) => r.converted).map((r) => [r.key, r.seconds as number]));
    const descriptions = stepsOf(applyEdits(conversion, seconds)).map((s) => s.description);
    const handmade = stepsOf(handmadeTreadmill).map((s) => s.description);
    for (const note of ['Active @ 4:50', 'Active @ 4:25', 'Recovery @ 5:30']) {
      expect(descriptions).toContain(note);
      expect(handmade).toContain(note);
    }
  });
});

describe('convertedTotalSeconds', () => {
  it('multiplies by enclosing repeats', () => {
    const { rows } = convertToTreadmill(workoutOf(
      repeat(4, [step()]),
      step({ endConditionValue: 1500, targetValueOne: 1000 / 330, targetValueTwo: 1000 / 330 })
    ));
    const seconds = Object.fromEntries(rows.filter((r) => r.converted).map((r) => [r.key, r.seconds as number]));
    expect(seconds).toEqual({ '0.0.0': 300, 0.1: 495 });
    expect(convertedTotalSeconds(rows, seconds)).toBe(1695);
  });
});

describe('groupRows', () => {
  it('nests each repeat group\'s steps under it, in order', () => {
    const tree = groupRows(convertToTreadmill(original).rows);
    expect(tree.map((n) => n.row.key)).toEqual(['0.0', '0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.7']);
    expect(tree[1].row.kind).toBe('repeat');
    expect(tree[1].children.map((n) => n.row.key)).toEqual(['0.1.0', '0.1.1']);
    expect(tree[0].children).toEqual([]);
  });

  it('nests repeats inside repeats', () => {
    const tree = groupRows(convertToTreadmill(workoutOf(repeat(2, [repeat(3, [step()])]))).rows);
    expect(tree).toHaveLength(1);
    expect(tree[0].children[0].row.label).toBe('Repeat 3x');
    expect(tree[0].children[0].children.map((n) => n.row.key)).toEqual(['0.0.0.0']);
  });
});
