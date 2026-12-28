/*
Produces production builds and stitches together d.ts files.

To specify the package to build, simply pass its name and the desired build
formats to output (defaults to `buildOptions.formats` specified in that package,
or "esm,cjs"):

```
# name supports fuzzy match. will build all packages with name containing "core-base":
pnpm build core-base

# specify the format to output
pnpm build core --formats cjs
```
*/

import { Extractor, ExtractorConfig } from '@microsoft/api-extractor'
import { compress } from 'brotli'
import { execa } from 'execa'
import { globby } from 'globby'
import minimist from 'minimist'
import { promises as fs } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { Worker } from 'node:worker_threads'
import { gzip as _gzip } from 'node:zlib'
import pc from 'picocolors'
import { rimrafSync } from 'rimraf'
import { rolldown } from 'rolldown'
import { toPetiteTypes } from './petite-types'
import { createConfigsForPackage } from './rolldown'
import {
  targets as allTargets,
  checkSizeDistFiles,
  fuzzyMatchTarget,
  readJson
} from './utils'

import type { BuildConfig } from './rolldown'

const gzip = promisify(_gzip)
const require = createRequire(import.meta.url)
const __dirname = fileURLToPath(new URL('.', import.meta.url))
const rootDir = path.resolve(__dirname, '..')

async function main() {
  const args = minimist(process.argv.slice(2))
  let targets = args._
  const formats = args.formats || args.f
  const devOnly = args.devOnly || args.d
  const prodOnly = !devOnly && (args.prodOnly || args.p)
  const sourceMap = args.sourcemap || args.s
  const isRelease = args.release
  const buildTypes = args.t || args.types
  const buildAllMatching = args.all || args.a
  const { stdout } = await execa('git', ['rev-parse', 'HEAD'])
  const commit = stdout.slice(0, 7)

  targets = targets.length
    ? await fuzzyMatchTarget(targets, buildAllMatching)
    : await allTargets()

  const configs: BuildConfig[] = []
  const builtTargets: string[] = []
  for (const target of targets) {
    const pkgDir = path.resolve(rootDir, `packages/${target}`)
    const pkg = await readJson(`${pkgDir}/package.json`)

    // only build published packages for release
    if (isRelease && pkg.private) {
      continue
    }

    // if building a specific format, do not remove dist.
    if (!formats) {
      rimrafSync(`${pkgDir}/dist`)
    }

    const env =
      (pkg.buildOptions && pkg.buildOptions.env) ||
      (devOnly ? 'development' : 'production')
    builtTargets.push(target)
    configs.push(
      ...createConfigsForPackage({
        target,
        commit,
        env,
        formats: formats ? String(formats).split(',') : undefined,
        prodOnly,
        sourceMap: !!sourceMap
      })
    )
  }

  await buildAll(configs)
  await minifyAll(
    configs.filter(c => c.minify),
    !!sourceMap
  )

  if (buildTypes) {
    await emitDeclarations()
    await checkDeclarations()
    await rollupTypes(builtTargets)
    // the declarations are only the input of API Extractor
    rimrafSync(path.resolve(rootDir, 'temp/dts'))
  }

  await checkAllSizes(builtTargets)

  async function buildAll(configs: BuildConfig[]) {
    await Promise.all(
      configs.map(async c => {
        const bundle = await rolldown(c.options)
        try {
          await bundle.write(c.options.output)
        } finally {
          await bundle.close()
        }
        console.log(
          pc.green(`created ${pc.bold(path.relative(rootDir, c.file))}`)
        )
      })
    )
  }

  // terser minifies the written files in worker threads, with the same options as before
  // (`module` is false for every format name of the packages)
  async function minifyAll(configs: BuildConfig[], sourceMap: boolean) {
    if (!configs.length) return
    const queue = configs.slice()
    const worker = path.resolve(__dirname, './terser-worker.mjs')
    await Promise.all(
      Array.from(
        { length: Math.min(os.cpus().length, queue.length) },
        async () => {
          const w = new Worker(worker)
          try {
            for (let c = queue.shift(); c; c = queue.shift()) {
              const file = c.file
              await new Promise<void>((resolve, reject) => {
                w.once('message', (m: { error?: string }) =>
                  m.error ? reject(new Error(`${file}: ${m.error}`)) : resolve()
                )
                w.once('error', reject)
                w.postMessage({
                  file,
                  sourceMap,
                  options: {
                    module: c!.terserModule,
                    compress: { ecma: 2015 },
                    safari10: true
                  }
                })
              })
              w.removeAllListeners('error')
            }
          } finally {
            await w.terminate()
          }
        }
      )
    )
  }

  // `tsc` writes the declarations of the whole program once, in `temp/dts`
  async function emitDeclarations() {
    rimrafSync(path.resolve(rootDir, 'temp/dts'))
    await execa('tsc', ['-p', path.resolve(rootDir, 'tsconfig.build.json')], {
      stdio: 'inherit',
      cwd: rootDir,
      preferLocal: true
    })
  }

  // API Extractor 7.15.2 reads the declarations with its own TypeScript (4.2).
  // It does not stop on the syntax that TypeScript 4.2 cannot parse, such as `export { type A }`:
  // it writes a broken rollup without a warning. So parse them with that TypeScript first.
  async function checkDeclarations() {
    const ts = require(
      require.resolve('typescript', {
        paths: [path.dirname(require.resolve('@microsoft/api-extractor'))]
      })
    ) as typeof import('typescript')
    const files = await globby('temp/dts/**/*.d.ts', {
      cwd: rootDir,
      absolute: true
    })
    // `noResolve` and `noLib`: only the declarations themselves are in the program
    const program = ts.createProgram(files, {
      noResolve: true,
      noLib: true,
      types: []
    })
    const errors = program.getSyntacticDiagnostics().map(d => {
      const { line, character } = d.file!.getLineAndCharacterOfPosition(
        d.start!
      )
      return `${path.relative(rootDir, d.file!.fileName)}:${line + 1}:${character + 1} TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`
    })
    if (errors.length) {
      throw new Error(
        `TypeScript ${ts.version} of API Extractor cannot parse the declarations:\n${errors.join('\n')}`
      )
    }
  }

  async function rollupTypes(targets: string[]) {
    for (const target of targets) {
      const pkgDir = path.resolve(rootDir, `packages/${target}`)
      const pkg = await readJson(`${pkgDir}/package.json`)
      if (!pkg.types) continue

      console.log()
      console.log(
        pc.bold(pc.yellow(`Rolling up type definitions for ${target}...`))
      )

      // build types
      const extractorConfigPath = path.resolve(pkgDir, `api-extractor.json`)
      const extractorConfig =
        ExtractorConfig.loadFileAndPrepare(extractorConfigPath)
      const extractorResult = Extractor.invoke(extractorConfig, {
        localBuild: true,
        showVerboseMessages: true
      })

      if (extractorResult.succeeded) {
        // concat additional d.ts to rolled-up dts
        const typesDir = path.resolve(pkgDir, 'types')
        if (await isExist(typesDir)) {
          const dtsPath = path.resolve(pkgDir, pkg.types)
          const existing = await fs.readFile(dtsPath, 'utf-8')
          const typeFiles = await fs.readdir(typesDir)
          const toAdd = await Promise.all(
            typeFiles.map(file =>
              fs.readFile(path.resolve(typesDir, file), 'utf-8')
            )
          )
          await fs.writeFile(dtsPath, existing + '\n' + toAdd.join('\n'))
        }
        if (target === 'petite-vue-i18n') {
          const dtsPath = path.resolve(pkgDir, pkg.types)
          const types = await fs.readFile(dtsPath, 'utf-8')
          await fs.writeFile(dtsPath, toPetiteTypes(types))
        }
        console.log(pc.bold(pc.green(`API Extractor completed successfully.`)))
      } else {
        console.error(
          `API Extractor completed with ${extractorResult.errorCount} errors` +
            ` and ${extractorResult.warningCount} warnings`
        )
        process.exitCode = 1
      }

      if (['vue-i18n', 'petite-vue-i18n'].includes(target)) {
        console.log()
        console.log(
          pc.bold(pc.yellow(`Appending Vue type definitions for ${target}...`))
        )

        let content = ''

        try {
          content = await fs.readFile(
            path.resolve(pkgDir, 'src/vue.d.ts'),
            'utf-8'
          )
        } catch (e) {
          console.error(
            `Failed in opening Vue type definition file with error code: ${(e as NodeJS.ErrnoException).code}`
          )
          process.exitCode = 1
        }

        try {
          const marker =
            '// --- THE CONTENT BELOW THIS LINE WILL BE APPENDED TO DTS FILE IN DIST DIRECTORY --- //'
          const data = content.slice(content.indexOf(marker) + marker.length)

          await fs.appendFile(path.resolve(pkgDir, `dist/${target}.d.ts`), data)
        } catch (e) {
          console.error('Failed in appending Vue type definitions', e)
          process.exitCode = 1
        }

        console.log(
          pc.bold(
            pc.green(`Appending Vue type definitions completed successfully.`)
          )
        )
      }
    }
  }

  async function isExist(filePath: string) {
    try {
      await fs.access(filePath)
      return true
    } catch {
      return false
    }
  }

  async function checkAllSizes(targets: string[]) {
    if (devOnly) {
      return
    }
    console.log()
    for (const target of targets) {
      await checkSize(target)
    }
    console.log()
  }

  async function checkSize(target: string) {
    const pkgDir = path.resolve(rootDir, `packages/${target}`)
    const files = await checkSizeDistFiles(pkgDir)
    for (const file of files) {
      await checkFileSize(`${pkgDir}/dist/${file}`)
    }
  }

  async function checkFileSize(filePath: string) {
    if (!(await isExist(filePath))) {
      return
    }
    const file = await fs.readFile(filePath)
    const minSize = (file.length / 1024).toFixed(2) + 'kb'
    const gzipped = await gzip(file)
    const gzippedSize = (gzipped.length / 1024).toFixed(2) + 'kb'
    const compressed = compress(file)
    const compressedSize =
      compressed != null ? (compressed.length / 1024).toFixed(2) + 'kb' : 'N/A'
    console.log(
      `📦  ${pc.gray(
        pc.bold(path.basename(filePath))
      )} min:${minSize} / gzip:${gzippedSize} / brotli:${compressedSize}`
    )
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
