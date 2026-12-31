# Treadmill conversion: design

Status: draft, awaiting approval
Date: 2026-12-31

## Intent

The user often plans running workouts whose steps end on **distance** with a **pace target**, then runs them on a treadmill, where a time-based workout works better. Today they rebuild the workout by hand in Garmin Connect, converting each step from distance to time. This feature does that in one action: it converts every eligible step to the time it takes to run the distance at that step's pace, lets the user review and adjust the result, and saves it as a copy or over the original.

Success: open a workout, press one button, check the numbers, save, and get a workout that runs on the watch with the same structure and paces, measured in time.

## Goals

- Convert each step that ends on distance **and** has a pace target into a step that ends on time: `time = distance ÷ speed`.
- Use **each step's own pace**. A pace range uses its midpoint. There is no workout-wide default pace (user decision).
- Keep the workout's structure: segments, step order, repeat groups and their iteration counts, step types (warm-up, interval, recovery, cool-down), notes and descriptions.
- Show a **review screen before saving**, where each converted step's pace or time can be edited (user decision).
- Save either **as a new copy** or **over the original** workout (user decision). Delivered in two stages (see Approaches).

## Non-goals

- Converting steps without a pace target. Distance steps with a heart-rate, cadence or power target or no target, lap-button steps, and steps already ending on time are **left unchanged** (user decision). They still appear in the review screen, marked "not converted", and are read-only.
- Converting time to distance, or converting non-running sports.
- A general workout editor. The review screen edits only the pace and time of converted steps.
- Bulk-converting several workouts at once.

## Anti-goals

- Saving anything without the user seeing the review screen first.
- Changing the original workout when the user chose "save as copy".
- Producing a workout Garmin accepts but the watch runs differently than expected, for example with repeats flattened or steps reordered.

## Constraints

- Garmin's API is undocumented. Endpoints and JSON fields come from observing Garmin Connect, and every assumption below must be confirmed against real data before it is relied on.
- The extension is a content script on `connect.garmin.com`. All requests go through `GarminApiContext` (session cookies and the CSRF header). See `CLAUDE.md`.
- Follow existing patterns: a new `WorkoutScreen` value inside the Workouts app, a component folder per component, actions on `WorkoutsProvider`, and Vitest tests next to the code that pass under `pnpm run test:tz`.

## Approaches

1. **Transform the workout JSON in the extension.** Load the full workout with `GET /workout-service/workout/{id}`, convert the steps with a pure function, show the review screen, then save with a create or update request. Robust (it depends on the data format, not on Garmin's screens), fast, and testable.
2. **Automate Garmin's workout editor** by scripting clicks on its page. Rejected: it breaks whenever Garmin changes its UI, is slow on long workouts, and is hard to test. Recording an edit in the browser is still used, but only to learn the update request.
3. **Approach 1 in two stages. Chosen by the user.**
   - Stage 1: convert, review, **save as copy**. This reuses the create request the importer already sends (`POST /workout-service/workout`), so it needs no new Garmin endpoint.
   - Stage 2: add **overwrite original** once the update request has been captured and confirmed.

   The first implementation plan covers **stage 1 only**: "Overwrite original" is not shown in stage 1. Stage 2 gets its own plan once the update request has been recorded.

## Design

### Data assumptions (to verify first)

From prior knowledge of Garmin's workout JSON. **Not yet verified in this project.** These are the first thing to check against real exports (see Verification inputs).

- A workout has `workoutSegments[]`, and each segment has `workoutSteps[]`.
- A step is either an `ExecutableStepDTO` or a `RepeatGroupDTO` (field `type`). Repeat groups contain nested `workoutSteps[]` and a repeat count (believed to be `numberOfIterations`). Repeats can nest.
- An executable step has `endCondition.conditionTypeKey` (`distance`, `time`, `lap.button`, …), `endConditionValue` (meters for distance, seconds for time), and `preferredEndConditionUnit` (display unit for distance).
- A pace target is `targetType.workoutTargetTypeKey === "pace.zone"`, with `targetValueOne` and `targetValueTwo` as **speeds in m/s**. Which of the two is the faster bound must be checked, and the code must not depend on their order.
- `endCondition` carries an id (`conditionTypeId`) as well as the key. Converting to time must set both to the values a real time step uses, copied from the time-based sample export rather than hard-coded from memory.

### Conversion (pure function)

`convertToTreadmill(workout) → { workout, steps }` in a new `workoutTreadmill` utils module:

- Walk all segments and steps recursively, including inside repeat groups. Never flatten repeats.
- A step is eligible only when its **primary** target is a pace target. A pace target set only as the secondary target (for example, heart rate primary and pace secondary) does not count, consistent with "heart-rate steps stay unchanged".
- For each executable step with a distance end condition **and** an eligible pace target:
  - The user's workouts normally set each step's pace as a custom **from–to range** (user decision). `speed = (targetValueOne + targetValueTwo) / 2` (the midpoint of the m/s values). If only one value is set, use it.
  - A pace target that references a Garmin pace zone with no explicit values (both values null or zero) is **not converted** and is shown as "not converted (pace zone)". The user doesn't normally use zones, so reading zone settings is out of scope.
  - `seconds = round(distanceMeters / speed)`, rounded to whole seconds.
  - Set the end condition to time and `endConditionValue = seconds`. Clear `preferredEndConditionUnit`, or set whatever a real time step uses (from the sample).
  - **Keep the pace target**, so the watch still shows the pace zone (the designer's call, see Decisions).
- Everything else is copied unchanged.
- Return a flat list of review rows alongside the converted workout. Each row has a path to its step, a label (step type and repeat context), the original distance, the pace, the time, and a converted or not-converted flag.
- The input is never mutated.

Note: the midpoint of two speeds is not the same as the midpoint of two paces. For 4:50–5:10/km, the speed midpoint gives about 4:59.7/km. The difference is under a second per km and the user can override it in the review screen. Using the speed midpoint keeps the math in Garmin's own units. If the review screen shows a pace, it is derived from the speed used.

### Review screen

A new `WorkoutScreen.Treadmill` and a `WorkoutTreadmill` component, reached from a new treadmill icon button on each workout row in `WorkoutItem`, next to schedule and download. It loads the workout details, runs the conversion, and shows:

```
Treadmill version of "Tempo 10K"
 Step              Distance  Pace (/km)  Time
 Warm up           —         —           —            (lap button, not converted)
 Repeat 4x
   Run             1.0 km    [5:00]      [5:00]
   Recover         400 m     —           —            (HR target, not converted)
 Cool down         1.5 km    [5:30]      [8:15]
                                  Converted total ≈ 28:15
 Name [Tempo 10K (Treadmill)]
 (•) Save as copy   ( ) Overwrite original (stage 2)     [Cancel] [Save]
```

- Editing a row's pace recalculates its time, and editing its time recalculates its pace. Both are stored as the step's seconds. A pace edit does not change the step's pace target: the target stays as Garmin had it, and the pace column is only the conversion input. Rows repeated inside a repeat group appear once and the edit applies to every iteration, because the repeat group holds one step definition.
- Invalid input (empty, zero, unparseable) disables Save and highlights the row.
- If no step is convertible, the screen says so and Save is disabled.

### Saving

- **Stage 1, copy:** pass the converted workout through the existing `createWorkoutPayload` (which strips ids and owner fields and nulls `stepId`), set `workoutName` to the name field, `POST /workout-service/workout` through `WorkoutsProvider`, reload the list, and go back to the list screen. This reuses the `importWorkout` flow.
- `createWorkoutPayload` currently nulls `stepId` only for top-level steps, not inside repeat groups. Before stage 1 ships, test whether Garmin accepts a copy with nested step ids still set. If it rejects it, extend the function to clear them recursively.
- **Stage 2, overwrite:** send the converted workout, with its ids kept, through Garmin's update request. **Not yet known:** probably `PUT /workout-service/workout/{id}` with the full workout body, but this must be confirmed by recording a save in Garmin's editor. Before overwriting, show a confirmation warning that the distance version will be replaced and that calendar entries for this workout will probably change with it (also to be verified).

### Verification inputs (first task of the plan)

Not available yet, so the implementation plan's first task is capturing them. Every task that depends on field names waits for it.

1. Two exports from the existing download button: one distance workout with pace targets that includes a repeat group, and one time-based running workout.
2. One recorded save of an edited workout in Garmin's editor (method, URL, headers, body). Needed for stage 2 only.

## Decisions

- **User:** each step uses its own pace, normally a from–to range, with no workout default. Only distance steps with a pace target are converted. Copy and overwrite are both wanted. The user reviews and edits before saving. The build is staged: copy first, overwrite second.
- **Designer's calls** (change any of these):
  - Keep pace targets on converted steps. Caveat: on a treadmill the watch's wrist pace can drift unless calibrated or a footpod is used, which can trigger pace alerts.
  - Range midpoint computed on speed (m/s), not on pace.
  - Round to whole seconds.
  - Display pace per km.
  - Default copy name: `<original name> (Treadmill)`, editable.
  - Entry point: an icon button on each workout row.
  - Pace as a secondary target does not make a step eligible.

## Left to the builder

- Component layout and styling within existing MUI patterns.
- Exactly how a row's path to its step is represented.
- Parsing and formatting `m:ss` input.
- Test fixtures, which should be built from the real sample exports once captured.
