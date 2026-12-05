import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { projectRoot, run } from './environment.mjs';

const execute = promisify(execFile);
let device;
let startedHere = false;
try {
  if (process.platform !== 'darwin') throw new Error('An iOS simulator smoke check requires macOS and Xcode');
  const app = resolve(projectRoot, 'ios/build/simulator/Build/Products/Debug-iphonesimulator/App.app');
  await access(app);
  const { stdout } = await execute('xcrun', ['simctl', 'list', 'devices', 'available', '--json']);
  const devices = Object.entries(JSON.parse(stdout).devices)
    .filter(([runtime]) => runtime.includes('iOS'))
    .flatMap(([, entries]) => entries)
    .filter(entry => entry.isAvailable && entry.name.startsWith('iPhone'));
  device = devices.find(entry => entry.state === 'Booted') ?? devices[0];
  if (!device) throw new Error('No available iPhone simulator runtime; install it in Xcode first');
  if (device.state !== 'Booted') {
    await run('xcrun', ['simctl', 'boot', device.udid]);
    startedHere = true;
  }
  await run('xcrun', ['simctl', 'bootstatus', device.udid, '-b']);
  await run('xcrun', ['simctl', 'install', device.udid, app]);
  await run('xcrun', ['simctl', 'launch', '--terminate-running-process', device.udid, 'app.caloritracker.lab']);
  await setTimeout(5000);
  const artifacts = resolve(projectRoot, 'mobile-artifacts');
  await mkdir(artifacts, { recursive: true });
  await run('xcrun', ['simctl', 'io', device.udid, 'screenshot', resolve(artifacts, 'ios-launch.png')]);
  await writeFile(resolve(artifacts, 'ios-launch.json'), JSON.stringify({
    installed: true, launched: true, device: device.name,
    note: 'Native process launched. Inspect the screenshot. Login and backend behavior are not tested.',
  }, null, 2) + '\n');
  console.info('Simulator installation and launch recorded; authentication still needs the local lab.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'iOS simulator smoke check failed');
  process.exitCode = 1;
} finally {
  if (device && startedHere) await run('xcrun', ['simctl', 'shutdown', device.udid]).catch(() => {});
}
