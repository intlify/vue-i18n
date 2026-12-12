import { minify as minifyOxc } from 'oxc-minify'
import assert from 'node:assert'
import { promises as fs } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pc from 'picocolors'
import { entries } from './aliases'
import { replacePlugin } from 'rolldown/plugins'

import type { OutputOptions, Plugin, RolldownOptions } from 'rolldown'

const require = createRequire(import.meta.url)
const __dirname = fileURLToPath(new URL('.', import.meta.url))

const masterVersion = require('../package.json').version
const packagesDir = path.resolve(__dirname, '../packages')

export function createConfigsForPackage({
  target,
  commit,
  formats,
  devOnly = false,
  prodOnly = false,
  sourceMap = false
  // localDev = false,
  // inlineDeps = false
}: {
  target: string
  commit: string
  formats?: string[]
  devOnly?: boolean
  prodOnly?: boolean
  sourceMap?: boolean
  localDev?: boolean
  inlineDeps?: boolean
}): RolldownOptions[] {
  const packageDir = path.resolve(packagesDir, target)
  const resolve = (p: string) => path.resolve(packageDir, p)
  const pkg = require(resolve(`package.json`))
  const packageOptions = (pkg.buildOptions || {}) as {
    name: string
    formats?: string[]
    prod?: boolean
    enableNonBrowserBranches?: boolean
  }
  const name = path.basename(packageDir)

  const banner = `/**
* ${pkg.name} v${pkg.version}
* (c) 2016-present ${pkg.author.name} and contributors
* @license ${pkg.license}
**/`

  function resolveStubs(name: string, ns = '') {
    return {
      [`dist/${ns}${name}.js`]: `${ns}${name}.esm-bundler.js`,
      [`dist/${ns}${name}.runtime.js`]: `${ns}${name}.runtime.esm-bundler.js`
    }
  }

  function resolveOutputConfigs(name: string, ns = ''): Record<string, OutputOptions> {
    return {
      mjs: {
        file: resolve(`dist/${ns}${name}.js`),
        format: `es`
      },
      'mjs-node': {
        file: resolve(`dist/${ns}${name}.node.js`),
        format: `es`
      },
      browser: {
        file: resolve(`dist/${ns}${name}.esm-browser.js`),
        format: `es`
      },
      global: {
        file: resolve(`dist/${ns}${name}.global.js`),
        format: `iife`
      },
      // runtime-only builds, for '@intlify/core' and 'vue-i18n' package only
      'mjs-runtime': {
        file: resolve(`dist/${ns}${name}.runtime.js`),
        format: `es`
      },
      'mjs-node-runtime': {
        file: resolve(`dist/${ns}${name}.runtime.node.js`),
        format: `es`
      },
      'browser-runtime': {
        file: resolve(`dist/${ns}${name}.runtime.esm-browser.js`),
        format: 'es'
      },
      'global-runtime': {
        file: resolve(`dist/${ns}${name}.runtime.global.js`),
        format: 'iife'
      }
    }
  }

  let stubs = resolveStubs(name)
  if (name === 'vue-i18n-core') {
    stubs = Object.assign({}, stubs, resolveStubs(name, 'petite-'))
  }

  const outputConfigs = resolveOutputConfigs(name)

  const resolvedFormats = (formats || packageOptions.formats || ['esm-bundler'])
    .filter(Boolean)
    .filter((format: string) => outputConfigs[format])

  let packageConfigs = prodOnly
    ? []
    : resolvedFormats.map((format: string) => createConfig(format, outputConfigs[format]))

  const petiteOutputConfigs = name === 'vue-i18n-core' ? resolveOutputConfigs(name, 'petite-') : {}

  if (name === 'vue-i18n-core') {
    packageConfigs = [
      ...packageConfigs,
      ...resolvedFormats.map(format => createConfig(format, petiteOutputConfigs[format]))
    ]
  }

  if (!devOnly) {
    resolvedFormats.forEach((format: string) => {
      if (packageOptions.prod === false) {
        return
      }
      // eslint-disable-next-line regexp/no-unused-capturing-group
      if (/^(global|browser)(-runtime)?/.test(format)) {
        packageConfigs.push(createMinifiedConfig(format, outputConfigs[format]))
        if (name === 'vue-i18n-core') {
          packageConfigs.push(createMinifiedConfig(format, petiteOutputConfigs[format]))
        }
      }
    })
  }

  function createConfig(
    format: string,
    output: OutputOptions,
    plugins: Plugin[] = []
  ): RolldownOptions {
    if (!output) {
      console.log(pc.yellow(`invalid format: "${format}"`))
      process.exit(1)
    }
    const rawFile = output.file

    const isProductionBuild =
      process.env.__DEV__ === 'false' || /\.prod\.[cm]?js$/.test(String(output.file) || '')
    const isBundlerESMBuild = /mjs/.test(format)
    const isBrowserESMBuild = /browser/.test(format) && !packageOptions.enableNonBrowserBranches
    const isNodeBuild = String(output.file).includes('.node.')
    const isGlobalBuild = /global/.test(format)
    const isRuntimeOnlyBuild = /runtime/.test(format)
    const isLite = /petite-vue-i18n/.test(String(output.file))

    // output.dir = resolve('dist')
    output.sourcemap = sourceMap
    output.banner = banner
    output.externalLiveBindings = false
    if (name === 'vue-i18n' || name === 'vue-i18n-core' || name === 'petite-vue-i18n') {
      output.globals = {
        vue: 'Vue',
        '@vue/devtools-api': 'VueDevtoolsApi'
      }
    }
    if (isGlobalBuild) {
      output.name = packageOptions.name
      // a global build is a script, not an ES module: make the code in its IIFE strict, as the ES module builds are.
      // `output.strict` would put the directive at the top of the file, which does not work when the file is
      // concatenated after another script
      output.intro = `'use strict';`
    }

    const entryFile =
      name !== 'vue-i18n-core'
        ? /runtime/.test(format)
          ? `src/runtime.ts`
          : `src/index.ts`
        : !/petite-vue-i18n/.test(String(output.file))
          ? `src/index.ts`
          : `src/petite.ts`

    function resolveDefine() {
      const defines: Record<string, string> = {
        __COMMIT__: `"${commit}"`,
        __VERSION__: `'${masterVersion}'`,
        // this is only used during Vue's internal tests
        __TEST__: `false`,
        // If the build is expected to run directly in the browser (global / esm builds)
        __BROWSER__: String(isBrowserESMBuild),
        __GLOBAL__: String(isGlobalBuild),
        // for runtime only
        __RUNTIME__: String(isRuntimeOnlyBuild),
        // bundle filename
        // __BUNDLE_FILENAME__: `'${path.parse(String(output.file || '')).base || ''}'`,
        __ESM_BUNDLER__: String(isBundlerESMBuild),
        __ESM_BROWSER__: String(isBrowserESMBuild),
        // is targeting Node (SSR)?
        __NODE_JS__: String(isNodeBuild),
        // for lite version
        __LITE__: String(isLite),
        // feature flags
        __FEATURE_FULL_INSTALL__: isBundlerESMBuild ? `__VUE_I18N_FULL_INSTALL__` : `true`,
        // Node.js has no Vue devtools, and does not define `__VUE_PROD_DEVTOOLS__`
        __FEATURE_PROD_VUE_DEVTOOLS__: isNodeBuild
          ? 'false' // tree-shake devtools
          : isBundlerESMBuild
            ? // bundlers define the flag (or Vue's bundler build sets it at runtime), but Node.js
              // loading a bundler build directly has neither, so read it only when it is defined
              `(typeof __VUE_PROD_DEVTOOLS__ !== 'undefined' && __VUE_PROD_DEVTOOLS__)`
            : `false`,
        __FEATURE_DROP_MESSAGE_COMPILER__: isBundlerESMBuild
          ? `__INTLIFY_DROP_MESSAGE_COMPILER__`
          : `false`
      }

      // `__DEV__` is an identifier, so `transform.define` replaces it in the AST.
      // Do not replace it as text: a plugin of Rolldown sees the TypeScript source, where a
      // statement that starts with `__DEV__` would join the line before it:
      //   const a = cond ? x : true
      //   __DEV__ && check()          // -> `true(process.env.NODE_ENV !== 'production') && check()`
      defines.__DEV__ = isBundlerESMBuild
        ? ['vue-i18n', 'petite-vue-i18n'].includes(name) && isNodeBuild
          ? 'false' // tree-shake devtools
          : // preserve to be handled by bundlers
            `(process.env.NODE_ENV !== 'production')`
        : // hard coded dev/prod builds
          String(!isProductionBuild)

      // allow inline overrides like
      // __LITE__=true pnpm build core-base
      Object.keys(defines).forEach(key => {
        if (key in process.env) {
          const value = process.env[key]
          assert(typeof value === 'string')
          defines[key] = value
        }
      })

      return defines
    }

    function resolveReplace() {
      const replacements: Record<string, string> = {}

      // the call patterns of the production builds for browsers (ES modules and global) stay text
      // replacements. their values do not start with `(`, so they cannot join the line before them
      if (isProductionBuild && (isBrowserESMBuild || isGlobalBuild)) {
        Object.assign(replacements, {
          'emitError(': `/*#__PURE__*/ emitError(`,
          'createCompileError(': `/*#__PURE__*/ createCompileError(`,
          'throw createCoreError(': `throw Error(`,
          'throw createI18nError(': `throw Error(`
        })
      }

      if (Object.keys(replacements).length) {
        return [
          replacePlugin(replacements, {
            preventAssignment: true,
            // the keys end with `(`, so the default delimiters (`\b` on both sides) miss a call with a line
            // break after `(`, such as the one of `throw createI18nError(` in `useI18n()`. the lookbehind keeps
            // PURE comments off function declarations, where Rolldown ignores them
            delimiters: ['\\b(?<!function )', '']
          })
        ]
      } else {
        return []
      }
    }

    function resolveExternal() {
      return isGlobalBuild || isBrowserESMBuild
        ? ['vue'] // packageOptions.enableNonBrowserBranches
        : // ? packageOptions.enableFullBundleForEsmBrowser && isBrowserESMBuild
          //   ? []
          //   : ['vue'] // packageOptions.enableNonBrowserBranches
          // Node / esm-bundler builds. Externalize everything.
          [...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.peerDependencies || {})]
    }

    return {
      input: resolve(entryFile),
      // Global and Browser ESM builds inlines everything so that they can be
      // used alone.
      external: resolveExternal(),
      // `neutral` keeps `process.env.NODE_ENV` in the bundler and Node.js builds,
      // which Rolldown replaces at build time for the `browser` platform
      platform: isBundlerESMBuild ? 'neutral' : 'browser',
      resolve: {
        alias: entries
      },
      transform: {
        define: resolveDefine()
      },
      plugins: [
        ...resolveReplace(),
        ...plugins,
        {
          name: 'write-stub',
          async writeBundle() {
            if (rawFile == null) {
              return
            }
            const filename = path.basename(rawFile)
            const stub = stubs[`dist/${filename}`]
            if (!stub) {
              return
            }

            const contents = `export * from './${filename}'`

            const fullpath = path.join('packages', target, 'dist', path.basename(stub))
            await fs.writeFile(fullpath, contents)
            console.log(`created stub ${pc.bold(fullpath)}`)
          }
        }
      ],
      output,
      treeshake: {
        moduleSideEffects: false
      }
    }
  }

  function createMinifiedConfig(format: string, output: OutputOptions): RolldownOptions {
    const newOutput: OutputOptions = {
      file: String(output.file).replace(/\.js$/, '.prod.js'),
      format: output.format,
      // the oxc-minify plugin minifies the chunk in `renderChunk`. Rolldown's own minifier runs after it
      // ('dce-only' by default since Rolldown 1.0.0-rc.7) and would print the code again with whitespace
      minify: false
      // minify: {
      //   compress: {
      //     target: 'es2015'
      //   },
      //   mangle: true
      // }
    }
    return createConfig(format, newOutput, [
      {
        name: 'oxc-minify',
        async renderChunk(contents, _, { file }) {
          // @ts-expect-error
          const { code } = await minifyOxc(file, contents, {
            compress: {
              // TODO: enable 2016+ compression
              target: 'es2015'
            },
            // TODO: we might not need to safari10 target
            // safari10: true,
            mangle: true
          })
          return { code: banner + code, map: null }
        }
      }
    ])
  }

  return packageConfigs
}
