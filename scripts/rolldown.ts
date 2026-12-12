// Rolldown configs for the v11 packages, ported from the Rollup config:
// the same formats, the same files and the same replacements.
import { promises as fs } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pc from 'picocolors'
// @ts-expect-error -- `moduleResolution: node` of this branch does not read the `exports` of rolldown (subpath)
import { replacePlugin } from 'rolldown/plugins'
import { entries } from './aliases'
import { inlineConstEnums } from './inline-const-enums'

import type { OutputOptions, Plugin, RolldownOptions } from 'rolldown'

const require = createRequire(import.meta.url)
const __dirname = fileURLToPath(new URL('.', import.meta.url))

const masterVersion = require('../package.json').version
const packagesDir = path.resolve(__dirname, '../packages')

export interface BuildConfig {
  /** the format name of `buildOptions.formats` */
  format: string
  /** the output file (absolute path) */
  file: string
  /** minify the written file with terser */
  minify: boolean
  /** `module` option of terser */
  terserModule: boolean
  options: RolldownOptions & { output: OutputOptions }
}

export function createConfigsForPackage({
  target,
  commit,
  env,
  formats,
  prodOnly = false,
  sourceMap = false
}: {
  target: string
  commit: string
  env: string
  formats?: string[]
  prodOnly?: boolean
  sourceMap?: boolean
}): BuildConfig[] {
  const packageDir = path.resolve(packagesDir, target)
  const name = path.basename(packageDir)
  const resolve = (p: string) => path.resolve(packageDir, p)
  const pkg = require(resolve(`package.json`))
  const packageOptions = (pkg.buildOptions || {}) as {
    name?: string
    formats?: string[]
    prod?: boolean
  }

  const banner = `/*!
  * ${name} v${pkg.version}
  * (c) ${new Date().getFullYear()} ${pkg.author.name}
  * Released under the ${pkg.license} License.
  */`

  const stubs: Record<string, string> = {
    [`dist/${name}.cjs`]: `${name}.cjs.js`,
    [`dist/${name}.mjs`]: `${name}.esm-bundler.js`,
    [`dist/${name}.runtime.mjs`]: `${name}.runtime.esm-bundler.js`,
    [`dist/${name}.prod.cjs`]: `${name}.cjs.prod.js`
  }

  const outputConfigs: Record<
    string,
    { file: string; format: 'es' | 'cjs' | 'iife' }
  > = {
    mjs: { file: `dist/${name}.mjs`, format: `es` },
    'mjs-node': { file: `dist/${name}.node.mjs`, format: `es` },
    browser: { file: `dist/${name}.esm-browser.js`, format: `es` },
    cjs: { file: `dist/${name}.cjs`, format: `cjs` },
    global: { file: `dist/${name}.global.js`, format: `iife` },
    // runtime-only builds, for '@intlify/core' and 'vue-i18n' package only
    'mjs-runtime': { file: `dist/${name}.runtime.mjs`, format: `es` },
    'mjs-node-runtime': {
      file: `dist/${name}.runtime.node.mjs`,
      format: `es`
    },
    'browser-runtime': {
      file: `dist/${name}.runtime.esm-browser.js`,
      format: 'es'
    },
    'global-runtime': {
      file: `dist/${name}.runtime.global.js`,
      format: 'iife'
    }
  }

  const defaultFormats = ['esm-bundler', 'cjs']
  const packageFormats = formats || packageOptions.formats || defaultFormats
  const packageConfigs: BuildConfig[] = prodOnly
    ? []
    : packageFormats.map(format => createConfig(format, outputConfigs[format]))

  if (env === 'production') {
    packageFormats.forEach(format => {
      if (packageOptions.prod === false) {
        return
      }
      if (format === 'cjs') {
        packageConfigs.push(createProductionConfig(format))
      }
      if (/^(global|browser)(-runtime)?/.test(format)) {
        packageConfigs.push(createMinifiedConfig(format))
      }
    })
  }

  return packageConfigs

  function createConfig(
    format: string,
    _output: { file: string; format: 'es' | 'cjs' | 'iife' },
    minify = false
  ): BuildConfig {
    if (!_output) {
      console.log(pc.yellow(`invalid format: "${format}"`))
      process.exit(1)
    }
    const rawFile = _output.file
    const file = resolve(rawFile)

    const output: OutputOptions = {
      file,
      format: _output.format,
      sourcemap: sourceMap,
      banner,
      externalLiveBindings: false,
      // Rollup does not add `Symbol.toStringTag` to the exports
      generatedCode: { symbols: false },
      // remove only the dead branches. terser minifies the production files for browsers
      // after they are written, so its input has no dead branches, as with Rollup
      minify: 'dce-only'
    }
    // Rollup writes `'use strict'` at the top of the cjs file, and in the function of the iife.
    // (`output.strict: true` writes it at the top of the file also for the iife, where it would
    // also apply to the scripts that are concatenated after it)
    if (_output.format === 'cjs') {
      output.strict = true
    } else if (_output.format === 'iife') {
      output.strict = false
      output.intro = `'use strict';`
    }
    if (
      name === 'vue-i18n' ||
      name === 'vue-i18n-core' ||
      name === 'petite-vue-i18n'
    ) {
      output.globals = {
        vue: 'Vue',
        '@vue/devtools-api': 'VueDevtoolsApi'
      }
    }

    const isProductionBuild =
      process.env.__DEV__ === 'false' || /\.prod\.[cm]?js$/.test(file)
    const isBundlerESMBuild = /mjs/.test(format)
    const isBrowserESMBuild = /browser/.test(format)
    const isNodeBuild =
      file.includes('.node.') || format === 'cjs' || format === 'cjs-lite'
    const isGlobalBuild = /global/.test(format)
    const isRuntimeOnlyBuild = /runtime/.test(format)
    const isLite = /petite-vue-i18n/.test(name)

    if (isGlobalBuild) {
      output.name = packageOptions.name
    }

    const entryFile = /runtime/.test(format) ? `src/runtime.ts` : `src/index.ts`

    const external =
      isGlobalBuild || isBrowserESMBuild
        ? ['vue']
        : // Node / esm-bundler builds. Externalize everything.
          [
            ...Object.keys(pkg.dependencies || {}),
            ...Object.keys(pkg.peerDependencies || {})
          ]

    const replacements = resolveReplacements(
      name,
      isProductionBuild,
      isBundlerESMBuild,
      isBrowserESMBuild,
      // isBrowserBuild?
      isGlobalBuild || isBrowserESMBuild || isBundlerESMBuild,
      isGlobalBuild,
      isNodeBuild,
      isRuntimeOnlyBuild,
      isLite,
      path.parse(file).base || ''
    )

    // The flags are identifiers, so `transform.define` replaces them in the AST.
    // Do not replace them as text: a plugin of Rolldown sees the TypeScript source, where a
    // statement that starts with `__DEV__` would join the line before it:
    //   const a = cond ? x : true
    //   __DEV__ && check()          // -> `true(process.env.NODE_ENV !== 'production') && check()`
    const defines: Record<string, string> = {}
    const patterns: Record<string, string> = {}
    for (const [key, value] of Object.entries(replacements)) {
      if (/^__[A-Z_]+__$/.test(key)) {
        defines[key] = value
      } else {
        patterns[key] = value
      }
    }

    // the call patterns (`emitError(` and so on) of the production builds for browsers stay
    // text replacements. their values do not start with `(`, so they cannot join the line before them
    const replacer: Plugin[] = Object.keys(patterns).length
      ? [
          replacePlugin(patterns, {
            preventAssignment: true,
            /**
             * we need this delimiter to prevent adding PURE comments at function declarations
             * https://rollupjs.org/configuration-options/#pure
             */
            delimiters: ['\\b(?<!function )', '']
          })
        ]
      : []

    const options: RolldownOptions = {
      input: resolve(entryFile),
      // Global and Browser ESM builds inlines everything so that they can be
      // used alone.
      external,
      // `neutral` keeps `process.env.NODE_ENV` in the bundler and Node.js ESM builds
      platform:
        format === 'cjs' ? 'node' : isBundlerESMBuild ? 'neutral' : 'browser',
      tsconfig: path.resolve(__dirname, '../tsconfig.json'),
      resolve: {
        alias: entries,
        // `neutral` has no main fields. `@vue/devtools-api` is external in the neutral builds,
        // so this is only for the browser and global builds (the same order as @rollup/plugin-node-resolve)
        ...(format === 'cjs' || isBundlerESMBuild
          ? {}
          : { mainFields: ['module', 'main'] })
      },
      transform: {
        define: defines
      },
      optimization: {
        // do not inline the constants, as Rollup
        inlineConst: false
      },
      experimental: {
        // do not write the comments that mark the modules (`// packages/...`)
        attachDebugInfo: 'none'
      },
      plugins: [
        // the v11 packages have never had the `const enum`s as runtime objects
        inlineConstEnums(),
        ...replacer,
        {
          name: 'write-stub',
          async writeBundle() {
            const stub = stubs[rawFile]
            if (!stub) return

            const contents =
              format === 'cjs'
                ? `module.exports = require('../${rawFile}')`
                : `export * from '../${rawFile}'`

            await fs.writeFile(resolve(`dist/${stub}`), contents)
            console.log(`created stub ${pc.bold(`dist/${stub}`)}`)
          }
        }
      ],
      output,
      onwarn: (warning, warn) => {
        if (!/Circular/.test(warning.message)) {
          warn(warning)
        }
      },
      treeshake: {
        moduleSideEffects: false
      }
    }

    return {
      format,
      file,
      minify,
      terserModule: /^esm/.test(format),
      options: { ...options, output }
    }
  }

  function createProductionConfig(format: string): BuildConfig {
    const extension = format === 'cjs' || format === 'mjs' ? format : 'js'
    const descriptor = format === 'cjs' || format === 'mjs' ? '' : `.${format}`
    return createConfig(format, {
      file: `dist/${name}${descriptor}.prod.${extension}`,
      format: outputConfigs[format].format
    })
  }

  function createMinifiedConfig(format: string): BuildConfig {
    return createConfig(
      format,
      {
        file: outputConfigs[format].file.replace(/\.js$/, '.prod.js'),
        format: outputConfigs[format].format
      },
      true
    )
  }

  function resolveReplacements(
    name: string,
    isProduction: boolean,
    isBundlerESMBuild: boolean,
    isBrowserESMBuild: boolean,
    isBrowserBuild: boolean,
    isGlobalBuild: boolean,
    isNodeBuild: boolean,
    isRuntimeOnlyBuild: boolean,
    isLite: boolean,
    bundleFilename: string
  ): Record<string, string> {
    const replacements: Record<string, string> = {
      __COMMIT__: `"${commit}"`,
      __VERSION__: `'${masterVersion}'`,
      // the ESM builds for Node.js (`*.node.mjs`) keep the development code for NODE_ENV,
      // as the bundler builds do. Devtools are not in any build for Node.js
      __DEV__:
        ['vue-i18n', 'petite-vue-i18n'].includes(name) &&
        isNodeBuild &&
        !isBundlerESMBuild
          ? 'false' // tree-shake devtools
          : isBundlerESMBuild
            ? // preserve to be handled by bundlers
              `(process.env.NODE_ENV !== 'production')`
            : // hard coded dev/prod builds
              String(!isProduction),
      // this is only used during Vue's internal tests
      __TEST__: `false`,
      // If the build is expected to run directly in the browser (global / esm builds)
      __BROWSER__: String(isBrowserBuild),
      __GLOBAL__: String(isGlobalBuild),
      // for runtime only
      __RUNTIME__: String(isRuntimeOnlyBuild),
      // bundle filename
      __BUNDLE_FILENAME__: `'${bundleFilename}'`,
      __ESM_BUNDLER__: String(isBundlerESMBuild),
      __ESM_BROWSER__: String(isBrowserESMBuild),
      // is targeting Node (SSR)?
      __NODE_JS__: String(isNodeBuild),
      // for lite version
      __LITE__: String(isLite),
      // feature flags
      __FEATURE_FULL_INSTALL__: isBundlerESMBuild
        ? `__VUE_I18N_FULL_INSTALL__`
        : `true`,
      __FEATURE_LEGACY_API__: isBundlerESMBuild
        ? `__VUE_I18N_LEGACY_API__`
        : `true`,
      __FEATURE_PROD_VUE_DEVTOOLS__:
        ['vue-i18n', 'petite-vue-i18n'].includes(name) && isNodeBuild
          ? 'false' // tree-shake devtools
          : isBundlerESMBuild
            ? // bundlers define the flag (or Vue's bundler build sets it at runtime), but Node.js
              // loading a bundler build directly has neither, so read it only when it is defined
              `(typeof __VUE_PROD_DEVTOOLS__ !== 'undefined' && __VUE_PROD_DEVTOOLS__)`
            : `false`,
      __FEATURE_PROD_INTLIFY_DEVTOOLS__: isBundlerESMBuild
        ? `__INTLIFY_PROD_DEVTOOLS__`
        : `false`,
      __FEATURE_DROP_MESSAGE_COMPILER__: isBundlerESMBuild
        ? `__INTLIFY_DROP_MESSAGE_COMPILER__`
        : `false`,
      ...(isProduction && isBrowserBuild
        ? {
            'emitError(': `/*#__PURE__*/ emitError(`,
            'createCompileError(': `/*#__PURE__*/ createCompileError(`,
            'throw createCoreError(': `throw Error(`,
            'throw createI18nError(': `throw Error(`
          }
        : {})
    }
    Object.keys(replacements).forEach(key => {
      if (key in process.env) {
        replacements[key] = process.env[key] as string
      }
    })
    return replacements
  }
}
