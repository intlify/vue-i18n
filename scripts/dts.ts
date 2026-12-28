import MagicString from 'magic-string'
import { existsSync, promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { dts } from 'rolldown-plugin-dts'
import { omitFullMembers } from './petite-types'
import { generateVueInjectionModuleAugmentation } from './vue-injection-types'

import type { RolldownOptions, Plugin } from 'rolldown'

const require = createRequire(import.meta.url)
const __dirname = fileURLToPath(new URL('.', import.meta.url))
const packagesDir = path.resolve(__dirname, '../packages')
const appendTypesMarker =
  '// --- THE CONTENT BELOW THIS LINE WILL BE APPENDED TO DTS FILE IN DIST DIRECTORY --- //'

function resolveExternal(packageName: string) {
  const pkg = require(`${packagesDir}/${packageName}/package.json`)
  return [
    ...Object.keys(pkg.dependencies || {}),
    ...Object.keys(pkg.devDependencies || {}),
    ...Object.keys(pkg.peerDependencies || {}),
    // NOTE(kazupon): crrently, rolldown-plugin-dts cannot handle subpath imports correctly (e.g. 'pkg/subpath')
    ...(packageName === 'petite-vue-i18n' ? ['@intlify/vue-i18n-core/petite'] : [])
  ]
}

export async function createDtsConfig(targets: string[]): Promise<Record<string, RolldownOptions>> {
  if (!existsSync(path.resolve(__dirname, '../temp/packages'))) {
    console.warn('no temp dts files found. run `pnpm build` first')
    process.exit(1)
  }

  const packages = await fs.readdir(path.resolve(__dirname, '../temp/packages'))
  const targetPackages = targets ? packages.filter(pkg => targets.includes(pkg)) : packages

  const entries = targetPackages.map(pkg => ({ pkg, input: 'index', output: pkg }))
  if (targetPackages.includes('vue-i18n-core')) {
    // `@intlify/vue-i18n-core/petite`
    entries.push({ pkg: 'vue-i18n-core', input: 'petite', output: 'petite-vue-i18n-core' })
  }

  return entries.reduce(
    (acc, { pkg, input, output }) => {
      const key = `packages/${pkg}/dist/${output}.d.ts`
      acc[key] = {
        input: path.resolve(__dirname, `../temp/packages/${pkg}/src/${input}.d.ts`),
        output: {
          file: path.resolve(__dirname, `../packages/${pkg}/dist/${output}.d.ts`),
          format: 'es'
        },
        external: resolveExternal(pkg),
        plugins: [
          ...(input === 'petite' ? [petiteComposer()] : []),
          dts(),
          ...(pkg === 'vue-i18n' || pkg === 'petite-vue-i18n' ? [appendTypes(pkg)] : [])
        ],
        onwarn(warning, warn) {
          if (warning.code === 'UNRESOLVED_IMPORT' && !warning.exporter?.startsWith('.')) {
            return
          }
          if (warning.code === 'PLUGIN_TIMINGS') {
            return
          }
          warn(warning)
        }
      }
      return acc
    },
    Object.create(null) as Record<string, RolldownOptions>
  )
}

function appendTypes(pkg: string): Plugin {
  return {
    name: 'append-types',
    async renderChunk(code) {
      const template = path.resolve(__dirname, `../packages/${pkg}/src/vue.d.ts`)
      const s = new MagicString(code)
      const ts = await fs.readFile(template, 'utf-8')
      const data = extractAppendedTypes(ts, template)

      if (pkg === 'vue-i18n') {
        const source = path.resolve(__dirname, '../packages/vue-i18n/src/vue.ts')
        const vueTypes = await fs.readFile(source, 'utf-8')
        s.append(`\n\n\n${generateVueInjectionModuleAugmentation(vueTypes)}${data}\nexport { }`)
      } else {
        s.append(`\n` + data + `\n` + `export { }`)
      }

      return s.toString()
    }
  }
}

function extractAppendedTypes(source: string, filename: string): string {
  const markerIndex = source.indexOf(appendTypesMarker)
  if (markerIndex === -1) {
    throw new Error(`Append types marker not found in ${filename}`)
  }
  return source.slice(markerIndex + appendTypesMarker.length)
}

function petiteComposer(): Plugin {
  return {
    name: 'petite-composer',
    transform(code, id) {
      if (path.basename(id) === 'composer.d.ts') {
        return omitFullMembers(code)
      }
    }
  }
}
