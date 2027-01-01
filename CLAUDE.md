# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A Chrome extension (Manifest V3) that injects a React + MUI UI into `https://connect.garmin.com/*` as a **content script**. It lets users schedule a workout on recurring dates (RRULE), import/export workouts as JSON, and bulk-delete workouts or scheduled calendar entries. There is no background/service worker and no popup: `app/extension/manifest.json` loads only `index.js` and `index.css`.

## Commands

Use **pnpm** (Node 20), as CI does. `pnpm-lock.yaml` is the only lockfile.

```bash
pnpm install
pnpm start              # Parcel dev server on app/index.html (localhost, mock data)
pnpm run lint           # eslint over app/src (ts, tsx)
pnpm test               # vitest, once, in the local timezone
pnpm run test:tz        # vitest in UTC, America/Los_Angeles and Asia/Tokyo (what CI runs)
pnpm test app/src/providers/workouts/workouts.provider.test.tsx -t "schedules"   # one file / one test (no `--`: vitest ignores filters after it)
pnpm run package:chrome # clean, build app/src/index.tsx without content hash, copy manifest + logos into dist/
pnpm run dev:chrome     # Chrome for Testing on Garmin Connect with the extension loaded; rebuilds + reloads on change
pnpm run check:treadmill --dry-run      # end-to-end treadmill check on real Garmin (without --dry-run it saves a copy)
```

- `dev:chrome` and `check:treadmill` (in `scripts/`) use Chrome for Testing, downloaded on first run into `~/.cache/d43-garmin-scheduler/`, because Google Chrome ignores `--load-extension` since Chrome 137. Both share the git-ignored `.chrome-profile/`, which holds the Garmin session cookies: never commit or share it, and don't run the two at once (the profile is locked). `check:treadmill` without `--dry-run` creates a real workout in the signed-in account (`--delete-copy` removes it afterwards). Its comparison logic is `scripts/treadmillCheck.lib.mjs`, unit-tested with the fixtures.

- Load `dist/` as an unpacked extension in `chrome://extensions` to test against real Garmin Connect.
- `package:chrome` must use `buildJs` (`--no-content-hash`), because the manifest references the fixed names `index.js` and `index.css`. `pnpm run build` (HTML entry, hashed) is only for the dev page.
- Tests use Vitest with jsdom (`vitest.config.mts`) and sit next to the code as `*.test.ts(x)`. Provider tests render the provider inside a fake `GarminApiContext` from `app/src/test/garminApiMock.tsx`, read the context through a capture component, and call actions inside `act()`. Anything touching dates must pass under `test:tz`: timezones west of UTC are where off-by-one-day bugs show up.
- `pnpm run lint` does not pass on the existing code: there are about 1,200 errors, mostly `standard` style rules (single quotes, no trailing commas) that the code doesn't follow. `npx tsc --noEmit -p .` also reports 13 existing errors (`skipLibCheck` is on because vitest's types need a newer TypeScript than 4.9). Parcel doesn't type-check, so builds still succeed. Don't treat these as regressions, but don't add new ones.
- `.env` sets `SASS_PATH=./app/src/assets/styles` so SCSS can import `_base.scss` without relative paths.

## CI and release

Work branches target `develop`; `develop` is merged into `master` to release. `.github/workflows/test.yml` runs `test:tz` and `package:chrome` on every pull request to `develop` or `master`. Every push to `master` triggers `.github/workflows/build.yml`. It runs `test:tz`, then `package:chrome`, overwrites `dist/manifest.json`'s `version` with `2.0.<run_number>`, zips the result and publishes a GitHub Release. Because of that override, the `version` in `app/extension/manifest.json` and in `package.json` is not the shipped version.

## Architecture

**Entry (`app/src/index.tsx`)**: appends a `#root-chrome-ext` div to Garmin's `document.body` and renders `GarminApiProvider > AppProvider > LoadingProvider > { App, SchedulerSpeedDial }`.

**Navigation**: there is no router. `AppProvider` holds `{ isOpen, app: Apps }`. `SchedulerSpeedDial` (a floating MUI SpeedDial on the Garmin page) calls `openApp(...)`, and `App` switches on `Apps` to mount one feature subtree with its own providers:
- `Apps.Workouts`: `WorkoutsManagementProvider` (which wraps `WorkoutsProvider`) around `WorkoutsList`, `WorkoutScheduler` and `WorkoutImporter`. Inside it, `WorkoutsManagementContext.activeScreen` (`WorkoutScreen` enum) chooses which of these three is visible.
- `Apps.DeleteScheduled`: `ScheduleProvider` around `ScheduledDeleteApp`, which has its own nested `scheduledDeleteProvider`.

Feature providers are mounted only while their app is open, so their state resets each time it is opened.

**Garmin API access (`providers/garminApi`)**: all HTTP goes through `GarminApiContext.actions` (`get`, `post`, `remove`, `wait`). The provider calls `https://connect.garmin.com/gc-api` with the logged-in user's session cookies and sends the CSRF token it reads from Garmin's `<meta name="csrf-token">` as a `connect-csrf-token` header. No auth token is handled. Endpoints in use: `/workout-service/workouts`, `/workout-service/workout/{id}`, `/workout-service/schedule/{workoutId}` (POST to schedule, DELETE `/schedule/{scheduleId}` to unschedule), `/calendar-service/year/{y}/month/{m}`, `/activitylist-service/...`. These are undocumented Garmin endpoints and may change without notice.

**Treadmill conversion (`components/workoutTreadmill`)**: converts a workout's distance steps that have a pace range into time steps (pace = range midpoint rounded to 5 s/km), shows an editable review screen (`WorkoutScreen.Treadmill`), and saves a copy through `createWorkoutPayload` + `importWorkout`. All logic is pure and tested in `workoutTreadmill.utils.ts` and `workoutTreadmill.math.ts`, using fixtures built from real Garmin exports; Garmin JSON constants are in `workoutTreadmill.garmin.ts`. Overwriting the original workout (stage 2) isn't built yet: it needs Garmin's update request recorded first. Design and plan are in `docs/superpowers/`. `data/` (git-ignored) holds raw exports with personal data; never commit it.

**Local dev mocks**: `GarminApiContext.state.isLocalHost` is true on `http://localhost:*`. `WorkoutsProvider.get` and `ActivitiesProvider.get` then return `*.mock.ts` data after a 3 s delay. Other calls, including all of `ScheduleProvider` and every write, still hit the real API and fail on localhost.

**Recurrence and dates (important)**: scheduling builds an `rrule` `RRule` in `WorkoutsProvider` state, calls `rrule.all()` and POSTs once per date. rrule uses "floating" dates stored as UTC midnight. Use `convertToUTCDate` when a local date goes into rrule and `convertFromUTCDate` when one comes out (both in `providers/workouts/workouts.utils.ts`), then format with `getDateFormat` (`YYYY-MM-DD` from local getters). Calendar `YYYY-MM-DD` strings from Garmin must be parsed as local dates (see `ScheduleProvider.getAll`), never with `new Date(string)`. Commit `6087531` fixed an off-by-one-day bug west of UTC caused by mixing these up.

## Conventions

- **Context + provider pattern**: each provider or component folder has `x.context.ts`, `x.provider.tsx`, `x.types.ts` and an `index.ts` barrel that re-exports everything. Context values are shaped `{ state, actions }`. Files inside a folder import siblings from `"."`.
- **Components**: one folder per component with `x.tsx`, `x.types.ts` (with `IXProps`), `x.module.scss` and an `index.ts` barrel. Folder and file names are camelCase, components are PascalCase.
- `scaffoldingTemplates/` contains `vsc-base` templates for the `alfnielsen.vsc-scaffolding` VS Code extension (recommended in `.vscode/extensions.json`), which generate the component, provider and service folders described above.
- Styling: MUI components plus SCSS modules. Because the UI is injected into Garmin's page, global styles can leak in both directions. Keep styles scoped.
- ESLint: `standard` + `@typescript-eslint/recommended-requiring-type-checking` + react and react-hooks rules, with semicolons required. There is no path alias: use relative imports.
