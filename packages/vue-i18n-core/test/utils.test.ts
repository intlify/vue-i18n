// utils
import { resolveValue } from '@intlify/core-base'
import * as shared from '@intlify/shared'
import { toRaw } from 'vue'
import { createComposer } from '../src/composer'
import { adjustI18nResources, getLocaleMessages, handleFlatJson, mergeFlatJson } from '../src/utils'
import { I18nWarnCodes, getWarnMessage } from '../src/warnings'

import type { Composer } from '../src/composer'
vi.mock('@intlify/shared', async () => {
  const actual = await vi.importActual<object>('@intlify/shared')
  return {
    ...actual,
    warn: vi.fn()
  }
})

describe('handleFlatJson', () => {
  describe('longer flat key before a shorter key of the same path', () => {
    test('keep both messages', () => {
      const spy = vi.spyOn(shared, 'warn').mockClear()
      const ret = handleFlatJson({
        'menu.home': 'Home',
        'menu.file.open.recent': 'Recent',
        'menu.edit': 'Edit',
        'menu.file.open': 'Open',
        'menu.file': 'File'
      }) as Record<string, any>
      expect(ret).toEqual({
        menu: { home: 'Home', file: 'File', edit: 'Edit' },
        'menu.file.open': 'Open',
        'menu.file.open.recent': 'Recent'
      })
      // the order of the keys is the order in which their paths appear
      expect(Object.keys(ret.menu)).toEqual(['home', 'file', 'edit'])
      expect(spy).toHaveBeenCalledTimes(2)
    })

    test('keep the object or the array of the shorter key', () => {
      expect(handleFlatJson({ 'a.b.c': 'Flat', 'a.b': { c: 'Nested' } })).toEqual({
        a: { b: { c: 'Nested' } }
      })
      expect(handleFlatJson({ 'a.b.length': 'Length', 'a.b': ['First'] })).toEqual({
        a: { b: ['First'] }
      })
    })

    test('keep a message whose parent is replaced by an object', () => {
      expect(handleFlatJson({ 'a.b.c.d': 'D', 'a.b': { e: 'E' }, 'a.b.c': 'C' })).toEqual({
        a: { b: { e: 'E', c: 'C' } },
        'a.b.c.d': 'D'
      })
    })

    test('keep the messages of an object under the longer key', () => {
      const toAST = () => ({ type: 0, body: { type: 2, items: [{ type: 3 }], static: 'File' } })
      expect(
        handleFlatJson({
          'menu.file.open': 'Open',
          'menu.file': toAST(),
          'menu.file.open.tabs': { all: 'All' }
        })
      ).toEqual({
        menu: { file: { ...toAST(), open: { tabs: { all: 'All' } } } },
        'menu.file.open': 'Open'
      })
    })

    test('do not write into the message AST of the shorter key', () => {
      const toAST = (message: string) => ({
        type: 0,
        body: { type: 2, items: [{ type: 3 }], static: message }
      })
      const file = toAST('File')
      expect(
        handleFlatJson({
          'menu.file.open': toAST('Open'),
          'menu.file.__proto__': toAST('Proto'),
          'menu.file': file
        })
      ).toEqual({
        menu: { file: toAST('File') },
        'menu.file.open': toAST('Open'),
        'menu.file.__proto__': toAST('Proto')
      })
      expect(file).toEqual(toAST('File'))
      expect(Object.getPrototypeOf(file)).toBe(Object.prototype)
    })
  })

  test('basic', () => {
    const mockWarn = vi.spyOn(shared, 'warn')

    mockWarn.mockImplementation(() => {})

    const obj = {
      a: { a1: 'a1.value' },
      'a.a2': 'a.a2.value',
      'b.x': {
        'b1.x': 'b1.x.value',
        'b2.x': ['b2.x.value0', 'b2.x.value1'],
        'b3.x': { 'b3.x': 'b3.x.value' }
      },
      c: {
        'animal.dog': 'Dog',
        animal: 'Animal'
      },
      d: {
        'animal.dog': 'Dog',
        animal: {}
      }
    }
    const expectObj = {
      a: {
        a1: 'a1.value',
        a2: 'a.a2.value'
      },
      b: {
        x: {
          b1: { x: 'b1.x.value' },
          b2: { x: ['b2.x.value0', 'b2.x.value1'] },
          b3: { x: { b3: { x: 'b3.x.value' } } }
        }
      },
      c: {
        'animal.dog': 'Dog',
        animal: 'Animal'
      },
      d: {
        animal: {
          dog: 'Dog'
        }
      }
    }

    expect(handleFlatJson(obj)).toEqual(expectObj)
    expect(mockWarn).toHaveBeenCalled()
    expect(mockWarn.mock.calls[0][0]).toEqual(
      getWarnMessage(I18nWarnCodes.IGNORE_OBJ_FLATTEN, {
        key: 'animal'
      })
    )
  })

  // security advisories
  // ref: https://github.com/intlify/vue-i18n/security/advisories/GHSA-p2ph-7g93-hw3m
  test('prototype pollution', () => {
    expect(() => handleFlatJson({ '__proto__.pollutedKey': 'pollutedValue' })).toThrow()
    // @ts-ignore -- test

    expect({}.__proto__.pollutedKey).toBeUndefined()
    // @ts-ignore -- test
    expect(Object.prototype.pollutedKey).toBeUndefined()
  })

  test('ast has json path', async () => {
    const { ast } = await import('./fixtures/ast')
    expect(handleFlatJson(ast)).toStrictEqual(ast)
  })
})

describe('mergeFlatJson', () => {
  // the short form is in production of v11, and the long form is in development
  const short = (text: string) => ({ t: 0, b: { t: 2, i: [{ t: 3 }], s: text } })
  const long = (text: string) => ({
    type: 0,
    body: { type: 2, items: [{ type: 3, value: text }], static: text }
  })
  const kinds: [string, (text: string) => any][] = [
    ['string', text => text],
    ['function', text => Object.assign(() => text, { source: text })],
    ['short AST', short],
    ['long AST', long]
  ]
  // the text of the message that `t()` finds
  const text = (messages: any, key: string) => {
    const value: any =
      resolveValue(messages, key) ?? (shared.hasOwn(messages, key) ? messages[key] : null)
    return value && (value.source ?? value.b?.s ?? value.body?.static ?? value)
  }
  const merge = (...sources: Record<string, any>[]) => {
    const des = {}
    sources.forEach(source => mergeFlatJson(source, des))
    return des
  }

  describe.each(kinds)('%s', (_, message) => {
    // `type`, `t` and `value` are also properties of a message AST
    test.each(['open', 'type', 't', 'value', 'open.type', 'type.open'])(
      'keep the messages of `file` and `file.%s`',
      name => {
        for (const [a, b] of [
          ['menu.file', `menu.file.${name}`],
          [`menu.file.${name}`, 'menu.file'],
          ['file', `file.${name}`],
          [`file.${name}`, 'file']
        ]) {
          const messages = merge({ [a]: message('A') }, { [b]: message('B') })
          expect([text(messages, a), text(messages, b)]).toEqual(['A', 'B'])
          // update one of them
          mergeFlatJson({ [a]: message('A2') }, messages)
          expect([text(messages, a), text(messages, b)]).toEqual(['A2', 'B'])
          mergeFlatJson({ [b]: message('B2') }, messages)
          expect([text(messages, a), text(messages, b)]).toEqual(['A2', 'B2'])
        }
      }
    )

    test('keep a message under the key that is kept flat', () => {
      const messages = merge(
        { 'a.b': message('b') },
        { 'a.b.type': message('type') },
        { 'a.b.type.x': message('x') },
        { 'a.b.type.x.t': message('t') }
      )
      expect(
        ['a.b', 'a.b.type', 'a.b.type.x', 'a.b.type.x.t'].map(key => text(messages, key))
      ).toEqual(['b', 'type', 'x', 't'])
    })

    test('nested objects', () => {
      for (const sources of [
        [{ a: { b: message('b') } }, { a: { b: { type: message('type') } } }],
        [{ a: { b: { type: message('type') } } }, { a: { b: message('b') } }]
      ]) {
        const messages = merge(...sources)
        expect([text(messages, 'a.b'), text(messages, 'a.b.type')]).toEqual(['b', 'type'])
      }
    })
  })

  test('nested objects are kept unless another message is on the path', () => {
    expect(merge({ 'a.b': 'b', 'a.c': 'c' }, { 'a.d': 'd', e: 'e' })).toEqual({
      a: { b: 'b', c: 'c', d: 'd' },
      e: 'e'
    })
    expect(merge({ 'a.b': 'b' }, { 'a.b.c': 'c', 'a.d': 'd' })).toEqual({
      a: { b: 'b', d: 'd' },
      'a.b.c': 'c'
    })
    expect(merge({ 'a.b.c': 'c' }, { 'a.b': 'b' })).toEqual({ a: { b: 'b' }, 'a.b.c': 'c' })
  })

  test('message AST: the old one is replaced, and the messages nested in it are kept', () => {
    expect(merge({ a: long('a'), 'a.x': 'x', 'a.type': 'type' }, { a: short('A') })).toEqual({
      a: { ...short('A'), x: 'x' },
      'a.type': 'type'
    })
  })

  test('arrays and `null`', () => {
    const messages = merge({ 'a.b.list': ['x', 'y'] }, { 'a.b': 'b' })
    expect(messages).toEqual({ a: { b: 'b' }, 'a.b.list': ['x', 'y'] })
    expect(merge({ 'a.b': ['x', 'y'] }, { 'a.b': ['z'] })).toEqual({ a: { b: ['z'] } })
    expect(merge({ 'a.b.c': 'c' }, { 'a.b': null })).toEqual({ a: { b: null } })
  })

  test('flat keys in arrays', () => {
    expect(merge({ 'a.list': [{ 'b.c': 'c' }, 'x', [{ 'd.e': 'e' }]] })).toEqual({
      a: { list: [{ b: { c: 'c' } }, 'x', [{ d: { e: 'e' } }]] }
    })
  })

  test('flat keys to the elements of an array', () => {
    const list = () => [{ a: 'a' }, 'x']
    const result = { list: [{ a: 'a', b: 'b' }, 'x'], 'list.1.c': 'c', 'list.d': 'd' }
    const flat = { 'list.0.b': 'b', 'list.1.c': 'c', 'list.d': 'd' }
    expect(merge({ list: list(), ...flat })).toEqual(result)
    expect(merge({ ...flat, list: list() })).toEqual(result)
    expect(merge({ list: list() }, flat)).toEqual(result)
    // the array in the element is kept too, whichever comes first
    expect(merge({ 'list.0.b': ['b'], list: [{ a: 'a' }] })).toEqual({
      list: [{ a: 'a', b: ['b'] }]
    })
    // `length` of the array would be resolved instead of a flat key
    expect(merge({ list: ['x'] }, { 'list.length': 'length' })).toEqual({
      list: { length: 'length' }
    })
    // an array is one value, so another array replaces it
    expect(merge({ list: list() }, { list: ['y'] })).toEqual({ list: ['y'] })
  })

  test('empty objects are set, but do not replace anything', () => {
    expect(merge({ a: {}, 'b.c': {} })).toEqual({ a: {}, b: { c: {} } })
    expect(merge({ a: 'a', 'b.c': 'c' }, { a: {}, b: {}, 'a.x': {}, 'b.c.x.y': {} })).toEqual({
      a: 'a',
      b: { c: 'c' },
      // as there is a message on their path
      'a.x': {},
      'b.c.x.y': {}
    })
    expect(merge({ a: null }, { a: {} })).toEqual({ a: {} })
    expect(merge({ a: ['x'], b: 1 }, { 'a.y': {}, 'a.0.y': {}, 'b.y': {} })).toEqual({
      a: ['x'],
      b: 1,
      'a.y': {},
      'a.0.y': {},
      'b.y': {}
    })
  })

  test('the order of the source is kept', () => {
    const section = { title: 'title', items: ['a'], more: { x: 'x' }, 'sub.y': 'y', last: ['z'] }
    const messages: any = merge({ section, after: 'after' })
    expect(Object.keys(messages)).toEqual(['section', 'after'])
    expect(Object.keys(messages.section)).toEqual(['title', 'items', 'more', 'sub', 'last'])
    // a message in an array waits for the array, and the others do not
    const list: any = merge({ 'list.0.b': 'b', first: 'first', list: [{ a: 'a' }], end: 'end' })
    expect(Object.keys(list)).toEqual(['first', 'list', 'end'])
    expect(list.list).toEqual([{ a: 'a', b: 'b' }])
    const item: any = merge({
      'list.0.first': 'first',
      list: [{}],
      'list.0.items.0': 'item',
      'list.0.items': ['x', 'y'],
      'list.0.last': 'last'
    })
    expect(item).toEqual({ list: [{ first: 'first', items: ['x', 'y'], last: 'last' }] })
    expect(Object.keys(item.list[0])).toEqual(['first', 'items', 'last'])
    // also with an empty key
    expect(merge({ '.0': 'b', '': ['a', 'c'] })).toEqual({ '': ['b', 'c'] })
    expect(merge({ '': ['a'], '.0': 'b' })).toEqual({ '': ['b'] })
    // the elements of a later array are used, and the other messages in it are kept
    const label = { 'a.list.0.label': 'label', 'a.list.0.x': 'x' }
    const expected = { a: { list: [{ x: 'X', label: 'label' }] } }
    expect(merge({ ...label, 'a.list': [{ x: 'X' }] })).toEqual(expected)
    expect(merge({ ...label, 'a.list': [{ x: 'X' }], a: { list: [{ y: 'y' }] } })).toEqual(expected)
    expect(merge({ ...label, 'a.list': [{ x: 'X' }], a: { list: 'List' } })).toEqual(expected)
    const nested: any = merge({ list: ['x'], 'list.items': ['item'] })
    expect(nested.list.items).toEqual(['item'])
    // a value that is not a message in the array does not hide the message, and is kept if nothing else is there
    for (const blank of [null, false, 0, {}]) {
      expect(merge({ 'a.list.0': 'x', 'a.list': [blank] })).toEqual({ a: { list: ['x'] } })
      expect(merge({ ...label, 'a.list': [{ label: blank, x: 'X' }] })).toEqual(expected)
      expect(merge({ list: ['x'], 'list.0': blank })).toEqual({ list: ['x'] })
      expect(merge({ list: ['x'], 'list.length': blank })).toEqual({ list: ['x'] })
      expect(merge({ list: [], 'list.0': blank })).toEqual({ list: [blank] })
      expect(merge({ 'list.0': blank, list: [] })).toEqual({ list: [blank] })
    }
    // also an object that has no messages
    expect(merge({ 'a.list.0': 'x', 'a.list': [{ label: null }] })).toEqual({ a: { list: ['x'] } })
    // and only the messages in the replaced object are kept
    for (const blank of [null, false, 0, {}]) {
      const list = [{ label: blank, x: 'X', y: { a: blank, b: 'B' } }]
      expect(merge({ 'a.list': [{ label: blank }], 'a.list.0': 'x' })).toEqual({
        a: { list: ['x'] }
      })
      expect(merge({ 'a.list': list, 'a.list.0': 'x' })).toEqual({
        a: { list: ['x'] },
        'a.list.0.x': 'X',
        'a.list.0.y.b': 'B'
      })
    }
    // a message above the array keeps the array and the messages in it flat, whatever the order is
    for (const src of [
      { ...label, 'a.list': [{ y: 'y' }], a: 'a' },
      { 'a.list': [{ y: 'y' }], ...label, a: 'a' },
      { a: 'a', 'a.list': [{ y: 'y' }], ...label }
    ]) {
      expect(merge(src)).toEqual({ a: 'a', 'a.list': [{ y: 'y' }], ...label })
    }
    // an array is not set to the `length` of an array
    expect(merge({ list: ['x'], 'list.length': ['item'] })).toEqual({ list: { length: ['item'] } })
    const des = { list: ['x'] }
    mergeFlatJson({ 'list.length': [] }, des)
    expect(des).toEqual({ list: { length: [] } })
    // an array with a flat key is used over the others
    expect(merge({ a: { b: ['1', '2'] }, 'a.b.0': 'x', 'a.b': ['3', '4'] })).toEqual({
      a: { b: ['3', '4'] }
    })
  })

  test('nothing is set if a key is unsafe', () => {
    const messages = { a: 'a' }
    expect(() => mergeFlatJson({ a: 'A', 'b.__proto__.x': 'x' }, messages)).toThrow('unsafe key')
    expect(() => mergeFlatJson({ a: 'A', b: [{ '__proto__.x': 'x' }] }, messages)).toThrow(
      'unsafe key'
    )
    expect(messages).toEqual({ a: 'a' })
    // `handleFlatJson()` leaves an unsafe key that comes after a message
    const old: any = handleFlatJson({ a: { x: 'x', 'x.__proto__.y': 'y' } })
    mergeFlatJson({ b: 'b', a: 'A' }, old)
    expect(old).toEqual({ a: 'A', 'a.x': 'x', b: 'b' })
    // the same goes for a key in an array
    const array: any = handleFlatJson({ a: { list: [{ x: 'x', 'x.__proto__.y': 'y' }] } })
    mergeFlatJson({ 'a.list.0.x': ['X'] }, array)
    mergeFlatJson({ b: 'b', a: 'A' }, array)
    expect([array.a, array.b, array['a.list'][0].x]).toEqual(['A', 'b', ['X']])
  })

  test('unsafe keys', () => {
    expect(() => merge({ '__proto__.polluted': 'x' })).toThrow('unsafe key')
    expect(() => merge({ 'a.__proto__.polluted': 'x' })).toThrow('unsafe key')
    const messages: any = merge({ 'a.b': 'b', 'a.__proto__': { polluted: 'x' } })
    expect(messages).toEqual({ a: { b: 'b' } })
    expect(messages.a.polluted).toBeUndefined()
    expect(({} as any).polluted).toBeUndefined()
    expect(merge({ 'constructor.name': 'x' })).toEqual({ constructor: { name: 'x' } })
  })
})

describe('nested objects and flat keys that are given together', () => {
  test('the order of the keys is kept', () => {
    const en = { a: 'A', x: { y: 'Y' }, 'a.b': { c: 'C' }, z: 'Z' } as any
    const messages: any = getLocaleMessages('en', { messages: { en }, flatJson: true })
    expect(Object.keys(messages.en)).toEqual(['a', 'x', 'a.b.c', 'z'])
  })

  const ast = (text: string) => ({ t: 0, b: { t: 2, i: [{ t: 3 }], s: text } })
  const text = (messages: any, key: string) => {
    const value: any =
      resolveValue(messages, key) ?? (shared.hasOwn(messages, key) ? messages[key] : null)
    return value && (value.b?.s ?? value)
  }
  // the ways to give the messages of a locale
  const ways: [string, (en: any) => any][] = [
    ['messages', en => getLocaleMessages('en', { messages: { en }, flatJson: true }).en],
    [
      'custom block',
      en =>
        (
          getLocaleMessages('en', {
            __i18n: [{ locale: 'en', resource: en }],
            flatJson: true
          } as any) as any
        ).en
    ],
    [
      'setLocaleMessage',
      en => {
        const composer = createComposer({ locale: 'en', flatJson: true })
        composer.setLocaleMessage('en', en)
        return toRaw(composer.getLocaleMessage('en'))
      }
    ],
    [
      'mergeLocaleMessage',
      en => {
        const composer = createComposer({ locale: 'en', flatJson: true })
        composer.mergeLocaleMessage('en', en)
        return toRaw(composer.getLocaleMessage('en'))
      }
    ]
  ]

  describe.each(ways)('%s', (_, give) => {
    test.each([
      ['string', (value: string) => value],
      ['AST', ast]
    ])('all messages are resolved: %s', (_, message: (value: string) => any) => {
      // `type` is also a property of a message AST
      for (const name of ['open', 'type']) {
        const nested = () => ({ menu: { file: { [name]: message('Open') } } })
        const flat = () => ({ 'menu.file': message('File') })
        for (const en of [
          { ...nested(), ...flat() },
          { ...flat(), ...nested() },
          { menu: { file: message('File'), [`file.${name}`]: message('Open') } },
          { menu: { [`file.${name}`]: message('Open'), file: message('File') } }
        ]) {
          const messages = give(en)
          expect([text(messages, 'menu.file'), text(messages, `menu.file.${name}`)]).toEqual([
            'File',
            'Open'
          ])
        }
      }
    })

    test('objects are merged, and the message with a flat key is used for the same key', () => {
      expect(give({ a: { b: { c: 'c', d: 'd' } }, 'a.b': { d: 'D', e: 'e' } })).toEqual({
        a: { b: { c: 'c', d: 'D', e: 'e' } }
      })
      expect(give({ 'a.b': { d: 'D', e: 'e' }, a: { b: { c: 'c', d: 'd' } } })).toEqual({
        a: { b: { c: 'c', d: 'D', e: 'e' } }
      })
    })

    test('arrays, `null` and empty objects', () => {
      expect(give({ 'list.0.b': 'b', list: [{ a: 'a', 'c.d': 'd' }] })).toEqual({
        list: [{ a: 'a', b: 'b', c: { d: 'd' } }]
      })
      expect(give({ a: { b: { c: 'c' } }, 'a.b': ['x'] })).toEqual({
        a: { b: ['x'] },
        'a.b.c': 'c'
      })
      // a value that is not a message does not hide the messages
      for (const blank of [null, false, 0, {}]) {
        const expected = { a: { b: { c: 'c' } } }
        expect(give({ a: { b: { c: 'c' } }, 'a.b': blank })).toEqual(expected)
        expect(give({ 'a.b.c': 'c', 'a.b': blank })).toEqual(expected)
        expect(give({ 'a.b': blank, 'a.b.c': 'c' })).toEqual(expected)
        expect(give({ 'a.b.c': 'c', a: { b: blank } })).toEqual(expected)
        expect(give({ a: { b: 'b' }, 'a.b': blank })).toEqual({ a: { b: 'b' } })
        expect(give({ 'a.b': blank, 'a.c': 'c' })).toEqual({ a: { b: blank, c: 'c' } })
      }
      expect(give({ a: { b: 'b' }, 'a.b': {}, 'c.d': {} })).toEqual({ a: { b: 'b' }, c: { d: {} } })
    })

    test('the order of the source is kept in the objects', () => {
      const messages = give({ s: { title: 'title', items: ['a'], 'sub.x': 'x', last: 'last' } })
      expect(Object.keys(messages.s)).toEqual(['title', 'items', 'sub', 'last'])
    })

    test('unsafe keys', () => {
      const en = { a: 'a', 'b.c': 'c', 'b.__proto__.x': 'x' }
      const snapshot = JSON.stringify(en)
      expect(() => give(en)).toThrow('unsafe key')
      expect(JSON.stringify(en)).toEqual(snapshot)
      const messages = give({ 'a.b': { c: 'c' }, 'a.b.__proto__': { polluted: 'x' } })
      expect(messages).toEqual({ a: { b: { c: 'c' } } })
      expect(messages.a.b.polluted).toBeUndefined()
      expect(({} as any).polluted).toBeUndefined()
    })

    test('messages that are given again are the same', () => {
      const messages = give({ menu: { file: { open: 'Open' } }, 'menu.file': 'File' })
      const expected = { menu: { file: 'File' }, 'menu.file.open': 'Open' }
      expect(messages).toEqual(expected)
      expect(give(messages)).toEqual(expected)
    })
  })

  test.each([
    ['object', () => ({ c: 'c' })],
    ['AST', () => ast('b')]
  ])('an %s that is shared is not written into', (_, value: () => any) => {
    const shared = value()
    const en = { 'a.b': shared, 'x.y': shared, 'x.y.z': 'en' }
    const ja = { 'a.b': shared, 'a.b.z': 'ja' }
    const messages: any = getLocaleMessages('en', { messages: { en, ja }, flatJson: true })
    expect(shared).toEqual(value())
    expect(['a.b.z', 'x.y.z'].map(key => text(messages.en, key))).toEqual([null, 'en'])
    expect(['a.b.z', 'x.y.z'].map(key => text(messages.ja, key))).toEqual(['ja', null])
    // the same object under itself
    const self = { 'a.b': shared, 'a.b.z': shared }
    const composer = createComposer({ locale: 'en', flatJson: true, messages: { en: self as any } })
    composer.mergeLocaleMessage('en', { d: 'd' })
    expect(JSON.stringify(composer.getLocaleMessage('en'))).toContain('"d"')
    expect(shared).toEqual(value())
  })

  test('the objects passed in are not written into', () => {
    const en = { menu: { file: { open: 'Open' } }, 'menu.file': 'File' }
    const snapshot = JSON.stringify(en)
    ways.forEach(([, give]) => expect(give(en)).not.toBe(en))
    expect(JSON.stringify(en)).toEqual(snapshot)
  })
})

describe('locales named after Object.prototype properties', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    for (const target of [Object.prototype, Object, Object.prototype.toString]) {
      delete (target as Record<string, unknown>).polluted
    }
  })

  test('getLocaleMessages ignores them in custom blocks', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const messages = { en: { hello: 'hello' } }
    const ret = getLocaleMessages('en', {
      messages,
      __i18n: [
        { locale: '__proto__', resource: { polluted: 'yes' } },
        { locale: 'constructor', resource: { polluted: 'yes' } },
        { locale: 'ja', resource: { hello: 'こんにちは' } }
      ]
    })

    for (const target of [Object.prototype, Object]) {
      expect(Object.prototype.hasOwnProperty.call(target, 'polluted')).toBe(false)
    }
    expect(Object.getPrototypeOf(ret)).toBe(Object.prototype)
    expect(Object.keys(ret)).toEqual(['en', 'ja'])
    expect(mockWarn).toHaveBeenCalledTimes(2)
  })

  test('adjustI18nResources ignores them in the global messages and formats', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const gl = createComposer({ locale: 'en', messages: { en: {} } }) as unknown as Composer
    // e.g. resources parsed from untrusted JSON, where `__proto__` is an own key
    adjustI18nResources(
      gl,
      {
        messages: JSON.parse('{"__proto__": {"polluted": "yes"}, "ja": {"hello": "こんにちは"}}'),
        datetimeFormats: JSON.parse('{"constructor": {"polluted": {"year": "numeric"}}}'),
        numberFormats: JSON.parse('{"toString": {"polluted": {"style": "decimal"}}}')
      },
      {}
    )

    for (const target of [Object.prototype, Object, Object.prototype.toString]) {
      expect(Object.prototype.hasOwnProperty.call(target, 'polluted')).toBe(false)
    }
    expect(gl.getLocaleMessage('ja')).toEqual({ hello: 'こんにちは' })
  })
})

describe('objects passed in as resources', () => {
  test('getLocaleMessages does not write into the messages passed in', () => {
    const messages = { en: { hello: 'hello', nested: { foo: 'foo' } } }
    const ret = getLocaleMessages('en', {
      messages,
      __i18n: [
        { locale: 'en', resource: { bye: 'bye', nested: { bar: 'bar' } } },
        { locale: '', resource: { en: { more: 'more' }, ja: { hello: 'こんにちは' } } }
      ] as any
    })

    expect(messages).toEqual({ en: { hello: 'hello', nested: { foo: 'foo' } } })
    expect(ret).toEqual({
      en: {
        hello: 'hello',
        nested: { foo: 'foo', bar: 'bar' },
        bye: 'bye',
        more: 'more'
      },
      ja: { hello: 'こんにちは' }
    })
  })

  test('getLocaleMessages copies the locales before flatJson rewrites them', () => {
    const messages = { en: { 'a.b': 'flat' } }
    const ret = getLocaleMessages('en', { messages, flatJson: true })

    expect(messages).toEqual({ en: { 'a.b': 'flat' } })
    expect(ret).toEqual({ en: { a: { b: 'flat' } } })
  })

  test('adjustI18nResources does not write into the messages of the component or of the global composer', () => {
    const globalMessages = { en: { hello: 'hello' } }
    const componentMessages = { en: { component: 'component' } }
    const gl = createComposer({ locale: 'en', messages: globalMessages }) as unknown as Composer
    adjustI18nResources(
      gl,
      { messages: componentMessages },
      { __i18nGlobal: [{ locale: 'en', resource: { block: 'block' } }] }
    )

    expect(globalMessages).toEqual({ en: { hello: 'hello' } })
    expect(componentMessages).toEqual({ en: { component: 'component' } })
    expect(gl.getLocaleMessage('en')).toEqual({
      hello: 'hello',
      component: 'component',
      block: 'block'
    })
  })
})

describe('custom blocks', () => {
  test('getLocaleMessages ignores the custom blocks that are not objects', () => {
    const ret = getLocaleMessages('en', {
      messages: { en: { hello: 'hello' } },
      __i18n: [
        '{"en":{"bye":"bye"}}',
        null,
        1,
        { locale: 'ja', resource: { hello: 'こんにちは' } }
      ] as any
    })

    expect(ret).toEqual({ en: { hello: 'hello' }, ja: { hello: 'こんにちは' } })
  })
})
