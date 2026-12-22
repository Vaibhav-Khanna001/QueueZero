import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // A zone with daylight-saving time, so the DST cases mean something on any machine or CI.
    env: { TZ: 'Europe/London' },
  },
})
