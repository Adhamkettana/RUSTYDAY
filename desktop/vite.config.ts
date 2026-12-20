import { defineConfig } from 'vite'
import tailwind from '@tailwindcss/vite'
export default defineConfig({
  base: './',
  plugins: [tailwind()],
  build: { target: 'es2021', chunkSizeWarningLimit: 800 },
})
