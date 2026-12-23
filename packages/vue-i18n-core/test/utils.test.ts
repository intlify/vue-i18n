// utils
import * as shared from '@intlify/shared'
import {
  createApp,
  defineComponent,
  getCurrentInstance as getVueCurrentInstance
} from 'vue'
import { createComposer } from '../src/composer'
import {
  adjustI18nResources,
  getCurrentInstance,
  getLocaleMessages,
  handleFlatJson
} from '../src/utils'
import { I18nWarnCodes, getWarnMessage } from '../src/warnings'

import type { Composer } from '../src/composer'
vi.mock('@intlify/shared', async () => {
  const actual = await vi.importActual<object>('@intlify/shared')
  return {
    ...actual,
    warn: vi.fn()
  }
})

describe('getCurrentInstance', () => {
  test('tracks the current VDOM component instance', () => {
    const container = document.createElement('div')
    let i18nInstance: ReturnType<typeof getCurrentInstance> = null
    let vueInstance: ReturnType<typeof getVueCurrentInstance> = null
    const app = createApp(
      defineComponent({
        setup() {
          i18nInstance = getCurrentInstance()
          vueInstance = getVueCurrentInstance()
          return () => null
        }
      })
    )

    app.mount(container)

    expect(i18nInstance).not.toBeNull()
    expect(i18nInstance).toBe(vueInstance)
    expect(getCurrentInstance()).toBeNull()

    app.unmount()
    expect(getCurrentInstance()).toBeNull()
  })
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
      expect(
        handleFlatJson({ 'a.b.c': 'Flat', 'a.b': { c: 'Nested' } })
      ).toEqual({
        a: { b: { c: 'Nested' } }
      })
      expect(
        handleFlatJson({ 'a.b.length': 'Length', 'a.b': ['First'] })
      ).toEqual({
        a: { b: ['First'] }
      })
    })

    test('keep a message whose parent is replaced by an object', () => {
      expect(
        handleFlatJson({ 'a.b.c.d': 'D', 'a.b': { e: 'E' }, 'a.b.c': 'C' })
      ).toEqual({
        a: { b: { e: 'E', c: 'C' } },
        'a.b.c.d': 'D'
      })
    })

    test('keep the messages of an object under the longer key', () => {
      const toAST = () => ({
        type: 0,
        body: { type: 2, items: [{ type: 3 }], static: 'File' }
      })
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
    // eslint-disable-next-line @typescript-eslint/no-empty-function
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
    expect(() =>
      handleFlatJson({ '__proto__.pollutedKey': 'pollutedValue' })
    ).toThrow()
    // @ts-ignore -- test
    // eslint-disable-next-line no-proto
    expect({}.__proto__.pollutedKey).toBeUndefined()
    // @ts-ignore -- test
    expect(Object.prototype.pollutedKey).toBeUndefined()
  })

  test('ast has json path', async () => {
    const { ast } = await import('./fixtures/ast')
    expect(handleFlatJson(ast)).toStrictEqual(ast)
  })
})

describe('locales named after Object.prototype properties', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    for (const target of [
      Object.prototype,
      Object,
      Object.prototype.toString
    ]) {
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
      expect(Object.prototype.hasOwnProperty.call(target, 'polluted')).toBe(
        false
      )
    }
    expect(Object.getPrototypeOf(ret)).toBe(Object.prototype)
    expect(Object.keys(ret)).toEqual(['en', 'ja'])
    expect(mockWarn).toHaveBeenCalledTimes(2)
  })

  test('adjustI18nResources ignores them in the global messages and formats', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const gl = createComposer({
      locale: 'en',
      messages: { en: {} }
    }) as unknown as Composer
    // e.g. resources parsed from untrusted JSON, where `__proto__` is an own key
    adjustI18nResources(
      gl,
      {
        messages: JSON.parse(
          '{"__proto__": {"polluted": "yes"}, "ja": {"hello": "こんにちは"}}'
        ),
        datetimeFormats: JSON.parse(
          '{"constructor": {"polluted": {"year": "numeric"}}}'
        ),
        numberFormats: JSON.parse(
          '{"toString": {"polluted": {"style": "decimal"}}}'
        )
      },
      {}
    )

    for (const target of [
      Object.prototype,
      Object,
      Object.prototype.toString
    ]) {
      expect(Object.prototype.hasOwnProperty.call(target, 'polluted')).toBe(
        false
      )
    }
    expect(gl.getLocaleMessage('ja')).toEqual({ hello: 'こんにちは' })
  })
})
