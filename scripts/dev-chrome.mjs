// pnpm run dev:chrome — build the extension, open Chrome for Testing on Garmin Connect with it loaded,
// rebuild on source changes and reload the extension after each rebuild.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DIST, GARMIN_URL, PROFILE, ROOT, chromeForTesting, ensureProfileDir, runScript } from './chrome.mjs';

const bin = (name) => path.join(ROOT, 'node_modules', '.bin', name);

runScript('package:chrome');
const chromeBinary = await chromeForTesting();
ensureProfileDir();

const children = [
  spawn(bin('parcel'), ['watch', 'app/src/index.tsx', '--no-content-hash', '--no-source-maps', '--no-hmr'],
    { cwd: ROOT, stdio: 'inherit' }),
  spawn(bin('web-ext'), [
    'run',
    '--target', 'chromium',
    '--chromium-binary', chromeBinary,
    '--chromium-profile', PROFILE,
    '--keep-profile-changes',
    '--source-dir', DIST,
    '--start-url', GARMIN_URL,
    // Reload only when Parcel writes a new bundle, not on every file in dist/.
    '--watch-file', path.join(DIST, 'index.js'), path.join(DIST, 'index.css')
  ], { cwd: ROOT, stdio: 'inherit' })
];

const stop = () => {
  children.forEach((child) => child.kill('SIGTERM'));
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
children.forEach((child) => child.on('exit', (code) => {
  if (code !== null && code !== 0) {
    console.error(`${path.basename(child.spawnfile)} exited with code ${code}`);
  }
  stop();
}));

console.log(`\nSign in to Garmin in the window that opens (first run only; the profile is kept in ${PROFILE}).`);
console.log('Edits under app/src rebuild dist/ and reload the extension. Ctrl+C to stop.\n');
