import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { readdirSync } from 'node:fs'

// Include nested artwork layers, but never directories or source metadata in the image preload list.
const imageFiles = (dir = 'public/img', prefix = 'img') => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = `${dir}/${entry.name}`, src = `${prefix}/${entry.name}`
  return entry.isDirectory() ? imageFiles(path, src) : entry.isFile() && /\.(avif|gif|jpe?g|png|svg|webp)$/i.test(entry.name) ? [src] : []
})
// virtual:images → every image in public/img, so the loading screen preloads exactly the images the game ships
const images = {
  name: 'images',
  resolveId: (id) => (id === 'virtual:images' ? '\0virtual:images' : null),
  // added or taken away while it's being served: the list's made again
  configureServer: ({ watcher, moduleGraph }) => { for (const e of ['add', 'unlink']) watcher.on(e, (f) => { const m = /public[\\/]img[\\/]/.test(f) && moduleGraph.getModuleById('\0virtual:images'); if (m) moduleGraph.invalidateModule(m) }) },
  load: (id) => (id === '\0virtual:images' ? `export default ${JSON.stringify(imageFiles())}` : null),
}

// base './' so the build works from any Stake CDN path
export default defineConfig({ base: './', plugins: [svelte(), images] })
