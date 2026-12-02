// utils
vi.mock('@intlify/shared', async () => {
  const actual = await vi.importActual<object>('@intlify/shared')
  return {
    ...actual,
    warn: vi.fn()
  }
})

import { baseCompile } from '@intlify/message-compiler'
import { isMessageAST } from '../src/ast'
import { clearCompileCache, compile } from '../src/compilation'
import { createMessageContext as context } from '../src/runtime'

const DEFAULT_CONTEXT = { locale: 'en', key: 'key' }

beforeEach(() => {
  clearCompileCache()
})

describe('isMessageAST', () => {
  describe('basic AST', () => {
    test('should be true', () => {
      expect(isMessageAST({ type: 0, body: '' })).toBe(true)
    })
  })

  describe('minify AST', () => {
    test('should be true', () => {
      expect(isMessageAST({ type: 0, b: '' })).toBe(true)
    })
  })

  describe('not message compiler AST format', () => {
    test('should be false', () => {
      expect(isMessageAST({ b: '' })).toBe(false)
    })
  })
})

describe('compile', () => {
  test('basic', () => {
    const msg = compile('hello {name}!', DEFAULT_CONTEXT)
    const ctx = context({
      named: { name: 'kazupon' }
    })
    expect(msg(ctx)).toBe('hello kazupon!')
  })

  describe('AST', () => {
    test('basic', () => {
      const { ast } = baseCompile('hello {name}!', {
        location: false,
        jit: true
      })
      const msg = compile(ast, DEFAULT_CONTEXT)
      const ctx = context({
        named: { name: 'kazupon' }
      })
      expect(msg(ctx)).toBe('hello kazupon!')
    })

    test('minify', () => {
      const { ast } = baseCompile('hello {name}!', {
        location: false,
        jit: true,
        minify: true
      })
      const msg = compile(ast, DEFAULT_CONTEXT)
      const ctx = context({
        named: { name: 'kazupon' }
      })
      expect(msg(ctx)).toBe('hello kazupon!')
    })
  })

  test('list issue', () => {
    const { ast } = baseCompile('hello {0}!', {
      location: false,
      jit: true,
      minify: true
    })
    const msg = compile(ast, DEFAULT_CONTEXT)
    const ctx = context({
      list: ['kazupon']
    })
    expect(msg(ctx)).toBe('hello kazupon!')
  })

  test('error', () => {
    let occured = false
    compile('hello {name!', {
      ...DEFAULT_CONTEXT,
      onError: () => (occured = true)
    })
    expect(occured).toBe(true)
  })

  describe('cache', () => {
    test('reuses the compiled message of a source', () => {
      const msg = compile('hello {name}!', DEFAULT_CONTEXT)
      expect(compile('hello {name}!', DEFAULT_CONTEXT)).toBe(msg)
      expect(
        compile('hello {name}!', {
          locale: 'ja',
          key: 'other',
          onCacheKey: source => `ja:other:${source}`
        })
      ).toBe(msg)
      expect(compile('hi {name}!', DEFAULT_CONTEXT)).not.toBe(msg)
    })

    test('reuses the compiled message of an AST with a cache key', () => {
      const { ast } = baseCompile('hello {name}!', {
        location: false,
        jit: true,
        onCacheKey: source => source
      })
      const msg = compile(ast, DEFAULT_CONTEXT)
      expect(compile(ast, DEFAULT_CONTEXT)).toBe(msg)
      expect(msg(context({ named: { name: 'kazupon' } }))).toBe(
        'hello kazupon!'
      )

      clearCompileCache()
      expect(compile(ast, DEFAULT_CONTEXT)).not.toBe(msg)
    })

    test('compiles again after clearCompileCache', () => {
      const msg = compile('hello {name}!', DEFAULT_CONTEXT)
      clearCompileCache()

      const compiled = compile('hello {name}!', DEFAULT_CONTEXT)
      expect(compiled).not.toBe(msg)
      expect(compile('hello {name}!', DEFAULT_CONTEXT)).toBe(compiled)
    })

    test('does not cache a message that fails to compile', () => {
      const onError = vi.fn<() => void>()
      const msg = compile('hello {name!', { ...DEFAULT_CONTEXT, onError })
      expect(compile('hello {name!', { ...DEFAULT_CONTEXT, onError })).not.toBe(
        msg
      )
      expect(onError).toHaveBeenCalledTimes(2)
    })
  })
})
