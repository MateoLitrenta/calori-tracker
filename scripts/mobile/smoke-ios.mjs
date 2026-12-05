import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { projectRoot, run } from './environment.mjs';

const execute = promisify(execFile);
const artifacts = resolve(projectRoot, 'mobile-artifacts');
let device;
let startedHere = false;
let phase = 'prepare';
let installed = false;
let launched = false;

async function simctl(nextPhase, args, timeout = 120_000) {
  phase = nextPhase;
  console.info(`iOS simulator: ${phase}`);
  await run('xcrun', ['simctl', ...args], { timeout });
}

try {
  if (process.platform !== 'darwin') throw new Error('An iOS simulator smoke check requires macOS and Xcode');
  await mkdir(artifacts, { recursive: true });
  const app = resolve(projectRoot, 'ios/build/simulator/Build/Products/Debug-iphonesimulator/App.app');
  await access(app);
  phase = 'list devices';
  console.info(`iOS simulator: ${phase}`);
  const { stdout } = await execute('xcrun', ['simctl', 'list', 'devices', 'available', '--json'], { timeout: 30_000 });
  const devices = Object.entries(JSON.parse(stdout).devices)
    .filter(([runtime]) => runtime.includes('iOS'))
    .flatMap(([, entries]) => entries)
    .filter(entry => entry.isAvailable && entry.name.startsWith('iPhone'));
  device = devices.find(entry => entry.state === 'Booted') ?? devices[0];
  if (!device) throw new Error('No available iPhone simulator runtime; install it in Xcode first');
  if (device.state !== 'Booted') {
    startedHere = true;
    await simctl('boot', ['boot', device.udid]);
  }
  // A fresh hosted simulator took almost five minutes migrating system data.
  await simctl('wait for boot', ['bootstatus', device.udid, '-b'], 480_000);
  await simctl('install app', ['install', device.udid, app]);
  installed = true;
  await simctl('launch app', ['launch', '--terminate-running-process', device.udid, 'app.caloritracker.lab']);
  launched = true;
  await setTimeout(5000);
  await simctl('capture screenshot', ['io', device.udid, 'screenshot', resolve(artifacts, 'ios-launch.png')]);
  await writeFile(resolve(artifacts, 'ios-launch.json'), JSON.stringify({
    installed, launched, device: device.name,
    note: 'Native process launched. Inspect the screenshot. Login and backend behavior are not tested.',
  }, null, 2) + '\n');
  console.info('Simulator installation and launch recorded; authentication still needs the local lab.');
} catch (error) {
  const message = error instanceof Error ? error.message : 'iOS simulator smoke check failed';
  console.error(`iOS simulator failed during ${phase}: ${message}`);
  await mkdir(artifacts, { recursive: true });
  await writeFile(resolve(artifacts, 'ios-launch.json'), JSON.stringify({
    installed, launched, device: device?.name, failedPhase: phase, error: message,
    note: 'Simulator smoke check incomplete. Compilation is separate; login and backend are not tested.',
  }, null, 2) + '\n');
  process.exitCode = 1;
} finally {
  if (device && startedHere) await run('xcrun', ['simctl', 'shutdown', device.udid], { timeout: 15_000 }).catch(() => {});
}
