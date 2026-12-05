import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The site is served from https://six81-dev.github.io/Interactive-Album/
// Files in content/ (album.json, audio, art, lyrics) are served as-is from the site root.
export default defineConfig({
  base: '/Interactive-Album/',
  publicDir: 'content',
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
})
