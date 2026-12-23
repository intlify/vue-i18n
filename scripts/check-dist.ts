//
// Checks the built packages, after `pnpm build --all -t`:
//
// - the production builds (`*.prod.js` and `*.prod.cjs`) have no HMR hook of development
//   (`__VUE_I18N_HMR_RUNTIME__`)
//

import { promises as fs } from 'node:fs'
import path from 'node:path'
import pc from 'picocolors'
import { targets as allTargets, checkSizeDistFiles } from './utils'

const packagesDir = path.resolve(process.cwd(), 'packages')

// the hook that replaces locale messages for HMR is in `__DEV__` branches only (`vue-i18n-core/src/hmr.ts`)
const HMR_RUNTIME_KEY = '__VUE_I18N_HMR_RUNTIME__'

// the packages that have the hook in the development builds
const HMR_TARGETS = ['vue-i18n', 'petite-vue-i18n']

function hasHmrRuntime(target: string, file: string): Promise<boolean> {
  return fs
    .readFile(path.resolve(packagesDir, target, 'dist', file), 'utf8')
    .then(source => source.includes(HMR_RUNTIME_KEY))
}

async function main(): Promise<void> {
  const errors: string[] = []
  let count = 0
  for (const target of await allTargets()) {
    const files = await checkSizeDistFiles(path.resolve(packagesDir, target))
    if (!files.length) {
      errors.push(`packages/${target}/dist: has no production builds`)
    }
    for (const file of files) {
      count++
      if (await hasHmrRuntime(target, file)) {
        errors.push(
          `packages/${target}/dist/${file}: has the HMR hook of development (\`${HMR_RUNTIME_KEY}\`)`
        )
      }
    }
  }
  // the name of the hook is right, only if the development builds have it
  for (const target of HMR_TARGETS) {
    const file = `${target}.esm-browser.js`
    if (!(await hasHmrRuntime(target, file))) {
      errors.push(
        `packages/${target}/dist/${file}: does not have the HMR hook (\`${HMR_RUNTIME_KEY}\`)`
      )
    }
  }

  if (errors.length) {
    for (const error of errors) {
      console.error(pc.red(error))
    }
    process.exit(1)
  }
  console.log(
    `${pc.green('✔')} ${count} production builds have no HMR hook of development`
  )
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
