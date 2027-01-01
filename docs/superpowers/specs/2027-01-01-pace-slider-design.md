# Pace slider on the treadmill review screen: design

Status: approved by the user, 2027-01-01
Builds on: `2026-12-31-treadmill-conversion-design.md`

## Intent

Typing `m:ss` is slow for the common adjustment: nudging a step's pace within (or just outside) its prescribed range before saving the treadmill copy. A slider per converted step makes that a drag.

## Goals

- Each converted step gets a pace slider on its own line under the row, spanning the table width. Repeat rows and unchanged steps get none.
- The slider spans the step's target range plus a margin: from the fast bound − 15 s/km to the slow bound + 15 s/km, snapped outward to the 5-second grid. Pace increases left to right.
- 5 s/km steps. Marks labelled `m:ss` at the target range's two ends. The value label shows the current pace.
- Dragging sets the step's pace and recalculates its time exactly as typing a pace does (`secondsFromPace`); the Pace and Time fields and the converted total follow.
- Typing a pace or time moves the slider. A pace beyond the margin pins the slider to that end. While a field holds invalid input, the slider stays at the last valid pace.
- When the pace is outside the target range, the slider uses MUI's `warning` color, so the user sees the watch will flag it.
- A target with a single positive bound: range = that pace ± 15 s/km.
- Keyboard: arrow keys move 5 s/km (MUI default). Accessible name "Pace slider".

## Non-goals

- −5/+5 buttons, a workout-wide "shift all paces" control, configurable or per-step margins.

## Constraints

- Follows the existing review-screen patterns (MUI, Garmin CSS reset for inputs) and the treadmill design's pace rules: paces in seconds per km; speeds in m/s from Garmin.
- `check:treadmill` keeps working: it reads the Time inputs by label.

## Approaches

1. **Slider per step, bounded by the target range only.** Every value matches the plan; rejected by the user, who sometimes runs treadmill steps a little off plan.
2. **Slider per step, target range ± margin. Chosen by the user.**
3. **−5/+5 buttons or one workout-wide shift.** Offered; not what the user wanted.

## Decisions

- **User:** slider per step, range plus margin.
- **Designer's calls, accepted by the user:** ±15 s/km margin; `warning` color when off target; pace increasing left to right.

## Left to the builder

- Exact slider styling within MUI defaults and the table layout.
