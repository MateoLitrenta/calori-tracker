import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { access, mkdir, open, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { projectRoot, run } from './environment.mjs';

const execute = promisify(execFile);
const deviceType = 'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro';

async function selectDevice(useDisposable) {
  if (!useDisposable) {
    const { stdout } = await execute('xcrun', ['simctl', 'list', 'devices', 'available', '--json'], { timeout: 30_000 });
    const devices = Object.entries(JSON.parse(stdout).devices)
      .filter(([runtime]) => runtime.includes('iOS'))
      .flatMap(([runtime, entries]) => entries.map(entry => ({ ...entry, runtime })))
      .filter(entry => entry.isAvailable && entry.name.startsWith('iPhone'));
    const existing = devices.find(entry => entry.state === 'Booted') ?? devices[0];
    if (!existing) throw new Error('No available iPhone simulator runtime; install it in Xcode first');
    return { ...existing, disposable: false };
  }

  const [inventory, sdk] = await Promise.all([
    execute('xcrun', ['simctl', 'list', 'runtimes', 'available', '--json'], { timeout: 30_000 }),
    execute('xcrun', ['--sdk', 'iphonesimulator', '--show-sdk-version'], { timeout: 30_000 }),
  ]);
  const versionFamily = version => version.split('.').slice(0, 2).join('.');
  const sdkFamily = versionFamily(sdk.stdout.trim());
  const runtimes = JSON.parse(inventory.stdout).runtimes
    .filter(runtime => runtime.isAvailable && runtime.platform === 'iOS'
      && runtime.supportedDeviceTypes?.some(type => type.identifier === deviceType));
  const preferred = runtimes.filter(runtime => versionFamily(runtime.version) === sdkFamily);
  const runtime = (preferred.length ? preferred : runtimes)
    .sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true })
      || a.identifier.localeCompare(b.identifier, 'en'))[0];
  if (!runtime) throw new Error('No available iOS Simulator runtime supports iPhone 17 Pro');

  const name = 'Calori CI · iPhone 17 Pro ' + process.pid;
  console.info('iOS simulator: create disposable device for iOS ' + runtime.version);
  const { stdout } = await execute('xcrun', ['simctl', 'create', name, deviceType, runtime.identifier], { timeout: 30_000 });
  const udid = stdout.trim();
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(udid)) {
    throw new Error('Simulator creation did not return a device identifier');
  }
  return { name, udid, runtime: runtime.identifier, state: 'Shutdown', disposable: true };
}

async function saveSimctlLog(args, path, timeout) {
  const log = await open(path, 'w');
  try {
    await run('xcrun', ['simctl', ...args], { timeout, stdio: ['ignore', log.fd, log.fd] });
  } finally {
    await log.close();
  }
}

export async function smokeIos({ appPath, bundleId, artifactsDirectory, forceDisposable = false }) {
  if (process.platform !== 'darwin') throw new Error('An iOS simulator smoke check requires macOS and Xcode');
  const useDisposable = forceDisposable || process.env.GITHUB_ACTIONS === 'true'
    || process.env.CALORI_IOS_DISPOSABLE_SIMULATOR === 'true';
  const phases = [];
  let device;
  let phase = 'prepare';
  let installed = false;
  let launched = false;

  async function simctl(nextPhase, args, timeout = 120_000) {
    phase = nextPhase;
    const started = performance.now();
    const filename = 'ios-' + nextPhase.replaceAll(' ', '-') + '.log';
    const path = resolve(artifactsDirectory, filename);
    console.info('iOS simulator: ' + phase);
    try {
      await saveSimctlLog(args, path, timeout);
      phases.push({ phase, status: 'success', elapsedMs: Math.round(performance.now() - started), log: filename });
    } catch (error) {
      phases.push({ phase, status: 'failure', elapsedMs: Math.round(performance.now() - started), log: filename });
      const recent = (await readFile(path, 'utf8').catch(() => '')).trimEnd().split('\n').slice(-12).join('\n');
      if (recent) console.error(recent);
      throw error;
    }
    return path;
  }

  try {
    if (!['app.caloritracker.lab', 'app.caloritracker.beta'].includes(bundleId)) {
      throw new Error('Unexpected Calori simulator bundle identifier');
    }
    await mkdir(artifactsDirectory, { recursive: true });
    await access(appPath);
    phase = 'select simulator';
    device = await selectDevice(useDisposable);
    console.info('iOS simulator: using ' + device.name + ' (' + device.runtime + ')');
    if (device.state !== 'Booted') await simctl('boot', ['boot', device.udid]);
    // Give a fresh simulator's first-boot data migration time to finish before installing.
    const bootTimeout = device.disposable ? 720_000 : 480_000;
    await simctl('wait for boot', ['bootstatus', device.udid, '-b'], bootTimeout);
    await simctl('install app', ['install', device.udid, appPath]);
    installed = true;

    const launchLog = await simctl('launch app', ['launch', '--terminate-running-process', device.udid, bundleId]);
    phase = 'confirm app process';
    const output = await readFile(launchLog, 'utf8');
    const pid = Number(output.match(new RegExp(`^${RegExp.escape(bundleId)}:\\s+([1-9]\\d*)\\s*$`, 'm'))?.[1]);
    if (!Number.isSafeInteger(pid)) throw new Error('Simulator launch did not return a process for ' + bundleId);
    await setTimeout(5000);
    // The simulator app runs as a host process. Signal 0 checks it without stopping it.
    process.kill(pid, 0);
    launched = true;
    await simctl('capture screenshot', ['io', device.udid, 'screenshot', resolve(artifactsDirectory, 'ios-launch.png')]);

    await writeFile(resolve(artifactsDirectory, 'ios-launch.json'), JSON.stringify({
      bundleId, installed, launched, device: device.name, runtime: device.runtime,
      disposable: Boolean(device.disposable), phases,
      note: 'Native process launched. Inspect the screenshot. Login and backend behavior are not tested.',
    }, null, 2) + '\n');
    console.info('Simulator installation and launch recorded for ' + bundleId + '.');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'iOS simulator smoke check failed';
    await mkdir(artifactsDirectory, { recursive: true });
    await writeFile(resolve(artifactsDirectory, 'ios-launch.json'), JSON.stringify({
      bundleId, installed, launched, device: device?.name, runtime: device?.runtime,
      disposable: Boolean(device?.disposable), failedPhase: phase, error: message, phases,
      note: 'Simulator smoke check incomplete. Compilation is separate; login and backend are not tested.',
    }, null, 2) + '\n');
    if (installed && device?.disposable) {
      // Limit system logs to this app on the synthetic device owned by the smoke check.
      await saveSimctlLog([
        'spawn', device.udid, 'log', 'show', '--last', '3m', '--style', 'compact',
        '--predicate', 'process == "App" OR eventMessage CONTAINS[c] "' + bundleId + '"',
      ], resolve(artifactsDirectory, 'ios-app-diagnostic.log'), 12_000).catch(() => {});
    }
    throw new Error('iOS simulator failed during ' + phase + ': ' + message, { cause: error });
  } finally {
    if (device?.disposable) {
      await run('xcrun', ['simctl', 'shutdown', device.udid], { timeout: 15_000 }).catch(() => {});
      await run('xcrun', ['simctl', 'delete', device.udid], { timeout: 15_000 })
        .catch(error => console.warn('Could not delete the disposable simulator: ' + error.message));
    }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    await smokeIos({
      appPath: resolve(projectRoot, 'ios/build/simulator/Build/Products/Debug-iphonesimulator/App.app'),
      bundleId: 'app.caloritracker.lab',
      artifactsDirectory: resolve(projectRoot, 'mobile-artifacts'),
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'iOS simulator smoke check failed');
    process.exitCode = 1;
  }
}
