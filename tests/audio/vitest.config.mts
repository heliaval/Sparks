import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['tests/audio/*.e2e.mts'], fileParallelism: false, testTimeout: 60_000, hookTimeout: 60_000 },
})
