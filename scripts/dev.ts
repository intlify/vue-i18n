/*
Run Rolldown in watch mode for development.

To specific the package to watch, simply pass its name and the desired build
formats to watch (defaults to "global"):

```
# name supports fuzzy match. will watch all packages with name containing "core-base"
pnpm dev core-base

# specify the format to output
pnpm dev core --formats cjs

# Can also drop all __DEV__ blocks with:
__DEV__=false pnpm run dev
```
*/

import { execa } from 'execa'
import minimist from 'minimist'
import path from 'node:path'
import pc from 'picocolors'
import { watch } from 'rolldown'
import { createConfigsForPackage } from './rolldown'
import { fuzzyMatchTarget } from './utils'

// eslint-disable-next-line @typescript-eslint/no-floating-promises
;(async () => {
  const args = minimist(process.argv.slice(2))
  const target = args._.length
    ? (await fuzzyMatchTarget(args._))[0]
    : 'vue-i18n'
  const formats = args.formats || args.f
  const sourceMap = args.sourcemap || args.s
  const { stdout } = await execa('git', ['rev-parse', 'HEAD'])
  const commit = stdout.slice(0, 7)

  const configs = createConfigsForPackage({
    target,
    commit,
    env: 'development',
    formats: String(formats || 'global').split(','),
    sourceMap: !!sourceMap
  })

  const watcher = watch(configs.map(c => c.options))
  watcher.on('event', event => {
    if (event.code === 'BUNDLE_END') {
      const files = event.output.map(file => path.relative(process.cwd(), file))
      console.log(
        pc.green(`created ${pc.bold(files.join(', '))} in ${event.duration}ms`)
      )
      return event.result.close()
    }
    if (event.code === 'ERROR') {
      console.error(pc.red(String(event.error)))
      return event.result.close()
    }
  })
})()
