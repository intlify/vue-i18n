// utils
vi.mock('@intlify/shared', async () => {
  const actual = await vi.importActual<object>('@intlify/shared')
  return {
    ...actual,
    warn: vi.fn()
  }
})

import { baseCompile } from '@intlify/message-compiler'
import { isMessageAST, rebuildMangled } from '../src/ast'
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

describe('rebuildMangled', () => {
  // the ASTs as `compile()` makes them in production: without locations, and
  // optimized
  test.each([
    'hello',
    '',
    'hello {name}!',
    'hello {0} and {1}',
    "{''} and {name}",
    "{'literal'} text",
    'hi @:greeting',
    '@.upper:greeting and {name}',
    "@.lower:{'greeting'}",
    '@:{name} and @:{0}',
    'no apples | one apple | {count} apples',
    'zero | one'
  ])('makes the shape of the minify option as new objects: %j', message => {
    const { ast } = baseCompile(message, { location: false, jit: true })
    const source = structuredClone(ast)
    const { ast: minified } = baseCompile(message, {
      location: false,
      jit: true,
      minify: true
    })
    expect(rebuildMangled(ast)).toStrictEqual(minified)
    // the AST is not changed
    expect(ast).toStrictEqual(source)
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

    test('does not make a cache key for a string', () => {
      // a string is cached by itself, so a `cacheKey` on the root of its AST
      // would only keep memory
      const onCacheKey = vi.fn<(source: string) => string>(
        source => `key:${source}`
      )
      const msg = compile('hello {name}, no cache key!', {
        ...DEFAULT_CONTEXT,
        onCacheKey
      })
      expect(msg(context({ named: { name: 'kazupon' } }))).toBe(
        'hello kazupon, no cache key!'
      )
      expect(onCacheKey).not.toHaveBeenCalled()
    })

    test('compiles again after clearCompileCache', () => {
      const msg = compile('hello {name}!', DEFAULT_CONTEXT)
      clearCompileCache()

      const compiled = compile('hello {name}!', DEFAULT_CONTEXT)
      expect(compiled).not.toBe(msg)
      expect(compile('hello {name}!', DEFAULT_CONTEXT)).toBe(compiled)
    })

    test('keeps the messages that are their own key within limits', () => {
      // a default message, such as the key with `fallbackFormat`, and a message of `rt()`
      const ownKey = (source: string) => ({ locale: 'en', key: source })
      const set = vi.spyOn(Map.prototype, 'set')
      const del = vi.spyOn(Map.prototype, 'delete')
      try {
        const normal = compile('hello {name}!', DEFAULT_CONTEXT)
        const first = compile('own 0 {name}', ownKey('own 0 {name}'))
        expect(compile('own 0 {name}', ownKey('own 0 {name}'))).toBe(first)

        // a source of up to 256 chars is cached, and a longer one is not
        const source256 = 'x'.repeat(256)
        compile(source256, ownKey(source256))
        expect(set).toHaveBeenCalledWith(source256, expect.anything())
        const source257 = 'x'.repeat(257)
        compile(source257, ownKey(source257))
        expect(set).not.toHaveBeenCalledWith(source257, expect.anything())

        // after 10000 other ones, the oldest ones are deleted, and compiled again
        for (let i = 1; i <= 10000; i++) {
          compile(`own ${i} {name}`, ownKey(`own ${i} {name}`))
        }
        expect(del).toHaveBeenCalledWith('own 0 {name}')
        expect(del).toHaveBeenCalledWith(source256)
        expect(del).not.toHaveBeenCalledWith('own 1 {name}')
        expect(compile('own 0 {name}', ownKey('own 0 {name}'))).not.toBe(first)

        // the other messages are cached as before
        expect(del).not.toHaveBeenCalledWith('hello {name}!')
        expect(compile('hello {name}!', DEFAULT_CONTEXT)).toBe(normal)
      } finally {
        set.mockRestore()
        del.mockRestore()
      }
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
