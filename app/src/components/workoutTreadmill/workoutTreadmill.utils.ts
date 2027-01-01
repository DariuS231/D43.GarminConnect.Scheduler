import { DictionaryString } from '../../providers/workouts';
import {
  DISTANCE_CONDITION_KEY,
  PACE_TARGET_KEY,
  REPEAT_COUNT_FIELD,
  REPEAT_STEP_TYPE,
  TIME_END_CONDITION,
  TIME_PREFERRED_UNIT
} from './workoutTreadmill.garmin';
import { defaultSecondsForDistance, formatDuration, midpointSpeed, paceSecondsPerKm } from './workoutTreadmill.math';
import {
  IGarminStep as Step,
  IGarminWorkout,
  ITreadmillConversion,
  ITreadmillRow,
  ITreadmillRowNode,
  NotConvertedReason,
  StepPath
} from './workoutTreadmill.types';

const notConvertedReason = (step: Step): NotConvertedReason | undefined => {
  if (step.endCondition?.conditionTypeKey !== DISTANCE_CONDITION_KEY) {
    return 'not-distance';
  }
  if (step.targetType?.workoutTargetTypeKey !== PACE_TARGET_KEY) {
    return 'no-pace-target';
  }
  if (midpointSpeed(step.targetValueOne, step.targetValueTwo) === undefined) {
    return 'pace-zone';
  }
  return undefined;
};

/** Converts the step in place (on an already-cloned workout) and returns its row. */
const convertStep = (step: Step, base: Omit<ITreadmillRow, 'kind' | 'label' | 'converted'>): ITreadmillRow => {
  const row = { ...base, kind: 'step' as const, label: step.stepType?.stepTypeKey ?? '', description: step.description };
  const reason = notConvertedReason(step);
  if (reason) {
    return { ...row, converted: false, reason };
  }
  const distanceMeters = Number(step.endConditionValue);
  const seconds = defaultSecondsForDistance(distanceMeters, midpointSpeed(step.targetValueOne, step.targetValueTwo) as number);
  step.endCondition = { ...TIME_END_CONDITION };
  step.endConditionValue = seconds;
  step.preferredEndConditionUnit = TIME_PREFERRED_UNIT;
  const paces = [step.targetValueOne, step.targetValueTwo]
    .filter((v): v is number => typeof v === 'number' && v > 0)
    .map((speed) => 1000 / speed)
    .sort((a, b) => a - b);
  const paceRange: [number, number] = [paces[0], paces[paces.length - 1]];
  return { ...row, distanceMeters, seconds, paceRange, converted: true };
};

const walk = (steps: Step[], parent: StepPath, depth: number, multiplier: number, rows: ITreadmillRow[]): void => {
  steps.forEach((step, index) => {
    const path = [...parent, index];
    const base = { key: path.join('.'), path, depth, multiplier };
    if (step.type === REPEAT_STEP_TYPE) {
      const iterations = Number(step[REPEAT_COUNT_FIELD]);
      rows.push({ ...base, kind: 'repeat', label: `Repeat ${iterations}x`, iterations, converted: false });
      walk(step.workoutSteps ?? [], path, depth + 1, multiplier * iterations, rows);
    } else {
      rows.push(convertStep(step, base));
    }
  });
};

/** Copy of the workout with every distance step that has a pace range converted to time. */
export const convertToTreadmill = (workout: DictionaryString): ITreadmillConversion => {
  const copy = structuredClone(workout) as IGarminWorkout;
  const rows: ITreadmillRow[] = [];
  copy.workoutSegments.forEach((segment, index) => {
    walk(segment.workoutSteps ?? [], [index], 0, 1, rows);
  });
  return { workout: copy, rows };
};

export const appendPaceNote = (description: string | null | undefined, paceSecondsPerKm: number): string => {
  const pace = `@ ${formatDuration(Math.round(paceSecondsPerKm))}`;
  const note = description?.trim();
  return note ? `${note} ${pace}` : pace;
};

const stepAt = (workout: IGarminWorkout, [segment, ...indexes]: StepPath): Step =>
  indexes.reduce<{ workoutSteps?: Step[] }>(
    (parent, i) => (parent.workoutSteps as Step[])[i],
    workout.workoutSegments[segment]
  ) as Step;

/** The final workout: edited seconds on each converted step, with its pace appended to the note. */
export const applyEdits = (conversion: ITreadmillConversion, secondsByKey: Record<string, number>): DictionaryString => {
  const copy = structuredClone(conversion.workout) as IGarminWorkout;
  conversion.rows.filter((row) => row.converted).forEach((row) => {
    const seconds = secondsByKey[row.key] ?? row.seconds as number;
    const step = stepAt(copy, row.path);
    step.endConditionValue = seconds;
    step.description = appendPaceNote(row.description, paceSecondsPerKm(row.distanceMeters as number, seconds));
  });
  return copy;
};

export const convertedTotalSeconds = (rows: ITreadmillRow[], secondsByKey: Record<string, number>): number =>
  rows.filter((row) => row.converted)
    .reduce((total, row) => total + (secondsByKey[row.key] ?? 0) * row.multiplier, 0);

/** The flat, depth-first rows as a tree: each repeat row holds the rows one level deeper inside it. */
export const groupRows = (rows: ITreadmillRow[]): ITreadmillRowNode[] => {
  const roots: ITreadmillRowNode[] = [];
  const open: ITreadmillRowNode[] = []; // open[d] = the repeat currently containing depth d + 1
  rows.forEach((row) => {
    const node = { row, children: [] };
    (row.depth === 0 ? roots : open[row.depth - 1].children).push(node);
    open[row.depth] = node;
  });
  return roots;
};
