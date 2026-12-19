/// <reference types="vite/client" />
import react from '@vitejs/plugin-react'
import { randomUUID } from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build, defineConfig, loadEnv, type Plugin, type UserConfig } from 'vite'
import { localizeLandingHtml } from './build/landingHtml.ts'
import type { Language } from './src/i18n/language.ts'
import { validateMobileEnvironment, type MobileEnvironment } from './src/lib/mobileEnvironment.ts'
import { distributionContract, distributionProfiles, readDistributionConfiguration } from './build/mobileDistribution.ts'

const commit = process.env.VERCEL_GIT_COMMIT_SHA ?? ''
const previewCommit = process.env.VERCEL_ENV === 'preview' && /^[a-f0-9]{40}$/.test(commit) ? commit : ''

if (previewCommit) console.info('Calori Preview · ' + previewCommit)

function landingStartup(): Plugin {
  return {
    name: 'calori-landing-startup',
    apply: 'build',
    async transformIndexHtml(html) {
      const renderer = await build({
        configFile: false,
        logLevel: 'error',
        plugins: [react()],
        build: { ssr: 'src/components/LandingStartup.tsx', minify: false, write: false },
      })
      if (!('output' in renderer)) throw new Error('Expected a single landing renderer bundle')
      const entry = renderer.output.find(chunk => chunk.type === 'chunk' && chunk.isEntry)
      if (!entry || entry.type !== 'chunk') throw new Error('Missing the landing renderer entry')

      // Keep the generated module next to node_modules for its React imports.
      const temporaryDirectory = resolve('node_modules', '.vite-temp')
      await mkdir(temporaryDirectory, { recursive: true })
      const modulePath = resolve(temporaryDirectory, `landing-${randomUUID()}.mjs`)
      await writeFile(modulePath, entry.code)
      try {
        const { renderLandingStartup } = await import(pathToFileURL(modulePath).href) as {
          renderLandingStartup: (language: Language) => string;
        }
        const templates = (['es', 'en'] as const).map(language =>
          '<template id="landing-' + language + '">' + renderLandingStartup(language) + '</template>',
        )
        return html.replace('<!-- landing-startup -->', () => templates.join('\n'))
      } finally {
        await unlink(modulePath)
      }
    },
  }
}

export function mobileViteConfig(configuration: MobileEnvironment): UserConfig {
  const { channel } = configuration
  const profile = channel === 'lab' ? { name: 'Calori Lab', outDir: 'dist-mobile' } : distributionProfiles[channel]
  const contract = channel === 'lab' ? null : distributionContract({ ...configuration, channel })

  return {
    // Mobile bundles expose only the validated public configuration, never VITE_* from dotenv or the shell.
    envDir: false,
    envPrefix: [],
    define: {
      __CALORI_PREVIEW_COMMIT__: JSON.stringify(''),
      __CALORI_MOBILE_CONFIG__: JSON.stringify(configuration),
      'import.meta.env.VITE_CALORI_MOBILE': JSON.stringify('true'),
    },
    build: { outDir: profile.outDir },
    plugins: [
      react(),
      { name: 'calori-document-language', transformIndexHtml: localizeLandingHtml },
      {
        name: 'calori-mobile-startup',
        transformIndexHtml(html) {
          // Native sessions enter login/app directly, including before React mounts.
          // Native beta does not need marketing metadata pointing at the public website.
          const entryHtml = channel === 'beta'
            ? html.replace(/^[ \t]*<(?:link rel="canonical"|meta (?:property="og:|name="twitter:))[^>]*>\r?\n/gm, '')
            : html
          return entryHtml.replace(/let showPublicStartup = [^\n]+;/, 'let showPublicStartup = false;')
            .replace('<html ', '<html data-calori-native ')
            .replace('width=device-width, initial-scale=1.0', 'width=device-width, initial-scale=1.0, viewport-fit=cover')
            .replace(/<title>[^<]*<\/title>/, '<title>' + profile.name + '</title>')
        },
        generateBundle() {
          if (contract) this.emitFile({
            type: 'asset', fileName: 'calori-distribution.json', source: JSON.stringify(contract, null, 2) + '\n',
          })
        },
      },
    ],
  }
}

export default defineConfig(({ mode }) => {
  if (process.env.VERCEL_GIT_COMMIT_REF === 'codex/calori-v1-private-preview' ||
      process.env.VERCEL_PROJECT_ID === 'prj_zJDyfpoyupLcZbwVjqcVjxSHra5g' ||
      (mode === 'int2' && !process.env.INT2_ORIGIN)) {
    throw Error('INT.2 requires the isolated offline packager')
  }
  if (mode === 'mobile-beta' || mode === 'mobile-production') {
    return mobileViteConfig(readDistributionConfiguration(mode === 'mobile-beta' ? 'beta' : 'production', process.cwd()))
  }
  const environment = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  if (mode === 'mobile') return mobileViteConfig(validateMobileEnvironment(environment))
  if (environment.VITE_CALORI_MOBILE === 'true') {
    throw new Error('Use npm run mobile:build for the Calori laboratory bundle')
  }
  return {
    define: { __CALORI_PREVIEW_COMMIT__: JSON.stringify(previewCommit) },
    build: { outDir: 'dist' },
    plugins: [react(), { name: 'calori-document-language', transformIndexHtml: localizeLandingHtml }, landingStartup()],
  }
})
