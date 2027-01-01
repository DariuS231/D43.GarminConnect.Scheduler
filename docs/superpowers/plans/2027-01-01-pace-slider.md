# Pace Slider Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A pace slider under each converted step on the treadmill review screen, spanning the step's target range ± 15 s/km in 5 s steps, kept in sync with the Pace and Time fields, orange when off target.

**Architecture:** Rows gain the step's target pace range (pure, in `workoutTreadmill.utils.ts`); slider bounds are pure math (`workoutTreadmill.math.ts`); the screen renders an MUI `Slider` per converted row that writes seconds through the same path as a typed pace.

**Tech Stack:** React 18, MUI 5 `Slider`, TypeScript 4.9, Vitest + Testing Library, pnpm 10.

**Spec:** `docs/superpowers/specs/2027-01-01-pace-slider-design.md` (builds on `docs/superpowers/specs/2026-12-31-treadmill-conversion-design.md`)

## Global Constraints

- Branch `feature/treadmill-conversion`. Run pnpm as `npx -y pnpm@10`. Tests must pass under `npx -y pnpm@10 run test:tz`; new code adds no lint or `tsc` errors (8 existing).
- Paces are seconds per km; Garmin target values are speeds in m/s.
- Margin 15 s/km; slider step 5 s/km; bounds snapped outward to multiples of 5; pace increases left to right.
- Slider accessible name: `Pace slider`. Color `warning` when the pace is outside the target range, `primary` inside.
- Dragging writes seconds with `secondsFromPace(distanceMeters, pace)`, the same as typing a pace.

## Review Focus

1. **Target range ends that aren't multiples of 5** (e.g. 4:42.3–5:00.0): bounds must still contain the whole range plus margin. Test in Task 1.
2. **A typed pace beyond the margin** (e.g. 3:00 on a 4:42–5:00 step): the slider pins to its nearest end and doesn't change the typed value or time. Test in Task 2.
3. **Invalid typed input** (`"abc"`): the slider keeps the last valid pace. Test in Task 2.
4. **A single-bound target** (one value 0): slider range = that pace ± 15. Test in Task 1.
5. **Pace exactly on a target bound**: counts as on target (`primary`). Test in Task 1 (`isOnTarget`).

---

### Task 1: Target pace range on rows and slider bounds

**Files:**
- Modify: `app/src/components/workoutTreadmill/workoutTreadmill.types.ts` (add `paceRange?: [number, number]` to `ITreadmillRow`: converted rows only, `[fast, slow]` in s/km)
- Modify: `app/src/components/workoutTreadmill/workoutTreadmill.utils.ts` (`convertStep` sets `paceRange`)
- Modify: `app/src/components/workoutTreadmill/workoutTreadmill.math.ts`
- Test: `workoutTreadmill.utils.test.ts`, `workoutTreadmill.math.test.ts`

**Interfaces:**
- Produces: `ITreadmillRow.paceRange?: [number, number]`; `sliderBounds(paceRange: [number, number], margin = 15): { min: number; max: number }` = `{ min: Math.floor((fast - margin) / 5) * 5, max: Math.ceil((slow + margin) / 5) * 5 }`; `isOnTarget(pace: number, paceRange: [number, number]): boolean` (inclusive).

- [ ] **Step 1: Failing tests.**
  - utils: a step with values `3.333`/`3.542` (either order) → `paceRange` ≈ `[282.33, 300.03]` (`toBeCloseTo(…, 1)` each); values `3.0`/`0` → `[333.33, 333.33]`; unchanged rows have no `paceRange`.
  - math: `sliderBounds([282.33, 300.03])` → `{ min: 265, max: 320 }`; `sliderBounds([333.33, 333.33])` → `{ min: 315, max: 350 }`; `sliderBounds([290, 300])` → `{ min: 275, max: 315 }`; `isOnTarget(282.33, [282.33, 300.03])` and `isOnTarget(300.03, …)` true; `isOnTarget(281, …)` and `isOnTarget(301, …)` false.
- [ ] **Step 2: Run** `npx -y pnpm@10 test app/src/components/workoutTreadmill` → Expected: the new tests FAIL (`paceRange` undefined, `sliderBounds` not exported).
- [ ] **Step 3: Implement.** `paceRange` from the positive target values converted with `1000 / speed`, sorted ascending; a single positive value gives `[p, p]`.
- [ ] **Step 4: Run** `npx -y pnpm@10 run test:tz` → Expected: all pass.
- [ ] **Step 5: Commit** `git commit -m "Add target pace range and slider bounds for treadmill steps"`.

### Task 2: Pace slider on the review screen

**Files:**
- Modify: `app/src/components/workoutTreadmill/workoutTreadmill.tsx`
- Test: `app/src/components/workoutTreadmill/workoutTreadmill.test.tsx`

**Interfaces:**
- Consumes: `paceRange`, `sliderBounds`, `isOnTarget` (Task 1); `secondsFromPace`, `paceSecondsPerKm`, `formatDuration` (existing).

Behavior: each converted row is followed by a `TableRow` with one `TableCell colSpan={4}` holding an MUI `Slider` (`aria-label="Pace slider"`, `min`/`max` from `sliderBounds`, `step={5}`, `marks` at `paceRange[0]` and `paceRange[1]` labelled with `formatDuration(Math.round(…))`, `valueLabelDisplay="auto"`, `valueLabelFormat` → `m:ss`). Slider value = current pace (`paceSecondsPerKm(distance, seconds)`) clamped to `[min, max]`. On change: `seconds = secondsFromPace(distance, value)`, clear that row's typed pace/time text and invalid flags, update `secondsByKey`. Color `isOnTarget(currentPace, paceRange) ? 'primary' : 'warning'`, computed from the unclamped pace.

- [ ] **Step 1: Failing tests** (use the `small()` workout, whose 1.5 km step has a single value `1000/330` → range `[330, 330]`, bounds 315–345, and `original.json` for a real range):
  - `'shows a pace slider for each converted step'`: `original.json` → `getAllByRole('slider', { name: 'Pace slider' })` has length 7.
  - `'moves the time when the slider moves'`: `small()`; `fireEvent.change(slider, { target: { value: 340 } })` → Time field `'8:30'`, Pace field `'5:40'`, total `'Converted total ≈ 8:30'`.
  - `'moves the slider when a pace is typed'`: type Pace `'5:20'` → slider `aria-valuenow` `'320'`.
  - `'pins the slider to its end for a typed pace beyond the margin'`: type Pace `'4:00'` → `aria-valuenow` `'315'`, Time `'6:00'`.
  - `'keeps the slider at the last valid pace on invalid input'`: type Time `'abc'` → `aria-valuenow` `'330'`.
  - `'turns the slider orange off target'`: slider root (`closest('.MuiSlider-root')`) has class `MuiSlider-colorPrimary` at 330; after the slider moves to 340, `MuiSlider-colorWarning`.
- [ ] **Step 2: Run** `npx -y pnpm@10 test app/src/components/workoutTreadmill/workoutTreadmill.test.tsx` → Expected: new tests FAIL (no slider).
- [ ] **Step 3: Implement** the slider row as specified.
- [ ] **Step 4: Run** `npx -y pnpm@10 run test:tz`; `npx eslint --ext ts,tsx app/src/components/workoutTreadmill`; `npx tsc --noEmit -p .`; `npx -y pnpm@10 run package:chrome` → Expected: all tests pass, lint clean, 8 tsc errors (none new), build succeeds.
- [ ] **Step 5: Commit** `git commit -m "Add pace slider to the treadmill review screen"`.
