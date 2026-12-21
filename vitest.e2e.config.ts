import config from './vitest.config'

import type { ViteUserConfig } from 'vitest/config'

export default {
  ...config,
  test: {
    ...config.test,
    setupFiles: ['./scripts/vitest.setup.ts'],
    globalSetup: ['./scripts/vitest.globalSetup.ts'],
    include: ['./e2e/**/*.spec.ts'],
    // Each spec file launches a browser in `beforeAll` of scripts/vitest.setup.ts.
    // On Windows runners, the first files launch it at the same time, and it can
    // take longer than the default 10 seconds.
    hookTimeout: 30_000
  }
} as ViteUserConfig
