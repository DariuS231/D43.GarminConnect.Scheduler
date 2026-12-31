// Garmin workout JSON values, verified against real exports (see the design doc's Data section).

/** End condition of a step that ends on time, exactly as Garmin's editor saves it. */
export const TIME_END_CONDITION = {
  conditionTypeId: 2,
  conditionTypeKey: 'time',
  displayOrder: 2,
  displayable: true
};

/** `preferredEndConditionUnit` on time steps. */
export const TIME_PREFERRED_UNIT = null;

export const DISTANCE_CONDITION_KEY = 'distance';
export const PACE_TARGET_KEY = 'pace.zone';
export const EXECUTABLE_STEP_TYPE = 'ExecutableStepDTO';
export const REPEAT_STEP_TYPE = 'RepeatGroupDTO';
export const REPEAT_COUNT_FIELD = 'numberOfIterations';
