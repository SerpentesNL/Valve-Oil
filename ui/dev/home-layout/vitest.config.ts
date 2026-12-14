import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { environment: 'node', include: ['dev/home-layout/layout.test.ts'] },
})
