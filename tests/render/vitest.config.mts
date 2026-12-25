import { defineConfig } from 'vitest/config'

/** Browser checks of the drawing. Run with: npx vitest run --config tests/render/vitest.config.mts */
export default defineConfig({
  test: { include: ['tests/render/*.e2e.mts'], fileParallelism: false, testTimeout: 60_000, hookTimeout: 60_000 },
})
