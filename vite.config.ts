import react from '@vitejs/plugin-react'
import { randomUUID } from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build, defineConfig, type Plugin } from 'vite'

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
          renderLandingStartup: (tone: 'light' | 'dark') => string;
        }
        const templates = (['light', 'dark'] as const).map(tone =>
          '<template id="landing-' + tone + '">' + renderLandingStartup(tone) + '</template>',
        )
        return html.replace('<!-- landing-startup -->', () => templates.join('\n'))
      } finally {
        await unlink(modulePath)
      }
    },
  }
}

export default defineConfig({
  define: { __CALORI_PREVIEW_COMMIT__: JSON.stringify(previewCommit) },
  plugins: [react(), landingStartup()],
})
