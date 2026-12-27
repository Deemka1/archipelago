import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: '/archipelago/',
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
