import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  root: 'src/web',
  plugins: [react()],
  build: { outDir: '../../dist/web', emptyOutDir: true },
  // `npx vite` for work on the interface, with `npm start` running beside it.
  server: { proxy: { '/api': 'http://localhost:3000' } },
})
