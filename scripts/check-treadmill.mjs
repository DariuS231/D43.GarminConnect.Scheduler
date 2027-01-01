// pnpm run check:treadmill [--workout "<name>"] [--delete-copy] [--dry-run]
//
// End-to-end check of the treadmill conversion against the real Garmin Connect, in the dev:chrome profile:
// builds the extension, opens the workout's treadmill screen, saves a copy, then reads the copy and the
// original back through Garmin's API and compares them. Creates a real workout in your account (kept
// unless --delete-copy; --dry-run stops before saving). Sign in once with `pnpm run dev:chrome` first, and close that window before running.
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { DIST, GARMIN_URL, PROFILE, chromeForTesting, ensureProfileDir, runScript } from './chrome.mjs';
import { compareTreadmillCopy, convertibleStepCount, parseTime } from './treadmillCheck.lib.mjs';

const { values: options } = parseArgs({
  options: {
    workout: { type: 'string', default: 'Tzn-Z2 + Tempo' },
    'delete-copy': { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false }
  }
});
const name = options.workout;
const copyName = `${name} (Treadmill)`;
const LIST = '/workout-service/workouts?start=1&limit=9999&myWorkoutsOnly=true&sharedWorkoutsOnly=false';

const fail = (message) => {
  console.error(`\n✗ ${message}`);
  process.exitCode = 1;
};

/** Calls Garmin's API from the page, the same way the extension does (session cookies + CSRF header). */
const api = (page, method, url) => page.evaluate(async ({ method, url }) => {
  const token = document.querySelector("meta[name='csrf-token']")?.getAttribute('content');
  const resp = await fetch(`https://connect.garmin.com/gc-api${url}`, {
    method,
    headers: { accept: 'application/json, text/plain, */*', 'connect-csrf-token': token }
  });
  if (!resp.ok) throw new Error(`${method} ${url} → HTTP ${resp.status}`);
  const text = await resp.text();
  return text ? JSON.parse(text) : null;
}, { method, url });

runScript('package:chrome');
const executablePath = await chromeForTesting();
ensureProfileDir();

let context;
try {
  context = await chromium.launchPersistentContext(PROFILE, {
    executablePath,
    headless: false,
    viewport: null,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`]
  });
} catch (error) {
  fail(`Couldn't open Chrome with the dev profile. Is a dev:chrome window still open? (${error.message.split('\n')[0]})`);
  process.exit();
}

try {
  check: { // eslint-disable-line no-labels
  const page = context.pages()[0] ?? await context.newPage();
  await page.goto(GARMIN_URL);
  const signedIn = await page.waitForSelector("meta[name='csrf-token']", { state: 'attached', timeout: 30000 })
    .then(() => true, () => false);
  if (!signedIn) {
    throw new Error('Not signed in to Garmin Connect. Run `pnpm run dev:chrome`, sign in, close it, and retry.');
  }

  const listed = await api(page, 'GET', LIST);
  const matches = listed.filter((w) => w.workoutName === name);
  if (matches.length === 0) throw new Error(`No workout named "${name}" in your account.`);
  const originalId = Math.max(...matches.map((w) => w.workoutId));
  const existingIds = new Set(listed.map((w) => w.workoutId));
  const originalBefore = await api(page, 'GET', `/workout-service/workout/${originalId}`);
  console.log(`Original: "${name}" (${originalId}), ${convertibleStepCount(originalBefore)} steps to convert.`);

  // Drive the extension's UI as a user would.
  await page.getByRole('button', { name: 'Garmin workouts manager' }).hover();
  await page.getByRole('menuitem', { name: 'Manage Workouts' }).click();
  // The workout's own row in the extension's dialog (Garmin's page behind it lists the same names):
  // the nearest list element around the exact name that holds a treadmill button.
  const dialog = page.getByRole('dialog');
  await dialog.getByText(name, { exact: true }).first()
    .locator('xpath=ancestor::li[.//button[@aria-label="Treadmill version"]][1]')
    .getByRole('button', { name: 'Treadmill version' })
    .click();
  await dialog.getByText(/Converted total/).waitFor({ timeout: 30000 });
  const times = await dialog.getByLabel('Time', { exact: true }).evaluateAll((inputs) => inputs.map((i) => i.value));
  console.log(`Review screen: ${times.length} converted steps (${times.join(', ')}), ` +
    `${(await dialog.getByText(/Converted total/).textContent()).trim()}.`);
  if (options['dry-run']) {
    console.log('\n✓ Dry run: the treadmill screen opened and converted the workout. Nothing was saved.');
    break check; // eslint-disable-line no-labels
  }
  await dialog.getByRole('button', { name: 'Save' }).click();
  await Promise.race([
    page.getByText(copyName, { exact: true }).first().waitFor({ timeout: 60000 }),
    dialog.getByText(/Couldn't save/).waitFor({ timeout: 60000 }).then(() => {
      throw new Error('The extension reported that saving failed.');
    })
  ]);

  // Read back what Garmin stored.
  const newCopies = (await api(page, 'GET', LIST))
    .filter((w) => w.workoutName === copyName && !existingIds.has(w.workoutId));
  if (newCopies.length !== 1) throw new Error(`Expected one new "${copyName}", found ${newCopies.length}.`);
  const copyId = newCopies[0].workoutId;
  const copy = await api(page, 'GET', `/workout-service/workout/${copyId}`);
  const originalAfter = await api(page, 'GET', `/workout-service/workout/${originalId}`);

  const problems = compareTreadmillCopy(originalBefore, copy, times.map(parseTime));
  if (JSON.stringify(originalAfter.workoutSegments) !== JSON.stringify(originalBefore.workoutSegments)) {
    problems.push('the original workout changed');
  }

  if (problems.length > 0) {
    fail(`The copy has ${problems.length} problem(s):\n  - ${problems.join('\n  - ')}`);
  } else {
    console.log(`\n✓ "${copyName}" matches: time steps with the review screen's durations, pace targets and ` +
      'notes kept, structure and other steps unchanged, original untouched.');
  }
  if (options['delete-copy']) {
    await api(page, 'DELETE', `/workout-service/workout/${copyId}`);
    console.log(`Deleted the copy (${copyId}).`);
  } else {
    console.log(`Copy: https://connect.garmin.com/modern/workout/${copyId}`);
  }
  }
} catch (error) {
  fail(error.message);
} finally {
  await context.close();
}
