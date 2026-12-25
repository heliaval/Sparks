import { defineConfig } from 'vitest/config'

/** Browser checks of finding players. Run with: npx vitest run --config tests/vision/vitest.config.mts */
export default defineConfig({
  test: { include: ['tests/vision/**/*.e2e.mts'], fileParallelism: false, testTimeout: 90_000, hookTimeout: 60_000 },
})
