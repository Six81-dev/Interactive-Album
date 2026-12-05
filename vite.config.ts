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
    // three.js changes far less often than the app: give it its own file so
    // returning visitors keep it cached across updates.
    rolldownOptions: {
      output: {
        advancedChunks: { groups: [{ name: 'three', test: /node_modules[\\/]three/ }] },
      },
    },
  },
})
