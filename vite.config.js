import { readFileSync, writeFileSync } from 'node:fs'
import { build, defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// After the site is built, build the designer once more as a single HTML file that opens without internet.
function offlineCopy() {
  let out = 'dist'
  return {
    name: 'offline-copy',
    apply: 'build',
    configResolved(c) { out = c.build.outDir },
    async closeBundle() {
      const res = await build({
        configFile: false, logLevel: 'warn', publicDir: false, plugins: [react()],
        build: { write: false, cssCodeSplit: false, assetsInlineLimit: 1e8, chunkSizeWarningLimit: 1e5, rollupOptions: { input: 'src/offline-entry.jsx', output: { format: 'iife', codeSplitting: false } } },
      })
      const files = (Array.isArray(res) ? res[0] : res).output
      const logo = 'data:image/png;base64,' + readFileSync('public/blackchapel-logo.png').toString('base64')
      const icon = 'data:image/png;base64,' + readFileSync('public/favicon-32x32.png').toString('base64')
      const js = files.filter(f => f.type === 'chunk').map(f => f.code).join('\n').replaceAll('/blackchapel-logo.png', logo)
        .replace(/<\/(script)/gi, '<\\/$1').replaceAll('<!--', '<\\!--')
      const css = files.filter(f => f.fileName.endsWith('.css')).map(f => f.source).join('\n')
      writeFileSync(`${out}/ski-designer-offline.html`, `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Ski Designer (offline) | Black Chapel Studios</title><link rel="icon" href="${icon}"><style>${css}</style></head>
<body><div id="root"></div><script>${js}</script></body></html>`)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), offlineCopy()],
})
