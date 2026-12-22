import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { execaSync } from 'execa'
import path from 'node:path'
import { URL } from 'node:url'

const commit = execaSync('git', ['rev-parse', 'HEAD']).stdout.slice(0, 7)
console.log('commit', commit)

const __dirname = path.dirname(new URL(import.meta.url).pathname)

// https://vitejs.dev/config/
export default defineConfig({
  define: {
    __COMMIT__: JSON.stringify(commit),
    // flags in the source of the packages in `resolve.alias`
    __DEV__: true,
    // the code generator makes source maps only when this is `true`
    __NODE_JS__: true
  },
  resolve: {
    alias: {
      '@intlify/message-compiler': path.resolve(
        __dirname,
        '../message-compiler/src/index.ts'
      ),
      '@intlify/shared': path.resolve(__dirname, '../shared/src/index.ts')
    }
  },
  plugins: [vue()]
})
