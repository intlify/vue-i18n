import { configDefaults } from 'vitest/config'
import config from './vitest.config'

import type { ViteUserConfig } from 'vitest/config'

export default {
  ...config,
  test: {
    ...config.test,
    globalSetup: ['./scripts/vitest.unit.globalSetup.ts'],
    exclude: [...configDefaults.exclude, '**/e2e/**', '**/vapor.test.ts']
  }
} as ViteUserConfig
