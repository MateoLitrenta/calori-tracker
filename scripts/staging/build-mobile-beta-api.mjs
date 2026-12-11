import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { paths } from '../../beta-api/handler.ts';
import { authLinkPaths } from '../../beta-api/authLinks.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const [flag, file] = args;
const prepareLinks = args.length === 1 && flag === '--prepare-auth-links';
const apiWithFingerprint = args.length === 2 && flag === '--service-fingerprint-file' && file;
if (args.length && !prepareLinks && !apiWithFingerprint) {
  throw new Error('Usá --prepare-auth-links para revisión local o --service-fingerprint-file <archivo> para la API.');
}
const fingerprint = file ? (await readFile(resolve(file), 'utf8')).trim() : null;
if (fingerprint !== null && !/^[a-f0-9]{64}$/.test(fingerprint)) throw new Error('Huella SHA-256 inválida.');

const result = await build({
  configFile: false,
  root,
  envDir: false,
  envPrefix: [],
  publicDir: false,
  define: {
    __CALORI_BETA_SERVICE_HASH__: JSON.stringify(fingerprint),
    __CALORI_BETA_PREPARE_LINKS__: JSON.stringify(prepareLinks),
  },
  plugins: [{
    name: 'no-production-defaults-in-beta-artifact',
    enforce: 'pre',
    transform(_source, id) {
      if (id.replaceAll('\\', '/').endsWith('/src/lib/supabaseConfig.ts')) {
        return 'export const supabaseUrl = "https://unconfigured.invalid"; export const supabasePublishableKey = "unconfigured";';
      }
    },
  }],
  ssr: { noExternal: true },
  build: {
    ssr: 'beta-api/handler.ts', target: 'node24', write: false, copyPublicDir: false,
    rolldownOptions: { output: { codeSplitting: false, entryFileNames: 'index.mjs' } },
  },
});
if (Array.isArray(result) || !('output' in result) || result.output.length !== 1 || result.output[0].type !== 'chunk') {
  throw new Error('El artefacto debe contener un único módulo autocontenido.');
}
const bundle = result.output[0].code;
if (/ziclplqhbrpvcqjjqoau|sb_secret_[A-Za-z0-9_-]{10,}/.test(bundle)) {
  throw new Error('El artefacto contiene una configuración prohibida.');
}

const staging = await mkdtemp(join(tmpdir(), 'calori-beta-api-'));
const output = join(staging, '.vercel', 'output');
await mkdir(output, { recursive: true });
await writeFile(join(output, 'config.json'), JSON.stringify({ version: 3 }));
for (const path of prepareLinks ? [...paths, ...authLinkPaths] : paths) {
  const fn = join(output, 'functions', path.slice(1) + '.func');
  await mkdir(fn, { recursive: true });
  await writeFile(join(fn, 'index.mjs'), bundle);
  await writeFile(join(fn, '.vc-config.json'), JSON.stringify({ runtime: 'nodejs24.x', handler: 'index.mjs', launcherType: 'Nodejs' }));
}
console.log((prepareLinks ? 'Sólo revisión local: ' : 'Directorio de publicación independiente: ') + staging);
if (!fingerprint) console.log('Paquete de comprobación: la API permanece inactiva (503).');
