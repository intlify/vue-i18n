/**
 * @vitest-environment jsdom
 */

// utils
import * as shared from '@intlify/shared'
import { pluralRules as _pluralRules } from './helper'
vi.mock('@intlify/shared', async () => {
  const actual = await vi.importActual<object>('@intlify/shared')
  return {
    ...actual,
    warn: vi.fn()
  }
})

import { computed, createVNode, isReactive, nextTick, Text, toRaw, watch, watchEffect } from 'vue'
import { createComposer } from '../src/composer'
import { CoreContextSymbol, EnableEmitter, TranslateVNodeSymbol } from '../src/symbols'
import { getWarnMessage, I18nWarnCodes } from '../src/warnings'
import {
  CoreWarnCodes,
  getWarnMessage as getCoreWarnMessage,
  resolveWithKeyValue
} from '@intlify/core-base'

import type { Locale, MessageContext, MessageFunction, Path, PathValue } from '@intlify/core-base'
import type {
  Composer,
  ComposerInternalInstance,
  ComposerOptions,
  MissingHandler,
  VueMessageType
} from '../src/composer'

afterEach(() => {
  vi.clearAllMocks()
})

describe('locale', () => {
  test('default value', () => {
    const { locale } = createComposer({})
    expect(locale.value).toEqual('en-US')
  })

  test('initialize at composer creating', () => {
    const { locale } = createComposer({ locale: 'ja' })
    expect(locale.value).toEqual('ja')
  })

  test('reactivity', async () => {
    const fn = vi.fn()

    const { locale, t } = createComposer({
      messages: {
        en: {
          test: 'en'
        },
        'en-US': {
          test: 'en-US'
        }
      }
    })
    watch(locale, fn)
    locale.value = 'en'
    await nextTick()

    expect(fn).toBeCalled()
    expect(fn.mock.calls[0][0]).toEqual('en')
    expect(fn.mock.calls[0][1]).toEqual('en-US')

    let result = ''
    locale.value = 'en'

    watch(locale, () => (result = t('test')), {
      immediate: true,
      flush: 'sync'
    })
    expect(result).toEqual('en')
    locale.value = 'en-US'
    await nextTick()
    expect(result).toEqual('en-US')
  })
})

describe('fallbackLocale', () => {
  test('default value', () => {
    const { fallbackLocale } = createComposer({})
    expect(fallbackLocale.value).toEqual('en-US')
  })

  test('initialize at composer creating', () => {
    const { fallbackLocale } = createComposer({ fallbackLocale: ['ja'] })
    expect(fallbackLocale.value).toEqual(['ja'])
  })

  test('initialize at composer creating: object', () => {
    const { fallbackLocale } = createComposer({
      fallbackLocale: { 'de-CH': ['fr'], default: ['en'] }
    })
    expect(fallbackLocale.value).toEqual({ 'de-CH': ['fr'], default: ['en'] })
  })

  test('initialize at composer creating: false', () => {
    const { fallbackLocale } = createComposer({ locale: 'en', fallbackLocale: false })
    expect(fallbackLocale.value).toEqual(false)
  })

  test('keeps the same fallbackLocale reference in the core context', () => {
    const composer = createComposer({ locale: 'en', fallbackLocale: ['ja'] })
    const ctx = (composer as unknown as ComposerInternalInstance)[CoreContextSymbol]
    expect(ctx.fallbackLocale).toBe(composer.fallbackLocale.value)

    const raw = ['fr']
    composer.fallbackLocale.value = raw
    // the core context must hold the same proxy as the composer, not the raw value,
    // so that `t()` and `te()` look the locale chain up under one identity
    expect(ctx.fallbackLocale).toBe(composer.fallbackLocale.value)
    expect(ctx.fallbackLocale).not.toBe(raw)
  })

  test('invalidates the root locale chain when the local fallbackLocale is reassigned', () => {
    const root = createComposer({
      locale: 'sl',
      fallbackLocale: false,
      messages: { sl: {}, en: { msg: 'from en' }, de: { msg: 'from de' } },
      missingWarn: false,
      fallbackWarn: false
    })
    const local = createComposer({
      locale: 'sl',
      fallbackLocale: ['en'],
      inheritLocale: false,
      __root: root,
      messages: { sl: { linked: '@:msg' } }
    })

    expect(local.t('linked')).toBe('from en')
    const fallback = local.fallbackLocale.value
    ;(fallback as string[])[0] = 'de'
    // reassign the same array so that the setter runs
    local.fallbackLocale.value = fallback

    expect(local.t('linked')).toBe('from de')
  })

  test('invalidates the locale chain when fallbackLocale is mutated in place', () => {
    const composer = createComposer({
      locale: 'sl',
      fallbackLocale: { sl: ['en'], default: ['en'] },
      messages: { sl: {}, en: { msg: 'from en' }, de: { msg: 'from de' } },
      missingWarn: false,
      fallbackWarn: false
    })
    expect(composer.t('msg')).toBe('from en')

    // no reassignment: the deep watcher has to notice the mutation
    ;(composer.fallbackLocale.value as Record<string, string[]>).sl = ['de']

    expect(composer.t('msg')).toBe('from de')
  })

  test('invalidates the root locale chain when the local fallbackLocale is mutated in place', () => {
    const root = createComposer({
      locale: 'sl',
      fallbackLocale: false,
      messages: { sl: {}, en: { msg: 'from en' }, de: { msg: 'from de' } },
      missingWarn: false,
      fallbackWarn: false
    })
    const local = createComposer({
      locale: 'sl',
      fallbackLocale: ['en'],
      inheritLocale: false,
      __root: root,
      messages: { sl: { linked: '@:msg' } }
    })

    expect(local.t('linked')).toBe('from en')
    ;(local.fallbackLocale.value as string[])[0] = 'de'

    expect(local.t('linked')).toBe('from de')
  })

  test('a sync watcher sees the message of the new fallbackLocale', () => {
    const { t, fallbackLocale } = createComposer({
      locale: 'en',
      fallbackLocale: 'de',
      messages: { en: {}, de: { msg: 'from de' }, fr: { msg: 'from fr' } },
      missingWarn: false,
      fallbackWarn: false
    })
    const message = computed(() => t('msg'))
    const seen: string[] = []
    const stop = watch(message, value => seen.push(value), { flush: 'sync' })

    fallbackLocale.value = 'fr'
    fallbackLocale.value = ['de']
    const last = message.value
    stop()

    expect(seen).toEqual(['from fr', 'from de'])
    expect(last).toBe('from de')
  })

  test('an effect that sets fallbackLocale does not depend on it', async () => {
    const { fallbackLocale } = createComposer({ fallbackLocale: 'de' })
    const effect = vi.fn<() => void>(() => {
      fallbackLocale.value = 'fr'
    })
    const stop = watchEffect(effect)
    fallbackLocale.value = ['en']
    await nextTick()
    stop()

    expect(effect).toHaveBeenCalledTimes(1)
    expect(fallbackLocale.value).toEqual(['en'])
  })
})

describe('inheritLocale', () => {
  test('default value', () => {
    const root = createComposer({ locale: 'en' })
    const { inheritLocale, locale } = createComposer({
      locale: 'ja',
      __root: root
    })
    expect(inheritLocale).toEqual(true)
    expect(locale.value).toEqual('en')
  })

  test('initialize with composer option', () => {
    const root = createComposer({ locale: 'en' })
    const { inheritLocale, locale } = createComposer({
      locale: 'ja',
      inheritLocale: false,
      __root: root
    })
    expect(inheritLocale).toEqual(false)
    expect(locale.value).toEqual('ja')
  })

  test('sync root locale, fallbackLocale', async () => {
    const root = createComposer({
      locale: 'en',
      fallbackLocale: ['ja', 'fr']
    })
    const composer = createComposer({
      locale: 'ja',
      fallbackLocale: ['zh', 'de'],
      inheritLocale: true,
      __root: root
    })
    await nextTick()

    expect(composer.locale.value).toEqual('en')
    expect(composer.fallbackLocale.value).toEqual(['ja', 'fr'])

    root.locale.value = 'ja'
    root.fallbackLocale.value = ['zh', 'de']
    await nextTick()

    expect(composer.locale.value).toEqual('ja')
    expect(composer.fallbackLocale.value).toEqual(['zh', 'de'])

    composer.inheritLocale = false
    await nextTick()

    root.locale.value = 'en'
    root.fallbackLocale.value = ['ja', 'fr']
    await nextTick()

    expect(composer.locale.value).toEqual('ja')
    expect(composer.fallbackLocale.value).toEqual(['zh', 'de'])

    composer.inheritLocale = true
    await nextTick()

    expect(composer.locale.value).toEqual('en')
    expect(composer.fallbackLocale.value).toEqual(['ja', 'fr'])
  })

  test('t() follows the root locale after inheritLocale = true', () => {
    const messages = { en: { msg: 'from en' }, ja: { msg: 'from ja' } }
    const root = createComposer({ locale: 'en', messages })
    const child = createComposer({ locale: 'ja', inheritLocale: false, messages, __root: root })
    expect(child.t('msg')).toBe('from ja')

    child.inheritLocale = true

    expect(child.locale.value).toBe('en')
    expect(child.t('msg')).toBe('from en')
  })

  test('t() follows the root fallbackLocale after inheritLocale = true', () => {
    const messages = { en: {}, fr: { msg: 'from fr' }, de: { msg: 'from de' } }
    const root = createComposer({
      locale: 'en',
      fallbackLocale: 'fr',
      messages,
      missingWarn: false,
      fallbackWarn: false
    })
    const child = createComposer({
      locale: 'en',
      fallbackLocale: 'de',
      inheritLocale: false,
      messages,
      missingWarn: false,
      fallbackWarn: false,
      __root: root
    })
    expect(child.t('msg')).toBe('from de')

    child.inheritLocale = true

    expect(child.fallbackLocale.value).toBe('fr')
    expect(child.t('msg')).toBe('from fr')
  })

  test('n() follows the root locale after inheritLocale = true', () => {
    const root = createComposer({ locale: 'de' })
    const child = createComposer({ locale: 'en', inheritLocale: false, __root: root })
    expect(child.n(1234.5)).toBe('1,234.5')

    child.inheritLocale = true

    expect(child.n(1234.5)).toBe('1.234,5')
  })

  test('a sync watcher sees the message of the new root locale', async () => {
    const messages = { en: { msg: 'from en' }, ja: { msg: 'from ja' } }
    const root = createComposer({ locale: 'en', messages })
    const child = createComposer({ messages, __root: root })
    const message = computed(() => child.t('msg'))
    const seen: string[] = []
    const stop = watch(message, value => seen.push(value), { flush: 'sync' })

    root.locale.value = 'ja'
    await nextTick()
    const last = message.value
    stop()

    expect(seen).toEqual(['from ja'])
    expect(last).toBe('from ja')
  })

  test('a sync watcher sees the message of the new root fallbackLocale', async () => {
    const messages = { en: {}, fr: { msg: 'from fr' }, de: { msg: 'from de' } }
    const options = { messages, missingWarn: false, fallbackWarn: false }
    const root = createComposer({ locale: 'en', fallbackLocale: 'de', ...options })
    const child = createComposer({ ...options, __root: root })
    const message = computed(() => child.t('msg'))
    const seen: string[] = []
    const stop = watch(message, value => seen.push(value), { flush: 'sync' })

    root.fallbackLocale.value = 'fr'
    await nextTick()
    const last = message.value
    stop()

    expect(seen).toEqual(['from fr'])
    expect(last).toBe('from fr')
  })

  test('a sync watcher can change the locale that comes from the root', async () => {
    const messages = { en: { msg: 'from en' }, ja: { msg: 'from ja' }, fr: { msg: 'from fr' } }
    const root = createComposer({ locale: 'en', messages })
    const child = createComposer({ messages, __root: root })
    const stop = watch(child.locale, () => (child.locale.value = 'fr'), { flush: 'sync' })

    root.locale.value = 'ja'
    await nextTick()
    stop()

    expect(child.locale.value).toBe('fr')
    expect(child.t('msg')).toBe('from fr')
  })

  test('keeps the cached formatters when the root locale changes', async () => {
    const decimal = { minimumFractionDigits: 1 }
    const root = createComposer({ locale: 'en' })
    const child = createComposer({
      numberFormats: { en: { decimal }, de: { decimal } },
      __root: root
    })
    const read = async (locale: Locale) => {
      root.locale.value = locale
      await nextTick()
      return child.n(1234.5, 'decimal')
    }
    expect([await read('de'), await read('en')]).toEqual(['1.234,5', '1,234.5'])

    const spy = vi.spyOn(Intl, 'NumberFormat')
    const again = [await read('de'), await read('en')]
    const created = spy.mock.calls.length
    spy.mockRestore()

    expect(again).toEqual(['1.234,5', '1,234.5'])
    expect(created).toBe(0)
  })
})

describe('n() with a bigint', () => {
  const value = 12345678901234567890n
  const currency = { style: 'currency', currency: 'USD' } as const

  test('keeps all the digits', () => {
    const { n } = createComposer({ locale: 'en-US', numberFormats: { 'en-US': { currency } } })

    expect(n(value)).toEqual('12,345,678,901,234,567,890')
    expect(n(value, 'currency')).toEqual('$12,345,678,901,234,567,890.00')
    expect(n(value, { part: true, useGrouping: false })).toEqual([
      { type: 'integer', value: '12345678901234567890' }
    ])
  })

  test('falls back to the format of the root', () => {
    const root = createComposer({ locale: 'en-US', numberFormats: { 'en-US': { currency } } })
    const child = createComposer({
      locale: 'en-US',
      missingWarn: false,
      fallbackWarn: false,
      __root: root
    })

    expect(child.n(value, 'currency')).toEqual('$12,345,678,901,234,567,890.00')
  })
})

describe('availableLocales', () => {
  test('not initialize messages at composer creating', () => {
    const { availableLocales } = createComposer({})
    expect(availableLocales.value).toEqual(['en-US'])
  })

  test('initialize messages at composer creating', () => {
    const { availableLocales } = createComposer({
      messages: {
        en: {},
        ja: {},
        ru: {},
        fr: {}
      }
    })
    expect(availableLocales.value).toEqual(['en', 'ja', 'ru', 'fr'].sort())
  })
  test('reactive update', () => {
    const { availableLocales, setLocaleMessage } = createComposer({
      messages: {
        en: {}
      }
    })
    setLocaleMessage('ja', { hello: 'こんにちは、世界!' })
    expect(availableLocales.value).toEqual(['en', 'ja'].sort())
  })
})
describe('messages', () => {
  test('default value', () => {
    const { messages } = createComposer({})
    expect(messages.value).toEqual({
      'en-US': {}
    })
  })

  test('initialize at composer creating', () => {
    const { messages } = createComposer({
      messages: {
        en: { hello: 'Hello,world!' },
        ja: {
          hello: 'こんにちは、世界！',
          nest: {
            foo: {
              bar: 'ばー'
            }
          }
        }
      }
    })
    expect(messages.value).toEqual({
      en: { hello: 'Hello,world!' },
      ja: {
        hello: 'こんにちは、世界！',
        nest: {
          foo: {
            bar: 'ばー'
          }
        }
      }
    })
  })
})

describe('datetimeFormats', () => {
  test('default value', () => {
    const { datetimeFormats } = createComposer({})
    expect(datetimeFormats.value).toEqual({
      'en-US': {}
    })
  })

  test('initialize at composer creating', () => {
    const { datetimeFormats } = createComposer({
      datetimeFormats: {
        'en-US': {
          short: {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
          }
        },
        'ja-JP': {
          short: {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
          }
        }
      }
    })
    expect(datetimeFormats.value).toEqual({
      'en-US': {
        short: {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit'
        }
      },
      'ja-JP': {
        short: {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit'
        }
      }
    })
  })
})

describe('numberFormats', () => {
  test('default value', () => {
    const { numberFormats } = createComposer({})
    expect(numberFormats.value).toEqual({
      'en-US': {}
    })
  })

  test('initialize at composer creating', () => {
    const { numberFormats } = createComposer({
      numberFormats: {
        'en-US': {
          currency: {
            style: 'currency',
            currency: 'USD',
            currencyDisplay: 'symbol'
          }
        },
        'ja-JP': {
          currency: {
            style: 'currency',
            currency: 'JPY',
            currencyDisplay: 'symbol'
          }
        }
      }
    })
    expect(numberFormats.value).toEqual({
      'en-US': {
        currency: {
          style: 'currency',
          currency: 'USD',
          currencyDisplay: 'symbol'
        }
      },
      'ja-JP': {
        currency: {
          style: 'currency',
          currency: 'JPY',
          currencyDisplay: 'symbol'
        }
      }
    })
  })
})

describe('modifiers', () => {
  test('default', () => {
    const { modifiers } = createComposer({})
    expect(modifiers).toEqual({})
  })

  test('initialize at composer creating', () => {
    const _modifiers = {
      kebab: (str: VueMessageType) =>
        shared.isString(str) ? str.replace(/\s+/g, '-').toLowerCase() : str
    }
    const { modifiers, t } = createComposer({
      locale: 'en',
      messages: {
        en: {
          hello: 'hello world',
          hi: 'hi @.kebab:hello'
        }
      },
      modifiers: _modifiers
    })
    expect(modifiers).toEqual(_modifiers)
    expect(t('hi')).toEqual('hi hello-world')
  })

  test('Modifiers with Named, List and Literal Interpolation', () => {
    const { t } = createComposer({
      locale: 'en',
      messages: {
        en: {
          message: {
            greeting: "Hello, @.lower:{'message.name'}! You have {count} new messages.",
            name: '{name}'
          },

          welcome: "Welcome, @.upper:{'name'}! Today is @.capitalize:{'day'}.",
          name: '{0}',
          day: '{1}',

          literalMessage: "This is an email: foo{'@'}@.lower:domain",
          domain: 'SHOUTING'
        }
      }
    })

    expect(t('message.greeting', { name: 'Alice', count: 5 })).toEqual(
      'Hello, alice! You have 5 new messages.'
    )
    expect(t('welcome', ['bob', 'monday'])).toEqual('Welcome, BOB! Today is Monday.')
    expect(t('literalMessage')).toEqual('This is an email: foo@shouting')
  })

  test('pascal case', () => {
    const _modifiers = {
      snakeCase: (str: VueMessageType) => (shared.isString(str) ? str.split(' ').join('-') : str)
    }
    const { modifiers, t } = createComposer({
      locale: 'en',
      messages: {
        en: {
          address: 'home Address',
          snakeAddress: '@.snakeCase:address'
        }
      },
      modifiers: _modifiers
    })
    expect(modifiers).toEqual(_modifiers)
    expect(t('snakeAddress')).toEqual('home-Address')
  })

  describe('a local scope', () => {
    const wrap = (name: string) => (value: VueMessageType) => `${name}(${value as string})`
    const messages = {
      en: { name: 'name', local: '@.local:name', root: '@.root:name', both: '@.both:name' }
    }
    const createRoot = () =>
      createComposer({
        locale: 'en',
        messages,
        modifiers: { root: wrap('root'), both: wrap('root') }
      })
    const createLocal = (root: object, options: object = {}) =>
      createComposer({ locale: 'en', messages, ...options, __root: root } as ComposerOptions)

    test('its own modifiers and the ones of the root', () => {
      const root = createRoot()
      const { t } = createLocal(root, { modifiers: { local: wrap('local'), both: wrap('local') } })
      expect(t('local')).toEqual('local(name)')
      expect(t('root')).toEqual('root(name)')
      // its own one for the same name
      expect(t('both')).toEqual('local(name)')

      // the root does not change
      expect(Object.keys(root.modifiers)).toEqual(['root', 'both'])
      expect(root.t('both')).toEqual('root(name)')
    })

    test('without its own modifiers', () => {
      const root = createRoot()
      const { modifiers, t } = createLocal(root)
      expect(modifiers).toBe(root.modifiers)
      expect(t('both')).toEqual('root(name)')
    })

    test('a nested scope', () => {
      const parent = createLocal(createRoot(), { modifiers: { both: wrap('parent') } })
      expect(createLocal(parent).t('both')).toEqual('parent(name)')

      const { t } = createLocal(parent, { modifiers: { local: wrap('local') } })
      expect(t('local')).toEqual('local(name)')
      expect(t('both')).toEqual('parent(name)')
      expect(t('root')).toEqual('root(name)')
    })

    test('a modifier of the root with the name `__proto__`', () => {
      const root = createComposer({ locale: 'en', modifiers: { ['__proto__']: wrap('root') } })
      const { t } = createLocal(root, {
        messages: { en: { name: 'name', link: '@.__proto__:name' } },
        modifiers: { local: wrap('local') }
      })
      expect(t('link')).toEqual('root(name)')
    })

    test('a link to a message of the root', () => {
      const { t } = createLocal(createRoot(), {
        messages: { en: { link: '@:root / @:both / @.both:own', own: 'own' } },
        modifiers: { both: wrap('local') }
      })
      // the same text as `t()` of the key
      expect(t('both')).toEqual('root(name)')
      expect(t('link')).toEqual('root(name) / root(name) / local(own)')
    })
  })
})

describe('pluralRules', () => {
  test('default', () => {
    const { pluralRules } = createComposer({})
    expect(pluralRules).toEqual({})
  })

  test('specified', () => {
    const { pluralRules, t } = createComposer({
      locale: 'ru',
      pluralRules: _pluralRules,
      messages: {
        ru: {
          car: '0 машин | {n} машина | {n} машины | {n} машин'
        }
      }
    })

    expect(pluralRules).toEqual(_pluralRules)
    expect(t('car', 1)).toEqual('1 машина')
    expect(t('car', 2)).toEqual('2 машины')
    expect(t('car', 4)).toEqual('4 машины')
    expect(t('car', 12)).toEqual('12 машин')
    expect(t('car', 21)).toEqual('21 машина')
  })
})

describe('missingWarn', () => {
  test('default', () => {
    const { missingWarn } = createComposer({})
    expect(missingWarn).toEqual(true)
  })

  test('initialize at composer creating: boolean', () => {
    const { missingWarn } = createComposer({ missingWarn: false })
    expect(missingWarn).toEqual(false)
  })

  test('initialize at composer creating: regexp', () => {
    const { missingWarn } = createComposer({ missingWarn: /^(hi|hello)/ })
    expect(missingWarn).toEqual(/^(hi|hello)/)
  })
})

describe('fallbackWarn', () => {
  test('default', () => {
    const { fallbackWarn } = createComposer({})
    expect(fallbackWarn).toEqual(true)
  })

  test('initialize at composer creating: boolean', () => {
    const { fallbackWarn } = createComposer({ fallbackWarn: false })
    expect(fallbackWarn).toEqual(false)
  })

  test('initialize at composer creating: regexp', () => {
    const { fallbackWarn } = createComposer({ fallbackWarn: /^(hi|hello)/ })
    expect(fallbackWarn).toEqual(/^(hi|hello)/)
  })
})

describe('fallbackFormat', () => {
  test('default', () => {
    const { fallbackFormat } = createComposer({})
    expect(fallbackFormat).toEqual(false)
  })

  test('initialize at composer creating', () => {
    const { fallbackFormat } = createComposer({ fallbackFormat: true })
    expect(fallbackFormat).toEqual(true)
  })

  test('interpolation', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const { t } = createComposer({
      locale: 'en',
      fallbackLocale: ['ja', 'fr'],
      fallbackFormat: true,
      messages: {
        en: {},
        ja: {},
        fr: {}
      }
    })

    expect(t('hi, {name}!', { name: 'kazupon' })).toEqual('hi, kazupon!')
    expect(mockWarn).toHaveBeenCalledTimes(5)
  })
})

describe('fallbackRoot', () => {
  test('default', () => {
    const { fallbackRoot } = createComposer({})
    expect(fallbackRoot).toEqual(true)
  })

  test('initialize at composer creating', () => {
    const composer = createComposer({ fallbackRoot: false })
    expect(composer.fallbackRoot).toEqual(false)
    composer.fallbackRoot = true
    expect(composer.fallbackRoot).toEqual(true)
  })

  test('explicit false overrides a root that allows fallback', () => {
    const root = createComposer({
      locale: 'en',
      fallbackRoot: true,
      missingWarn: false,
      messages: { en: { title: 'Root title', menu: { about: 'About' } } }
    })
    const local = createComposer({ __root: root, fallbackRoot: false })

    expect(local.t('title')).toBe('title')
    expect(local.te('title')).toBe(false)
    expect(local.tm('menu')).toEqual({})
  })

  test('explicit true overrides a root that disables fallback', () => {
    const root = createComposer({
      locale: 'en',
      fallbackRoot: false,
      fallbackWarn: false,
      missingWarn: false,
      messages: { en: { title: 'Root title' } }
    })
    const local = createComposer({ __root: root, fallbackRoot: true })

    expect(local.t('title')).toBe('Root title')
  })

  test('inherits false when the option is omitted', () => {
    const root = createComposer({
      locale: 'en',
      fallbackRoot: false,
      missingWarn: false,
      messages: { en: { title: 'Root title' } }
    })
    const local = createComposer({ __root: root, inheritLocale: true })

    expect(local.fallbackRoot).toBe(false)
    expect(local.t('title')).toBe('title')
  })

  test('warnings', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const root = createComposer({
      locale: 'en',
      missingWarn: false,
      fallbackWarn: true,
      fallbackRoot: true
    })
    const { t } = createComposer({
      locale: 'en',
      fallbackLocale: ['fr', 'jp'],
      missingWarn: false,
      fallbackWarn: true,
      fallbackRoot: true,
      messages: {
        ja: {},
        en: {},
        fr: {}
      },
      __root: root
    })
    expect(t('hello')).toEqual('hello')
    expect(mockWarn).toHaveBeenCalled()
    expect(mockWarn.mock.calls[0][0]).toEqual(
      getWarnMessage(I18nWarnCodes.FALLBACK_TO_ROOT, {
        type: 'translate',
        key: 'hello'
      })
    )
  })

  test('not warnings', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const root = createComposer({
      locale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      fallbackRoot: true
    })
    const { t } = createComposer({
      locale: 'en',
      fallbackLocale: ['fr', 'jp'],
      missingWarn: false,
      fallbackWarn: false,
      fallbackRoot: true,
      messages: {
        ja: {},
        en: {},
        fr: {}
      },
      __root: root
    })
    expect(t('hello')).toEqual('hello')
    expect(mockWarn).not.toHaveBeenCalledTimes(1)
  })

  test('warning options of the call', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const root = createComposer({
      locale: 'en',
      messages: {
        en: { hello: 'Hello!' }
      }
    })
    const { t } = createComposer({
      locale: 'en',
      messages: {
        en: {}
      },
      __root: root
    })
    const fallbackToRoot = getWarnMessage(I18nWarnCodes.FALLBACK_TO_ROOT, {
      type: 'translate',
      key: 'hello'
    })

    expect(t('hello', {}, { missingWarn: false, fallbackWarn: false })).toEqual('Hello!')
    expect(mockWarn.mock.calls.map(call => call[0])).not.toContain(fallbackToRoot)

    // `fallbackWarn` of the global composer still outputs it
    mockWarn.mockClear()
    expect(t('hello', {}, { missingWarn: false })).toEqual('Hello!')
    expect(mockWarn.mock.calls.map(call => call[0])).toContain(fallbackToRoot)
  })

  test('warning options of the call for datetime and number formats', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const root = createComposer({
      locale: 'en-US',
      datetimeFormats: {
        'en-US': { short: { year: 'numeric', timeZone: 'UTC' } }
      },
      numberFormats: {
        'en-US': { currency: { style: 'currency', currency: 'USD' } }
      }
    })
    const { d, n } = createComposer({
      locale: 'en-US',
      datetimeFormats: { 'en-US': {} },
      numberFormats: { 'en-US': {} },
      __root: root
    })

    expect(d(new Date(0), { key: 'short', missingWarn: false, fallbackWarn: false })).toEqual(
      '1970'
    )
    expect(n(1, { key: 'currency', missingWarn: false, fallbackWarn: false })).toEqual('$1.00')
    const messages = mockWarn.mock.calls.map(call => call[0])
    expect(messages).not.toContain(
      getWarnMessage(I18nWarnCodes.FALLBACK_TO_ROOT, { type: 'datetime format', key: 'short' })
    )
    expect(messages).not.toContain(
      getWarnMessage(I18nWarnCodes.FALLBACK_TO_ROOT, { type: 'number format', key: 'currency' })
    )
  })

  test('warning options of the call turn on the warning', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const root = createComposer({
      locale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: {
        en: { hello: 'Hello!' }
      }
    })
    const { t } = createComposer({
      locale: 'en',
      messages: {
        en: {}
      },
      __root: root
    })

    expect(t('hello', {}, { missingWarn: true })).toEqual('Hello!')
    expect(mockWarn.mock.calls.map(call => call[0])).toContain(
      getWarnMessage(I18nWarnCodes.FALLBACK_TO_ROOT, { type: 'translate', key: 'hello' })
    )
  })

  test('default: false falls back to the root', () => {
    const root = createComposer({
      locale: 'en',
      messages: {
        en: { car: 'car | cars' }
      }
    })
    const { t } = createComposer({
      locale: 'en',
      messages: {
        en: {}
      },
      __root: root
    })
    expect(t('car', 2)).toEqual('cars')
    expect(t('car', 2, { default: false })).toEqual('cars')
  })

  test('fallbackFormat and default: false fall back to the root', () => {
    const root = createComposer({
      locale: 'en',
      messages: {
        en: { car: 'car | cars' }
      }
    })
    const { t } = createComposer({
      locale: 'en',
      fallbackFormat: true,
      messages: {
        en: {}
      },
      __root: root
    })
    expect(t('car', 2)).toEqual('cars')
    expect(t('car', 2, { default: false })).toEqual('cars')
  })

  test('the messages of the root come before the default message', () => {
    const root = createComposer({
      locale: 'en',
      messages: {
        en: { hello: 'hello!', list: 'hello, {0}!', named: 'hello, {name}!', car: 'car | cars' }
      }
    })
    const { t } = createComposer({
      locale: 'en',
      messages: {
        en: {}
      },
      __root: root
    })
    expect(t('hello', 'default')).toEqual('hello!')
    expect(t('hello', 'default', { locale: 'en' })).toEqual('hello!')
    expect(t('list', ['kazupon'], 'default')).toEqual('hello, kazupon!')
    expect(t('named', { name: 'kazupon' }, 'default')).toEqual('hello, kazupon!')
    expect(t('named', { name: 'kazupon' }, { default: 'default' })).toEqual('hello, kazupon!')
    expect(t('named', { name: 'kazupon' }, { default: true })).toEqual('hello, kazupon!')
    expect(t('car', 2, { default: 'default' })).toEqual('cars')
    // no messages have the key
    expect(t('nothing', 'default')).toEqual('default')
    expect(t('nothing {name}', { name: 'kazupon' }, { default: true })).toEqual('nothing kazupon')
  })

  test('the messages of the root come before the key of fallbackFormat', () => {
    const root = createComposer({
      locale: 'en',
      messages: {
        en: { named: 'hello, {name}!', car: 'car | cars' }
      }
    })
    const { t } = createComposer({
      locale: 'en',
      fallbackFormat: true,
      messages: {
        en: {}
      },
      __root: root
    })
    expect(t('named', { name: 'kazupon' })).toEqual('hello, kazupon!')
    expect(t('car', 2)).toEqual('cars')
    // no messages have the key
    expect(t('nothing {name}', { name: 'kazupon' })).toEqual('nothing kazupon')
  })

  test('the messages of the parent scopes come before the default message', () => {
    const global = createComposer({
      locale: 'en',
      messages: {
        en: { inGlobal: 'global' }
      }
    })
    const parent = createComposer({
      locale: 'en',
      messages: {
        en: { inParent: 'parent' }
      },
      __root: global
    })
    const { t } = createComposer({
      locale: 'en',
      fallbackFormat: true,
      messages: {
        en: {}
      },
      __root: parent
    })
    expect(t('inParent', 'default')).toEqual('parent')
    expect(t('inGlobal', 'default')).toEqual('global')
    expect(t('inGlobal')).toEqual('global')
    expect(t('nothing', 'default')).toEqual('default')
  })

  test('the missing handlers are called once for the default message', () => {
    const rootMissing = vi.fn()
    const localMissing = vi.fn()
    const root = createComposer({
      locale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      missing: rootMissing,
      messages: {
        en: {}
      }
    })
    const { t } = createComposer({
      locale: 'en',
      missing: localMissing,
      messages: {
        en: {}
      },
      __root: root
    })
    expect(t('nothing', 'default')).toEqual('default')
    expect(localMissing).toHaveBeenCalledTimes(1)
    expect(localMissing.mock.calls[0].slice(0, 2)).toEqual(['en', 'nothing'])
    expect(rootMissing).toHaveBeenCalledTimes(1)
    expect(rootMissing.mock.calls[0].slice(0, 2)).toEqual(['en', 'nothing'])
  })

  test('a translation in postTranslation calls the missing handler while the default message is used', () => {
    const root = createComposer({
      locale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: {
        en: {}
      }
    })
    const { t, setPostTranslationHandler } = createComposer({
      locale: 'en',
      missing: (_locale: Locale, key: Path) => (key === 'suffix' ? 'Suffix' : undefined),
      messages: {
        en: {}
      },
      __root: root
    })
    setPostTranslationHandler(
      <VueMessageType>(str: VueMessageType, key: string) =>
        (key === 'outer' ? `${str} ${t('suffix')}` : str) as VueMessageType
    )
    expect(t('outer', 'default')).toEqual('default Suffix')
  })

  test('a missing handler set while the default message is used stays', () => {
    const root = createComposer({
      locale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: {
        en: {}
      }
    })
    const first = vi.fn()
    const second = vi.fn()
    const { t, getMissingHandler, setMissingHandler, setPostTranslationHandler } = createComposer({
      locale: 'en',
      missing: first as MissingHandler,
      messages: {
        en: {}
      },
      __root: root
    })
    setPostTranslationHandler(<VueMessageType>(str: VueMessageType) => {
      setMissingHandler(second as MissingHandler)
      return str
    })
    expect(t('outer', 'default')).toEqual('default')
    expect(getMissingHandler()).toBe(second)
    t('next')
    expect(first.mock.calls.map(call => call[1])).toEqual(['outer'])
    expect(second.mock.calls.map(call => call[1])).toEqual(['next'])
  })

  test('escapeParameter and postTranslation with the default message', () => {
    const root = createComposer({
      locale: 'en',
      warnHtmlMessage: false,
      postTranslation: (str: unknown) => `root: ${str}`,
      messages: {
        en: { named: 'hello, <b>{name}</b>!' }
      }
    })
    const { t } = createComposer({
      locale: 'en',
      escapeParameter: true,
      postTranslation: (str: unknown) => `local: ${str}`,
      messages: {
        en: {}
      },
      __root: root
    })
    // the message of the root, with the parameters escaped as this composer does
    expect(t('named', { name: '<i>kazupon</i>' }, 'default')).toEqual(
      'root: hello, <b>&lt;i&gt;kazupon&lt;&#x2F;i&gt;</b>!'
    )
    // the default message, with the settings of this composer
    expect(t('nothing', { name: '<i>kazupon</i>' }, 'default <b>{name}</b>')).toEqual(
      'local: default <b>&lt;i&gt;kazupon&lt;&#x2F;i&gt;</b>'
    )
  })
})

describe('warnHtmlMessage', () => {
  test('default', () => {
    const { warnHtmlMessage } = createComposer({})
    expect(warnHtmlMessage).toEqual(true)
  })

  test('initialize at composer creating', () => {
    const composer = createComposer({ warnHtmlMessage: false })
    expect(composer.warnHtmlMessage).toEqual(false)
    composer.warnHtmlMessage = true
    expect(composer.warnHtmlMessage).toEqual(true)
  })
})

describe('warning options of a local scope', () => {
  // the warnings that `fn` outputs
  function getWarnings(fn: () => void): string[] {
    // no `vi.spyOn()`: the composers keep the `warn` function of the time when they were created
    const mockWarn = vi.mocked(shared.warn)
    mockWarn.mockClear()
    fn()
    return mockWarn.mock.calls.map(([message]) => message)
  }
  const notFound = (key: string) => `Not found '${key}' key in 'en' locale messages.`
  const fallbackToRoot = (key: string) => `Fall back to translate '${key}' with root locale.`
  const createLocal = (root: Composer, options: object = {}) =>
    createComposer({ ...options, __root: root } as ComposerOptions)

  describe.each(['missingWarn', 'fallbackWarn', 'warnHtmlMessage'] as const)('%s', name => {
    test.each([true, false])('%s comes before the setting of the root', own => {
      const root = createComposer({ [name]: !own })
      expect(createLocal(root, { [name]: own })[name]).toBe(own)
    })

    test('the setting of the root is used when the option is not given', () => {
      const root = createComposer({ [name]: false })
      expect(createLocal(root)[name]).toBe(false)
      expect(createLocal(root, { [name]: undefined })[name]).toBe(false)
    })

    test('the root of a nested scope is the parent scope', () => {
      const parent = createLocal(createComposer({}), { [name]: false })
      expect(createLocal(parent)[name]).toBe(false)
    })
  })

  test('a scope without warnings is silent for the keys and the formats of the root', () => {
    const root = createComposer({
      locale: 'en',
      messages: { en: { title: 'Title' } },
      numberFormats: { en: { percent: { style: 'percent' } } }
    })
    const { t, te, n } = createComposer({
      locale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: { en: {} },
      __root: root
    })
    const warnings = getWarnings(() => {
      expect(t('title')).toBe('Title')
      expect(te('title')).toBe(true)
      expect(n(0.5, 'percent')).toBe('50%')
    })
    expect(warnings).toEqual([])
    // no scope has the key: the root warns with its own settings
    expect(getWarnings(() => t('nope'))).toEqual([notFound('nope')])
  })

  test('regular expressions', () => {
    const root = createComposer({ locale: 'en', missingWarn: false, fallbackWarn: false })
    const { t } = createComposer({
      locale: 'en',
      missingWarn: /^app\./,
      fallbackWarn: /^lib\./,
      messages: { en: {} },
      __root: root
    })
    expect(getWarnings(() => t('app.title'))).toEqual([
      notFound('app.title'),
      fallbackToRoot('app.title')
    ])
    expect(getWarnings(() => t('lib.title'))).toEqual([fallbackToRoot('lib.title')])
    expect(getWarnings(() => t('title'))).toEqual([])
  })

  test('messages with HTML', () => {
    const root = createComposer({
      locale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: { en: { root: '<b>root</b>' } }
    })
    const { t } = createComposer({
      locale: 'en',
      warnHtmlMessage: false,
      messages: { en: { local: '<b>local</b>' } },
      __root: root
    })
    expect(getWarnings(() => t('local'))).toEqual([])
    expect(getWarnings(() => t('root'))).toEqual([expect.stringContaining('<b>root</b>')])
  })

  test('links to the root', () => {
    const warnings = (own: boolean, options: object = {}) => {
      const root = createComposer({
        locale: 'en',
        missingWarn: !own,
        warnHtmlMessage: !own,
        messages: { en: { root: '<b>root</b>' } }
      })
      const { t } = createComposer({
        locale: 'en',
        missingWarn: own,
        warnHtmlMessage: own,
        messages: { en: { toRoot: '@:root', toNobody: '@:nope' } },
        __root: root
      })
      return getWarnings(() => ['toRoot', 'toNobody'].map(key => t(key, {}, options)))
    }
    const html = expect.stringContaining('<b>root</b>')

    // the root warns with its own settings, as it does for `t()` of the key
    expect(warnings(false)).toEqual([html, notFound('nope')])
    expect(warnings(true)).toEqual([])
    // the options of the call come first
    expect(warnings(false, { missingWarn: false })).toEqual([html])
    expect(warnings(true, { missingWarn: true })).toEqual([notFound('nope')])
  })
})

describe('escapeParameter', () => {
  const messages = { en: { named: 'hello, <b>{name}</b>!', list: 'hello, <b>{0}</b>!' } }

  test('default', () => {
    const { escapeParameter } = createComposer({})
    expect(escapeParameter).toEqual(false)
  })

  test('a local scope takes the setting of the root', () => {
    const root = createComposer({ locale: 'en', escapeParameter: true })
    const { t, escapeParameter } = createComposer({
      locale: 'en',
      warnHtmlMessage: false,
      messages,
      __root: root
    })
    expect(escapeParameter).toEqual(true)
    expect(t('named', { name: '<i>kazupon</i>' })).toEqual(
      'hello, <b>&lt;i&gt;kazupon&lt;&#x2F;i&gt;</b>!'
    )
    expect(t('list', ['<i>kazupon</i>'])).toEqual('hello, <b>&lt;i&gt;kazupon&lt;&#x2F;i&gt;</b>!')
  })

  test('a local scope in a local scope takes the setting of the global scope', () => {
    const root = createComposer({ locale: 'en', escapeParameter: true })
    const parent = createComposer({ locale: 'en', __root: root })
    const local = createComposer({ locale: 'en', __root: parent })
    expect(parent.escapeParameter).toEqual(true)
    expect(local.escapeParameter).toEqual(true)
  })

  test('the option of a local scope comes before the setting of the root', () => {
    const root = createComposer({ locale: 'en', escapeParameter: true })
    const local = createComposer({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: false,
      messages,
      __root: root
    })
    expect(local.escapeParameter).toEqual(false)
    expect(local.t('named', { name: '<i>kazupon</i>' })).toEqual('hello, <b><i>kazupon</i></b>!')

    const strict = createComposer({
      locale: 'en',
      escapeParameter: true,
      __root: createComposer({ locale: 'en' })
    })
    expect(strict.escapeParameter).toEqual(true)
  })

  test('the messages of the root are escaped when the local scope escapes the parameters', () => {
    const root = createComposer({
      locale: 'en',
      warnHtmlMessage: false,
      messages: {
        en: {
          ...messages.en,
          apples: 'no apples | one apple for <b>{name}</b> | {count} apples for <b>{name}</b>'
        }
      }
    })
    const { t } = createComposer({
      locale: 'en',
      escapeParameter: true,
      messages: { en: {} },
      __root: root
    })
    expect(t('named', { name: '<i>kazupon</i>' })).toEqual(
      'hello, <b>&lt;i&gt;kazupon&lt;&#x2F;i&gt;</b>!'
    )
    expect(t('list', ['<i>kazupon</i>'])).toEqual('hello, <b>&lt;i&gt;kazupon&lt;&#x2F;i&gt;</b>!')
    expect(t('apples', { name: '<i>kazupon</i>' }, 2)).toEqual(
      '2 apples for <b>&lt;i&gt;kazupon&lt;&#x2F;i&gt;</b>'
    )
    // the option of the call comes first
    expect(t('named', { name: '<i>kazupon</i>' }, { escapeParameter: false })).toEqual(
      'hello, <b><i>kazupon</i></b>!'
    )
    // the root itself does not escape them
    expect(root.t('named', { name: '<i>kazupon</i>' })).toEqual('hello, <b><i>kazupon</i></b>!')
  })
})

describe('postTranslation', () => {
  test('default', () => {
    const { getPostTranslationHandler, setPostTranslationHandler, t } = createComposer({
      locale: 'en',
      messages: {
        en: { hello: ' hello world! ' }
      }
    })
    expect(getPostTranslationHandler()).toEqual(null)

    let key = ''
    const handler = <VueMessageType>(str: VueMessageType, _key: string) => {
      key = _key
      return shared.isString(str) ? str.trim() : str
    }
    setPostTranslationHandler(handler)
    expect(t('hello')).toEqual('hello world!')
    expect(key).toEqual('hello')
    expect(getPostTranslationHandler()).toEqual(handler)
  })

  test('initialize at composer creating', () => {
    const handler = <VueMessageType>(str: VueMessageType) =>
      shared.isString(str) ? str.trim() : str
    const { getPostTranslationHandler, t } = createComposer({
      locale: 'en',
      messages: {
        en: { hello: ' hello world! ' }
      },
      postTranslation: handler
    })
    expect(t('hello')).toEqual('hello world!')
    expect(getPostTranslationHandler()).toEqual(handler)
  })
})

describe('getMissingHandler / setMissingHandler', () => {
  test('default', () => {
    const { getMissingHandler, setMissingHandler } = createComposer({})
    expect(getMissingHandler()).toEqual(null)

    const missing = () => {}
    setMissingHandler(missing as MissingHandler)
    expect(getMissingHandler()).toEqual(missing)
  })

  test('initialize at composer creating', () => {
    const missing = () => {}
    const { getMissingHandler } = createComposer({ missing })
    expect(getMissingHandler()).toEqual(missing)
  })

  test('reset with null', () => {
    const missing = vi.fn()
    const { t, getMissingHandler, setMissingHandler } = createComposer({
      locale: 'en',
      missing,
      missingWarn: false,
      fallbackWarn: false
    })
    t('foo')
    expect(missing).toHaveBeenCalledTimes(1)

    setMissingHandler(null)
    expect(getMissingHandler()).toEqual(null)
    t('bar')
    expect(missing).toHaveBeenCalledTimes(1)
  })

  test('reset with undefined', () => {
    const missing = vi.fn()
    const { t, getMissingHandler, setMissingHandler } = createComposer({
      locale: 'en',
      missing,
      missingWarn: false,
      fallbackWarn: false
    })

    setMissingHandler(undefined as any)
    expect(getMissingHandler()).toEqual(null)
    expect(() => t('foo')).not.toThrow()
    expect(missing).not.toHaveBeenCalled()
  })
})

const ErrorCodes = {
  Code1: 1
}

type ErrorCodes = (typeof ErrorCodes)[keyof typeof ErrorCodes]

describe('t', () => {
  test('basic', () => {
    const { t } = createComposer({
      locale: 'en',
      messages: {
        en: { hi: 'hi kazupon !' }
      }
    })
    expect(t('hi')).toEqual('hi kazupon !')
  })

  test('list', () => {
    const { t } = createComposer({
      locale: 'en',
      messages: {
        en: { hi: 'hi {0} !' }
      }
    })
    expect(t('hi', ['kazupon'])).toEqual('hi kazupon !')
  })

  test('named', () => {
    const { t } = createComposer({
      locale: 'en',
      messages: {
        en: { hi: 'hi {name} !' }
      }
    })
    expect(t('hi', { name: 'kazupon' })).toEqual('hi kazupon !')
  })

  test('literal', () => {
    const { t } = createComposer({
      locale: 'en',
      messages: {
        en: {
          ascii: `hi {'kazupon'} !`,
          multibytes: `hi {'かずぽん'} !`,
          emoji: `hi {'😺'} !`,
          specials: `hi {'${'!#%^&*()-_+=[]:;?.<>"`'}'} !`,
          escapedSingleQuote: `hi {'\\''} !`,
          escapedSlash: `hi {'\\\\'} !`,
          unicode4digits: `hi {'${'\u0041'}'} !`,
          escapedUnicode4digits: `hi {'\\\\u0041'} !`,
          unicode6digits: `hi {'${'U01F602'}'} !`,
          escapedUnicode6digits: `hi {'\\\\U01F602'} !`
        }
      }
    })
    expect(t('ascii')).toEqual('hi kazupon !')
    expect(t('multibytes')).toEqual('hi かずぽん !')
    expect(t('emoji')).toEqual('hi 😺 !')
    expect(t('specials')).toEqual(`hi ${'!#%^&*()-_+=[]:;?.<>"`'} !`)
    expect(t('escapedSingleQuote')).toEqual(`hi ' !`)
    expect(t('escapedSlash')).toEqual('hi \\ !')
    expect(t('unicode4digits')).toEqual('hi A !')
    expect(t('escapedUnicode4digits')).toEqual(`hi \\u0041 !`)
    expect(t('unicode6digits')).toEqual('hi U01F602 !')
    expect(t('escapedUnicode6digits')).toEqual(`hi \\U01F602 !`)
  })

  test('linked', () => {
    const { t } = createComposer({
      locale: 'en',
      messages: {
        en: {
          name: 'kazupon',
          hi: 'hi @.upper:name !',
          actions: {
            photo: 'added {count} @:photo'
          },
          photo: 'photo | photos',
          collection: 'Collection | Collections',
          file: 'File | Files',
          collection_name: '@:collection @:name',
          file_name: '@:file @:name'
        }
      }
    })
    expect(t('hi')).toEqual('hi KAZUPON !')
    expect(t('actions.photo', { count: 2 })).toEqual('added 2 photos') // linked pluralization
    expect(t('collection_name', { count: 2 })).toEqual('Collections kazupon')
    expect(t('file_name', { count: 1 })).toEqual('File kazupon')
  })

  test('plural', () => {
    const { t, n } = createComposer({
      locale: 'en',
      messages: {
        en: { apple: 'no apples | one apple | {count} apples' }
      }
    })
    expect(t('apple', 0)).toEqual('no apples')
    expect(t('apple', 1)).toEqual('one apple')
    expect(t('apple', 10)).toEqual('10 apples')
    expect(t('apple', { count: 20 }, 10)).toEqual('20 apples')
    expect(t('apple', { count: n(1000) }, 1000)).toEqual('1,000 apples')
  })

  test('plural with fractional counts', () => {
    const { t } = createComposer({
      locale: 'en',
      messages: {
        en: { hours: 'no hours | one hour | {count} hours' }
      }
    })
    expect(t('hours', 0.5)).toEqual('0.5 hours')
    expect(t('hours', 1.5)).toEqual('1.5 hours')
    expect(t('hours', { count: 1.5 })).toEqual('1.5 hours')
  })

  test('missing', () => {
    const missing = (_locale: Locale, key: string) => {
      return key.toUpperCase()
    }
    const { t } = createComposer({
      locale: 'en',
      missing,
      messages: {
        en: {}
      }
    })
    expect(t('foo.bar.buz')).toEqual('FOO.BAR.BUZ')
  })

  test('computed property name', () => {
    const { t } = createComposer({
      locale: 'en',
      messages: {
        en: {
          [ErrorCodes.Code1]: 'computed property name'
        }
      }
    })

    expect(t(ErrorCodes.Code1)).toEqual('computed property name')
  })

  test('reactivity', async () => {
    const EN_HELLO = 'Hello!'
    const JA_HELLO = 'こんにちは！'
    const { t, locale } = createComposer({
      locale: 'en',
      messages: {
        en: { hello: EN_HELLO },
        ja: { hello: JA_HELLO }
      }
    })

    expect(t('hello')).toEqual(EN_HELLO)
    locale.value = 'ja'
    await nextTick()
    expect(t('hello')).toEqual(JA_HELLO)
    locale.value = 'en'
    await nextTick()
    expect(t('hello')).toEqual(EN_HELLO)
    locale.value = 'ja'
    await nextTick()
    expect(t('hello')).toEqual(JA_HELLO)
  })

  test('default msg', () => {
    const { t } = createComposer({
      locale: 'en',
      messages: {
        en: { hello: 'Hello!' }
      }
    })
    expect(t('foo', '')).toEqual('')
  })
})

describe('rt', () => {
  test('compilation', () => {
    const { rt, messages } = createComposer({
      locale: 'en',
      messages: {
        en: {
          text: 'hi dio!',
          list: 'hi {0}!',
          named: 'hi {name}!',
          name: 'dio',
          linked: 'hi @.upper:name !',
          pural: 'no apples | one apple | {count} apples'
        }
      }
    })

    expect(rt(messages.value.en.text)).toEqual('hi dio!')
    expect(rt(messages.value.en.list, ['dio'])).toEqual('hi dio!')
    expect(rt(messages.value.en.named, { name: 'dio' })).toEqual('hi dio!')
    expect(rt(messages.value.en.linked)).toEqual('hi DIO !')
    expect(rt(messages.value.en.pural, 2)).toEqual('2 apples')
  })

  test('message functions', () => {
    const { rt, messages } = createComposer({
      locale: 'en',
      messages: {
        en: {
          text: () => 'hi dio!',
          // oxlint-disable-next-line @typescript-eslint/restrict-template-expressions --- ignore for testing
          list: (ctx: MessageContext<VueMessageType>) => `hi ${ctx.list(0)}!`,
          // oxlint-disable-next-line @typescript-eslint/restrict-template-expressions --- ignore for testing
          named: (ctx: MessageContext<VueMessageType>) => `hi ${ctx.named('name')}!`,
          name: 'dio',
          // oxlint-disable-next-line @typescript-eslint/no-base-to-string, @typescript-eslint/restrict-template-expressions --- ignore for testing
          linked: (ctx: MessageContext<VueMessageType>) => `hi ${ctx.linked('name', 'upper')} !`,
          pural: (ctx: MessageContext<VueMessageType>) =>
            // oxlint-disable-next-line @typescript-eslint/restrict-template-expressions --- ignore for testing
            ctx.plural(['no apples', 'one apple', `${ctx.named('count')} apples`]) as string
        }
      }
    })

    expect(rt(messages.value.en.text)).toEqual('hi dio!')
    expect(rt(messages.value.en.list, ['dio'])).toEqual('hi dio!')
    expect(rt(messages.value.en.named, { name: 'dio' })).toEqual('hi dio!')
    expect(rt(messages.value.en.linked)).toEqual('hi DIO !')
    expect(rt(messages.value.en.pural, 2)).toEqual('2 apples')
  })

  test('AST', () => {
    const { rt, messages } = createComposer({
      locale: 'en',
      messages: {
        en: {
          text: {
            type: 0,
            body: {
              type: 2,
              items: [
                {
                  type: 3,
                  value: 'hi dio!'
                }
              ],
              static: 'hi dio!'
            }
          },
          list: {
            type: 0,
            body: {
              type: 2,
              items: [
                {
                  type: 3,
                  value: 'hi '
                },
                {
                  type: 5,
                  index: 0
                },
                {
                  type: 3,
                  value: '!'
                }
              ]
            }
          },
          named: {
            type: 0,
            body: {
              type: 2,
              items: [
                {
                  type: 3,
                  value: 'hi '
                },
                {
                  type: 4,
                  key: 'name'
                },
                {
                  type: 3,
                  value: '!'
                }
              ]
            }
          },
          name: {
            type: 0,
            body: {
              type: 2,
              items: [
                {
                  type: 3,
                  value: 'dio'
                }
              ],
              static: 'dio'
            }
          },
          linked: {
            type: 0,
            body: {
              type: 2,
              items: [
                {
                  type: 3,
                  value: 'hi '
                },
                {
                  type: 6,
                  modifier: {
                    type: 8,
                    value: 'upper'
                  },
                  key: {
                    type: 7,
                    value: 'name'
                  }
                },
                {
                  type: 3,
                  value: ' !'
                }
              ]
            }
          },
          pural: {
            type: 0,
            body: {
              type: 1,
              cases: [
                {
                  type: 2,
                  items: [
                    {
                      type: 3,
                      value: 'no apples'
                    }
                  ],
                  static: 'no apples'
                },
                {
                  type: 2,
                  items: [
                    {
                      type: 3,
                      value: 'one apple'
                    }
                  ],
                  static: 'one apple'
                },
                {
                  type: 2,
                  items: [
                    {
                      type: 4,
                      key: 'count'
                    },
                    {
                      type: 3,
                      value: ' apples'
                    }
                  ]
                }
              ]
            }
          }
        }
      }
    })

    expect(rt(messages.value.en.text)).toEqual('hi dio!')
    expect(rt(messages.value.en.list, ['dio'])).toEqual('hi dio!')
    expect(rt(messages.value.en.named, { name: 'dio' })).toEqual('hi dio!')
    expect(rt(messages.value.en.linked)).toEqual('hi DIO !')
    expect(rt(messages.value.en.pural, 2)).toEqual('2 apples')
  })
})

describe('d', () => {
  test('basic', () => {
    const { d } = createComposer({
      locale: 'en-US',
      fallbackLocale: ['ja-JP'],
      datetimeFormats: {
        'en-US': {
          short: {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'America/New_York'
          }
        },
        'ja-JP': {
          long: {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            timeZone: 'Asia/Tokyo'
          },
          short: {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Tokyo'
          }
        }
      }
    })
    const dt = new Date(Date.UTC(2012, 11, 20, 3, 0, 0))
    expect(d(dt, { key: 'long', fallbackWarn: false })).toEqual('2012/12/20 12:00:00')
    expect(d(dt, { key: 'short', locale: 'ja-JP', year: '2-digit' })).toEqual('12/12/20 12:00')
  })

  test('missing', () => {
    const { d } = createComposer({
      locale: 'en-US',
      datetimeFormats: {
        'en-US': {}
      }
    })
    const dt = new Date(Date.UTC(2012, 11, 20, 3, 0, 0))
    expect(d(dt, { key: 'long' })).toEqual('')
  })

  test('iso', () => {
    const { d } = createComposer({
      locale: 'en-US',
      datetimeFormats: {
        'en-US': {
          short: {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'America/New_York'
          }
        }
      }
    })
    const dt = '2012-12-20T12:00:00Z'
    expect(d(dt, { key: 'short', fallbackWarn: false })).toEqual('12/20/2012, 07:00 AM')
  })

  test('parts formatting', () => {
    const { d } = createComposer({
      locale: 'en-US',
      datetimeFormats: {
        'en-US': {
          short: {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'America/New_York'
          }
        },
        'ja-JP': {
          long: {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            timeZone: 'America/New_York'
          },
          short: {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Tokyo'
          }
        }
      }
    })
    const dt = new Date(2015, 12)
    expect(d(dt, { key: 'short', part: true, year: '2-digit' })).toEqual([
      { type: 'month', value: '12' },
      { type: 'literal', value: '/' },
      { type: 'day', value: '31' },
      { type: 'literal', value: '/' },
      { type: 'year', value: '15' },
      { type: 'literal', value: ', ' },
      { type: 'hour', value: '07' },
      { type: 'literal', value: ':' },
      { type: 'minute', value: '00' },
      { type: 'literal', value: ' ' },
      { type: 'dayPeriod', value: 'PM' }
    ])
    expect(d(dt, { key: 'short', locale: 'en-US', part: true })).toEqual([
      { type: 'month', value: '12' },
      { type: 'literal', value: '/' },
      { type: 'day', value: '31' },
      { type: 'literal', value: '/' },
      { type: 'year', value: '2015' },
      { type: 'literal', value: ', ' },
      { type: 'hour', value: '07' },
      { type: 'literal', value: ':' },
      { type: 'minute', value: '00' },
      { type: 'literal', value: ' ' },
      { type: 'dayPeriod', value: 'PM' }
    ])
    expect(d(dt, { key: 'long', locale: 'ja-JP', part: true })).toEqual([
      { type: 'year', value: '2015' },
      { type: 'literal', value: '/' },
      { type: 'month', value: '12' },
      { type: 'literal', value: '/' },
      { type: 'day', value: '31' },
      { type: 'literal', value: ' ' },
      { type: 'hour', value: '19' },
      { type: 'literal', value: ':' },
      { type: 'minute', value: '00' },
      { type: 'literal', value: ':' },
      { type: 'second', value: '00' }
    ])
  })
})

describe('n', () => {
  test('basic', () => {
    const { n } = createComposer({
      locale: 'en-US',
      fallbackLocale: ['ja-JP'],
      numberFormats: {
        'en-US': {
          currency: {
            style: 'currency',
            currency: 'USD',
            currencyDisplay: 'symbol'
          },
          decimal: {
            style: 'decimal',
            useGrouping: false
          }
        },
        'ja-JP': {
          currency: {
            style: 'currency',
            currency: 'JPY' /*, currencyDisplay: 'symbol'*/
          },
          numeric: {
            style: 'decimal',
            useGrouping: false
          },
          percent: {
            style: 'percent',
            useGrouping: false
          }
        }
      }
    })
    expect(n(0.99, { key: 'percent', fallbackWarn: false })).toEqual('99%')
    // overrides
    expect(n(10100, { key: 'currency', locale: 'ja-JP', currency: 'EUR' })).toEqual('€10,100.00')
  })

  test('minimumFractionDigits, maximumFractionDigits', () => {
    const { n } = createComposer({
      locale: 'en-US',
      fallbackLocale: ['ja-JP'],
      numberFormats: {
        'en-US': {
          currency: {
            style: 'currency',
            currency: 'USD',
            minimumFractionDigits: 0,
            maximumFractionDigits: 2
          },
          decimal: {
            style: 'decimal',
            currency: 'USD',
            minimumFractionDigits: 0,
            maximumFractionDigits: 2
          }
        },
        'ja-JP': {
          currency: {
            style: 'currency',
            currency: 'JPY' /*, currencyDisplay: 'symbol'*/
          },
          numeric: {
            style: 'decimal',
            useGrouping: false
          },
          percent: {
            style: 'percent',
            useGrouping: false
          }
        }
      }
    })
    expect(n(0.99, { key: 'currency', fallbackWarn: false })).toEqual('$0.99')
    expect(n(1.1111, { key: 'decimal', fallbackWarn: false })).toEqual('1.11')
    expect(n(12345.1161, { key: 'decimal', fallbackWarn: false })).toEqual('12,345.12')
  })
  test('minimumSignificantDigits, maximumSignificantDigits', () => {
    const { n } = createComposer({
      locale: 'en-US',
      fallbackLocale: ['ja-JP'],
      numberFormats: {
        'en-US': {
          decimal: {
            style: 'decimal',
            currency: 'USD',
            minimumSignificantDigits: 3,
            maximumSignificantDigits: 5
          }
        },
        'ja-JP': {
          decimal: {
            style: 'decimal',
            currency: 'JPY',
            minimumSignificantDigits: 3,
            maximumSignificantDigits: 5
          }
        }
      }
    })
    expect(n(1, { key: 'decimal', fallbackWarn: false })).toEqual('1.00')
    expect(n(214528.1161, { key: 'decimal', fallbackWarn: false })).toEqual('214,530')
    expect(n(12145281111, 'decimal')).toEqual('12,145,000,000')
  })

  test('notation', () => {
    const { n } = createComposer({
      locale: 'en-US',
      fallbackLocale: ['ja-JP'],
      numberFormats: {
        'en-US': {
          decimal: {
            style: 'decimal',
            currency: 'USD',
            notation: 'scientific'
          }
        },
        'ja-JP': {
          decimal: {
            style: 'decimal',
            currency: 'JPY',
            notation: 'engineering'
          }
        },
        'zh-CN': {
          decimal: {
            style: 'decimal',
            currency: 'CNY',
            notation: 'compact'
          }
        }
      }
    })
    expect(n(12145281111, { key: 'decimal' })).toEqual('1.215E10')
    expect(n(12145281111, 'decimal', 'ja-JP')).toEqual('12.145E9')
    expect(n(123456789, 'decimal', 'zh-CN')).toEqual('1.2亿')
  })

  test('missing', () => {
    const { n } = createComposer({
      locale: 'en-US',
      numberFormats: {
        'en-US': {}
      }
    })
    expect(n(0.99, { key: 'percent' })).toEqual('')
  })

  test('part formatting with n', () => {
    const { n } = createComposer({
      locale: 'en-US',
      fallbackLocale: ['ja-JP'],
      numberFormats: {
        'en-US': {
          currency: {
            style: 'currency',
            currency: 'USD',
            currencyDisplay: 'symbol'
          },
          decimal: {
            style: 'decimal',
            useGrouping: true
          }
        },
        'ja-JP': {
          currency: {
            style: 'currency',
            currency: 'JPY' /*, currencyDisplay: 'symbol'*/
          },
          numeric: {
            style: 'decimal',
            useGrouping: false
          },
          percent: {
            style: 'percent',
            useGrouping: true
          }
        }
      }
    })
    expect(n(0.99, { key: 'currency', part: true })).toEqual([
      { type: 'currency', value: '$' },
      { type: 'integer', value: '0' },
      { type: 'decimal', value: '.' },
      { type: 'fraction', value: '99' }
    ])
    expect(
      n(10100, {
        key: 'currency',
        locale: 'ja-JP',
        currency: 'EUR',
        part: true
      })
    ).toEqual([
      { type: 'currency', value: '€' },
      { type: 'integer', value: '10' },
      { type: 'group', value: ',' },
      { type: 'integer', value: '100' },
      { type: 'decimal', value: '.' },
      { type: 'fraction', value: '00' }
    ])
    // expect(n(12145281111, 'decimal', 'ja-JP')).toEqual([])
    expect(n(12145281000, { key: 'percent', part: true })).toEqual([
      { type: 'integer', value: '1' },
      { type: 'group', value: ',' },
      { type: 'integer', value: '214' },
      { type: 'group', value: ',' },
      { type: 'integer', value: '528' },
      { type: 'group', value: ',' },
      { type: 'integer', value: '100' },
      { type: 'group', value: ',' },
      { type: 'integer', value: '000' },
      { type: 'percentSign', value: '%' }
    ])
    expect(n(12145281111, { key: 'decimal', part: true })).toEqual([
      { type: 'integer', value: '12' },
      { type: 'group', value: ',' },
      { type: 'integer', value: '145' },
      { type: 'group', value: ',' },
      { type: 'integer', value: '281' },
      { type: 'group', value: ',' },
      { type: 'integer', value: '111' }
    ])
  })
})

describe('tm', () => {
  test('basic', async () => {
    const composer = createComposer({
      locale: 'ja',
      messages: {
        en: {
          foo: {
            bar: {
              buz: 'hello'
            },
            codes: {
              errors: ['error1', 'error2']
            }
          }
        },
        ja: {
          foo: {
            bar: {
              buz: 'こんにちは'
            },
            codes: {
              errors: ['エラー1', 'エラー2']
            }
          }
        }
      }
    })

    let messages1 = composer.tm('foo.bar')
    let messages2 = composer.tm('foo.codes')
    expect(messages1).toEqual({ buz: 'こんにちは' })
    expect(messages2).toEqual({ errors: ['エラー1', 'エラー2'] })

    watchEffect(() => {
      messages1 = composer.tm('foo.bar')
      messages2 = composer.tm('foo.codes')
    })

    composer.locale.value = 'en'
    await nextTick()

    expect(messages1).toEqual({ buz: 'hello' })
    expect(messages2).toEqual({ errors: ['error1', 'error2'] })
  })

  test('fallback to local locale', () => {
    const composer = createComposer({
      locale: 'en',
      fallbackLocale: 'ja',
      messages: {
        ja: {
          foo: {
            bar: {
              buz: 'hello'
            }
          }
        }
      }
    })

    const messages1 = composer.tm('foo')
    expect(messages1).toEqual({ bar: { buz: 'hello' } })
  })

  test('fallback to global locale', () => {
    const __root = createComposer({
      locale: 'en',
      fallbackLocale: 'ja',
      messages: {
        ja: {
          foo: {
            bar: {
              buz: 'hello'
            }
          }
        }
      }
    })
    const child = createComposer({
      inheritLocale: true,
      __root
    })

    const messages1 = child.tm('foo')
    expect(messages1).toEqual({ bar: { buz: 'hello' } })
  })

  test('not fallback to global with fallbackRoot false', () => {
    const __root = createComposer({
      locale: 'en',
      fallbackRoot: false,
      messages: {
        en: {
          foo: {
            bar: 'hello'
          }
        }
      }
    })
    const child = createComposer({
      locale: 'en',
      messages: {
        en: {}
      },
      __root
    })

    expect(child.tm('foo')).toEqual({})
    child.fallbackRoot = true
    expect(child.tm('foo')).toEqual({ bar: 'hello' })
  })

  test('flat key containing dots', () => {
    const { t, tm } = createComposer({
      locale: 'ja',
      fallbackLocale: 'en',
      messages: {
        en: {
          'key.list': ['one', 'two'],
          'key.fallback': 'fallback'
        },
        ja: {
          'key.exampleNestedKey': '翻訳'
        }
      },
      missingWarn: false,
      fallbackWarn: false
    })

    // t() resolves flat keys
    expect(t('key.exampleNestedKey')).toEqual('翻訳')
    expect(t('key.fallback')).toEqual('fallback')

    // tm() should also resolve flat keys, in the locale chain
    expect(tm('key.exampleNestedKey')).toEqual('翻訳')
    expect(tm('key.list')).toEqual(['one', 'two'])
    expect(tm('key.fallback')).toEqual('fallback')
    expect(tm('key.nonExistent')).toEqual({})
  })

  test('custom locale fallbacker', () => {
    const { t, tm } = createComposer({
      locale: 'en',
      fallbackLocale: false,
      messages: {
        en: {},
        ja: {
          hello: 'こんにちは',
          list: ['一', '二']
        }
      },
      // always fall back to `ja`
      localeFallbacker: (_ctx, _fallback, start) => [start, 'ja'],
      missingWarn: false,
      fallbackWarn: false
    })

    // t() falls back with the custom locale fallbacker
    expect(t('hello')).toEqual('こんにちは')

    // tm() should fall back with it too
    expect(tm('hello')).toEqual('こんにちは')
    expect(tm('list')).toEqual(['一', '二'])
  })

  test('resolved with rt', () => {
    const { rt, tm } = createComposer({
      locale: 'en',
      messages: {
        en: {
          foo: {
            bar: {
              buz: 'hello, {name}!'
            },
            codes: {
              errors: [() => 'error1', () => 'error2']
            }
          }
        },
        ja: {
          foo: {
            bar: {
              buz: 'こんにちは、 {name}！'
            },
            codes: {
              errors: [() => 'エラー1', () => 'エラー2']
            }
          }
        }
      }
    })

    expect(rt(tm('foo.bar').buz, { name: 'dio' })).toEqual('hello, dio!')
    const errors = tm('foo.codes.errors')
    for (const [index, err] of errors.entries()) {
      expect(rt(err)).toEqual(`error${index + 1}`)
    }
  })

  // https://github.com/intlify/vue-i18n/issues/2600
  test('rt of merged AST array messages with devtools emitter', () => {
    const textAst = (value: string) => ({
      type: 0,
      body: {
        type: 2,
        items: [{ type: 3, value }]
      }
    })

    const composer = createComposer({
      locale: 'en',
      messages: {
        en: {}
      }
    })
    composer.mergeLocaleMessage('en', {
      fruits: [textAst('Apple'), textAst('Banana')]
    })

    const fruits = composer.tm('fruits') as VueMessageType[]
    expect(Object.getPrototypeOf(fruits[0])).toBe(null)
    ;(composer as unknown as ComposerInternalInstance)[EnableEmitter]!(shared.createEmitter())

    expect(fruits.map(fruit => composer.rt(fruit))).toEqual(['Apple', 'Banana'])
  })
})

test('te', async () => {
  const __root = createComposer({
    locale: 'en',
    messages: {
      en: {
        message: {
          fallback: 'fallback'
        }
      }
    }
  })
  const { te } = createComposer({
    locale: 'en',
    messages: {
      en: {
        message: {
          hello: 'Hello!'
        }
      }
    },
    __root
  })

  expect(te('message.hello')).toEqual(true)
  expect(te('message.fallback')).toEqual(true) // fallback
  expect(te('message.hallo')).toEqual(false) // missing for 'en' and 'ja'
  expect(te('message.hallo', 'ja' as any)).toEqual(false) // missing for 'ja'

  expect(te(null as any)).toEqual(false)
  expect(te(undefined as any)).toEqual(false)
  expect(te('')).toEqual(false)
})

test('te with flat key containing dots', () => {
  const { te, t } = createComposer({
    locale: 'en',
    messages: {
      en: {
        'key.exampleNestedKey': 'Translation',
        'key2.exampleNestedKey.evenMoreNesting': 'Translation2'
      }
    }
  })

  // t() resolves flat keys correctly
  expect(t('key.exampleNestedKey')).toEqual('Translation')
  expect(t('key2.exampleNestedKey.evenMoreNesting')).toEqual('Translation2')

  // te() should also return true for flat keys
  expect(te('key.exampleNestedKey')).toEqual(true)
  expect(te('key2.exampleNestedKey.evenMoreNesting')).toEqual(true)

  // non-existent key should still return false
  expect(te('key.nonExistent')).toEqual(false)
})

test('te with fallback locale chain', () => {
  const { te } = createComposer({
    locale: 'de-AT',
    fallbackLocale: 'de',
    messages: {
      de: {
        hello: 'Hallo',
        onlyDe: 'Nur Deutsch'
      },
      'de-AT': {
        hello: 'Servus'
      }
    }
  })

  // exists in de-AT (implicit locale)
  expect(te('hello')).toEqual(true)
  // exists only in de (implicit fallback)
  expect(te('onlyDe')).toEqual(true)
  // does not exist in any locale
  expect(te('nonExistent')).toEqual(false)

  // explicit locale checks
  expect(te('hello', 'de-AT')).toEqual(true)
  expect(te('onlyDe', 'de-AT')).toEqual(false)
  expect(te('onlyDe', 'de')).toEqual(true)
})

test('te with custom locale fallbacker', () => {
  const { t, te } = createComposer({
    locale: 'en',
    fallbackLocale: false,
    messages: {
      en: {},
      ja: {
        hello: 'こんにちは'
      }
    },
    // always fall back to `ja`
    localeFallbacker: (_ctx, _fallback, start) => [start, 'ja'],
    missingWarn: false,
    fallbackWarn: false
  })

  // t() falls back with the custom locale fallbacker
  expect(t('hello')).toEqual('こんにちは')

  // te() should check the same locale chain
  expect(te('hello')).toEqual(true)
  expect(te('nonExistent')).toEqual(false)

  // explicit locale checks only that locale
  expect(te('hello', 'en')).toEqual(false)
  expect(te('hello', 'ja')).toEqual(true)
})

describe('getLocaleMessage / setLocaleMessage / mergeLocaleMessage', () => {
  test('basic', () => {
    const { getLocaleMessage, setLocaleMessage, mergeLocaleMessage } = createComposer({
      messages: {
        en: { hello: 'Hello!' }
      }
    })
    expect(getLocaleMessage('en')).toEqual({ hello: 'Hello!' })

    setLocaleMessage<{ hi: { hi: string } }>('en', { hi: { hi: 'Hi!' } })
    expect(getLocaleMessage<{ hi: { hi: string } }>('en')).toEqual({
      hi: { hi: 'Hi!' }
    })

    mergeLocaleMessage('en', { hi: { hello: 'Hello!' } })
    expect(getLocaleMessage<{ hi: { hi: string; hello: string } }>('en')).toEqual({
      hi: {
        hi: 'Hi!',
        hello: 'Hello!'
      }
    })
  })

  test('does not retain array references when merging messages', () => {
    const { getLocaleMessage, mergeLocaleMessage } = createComposer({
      messages: {
        en: {}
      }
    })
    const source = {
      list: [{ value: 'stored' }]
    }

    mergeLocaleMessage('en', source)
    const messages = getLocaleMessage<typeof source>('en')

    expect(messages.list).not.toBe(source.list)
    expect(messages.list[0]).not.toBe(source.list[0])

    source.list[0].value = 'changed'
    source.list.push({ value: 'added' })

    expect(messages.list).toEqual([{ value: 'stored' }])
  })

  describe.each([
    ['string', 'Hi, {name}'],
    [
      'precompiled message',
      {
        t: 0,
        b: {
          t: 2,
          i: [
            { t: 3, v: 'Hi, ' },
            { t: 4, k: 'name' }
          ]
        }
      }
    ]
  ])('a sync watcher gets the merged %s', (_, message) => {
    test.each([
      ['a new key', 'hello', {}, { hello: message }],
      ['over a string', 'hello', { hello: 'Old' }, { hello: message }],
      ['in new objects', 'a.b.hello', {}, { a: { b: { hello: message } } }],
      ['in an old object', 'a.hello', { a: { b: 'B' } }, { a: { hello: message } }],
      ['in a new array', 'list[1]', {}, { list: ['x', message] }],
      ['in place of an old array', 'list[1]', { list: ['x', 'Old'] }, { list: ['x', message] }],
      ['over other messages', 'hello', { hello: { sub: 'Sub' } }, { hello: message }],
      ['over an empty object', 'hello', { hello: {} }, { hello: message }]
    ])('%s', (_, key, en, merged) => {
      // the first merge copies the locale in v12, and later ones write into the copy
      for (const first of [undefined, { other: 'Other' }]) {
        const composer: any = createComposer({
          locale: 'en',
          missingWarn: false,
          messages: { en: structuredClone(en) }
        } as any)
        first && composer.mergeLocaleMessage('en', first)
        const seen: string[] = []
        const stop = watch(
          () => composer.t(key, { name: 'Vue' }),
          text => seen.push(text),
          { flush: 'sync' }
        )
        composer.mergeLocaleMessage('en', structuredClone(merged))
        stop()

        expect(seen).toEqual(['Hi, Vue'])
      }
    })
  })

  describe.each([
    ['the first merge', undefined],
    // the first merge copies the locale in v12, and later ones write into the copy
    ['a later merge', { other: 'Other' }]
  ])('a precompiled message over other messages, in %s', (_, first) => {
    const message = { t: 0, b: { t: 2, i: [{ t: 3, v: 'Hi' }] } }
    let composer: any

    beforeEach(() => {
      composer = createComposer({
        locale: 'en',
        missingWarn: false,
        messages: { en: { hello: { sub: 'Sub', deep: { a: 'A' } } } }
      } as any)
      first && composer.mergeLocaleMessage('en', first)
    })

    test('updates a computed', () => {
      const text = computed(() => composer.t('hello'))
      expect(text.value).toBe('hello')

      composer.mergeLocaleMessage('en', { hello: message })

      expect(text.value).toBe('Hi')
      expect(composer.t('hello.sub')).toBe('Sub')
      // the raw messages do not get proxies of Vue
      const raw: any = toRaw(composer.messages.value)
      expect(isReactive(toRaw(raw.en).hello.deep)).toBe(false)
    })

    test('keeps the watchers of the other messages', () => {
      const keys = ['hello', 'hello.sub', 'hello.deep.a', 'hello.deep.b']
      let seen = ''
      const stop = watch(
        () => keys.map(key => composer.t(key)).join(),
        text => (seen = text),
        { flush: 'sync' }
      )

      composer.mergeLocaleMessage('en', { hello: { ...message, sub: 'New', deep: { b: 'B' } } })
      expect(seen).toBe('Hi,New,A,B')

      composer.mergeLocaleMessage('en', { hello: { deep: { a: 'AA' } } })
      expect(seen).toBe('Hi,New,AA,B')
      stop()
    })

    // the watcher of `hello.sub` runs before everything is merged
    describe.each(['hello', 'hello.sub'])('a sync watcher of %s can replace it with', key => {
      test.each([
        ['a string', (en: any) => (en.hello = 'Final'), 'Final'],
        ['an array', (en: any) => (en.hello = ['Final']), ['Final']],
        [
          'another message',
          (en: any) => (en.hello = { ...message, sub: 'Final' }),
          { ...message, sub: 'Final' }
        ],
        [
          'a frozen message',
          (en: any) => (en.hello = Object.freeze({ ...message, sub: 'Final' })),
          { ...message, sub: 'Final' }
        ],
        ['nothing', (en: any) => delete en.hello, undefined]
      ])('%s', (_, replace, expected) => {
        const stop = watch(
          () => composer.t(key),
          () => {
            stop()
            replace(composer.getLocaleMessage('en'))
          },
          { flush: 'sync' }
        )

        composer.mergeLocaleMessage('en', { hello: { ...message, sub: 'New', deep: { b: 'B' } } })

        expect(composer.getLocaleMessage('en').hello).toEqual(expected)
      })
    })

    test.each([
      ['a sync watcher of another message', () => composer.t('last')],
      ['a deep sync watcher', () => JSON.stringify(composer.getLocaleMessage('en'))]
    ])('%s can merge a message before the nested messages are merged', (_, getter) => {
      const keys = ['hello', 'hello.sub', 'hello.deep.a', 'hello.deep.b', 'last']
      const texts = computed(() => keys.map(key => composer.t(key)))
      expect(texts.value).toEqual(['hello', 'Sub', 'A', 'hello.deep.b', 'last'])
      const stop = watch(
        getter,
        () => {
          stop()
          composer.mergeLocaleMessage('en', { hello: message })
        },
        { flush: 'sync' }
      )

      composer.mergeLocaleMessage('en', {
        hello: { ...message, sub: 'New', deep: { b: 'B' } },
        last: 'Last'
      })

      expect(texts.value).toEqual(['Hi', 'New', 'A', 'B', 'Last'])
    })

    test('a sync watcher can merge a message over nested messages that are merged next', () => {
      const stop = watch(
        () => composer.t('last'),
        () => {
          stop()
          composer.mergeLocaleMessage('en', { hello: message })
        },
        { flush: 'sync' }
      )

      composer.mergeLocaleMessage('en', { hello: { sub: 'New' }, last: 'Last' })

      expect([composer.t('hello'), composer.t('hello.sub')]).toEqual(['Hi', 'New'])
    })

    test('a sync watcher can merge into it', () => {
      const stop = watch(
        () => composer.getLocaleMessage('en').hello,
        () => {
          stop()
          composer.mergeLocaleMessage('en', { hello: { sub: 'Final', deep: { b: 'Final' } } })
        },
        { flush: 'sync' }
      )

      composer.mergeLocaleMessage('en', {
        hello: { ...message, sub: 'New', deep: { a: 'New', b: 'B' } }
      })

      const keys = ['hello', 'hello.sub', 'hello.deep.a', 'hello.deep.b']
      expect(keys.map(key => composer.t(key))).toEqual(['Hi', 'Final', 'New', 'Final'])
    })

    test('a sync watcher can merge it into another locale', () => {
      composer.setLocaleMessage('ja', { hello: { sub: 'Sub' } })
      const seen: string[] = []
      const stops = [
        watch(
          () => composer.t('last'),
          () => {
            stops[0]()
            composer.mergeLocaleMessage('ja', { hello: message })
            // a watcher of the messages that are there now
            const sub = () => composer.getLocaleMessage('ja').hello.sub
            stops.push(watch(sub, text => seen.push(text), { flush: 'sync' }))
          },
          { flush: 'sync' }
        )
      ]

      composer.mergeLocaleMessage('en', { last: 'Last' })
      composer.mergeLocaleMessage('ja', { hello: { sub: 'New' } })
      stops.forEach(stop => stop())

      expect(seen).toEqual(['New'])
    })
  })

  test('a precompiled message over other messages of a frozen locale', () => {
    const composer: any = createComposer({
      locale: 'en',
      messages: { en: Object.freeze({ hello: { sub: 'Sub' } }) }
    } as any)

    composer.mergeLocaleMessage('en', {
      hello: { t: 0, b: { t: 2, i: [{ t: 3, v: 'Hi' }] }, sub: 'New' }
    })

    expect(composer.t('hello')).toBe('Hi')
    expect(composer.t('hello.sub')).toBe('New')
  })
})

describe('getDateTimeFormat / setDateTimeFormat / mergeDateTimeFormat', () => {
  test('basic', () => {
    const { getDateTimeFormat, setDateTimeFormat, mergeDateTimeFormat } = createComposer({
      locale: 'en-US',
      datetimeFormats: {
        'en-US': {
          short: {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
          }
        }
      }
    })
    expect(getDateTimeFormat('en-US')).toEqual({
      short: {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }
    })

    setDateTimeFormat<{ long: Record<string, string> }>('en-US', {
      long: {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      }
    })
    expect(getDateTimeFormat('en-US')).toEqual({
      long: {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      }
    })

    mergeDateTimeFormat('en-US', {
      short: {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }
    })
    expect(getDateTimeFormat('en-US')).toEqual({
      short: {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      },
      long: {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      }
    })
  })

  test('a sync watcher sees the new format', () => {
    const { d, setDateTimeFormat, mergeDateTimeFormat } = createComposer<ComposerOptions>({
      locale: 'en-US',
      datetimeFormats: {
        'en-US': {
          short: { year: 'numeric', timeZone: 'UTC' }
        }
      }
    })
    const formatted = computed(() => d(Date.UTC(2024, 5, 1), 'short'))
    const seen: string[] = []
    const stop = watch(formatted, value => seen.push(value), { flush: 'sync' })

    expect(formatted.value).toBe('2024')

    setDateTimeFormat('en-US', {
      short: { year: '2-digit', timeZone: 'UTC' }
    })
    mergeDateTimeFormat('en-US', {
      short: { month: 'long', timeZone: 'UTC' }
    })
    stop()

    expect(seen).toEqual(['24', 'June'])
    expect(formatted.value).toBe('June')
  })
})

describe('getNumberFormat / setNumberFormat / mergeNumberFormat', () => {
  test('basic', () => {
    const { getNumberFormat, setNumberFormat, mergeNumberFormat } = createComposer({
      numberFormats: {
        'en-US': {
          currency: {
            style: 'currency',
            currency: 'USD',
            currencyDisplay: 'symbol'
          }
        }
      }
    })
    expect(getNumberFormat('en-US')).toEqual({
      currency: {
        style: 'currency',
        currency: 'USD',
        currencyDisplay: 'symbol'
      }
    })

    setNumberFormat<{ decimal: { style: string; useGrouping: boolean } }>('en-US', {
      decimal: {
        style: 'decimal',
        useGrouping: false
      }
    })
    expect(getNumberFormat('en-US')).toEqual({
      decimal: {
        style: 'decimal',
        useGrouping: false
      }
    })

    mergeNumberFormat('en-US', {
      currency: {
        style: 'currency',
        currency: 'USD',
        currencyDisplay: 'symbol'
      }
    })
    expect(getNumberFormat('en-US')).toEqual({
      currency: {
        style: 'currency',
        currency: 'USD',
        currencyDisplay: 'symbol'
      },
      decimal: {
        style: 'decimal',
        useGrouping: false
      }
    })
  })

  test('a sync watcher sees the new format', () => {
    const { n, setNumberFormat, mergeNumberFormat } = createComposer<ComposerOptions>({
      locale: 'en-US',
      numberFormats: {
        'en-US': {
          decimal: { minimumFractionDigits: 0 }
        }
      }
    })
    const formatted = computed(() => n(1, 'decimal'))
    const seen: string[] = []
    const stop = watch(formatted, value => seen.push(value), { flush: 'sync' })

    expect(formatted.value).toBe('1')

    setNumberFormat('en-US', {
      decimal: { minimumFractionDigits: 1 }
    })
    mergeNumberFormat('en-US', {
      decimal: { minimumFractionDigits: 2 }
    })
    stop()

    expect(seen).toEqual(['1.0', '1.00'])
    expect(formatted.value).toBe('1.00')
  })
})

describe('locales named after Object.prototype properties', () => {
  const locales = ['__proto__', 'constructor', 'toString']

  afterEach(() => {
    for (const target of [Object.prototype, Object, Object.prototype.toString]) {
      delete (target as Record<string, unknown>).polluted
    }
  })

  describe.each([
    ['setLocaleMessage', 'messages', 'message'],
    ['mergeLocaleMessage', 'messages', 'message'],
    ['setDateTimeFormat', 'datetimeFormats', { year: 'numeric' }],
    ['mergeDateTimeFormat', 'datetimeFormats', { year: 'numeric' }],
    ['setNumberFormat', 'numberFormats', { style: 'decimal' }],
    ['mergeNumberFormat', 'numberFormats', { style: 'decimal' }]
  ] as const)('%s', (method, option, value) => {
    test.each(locales)('ignores %s', locale => {
      const mockWarn = vi.spyOn(shared, 'warn')
      mockWarn.mockImplementation(() => {})

      const options = {
        locale: 'en',
        messages: { en: { hello: 'hello' } },
        datetimeFormats: { en: { short: { year: 'numeric' } } },
        numberFormats: { en: { decimal: { style: 'decimal' } } }
      } as const
      const composer = createComposer(options) as unknown as Record<
        string,
        (locale: string, value: unknown) => void
      >
      composer[method](locale, { polluted: value })

      // nothing is written into built-in objects
      for (const target of [Object.prototype, Object, Object.prototype.toString]) {
        expect(Object.prototype.hasOwnProperty.call(target, 'polluted')).toBe(false)
      }
      // the object the application passed in keeps its prototype and gets no entry
      expect(Object.getPrototypeOf(options[option])).toBe(Object.prototype)
      expect(Object.keys(options[option])).toEqual(['en'])
      expect(mockWarn).toHaveBeenCalledWith(
        getCoreWarnMessage(CoreWarnCodes.IGNORE_UNSAFE_LOCALE, { locale })
      )
    })
  })

  test.each(locales)('getters return an empty object for %s', locale => {
    const { getLocaleMessage, getDateTimeFormat, getNumberFormat } = createComposer({
      locale: 'en',
      messages: { en: { hello: 'hello' } }
    })
    for (const got of [
      getLocaleMessage(locale),
      getDateTimeFormat(locale),
      getNumberFormat(locale)
    ]) {
      expect(Object.getPrototypeOf(got)).toBe(Object.prototype)
      expect(Object.keys(got)).toEqual([])
    }
  })

  test('tm does not resolve built-ins', () => {
    const { tm } = createComposer({
      locale: '__proto__',
      fallbackLocale: [],
      messages: { en: { hello: 'hello' } }
    })
    expect(tm('toString')).toEqual({})
  })

  test('does not inject messages into another instance that shares the messages', () => {
    const messages = { en: { hello: 'hello' } }
    const options = {
      locale: 'ja',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages
    }
    const a = createComposer(options)
    a.setLocaleMessage('__proto__', { ja: { hello: 'injected' } } as any)
    const b = createComposer(options)

    expect(a.t('hello')).toEqual('hello')
    expect(b.t('hello')).toEqual('hello')
  })
})

describe('objects passed in as resources', () => {
  // `ComposerOptions` keeps the composer untyped, so that any locale and message can be set
  const create = (options: ComposerOptions) => createComposer(options)
  const createResources = () =>
    ({
      messages: { en: { hello: 'hello', nested: { foo: 'foo' } } },
      datetimeFormats: { en: { short: { year: 'numeric' } } },
      numberFormats: { en: { decimal: { style: 'decimal' } } }
    }) as const

  test('set* and merge* do not write into them', () => {
    const resources = createResources()
    const snapshot = structuredClone(resources)
    const composer = create({ locale: 'en', ...resources })
    composer.setLocaleMessage('ja', { hello: 'konnichiwa' })
    composer.mergeLocaleMessage('en', { bye: 'bye', nested: { bar: 'bar' } })
    composer.setDateTimeFormat('ja', { short: { year: '2-digit' } })
    composer.mergeDateTimeFormat('en', { long: { month: 'long' } })
    composer.setNumberFormat('ja', { decimal: { style: 'percent' } })
    composer.mergeNumberFormat('en', { percent: { style: 'percent' } })

    expect(resources).toEqual(snapshot)
    expect(composer.messages.value).toEqual({
      en: { hello: 'hello', nested: { foo: 'foo', bar: 'bar' }, bye: 'bye' },
      ja: { hello: 'konnichiwa' }
    })
    expect(composer.datetimeFormats.value).toEqual({
      en: { short: { year: 'numeric' }, long: { month: 'long' } },
      ja: { short: { year: '2-digit' } }
    })
    expect(composer.numberFormats.value).toEqual({
      en: { decimal: { style: 'decimal' }, percent: { style: 'percent' } },
      ja: { decimal: { style: 'percent' } }
    })
  })

  test('composers that share them do not see the writes of each other', () => {
    const resources = createResources()
    const a = create({ locale: 'en', ...resources })
    const b = create({
      locale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      ...resources
    })
    a.setLocaleMessage('ja', { hello: 'konnichiwa' })
    a.mergeLocaleMessage('en', { bye: 'bye' })
    a.mergeDateTimeFormat('en', { long: { month: 'long' } })
    a.mergeNumberFormat('en', { percent: { style: 'percent' } })

    b.locale.value = 'ja'
    expect(b.t('hello')).toEqual('hello')
    expect(b.availableLocales.value).toEqual(['en'])
    expect(b.te('bye', 'en')).toEqual(false)
    expect(b.getDateTimeFormat('en')).toEqual({ short: { year: 'numeric' } })
    expect(b.getNumberFormat('en')).toEqual({ decimal: { style: 'decimal' } })
    a.locale.value = 'ja'
    expect(a.t('hello')).toEqual('konnichiwa')
  })

  test('mergeLocaleMessage does not write into the object passed to setLocaleMessage', () => {
    const composer = create({ locale: 'en', messages: { en: {} } })
    const ja = { hello: 'konnichiwa' }
    composer.setLocaleMessage('ja', ja)
    composer.mergeLocaleMessage('ja', { bye: 'sayonara' })
    composer.mergeLocaleMessage('ja', { again: 'mata' })

    expect(ja).toEqual({ hello: 'konnichiwa' })
    expect(composer.getLocaleMessage('ja')).toEqual({
      hello: 'konnichiwa',
      bye: 'sayonara',
      again: 'mata'
    })
  })

  test.each([undefined, null])('flatJson preserves inputs with messageResolver %s', resolver => {
    const messages = { en: { 'a.b': 'flat' } }
    const set = { 'x.y': 'set' }
    const merged = { 'p.q': 'merged' }
    const composer = create({
      locale: 'en',
      flatJson: true,
      messages,
      messageResolver: resolver
    } as ComposerOptions)
    composer.setLocaleMessage('ja', set)
    composer.mergeLocaleMessage('en', merged)

    expect(messages).toEqual({ en: { 'a.b': 'flat' } })
    expect(set).toEqual({ 'x.y': 'set' })
    expect(merged).toEqual({ 'p.q': 'merged' })
    expect(composer.t('a.b')).toEqual('flat')
    expect(composer.t('p.q')).toEqual('merged')
    expect(composer.getLocaleMessage('en')).toEqual({ a: { b: 'flat' }, p: { q: 'merged' } })
    expect(composer.getLocaleMessage('ja')).toEqual({ x: { y: 'set' } })
  })

  test('ignores flatJson when setting and merging messages with a custom resolver', () => {
    const messages = { en: { 'dict.a.b': 'initial' } }
    const set = { 'dict.a.b': 'set' }
    const merged = { 'dict.c.d': 'merged' }
    const snapshot = structuredClone({ messages, set, merged })
    const composer = create({
      locale: 'en',
      flatJson: true,
      messageResolver: (obj, key) => resolveWithKeyValue(obj, `dict.${key}`),
      messages
    })

    composer.mergeLocaleMessage('en', merged)
    expect(composer.getLocaleMessage('en')).toEqual({ ...messages.en, ...merged })
    composer.setLocaleMessage('en', set)
    expect(composer.getLocaleMessage('en')).toEqual(set)
    composer.mergeLocaleMessage('en', merged)

    expect(composer.getLocaleMessage('en')).toEqual({ ...set, ...merged })
    for (const [key, value] of Object.entries({ 'a.b': 'set', 'c.d': 'merged' })) {
      expect(composer.t(key)).toEqual(value)
      expect(composer.te(key)).toBe(true)
      expect(composer.tm(key)).toEqual(value)
    }
    expect({ messages, set, merged }).toEqual(snapshot)
  })

  test.each([
    { kind: 'mutable', shared: { 'a.b': 'set' } },
    { kind: 'frozen', shared: Object.freeze({ 'a.b': 'set' }) }
  ])('preserves $kind messages set by a sync watcher during a merge', ({ shared }) => {
    const composer = create({ locale: 'en', flatJson: true, messageResolver: resolveWithKeyValue })
    const stop = watch(
      () => composer.getLocaleMessage('en'),
      () => {
        stop()
        composer.setLocaleMessage('en', shared)
      },
      { flush: 'sync' }
    )

    composer.mergeLocaleMessage('en', { 'x.y': 'first' })
    composer.mergeLocaleMessage('en', { 'c.d': 'merged' })

    expect(shared).toEqual({ 'a.b': 'set' })
    expect(composer.getLocaleMessage('en')).toEqual({ 'a.b': 'set', 'c.d': 'merged' })
  })

  test('the getters return the objects of the composer, which t() follows', () => {
    const resources = createResources()
    const composer = create({ locale: 'en', missingWarn: false, ...resources })
    expect(toRaw(composer.messages.value)).not.toBe(resources.messages)
    expect(toRaw(composer.datetimeFormats.value)).not.toBe(resources.datetimeFormats)
    expect(toRaw(composer.numberFormats.value)).not.toBe(resources.numberFormats)
    expect(composer.messages.value).toEqual(resources.messages)

    // the composer runs on the browser path here, with reactive objects
    const hello = computed(() => composer.t('hello'))
    expect(hello.value).toEqual('hello')
    composer.mergeLocaleMessage('en', { hello: 'hi' }) // the first merge copies the locale
    expect(hello.value).toEqual('hi')
    composer.mergeLocaleMessage('en', { hello: 'hey' }) // later merges write into the copy
    expect(hello.value).toEqual('hey')
    composer.setLocaleMessage('en', { hello: 'yo' })
    expect(hello.value).toEqual('yo')
    expect(resources.messages.en.hello).toEqual('hello')
  })
})

describe('lookups with locales and keys named after Object.prototype properties', () => {
  const messages = { en: { hello: 'Hello', name: 'Name', keys: 'Keys' } }

  test('t, te and rt do not read built-in objects', () => {
    const composer = createComposer({
      locale: 'en',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages
    })
    for (const key of ['toString', 'constructor', 'valueOf', 'hasOwnProperty']) {
      expect(composer.t(key)).toEqual(key)
      expect(composer.te(key)).toBe(false)
    }

    const fallingBack = createComposer({
      locale: 'constructor',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages
    })
    expect(fallingBack.t('name')).toEqual('Name')
    expect(fallingBack.t('keys')).toEqual('Keys')
    expect(fallingBack.rt('x @:name')).toEqual('x Name')
  })

  test('d and n do not use a built-in object as a format', () => {
    const date = new Date(Date.UTC(2026, 9, 10))
    const composer = createComposer({
      // on reactive containers, `hasOwnProperty` reads a function of Vue that has a `prototype`
      locale: 'hasOwnProperty',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      datetimeFormats: { en: { short: { year: 'numeric', timeZone: 'UTC' } } },
      numberFormats: { en: { percent: { style: 'percent' } } }
    })
    expect(composer.d(date, 'prototype')).toEqual('')
    expect(composer.n(0.5, 'prototype')).toEqual('')
    expect(composer.d(date, 'short')).toEqual('2026')
    expect(composer.n(0.5, 'percent')).toEqual('50%')
  })
})

describe('messageResolver', () => {
  test('basic', () => {
    const mockMessageResolver = vi.fn()
    mockMessageResolver.mockImplementation((obj: unknown, path: Path): PathValue => {
      return (obj as any)[path]
    })

    const en = {
      'path.to.message': 'hello'
    }
    const { t } = createComposer({
      locale: 'en',
      messageResolver: mockMessageResolver,
      messages: { en }
    })

    expect(t('path.to.message')).toEqual('hello')
    expect(mockMessageResolver).toHaveBeenCalledTimes(1)
    expect(mockMessageResolver.mock.calls[0][0]).toEqual(en)
    expect(mockMessageResolver.mock.calls[0][1]).toEqual('path.to.message')
  })

  test('fallback', () => {
    const mockMessageResolver = vi.fn()
    mockMessageResolver.mockImplementation((obj: unknown, path: Path): PathValue => {
      return (obj as any)[path]
    })

    const ja = {
      'path.to.message': 'こんにちは',
      'api.errors': ['error 1']
    }
    const { t, te, tm } = createComposer({
      locale: 'en',
      fallbackLocale: 'ja',
      messageResolver: mockMessageResolver,
      messages: { ja }
    })

    expect(t('path.to.message')).toEqual('こんにちは')
    // te() now checks fallback locale chain, so it finds the key in 'ja'
    expect(te('path.to.message')).toEqual(true)
    expect(tm('api.errors')).toEqual(ja['api.errors'])
  })
})

test('messageCompiler', () => {
  const mockMessageCompiler = vi.fn()
  mockMessageCompiler.mockImplementation((message: string): MessageFunction => {
    return () => `custom message compiler: ${message}`
  })

  const en = {
    message: 'hello'
  }
  const { t } = createComposer({
    locale: 'en',
    messageCompiler: mockMessageCompiler,
    messages: { en }
  })

  expect(t('message')).toEqual('custom message compiler: hello')
  expect(mockMessageCompiler).toHaveBeenCalledTimes(1)
  expect(mockMessageCompiler.mock.calls[0][0]).toEqual('hello')
})

describe('__i18n', () => {
  test('locale included locale messages', () => {
    const enResource = {
      locale: '',
      resource: {
        en: { hello: () => 'Hello,world!' }
      }
    }
    const jaResource = {
      locale: '',
      resource: {
        ja: {
          hello: () => 'こんにちは、世界！',
          nest: {
            foo: {
              bar: () => 'ばー'
            }
          }
        }
      }
    }
    const options = {
      __i18n: [enResource, jaResource]
    }
    const { messages } = createComposer(options as ComposerOptions)
    expect(messages.value).toEqual({
      en: enResource.resource.en,
      ja: jaResource.resource.ja
    })
  })

  test('locale not included locale messages', () => {
    const enResource = {
      locale: 'en',
      resource: { hello: () => 'Hello,world!' }
    }
    const jaResource = {
      locale: 'ja',
      resource: {
        hello: () => 'こんにちは、世界！',
        nest: {
          foo: {
            bar: () => 'ばー'
          }
        }
      }
    }
    const options = {
      __i18n: [enResource, jaResource]
    }
    const { messages } = createComposer(options as ComposerOptions)
    expect(messages.value).toEqual({
      en: enResource.resource,
      ja: jaResource.resource
    })
  })

  test('merge locale messages', () => {
    const msgFnEn = () => 'foo'
    const msgFnJa = () => 'ふー'
    const enI18nFn = () => 'Hello,world!'
    const jaI18nFn = () => 'こんにちは、世界！'
    const options = {
      __i18n: [
        {
          locale: 'en',
          resource: { hello: enI18nFn }
        },
        {
          locale: 'ja',
          resource: { hello: jaI18nFn }
        }
      ],
      messages: {
        en: { foo: msgFnEn },
        ja: { foo: msgFnJa }
      }
    }
    const { messages } = createComposer(options)
    expect(messages.value.en).toEqual({
      hello: enI18nFn,
      foo: msgFnEn
    })
    expect(messages.value.ja).toEqual({
      hello: jaI18nFn,
      foo: msgFnJa
    })
  })

  test('deepCopy', () => {
    const options = {
      __i18n: [
        {
          locale: 'en',
          resource: {
            str: 'str_custom',
            array1: ['array1_custom'],
            array2: ['array2_custom'],
            array3: ['array3_custom'],
            map1: { key1: 'key1_custom' },
            map2: { key1: 'key1_custom' },
            map3: { key1: 'key1_custom' }
          }
        }
      ],
      messages: {
        en: {
          str: 'str_messages',
          array2: ['array2_messages'],
          array3: { key1: 'array3_messages' },
          map1: { key1: 'key1_messages', key2: 'key2_messages' },
          map2: 'map2_messages',
          map3: ['key1_messages']
        }
      }
    }
    const { messages } = createComposer(options)
    expect(messages.value.en).toEqual({
      str: 'str_custom',
      array1: ['array1_custom'],
      array2: ['array2_custom'],
      array3: ['array3_custom'],
      map1: { key1: 'key1_custom', key2: 'key2_messages' },
      map2: { key1: 'key1_custom' },
      map3: { key1: 'key1_custom' }
    })
  })
})

describe('__translateVNode', () => {
  test('basic', () => {
    const composer = createComposer({
      locale: 'en',
      messages: {
        en: {
          hello: 'hello, {name}!'
        }
      }
    })
    expect(
      (composer as unknown as ComposerInternalInstance)[TranslateVNodeSymbol]('hello', {
        name: createVNode(Text, null, 'kazupon', 0)
      })
    ).toMatchObject([{ children: 'hello, ' }, { children: 'kazupon' }, { children: '!' }])
  })

  test('missing', () => {
    const composer = createComposer({
      locale: 'en',
      messages: {
        en: {}
      }
    })
    expect(
      (composer as unknown as ComposerInternalInstance)[TranslateVNodeSymbol]('hello', {
        name: createVNode(Text, null, 'kazupon', 0)
      })
    ).toMatchSnapshot()
  })
})

describe('root', () => {
  test('global', () => {
    const __root = createComposer({
      locale: 'en'
    })

    const composer = createComposer({
      locale: 'en',
      __root
    })

    expect(__root.isGlobal).toBe(true)
    expect(composer.isGlobal).toBe(false)
  })

  test('t', () => {
    const __root = createComposer({
      locale: 'en',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    const { t } = createComposer({
      locale: 'en',
      messages: {
        en: {}
      },
      __root
    })

    expect(t('hello')).toEqual('hello!')
  })

  test('linked messages use the matching root context', () => {
    const rootA = createComposer({
      locale: 'en',
      messages: {
        en: {
          root: 'A'
        }
      }
    })
    const localA = createComposer({
      locale: 'en',
      messages: {
        en: {
          linked: '@:root'
        }
      },
      __root: rootA
    })

    createComposer({
      locale: 'en',
      messages: {
        en: {
          root: 'B'
        }
      }
    })

    expect(localA.t('linked')).toEqual('A')
  })

  test('linked messages under a local root use the global root context', () => {
    const rootA = createComposer({
      locale: 'en',
      messages: {
        en: {
          root: 'A'
        }
      }
    })
    const parentA = createComposer({
      locale: 'en',
      messages: {
        en: {
          parent: 'parent of A'
        }
      },
      __root: rootA
    })
    // like a local or isolated scope under a component with local scope
    const childA = createComposer({
      locale: 'en',
      messages: {
        en: {
          linked: '@:root'
        }
      },
      __root: parentA
    })

    createComposer({
      locale: 'en',
      messages: {
        en: {
          root: 'B'
        }
      }
    })

    expect(childA.t('linked')).toEqual('A')
  })

  test('linked messages of a local composer resolve in its own fallback locales first', () => {
    const __root = createComposer({
      locale: 'ja',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: {
        ja: { hello: 'hello of root', root: 'root' },
        en: {}
      }
    })
    const composer = createComposer({
      __root,
      messages: {
        ja: { fallback: '@:hello', dots: '@:flat.key', toRoot: '@:root' },
        en: { hello: 'hello of local', 'flat.key': 'flat' }
      }
    })

    expect(composer.t('fallback')).toEqual('hello of local')
    expect(composer.t('dots')).toEqual('flat')
    expect(composer.t('toRoot')).toEqual('root')
  })

  test('linked messages are pluralized with the rules of the scope that has them', () => {
    const first = () => 0
    const last = (_choice: number, length: number) => length - 1
    const __root = createComposer({
      locale: 'ja',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      pluralRules: { ja: last, en: first },
      messages: { ja: { root: 'A | B' }, en: { rootEn: 'C | D' } }
    })
    const { t } = createComposer({
      __root,
      missingWarn: false,
      fallbackWarn: false,
      pluralRules: { ja: first, en: last },
      messages: {
        ja: { local: 'E | F', link: '@:local @:localEn @:root @:rootEn' },
        en: { localEn: 'G | H' }
      }
    })

    expect(['local', 'localEn', 'root', 'rootEn'].map(key => t(key, 1))).toEqual([
      'E',
      'H',
      'B',
      'C'
    ])
    expect(t('link', 1)).toEqual('E H B C')
  })

  test('d', () => {
    const __root = createComposer({
      locale: 'en-US',
      datetimeFormats: {
        'en-US': {
          short: {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'America/New_York'
          }
        }
      }
    })

    const { d } = createComposer({
      locale: 'en-US',
      datetimeFormats: {
        'en-US': {}
      },
      __root
    })

    const dt = new Date(Date.UTC(2012, 11, 20, 3, 0, 0))
    expect(d(dt, { key: 'short' })).toEqual('12/19/2012, 10:00 PM')
  })

  test('n', () => {
    const __root = createComposer({
      locale: 'en-US',
      numberFormats: {
        'en-US': {
          percent: {
            style: 'percent',
            useGrouping: false
          }
        }
      }
    })

    const { n } = createComposer({
      locale: 'en-US',
      numberFormats: {
        'en-US': {}
      },
      __root
    })

    expect(n(0.99, { key: 'percent' })).toEqual('99%')
  })

  test('d and n with part', () => {
    const __root = createComposer({
      locale: 'en-US',
      numberFormats: {
        'en-US': {
          percent: {
            style: 'percent',
            useGrouping: false
          }
        }
      },
      datetimeFormats: {
        'en-US': {
          short: {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            timeZone: 'America/New_York'
          }
        }
      }
    })

    const composer = createComposer({
      locale: 'en-US',
      numberFormats: {
        'en-US': {}
      },
      datetimeFormats: {
        'en-US': {}
      },
      __root
    })

    const dt = new Date(Date.UTC(2012, 11, 20, 3, 0, 0))
    expect(composer.n(0.99, { key: 'percent', part: true })).toMatchObject([
      { value: '99' },
      { value: '%' }
    ])
    expect(composer.d(dt, { key: 'short', part: true })).toMatchObject([
      { value: '12', type: 'month' },
      { value: '/', type: 'literal' },
      { value: '19', type: 'day' },
      { value: '/', type: 'literal' },
      { value: '2012', type: 'year' }
    ])
  })

  test('formats that the root does not have either', () => {
    const __root = createComposer({ locale: 'en-US' })
    const composer = createComposer({
      locale: 'en-US',
      __root
    })

    const dt = new Date(Date.UTC(2012, 11, 20, 3, 0, 0))
    expect(composer.d(dt, { key: 'short' })).toEqual('')
    expect(composer.n(0.99, { key: 'percent' })).toEqual('')
    expect(composer.d(dt, { key: 'short', part: true })).toEqual('')
    expect(composer.n(0.99, { key: 'percent', part: true })).toEqual('')
  })
})

describe('flat keys with the same prefix, merged in several calls', () => {
  const open = () => ({ 'menu.file.open': 'Open' })
  const file = () => ({ 'menu.file': 'File' })
  const opened = () => ({ menu: { file: { open: 'Open' } } })

  test.each([
    ['the longer key first', open, file],
    ['the shorter key first', file, open],
    ['a nested object first', opened, file],
    ['a nested object later', file, opened]
  ])('%s', (_, toFirst, toSecond) => {
    const second = toSecond()
    const composer: any = createComposer({
      locale: 'en',
      flatJson: true,
      messages: { en: toFirst() }
    } as any)
    const snapshot = JSON.stringify(second)
    const seen: string[] = []
    const stop = watch(
      () => `${composer.t('menu.file')}/${composer.t('menu.file.open')}`,
      value => seen.push(value),
      { flush: 'sync' }
    )
    composer.mergeLocaleMessage('en', second)
    stop()

    // the watcher does not get a state in which a message is missing
    expect(seen).toEqual(['File/Open'])
    expect(composer.te('menu.file')).toBe(true)
    expect(composer.te('menu.file.open')).toBe(true)
    expect(composer.tm('menu.file')).toEqual('File')
    expect(JSON.stringify(second)).toEqual(snapshot)

    // update the longer one only
    composer.mergeLocaleMessage('en', { 'menu.file.open': 'Open...' })
    expect(composer.t('menu.file')).toEqual('File')
    expect(composer.t('menu.file.open')).toEqual('Open...')
  })

  test('a sync watcher gets the messages in new nested objects', () => {
    const composer = createComposer({
      locale: 'en',
      flatJson: true,
      missingWarn: false,
      messages: { en: { hello: 'Hello' } }
    })
    // merge once, so that the next merge writes into the copy of the composer
    composer.mergeLocaleMessage('en', { bye: 'Bye' })
    const seen: string[] = []
    const stop = watch(
      () => composer.t('menu.edit.undo'),
      value => seen.push(value),
      { flush: 'sync' }
    )
    composer.mergeLocaleMessage('en', { 'menu.edit.undo': 'Undo' })
    stop()

    expect(seen).toEqual(['Undo'])
  })

  test('tm() returns the messages that are kept flat under another message', () => {
    const en = () => ({
      menu: 'Menu',
      'menu.file': { open: 'Open', recent: ['a'], 'close.all': 'Close all' }
    })
    const file = { open: 'Open', recent: ['a'], close: { all: 'Close all' } }
    const options = { locale: 'en', flatJson: true, missingWarn: false }
    const initial: any = createComposer({ ...options, messages: { en: en() as any } })
    const set: any = createComposer(options)
    set.setLocaleMessage('en', en() as any)
    const merged: any = createComposer(options)
    merged.mergeLocaleMessage('en', en() as any)
    const local: any = createComposer({
      ...options,
      __i18n: [{ locale: 'en', resource: en() }]
    } as any)
    for (const composer of [initial, set, merged, local]) {
      expect(composer.tm('menu')).toEqual('Menu')
      expect(composer.tm('menu.file')).toEqual(file)
      expect(composer.t('menu.file.open')).toEqual('Open')
      expect(composer.tm('menu.file.close')).toEqual({ all: 'Close all' })
      expect(composer.tm('menu.fi')).toEqual({})
      // a message that is merged later is there too
      composer.mergeLocaleMessage('en', { 'menu.file.open': 'Open...', 'menu.file.save': 'Save' })
      expect(composer.tm('menu.file')).toEqual({ ...file, open: 'Open...', save: 'Save' })
    }
  })

  test('tm() does not write into the messages that are kept flat', () => {
    const composer: any = createComposer({ locale: 'en', flatJson: true })
    composer.setLocaleMessage('en', {
      menu: 'Menu',
      'menu.file.list': ['a', 'z'],
      'menu.file.list.0': 'b'
    })
    const before = JSON.stringify(composer.getLocaleMessage('en'))
    expect(composer.tm('menu.file')).toEqual({ list: ['b', 'z'] })
    expect(JSON.stringify(composer.getLocaleMessage('en'))).toEqual(before)
  })

  test('an empty object under a message is kept', () => {
    const composer: any = createComposer({
      locale: 'en',
      fallbackLocale: 'ja',
      flatJson: true,
      missingWarn: false,
      fallbackWarn: false,
      messages: {
        en: { a: 'A', 'a.b': {} } as any,
        ja: { a: { b: { c: 'JA' } } }
      }
    })
    expect(composer.tm('a.b')).toEqual({})
    // it does not hide or replace the messages in it
    composer.mergeLocaleMessage('en', { 'a.b.c': 'C' })
    expect(composer.tm('a.b')).toEqual({ c: 'C' })
    composer.mergeLocaleMessage('en', { 'a.b.c': {} })
    expect(composer.t('a.b.c')).toEqual('C')
  })

  test('flat keys in arrays are resolved', () => {
    const composer = createComposer({ locale: 'en', flatJson: true })
    // the first merge copies the locale, and the second one writes into the copy
    for (const key of ['first', 'second']) {
      const messages = { [key]: [{ 'label.text': key }] }
      composer.mergeLocaleMessage('en', messages as any)
      expect(composer.t(`${key}[0].label.text`)).toEqual(key)
      expect(messages).toEqual({ [key]: [{ 'label.text': key }] })
    }
  })

  test('without flatJson, the later value replaces the earlier one', () => {
    const composer = createComposer({ locale: 'en', messages: { en: { menu: { file: 'File' } } } })
    composer.mergeLocaleMessage('en', opened() as any)
    expect(composer.getLocaleMessage('en')).toEqual(opened())
  })
})
