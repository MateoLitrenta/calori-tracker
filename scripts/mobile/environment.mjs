import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { loadEnv } from 'vite';
import { validateMobileEnvironment } from '../../src/lib/mobileEnvironment.ts';

export const projectRoot = fileURLToPath(new URL('../../', import.meta.url));

export function mobileEnvironment() {
  const values = { ...loadEnv('mobile', projectRoot, ''), ...process.env };
  const configuration = validateMobileEnvironment(values);
  return { values, configuration };
}

export async function run(command, args, options = {}) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: projectRoot, stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} failed (${signal ?? code})`));
    });
  });
}

export async function runNode(relativeFile, args = [], options = {}) {
  await run(process.execPath, [fileURLToPath(new URL(`../../${relativeFile}`, import.meta.url)), ...args], options);
}
