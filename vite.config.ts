/// <reference types="vite/client" />
import react from '@vitejs/plugin-react'
import { randomUUID } from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build, defineConfig, loadEnv, type Plugin } from 'vite'
import { localizeLandingHtml } from './build/landingHtml.ts'
import type { Language } from './src/i18n/language.ts'
import { validateMobileEnvironment } from './src/lib/mobileEnvironment.ts'

const commit = process.env.VERCEL_GIT_COMMIT_SHA ?? ''
const previewCommit = process.env.VERCEL_ENV === 'preview' && /^[a-f0-9]{40}$/.test(commit) ? commit : ''

if (previewCommit) console.info('Calori Preview · ' + previewCommit)

function landingStartup(define: Record<string, string>): Plugin {
  return {
    name: 'calori-landing-startup',
    apply: 'build',
    async transformIndexHtml(html) {
      const renderer = await build({
        configFile: false,
        define,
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

export default defineConfig(({ mode }) => {
  const environment = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  const mobile = mode === 'mobile'
  if (mobile) validateMobileEnvironment(environment)
  else if (environment.VITE_CALORI_MOBILE === 'true') {
    throw new Error('Use npm run mobile:build for the Calori laboratory bundle')
  }

  const localCommercialReview = !environment.VERCEL && !environment.VERCEL_ENV
    && environment.VITE_CALORI_COMMERCIAL_REFERENCE === 'true'
  const define = {
    __CALORI_PREVIEW_COMMIT__: JSON.stringify(previewCommit),
    __CALORI_REFERENCE_PRICING__: JSON.stringify(!mobile && (Boolean(previewCommit) || localCommercialReview)),
  }

  return {
    define,
    build: { outDir: mobile ? 'dist-mobile' : 'dist' },
    plugins: [
      react(),
      { name: 'calori-document-language', transformIndexHtml: localizeLandingHtml },
      mobile ? {
        name: 'calori-mobile-startup',
        transformIndexHtml(html) {
          // Native sessions enter login/app directly, including before React mounts.
          return html.replace(/let showPublicStartup = [^\n]+;/, 'let showPublicStartup = false;')
            .replace('<html ', '<html data-calori-native ')
            .replace('width=device-width, initial-scale=1.0', 'width=device-width, initial-scale=1.0, viewport-fit=cover')
            .replace(/<title>[^<]*<\/title>/, '<title>Calori Lab</title>')
        },
      } : landingStartup(define),
    ],
  }
})
