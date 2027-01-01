// Shared setup for dev-chrome.mjs and check-treadmill.mjs.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  Browser,
  ChromeReleaseChannel,
  detectBrowserPlatform,
  getInstalledBrowsers,
  install,
  resolveBuildId
} from '@puppeteer/browsers';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIST = path.join(ROOT, 'dist');
/** Dedicated browser profile: keeps the Garmin sign-in between runs. Git-ignored; holds session cookies. */
export const PROFILE = path.join(ROOT, '.chrome-profile');
export const GARMIN_URL = 'https://connect.garmin.com/modern/workouts';
// Outside the repo: Chrome for Testing is ~150 MB and shared across checkouts.
const CACHE_DIR = path.join(os.homedir(), '.cache', 'd43-garmin-scheduler', 'chrome-for-testing');

/**
 * Path to a Chrome for Testing binary, downloading the current stable build on first use.
 * Regular Google Chrome ignores --load-extension since Chrome 137; Chrome for Testing still honours it.
 */
export const chromeForTesting = async () => {
  const installed = (await getInstalledBrowsers({ cacheDir: CACHE_DIR }))
    .filter((b) => b.browser === Browser.CHROME);
  if (installed.length > 0) {
    return installed.sort((a, b) => b.buildId.localeCompare(a.buildId, undefined, { numeric: true }))[0].executablePath;
  }
  const platform = detectBrowserPlatform();
  const buildId = await resolveBuildId(Browser.CHROME, platform, ChromeReleaseChannel.STABLE);
  console.log(`Downloading Chrome for Testing ${buildId} into ${CACHE_DIR} (one-time, ~150 MB)...`);
  const browser = await install({ browser: Browser.CHROME, buildId, cacheDir: CACHE_DIR });
  return browser.executablePath;
};

/** Runs a package.json script with the package manager that started us (pnpm 10 in this repo). */
export const runScript = (name) => {
  const execPath = process.env.npm_execpath;
  const [cmd, args] = execPath ? [process.execPath, [execPath, 'run', name]] : ['npm', ['run', name]];
  const result = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
};

export const ensureProfileDir = () => fs.mkdirSync(PROFILE, { recursive: true });
