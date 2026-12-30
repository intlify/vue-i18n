import { parse, resolveValue, resolveWithKeyValue } from '../src/resolver'
import { ast } from './fixtures/ast'

test('parse', () => {
  expect(parse('a')).toEqual(['a'])
  expect(parse('A')).toEqual(['A'])
  expect(parse('0')).toEqual(['0'])
  expect(parse('-1')).toEqual(['-1'])
  expect(parse('_')).toEqual(['_'])
  expect(parse('-')).toEqual(['-'])
  expect(parse('[')).toBeUndefined()
  expect(parse(']')).toBeUndefined()
  expect(parse('(')).toEqual(['('])
  expect(parse(')')).toEqual([')'])
  expect(parse('{')).toEqual(['{'])
  expect(parse('}')).toEqual(['}'])
  expect(parse('<')).toEqual(['<'])
  expect(parse('>')).toEqual(['>'])
  expect(parse('"')).toBeUndefined()
  expect(parse("'")).toBeUndefined()
  expect(parse('.')).toBeUndefined()
  expect(parse(';')).toEqual([';'])
  expect(parse(':')).toEqual([':'])
  expect(parse('=')).toEqual(['='])
  expect(parse('|')).toEqual(['|'])
  expect(parse('*')).toEqual(['*'])
  expect(parse('+')).toEqual(['+'])
  expect(parse('?')).toEqual(['?'])
  expect(parse('/')).toEqual(['/'])
  expect(parse(',')).toEqual([','])
  expect(parse('~')).toEqual(['~'])
  expect(parse('`')).toEqual(['`'])
  expect(parse('@')).toEqual(['@'])
  expect(parse('#')).toEqual(['#'])
  expect(parse('`')).toEqual(['`'])
  expect(parse('@')).toEqual(['@'])
  expect(parse('#')).toEqual(['#'])
  expect(parse('%')).toEqual(['%'])
  expect(parse('^')).toEqual(['^'])
  expect(parse('&')).toEqual(['&'])
  expect(parse('\n')).toEqual([])
  expect(parse('\t')).toEqual([])
  expect(parse('$')).toEqual(['$'])
  expect(parse('_a')).toEqual(['_a'])
  expect(parse('$a')).toEqual(['$a'])
  expect(parse('ab')).toEqual(['ab'])
  expect(parse('Ab')).toEqual(['Ab'])
  expect(parse('10')).toEqual(['10'])
  expect(parse('00')).toEqual(['00'])
  expect(parse('"a"')).toBeUndefined()
  expect(parse("'a'")).toBeUndefined()
  expect(parse('[]')).toBeUndefined()
  expect(parse('[0]')).toEqual(['0'])
  expect(parse('["0"]')).toEqual(['0'])
  expect(parse('[99]')).toEqual(['99'])
  expect(parse('()')).toEqual(['()'])
  expect(parse('(0)')).toEqual(['(0)'])
  expect(parse('{}')).toEqual(['{}'])
  expect(parse('{0}')).toEqual(['{0}'])
  expect(parse('${name}')).toEqual(['${name}'])
  expect(parse('tag`Hello ${ a + b } world ${ a * b}`')).toEqual([
    'tag`Hello ${ a + b } world ${ a * b}`'
  ])
  expect(parse('a-b')).toEqual(['a-b'])
  expect(parse('a+b')).toEqual(['a+b'])
  expect(parse('a_b')).toEqual(['a_b'])
  expect(parse('a.b')).toEqual(['a', 'b'])
  expect(parse('a b')).toEqual(['a b'])
  expect(parse('a[0]')).toEqual(['a', '0'])
  expect(parse('a.b.c')).toEqual(['a', 'b', 'c'])
  expect(parse('a.b. c')).toEqual(['a', 'b', ' c']) // TODO:
  expect(parse('a.b [0]')).toEqual(['a', 'b ', '0']) // TODO:
  expect(parse('a.b[0].c')).toEqual(['a', 'b', '0', 'c'])
  expect(parse('a.b[a].c')).toEqual(['a', 'b', '*a', 'c'])
  expect(parse('a.b["a"].c')).toEqual(['a', 'b', 'a', 'c'])
  expect(parse(`a['it\\'s'].b`)).toEqual(['a', "it's", 'b'])
  expect(parse('a["say \\"hi\\""].b')).toEqual(['a', 'say "hi"', 'b'])
  expect(parse(`a['b\\c']`)).toEqual(['a', 'b\\c'])
  expect(parse(`a["it\\'s"]`)).toEqual(['a', "it\\'s"])
  expect(parse(`a['b' + 'c']`)).toEqual(['a', "*'b' + 'c'"])
  expect(parse('a.b[].c')).toBeUndefined()
  expect(parse('a.b[a.b[a[0]]].c')).toEqual(['a', 'b', '*a.b[a[0]]', 'c'])
  expect(parse('a\\b')).toEqual(['a\\b'])
  expect(parse('a\nb')).toBeUndefined()
  expect(parse('a\tb')).toBeUndefined()
  expect(parse('a..b')).toBeUndefined()
  expect(parse('a.$b')).toEqual(['a', '$b'])
  expect(parse('1+1')).toEqual(['1+1'])
  expect(parse('hi ${name}!')).toEqual(['hi ${name}!'])
  expect(parse('あ')).toEqual(['あ'])
  expect(parse('あ.い')).toEqual(['あ', 'い'])
  expect(parse('🌐')).toEqual(['🌐'])
  expect(parse('👨‍👩‍👧‍👦')).toEqual(['👨‍👩‍👧‍👦'])
  expect(parse('💁🏽‍♀️')).toEqual(['💁🏽‍♀️'])
  expect(parse('🌐.🌐')).toEqual(['🌐', '🌐'])
  // long identifiers
  const long = 'abcdefghijklmnopqrstuvwxyz'.repeat(40)
  expect(parse(`${long}.${long}`)).toEqual([long, long])
  expect(parse(`${long}[0].${long}`)).toEqual([long, '0', long])
  expect(parse(`\t${long}\t.\t${long}\t`)).toEqual([long, long])
})

describe('resolveValue', () => {
  test('basic', () => {
    // primitive
    expect(resolveValue({ a: { b: 1 } }, 'a.b')).toEqual(1)
    // whitespace
    expect(resolveValue({ 'a c': 1 }, 'a c')).toEqual(1)
    expect(resolveValue({ 'a\tc': 1 }, 'a\tc')).toEqual(null)
    // object
    expect(resolveValue({ a: { b: 1 } }, 'a')).toEqual({ b: 1 })
    expect(resolveValue({ a: { 'b c d': 1 } }, 'a.b c d')).toEqual(1)
    // number key in object
    expect(resolveValue({ errors: { '1': 'error number 1' } }, 'errors[1]')).toEqual(
      'error number 1'
    )
    // array index path
    expect(resolveValue({ errors: ['error number 0'] }, 'errors[0]')).toEqual('error number 0')
    // array path
    expect(resolveValue({ errors: ['error number 0'] }, 'errors')).toEqual(['error number 0'])
    // not found
    expect(resolveValue({}, 'a.b')).toEqual(null)
    // object primitive
    expect(resolveValue(10, 'a.b')).toEqual(null)
    // object null
    expect(resolveValue(null, 'a.b')).toEqual(null)
    // blanket term
    expect(resolveValue({}, 'a.b.c[]')).toEqual(null)
    // blanket middle
    expect(resolveValue({}, 'a.b.c[]d')).toEqual(null)
    // function
    const fn = () => 1
    expect(resolveValue({ a: fn }, 'a.name')).toEqual(null)
    expect(resolveValue({ a: fn }, 'a.toString')).toEqual(null)
    expect(resolveValue({ a: fn }, 'a')).toEqual(fn)
    // json path
    expect(resolveValue({ 'a.b': 1 }, 'a.b')).toEqual(null)
    // String.prototype collision (issue #1711)
    expect(resolveValue({ test: 'hello' }, 'test.link')).toEqual(null)
    expect(resolveValue({ test: 'hello' }, 'test.match')).toEqual(null)
    expect(resolveValue({ test: 'hello' }, 'test.replace')).toEqual(null)
    expect(resolveValue({ test: 'hello' }, 'test.toString')).toEqual(null)
    expect(resolveValue({ 'test.link': 'world' }, 'test.link')).toEqual(null)
  })

  test('escaped quotes in a quoted key', () => {
    const messages = { errors: { "can't": 'hello', 'a "b" \'c\'': 'world' } }
    expect(resolveValue(messages, `errors['can\\'t']`)).toEqual('hello')
    expect(resolveValue(messages, `errors['a "b" \\'c\\'']`)).toEqual('world')
    expect(resolveValue(messages, `errors["a \\"b\\" 'c'"]`)).toEqual('world')
  })

  test('Object.prototype built-in key paths (issue #1838)', () => {
    const builtins = [
      'constructor',
      'hasOwnProperty',
      'isPrototypeOf',
      'propertyIsEnumerable',
      'toLocaleString',
      'toString',
      'valueOf',
      '__proto__'
    ]

    // top-level: builtin name as key with value defined -> should resolve
    for (const k of builtins) {
      expect(resolveValue({ [k]: 'hi' }, k)).toEqual('hi')
    }

    // top-level: builtin name as key, NOT defined -> should return null
    for (const k of builtins) {
      expect(resolveValue({}, k)).toEqual(null)
    }

    // nested: a.<builtin>.c with value defined -> should resolve
    for (const k of builtins) {
      expect(resolveValue({ a: { [k]: { c: 'hi' } } }, `a.${k}.c`)).toEqual('hi')
    }

    // nested: a.<builtin>.c without value -> should return null
    for (const k of builtins) {
      expect(resolveValue({ a: {} }, `a.${k}.c`)).toEqual(null)
    }
  })

  test('ast', () => {
    expect(resolveValue(ast, 'language')).toEqual(ast.language)
    expect(resolveValue(ast, 'product')).toEqual(ast.product)
    expect(resolveValue(ast, 'product.type')).toEqual(null)
    expect(resolveValue(ast, 'product.test.type')).toEqual(null)
    // the locations of a message AST compiled with `location`, and `cacheKey`
    expect(resolveValue(ast, 'product.start')).toEqual(null)
    expect(resolveValue(ast, 'product.end')).toEqual(null)
    expect(resolveValue(ast, 'product.loc.source')).toEqual(null)
    expect(
      resolveValue({ product: { ...ast.product, cacheKey: 'product' } }, 'product.cacheKey')
    ).toEqual(null)
    // keys with these names in an object that is not a message AST
    expect(resolveValue({ range: { start: 'Start', loc: 'Loc' } }, 'range.start')).toEqual('Start')
    expect(resolveValue({ range: { start: 'Start', loc: 'Loc' } }, 'range.loc')).toEqual('Loc')
    // mangled AST node keys
    expect(resolveValue({ product: { t: 0, b: { t: 2, s: 'Product' } } }, 'product.b.s')).toEqual(
      null
    )
    // AST node keys of an object that is not an AST
    expect(resolveValue({ form: { type: 'text' } }, 'form.type')).toEqual('text')
    expect(resolveValue({ form: { body: { static: 'hi' } } }, 'form.body.static')).toEqual('hi')
    expect(resolveValue({ type: { name: 'text' } }, 'type.name')).toEqual('text')
    // an AST node key in the middle of a path, followed by a key that is not one
    const product = { type: 0, body: { type: 2, static: 'Product', x: 'x' } }
    expect(resolveValue({ product }, 'product.body.x')).toEqual(null)
    expect(resolveValue(product, 'body.x')).toEqual(null)
  })

  test('path cache', () => {
    const messages = { cache: { 0: 'zero', 1: 'one' } }
    const set = vi.spyOn(Map.prototype, 'set')
    const del = vi.spyOn(Map.prototype, 'delete')
    try {
      expect(resolveValue(messages, 'cache.0')).toEqual('zero')
      expect(set).toHaveBeenCalledWith('cache.0', expect.anything())

      // a path of up to 1000 chars is cached, and a longer path is not
      const path1000 = `cache.${'x'.repeat(1000 - 'cache.'.length)}`
      expect(resolveValue(messages, path1000)).toEqual(null)
      expect(set).toHaveBeenCalledWith(path1000, expect.anything())
      const path1001 = `cache.${'x'.repeat(1001 - 'cache.'.length)}`
      expect(resolveValue(messages, path1001)).toEqual(null)
      expect(set).not.toHaveBeenCalledWith(path1001, expect.anything())

      // after 10000 other paths, the oldest paths are deleted, and they still resolve
      for (let i = 0; i < 10000; i++) {
        resolveValue(messages, `cache.${i + 2}`)
      }
      expect(del).toHaveBeenCalledWith('cache.0')
      expect(del).toHaveBeenCalledWith(path1000)
      expect(del).not.toHaveBeenCalledWith('cache.2')

      expect(resolveValue(messages, 'cache.0')).toEqual('zero')
      expect(resolveValue(messages, 'cache.1')).toEqual('one')
    } finally {
      set.mockRestore()
      del.mockRestore()
    }
  })
})

describe('resolveWithKeyValue', () => {
  test('basic', () => {
    expect(resolveWithKeyValue({ hello: 'hello' }, 'hello')).toEqual('hello')
    // a flat key that contains dots
    expect(resolveWithKeyValue({ 'a.b': 'flat' }, 'a.b')).toEqual('flat')
    // not found
    expect(resolveWithKeyValue({ hello: 'hello' }, 'hi')).toBeUndefined()
    // not an object
    expect(resolveWithKeyValue('hello', 'hello')).toEqual(null)
    expect(resolveWithKeyValue(null, 'hello')).toEqual(null)
  })

  test('Object.prototype built-in keys', () => {
    const builtins = [
      'constructor',
      'hasOwnProperty',
      'isPrototypeOf',
      'propertyIsEnumerable',
      'toLocaleString',
      'toString',
      'valueOf',
      '__proto__'
    ]

    // builtin name as key with value defined -> should resolve
    for (const k of builtins) {
      expect(resolveWithKeyValue({ [k]: 'hi' }, k)).toEqual('hi')
    }

    // builtin name as key, NOT defined -> should not resolve the built-in
    for (const k of builtins) {
      expect(resolveWithKeyValue({}, k)).toBeUndefined()
    }
  })
})
