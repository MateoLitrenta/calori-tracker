import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { paths } from '../../beta-api/handler.ts';
import { authLinkPaths } from '../../beta-api/authLinks.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const prepareLinks = args.length === 1 && args[0] === '--prepare-auth-links';
const withAndroidLinks = args[0] === '--with-android-auth-links';
const apiArgs = withAndroidLinks ? args.slice(1) : args;
const file = apiArgs.length === 2 && apiArgs[0] === '--service-fingerprint-file' ? apiArgs[1] : undefined;
if (args.length && !prepareLinks && !file) {
  throw new Error('Usá --prepare-auth-links para revisión local o [--with-android-auth-links] --service-fingerprint-file <archivo> para la API.');
}
const includeLinks = prepareLinks || withAndroidLinks;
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
    __CALORI_BETA_AUTH_LINKS__: JSON.stringify(includeLinks),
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
for (const path of includeLinks ? [...paths, ...authLinkPaths] : paths) {
  const fn = join(output, 'functions', path.slice(1) + '.func');
  await mkdir(fn, { recursive: true });
  await writeFile(join(fn, 'index.mjs'), bundle);
  await writeFile(join(fn, '.vc-config.json'), JSON.stringify({ runtime: 'nodejs24.x', handler: 'index.mjs', launcherType: 'Nodejs' }));
}
console.log((prepareLinks ? 'Sólo revisión local: ' : 'Directorio de publicación independiente: ') + staging);
if (!fingerprint) console.log('Paquete de comprobación: la API permanece inactiva (503).');
