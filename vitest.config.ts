import { defineConfig } from 'vitest/config'
import pkg from './package.json' with { type: 'json' }
import { entries } from './scripts/aliases'

import type { ViteUserConfig } from 'vitest/config'

export default defineConfig({
  define: {
    __DEV__: true,
    __TEST__: true,
    __VERSION__: JSON.stringify(pkg.version),
    __BROWSER__: false,
    __GLOBAL__: false,
    __RUNTIME__: false,
    __BUNDLE_FILENAME__: JSON.stringify('test.bundle.js'),
    __ESM_BUNDLER__: true,
    __ESM_BROWSER__: false,
    __NODE_JS__: true,
    __LITE__: false,
    __FEATURE_FULL_INSTALL__: true,
    __FEATURE_DROP_MESSAGE_COMPILER__: false
  },
  resolve: {
    alias: entries
  },
  oxc: {
    // tsconfig.json has `jsx: preserve` for the type checks. Vite 8 follows it and keeps the JSX of
    // the `.tsx` type tests, which Vitest then cannot parse when it collects the tests.
    jsx: { runtime: 'automatic', importSource: 'vue' }
  },
  test: {
    globals: true,
    // disable threads on GH actions to speed it up
    pool: process.env.GITHUB_ACTIONS ? undefined : 'threads'
  }
}) as ViteUserConfig
