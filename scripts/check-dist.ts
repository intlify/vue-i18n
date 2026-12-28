//
// Checks the built packages, after `pnpm build --all -t`:
//
// - the production builds (`*.prod.js` and `*.prod.cjs`) have no HMR hook of development
//   (`__VUE_I18N_HMR_RUNTIME__`)
// - `i18n.global` of vue-i18n and petite-vue-i18n has the same members in the type declarations as
//   on Node.js
// - the errors of vue-i18n and petite-vue-i18n have a text in development, and a link to the
//   page that explains them in production
//

import { spawnSync } from 'node:child_process'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import pc from 'picocolors'
import ts from 'typescript'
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

// the packages that have `createI18n()`
const I18N_TARGETS = ['vue-i18n', 'petite-vue-i18n']

// the members of `i18n.global` in the type declarations
function typedMembers(target: string): string[] | undefined {
  const declaration = path.resolve(packagesDir, target, `dist/${target}.d.ts`)
  const program = ts.createProgram([declaration], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: []
  })
  const checker = program.getTypeChecker()
  const source = program.getSourceFile(declaration)
  const moduleSymbol = source && checker.getSymbolAtLocation(source)
  const symbols = moduleSymbol ? checker.getExportsOfModule(moduleSymbol) : []
  const typeOf = (name: string): ts.Type | undefined => {
    const symbol = symbols.find(symbol => symbol.name === name)
    return symbol && checker.getDeclaredTypeOfSymbol(symbol)
  }
  const global = typeOf('I18n')?.getProperty('global')
  const type =
    target === 'petite-vue-i18n'
      ? global && checker.getTypeOfSymbol(global)
      : // the type of `global` depends on `legacy`. With `false`, it is the composer
        typeOf('Composer')
  return type?.getProperties().map(({ name }) => name)
}

// the declarations of petite-vue-i18n are the ones of vue-i18n-core without some members of the
// composer, which `scripts/petite-types.ts` removes
function checkComposerMembers(target: string): string[] {
  const typed = typedMembers(target)
  if (!typed) {
    return [
      `packages/${target}/dist/${target}.d.ts: the type of \`i18n.global\` cannot be resolved`
    ]
  }
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `import { createI18n } from '${target}'\n` +
        `const i18n = createI18n({ legacy: false, locale: 'en' })\n` +
        `console.log(Object.keys(i18n.global).join())`
    ],
    { cwd: path.resolve(packagesDir, target), encoding: 'utf8' }
  )
  if (status !== 0) {
    return [
      `packages/${target}: the members of \`i18n.global\` cannot be checked\n${stderr.trim()}`
    ]
  }
  const members = stdout.trim().split(',')

  const errors: string[] = []
  const missing = typed.filter(name => !members.includes(name))
  if (missing.length) {
    errors.push(
      `packages/${target}: \`i18n.global\` does not have these members of its type: ${missing.join(', ')}`
    )
  }
  const untyped = members.filter(name => !typed.includes(name))
  if (untyped.length) {
    errors.push(
      `packages/${target}: the type of \`i18n.global\` does not have its members: ${untyped.join(', ')}`
    )
  }
  return errors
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

const BROKEN_MESSAGE =
  'SyntaxError: Message compilation error: Invalid linked format'

// calls that throw errors of vue-i18n-core, core-base and the message compiler. `#` is the link to the docs
const ERROR_CALLS: [call: string, development: string, production: string][] = [
  [
    'useI18n()',
    'SyntaxError: Must be called at the top of a `setup` function',
    'SyntaxError: #26'
  ],
  ['t(undefined)', 'SyntaxError: Invalid arguments', 'SyntaxError: #17'],
  [`t('mail')`, BROKEN_MESSAGE, 'SyntaxError: #10 (en: mail)'],
  // the linked message is in the fallback locale
  [`t('link')`, BROKEN_MESSAGE, 'SyntaxError: #10 (ja: linked)'],
  // a text that is not in the messages can have data of users, and also its key, so they are not in the error
  [`t('missing', 'a@b.com')`, BROKEN_MESSAGE, 'SyntaxError: #10'],
  [`t('a@b.com', {}, { default: true })`, BROKEN_MESSAGE, 'SyntaxError: #10'],
  [`rt('a@b.com')`, BROKEN_MESSAGE, 'SyntaxError: #10'],
  [`handled.t('a@b.com')`, BROKEN_MESSAGE, 'SyntaxError: #10'],
  [`handled.t('value', ['a@b.com'])`, BROKEN_MESSAGE, 'SyntaxError: #10'],
  // an error of a custom message compiler stays the same object, even if it looks the same as ours
  [
    `custom.t('mail')`,
    'SyntaxError: Message compilation error: 10',
    'the same SyntaxError: 10'
  ]
]

function errorModule(
  type: 'module' | 'commonjs',
  specifier: string,
  calls: string[]
): string {
  return `
${
  type === 'module'
    ? `import { createI18n, useI18n } from '${specifier}'`
    : `const { createI18n, useI18n } = require('${specifier}')`
}

const options = {
  legacy: false,
  locale: 'en',
  fallbackLocale: 'ja',
  missingWarn: false,
  fallbackWarn: false,
  messages: {
    en: { mail: 'a@b.com', link: '@:linked', value: '@:{0}' },
    ja: { linked: 'a@b.com' }
  }
}
const { t, rt } = createI18n(options).global
const handled = createI18n({ ...options, missing: (locale, key) => '?' + key }).global
const customError = Object.assign(new SyntaxError('10', { cause: 'custom' }), { code: 10, domain: 'parser' })
const custom = createI18n({
  ...options,
  messageCompiler: (message, { onError }) => onError(customError)
}).global

const errors = [${calls.map(call => `() => ${call}`).join(', ')}].map(run => {
  try {
    return 'no error: ' + run()
  } catch (error) {
    // without the code frame of the message
    const same = error === customError && error.cause === 'custom'
    return (same ? 'the same ' : '') + String(error).split('\\n')[0]
  }
})
console.log(JSON.stringify(errors))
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

  const errors: string[] = []
  let count = 0
  for (const [target, type, specifier] of ERROR_BUILDS) {
    // petite-vue-i18n has no `rt()`
    const calls = ERROR_CALLS.filter(
      ([call]) => target === 'vue-i18n' || !call.startsWith('rt(')
    )
    for (const env of ['development', 'production']) {
      // the package loads itself by its name
      const { status, stdout, stderr } = spawnSync(
        process.execPath,
        [
          `--input-type=${type}`,
          '--eval',
          errorModule(
            type,
            specifier,
            calls.map(([call]) => call)
          )
        ],
        {
          cwd: path.resolve(packagesDir, target),
          env: { ...process.env, NODE_ENV: env },
          encoding: 'utf8'
        }
      )
      if (status !== 0) {
        errors.push(
          `${specifier} (${type}): the errors cannot be checked with NODE_ENV=${env}\n${stderr.trim()}`
        )
        continue
      }
      const actual: string[] = JSON.parse(stdout)
      calls.forEach(([call, development, production], i) => {
        count++
        const expected =
          env === 'production'
            ? production.replace('#', reference)
            : development
        if (actual[i] !== expected) {
          errors.push(
            `${specifier} (${type}): ${call} with NODE_ENV=${env} throws ` +
              `\`${actual[i]}\`, not \`${expected}\``
          )
        }
      })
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

  errors.push(...I18N_TARGETS.flatMap(checkComposerMembers))

  const messages = await checkErrorMessages()
  errors.push(...messages.errors)

  if (errors.length) {
    for (const error of errors) {
      console.error(pc.red(error))
    }
    process.exit(1)
  }
  console.log(
    `${pc.green('✔')} ${count} production builds have no HMR hook of development, ` +
      `\`i18n.global\` has the members of its type in ${I18N_TARGETS.length} packages, and ${messages.count} errors ` +
      `have a text in development and a link to the docs in production`
  )
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
