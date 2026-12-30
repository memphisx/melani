import { build } from 'vite'
import vue from '@vitejs/plugin-vue'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('.', import.meta.url))
const result = await build({
  root,
  configFile: false,
  plugins: [vue()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    write: false,
    cssCodeSplit: false,
    lib: { name: 'Review', entry: 'main.js', formats: ['iife'] },
  },
})
const { output } = Array.isArray(result) ? result[0] : result
const css = output.find((x) => x.fileName.endsWith('.css')).source
const js = output
  .find((x) => x.type === 'chunk')
  .code.replaceAll('</script', '<\\/script')
writeFileSync(
  root + 'index.html',
  `<!doctype html>
<!-- Generated with node docs/design/build.mjs. See Prototype.vue and main.js. -->
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Melani · Design review</title>
<style>${css}</style><body><div id="app"></div><script>${js}</script></body></html>
`,
)
