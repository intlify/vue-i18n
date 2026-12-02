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
import { StaticMessageSymbol } from '../src/symbols'

import type { StaticMessage } from '../src/symbols'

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

  describe('static messages', () => {
    const staticText = (msg: unknown) =>
      (msg as StaticMessage)[StaticMessageSymbol]
    const toAST = (source: string, cache = true) =>
      baseCompile(source, {
        location: false,
        jit: true,
        onCacheKey: cache ? source => `static:${source}` : undefined
      }).ast

    test('registers the text of a cached message without placeholders', () => {
      expect(staticText(compile(toAST('hello world!'), DEFAULT_CONTEXT))).toBe(
        'hello world!'
      )
      expect(
        staticText(compile(toAST("hello {'{world}'}"), DEFAULT_CONTEXT))
      ).toBe('hello {world}')
      expect(staticText(compile(toAST(''), DEFAULT_CONTEXT))).toBe('')
    })

    test.each([
      'hello {name}!',
      'hello {0}!',
      'apple | apples',
      '@:hello',
      'hello @.upper:name'
    ])('does not register %s', source => {
      expect(
        staticText(compile(toAST(source), DEFAULT_CONTEXT))
      ).toBeUndefined()
    })

    test('does not register a message that is not cached', () => {
      expect(
        staticText(compile(toAST('hello world!', false), DEFAULT_CONTEXT))
      ).toBeUndefined()

      const onError = vi.fn<() => void>()
      expect(
        staticText(compile('hello {name!', { ...DEFAULT_CONTEXT, onError }))
      ).toBeUndefined()
      expect(onError).toHaveBeenCalled()
    })
  })
})
