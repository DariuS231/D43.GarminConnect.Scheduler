# Treadmill Conversion (Stage 1: Save as Copy) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A treadmill button on each workout opens a review screen that converts every distance step with a pace range into a time step, lets the user adjust pace or time per step, and saves the result as a new workout.

**Architecture:** Pure functions in a new `workoutTreadmill` component folder do all the math and JSON transformation (`workoutTreadmill.math.ts`, `workoutTreadmill.utils.ts`). A `WorkoutTreadmill` screen component, mounted by the Workouts app like `WorkoutScheduler` and `WorkoutImporter`, loads the workout with the existing `getWorkoutDetails`, shows the review table and saves through the existing `createWorkoutPayload` + `importWorkout` path. No new Garmin endpoint in this stage.

**Tech Stack:** React 18, MUI 5, TypeScript 4.9, Vitest 3 + jsdom + React Testing Library, pnpm 10.

**Spec:** `docs/superpowers/specs/2026-12-31-treadmill-conversion-design.md`

## Global Constraints

- Branch: `feature/treadmill-conversion`, which is stacked on `fix/bulk-delete-and-cleanup` (PR #24, holds the Vitest setup). Its PR targets `develop`, after PR #24 merges.
- Run pnpm as **pnpm 10** (`npx -y pnpm@10 ...`). The machine's pnpm 12 refuses to run scripts in this repo. CI uses pnpm 10.
- Every test must pass under `npx -y pnpm@10 run test:tz` (UTC, America/Los_Angeles, Asia/Tokyo).
- New files add no ESLint errors (`npx eslint --ext ts,tsx <files>`) and no `tsc --noEmit -p .` errors. The repo already has 13 type errors and ~1,200 lint errors elsewhere. Don't fix those.
- Garmin units: distance in **meters**, time in **seconds**, pace target values are **speeds in m/s**. The review screen shows pace **per km** as `m:ss`.
- Only steps whose end condition is distance **and** whose **primary** target is a pace target with at least one non-zero value are converted. Everything else is copied unchanged.
- Converted `seconds = Math.round(distanceMeters / speed)`, with `speed = (targetValueOne + targetValueTwo) / 2`, or the single non-zero value if only one is set.
- Pace targets are **kept** on converted steps.
- The default copy name is `` `${workoutName} (Treadmill)` ``. Nothing is saved without the review screen.
- "Overwrite original" is **not** shown in this stage.
- Conversion never mutates its input.

## Review Focus

1. **Nested repeat groups** (a repeat inside a repeat). Every inner distance step must still be converted, the structure kept, and the total multiplied by both iteration counts. Test in Task 3.
2. **Reversed pace range** (`targetValueOne` faster than `targetValueTwo`, or the other way round). The same seconds must come out either way. Test in Task 3.
3. **A pace target with both values null or 0** (zone reference). The step is not converted, with reason `pace-zone`, and nothing divides by zero. Test in Task 3.
4. **Invalid review input** (`""`, `"0:00"`, `"5:75"`, `"abc"`, `"-1:00"`). The row shows an error and Save is disabled. Valid input elsewhere still works. Test in Task 5.
5. **Loading the workout details fails** (network error or Garmin returns non-JSON). The screen shows an error message with Cancel available, the loading overlay is hidden, and nothing is saved. Test in Task 5.

---

### Task 1: Capture and verify real Garmin workout samples

This task needs the user. Ask them to use the extension's download button to export:
(a) a running workout with distance steps, pace ranges and at least one repeat group, and
(b) a running workout with time-based steps.
Then ask them for the file paths. Do not start Tasks 3–5 before this task is committed.

**Files:**
- Create: `app/src/components/workoutTreadmill/__fixtures__/distancePaceRepeat.json`
- Create: `app/src/components/workoutTreadmill/__fixtures__/timeBased.json`
- Create: `app/src/components/workoutTreadmill/workoutTreadmill.garmin.ts`
- Test: `app/src/components/workoutTreadmill/fixtures.test.ts`
- Modify: `docs/superpowers/specs/2026-12-31-treadmill-conversion-design.md` (Data assumptions section)

**Interfaces:**
- Produces: `TIME_END_CONDITION: Record<string, unknown>`, the exact `endCondition` object of a time step, copied from `timeBased.json`. Also `PACE_TARGET_KEY = 'pace.zone'` (or the verified key), and the verified field names used by Task 3: step `type` values for executable and repeat steps, the repeat count field, `endCondition.conditionTypeKey`, `endConditionValue`, `preferredEndConditionUnit`, `targetType.workoutTargetTypeKey`, `targetValueOne`, `targetValueTwo`, and the secondary target field name. Export each verified name or value as a constant from `workoutTreadmill.garmin.ts`: `EXECUTABLE_STEP_TYPE`, `REPEAT_STEP_TYPE`, `REPEAT_COUNT_FIELD`, `DISTANCE_CONDITION_KEY`, and `TIME_PREFERRED_UNIT` (the `preferredEndConditionUnit` value on the sample's time steps, `null` if absent).

- [ ] **Step 1: Copy the exports into `__fixtures__/` and remove personal data.** Replace `ownerId` with `1`. Delete or blank `author`, `consumer*`, `sharedWithUsers` and any display name or image URL. Then confirm nothing personal is left: `grep -iE "displayName|profileImage|email|fullName" app/src/components/workoutTreadmill/__fixtures__/*.json` should print nothing.

- [ ] **Step 2: Write `fixtures.test.ts` asserting the assumed shape:**

```ts
it('distance sample has a repeat group with distance steps and a pace range', () => {
  const steps = allSteps(distancePaceRepeat);           // recursive flatten, defined in the test
  expect(steps.some((s) => s.type === REPEAT_STEP_TYPE && Array.isArray(s.workoutSteps))).toBe(true);
  const paced = steps.filter((s) => s.endCondition?.conditionTypeKey === DISTANCE_CONDITION_KEY
    && s.targetType?.workoutTargetTypeKey === PACE_TARGET_KEY);
  expect(paced.length).toBeGreaterThan(0);
  expect(paced.every((s) => s.targetValueOne > 0 && s.targetValueTwo > 0)).toBe(true);
});
it('time sample has a time end condition matching TIME_END_CONDITION', () => {
  const timed = allSteps(timeBased).filter((s) => s.type === EXECUTABLE_STEP_TYPE);
  expect(timed.some((s) => expect.objectContaining(TIME_END_CONDITION).asymmetricMatch(s.endCondition))).toBe(true);
});
```

- [ ] **Step 3: Fill `workoutTreadmill.garmin.ts` from what the samples show, and run the test.**
Run: `npx -y pnpm@10 test app/src/components/workoutTreadmill/fixtures.test.ts`
Expected: PASS.
If the samples' structure differs from the spec's assumptions in a way that changes the design, stop and report it to the user before continuing. Examples: pace stored as a pace instead of a speed, repeats not nested, no `endConditionValue`. Renamed fields alone are not a reason to stop.

- [ ] **Step 4: Update the spec's "Data assumptions" heading to "Data (verified against samples)" and correct any field that differed. Commit:**

```bash
git add app/src/components/workoutTreadmill docs/superpowers/specs
git commit -m "Add verified Garmin workout samples for treadmill conversion"
```

### Task 2: Pace and time math

**Files:**
- Create: `app/src/components/workoutTreadmill/workoutTreadmill.math.ts`
- Test: `app/src/components/workoutTreadmill/workoutTreadmill.math.test.ts`

**Interfaces:**
- Produces:
  - `midpointSpeed(a?: number | null, b?: number | null): number | undefined`: the mean of two positive values; the single positive value if only one is; `undefined` if neither is.
  - `secondsForDistance(distanceMeters: number, speed: number): number`: `Math.round(distanceMeters / speed)`.
  - `paceSecondsPerKm(distanceMeters: number, seconds: number): number`: `seconds * 1000 / distanceMeters`.
  - `secondsFromPace(distanceMeters: number, paceSecondsPerKm: number): number`: `Math.round(distanceMeters * paceSecondsPerKm / 1000)`.
  - `formatDuration(seconds: number): string`: `m:ss` under an hour, `h:mm:ss` from 3600. Rounds to whole seconds first.
  - `parseDuration(text: string): number | undefined`: accepts `m:ss` and `h:mm:ss` (with surrounding whitespace trimmed). Seconds and minutes fields after the first must be 0–59. Returns `undefined` for anything else and for a total ≤ 0.
  - `formatDistance(meters: number): string`: `"400 m"` under 1000, otherwise km with up to 2 decimals and no trailing zeros (`"1 km"`, `"1.5 km"`, `"21.1 km"`).

- [ ] **Step 1: Write the failing tests**

```ts
expect(midpointSpeed(1000 / 290, 1000 / 310)).toBeCloseTo(3.33704, 5);
expect(midpointSpeed(1000 / 310, 1000 / 290)).toBe(midpointSpeed(1000 / 290, 1000 / 310));
expect(midpointSpeed(3.2, 0)).toBe(3.2);
expect(midpointSpeed(null, 3.2)).toBe(3.2);
expect(midpointSpeed(0, 0)).toBeUndefined();
expect(midpointSpeed(undefined, null)).toBeUndefined();
expect(secondsForDistance(1000, midpointSpeed(1000 / 290, 1000 / 310)!)).toBe(300);   // 4:50–5:10/km → 5:00
expect(secondsForDistance(400, 1000 / 390)).toBe(156);                                 // 6:30/km → 2:36
expect(paceSecondsPerKm(400, 156)).toBe(390);
expect(secondsFromPace(1500, 330)).toBe(495);                                          // 5:30/km over 1.5 km → 8:15
expect(formatDuration(495)).toBe('8:15');
expect(formatDuration(65)).toBe('1:05');
expect(formatDuration(3725)).toBe('1:02:05');
expect(parseDuration(' 8:15 ')).toBe(495);
expect(parseDuration('1:02:05')).toBe(3725);
for (const bad of ['', 'abc', '5:75', '0:00', '-1:00', '5', '1:60:00']) expect(parseDuration(bad)).toBeUndefined();
expect(formatDistance(400)).toBe('400 m');
expect(formatDistance(1000)).toBe('1 km');
expect(formatDistance(1500)).toBe('1.5 km');
```

- [ ] **Step 2: Run them to verify they fail.**
Run: `npx -y pnpm@10 test app/src/components/workoutTreadmill/workoutTreadmill.math.test.ts`
Expected: FAIL, because the module doesn't exist.

- [ ] **Step 3: Implement the functions with the signatures above in `workoutTreadmill.math.ts`.**

- [ ] **Step 4: Run them to verify they pass.**
Run: `npx -y pnpm@10 run test:tz`
Expected: all pass in all three timezones.

- [ ] **Step 5: Commit**

```bash
git add app/src/components/workoutTreadmill/workoutTreadmill.math*
git commit -m "Add pace and time math for treadmill conversion"
```

### Task 3: Workout conversion

**Files:**
- Create: `app/src/components/workoutTreadmill/workoutTreadmill.types.ts`
- Create: `app/src/components/workoutTreadmill/workoutTreadmill.utils.ts`
- Test: `app/src/components/workoutTreadmill/workoutTreadmill.utils.test.ts`

**Interfaces:**
- Consumes: the Task 1 constants, and `midpointSpeed` and `secondsForDistance` from Task 2.
- Produces, in `workoutTreadmill.types.ts`:

```ts
export type StepPath = number[];   // [segmentIndex, stepIndex, nestedStepIndex, ...]
export type NotConvertedReason = 'not-distance' | 'no-pace-target' | 'pace-zone';
export interface ITreadmillRow {
  key: string;                 // path.join('.')
  path: StepPath;
  kind: 'step' | 'repeat';
  depth: number;               // 0 for top-level steps; +1 per enclosing repeat
  label: string;               // step type key (e.g. "interval") or `Repeat ${n}x`
  multiplier: number;          // product of enclosing repeat iteration counts (1 at top level)
  iterations?: number;         // repeat rows only
  distanceMeters?: number;     // distance steps only
  seconds?: number;            // converted rows only
  converted: boolean;          // false for repeat rows and unchanged steps
  reason?: NotConvertedReason; // unchanged executable steps only
}
export interface ITreadmillConversion { workout: DictionaryString; rows: ITreadmillRow[] }
```

- Produces, in `workoutTreadmill.utils.ts`:
  - `convertToTreadmill(workout: DictionaryString): ITreadmillConversion`: a deep copy with the conversion applied, plus one row per executable step and per repeat group, in display order (depth-first).
  - `setStepSeconds(workout: DictionaryString, path: StepPath, seconds: number): DictionaryString`: returns a copy with that step's `endConditionValue` set to `seconds`. Throws if the path doesn't point to an executable step.
  - `convertedTotalSeconds(rows: ITreadmillRow[], secondsByKey: Record<string, number>): number`: sum of `secondsByKey[row.key] * row.multiplier` over converted rows.

Converting a step sets `endCondition` to a copy of `TIME_END_CONDITION`, sets `endConditionValue` to the seconds, and sets `preferredEndConditionUnit` to `TIME_PREFERRED_UNIT`. Reason order: not a distance end condition → `not-distance`. Primary target not pace → `no-pace-target`. Pace with no positive value → `pace-zone`.

- [ ] **Step 1: Write the failing tests.** Build inputs from the Task 1 fixtures, and add small hand-made steps for the edge cases.

```ts
it('converts distance steps with a pace range to time and keeps the target', ...);
  // a 1000 m step with range 1000/290..1000/310 → endCondition equals TIME_END_CONDITION,
  // endConditionValue 300, targetType/targetValueOne/targetValueTwo unchanged
it('gives the same seconds when the range bounds are reversed', ...);
it('leaves lap-button, time, heart-rate and untargeted steps unchanged with the right reason', ...);
  // rows: reason 'not-distance' | 'no-pace-target'; the steps deep-equal the input steps
it('treats pace as secondary target only as not convertible', ...);   // reason 'no-pace-target'
it('does not convert a pace target with both values 0 or null', ...); // reason 'pace-zone', no NaN/Infinity anywhere
it('converts steps inside nested repeats and keeps the structure', ...);
  // repeat 2x containing repeat 3x containing a 500 m paced step:
  // inner row depth 2, multiplier 6; repeat rows kind 'repeat', iterations 2 and 3;
  // segment/step counts and the repeat count fields equal the input's
it('does not mutate its input', ...);   // structuredClone the input first, then toEqual it afterwards
it('converts the real sample', ...);    // distancePaceRepeat fixture: every paced distance row converted, seconds > 0
it('setStepSeconds updates one step without touching the source', ...);
it('setStepSeconds throws for a repeat path', ...);
it('convertedTotalSeconds multiplies by enclosing repeats', ...);
  // the spec's example: 4x(1 km @ 5:00) + 1.5 km @ 5:30 → 4*300 + 495 = 1695 (28:15)
```

- [ ] **Step 2: Run them to verify they fail.**
Run: `npx -y pnpm@10 test app/src/components/workoutTreadmill/workoutTreadmill.utils.test.ts`
Expected: FAIL, because the module doesn't exist.

- [ ] **Step 3: Implement the types and the three functions above.** Use `structuredClone` for the deep copy (it's available in Node 20 and Chrome). Walk the steps recursively and build each `path` as you go.

- [ ] **Step 4: Run all tests in all three timezones.**
Run: `npx -y pnpm@10 run test:tz`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add app/src/components/workoutTreadmill/workoutTreadmill.types.ts app/src/components/workoutTreadmill/workoutTreadmill.utils*
git commit -m "Add treadmill conversion of workout steps"
```

### Task 4: Clear step ids inside repeat groups when creating a copy

The spec says to test whether Garmin accepts copies with nested step ids before deciding. **Plan decision:** clear them recursively anyway. A new workout should never reuse ids from another workout, the change is harmless if Garmin would have ignored them, and it also fixes importing a downloaded workout that has repeats. Task 6 still checks the result on Garmin.

**Files:**
- Modify: `app/src/components/workoutImporter/workoutImporter.utils.ts` (`createWorkoutPayload`, the step loop at lines 41–51)
- Test: `app/src/components/workoutImporter/workoutImporter.utils.test.ts`

**Interfaces:**
- Produces: `createWorkoutPayload(uploadedJson: DictionaryString): DictionaryString`, with the signature unchanged. It now sets `stepId = null` on steps at every depth.

- [ ] **Step 1: Add the failing test** `'clears step ids inside repeat groups at any depth'`. The input has a repeat with `stepId: 30`, containing steps 31 and 32 and a nested repeat (stepId 33) containing step 34. Expect all five `stepId` values to be `null`.
- [ ] **Step 2: Run it.** `npx -y pnpm@10 test app/src/components/workoutImporter/workoutImporter.utils.test.ts`. Expected: FAIL, because the nested ids are still set.
- [ ] **Step 3: Replace the two-level loop with a recursive walk over `workoutSteps`.** Keep the existing deletion of top-level fields.
- [ ] **Step 4: Run** `npx -y pnpm@10 run test:tz`. Expected: all pass, including the 3 existing importer tests.
- [ ] **Step 5: Commit**: `git commit -am "Clear nested step ids when creating a workout copy"`

### Task 5: Review screen and entry point

**Files:**
- Create: `app/src/components/workoutTreadmill/workoutTreadmill.tsx`, `index.ts` (barrel exporting the component, types, utils and math), `workoutTreadmill.module.scss`
- Modify: `app/src/providers/workoutsManagement/workoutsManagement.types.ts` (add `Treadmill` to `WorkoutScreen`)
- Modify: `app/src/components/app/app.tsx` (render `<WorkoutTreadmill />` alongside `WorkoutScheduler` and `WorkoutImporter`)
- Modify: `app/src/components/workoutsList/workoutItem.tsx` (a third `IconButton` with `DirectionsRun` from `@mui/icons-material`, labelled `aria-label="Treadmill version"`, using the same handler pattern as `onRepeatIconClick`: `setSelected(workout)` then `setActive(WorkoutScreen.Treadmill)`. Widen `ListItemText`'s `paddingRight` from `96px` to `144px`.)
- Test: `app/src/components/workoutTreadmill/workoutTreadmill.test.tsx`

**Interfaces:**
- Consumes: from `WorkoutsContext`, `state.selected`, `actions.getWorkoutDetails`, `actions.importWorkout` and `actions.setSelected`. From `LoadingContext`, `actions.show(message)` and `actions.hide()`. From `WorkoutsManagementContext`, `state.activeScreen` and `actions.setActive`. Also `WorkoutsDialog` (`title`, `onCancelClick`, `onSaveClick`, `disableSaveButton`, `maxWidth`), `createWorkoutPayload` (Task 4), and everything from Tasks 2–3.
- Produces: `export const WorkoutTreadmill = (): JSX.Element`.

Behavior:
- Render nothing unless `activeScreen === WorkoutScreen.Treadmill`. Call all hooks before that early return.
- On open: show the loading overlay with `"Loading workout..."`, then `getWorkoutDetails(selected)` → `convertToTreadmill`. Hide the overlay whether the load succeeds or fails. On failure, show `"Couldn't load this workout from Garmin Connect."` with only Cancel enabled.
- State: the converted workout, `secondsByKey: Record<string, number>` seeded from converted rows, `textByKey` for the raw pace and time inputs, and `name`, defaulting to `` `${workoutName} (Treadmill)` ``.
- The table follows the spec sketch: Step (indented by `depth`), Distance (`formatDistance`), Pace /km, Time. Converted rows have two `TextField`s, labelled `Pace` and `Time`. Editing Pace sets that row's seconds with `secondsFromPace`. Editing Time sets them with `parseDuration`. The other field's displayed text is recomputed from the new seconds. Unparseable input marks that field `error`, leaves the seconds unchanged and disables Save. Repeat rows show `Repeat Nx`. Unchanged rows show `not converted (<reason text>)`, with reason texts `"not a distance step"`, `"no pace target"` and `"pace zone"`.
- Footer: `Converted total ≈ ${formatDuration(convertedTotalSeconds(rows, secondsByKey))}`, plus a required name field.
- If there are no converted rows, show `"This workout has no distance steps with a pace target to convert."` and disable Save.
- Save: apply `setStepSeconds` for each converted row, set `workoutName`, pass the result through `createWorkoutPayload`, then show the overlay with `"Saving treadmill workout..."`, call `importWorkout`, hide the overlay, call `setSelected()` and go back to `WorkoutScreen.List`. Cancel calls `setSelected()` and goes back to the list without saving.

- [ ] **Step 1: Write the failing tests.** Render `WorkoutTreadmill` inside hand-built `WorkoutsContext`, `LoadingContext` and `WorkoutsManagementContext` providers (with `vi.fn()` actions and `activeScreen: WorkoutScreen.Treadmill`). Use the Task 1 distance fixture, plus small hand-made workouts.

```ts
it('renders nothing on other screens', ...);
it('shows converted rows with pace and time, and unchanged rows as not converted', ...);
it('recomputes time when pace is edited and the total follows', ...);
  // set Pace on a 1.5 km row to "5:30" → its Time shows "8:15"
it('recomputes pace when time is edited', ...);
it.each(['', '0:00', '5:75', 'abc', '-1:00'])('disables Save for invalid input %j', ...);
it('disables Save and explains when nothing is convertible', ...);
it('shows an error and hides the loading overlay when loading fails', ...);
  // getWorkoutDetails rejects → error text visible, loading hide called, importWorkout never called
it('saves a copy with edited times, the new name and no ids', ...);
  // edit one Time to "9:00", rename → importWorkout called once with workoutName set,
  // that step's endConditionValue 540, no workoutId/ownerId, every stepId null; goes back to List
it('cancel returns to the list without saving', ...);
```

- [ ] **Step 2: Run them to verify they fail.**
Run: `npx -y pnpm@10 test app/src/components/workoutTreadmill/workoutTreadmill.test.tsx`
Expected: FAIL, because the component doesn't exist.

- [ ] **Step 3: Implement the screen, the enum value, the `App` wiring and the list button as specified above.**

- [ ] **Step 4: Run all checks.**
Run: `npx -y pnpm@10 run test:tz`, then `npx eslint --ext ts,tsx app/src/components/workoutTreadmill`, `npx tsc --noEmit -p .` and `npx -y pnpm@10 run package:chrome`.
Expected: tests pass. No lint errors in the new folder. tsc still shows exactly the 13 existing errors and none in new files. The build succeeds.

- [ ] **Step 5: Commit**

```bash
git add app/src
git commit -m "Add treadmill conversion review screen"
```

### Task 6: Verify on Garmin Connect, document, open the PR

This task needs the user, signed in to Garmin Connect in Chrome.

**Files:**
- Modify: `CLAUDE.md` (one line under Architecture describing `workoutTreadmill`: pure conversion in `utils`/`math`, the screen reuses `importWorkout`, stage 2 overwrite still pending)

- [ ] **Step 1:** Build with `npx -y pnpm@10 run package:chrome`. The user loads `dist/` as an unpacked extension.
- [ ] **Step 2:** On the user's distance workout with repeats, open the treadmill screen, edit one row, and save as a copy. Pass if the copy appears in Garmin's workout list, Garmin's own editor shows time steps with the expected durations and the original pace targets, the repeat counts are intact, and the original workout is unchanged. If Garmin rejects the save, capture the response body and stop.
- [ ] **Step 3:** Update `CLAUDE.md`, commit, push `feature/treadmill-conversion`, and open a PR into `develop`. If PR #24 hasn't merged yet, open it as a draft and say it's stacked on #24. Record the Step 2 result in the PR's test plan.
