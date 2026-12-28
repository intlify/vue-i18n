//
// Checks the built packages, after `pnpm build --all -t`:
//
// - `exports`, `main`, `module`, `types`, `unpkg` and `jsdelivr` point to files in the package
// - `require()` loads the same file as `import` for each entry point, on Node.js and in bundlers
// - the bundler and Node.js builds keep `process.env.NODE_ENV` for `__DEV__`, for bundlers to replace
// - the type declarations import only the packages in `dependencies` and `peerDependencies`,
//   and have no `types` and `path` reference directives
// - the type declarations have no type errors with `skipLibCheck: false`
// - the type declarations do not export values as types only, such as `export type { I18nT }`,
//   except the ones in `TYPE_ONLY_VALUES`
// - `i18n.global` of vue-i18n and petite-vue-i18n has the same members in the type declarations as
//   on Node.js
// - the Node.js builds and the bundler builds of vue-i18n and petite-vue-i18n render on Node.js
//   without bundlers, in development and production
// - the production builds (`*.prod.js`) are minified without whitespace, and have no HMR hook of
//   development (`__VUE_I18N_HMR_RUNTIME__`)
// - no build joins a statement to the line before it, such as `true(process.env.NODE_ENV !== "production")`
// - the runtime production builds for browsers of vue-i18n and petite-vue-i18n have no error codes of the
//   message compiler
// - the global builds are strict: the function of their IIFE starts with `'use strict'`
// - `compile()` of @intlify/core-base compiles a message without `warnHtmlMessage` on Node.js,
//   and warns of HTML messages in development only
// - the errors of vue-i18n and petite-vue-i18n have a text in development, and a link to the page that
//   explains them in production
//

import { spawnSync } from 'node:child_process'
import { existsSync, promises as fs } from 'node:fs'
import { isBuiltin } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseSync, Visitor } from 'oxc-parser'
import pc from 'picocolors'
import ts from 'typescript'
import { targets as allTargets } from './utils'

import type { Argument, Expression, Super } from 'oxc-parser'

type Entry = {
  keys: string[]
  target: string
}

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const packagesDir = path.resolve(rootDir, 'packages')

const ENTRY_FIELDS = ['main', 'module', 'types', 'unpkg', 'jsdelivr']

// the browser and global builds replace `__DEV__` with `true` or `false`,
// and the stubs re-export the bundler builds
const RE_NOT_BUNDLER_BUILD = /\.(?:esm-browser|global)(?:\.prod)?\.js$|\.esm-bundler\.js$/

// the type declarations, including the ones for ES modules and CommonJS
const RE_DECLARATION = /\.d\.[cm]?ts$/

// the module resolutions that the projects of users type-check the declarations with
const DECLARATION_RESOLUTIONS: [name: string, options: ts.CompilerOptions][] = [
  ['bundler', { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler }],
  ['node16', { module: ts.ModuleKind.Node16, moduleResolution: ts.ModuleResolutionKind.Node16 }]
]

// the values that are exported as types only on purpose
const TYPE_ONLY_VALUES: Record<string, string[]> = {
  // the codes of the errors. The runtime-only builds would have all of them only to export them
  core: ['CompileErrorCodes', 'CoreErrorCodes'],
  'core-base': ['CompileErrorCodes', 'CoreErrorCodes']
}

// the packages that have `createI18n()`
const I18N_TARGETS = ['vue-i18n', 'petite-vue-i18n']

// the Node.js builds of these packages replace `__DEV__` with `false`
// (see `resolveDefine()` in `scripts/rolldown.ts`)
const NODE_BUILDS_WITHOUT_DEV = ['vue-i18n', 'petite-vue-i18n']

function collectEntries(value: unknown, keys: string[], entries: Entry[]): Entry[] {
  if (typeof value === 'string') {
    entries.push({ keys, target: value })
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => collectEntries(v, [...keys, String(i)], entries))
  } else if (value != null && typeof value === 'object') {
    for (const [key, v] of Object.entries(value)) {
      collectEntries(v, [...keys, key], entries)
    }
  }
  return entries
}

const packedFilesCache = new Map<string, Set<string>>()

function packedFiles(pkgDir: string): Set<string> {
  const cached = packedFilesCache.get(pkgDir)
  if (cached) {
    return cached
  }
  // in a shell, since `pnpm` is `pnpm.cmd` on Windows
  const { status, stdout, stderr } = spawnSync('pnpm pack --dry-run --json', {
    cwd: pkgDir,
    encoding: 'utf8',
    shell: true
  })
  if (status !== 0) {
    throw new Error(`\`pnpm pack\` failed in ${pkgDir}\n${stderr}`)
  }
  const { files } = JSON.parse(stdout) as { files: { path: string }[] }
  const packed = new Set(files.map(file => file.path))
  packedFilesCache.set(pkgDir, packed)
  return packed
}

async function checkEntries(target: string): Promise<{ count: number; errors: string[] }> {
  const pkgDir = path.resolve(packagesDir, target)
  const pkg = JSON.parse(await fs.readFile(path.resolve(pkgDir, 'package.json'), 'utf8'))
  const files = packedFiles(pkgDir)

  const entries = collectEntries(pkg.exports, ['exports'], [])
  // Node.js resolves only the targets of `exports` that start with `./`
  const errors = entries
    .filter(({ target }) => !target.startsWith('./'))
    .map(
      ({ keys, target }) =>
        `${pkg.name}: ${keys.join(' > ')} points to ${target}, which does not start with ./`
    )
  for (const field of ENTRY_FIELDS) {
    if (typeof pkg[field] === 'string') {
      entries.push({ keys: [field], target: pkg[field] })
    }
  }

  for (const { keys, target } of entries) {
    // a pattern such as `./dist/*` needs to match some files
    const pattern = target.includes('*') ? toPattern(target) : null
    const found = pattern
      ? [...files].some(file => pattern.test(file))
      : files.has(path.posix.normalize(target))
    if (!found) {
      errors.push(
        `${pkg.name}: ${keys.join(' > ')} points to ${target}, ` +
          (pattern ? 'which matches no files in the package' : 'which is not in the package')
      )
    }
  }
  return { count: entries.length, errors }
}

// the conditions of `exports` that Node.js, bundlers for browsers and other bundlers set,
// in addition to `import` or `require`
const PLATFORM_CONDITIONS = [['node'], ['browser'], []]

// resolves an entry of `exports` as Node.js and bundlers do: the first condition that matches wins
function resolveEntry(value: unknown, conditions: string[]): string | null {
  if (typeof value === 'string') {
    return value
  }
  for (const [condition, v] of Object.entries(value ?? {})) {
    if (condition === 'default' || conditions.includes(condition)) {
      const target = resolveEntry(v, conditions)
      if (target) {
        return target
      }
    }
  }
  return null
}

// loads an entry point with `require()` and `import()`, and prints whether they give the same exports
function requireModule(specifier: string): string {
  return `
const required = require('${specifier}')
import('${specifier}').then(imported => {
  console.log(Object.keys(imported).every(key => required[key] === imported[key]))
})
`
}

// the packages have only ES modules, which Node.js and bundlers can load with `require()`.
// `require()` does not match the `import` condition, so `exports` needs one that matches both
async function checkRequires(target: string): Promise<{ count: number; errors: string[] }> {
  const pkgDir = path.resolve(packagesDir, target)
  const pkg = JSON.parse(await fs.readFile(path.resolve(pkgDir, 'package.json'), 'utf8'))
  const errors: string[] = []

  const keys = Object.keys(pkg.exports).filter(key => !key.includes('*') && !key.endsWith('.json'))
  for (const key of keys) {
    const specifier = path.posix.join(pkg.name, key)
    for (const conditions of PLATFORM_CONDITIONS) {
      const imported = resolveEntry(pkg.exports[key], [...conditions, 'import'])
      const required = resolveEntry(pkg.exports[key], [...conditions, 'require'])
      if (!required || required !== imported) {
        errors.push(
          `${specifier}: require() resolves to ${required}, and import to ${imported}, ` +
            `with the conditions ${JSON.stringify(conditions)}`
        )
      }
    }
    // the package loads itself by its name
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      ['--input-type=commonjs', '--eval', requireModule(specifier)],
      { cwd: pkgDir, encoding: 'utf8' }
    )
    if (status !== 0 || stdout.trim() !== 'true') {
      errors.push(
        `${specifier}: require() does not load the same module as import() on Node.js` +
          (stderr.trim() ? `\n${stderr.trim()}` : '')
      )
    }
  }
  return { count: keys.length, errors }
}

// `*` matches one or more characters, including `/`
function toPattern(target: string): RegExp {
  const source = path.posix
    .normalize(target)
    .split('*')
    .map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.+')
  return new RegExp(`^${source}$`)
}

async function usesDev(srcDir: string): Promise<boolean> {
  for (const file of await fs.readdir(srcDir, { recursive: true })) {
    if (
      file.endsWith('.ts') &&
      !file.endsWith('.d.ts') &&
      (await fs.readFile(path.resolve(srcDir, file), 'utf8')).includes('__DEV__')
    ) {
      return true
    }
  }
  return false
}

async function checkDevBranches(target: string): Promise<{ count: number; errors: string[] }> {
  const pkgDir = path.resolve(packagesDir, target)
  // nothing to keep in the packages without `__DEV__`, such as `@intlify/core`
  if (!(await usesDev(path.resolve(pkgDir, 'src')))) {
    return { count: 0, errors: [] }
  }

  const files = (await fs.readdir(path.resolve(pkgDir, 'dist'))).filter(
    file =>
      file.endsWith('.js') &&
      !RE_NOT_BUNDLER_BUILD.test(file) &&
      !(NODE_BUILDS_WITHOUT_DEV.includes(target) && file.includes('.node.'))
  )

  const errors: string[] = []
  for (const file of files) {
    const source = await fs.readFile(path.resolve(pkgDir, 'dist', file), 'utf8')
    if (!source.includes('process.env.NODE_ENV')) {
      errors.push(
        `packages/${target}/dist/${file}: has no \`process.env.NODE_ENV\` checks, ` +
          `so its development-only code does not follow NODE_ENV`
      )
    }
  }
  return { count: files.length, errors }
}

// a minified production build has a few lines, from the line breaks in its template literals and its banner.
// Rolldown's own minifier ('dce-only' by default) printed them again with whitespace after the `oxc-minify` plugin,
// with one line for each statement
const MAX_PRODUCTION_BUILD_LINES = 100

// the hook that replaces locale messages for HMR is in `__DEV__` branches only (`vue-i18n-core/src/hmr.ts`)
const HMR_RUNTIME_KEY = '__VUE_I18N_HMR_RUNTIME__'

async function checkProductionBuilds(target: string): Promise<{ count: number; errors: string[] }> {
  const distDir = path.resolve(packagesDir, target, 'dist')
  const files = (await fs.readdir(distDir)).filter(file => file.endsWith('.prod.js'))

  const errors: string[] = []
  for (const file of files) {
    const source = await fs.readFile(path.resolve(distDir, file), 'utf8')
    const lines = source.split('\n').length
    if (lines > MAX_PRODUCTION_BUILD_LINES) {
      errors.push(
        `packages/${target}/dist/${file}: has ${lines} lines, so it is not minified without whitespace`
      )
    }
    if (source.includes(HMR_RUNTIME_KEY)) {
      errors.push(
        `packages/${target}/dist/${file}: has the HMR hook of development (\`${HMR_RUNTIME_KEY}\`)`
      )
    }
  }
  return { count: files.length, errors }
}

// the runtime builds have no message compiler, so the error codes of the compiler come in only when a
// production build for browsers misses the call patterns of `resolveReplace()` in `scripts/rolldown.ts`,
// such as `throw createI18nError(` with a line break after `(`
const RUNTIME_PRODUCTION_BUILDS = ['vue-i18n', 'petite-vue-i18n']
const RE_RUNTIME_PRODUCTION_BUILD = /\.runtime\.(?:esm-browser|global)\.prod\.js$/
const COMPILE_ERROR_CODE = 'UNHANDLED_MINIFIER_NODE_TYPE'

async function checkRuntimeProductionBuilds(
  target: string
): Promise<{ count: number; errors: string[] }> {
  if (!RUNTIME_PRODUCTION_BUILDS.includes(target)) {
    return { count: 0, errors: [] }
  }
  const distDir = path.resolve(packagesDir, target, 'dist')
  const files = (await fs.readdir(distDir)).filter(file => RE_RUNTIME_PRODUCTION_BUILD.test(file))

  const errors: string[] = []
  for (const file of files) {
    if ((await fs.readFile(path.resolve(distDir, file), 'utf8')).includes(COMPILE_ERROR_CODE)) {
      errors.push(
        `packages/${target}/dist/${file}: has the error codes of the message compiler (\`${COMPILE_ERROR_CODE}\`)`
      )
    }
  }
  return { count: files.length, errors }
}

const isUseStrict = (statement: ts.Statement | undefined): boolean =>
  statement != null &&
  ts.isExpressionStatement(statement) &&
  ts.isStringLiteral(statement.expression) &&
  statement.expression.text === 'use strict'

// whether the function of the IIFE of a global build (`var Name = (function (...) { ... })(...)`) is strict
function isStrictGlobalBuild(file: string, source: string): boolean {
  const sourceFile = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.JS
  )
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) {
      continue
    }
    const initializer = statement.declarationList.declarations[0]?.initializer
    if (initializer == null || !ts.isCallExpression(initializer)) {
      continue
    }
    let fn: ts.Expression = initializer.expression
    while (ts.isParenthesizedExpression(fn)) {
      fn = fn.expression
    }
    if (ts.isFunctionExpression(fn)) {
      return isUseStrict(fn.body.statements[0])
    }
  }
  return false
}

// a global build is a script, not an ES module, so it is strict only with the directive
async function checkGlobalBuilds(target: string): Promise<{ count: number; errors: string[] }> {
  const distDir = path.resolve(packagesDir, target, 'dist')
  const files = (await fs.readdir(distDir)).filter(file => /\.global(?:\.prod)?\.js$/.test(file))

  const errors: string[] = []
  for (const file of files) {
    if (!isStrictGlobalBuild(file, await fs.readFile(path.resolve(distDir, file), 'utf8'))) {
      errors.push(
        `packages/${target}/dist/${file}: the function of its IIFE does not start with \`'use strict'\``
      )
    }
  }
  return { count: files.length, errors }
}

// `true`, `false`, a number, a string and `null`, and `!0` and `!1` of the minified builds
function isConstant(node: Expression | Super): boolean {
  return (
    node.type === 'Literal' ||
    (node.type === 'UnaryExpression' && node.operator === '!' && node.argument.type === 'Literal')
  )
}

// `process.env.NODE_ENV !== "production"`, which `__DEV__` of the bundler and Node.js builds is
function isDevCheck(node: Argument, source: string): boolean {
  return (
    node.type === 'BinaryExpression' &&
    node.operator === '!==' &&
    node.right.type === 'Literal' &&
    node.right.value === 'production' &&
    source.slice(node.left.start, node.left.end) === 'process.env.NODE_ENV'
  )
}

// A text replacement sees the TypeScript source without semicolons, so a value that starts with `(` joins
// the statement to the line before it, as `__DEV__` of the bundler builds did:
//   const a = cond ? x : true
//   __DEV__ && check()          // -> `true(process.env.NODE_ENV !== "production") && check()`
// The joined statement calls a constant, or calls the end of the line before it with the replaced value
async function checkJoinedStatements(target: string): Promise<{ count: number; errors: string[] }> {
  const distDir = path.resolve(packagesDir, target, 'dist')
  const files = (await fs.readdir(distDir)).filter(file => /\.[cm]?js$/.test(file))

  const errors: string[] = []
  for (const file of files) {
    const source = await fs.readFile(path.resolve(distDir, file), 'utf8')
    const result = parseSync(file, source, { sourceType: 'module', preserveParens: false })
    for (const error of result.errors) {
      errors.push(`packages/${target}/dist/${file}: cannot be parsed: ${error.message}`)
    }
    new Visitor({
      CallExpression(node) {
        if (
          isConstant(node.callee) ||
          (node.arguments.length === 1 && isDevCheck(node.arguments[0], source))
        ) {
          errors.push(
            `packages/${target}/dist/${file}: \`${source.slice(node.start, node.end).slice(0, 80)}\` ` +
              `joins a statement to the line before it`
          )
        }
      }
    }).visit(result.program)
  }
  return { count: files.length, errors }
}

// `@scope/name/subpath` and `name/subpath` to the name of the package
function toPackageName(specifier: string): string {
  return specifier
    .split('/')
    .slice(0, specifier.startsWith('@') ? 2 : 1)
    .join('/')
}

// `name` and `@scope/name` to `@types/name` and `@types/scope__name`, which can provide their types
function toTypesPackageName(name: string): string {
  return `@types/${name.startsWith('@') ? name.slice(1).replace('/', '__') : name}`
}

async function checkDeclarationImports(
  target: string
): Promise<{ count: number; errors: string[] }> {
  const pkgDir = path.resolve(packagesDir, target)
  const pkg = JSON.parse(await fs.readFile(path.resolve(pkgDir, 'package.json'), 'utf8'))
  // the packages that are installed together with this package
  const installed = new Set([
    pkg.name,
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.peerDependencies ?? {})
  ])
  const declarations = [...packedFiles(pkgDir)].filter(file => RE_DECLARATION.test(file))

  const errors: string[] = []
  for (const file of declarations) {
    const source = await fs.readFile(path.resolve(pkgDir, file), 'utf8')
    const { importedFiles, typeReferenceDirectives, referencedFiles } = ts.preProcessFile(
      source,
      true,
      true
    )
    // a reference directive can point to a path on the machine that built the declarations,
    // such as a `types` reference to `.pnpm/source-map-js@1.2.0/node_modules/source-map-js` (#1793).
    // the declarations refer to the types of other packages with imports
    for (const [kind, references] of [
      ['types', typeReferenceDirectives],
      ['path', referencedFiles]
    ] as const) {
      for (const { fileName } of references) {
        errors.push(
          `${pkg.name}: ${file} has \`/// <reference ${kind}="${fileName}" />\`, use an import instead`
        )
      }
    }
    for (const { fileName: specifier } of importedFiles) {
      // relative imports, the `imports` of the package itself and Node.js built-ins
      if (specifier.startsWith('.') || specifier.startsWith('#') || isBuiltin(specifier)) {
        continue
      }
      const name = toPackageName(specifier)
      if (!installed.has(name) && !installed.has(toTypesPackageName(name))) {
        errors.push(
          `${pkg.name}: ${file} imports ${specifier}, which is not in dependencies or peerDependencies`
        )
      }
    }
  }
  return { count: declarations.length, errors }
}

const diagnosticHost: ts.FormatDiagnosticsHost = {
  getCanonicalFileName: fileName => fileName,
  getCurrentDirectory: () => rootDir,
  getNewLine: () => '\n'
}

// `export type { I18nT }` of a component takes `I18nT` out of the builds too,
// so `import { I18nT } from 'vue-i18n'` fails in TypeScript, in bundlers and on Node.js
function checkTypeOnlyValues(
  target: string,
  program: ts.Program,
  declarations: string[]
): string[] {
  const checker = program.getTypeChecker()
  const names = new Set<string>()
  for (const declaration of declarations) {
    const moduleSymbol = checker.getSymbolAtLocation(program.getSourceFile(declaration)!)
    if (!moduleSymbol) {
      continue
    }
    // the type of the module has only the exports that can be used as values. This does not depend on
    // how they are exported, such as `export type *`, or `import type` and `export`
    const moduleType = checker.getTypeOfSymbol(moduleSymbol)
    for (const symbol of checker.getExportsOfModule(moduleSymbol)) {
      const { flags } =
        symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol
      if (flags & ts.SymbolFlags.Value && !checker.getPropertyOfType(moduleType, symbol.name)) {
        names.add(symbol.name)
      }
    }
  }

  const expected = TYPE_ONLY_VALUES[target] ?? []
  const hidden = [...names].filter(name => !expected.includes(name))
  const missing = expected.filter(name => !names.has(name))
  const errors: string[] = []
  if (hidden.length) {
    errors.push(
      `packages/${target}: exports values as types only, so they cannot be imported: ${hidden.join(', ')}`
    )
  }
  if (missing.length) {
    errors.push(
      `packages/${target}: does not export the values in \`TYPE_ONLY_VALUES\` as types only: ${missing.join(', ')}`
    )
  }
  return errors
}

// the declarations of petite-vue-i18n are the ones of vue-i18n without some members of the composer,
// which `scripts/petite-types.ts` removes
function checkComposerMembers(target: string, program: ts.Program): string[] {
  const checker = program.getTypeChecker()
  const source = program.getSourceFile(path.resolve(packagesDir, target, `dist/${target}.d.ts`))
  const moduleSymbol = source && checker.getSymbolAtLocation(source)
  const exports = moduleSymbol ? checker.getExportsOfModule(moduleSymbol) : []
  const i18n = exports.find(({ name }) => name === 'I18n')
  const i18nType = i18n && checker.getDeclaredTypeOfSymbol(checker.getAliasedSymbol(i18n))
  const composer = i18nType?.getProperty('global')
  // the other errors of the declarations have the reason
  if (!composer) {
    return [
      `packages/${target}/dist/${target}.d.ts: the type of \`i18n.global\` cannot be resolved`
    ]
  }
  const typed = checker
    .getTypeOfSymbol(composer)
    .getProperties()
    .map(({ name }) => name)

  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `import { createI18n } from '${target}'\n` +
        `console.log(Object.keys(createI18n({ locale: 'en' }).global).join())`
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

function checkDeclarationTypes(target: string): string[] {
  const pkgDir = path.resolve(packagesDir, target)
  const declarations = [...packedFiles(pkgDir)]
    .filter(file => RE_DECLARATION.test(file))
    .map(file => path.resolve(pkgDir, file))

  const errors: string[] = []
  for (const [name, resolution] of DECLARATION_RESOLUTIONS) {
    // each package alone, as an application installs vue-i18n or petite-vue-i18n
    const program = ts.createProgram(declarations, {
      noEmit: true,
      strict: true,
      skipLibCheck: false,
      target: ts.ScriptTarget.ES2022,
      types: [],
      ...resolution
    })
    // check only the declarations of these packages, not the ones of other packages such as vue
    const diagnostics = [...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()]
    for (const sourceFile of program.getSourceFiles()) {
      if (path.resolve(sourceFile.fileName).startsWith(packagesDir)) {
        diagnostics.push(
          ...program.getSyntacticDiagnostics(sourceFile),
          ...program.getSemanticDiagnostics(sourceFile)
        )
      }
    }
    for (const diagnostic of diagnostics) {
      errors.push(`${name}: ${ts.formatDiagnostic(diagnostic, diagnosticHost).trimEnd()}`)
    }
    // the exports and their members do not depend on the module resolution
    if (name === 'bundler') {
      errors.push(...checkTypeOnlyValues(target, program, declarations))
      if (I18N_TARGETS.includes(target)) {
        errors.push(...checkComposerMembers(target, program))
      }
    }
  }
  return errors
}

// the builds that Node.js loads on the server without bundlers, and their messages
// (the runtime-only builds have no message compiler)
const NODE_RENDERS: [target: string, specifier: string, message: string][] = [
  ['vue-i18n', 'vue-i18n', `'hello'`],
  ['vue-i18n', 'vue-i18n/dist/vue-i18n.runtime.node.js', `() => 'hello'`],
  ['petite-vue-i18n', 'petite-vue-i18n', `'hello'`],
  ['petite-vue-i18n', 'petite-vue-i18n/dist/petite-vue-i18n.runtime.node.js', `() => 'hello'`],
  // the bundler builds, which Node.js loads when a bundler alias to them, such as the one of
  // `@intlify/unplugin-vue-i18n`, is left external in an SSR build. Node.js loads the CommonJS
  // build of Vue, which does not set the feature flags of Vue, such as `__VUE_PROD_DEVTOOLS__`
  ['vue-i18n', 'vue-i18n/dist/vue-i18n.esm-bundler.js', `'hello'`],
  ['vue-i18n', 'vue-i18n/dist/vue-i18n.runtime.esm-bundler.js', `() => 'hello'`],
  ['petite-vue-i18n', 'petite-vue-i18n/dist/petite-vue-i18n.esm-bundler.js', `'hello'`],
  [
    'petite-vue-i18n',
    'petite-vue-i18n/dist/petite-vue-i18n.runtime.esm-bundler.js',
    `() => 'hello'`
  ]
]

// renders a component that calls `useI18n()`, and prints the HTML,
// or the error of `install()`, which is async and which `app.use()` does not wait for
function renderModule(specifier: string, message: string): string {
  return `
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createI18n, useI18n } from '${specifier}'

const errors = []
process.on('unhandledRejection', error => errors.push(String(error)))
const i18n = createI18n({ locale: 'en', messages: { en: { hello: ${message} } } })
const app = createSSRApp({
  setup() {
    const { t } = useI18n()
    return () => h('p', t('hello'))
  }
})
app.use(i18n)
const html = await renderToString(app)
await new Promise(resolve => setTimeout(resolve))
// nothing reads the devtools plugins queued on the server, and each one keeps its app
for (const { pluginDescriptor } of globalThis.__VUE_DEVTOOLS_PLUGINS__ || []) {
  errors.push(\`registers the devtools plugin \${pluginDescriptor.id} on the server\`)
}
console.log(errors.length ? errors.join('\\n') : html)
`
}

function checkNodeRenders(): { count: number; errors: string[] } {
  const errors: string[] = []
  let count = 0
  for (const [target, specifier, message] of NODE_RENDERS) {
    for (const env of ['development', 'production']) {
      count++
      // the package imports itself by its name, and `vue` from its `node_modules`
      const { status, stdout, stderr } = spawnSync(
        process.execPath,
        ['--input-type=module', '--eval', renderModule(specifier, message)],
        {
          cwd: path.resolve(packagesDir, target),
          env: { ...process.env, NODE_ENV: env },
          encoding: 'utf8'
        }
      )
      const output = stdout.trim()
      if (status !== 0 || output !== '<p>hello</p>') {
        errors.push(
          `${specifier}: renders ${JSON.stringify(output)} on Node.js with NODE_ENV=${env}, ` +
            `not "<p>hello</p>"${stderr.trim() ? `\n${stderr.trim()}` : ''}`
        )
      }
    }
  }
  return { count, errors }
}

// compiles a message without `warnHtmlMessage`, which `compile()` defaults to `true`,
// and prints the number of the warnings of HTML messages
const COMPILE_MODULE = `
import { compile } from '@intlify/core-base'

const warnings = []
console.warn = (...args) => warnings.push(args.join(' '))
const onError = error => {
  throw error
}
compile('<b>hello</b> {name}', { locale: 'en', key: 'hello', onError })
console.log(warnings.filter(warning => warning.includes('Detected HTML')).length)
`

function checkNodeCompiles(): { count: number; errors: string[] } {
  const errors: string[] = []
  let count = 0
  for (const env of ['development', 'production']) {
    count++
    // the package imports itself by its name
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      ['--input-type=module', '--eval', COMPILE_MODULE],
      {
        cwd: path.resolve(packagesDir, 'core-base'),
        env: { ...process.env, NODE_ENV: env },
        encoding: 'utf8'
      }
    )
    const output = stdout.trim()
    const expected = env === 'development' ? '1' : '0'
    if (status !== 0) {
      errors.push(
        `@intlify/core-base: compile() fails on Node.js with NODE_ENV=${env}\n${stderr.trim()}`
      )
    } else if (output !== expected) {
      errors.push(
        `@intlify/core-base: compile() on Node.js with NODE_ENV=${env} warns of HTML ` +
          `${output} times, not ${expected}`
      )
    }
  }
  return { count, errors }
}

// the Node.js builds, and the bundler builds that applications for browsers have
const ERROR_BUILDS: [target: string, specifier: string][] = [
  ['vue-i18n', 'vue-i18n'],
  ['vue-i18n', 'vue-i18n/dist/vue-i18n.esm-bundler.js'],
  ['petite-vue-i18n', 'petite-vue-i18n'],
  ['petite-vue-i18n', 'petite-vue-i18n/dist/petite-vue-i18n.esm-bundler.js']
]

const BROKEN_MESSAGE = 'SyntaxError: Message compilation error: Invalid linked format'

// calls that throw errors of vue-i18n-core, core-base and the message compiler. `#` is the link to the docs
const ERROR_CALLS: [call: string, development: string, production: string][] = [
  ['useI18n()', 'SyntaxError: Must be called at the top of a `setup` function', 'SyntaxError: #25'],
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
  [`custom.t('mail')`, 'SyntaxError: Message compilation error: 10', 'the same SyntaxError: 10']
]

function errorModule(specifier: string, calls: string[]): string {
  return `
import { createI18n, useI18n } from '${specifier}'

const options = {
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

async function checkErrorMessages(): Promise<{ count: number; errors: string[] }> {
  const { version } = JSON.parse(await fs.readFile(path.resolve(rootDir, 'package.json'), 'utf8'))
  // `ERROR_REFERENCE` in `core-base/src/errors.ts`
  const reference = `https://vue-i18n.intlify.dev/guide/extra/errors#v${version.split('.')[0]}-`

  const errors: string[] = []
  let count = 0
  for (const [target, specifier] of ERROR_BUILDS) {
    // petite-vue-i18n has no `rt()`
    const calls = ERROR_CALLS.filter(([call]) => target === 'vue-i18n' || !call.startsWith('rt('))
    for (const env of ['development', 'production']) {
      // the package imports itself by its name
      const { status, stdout, stderr } = spawnSync(
        process.execPath,
        [
          '--input-type=module',
          '--eval',
          errorModule(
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
          `${specifier}: the errors cannot be checked with NODE_ENV=${env}\n${stderr.trim()}`
        )
        continue
      }
      const actual: string[] = JSON.parse(stdout)
      calls.forEach(([call, development, production], i) => {
        count++
        const expected = env === 'production' ? production.replace('#', reference) : development
        if (actual[i] !== expected) {
          errors.push(
            `${specifier}: ${call} with NODE_ENV=${env} throws \`${actual[i]}\`, not \`${expected}\``
          )
        }
      })
    }
  }
  return { count, errors }
}

async function main() {
  const targets = await allTargets()
  const unbuilt = targets.filter(target => !existsSync(path.resolve(packagesDir, target, 'dist')))
  if (unbuilt.length) {
    console.error(pc.red(`Not built: ${unbuilt.join(', ')}. Run \`pnpm build --all -t\` first.`))
    process.exit(1)
  }

  const errors: string[] = []
  let entryCount = 0
  let requireCount = 0
  let buildCount = 0
  let declarationCount = 0
  let productionCount = 0
  let statementCount = 0
  let runtimeCount = 0
  let globalCount = 0

  for (const target of targets) {
    const entries = await checkEntries(target)
    const requires = await checkRequires(target)
    const builds = await checkDevBranches(target)
    const declarations = await checkDeclarationImports(target)
    const productions = await checkProductionBuilds(target)
    const statements = await checkJoinedStatements(target)
    const runtimes = await checkRuntimeProductionBuilds(target)
    const globals = await checkGlobalBuilds(target)
    entryCount += entries.count
    requireCount += requires.count
    buildCount += builds.count
    declarationCount += declarations.count
    productionCount += productions.count
    statementCount += statements.count
    runtimeCount += runtimes.count
    globalCount += globals.count
    errors.push(
      ...entries.errors,
      ...requires.errors,
      ...builds.errors,
      ...declarations.errors,
      ...productions.errors,
      ...statements.errors,
      ...runtimes.errors,
      ...globals.errors,
      ...checkDeclarationTypes(target)
    )
  }
  const renders = checkNodeRenders()
  const compiles = checkNodeCompiles()
  const messages = await checkErrorMessages()
  errors.push(...renders.errors, ...compiles.errors, ...messages.errors)

  if (errors.length) {
    // an error in a shared declaration, such as the one of @intlify/shared, shows up for each package
    for (const error of new Set(errors)) {
      console.error(pc.red(error))
    }
    process.exit(1)
  }

  console.log(
    `${pc.green('✔')} ${targets.length} packages: ${entryCount} entry points are in the packages, ` +
      `${requireCount} load with \`require()\` as with \`import\`, ` +
      `${buildCount} bundler and Node.js builds keep \`process.env.NODE_ENV\`, ` +
      `${declarationCount} type declarations import only their dependencies, ` +
      `have no reference directives, hide no values behind \`export type\` ` +
      `and have no type errors with \`skipLibCheck: false\`, ` +
      `\`i18n.global\` has the members of its type in ${I18N_TARGETS.length} packages, ` +
      `${productionCount} production builds are minified without whitespace and have no HMR hook, ` +
      `${statementCount} builds join no statements to the lines before them, ` +
      `${runtimeCount} runtime production builds have no error codes of the message compiler, ` +
      `${globalCount} global builds are strict, ` +
      `${renders.count} renders with the Node.js and bundler builds succeed on Node.js, ` +
      `${compiles.count} compiles with @intlify/core-base warn of HTML messages in development only, ` +
      `and ${messages.count} errors have a text in development and a link to the docs in production`
  )
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
