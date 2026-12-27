import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative asset paths work on both GitHub Pages subpaths and Cloudflare Pages root.
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
  server: {
    host: '0.0.0.0',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
