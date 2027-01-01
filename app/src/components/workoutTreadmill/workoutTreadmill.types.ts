import { DictionaryString } from '../../providers/workouts';

/** Indexes from the workout down to a step: [segmentIndex, stepIndex, nestedStepIndex, ...]. */
export type StepPath = number[];

export type NotConvertedReason = 'not-distance' | 'no-pace-target' | 'pace-zone';

export interface ITreadmillRow {
  /** `path.join('.')` */
  key: string;
  path: StepPath;
  kind: 'step' | 'repeat';
  /** 0 for top-level steps; +1 per enclosing repeat. */
  depth: number;
  /** Step type key (e.g. "interval") or `Repeat ${n}x`. */
  label: string;
  /** Product of the enclosing repeats' iteration counts (1 at top level). */
  multiplier: number;
  /** Repeat rows only. */
  iterations?: number;
  /** Distance steps only. */
  distanceMeters?: number;
  /** Converted rows only. */
  seconds?: number;
  /** Converted rows only: the target range as [fast, slow] pace in s/km. */
  paceRange?: [number, number];
  /** Step rows: the step's note before conversion. */
  description?: string | null;
  /** False for repeat rows and unchanged steps. */
  converted: boolean;
  /** Unchanged executable steps only. */
  reason?: NotConvertedReason;
}

export interface ITreadmillConversion {
  workout: DictionaryString;
  rows: ITreadmillRow[];
}

/** The parts of Garmin's workout JSON the conversion reads and writes; other fields pass through. */
export interface IGarminStep {
  type: string;
  stepType?: { stepTypeKey?: string; [field: string]: unknown } | null;
  endCondition?: { conditionTypeKey?: string; [field: string]: unknown } | null;
  endConditionValue?: number | null;
  preferredEndConditionUnit?: unknown;
  targetType?: { workoutTargetTypeKey?: string; [field: string]: unknown } | null;
  targetValueOne?: number | null;
  targetValueTwo?: number | null;
  description?: string | null;
  workoutSteps?: IGarminStep[];
  [field: string]: unknown;
}

export interface IGarminWorkout {
  workoutSegments: Array<{ workoutSteps?: IGarminStep[]; [field: string]: unknown }>;
  [field: string]: unknown;
}

/** A row with the rows nested under it (a repeat group's steps). */
export interface ITreadmillRowNode {
  row: ITreadmillRow;
  children: ITreadmillRowNode[];
}
