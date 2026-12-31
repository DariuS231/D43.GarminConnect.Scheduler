// Pure checks for check-treadmill.mjs: compare a saved treadmill copy against its original workout.
// Mirrors the extension's eligibility rule (see app/src/components/workoutTreadmill/workoutTreadmill.utils.ts).

const PACE_TARGET_KEY = 'pace.zone';
const REPEAT_STEP_TYPE = 'RepeatGroupDTO';
const PACE_TOLERANCE = 0.01; // m/s; Garmin may round target speeds on save

/** All steps depth-first, repeat groups included (numbered from 1 in messages). */
const flatten = (workout) => {
  const walk = (steps) => steps.flatMap((s) => [s, ...walk(s.workoutSteps ?? [])]);
  return workout.workoutSegments.flatMap((segment) => walk(segment.workoutSteps ?? []));
};

const isPositive = (v) => typeof v === 'number' && v > 0;

const isConvertible = (step) =>
  step.type !== REPEAT_STEP_TYPE &&
  step.endCondition?.conditionTypeKey === 'distance' &&
  step.targetType?.workoutTargetTypeKey === PACE_TARGET_KEY &&
  (isPositive(step.targetValueOne) || isPositive(step.targetValueTwo));

const targetKey = (step) => step.targetType?.workoutTargetTypeKey ?? 'no.target';

const sameRange = (a, b) => {
  const sorted = (s) => [s.targetValueOne ?? 0, s.targetValueTwo ?? 0].sort((x, y) => x - y);
  const [a1, a2] = sorted(a);
  const [b1, b2] = sorted(b);
  return Math.abs(a1 - b1) <= PACE_TOLERANCE && Math.abs(a2 - b2) <= PACE_TOLERANCE;
};

const formatTime = (seconds) => {
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};

/** Parses `m:ss` or `h:mm:ss` into seconds. */
export const parseTime = (text) =>
  text.trim().split(':').reduce((total, part) => total * 60 + Number(part), 0);

export const convertibleStepCount = (workout) => flatten(workout).filter(isConvertible).length;

/**
 * Problems found in `copy`, as readable lines; empty when the copy is correct.
 * `expectedTimes` are the converted steps' seconds as shown in the review screen, in step order.
 */
export const compareTreadmillCopy = (original, copy, expectedTimes) => {
  const before = flatten(original);
  const after = flatten(copy);
  if (before.length !== after.length) {
    return [`the original has ${before.length} steps but the copy has ${after.length}`];
  }
  const problems = [];
  let converted = 0;
  before.forEach((orig, i) => {
    const step = after[i];
    const label = `step ${i + 1} (${orig.description ?? orig.stepType?.stepTypeKey ?? orig.type})`;
    if (orig.type === REPEAT_STEP_TYPE) {
      if (step.type !== REPEAT_STEP_TYPE || step.numberOfIterations !== orig.numberOfIterations) {
        problems.push(`${label}: repeat count was ${orig.numberOfIterations}, copy has ${step.numberOfIterations}`);
      }
      return;
    }
    if (!isConvertible(orig)) {
      const fields = (s) => JSON.stringify([
        s.stepType?.stepTypeKey, s.endCondition?.conditionTypeKey, s.endConditionValue ?? null,
        targetKey(s), s.targetValueOne ?? null, s.targetValueTwo ?? null, s.description ?? null
      ]);
      if (fields(orig) !== fields(step)) {
        problems.push(`${label}: should be unchanged but changed from ${fields(orig)} to ${fields(step)}`);
      }
      return;
    }
    const expected = expectedTimes[converted++];
    if (step.endCondition?.conditionTypeKey !== 'time' || step.endConditionValue !== expected) {
      problems.push(`${label}: expected a time step of ${expected} s, copy has ` +
        `${step.endCondition?.conditionTypeKey} ${step.endConditionValue}`);
    }
    if (targetKey(step) !== PACE_TARGET_KEY || !sameRange(orig, step)) {
      problems.push(`${label}: pace target not kept (${targetKey(step)} ${step.targetValueOne}–${step.targetValueTwo})`);
    }
    const pace = formatTime(step.endConditionValue * 1000 / orig.endConditionValue);
    if (!String(step.description ?? '').endsWith(`@ ${pace}`)) {
      problems.push(`${label}: note should end with "@ ${pace}", copy has "${step.description}"`);
    }
  });
  if (converted !== expectedTimes.length) {
    problems.push(`the review screen showed ${expectedTimes.length} converted steps, the original has ${converted}`);
  }
  return problems;
};
