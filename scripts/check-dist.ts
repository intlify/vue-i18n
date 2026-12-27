//
// Checks the built packages, after `pnpm build --all -t`:
//
// - the production builds (`*.prod.js` and `*.prod.cjs`) have no HMR hook of development
//   (`__VUE_I18N_HMR_RUNTIME__`)
// - the errors of vue-i18n and petite-vue-i18n have a text in development, and a link to the
//   page that explains them in production
//

import { spawnSync } from 'node:child_process'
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

// the builds that Node.js loads, and the bundler builds that applications for browsers have
const ERROR_BUILDS: [
  target: string,
  type: 'module' | 'commonjs',
  specifier: string
][] = ['vue-i18n', 'petite-vue-i18n'].flatMap(target => [
  [target, 'module', target],
  [target, 'module', `${target}/dist/${target}.mjs`],
  [target, 'commonjs', target]
])

// prints the messages of the errors of vue-i18n-core, core-base and the message compiler
function errorModule(type: 'module' | 'commonjs', specifier: string): string {
  return `
${
  type === 'module'
    ? `import { createI18n, useI18n } from '${specifier}'`
    : `const { createI18n, useI18n } = require('${specifier}')`
}

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en: { mail: 'a@b.com' } } })
const runs = [() => useI18n(), () => i18n.global.t(undefined), () => i18n.global.t('mail')]
const messages = runs.map(run => {
  try {
    return run()
  } catch (error) {
    // without the code frame of the message
    return error.message.split('\\n')[0]
  }
})
console.log(JSON.stringify(messages, null, 2))
`
}

async function checkErrorMessages(): Promise<{
  count: number
  errors: string[]
}> {
  const { version } = JSON.parse(
    await fs.readFile(path.resolve(process.cwd(), 'package.json'), 'utf8')
  )
  // `ERROR_REFERENCE` in `core-base/src/errors.ts`
  const reference = `https://vue-i18n.intlify.dev/guide/extra/errors#v${version.split('.')[0]}-`
  const expected = {
    development: [
      'Must be called at the top of a `setup` function',
      'Invalid arguments',
      'Message compilation error: Invalid linked format'
    ],
    production: [
      `${reference}26`,
      `${reference}17`,
      `${reference}10 (en: mail)`
    ]
  }

  const errors: string[] = []
  let count = 0
  for (const [target, type, specifier] of ERROR_BUILDS) {
    for (const [env, messages] of Object.entries(expected)) {
      count++
      // the package loads itself by its name
      const { stdout, stderr } = spawnSync(
        process.execPath,
        [`--input-type=${type}`, '--eval', errorModule(type, specifier)],
        {
          cwd: path.resolve(packagesDir, target),
          env: { ...process.env, NODE_ENV: env },
          encoding: 'utf8'
        }
      )
      const output = stdout.trim()
      if (output !== JSON.stringify(messages, null, 2)) {
        errors.push(
          `${specifier} (${type}): the errors with NODE_ENV=${env} have the messages ` +
            `${output || stderr.trim()}, not ${JSON.stringify(messages, null, 2)}`
        )
      }
    }
  }
  return { count, errors }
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

  const messages = await checkErrorMessages()
  errors.push(...messages.errors)

  if (errors.length) {
    for (const error of errors) {
      console.error(pc.red(error))
    }
    process.exit(1)
  }
  console.log(
    `${pc.green('✔')} ${count} production builds have no HMR hook of development, and the errors of ` +
      `${messages.count} runs have a text in development and a link in production`
  )
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
