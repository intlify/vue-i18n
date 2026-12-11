// Minifies a written bundle with terser, in a worker thread.
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { parentPort } from 'node:worker_threads'
import { minify } from 'terser'

parentPort.on('message', async ({ file, options, sourceMap }) => {
  try {
    const code = await fs.readFile(file, 'utf8')
    const mapFile = `${file}.map`
    const result = await minify(code, {
      ...options,
      // chain the map that Rolldown wrote, so that the map of the minified file points to the sources
      sourceMap: sourceMap
        ? {
            content: await fs.readFile(mapFile, 'utf8'),
            url: path.basename(mapFile)
          }
        : false
    })
    await fs.writeFile(file, result.code)
    if (sourceMap) {
      await fs.writeFile(mapFile, result.map)
    }
    parentPort.postMessage({ file })
  } catch (e) {
    parentPort.postMessage({ error: String((e && e.stack) || e) })
  }
})
