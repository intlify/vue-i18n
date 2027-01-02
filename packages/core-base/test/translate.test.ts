import { baseCompile } from '@intlify/message-compiler'
import { ast } from './fixtures/ast'

// utils
import * as shared from '@intlify/shared'
vi.mock('@intlify/shared', async () => {
  const actual = await vi.importActual<object>('@intlify/shared')
  return {
    ...actual,
    warn: vi.fn(),
    warnOnce: vi.fn()
  }
})

import { clearCompileCache, compile } from '../src/compilation'
import { createCoreContext, NOT_RESOLVED } from '../src/context'
import { CoreErrorCodes, errorMessages } from '../src/errors'
import { fallbackWithLocaleChain } from '../src/fallbacker'
import { resolveValue, resolveWithKeyValue } from '../src/resolver'
import { translate } from '../src/translate'
import { createTextNode } from './helper'

import type { CompileError } from '@intlify/message-compiler'
import type { MessageCompilerContext } from '../src/context'
import type {
  MessageContext,
  MessageFunctionReturn,
  MessageProcessor,
  MessageType,
  PluralizationRule
} from '../src/runtime'
import type { PickupKeys } from '../src/types/utils'
import type { VNode } from './helper'

function context<Message = string>(options: any = {}): any {
  return createCoreContext<Message>({
    messageCompiler: compile,
    messageResolver: resolveValue,
    localeFallbacker: fallbackWithLocaleChain,
    ...options
  })
}

afterEach(() => {
  vi.clearAllMocks()
})

describe('features', () => {
  test('simple text', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: { hi: 'hi kazupon !' }
      }
    })
    expect(translate(ctx, 'hi')).toEqual('hi kazupon !')
  })

  test('list', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: { hi: 'hi {0} !', nest: { foo: '' } }
      }
    })
    expect(translate(ctx, 'hi', ['kazupon'])).toEqual('hi kazupon !')
  })

  test('named', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: { hi: 'hi {name} !' }
      }
    })
    expect(translate(ctx, 'hi', { name: 'kazupon' })).toEqual('hi kazupon !')
  })

  test('linked', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: {
          name: 'kazupon',
          hi: 'hi @.upper:name !'
        }
      }
    })
    expect(translate(ctx, 'hi')).toEqual('hi KAZUPON !')
  })

  test('falls back when the linked key is an object', () => {
    const ctx = context({
      locale: 'ja',
      fallbackLocale: 'en',
      messages: {
        ja: { brand: { tagline: 'ようこそ' }, welcome: 'Welcome to @:brand' },
        en: { brand: 'Awesome App' }
      }
    })

    expect(translate(ctx, 'welcome')).toEqual('Welcome to Awesome App')
  })

  test('keeps the linked key when it is an object in every locale', () => {
    const onWarn = vi.fn<(message: string) => void>()
    const ctx = context({
      locale: 'ja',
      fallbackLocale: 'en',
      onWarn,
      messages: {
        ja: { brand: { tagline: 'ようこそ' }, welcome: 'Welcome to @:brand' },
        en: { brand: { tagline: 'Welcome' } }
      }
    })

    expect(translate(ctx, 'welcome')).toEqual('Welcome to brand')
    expect(onWarn.mock.calls.map(([message]) => message)).toEqual([
      `Not found 'brand' key in 'ja' locale messages.`,
      `Fall back to translate 'brand' key with 'en' locale.`,
      `Not found 'brand' key in 'en' locale messages.`
    ])
  })

  test('linked with modifier and missing key', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: {
          greeting: 'hello @.upper:nonExistent !'
        }
      }
    })
    expect(translate(ctx, 'greeting')).toEqual('hello NONEXISTENT !')
  })

  test.each<[string, string | (() => string), Record<string, unknown>, string]>([
    ['a text', 'cm', {}, 'cm'],
    ['an empty text', '', {}, ''],
    ['an empty literal', "{''}", {}, ''],
    ['an empty named value', '{name}', { name: '' }, ''],
    ['an empty plural form', "{''} | one | many", { count: 0 }, ''],
    ['a message function that returns an empty text', () => '', {}, ''],
    ['a link to an empty text', '@:empty', {}, '']
  ])('linked to %s', (_, unit, named, text) => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: { empty: '', unit, size: '10(@:unit)', upper: '10(@.upper:unit)' }
      }
    })
    expect(translate(ctx, 'unit', named)).toEqual(text)
    // not the key, which stands for a linked message that is not found
    expect(translate(ctx, 'size', named)).toEqual(`10(${text})`)
    expect(translate(ctx, 'upper', named)).toEqual(`10(${text.toUpperCase()})`)
  })

  test('linked to an empty text in a fallback locale', () => {
    const ctx = context({
      locale: 'ja',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: {
        ja: { unit: '', size: '10(@:unit)', weight: '10(@:mass)' },
        en: { unit: 'cm', mass: '' }
      }
    })
    // an empty text of the locale comes before the text of the fallback locale, as in `t('unit')`
    expect(translate(ctx, 'unit')).toEqual('')
    expect(translate(ctx, 'size')).toEqual('10()')
    expect(translate(ctx, 'weight')).toEqual('10()')
  })

  test.each([
    ['an empty text', () => '', ''],
    ['a text', () => '?', '?'],
    ['nothing', () => undefined, 'unit']
  ])('linked to a missing key, with a missing handler that returns %s', (_, missing, text) => {
    const ctx = context({
      locale: 'en',
      missing,
      messages: { en: { size: '10(@:unit)' } }
    })
    expect(translate(ctx, 'size')).toEqual(`10(${text})`)
  })

  test('a custom modifier is not called for an empty linked message', () => {
    // it throws an error for an empty text
    const title = vi.fn<(str: string) => string>(str => str[0].toUpperCase() + str.slice(1))
    const ctx = context({
      locale: 'en',
      modifiers: { title },
      missingWarn: false,
      messages: {
        en: {
          name: 'box',
          unit: '',
          text: '(@.title:name)',
          empty: '(@.title:unit)',
          missing: '(@.title:none)'
        }
      }
    })
    expect(translate(ctx, 'empty')).toEqual('()')
    expect(title).not.toHaveBeenCalled()
    expect(translate(ctx, 'text')).toEqual('(Box)')
    // a linked key that is not found is modified
    expect(translate(ctx, 'missing')).toEqual('(None)')
  })

  test('linked to a message that does not compile, with a compiler that handles the error', () => {
    const ctx = context({
      locale: 'en',
      messageCompiler: (message: string, { onError }: MessageCompilerContext) => {
        if (message === 'broken text') {
          try {
            onError?.(new SyntaxError() as CompileError)
          } catch {
            // go on, instead of throwing the error
          }
        }
        return () => message
      },
      messages: {
        en: {
          good: 'good text',
          bad: 'broken text',
          toGood: (ctx: MessageContext) => `(${ctx.linked('good')})`,
          toBad: (ctx: MessageContext) => `(${ctx.linked('bad')})`
        }
      }
    })
    expect(translate(ctx, 'toGood')).toEqual('(good text)')
    expect(translate(ctx, 'toBad')).toEqual('(bad)')
  })

  test('`message()` of a key that is not found, in a message function', () => {
    const ctx = context({
      locale: 'en',
      missingWarn: false,
      messages: {
        en: {
          unit: 'cm',
          found: (ctx: MessageContext) => `(${ctx.message('unit')(ctx)})`,
          notFound: (ctx: MessageContext) => `(${ctx.message('none')(ctx)})`
        }
      }
    })
    expect(translate(ctx, 'found')).toEqual('(cm)')
    expect(translate(ctx, 'notFound')).toEqual('()')
  })

  test('linked with a modifier that is not found', () => {
    const mockWarnOnce = vi.spyOn(shared, 'warnOnce')
    mockWarnOnce.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      modifiers: { snakeCase: (str: string) => str.split(' ').join('_') },
      messages: {
        en: {
          name: 'hello world',
          typo: 'hi @.Upper:name !',
          builtin: 'hi @.toString:name !',
          custom: 'hi @.snakeCase:name !'
        }
      }
    })
    // the modifier is ignored, instead of throwing a TypeError
    expect(translate(ctx, 'typo')).toEqual('hi hello world !')
    expect(translate(ctx, 'builtin')).toEqual('hi hello world !')
    expect(translate(ctx, 'custom')).toEqual('hi hello_world !')
    expect(mockWarnOnce).toHaveBeenCalledTimes(2)
    expect(mockWarnOnce.mock.calls[0][0]).toEqual(
      `Not found 'Upper' modifier for the linked message of 'name' key. ` +
        `Use a built-in modifier, or set a custom modifier with 'modifiers' option. ` +
        `So the linked message is used as is.`
    )
  })

  test('plural', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: { apple: 'no apples | one apple | {count} apples' }
      }
    })
    expect(translate(ctx, 'apple', 0)).toEqual('no apples')
    expect(translate(ctx, 'apple', 1)).toEqual('one apple')
    expect(translate(ctx, 'apple', 10)).toEqual('10 apples')
    expect(translate(ctx, 'apple', { count: 20 }, 10)).toEqual('20 apples')
  })

  test('plural with named n parameter should not override plural index', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: { test: 'one | {n}' }
      }
    })
    // plural=1 (first form), named.n=2 → should select "one"
    expect(translate(ctx, 'test', { n: 2 }, 1)).toEqual('one')
    // plural=2 (second form), named.n=1 → should select "{n}" and display 1
    expect(translate(ctx, 'test', { n: 1 }, 2)).toEqual('1')
  })

  test('plural with named n=0 should preserve zero value', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: {
          testN: 'none | {n} item | {n} items',
          testCount: 'none | {count} item | {count} items'
        }
      }
    })
    // named.n=0 with plural=3 → should select third form and display n=0
    expect(translate(ctx, 'testN', { n: 0 }, 3)).toEqual('0 items')
    // named.count=0 with plural=3 → should select third form and display count=0
    expect(translate(ctx, 'testCount', { count: 0 }, 3)).toEqual('0 items')
  })

  test('plural does not write count and n into the named values', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: {
          apple: 'no apples | one apple | {count} apples for {name}',
          values: (ctx: MessageContext) => JSON.stringify(ctx.values)
        }
      }
    })
    const named = { name: 'vue' }
    expect(translate(ctx, 'apple', named, 2)).toEqual('2 apples for vue')
    expect(named).toEqual({ name: 'vue' })
    // the same named values with other counts
    expect(translate(ctx, 'apple', named, 7)).toEqual('7 apples for vue')
    expect(translate(ctx, 'apple', named, 1)).toEqual('one apple')
    // frozen named values
    expect(translate(ctx, 'apple', Object.freeze({ name: 'vue' }), 3)).toEqual('3 apples for vue')
    // custom message compilers still get count and n from the values
    expect(translate(ctx, 'values', named, 2)).toEqual('{"name":"vue","count":2,"n":2}')
    expect(named).toEqual({ name: 'vue' })
  })
})

describe('locale option', () => {
  test('specify', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: { hi: 'hi kazupon !' },
        ja: { hi: 'こんにちは　かずぽん！' }
      }
    })
    expect(translate(ctx, 'hi', {}, { locale: 'ja' })).toEqual('こんにちは　かずぽん！')
  })

  test('a long locale falls back to its first subtag before the fallback locale', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackLocale: 'ja',
      messages: {
        en: { hi: 'hi kazupon !' },
        ja: { hi: 'こんにちは　かずぽん！' }
      }
    })
    const locale = ['en', 'x', ...Array.from({ length: 4000 }, () => 'a')].join('-')
    expect(translate(ctx, 'hi', {}, { locale })).toEqual('hi kazupon !')
  })
})

describe('default option', () => {
  test('string message', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: {}
      }
    })
    expect(translate(ctx, 'hello', 'hello, default message!')).toEqual('hello, default message!')
    expect(translate(ctx, 'hello', '')).toEqual('')
  })

  test('boolean true', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: {}
      }
    })
    expect(translate(ctx, 'hi {name}!', { name: 'kazupon' }, { default: true })).toEqual(
      'hi kazupon!'
    )
  })

  test('boolean false', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: {}
      }
    })
    expect(translate(ctx, 'hi {name}!', { name: 'kazupon' }, { default: false })).toEqual(
      'hi {name}!'
    )
  })

  test('boolean false with unresolving', () => {
    const ctx = context({
      locale: 'en',
      unresolving: true,
      messages: {
        en: {}
      }
    })
    expect(translate(ctx, 'hi {name}!', { name: 'kazupon' }, { default: false })).toEqual(
      NOT_RESOLVED
    )
  })

  test('boolean false with fallbackFormat', () => {
    const ctx = context({
      locale: 'en',
      fallbackFormat: true,
      messages: {
        en: {}
      }
    })
    expect(translate(ctx, 'hi {name}!', { name: 'kazupon' })).toEqual('hi kazupon!')
    expect(translate(ctx, 'hi {name}!', { name: 'kazupon' }, { default: false })).toEqual(
      'hi {name}!'
    )
  })
})

describe('context fallbackLocale option', () => {
  test('false', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackLocale: false,
      messages: {
        en: {}
      }
    })

    expect(translate(ctx, 'hello')).toEqual('hello')
    expect(mockWarn.mock.calls[0][0]).toEqual(`Not found 'hello' key in 'en' locale messages.`)
  })

  test('string', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackLocale: 'ja',
      messages: {
        en: {},
        ja: {
          hello: 'こんにちは！'
        }
      }
    })

    expect(translate(ctx, 'hello')).toEqual('こんにちは！')
    expect(mockWarn.mock.calls[0][0]).toEqual(`Not found 'hello' key in 'en' locale messages.`)
  })

  test('array', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackLocale: ['ja'],
      messages: {
        en: {},
        ja: {
          hello: 'こんにちは！'
        }
      }
    })

    expect(translate(ctx, 'hello')).toEqual('こんにちは！')
    expect(mockWarn.mock.calls[0][0]).toEqual(`Not found 'hello' key in 'en' locale messages.`)
  })
})

describe('context missing option', () => {
  test('not specified missing handler', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      messages: {
        en: {}
      }
    })

    expect(translate(ctx, 'hello')).toEqual('hello')
    expect(mockWarn.mock.calls[0][0]).toEqual(`Not found 'hello' key in 'en' locale messages.`)
  })

  test('specified missing handler', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      missing: (c: any, locale: any, key: any) => {
        expect(c).toEqual(ctx)
        expect(locale).toEqual('en')
        expect(key).toEqual('hello')
        return 'HELLO'
      },
      messages: {
        en: {}
      }
    })
    expect(translate(ctx, 'hello')).toEqual('HELLO')
    expect(mockWarn).not.toHaveBeenCalled()
  })
})

describe('context missingWarn option', () => {
  test('false', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackWarn: false,
      missingWarn: false,
      messages: {
        en: {}
      }
    })

    expect(translate(ctx, 'hello')).toEqual('hello')
    expect(mockWarn).not.toHaveBeenCalled()
  })

  test('regex', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackWarn: false,
      missingWarn: /^hi/,
      messages: {
        en: {}
      }
    })

    expect(translate(ctx, 'hi kazupon!')).toEqual('hi kazupon!')
    expect(translate(ctx, 'hello')).toEqual('hello')
    expect(mockWarn).toHaveBeenCalledTimes(1)
    expect(mockWarn.mock.calls[0][0]).not.toEqual(`Not found 'hello' key in 'en' locale messages.`)
  })

  test('missingWarn option', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackWarn: false,
      messages: {
        en: {}
      }
    })

    expect(translate(ctx, 'hello', {}, { missingWarn: false })).toEqual('hello')
    expect(mockWarn).not.toHaveBeenCalled()
  })

  test('missingWarn option of a linked key', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackWarn: false,
      messages: {
        en: { hi: 'hi @:name' }
      }
    })

    expect(translate(ctx, 'hi', {}, { missingWarn: false })).toEqual('hi name')
    expect(mockWarn).not.toHaveBeenCalled()

    // the option of the call takes over the context, as the key of the call does
    const quiet = context({
      locale: 'en',
      fallbackWarn: false,
      missingWarn: false,
      messages: {
        en: { hi: 'hi @:name' }
      }
    })
    expect(translate(quiet, 'hi', {}, { missingWarn: true })).toEqual('hi name')
    expect(mockWarn.mock.calls.map(([message]) => message)).toEqual([
      `Not found 'name' key in 'en' locale messages.`
    ])
  })
})

describe('context fallbackWarn option', () => {
  test('not specify fallbackLocale', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      missingWarn: false,
      messages: {
        en: {}
      }
    })

    expect(translate(ctx, 'hello')).toEqual('hello')
    expect(mockWarn).not.toHaveBeenCalled()
  })

  test('specify fallbackLocale', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackLocale: ['ja'],
      missingWarn: false,
      messages: {
        en: {},
        ja: {
          hello: 'こんにちは！'
        }
      }
    })

    expect(translate(ctx, 'hello')).toEqual('こんにちは！')
    expect(mockWarn).toHaveBeenCalled()
    expect(mockWarn.mock.calls[0][0]).toEqual(
      `Fall back to translate 'hello' key with 'ja' locale.`
    )
  })

  test('not found fallback message', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackLocale: ['ja', 'fr'],
      missingWarn: false,
      messages: {
        en: {},
        ja: {}
      }
    })

    expect(translate(ctx, 'hello.world')).toEqual('hello.world')
    expect(mockWarn).toHaveBeenCalledTimes(2)
    expect(mockWarn.mock.calls[0][0]).toEqual(
      `Fall back to translate 'hello.world' key with 'ja' locale.`
    )
    expect(mockWarn.mock.calls[1][0]).toEqual(
      `Fall back to translate 'hello.world' key with 'fr' locale.`
    )
  })

  test('context option: false', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackLocale: ['ja', 'fr'],
      missingWarn: false,
      fallbackWarn: false,
      messages: {
        en: {},
        ja: {}
      }
    })

    expect(translate(ctx, 'hello.world')).toEqual('hello.world')
    expect(mockWarn).toHaveBeenCalledTimes(0)
  })

  test('context option: regex', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackLocale: ['ja', 'fr'],
      missingWarn: false,
      fallbackWarn: /^hello/,
      messages: {
        en: {},
        ja: {}
      }
    })

    expect(translate(ctx, 'hello.world')).toEqual('hello.world')
    expect(mockWarn).toHaveBeenCalledTimes(2)
  })

  test('specify fallbackWarn option to translate function', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackLocale: ['ja'],
      missingWarn: false,
      messages: {
        en: {},
        ja: {
          hello: 'こんにちは！'
        }
      }
    })

    expect(translate(ctx, 'hello')).toEqual('こんにちは！')
    expect(translate(ctx, 'hi', {}, { fallbackWarn: false })).toEqual('hi')
    expect(mockWarn).toHaveBeenCalledTimes(1)
  })

  test('fallbackWarn option of a linked key', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackLocale: ['ja'],
      messages: {
        en: { hi: 'hi @:name' },
        ja: { name: 'kazupon' }
      }
    })

    expect(translate(ctx, 'hi', {}, { fallbackWarn: false, missingWarn: false })).toEqual(
      'hi kazupon'
    )
    expect(mockWarn).not.toHaveBeenCalled()
  })
})

describe('context fallbackFormat option', () => {
  test('specify true', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackLocale: ['ja', 'fr'],
      fallbackFormat: true,
      messages: {
        en: {},
        ja: {},
        fr: {}
      }
    })

    expect(translate(ctx, 'hi, {name}!', { name: 'kazupon' })).toEqual('hi, kazupon!')
    expect(mockWarn).toHaveBeenCalledTimes(5)
    expect(mockWarn.mock.calls[0][0]).toEqual(
      `Not found 'hi, {name}!' key in 'en' locale messages.`
    )
    expect(mockWarn.mock.calls[1][0]).toEqual(
      `Fall back to translate 'hi, {name}!' key with 'ja' locale.`
    )
    expect(mockWarn.mock.calls[2][0]).toEqual(
      `Not found 'hi, {name}!' key in 'ja' locale messages.`
    )
    expect(mockWarn.mock.calls[3][0]).toEqual(
      `Fall back to translate 'hi, {name}!' key with 'fr' locale.`
    )
    expect(mockWarn.mock.calls[4][0]).toEqual(
      `Not found 'hi, {name}!' key in 'fr' locale messages.`
    )
  })

  test('overridden with default option', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackLocale: ['ja', 'fr'],
      fallbackFormat: true,
      messages: {
        en: {},
        ja: {},
        fr: {}
      }
    })

    expect(translate(ctx, 'hi, {name}!', { name: 'kazupon' }, 'hello, {name}!')).toEqual(
      'hello, kazupon!'
    )
    expect(mockWarn).toHaveBeenCalledTimes(5)
    expect(mockWarn.mock.calls[0][0]).toEqual(
      `Not found 'hi, {name}!' key in 'en' locale messages.`
    )
    expect(mockWarn.mock.calls[1][0]).toEqual(
      `Fall back to translate 'hi, {name}!' key with 'ja' locale.`
    )
    expect(mockWarn.mock.calls[2][0]).toEqual(
      `Not found 'hi, {name}!' key in 'ja' locale messages.`
    )
    expect(mockWarn.mock.calls[3][0]).toEqual(
      `Fall back to translate 'hi, {name}!' key with 'fr' locale.`
    )
    expect(mockWarn.mock.calls[4][0]).toEqual(
      `Not found 'hi, {name}!' key in 'fr' locale messages.`
    )
  })

  test('fallbackLocales is nothing', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackFormat: true,
      messages: {
        en: {}
      }
    })

    expect(translate(ctx, 'hi, {name}!', { name: 'kazupon' }, 'hello, {name}!')).toEqual(
      'hello, kazupon!'
    )
    expect(mockWarn).toHaveBeenCalledTimes(1)
    expect(mockWarn.mock.calls[0][0]).toEqual(
      `Not found 'hi, {name}!' key in 'en' locale messages.`
    )
  })

  test('runtimeOnly', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackFormat: true,
      messages: {
        en: {}
      }
    })
    ctx.messageCompiler = null

    expect(translate(ctx, 'hi, {name}!', { name: 'kazupon' })).toEqual('hi, {name}!')
    expect(mockWarn).toHaveBeenCalledTimes(1)
    expect(mockWarn.mock.calls[0][0]).toEqual(
      `Not found 'hi, {name}!' key in 'en' locale messages.`
    )
  })
})

describe('context unresolving option', () => {
  test('fallbackWarn is truth', () => {
    const ctx = context({
      locale: 'en',
      fallbackLocale: ['ja', 'fr'],
      missingWarn: false,
      fallbackWarn: /^hello/,
      unresolving: true,
      messages: {
        en: {},
        ja: {}
      }
    })
    expect(translate(ctx, 'hello.world')).toEqual(NOT_RESOLVED)
  })

  test('fallbackWarn is false', () => {
    const ctx = context({
      locale: 'en',
      fallbackLocale: ['ja', 'fr'],
      missingWarn: false,
      fallbackWarn: false,
      unresolving: true,
      messages: {
        en: {},
        ja: {}
      }
    })
    expect(translate(ctx, 'hello.world')).toEqual(NOT_RESOLVED)
  })

  test('fallbackFormat is true', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      fallbackLocale: ['ja', 'fr'],
      fallbackFormat: true,
      unresolving: true,
      messages: {
        en: {},
        ja: {}
      }
    })
    expect(translate(ctx, 'hi, {name}!', { name: 'kazupon' })).toEqual('hi, kazupon!')
  })
})

describe('context pluralRule option', () => {
  test('basic', () => {
    const pluralRules = {
      ru: (choice: number, choicesLength: number) => {
        if (choice === 0) {
          return 0
        }

        const teen = choice > 10 && choice < 20
        const endsWithOne = choice % 10 === 1
        if (!teen && endsWithOne) {
          return 1
        }
        if (!teen && choice % 10 >= 2 && choice % 10 <= 4) {
          return 2
        }

        return choicesLength < 4 ? 2 : 3
      }
    }
    const ctx = context({
      locale: 'ru',
      pluralRules,
      messages: {
        ru: {
          car: '0 машин | {n} машина | {n} машины | {n} машин'
        }
      }
    })
    expect(translate(ctx, 'car', 1)).toEqual('1 машина')
    expect(translate(ctx, 'car', 2)).toEqual('2 машины')
    expect(translate(ctx, 'car', 4)).toEqual('4 машины')
    expect(translate(ctx, 'car', 12)).toEqual('12 машин')
    expect(translate(ctx, 'car', 21)).toEqual('21 машина')
  })
})

describe('Intl.PluralRules based default plural', () => {
  test('English 2 cases - same behavior as before', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: {
          car: 'car | cars'
        }
      }
    })
    expect(translate(ctx, 'car', 1)).toEqual('car')
    expect(translate(ctx, 'car', 2)).toEqual('cars')
    expect(translate(ctx, 'car', 0)).toEqual('cars')
  })

  test('English 3 cases - falls back to pluralDefault', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: {
          apple: 'no apples | one apple | {count} apples'
        }
      }
    })
    expect(translate(ctx, 'apple', 0)).toEqual('no apples')
    expect(translate(ctx, 'apple', 1)).toEqual('one apple')
    expect(translate(ctx, 'apple', 10)).toEqual('10 apples')
    for (const count of [0.5, 1.5, -0.5, -1.5, 2.5]) {
      expect(translate(ctx, 'apple', count)).toEqual(`${count} apples`)
    }
    expect(translate(ctx, 'apple', { count: 1.5 })).toEqual('1.5 apples')
  })

  test('pluralDefault selects the plural form for NaN', () => {
    const rule: PluralizationRule = (_choice, length, orgRule) => orgRule!(NaN, length)
    const ctx = context({
      locale: 'en',
      pluralRules: { en: rule },
      messages: { en: { apple: 'no apples | one apple | many apples' } }
    })
    expect(translate(ctx, 'apple', 1)).toEqual('many apples')
  })

  test('Russian 4 cases - auto plural via Intl.PluralRules without custom pluralRules', () => {
    const ctx = context({
      locale: 'ru',
      messages: {
        ru: {
          // CLDR order for Russian: one | few | many | other
          car: '{n} машина | {n} машины | {n} машин | {n} машин'
        }
      }
    })
    expect(translate(ctx, 'car', 1)).toEqual('1 машина')
    expect(translate(ctx, 'car', 2)).toEqual('2 машины')
    expect(translate(ctx, 'car', 5)).toEqual('5 машин')
    expect(translate(ctx, 'car', 21)).toEqual('21 машина')
    expect(translate(ctx, 'car', 11)).toEqual('11 машин')
    expect(translate(ctx, 'car', 22)).toEqual('22 машины')
  })

  test('custom pluralRules takes priority over Intl.PluralRules', () => {
    const customRule = (choice: number, _choicesLength: number) => {
      return choice === 42 ? 0 : 1
    }
    const ctx = context({
      locale: 'en',
      pluralRules: { en: customRule },
      messages: {
        en: {
          msg: 'special | normal'
        }
      }
    })
    expect(translate(ctx, 'msg', 42)).toEqual('special')
    expect(translate(ctx, 'msg', 1)).toEqual('normal')
  })

  test('Arabic plural categories', () => {
    const ctx = context({
      locale: 'ar',
      messages: {
        ar: {
          // CLDR order for Arabic: zero | one | two | few | many | other
          file: 'لا ملفات | ملف واحد | ملفان | {n} ملفات | {n} ملفًا | {n} ملف'
        }
      }
    })
    expect(translate(ctx, 'file', 0)).toEqual('لا ملفات')
    expect(translate(ctx, 'file', 1)).toEqual('ملف واحد')
    expect(translate(ctx, 'file', 2)).toEqual('ملفان')
  })

  test('a linked message in a fallback locale uses the rule of its own locale', () => {
    const ctx = context({
      locale: 'es',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: {
        es: { link: '@:cars' },
        en: { cars: 'no cars | one car | {n} cars' }
      }
    })
    // `es` has 3 plural categories, `one`, `many` and `other`, and `en` has 2
    expect(translate(ctx, 'link', 0)).toEqual('no cars')
    expect(translate(ctx, 'link', 1)).toEqual('one car')
    expect(translate(ctx, 'link', 2)).toEqual('2 cars')
  })

  test('falls back to pluralDefault for a locale that is not a language tag', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})
    const ctx = context({
      locale: 'pt_BR',
      messages: {
        pt_BR: {
          apple: 'no apples | one apple | {count} apples',
          hours: 'no hours | one hour | {n} hours',
          car: 'car | cars'
        }
      }
    })
    expect(translate(ctx, 'apple', 0)).toEqual('no apples')
    expect(translate(ctx, 'apple', 1)).toEqual('one apple')
    expect(translate(ctx, 'apple', 2)).toEqual('2 apples')
    expect(translate(ctx, 'hours', { n: 0.5 })).toEqual('0.5 hours')
    expect(translate(ctx, 'car', 1)).toEqual('car')
    expect(translate(ctx, 'car', 2)).toEqual('cars')
    expect(translate(ctx, 'a | b | c', 2, { resolvedMessage: true })).toEqual('c')
    expect(mockWarn).toHaveBeenCalledTimes(1)
    expect(mockWarn.mock.calls[0][0]).toEqual(
      `Fall back to the default plural rule for 'pt_BR' locale: Intl.PluralRules does not support it`
    )
  })

  test('falls back to pluralDefault for a locale that Intl.PluralRules does not support', () => {
    // emulate a runtime whose default locale is `ru`: Intl.PluralRules uses the rules of the default
    // locale for a locale that it does not support
    const IntlPluralRules = Intl.PluralRules
    vi.stubGlobal(
      'Intl',
      Object.assign(Object.create(Intl), {
        PluralRules: class extends IntlPluralRules {
          constructor(locales?: string | string[], options?: Intl.PluralRulesOptions) {
            super(
              IntlPluralRules.supportedLocalesOf(locales ?? []).length > 0 ? locales : 'ru',
              options
            )
          }
        }
      })
    )
    try {
      const mockWarn = vi.spyOn(shared, 'warn')
      mockWarn.mockImplementation(() => {})
      const ctx = context({
        locale: 'xx',
        messages: {
          xx: {
            apple: 'no apples | one apple | {count} apples'
          }
        }
      })
      expect(translate(ctx, 'apple', 0)).toEqual('no apples')
      expect(translate(ctx, 'apple', 1)).toEqual('one apple')
      expect(translate(ctx, 'apple', 2)).toEqual('2 apples')
      expect(mockWarn).toHaveBeenCalledTimes(1)
      expect(mockWarn.mock.calls[0][0]).toEqual(
        `Fall back to the default plural rule for 'xx' locale: Intl.PluralRules does not support it`
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })

  test('keeps the cache of Intl.PluralRules within its size', () => {
    // count the Intl.PluralRules instances that are created
    const IntlPluralRules = Intl.PluralRules
    let created = 0
    vi.stubGlobal(
      'Intl',
      Object.assign(Object.create(Intl), {
        PluralRules: class extends IntlPluralRules {
          constructor(locales?: string | string[], options?: Intl.PluralRulesOptions) {
            super(locales, options)
            created++
          }
        }
      })
    )
    try {
      const ctx = context({ locale: 'en', messages: {} })
      const plural = (locale: string) =>
        translate(ctx, 'a | b', 1, { resolvedMessage: true, locale })
      for (let i = 0; i <= 1000; i++) {
        plural(`en-x-size${i}`)
      }
      expect(created).toEqual(1001)
      // the newest locale is in the cache
      plural('en-x-size1000')
      expect(created).toEqual(1001)
      // the oldest locale has been deleted from the cache
      plural('en-x-size0')
      expect(created).toEqual(1002)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('plural forms of linked messages', () => {
  // rules that take the same form for every number, so that the form shows which rule was used
  const first: PluralizationRule = () => 0
  const last: PluralizationRule = (_choice, length) => length - 1

  const create = (messages: any, options: any = {}) =>
    context({
      locale: 'ja',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      pluralRules: { ja: first },
      messages,
      ...options
    })

  const cars = '{n} car | {n} cars'

  test.each([
    ['a text', cars],
    ['a compiled message', baseCompile(cars, { jit: true, location: false }).ast],
    [
      'a message function',
      ({ named, plural }: MessageContext) => [named('n'), plural(['car', 'cars'])].join(' ')
    ]
  ])('%s in a fallback locale', (_, cars) => {
    const ctx = create({ ja: { link: '(@:cars)' }, en: { cars } })
    for (const [count, text] of ['0 cars', '1 car', '2 cars'].entries()) {
      expect(translate(ctx, 'cars', count)).toEqual(text)
      expect(translate(ctx, 'link', count)).toEqual(`(${text})`)
      expect(translate(ctx, 'link', { n: count })).toEqual(`(${text})`)
    }
  })

  test('a message of the own locale next to one in a fallback locale', () => {
    const ctx = create({
      ja: { link: '(@:own) (@:cars) (@:own)', own: 'A | B' },
      en: { cars }
    })
    expect(translate(ctx, 'link', 2)).toEqual('(A) (2 cars) (A)')
  })

  test('links in a linked message', () => {
    const ctx = create({
      ja: { link: '(@:garage)', own: 'A | B' },
      en: { garage: '{n} garage, (@:cars), (@:own) | {n} garages, (@:cars), (@:own)', cars }
    })
    // `own` is resolved in `ja`, the locale of the outer message
    expect(translate(ctx, 'link', 2)).toEqual('(2 garages, (2 cars), (A))')
  })

  test('a link back to the own locale', () => {
    const ctx = create({
      ja: { link: '(@:back)', own: 'A | B' },
      en: { back: 'back to (@:own)' }
    })
    expect(translate(ctx, 'link', 2)).toEqual('(back to (A))')
  })

  test('a rule for more forms than the linked message has', () => {
    // one | few | many
    const ja: PluralizationRule = choice => (choice === 1 ? 0 : choice < 5 ? 1 : 2)
    const ctx = create({ ja: { link: '(@:cars)' }, en: { cars } }, { pluralRules: { ja } })
    // not the key, which stands for a form that does not exist
    expect(translate(ctx, 'link', 5)).toEqual('(5 cars)')
  })

  test('a text of the missing handler', () => {
    const ctx = create({ ja: { link: '(@:cars)' }, en: {} }, { missing: () => cars })
    expect(translate(ctx, 'cars', 2)).toEqual('2 cars')
    expect(translate(ctx, 'link', 2)).toEqual('(2 cars)')
  })

  test('with the rules of the context that has the message', () => {
    const ctx = create(
      {
        ja: { local: 'A | B', link: '(@:local) (@:localEn) (@:root) (@:rootEn)' },
        en: { localEn: 'C | D' }
      },
      { pluralRules: { ja: first, en: last } }
    )
    ctx.fallbackContext = create(
      { ja: { root: 'E | F' }, en: { rootEn: 'G | H' } },
      { pluralRules: { ja: last, en: first } }
    )
    expect(translate(ctx, 'link', 1)).toEqual('(A) (D) (F) (G)')
  })

  test('with escapeParameter', () => {
    const ctx = create(
      { ja: { link: '(@:cars)' }, en: { cars: '{n} {color} car | {n} {color} cars' } },
      { escapeParameter: true }
    )
    expect(translate(ctx, 'link', { color: '<i>red</i>' }, 2)).toEqual(
      '(2 &lt;i&gt;red&lt;&#x2F;i&gt; cars)'
    )
  })

  test('with the count of the outer message', () => {
    const named = { n: 2 }
    const link = ({ linked }: MessageContext) => {
      named.n = 1
      return linked('cars')
    }
    const ctx = create({ ja: { link }, en: { cars } }, { escapeParameter: true })
    // not `2 car`. the count and the values are the ones at the start of the outer message
    expect(translate(ctx, 'link', named)).toEqual('2 cars')
  })

  test('without reading the named values again', () => {
    const color = vi.fn<() => string>(() => 'red')
    const named = {
      n: 2,
      get color() {
        return color()
      }
    }
    const ctx = create({ ja: { link: '(@:cars)' }, en: { cars } })
    expect(translate(ctx, 'link', named)).toEqual('(2 cars)')
    expect(color).toHaveBeenCalledTimes(1)
  })
})

describe('context postTranslation option', () => {
  test('basic', () => {
    let key = ''
    const postTranslation = (str: MessageFunctionReturn<string>, _key: string) => {
      key = _key
      return str.trim()
    }
    const ctx = context({
      locale: 'en',
      postTranslation,
      messages: {
        en: {
          hello: ' hello world! '
        }
      }
    })
    expect(translate(ctx, 'hello')).toEqual('hello world!')
    expect(key).toEqual('hello')
  })
})

describe('warnHtmlMessage', () => {
  test('default', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = context({
      locale: 'en',
      messages: {
        en: {
          hello: '<p>hello</p>'
        }
      }
    })

    expect(translate(ctx, 'hello')).toEqual('<p>hello</p>')
    expect(mockWarn).toHaveBeenCalled()
  })
})

describe('escapeParameter', () => {
  test('context option', () => {
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: {
          hello: 'hello, {name}!'
        }
      }
    })

    expect(translate(ctx, 'hello', { name: '<b>kazupon</b>' })).toEqual(
      'hello, &lt;b&gt;kazupon&lt;&#x2F;b&gt;!'
    )
  })

  test('key only', () => {
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: {
          hello: 'hello, {name}!',
          linked: '@:hello'
        }
      }
    })

    expect(translate(ctx, 'hello')).toEqual('hello, !')
    expect(translate(ctx, 'linked')).toEqual('hello, !')
    // the values of another call are not kept
    expect(translate(ctx, 'hello', { name: '<b>kazupon</b>' })).toEqual(
      'hello, &lt;b&gt;kazupon&lt;&#x2F;b&gt;!'
    )
    expect(translate(ctx, 'hello')).toEqual('hello, !')
  })

  test('override with params', () => {
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: false,
      messages: {
        en: {
          hello: 'hello, {0}!'
        }
      }
    })

    expect(translate(ctx, 'hello', ['<b>kazupon</b>'], { escapeParameter: true })).toEqual(
      'hello, &lt;b&gt;kazupon&lt;&#x2F;b&gt;!'
    )
  })

  test('escape both list and named values', () => {
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: {
          hello: '{0}, {name}!'
        }
      }
    })

    expect(
      translate(ctx, 'hello', ['<b>hello</b>'], { named: { name: '<b>kazupon</b>' } })
    ).toEqual('&lt;b&gt;hello&lt;&#x2F;b&gt;, &lt;b&gt;kazupon&lt;&#x2F;b&gt;!')
  })

  test('keep the named values of the caller as they are', () => {
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: {
          hello: 'hello, {name}!'
        }
      }
    })
    const named = { name: '<b>kazupon</b>' }

    expect(translate(ctx, 'hello', named)).toEqual('hello, &lt;b&gt;kazupon&lt;&#x2F;b&gt;!')
    // the same object is not escaped twice on the next call
    expect(translate(ctx, 'hello', named)).toEqual('hello, &lt;b&gt;kazupon&lt;&#x2F;b&gt;!')
    expect(named).toEqual({ name: '<b>kazupon</b>' })
  })

  test('escape the named values of class instances', () => {
    class Person {
      first = '<b>kazuya</b>'
      get name(): string {
        return `${this.first} kawaguchi`
      }
    }
    // the named values are only in the getters of the class
    class User {
      #name = '<i>kazupon</i>'
      get name(): string {
        return this.#name
      }
    }
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: {
          hello: 'hello, {name}!'
        }
      }
    })

    expect(translate(ctx, 'hello', new Person() as any)).toEqual(
      'hello, &lt;b&gt;kazuya&lt;&#x2F;b&gt; kawaguchi!'
    )
    expect(translate(ctx, 'hello', new User() as any)).toEqual(
      'hello, &lt;i&gt;kazupon&lt;&#x2F;i&gt;!'
    )
    expect(translate(ctx, 'hello', {}, { named: new User() as any })).toEqual(
      'hello, &lt;i&gt;kazupon&lt;&#x2F;i&gt;!'
    )
  })

  test('read only the named values that the message uses', () => {
    const read: string[] = []
    class Person {
      get name(): string {
        read.push('name')
        return 'kazupon'
      }
      get title(): string {
        read.push('title')
        throw new Error('not used in the message')
      }
    }
    const ctx = context({
      locale: 'en',
      escapeParameter: true,
      messages: {
        en: {
          hello: 'hello, {name}!'
        }
      }
    })

    expect(translate(ctx, 'hello', new Person() as any)).toEqual('hello, kazupon!')
    expect(read).toEqual(['name'])
  })

  test('escape the values for custom message compilers', () => {
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: {
          values: (ctx: MessageContext) => JSON.stringify(ctx.values)
        }
      }
    })

    expect(translate(ctx, 'values', { name: '<b>kazupon</b>' })).toEqual(
      '{"name":"&lt;b&gt;kazupon&lt;&#x2F;b&gt;"}'
    )
  })

  test('no escape', () => {
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: false,
      messages: {
        en: {
          hello: 'hello, {name}!'
        }
      }
    })

    expect(translate(ctx, 'hello', { name: '<b>kazupon</b>' })).toEqual('hello, <b>kazupon</b>!')
  })

  test('vulnerable case from GHSA report - img onerror attack', () => {
    // Mock console.warn to suppress warnings for this test
    const originalWarn = console.warn
    console.warn = vi.fn()

    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: {
          vulnerable: 'Caution: <img src=x onerror="{payload}">'
        }
      }
    })

    const result = translate(ctx, 'vulnerable', {
      payload: '<script>alert("xss")</script>'
    })

    // with the fix, the payload should be escaped, preventing the attack
    // The onerror attribute is neutralized by converting 'o' to &#111;
    expect(result).toEqual(
      'Caution: <img src=x &#111;nerror="&lt;script&gt;alert(&quot;xss&quot;)&lt;&#x2F;script&gt;">'
    )

    // result should NOT contain executable script tags
    expect(result).not.toContain('<script>')
    expect(result).not.toContain('</script>')

    // Restore console.warn
    console.warn = originalWarn
  })

  test('vulnerable case - attribute injection attack', () => {
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: {
          message: 'Click <a href="{url}">here</a>'
        }
      }
    })

    const result = translate(ctx, 'message', {
      url: 'javascript:alert(1)'
    })

    // with the fix, javascript: URLs are replaced with a non-executable value
    expect(result).toEqual('Click <a href="about:blank">here</a>')

    // another attack vector with quotes
    const result2 = translate(ctx, 'message', {
      url: '" onclick="alert(1)"'
    })

    expect(result2).toEqual('Click <a href="&quot; onclick&#x3D;&quot;alert(1)&quot;">here</a>')

    // `onclick` attribute should be escaped
    expect(result2).not.toContain('onclick=')
  })

  test('neutralize srcdoc in messages and in parameters', () => {
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: {
          inMessage: '<iframe srcdoc="<b>x</b>"></iframe>',
          inParameter: '<iframe srcdoc="{content}"></iframe>'
        }
      }
    })

    expect(translate(ctx, 'inMessage')).toEqual(
      '<iframe &#115;rcdoc="&lt;b&gt;x&lt;/b&gt;"></iframe>'
    )
    // escaping the parameter alone is undone when the `srcdoc` value is decoded
    expect(translate(ctx, 'inParameter', { content: '<b>x</b>' })).toEqual(
      '<iframe &#115;rcdoc="&lt;b&gt;x&lt;&#x2F;b&gt;"></iframe>'
    )
  })

  test('neutralize javascript URLs in xlink:href in messages and in parameters', () => {
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: {
          inMessage: '<svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>',
          inParameter: '<svg><a xlink:href="{url}"><text>x</text></a></svg>'
        }
      }
    })

    expect(translate(ctx, 'inMessage')).toEqual(
      '<svg><a xlink:href="about:blank"><text>x</text></a></svg>'
    )
    // escaping the parameter does not change the scheme
    expect(translate(ctx, 'inParameter', { url: 'javascript:alert(1)' })).toEqual(
      '<svg><a xlink:href="about:blank"><text>x</text></a></svg>'
    )
  })

  test('neutralize javascript URLs in data of object, and data URLs in href of use', () => {
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: {
          object: '<object data="javascript:alert(1)"></object>',
          objectParameter: '<object data="{url}"></object>',
          use: '<svg><use href="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=#x"></use></svg>',
          useParameter: '<svg><use href="{url}"></use></svg>'
        }
      }
    })

    expect(translate(ctx, 'object')).toEqual('<object data="about:blank"></object>')
    expect(translate(ctx, 'objectParameter', { url: 'javascript:alert(1)' })).toEqual(
      '<object data="about:blank"></object>'
    )
    expect(translate(ctx, 'use')).toEqual('<svg><use href="about:blank"></use></svg>')
    // the parameter is escaped (`/` and `=`), and browsers decode it back in the attribute value
    expect(
      translate(ctx, 'useParameter', { url: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=#x' })
    ).toEqual('<svg><use href="about:blank"></use></svg>')
  })

  test('neutralize base and SVG animation elements in messages', () => {
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: {
          base: '<base href="https://example.com/">',
          animation: '<svg><a><set attributeName="href" to="javascript:alert(1)"/></a></svg>'
        }
      }
    })

    expect(translate(ctx, 'base')).toEqual('&lt;base href="https://example.com/">')
    expect(translate(ctx, 'animation')).toEqual(
      '<svg><a>&lt;set attributeName="href" to="javascript:alert(1)"/></a></svg>'
    )
  })

  test('escape the text of parameters that are not strings', () => {
    class Name {
      toString() {
        return '<b>kazupon</b>'
      }
    }
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: {
          named: 'hello, {name}!',
          list: 'hello, {0}!'
        }
      }
    })

    // arrays and plain objects are turned into JSON, and other objects into the text of `toString()`
    expect(translate(ctx, 'named', { name: ['<b>kazupon</b>'] })).toEqual(
      'hello, [\n  &quot;&lt;b&gt;kazupon&lt;&#x2F;b&gt;&quot;\n]!'
    )
    expect(translate(ctx, 'named', { name: { name: '<b>kazupon</b>' } })).toEqual(
      'hello, {\n  &quot;name&quot;: &quot;&lt;b&gt;kazupon&lt;&#x2F;b&gt;&quot;\n}!'
    )
    expect(translate(ctx, 'named', { name: new Name() })).toEqual(
      'hello, &lt;b&gt;kazupon&lt;&#x2F;b&gt;!'
    )
    expect(translate(ctx, 'list', [['<b>kazupon</b>']])).toEqual(
      'hello, [\n  &quot;&lt;b&gt;kazupon&lt;&#x2F;b&gt;&quot;\n]!'
    )
    // a number has no characters to escape
    expect(translate(ctx, 'named', { name: 1 })).toEqual('hello, 1!')
  })

  test.each([false, true])('interpolate regex groups with escapeParameter=%s', escapeParameter => {
    const ctx = context({
      locale: 'en',
      escapeParameter,
      messages: { en: { named: '{value}', list: '{0}' } }
    })
    const value = /(?<name>.+)/.exec('<name>')?.groups
    const expected = escapeParameter
      ? '{\n  &quot;name&quot;: &quot;&lt;name&gt;&quot;\n}'
      : '{\n  "name": "<name>"\n}'
    expect(translate(ctx, 'named', { value })).toBe(expected)
    expect(translate(ctx, 'list', [value])).toBe(expected)
  })

  test('pass parameters that are not strings to message functions as they are', () => {
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: {
          // a message function can read the value itself, such as the length of an array
          items: (ctx: MessageContext) => `${(ctx.named('items') as string[]).length} items`
        }
      }
    })

    expect(translate(ctx, 'items', { items: ['<b>a</b>', '<b>b</b>'] })).toEqual('2 items')
  })
})

describe('error', () => {
  test(errorMessages[CoreErrorCodes.INVALID_ARGUMENT], () => {
    const ctx = context({
      locale: 'ja',
      messages: {
        ja: {}
      }
    })
    expect(() => {
      translate(ctx, {} as any)
    }).toThrowError(errorMessages[CoreErrorCodes.INVALID_ARGUMENT])
  })
})

test('resolvedMessage', () => {
  const ctx = context({
    locale: 'en',
    messages: {
      en: {}
    }
  })
  expect(translate(ctx, 'car', 1, { resolvedMessage: true })).toEqual('car')
  expect(
    translate(ctx, () => 'hello!', 1, {
      resolvedMessage: true
    })
  ).toEqual('hello!')
  expect(translate(ctx, 'list {0}', [1], { resolvedMessage: true })).toEqual('list 1')
  expect(
    // oxlint-disable-next-line @typescript-eslint/restrict-template-expressions --- ignore for testing
    translate(ctx, (ctx: MessageContext) => `list ${ctx.list(0)}`, [1], {
      resolvedMessage: true
    })
  ).toEqual('list 1')
  expect(translate(ctx, 'named {name}', { name: 'dio' }, { resolvedMessage: true })).toEqual(
    'named dio'
  )
  expect(
    translate(
      ctx,
      // oxlint-disable-next-line @typescript-eslint/restrict-template-expressions --- ignore for testing
      (ctx: MessageContext) => `named ${ctx.named('name')}`,
      { name: 'dio' },
      { resolvedMessage: true }
    )
  ).toEqual('named dio')
})

describe('messages with the same source', () => {
  test('evaluate with the locale they are resolved in', () => {
    const ctx = context({
      locale: 'en',
      fallbackLocale: 'en',
      pluralRules: {
        ru: (choice: number) => (choice === 1 ? 0 : choice < 5 ? 1 : 2)
      },
      messages: {
        en: { car: 'one | few | many', bus: 'one | few | many' },
        ru: { car: 'one | few | many' }
      }
    })

    expect(translate(ctx, 'car', 3)).toEqual('many')
    expect(translate(ctx, 'car', 3, { locale: 'ru' })).toEqual('few')
    expect(translate(ctx, 'car', 3)).toEqual('many')
    // falls back to `en`, so the plural rule of `en` applies
    expect(translate(ctx, 'bus', 3, { locale: 'ru' })).toEqual('many')
  })

  test('resolve their own linked messages', () => {
    const ctx = context({
      locale: 'en',
      fallbackLocale: 'en',
      messages: {
        en: { name: 'kazupon', hello: 'hello @:name', greeting: 'hello @:name' },
        ja: { name: 'かずぽん', hello: 'hello @:name' }
      }
    })

    expect(translate(ctx, 'hello')).toEqual('hello kazupon')
    expect(translate(ctx, 'hello', {}, { locale: 'ja' })).toEqual('hello かずぽん')
    expect(translate(ctx, 'greeting')).toEqual('hello kazupon')
  })

  test('are compiled once', () => {
    const compiled: unknown[] = []
    const ctx = context({
      locale: 'en',
      messageCompiler: (message: string, compileContext: MessageCompilerContext) => {
        const msg = compile(message, compileContext)
        compiled.push(msg)
        return msg
      },
      messages: {
        en: { hello: 'hello {name}', greeting: 'hello {name}' },
        ja: { hello: 'hello {name}' }
      }
    })

    expect(translate(ctx, 'hello', { name: 'kazupon' })).toEqual('hello kazupon')
    expect(translate(ctx, 'hello', { name: 'dio' })).toEqual('hello dio')
    expect(translate(ctx, 'greeting', { name: 'kazupon' })).toEqual('hello kazupon')
    expect(translate(ctx, 'hello', { name: 'kazupon' }, { locale: 'ja' })).toEqual('hello kazupon')
    expect(new Set(compiled).size).toBe(1)

    clearCompileCache()
    expect(translate(ctx, 'hello', { name: 'kazupon' })).toEqual('hello kazupon')
    expect(new Set(compiled).size).toBe(2)
  })

  test('are compiled on every call when the compilation fails', () => {
    const ctx = context({
      locale: 'en',
      messages: { en: { hello: 'hello {name', greeting: 'hello {name' } }
    })

    expect(() => translate(ctx, 'hello')).toThrow(SyntaxError)
    expect(() => translate(ctx, 'hello')).toThrow(SyntaxError)
    expect(() => translate(ctx, 'greeting')).toThrow(SyntaxError)
  })
})

const ErrorCodes = {
  CODE1: 1
} as const

type ErrorCodes = (typeof ErrorCodes)[keyof typeof ErrorCodes]

describe('message compiler', () => {
  test.each([
    { scope: 'no root', en: { name: 'kazupon' }, root: undefined },
    { scope: 'local', en: { name: 'kazupon' }, root: {} },
    { scope: 'root', en: {}, root: { name: 'kazupon' } }
  ])('passes the fallback locale of a linked message to the compiler ($scope)', ({ en, root }) => {
    const messageCompiler = vi.fn<typeof compile>(compile)
    const ctx = context({
      locale: 'ja',
      fallbackLocale: 'en',
      fallbackContext: root && context({ messages: { en: root } }),
      messageCompiler,
      messages: { ja: { hi: 'hi @:name' }, en }
    })

    expect(translate(ctx, 'hi')).toEqual('hi kazupon')
    expect(messageCompiler).toHaveBeenCalledWith(
      'kazupon',
      expect.objectContaining({ locale: 'en', key: 'name' })
    )
  })

  test('passes onCacheKey to a custom message compiler', () => {
    // the built-in compiler does not use it for a string, but a custom one can key its own cache with it
    const cacheKeys: unknown[] = []
    const ctx = context({
      locale: 'en',
      messageCompiler: (message: string, compileContext: MessageCompilerContext) => {
        cacheKeys.push(compileContext.onCacheKey?.(message))
        return () => `compiled ${message}`
      },
      messages: { en: { hello: 'hello {name}' } }
    })

    expect(translate(ctx, 'hello', { name: 'kazupon' })).toEqual('compiled hello {name}')
    expect(cacheKeys).toEqual(['{"l":"en","k":"hello","s":"hello {name}"}'])
  })

  test('warn without a message compiler', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})

    const ctx = createCoreContext({
      locale: 'en',
      messages: {
        en: { hello: 'hello {name}' }
      }
    })

    // the message is returned as is, as in production
    expect(translate(ctx, 'hello', { name: 'core' })).toEqual('hello {name}')
    expect(mockWarn.mock.calls[0][0]).toEqual(
      `Cannot compile the message of 'hello' key, because no message compiler is set. ` +
        `Use 'messageCompiler' option of 'createCoreContext', or pre-compile the message. ` +
        `So translate function returns the message as is.`
    )
    // the default message too
    expect(translate(ctx, 'missing', {}, { default: 'hi {name}', missingWarn: false })).toEqual(
      'hi {name}'
    )
  })
})

describe('edge cases', () => {
  test('multi bytes key', () => {
    const ctx = context({
      locale: 'ja',
      messages: {
        ja: {
          こんにちは: 'こんにちは！'
        }
      }
    })
    expect(translate(ctx, 'こんにちは')).toEqual('こんにちは！')
  })

  test('object path key', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: {
          'side.left': 'Left'
        }
      }
    })
    expect(translate(ctx, 'side.left')).toEqual('Left')
  })

  test('computed property name', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: {
          [ErrorCodes.CODE1]: 'error code1'
        }
      }
    })
    expect(translate(ctx, ErrorCodes.CODE1)).toEqual('error code1')
  })
})

describe('fallback context', () => {
  test('root (parent context)', () => {
    const parent = context({
      locale: 'en',
      messages: {
        en: { hello: 'hello man!', hi: 'hi' }
      }
    })

    const ctx = context({
      locale: 'en',
      messages: {
        en: { hi: 'hi! @:hello' }
      }
    })
    ctx.fallbackContext = parent

    expect(translate(ctx, 'hi')).toEqual('hi! hello man!')
  })

  test('local (self context)', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: {
          apples: 'Apples',
          no_results: 'No @.lower:{0} found'
        },
        'en-variant': {
          no_results: 'No @.lower:{0} found'
        }
      }
    })

    expect(translate(ctx, 'no_results', ['apples'])).toEqual('No apples found')
    expect(translate(ctx, 'no_results', ['apples'], { locale: 'en-variant' })).toEqual(
      'No apples found'
    )
  })

  test('linked key in the local context, with its fallback locales and dots', () => {
    const root = context({
      locale: 'ja',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: { ja: {}, en: {} }
    })
    const ctx = context({
      locale: 'ja',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: {
        ja: {
          'flat.key': 'flat!',
          fallback: '@:hello',
          dots: '@:flat.key',
          dotsFallback: '@:flat.other'
        },
        en: { hello: 'hello!', 'flat.other': 'other!' }
      }
    })
    ctx.fallbackContext = root

    expect(translate(ctx, 'fallback')).toEqual('hello!')
    expect(translate(ctx, 'dots')).toEqual('flat!')
    expect(translate(ctx, 'dotsFallback')).toEqual('other!')
  })

  test('linked key in the local context first, then in the root', () => {
    const root = context({
      locale: 'ja',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: { ja: { hello: 'hello of root!', root: 'root!' }, en: {} }
    })
    const ctx = context({
      locale: 'ja',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: {
        ja: { local: '@:hello', toRoot: '@:root', hello: { sub: 'hi' }, root: { sub: 'hey' } },
        en: { hello: 'hello of local!' }
      }
    })
    ctx.fallbackContext = root

    // the fallback locale of the local context comes before the root, as the key of the call does
    expect(translate(ctx, 'local')).toEqual('hello of local!')
    expect(translate(ctx, 'toRoot')).toEqual('root!')
  })

  describe('modifiers of linked messages', () => {
    const wrap = (name: string) => (value: string) => `${name}(${value})`
    const create = (local: any, root: any) => {
      const ctx = context({
        locale: 'en',
        messages: { en: { name: 'name', ...local } },
        modifiers: { mark: wrap('local'), local: wrap('local') }
      })
      ctx.fallbackContext = context({
        locale: 'en',
        messages: { en: { title: 'title', ...root } },
        modifiers: {
          mark: wrap('root'),
          fail: () => {
            throw new Error('fail')
          }
        }
      })
      return ctx
    }

    const greet = 'hi @.mark:title'
    test.each([
      ['a text', greet],
      ['a compiled message', baseCompile(greet, { jit: true, location: false }).ast],
      ['a message function', ({ linked }: MessageContext) => `hi ${linked('title', 'mark')}`]
    ])('%s of the root uses the ones of the root', (_, greet) => {
      const ctx = create({ link: '@.mark:name / @:greet / @.mark:greet / @.mark:name' }, { greet })
      expect(translate(ctx.fallbackContext, 'greet')).toEqual('hi root(title)')
      // the modifier of a link is the one of the message that has the link
      expect(translate(ctx, 'link')).toEqual(
        'local(name) / hi root(title) / local(hi root(title)) / local(name)'
      )
    })

    test('a link of the root back to a local message', () => {
      const ctx = create(
        { link: '@:back', own: '@.mark:name' },
        { back: '@.mark:own / @:own / @.mark:title' }
      )
      expect(translate(ctx, 'link')).toEqual('root(local(name)) / local(name) / root(title)')
    })

    test('a modifier that the root does not have', () => {
      const ctx = create({ link: '@.local:name / @:text' }, { text: '@.local:title' })
      expect(translate(ctx.fallbackContext, 'text')).toEqual('title')
      expect(translate(ctx, 'link')).toEqual('local(name) / title')
    })

    test('after a modifier of the root that throws an error', () => {
      const link = ({ linked }: MessageContext) => {
        try {
          linked('text')
        } catch {}
        return linked('name', 'mark')
      }
      const ctx = create({ link }, { text: '@.fail:title' })
      expect(translate(ctx, 'link')).toEqual('local(name)')
    })
  })

  test('linked key with an empty text, in the local context and in the root', () => {
    const root = context({
      locale: 'en',
      messages: { en: { local: 'root!', root: '' } }
    })
    const ctx = context({
      locale: 'en',
      messages: { en: { local: '', toLocal: '(@:local)', toRoot: '(@:root)' } }
    })
    ctx.fallbackContext = root

    expect(translate(ctx, 'toLocal')).toEqual('()')
    expect(translate(ctx, 'toRoot')).toEqual('()')
  })

  test('warnings and missing handler of a linked key in the local context', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})
    const rootMissing = vi.fn<(context: unknown, locale: string, key: string) => void>()
    const localMissing = vi.fn<(context: unknown, locale: string, key: string) => void>()

    const root = context({
      locale: 'ja',
      fallbackLocale: 'en',
      missing: rootMissing,
      messages: { ja: { root: 'root!', 'brand.name': 'Awesome App' }, en: {} }
    })
    const ctx = context({
      locale: 'ja',
      fallbackLocale: 'en',
      missing: localMissing,
      messages: {
        ja: {
          local: '@:hello',
          toRoot: '@:root',
          dots: '@:brand.name',
          brand: { name: { short: 'App' } },
          'brand.name': 'flat'
        },
        en: { hello: 'hello!' }
      }
    })
    ctx.fallbackContext = root

    // as a context without `fallbackContext` does
    expect(translate(ctx, 'local')).toEqual('hello!')
    expect(mockWarn.mock.calls.map(([message]) => message)).toEqual([
      `Fall back to translate 'hello' key with 'en' locale.`
    ])
    expect(localMissing.mock.calls.map(([, locale, key]) => `${locale}:${key}`)).toEqual([
      'ja:hello'
    ])
    expect(rootMissing).not.toHaveBeenCalled()

    // no warnings nor missing handler of the local context, for a key that only the root has
    mockWarn.mockClear()
    localMissing.mockClear()
    expect(translate(ctx, 'toRoot')).toEqual('root!')
    expect(translate(ctx, 'dots')).toEqual('Awesome App')
    expect(mockWarn).not.toHaveBeenCalled()
    expect(localMissing).not.toHaveBeenCalled()
    expect(rootMissing).not.toHaveBeenCalled()
  })

  // the number of the warnings when only the local context warns, and when only the root warns
  test.each([
    ['local', 2, 0],
    ['localHtml', 1, 0],
    ['root', 0, 2],
    ['rootHtml', 0, 1],
    ['nope', 0, 3]
  ])(
    'warning options of a linked key in the local context and in the root: %s',
    (key, local, root) => {
      const mockWarn = vi.spyOn(shared, 'warn')
      mockWarn.mockImplementation(() => {})
      const create = (warn: boolean, messages: object) =>
        context({
          locale: 'ja',
          fallbackLocale: 'en',
          missingWarn: warn,
          fallbackWarn: warn,
          warnHtmlMessage: warn,
          messages
        })
      const countWarnings = (warn: boolean) => {
        const ctx = create(warn, {
          ja: { link: `@:${key}`, localHtml: '<i>local</i>' },
          en: { local: 'local!' }
        })
        ctx.fallbackContext = create(!warn, {
          ja: { rootHtml: '<b>root</b>' },
          en: { root: 'root!' }
        })
        mockWarn.mockClear()
        translate(ctx, 'link')
        return mockWarn.mock.calls.length
      }

      expect([countWarnings(true), countWarnings(false)]).toEqual([local, root])
    }
  )
})

describe('processor', () => {
  // VNode processor
  function normalize(values: MessageType<string | VNode>[]): MessageType<VNode>[] {
    return values.map(val =>
      shared.isString(val) || shared.isNumber(val) || shared.isBoolean(val)
        ? createTextNode(String(val))
        : val
    )
  }
  const interpolate = (val: unknown): MessageType<VNode> => val as VNode
  const processor = {
    normalize,
    interpolate,
    type: 'vnode'
  } as MessageProcessor<VNode>

  test('basic', () => {
    const ctx = context<VNode>({
      locale: 'en',
      messages: {
        en: { hi: 'hi kazupon !' }
      }
    })
    ctx.processor = processor
    expect(
      // @ts-ignore -- deep type instantiation with any context
      translate<typeof ctx, string, PickupKeys<typeof ctx.messages>, VNode>(ctx, 'hi')
    ).toEqual([{ __v_isVNode: true, children: 'hi kazupon !' }])
  })

  test('list', () => {
    const ctx = context<VNode>({
      locale: 'en',
      messages: {
        en: { hi: 'hi {0} !', nest: { foo: '' } }
      }
    })
    ctx.processor = processor
    expect(
      translate<typeof ctx, string, PickupKeys<typeof ctx.messages>, VNode>(ctx, 'hi', ['kazupon'])
    ).toEqual([
      { __v_isVNode: true, children: 'hi ' },
      { __v_isVNode: true, children: 'kazupon' },
      { __v_isVNode: true, children: ' !' }
    ])
  })

  test('named', () => {
    const ctx = context<VNode>({
      locale: 'en',
      messages: {
        en: { hi: 'hi {name} !' }
      }
    })
    ctx.processor = processor
    expect(
      translate<typeof ctx, string, PickupKeys<typeof ctx.messages>, VNode>(ctx, 'hi', {
        name: 'kazupon'
      })
    ).toEqual([
      { __v_isVNode: true, children: 'hi ' },
      { __v_isVNode: true, children: 'kazupon' },
      { __v_isVNode: true, children: ' !' }
    ])
  })

  test('linked', () => {
    const ctx = context<VNode>({
      locale: 'en',
      messages: {
        en: {
          name: 'kazupon',
          hi: 'hi @.upper:name !'
        }
      }
    })
    ctx.processor = processor
    expect(
      translate<typeof ctx, string, PickupKeys<typeof ctx.messages>, VNode>(ctx, 'hi')
    ).toEqual([
      { __v_isVNode: true, children: 'hi ' },
      { __v_isVNode: true, children: 'KAZUPON' },
      { __v_isVNode: true, children: ' !' }
    ])
  })

  test('linked with a modifier that is not found', () => {
    const ctx = context<VNode>({
      locale: 'en',
      messages: {
        en: {
          name: 'kazupon',
          hi: 'hi @.unknown:name !'
        }
      }
    })
    ctx.processor = processor
    expect(
      translate<typeof ctx, string, PickupKeys<typeof ctx.messages>, VNode>(ctx, 'hi')
    ).toEqual([
      { __v_isVNode: true, children: 'hi ' },
      { __v_isVNode: true, children: 'kazupon' },
      { __v_isVNode: true, children: ' !' }
    ])
  })

  test('plural', () => {
    const ctx = context<VNode>({
      locale: 'en',
      messages: {
        en: { apple: 'no apples | one apple | {count} apples from {name}' }
      }
    })
    ctx.processor = processor
    expect(
      translate<typeof ctx, string, PickupKeys<typeof ctx.messages>, VNode>(ctx, 'apple', 0)
    ).toEqual([{ __v_isVNode: true, children: 'no apples' }])
    expect(
      translate<typeof ctx, string, PickupKeys<typeof ctx.messages>, VNode>(ctx, 'apple', 1)
    ).toEqual([{ __v_isVNode: true, children: 'one apple' }])
    expect(
      translate<typeof ctx, string, PickupKeys<typeof ctx.messages>, VNode>(ctx, 'apple', 10)
    ).toEqual([
      { __v_isVNode: true, children: '10' },
      { __v_isVNode: true, children: ' apples from ' },
      undefined
    ])
    expect(
      translate<typeof ctx, string, PickupKeys<typeof ctx.messages>, VNode>(
        ctx,
        'apple',
        { count: 20, name: 'kazupon' },
        10
      )
    ).toEqual([
      { __v_isVNode: true, children: '20' },
      { __v_isVNode: true, children: ' apples from ' },
      { __v_isVNode: true, children: 'kazupon' }
    ])
  })

  test('keep the values for the processor with escapeParameter', () => {
    const ctx = context<VNode>({
      locale: 'en',
      escapeParameter: true,
      messages: {
        en: { hi: 'hi {name} !' }
      }
    })
    ctx.processor = processor
    // the processor interpolates VNodes by itself, as the one of `<i18n-t>` does, so they are not turned into text
    expect(
      translate<typeof ctx, string, PickupKeys<typeof ctx.messages>, VNode>(ctx, 'hi', {
        name: createTextNode('kazupon')
      })
    ).toEqual([
      { __v_isVNode: true, children: 'hi ' },
      { __v_isVNode: true, children: 'kazupon' },
      { __v_isVNode: true, children: ' !' }
    ])
  })
})

describe('AST passing', () => {
  test('simple text', () => {
    const msg = 'hi kazupon !'
    const { ast } = baseCompile(msg, { jit: true, location: false })

    const ctx = context({
      locale: 'en',
      messages: {
        en: { hi: ast }
      }
    })
    expect(translate(ctx, 'hi')).toEqual('hi kazupon !')
  })

  test('json path key', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: ast
      }
    })
    expect(translate(ctx, 'languages')).toEqual('languages')
    expect(translate(ctx, 'product')).toEqual('Product')
    expect(translate(ctx, 'product.type')).toEqual('Product type')
    expect(translate(ctx, 'product.test.type')).toEqual('Product test type')
  })
})

describe('static messages', () => {
  // optimized like the messages of a production build, the cache key keeps the compiled message
  const compileStatic = (source: string) =>
    baseCompile(source, {
      jit: true,
      location: false,
      onCacheKey: source => `static:${source}`
    }).ast

  test('are translated without a message context', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: { hi: compileStatic('hi kazupon !'), linked: compileStatic('@:hi') }
      }
    })
    expect(translate(ctx, 'hi')).toEqual('hi kazupon !')
    expect(translate(ctx, 'hi', 2)).toEqual('hi kazupon !')
    expect(translate(ctx, 'hi', { name: 'dio' })).toEqual('hi kazupon !')
    expect(translate(ctx, 'hi', ['dio'], { locale: 'en' })).toEqual('hi kazupon !')
    expect(translate(ctx, 'linked')).toEqual('hi kazupon !')
  })

  test('are passed to the processor', () => {
    const ctx = context<VNode>({
      locale: 'en',
      messages: {
        en: { hi: compileStatic('hi kazupon !') }
      }
    })
    ctx.processor = {
      normalize: (values: MessageType<string | VNode>[]) =>
        values.map(val => (shared.isString(val) ? createTextNode(val) : val)),
      interpolate: (val: unknown) => val as VNode,
      type: 'vnode'
    } as MessageProcessor<VNode>
    expect(
      // @ts-ignore -- deep type instantiation with any context
      translate<typeof ctx, string, PickupKeys<typeof ctx.messages>, VNode>(ctx, 'hi')
    ).toEqual([{ __v_isVNode: true, children: 'hi kazupon !' }])
  })

  test('are passed to postTranslation', () => {
    const ctx = context({
      locale: 'en',
      postTranslation: (str: MessageFunctionReturn<string>, key: string) => `${key}: ${str.trim()}`,
      messages: {
        en: { hi: compileStatic(' hi kazupon ! ') }
      }
    })
    expect(translate(ctx, 'hi')).toEqual('hi: hi kazupon !')
  })

  test('are sanitized with escapeParameter', () => {
    const ctx = context({
      locale: 'en',
      warnHtmlMessage: false,
      escapeParameter: true,
      messages: {
        en: { hi: compileStatic('<img src=x onerror="alert(1)">') }
      }
    })
    expect(translate(ctx, 'hi')).toEqual('<img src=x &#111;nerror="alert(1)">')
  })

  test('are empty for an empty message', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: { empty: compileStatic('') }
      }
    })
    expect(translate(ctx, 'empty')).toEqual('')
  })
})

test('locale detector', () => {
  const locale = vi.fn().mockImplementation(() => 'en')
  const ctx = context({
    locale,
    messages: {
      en: { hi: 'hi kazupon !' },
      ja: { hi: 'こんにちは　かずぽん！' }
    }
  })
  expect(translate(ctx, 'hi')).toEqual('hi kazupon !')
  expect(translate(ctx, 'hi')).toEqual('hi kazupon !')
  expect(locale).toHaveBeenCalledTimes(2)
})

test('locale detector with resolvedOnce', () => {
  const messages = {
    en: { hi: 'hi kazupon !' },
    ja: { hi: 'こんにちは　かずぽん！' }
  }
  const locale = Object.assign(
    vi.fn<() => string>(() => 'en'),
    { resolvedOnce: true }
  )
  // a context of another app or of another request, with its own detector
  const other = context({ locale: () => 'ja', messages })
  const ctx = context({ locale, messages })
  expect(translate(other, 'hi')).toEqual('こんにちは　かずぽん！')
  expect(translate(ctx, 'hi')).toEqual('hi kazupon !')
  expect(translate(ctx, 'hi')).toEqual('hi kazupon !')
  expect(locale).toHaveBeenCalledTimes(1)
})

describe('locales and keys named after Object.prototype properties', () => {
  const messages = {
    en: { hello: 'Hello', name: 'Name', keys: 'Keys', linked: 'x @:toString' }
  }
  const builtinNames = ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty']

  test.each(builtinNames)('falls back from the %s locale', locale => {
    const ctx = context({
      locale,
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages
    })
    expect(translate(ctx, 'hello')).toEqual('Hello')
    expect(translate(ctx, 'name')).toEqual('Name')
    expect(translate(ctx, 'keys')).toEqual('Keys')
    for (const key of ['toString', 'valueOf', 'defineProperty', 'prototype']) {
      expect(translate(ctx, key)).toEqual(key)
    }
  })

  test.each(builtinNames)('falls back from the %s locale given per call', locale => {
    const ctx = context({
      locale: 'en',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages
    })
    expect(translate(ctx, 'name', {}, { locale })).toEqual('Name')
    expect(translate(ctx, 'keys', {}, { locale })).toEqual('Keys')
    expect(translate(ctx, 'toString', {}, { locale })).toEqual('toString')
  })

  test.each(['__proto__', 'constructor'])(
    'does not resolve through the %s fallback locale',
    fallbackLocale => {
      const ctx = context({
        locale: 'ja',
        fallbackLocale,
        missingWarn: false,
        fallbackWarn: false,
        messages: { ja: {}, ...messages }
      })
      expect(translate(ctx, 'name')).toEqual('name')
      expect(translate(ctx, 'keys')).toEqual('keys')
      expect(translate(ctx, 'toString')).toEqual('toString')
    }
  )

  test('treats keys named after Object.prototype properties as missing', () => {
    const ctx = context({ locale: 'en', missingWarn: false, messages })
    for (const key of [
      'toString',
      'constructor',
      'valueOf',
      'hasOwnProperty',
      '__proto__',
      '__defineGetter__'
    ]) {
      expect(translate(ctx, key)).toEqual(key)
    }
    expect(translate(ctx, 'linked')).toEqual('x toString')
  })

  test('treats keys named after Object.prototype properties as missing with the key-value message resolver', () => {
    const ctx = context({
      locale: 'en',
      missingWarn: false,
      messageResolver: resolveWithKeyValue,
      messages: { en: { ...messages.en, valueOf: 'Value of' } }
    })
    for (const key of [
      'toString',
      'constructor',
      'hasOwnProperty',
      '__proto__',
      '__defineGetter__'
    ]) {
      expect(translate(ctx, key)).toEqual(key)
    }
    // an own property named after a built-in is a message
    expect(translate(ctx, 'valueOf')).toEqual('Value of')
    expect(translate(ctx, 'hello')).toEqual('Hello')
    expect(translate(ctx, 'linked')).toEqual('x toString')
  })

  test('does not use a built-in function as the plural rule', () => {
    const ctx = context({ locale: 'toString', pluralRules: { ru: () => 0 }, messages: {} })
    expect(translate(ctx, 'a | b | c', 2, { resolvedMessage: true })).toEqual('c')
  })

  test('does not read Object.prototype properties as named values', () => {
    const ctx = context({
      locale: 'en',
      messages: {
        en: {
          builtins: '[{toString}][{valueOf}][{constructor}][{__proto__}]',
          hi: 'hi {name} !'
        }
      }
    })
    expect(translate(ctx, 'builtins', { name: 'kazupon' })).toEqual('[][][][]')
    // own properties named after Object.prototype properties are named values
    expect(translate(ctx, 'builtins', { toString: 'a', valueOf: 'b', constructor: 'c' })).toEqual(
      '[a][b][c][]'
    )
    expect(translate(ctx, 'builtins', JSON.parse('{"__proto__": "d"}'))).toEqual('[][][][d]')
    // the getters of class instances are named values
    class Person {
      first = 'kazuya'
      get name(): string {
        return `${this.first} kawaguchi`
      }
    }
    expect(translate(ctx, 'hi', new Person() as any)).toEqual('hi kazuya kawaguchi !')
  })
})

describe('linked messages that loop or nest too deep', () => {
  // k0 -> k1 -> ... -> k(n-1), which is 'end'
  const chain = (n: number): Record<string, string> => {
    const messages: Record<string, string> = {}
    for (let i = 0; i < n - 1; i++) {
      messages[`k${i}`] = `@:k${i + 1}`
    }
    messages[`k${n - 1}`] = 'end'
    return messages
  }

  const mockWarnOnce = () => {
    const mock = vi.spyOn(shared, 'warnOnce')
    mock.mockImplementation(() => {})
    return mock
  }

  test('a message that links to itself', () => {
    const warnOnce = mockWarnOnce()
    const ctx = context({
      locale: 'en',
      messages: { en: { self: 'hi @:self', upper: 'hi @.upper:upper' } }
    })
    // the link back is left unresolved, as a link to a key that is not found
    expect(translate(ctx, 'self')).toEqual('hi hi self')
    expect(translate(ctx, 'upper')).toEqual('hi HI UPPER')
    expect(warnOnce.mock.calls[0][0]).toEqual(
      `Circular reference found in the linked messages: 'self' -> 'self'. ` +
        `So the linked message of 'self' key is not resolved.`
    )
  })

  test('messages that link to each other', () => {
    const warnOnce = mockWarnOnce()
    const ctx = context({
      locale: 'en',
      messages: { en: { a: 'a @:b', b: 'b @:c', c: 'c @:a' } }
    })
    expect(translate(ctx, 'a')).toEqual('a b c a b')
    expect(warnOnce.mock.calls[0][0]).toEqual(
      `Circular reference found in the linked messages: 'b' -> 'c' -> 'a' -> 'b'. ` +
        `So the linked message of 'b' key is not resolved.`
    )
  })

  test('a link to the key in a named value', () => {
    mockWarnOnce()
    const ctx = context({
      locale: 'en',
      messages: { en: { hello: 'hello', go: 'go to @:{target}' } }
    })
    expect(translate(ctx, 'go', { target: 'hello' })).toEqual('go to hello')
    expect(translate(ctx, 'go', { target: 'go' })).toEqual('go to go to go')
  })

  test('a loop through the local and the root contexts', () => {
    const warnOnce = mockWarnOnce()
    const root = context({
      locale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: { en: { b: 'root b @:a' } }
    })
    const ctx = context({
      locale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: { en: { a: 'local a @:b' } }
    })
    ctx.fallbackContext = root
    // `@:a` of the root message is resolved in the local context first, as the key of the call is
    expect(translate(ctx, 'a')).toEqual('local a root b local a b')
    expect(warnOnce.mock.calls[0][0]).toEqual(
      `Circular reference found in the linked messages: 'b' -> 'a' -> 'b'. ` +
        `So the linked message of 'b' key is not resolved.`
    )
  })

  test('a loop through two locales', () => {
    const warnOnce = mockWarnOnce()
    const ctx = context({
      locale: 'ja',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: { ja: { a: 'ja a @:b' }, en: { b: 'en b @:a' } }
    })
    expect(translate(ctx, 'a')).toEqual('ja a en b ja a b')
    expect(warnOnce.mock.calls[0][0]).toEqual(
      `Circular reference found in the linked messages: 'b' -> 'a' -> 'b'. ` +
        `So the linked message of 'b' key is not resolved.`
    )
  })

  test('the same link twice, and two links to one message, are not loops', () => {
    const warnOnce = mockWarnOnce()
    const ctx = context({
      locale: 'en',
      messages: {
        en: {
          x: 'X',
          twice: '@:x and @:x',
          top: '@:left @:right',
          left: 'left @:x',
          right: 'right @:x'
        }
      }
    })
    expect(translate(ctx, 'twice')).toEqual('X and X')
    expect(translate(ctx, 'top')).toEqual('left X right X')
    expect(warnOnce).not.toHaveBeenCalled()
  })

  test('a chain of up to 32 links', () => {
    const warnOnce = mockWarnOnce()
    // 32 links: k0 -> k1 -> ... -> k32
    expect(translate(context({ locale: 'en', messages: { en: chain(33) } }), 'k0')).toEqual('end')
    expect(warnOnce).not.toHaveBeenCalled()
    // 33 links: the last one is left unresolved
    expect(translate(context({ locale: 'en', messages: { en: chain(34) } }), 'k0')).toEqual('k33')
    expect(warnOnce.mock.calls[0][0]).toEqual(
      `The linked messages are nested deeper than 32 levels, from 'k1' key. ` +
        `So the linked message of 'k33' key is not resolved.`
    )
  })

  test('a long chain of links does not run out of the call stack', () => {
    mockWarnOnce()
    const ctx = context({ locale: 'en', messages: { en: chain(20000) } })
    expect(translate(ctx, 'k0')).toEqual('k33')
  })

  test('a loop in a message for VNodes', () => {
    mockWarnOnce()
    const normalize = (values: MessageType<string | VNode>[]): MessageType<VNode>[] =>
      values.map(val => (shared.isString(val) ? createTextNode(String(val)) : val))
    const ctx = context<VNode>({
      locale: 'en',
      messages: { en: { self: 'hi @:self', missing: 'hi @:none' } }
    })
    ctx.processor = {
      normalize,
      interpolate: (val: unknown) => val as VNode,
      type: 'vnode'
    } as MessageProcessor<VNode>
    const t = (key: string) =>
      // @ts-ignore -- deep type instantiation with any context
      translate<typeof ctx, string, PickupKeys<typeof ctx.messages>, VNode>(ctx, key)
    expect(t('missing')).toEqual([
      { __v_isVNode: true, children: 'hi ' },
      { __v_isVNode: true, children: 'none' }
    ])
    expect(t('self')).toEqual([
      { __v_isVNode: true, children: 'hi ' },
      [
        { __v_isVNode: true, children: 'hi ' },
        { __v_isVNode: true, children: 'self' }
      ]
    ])
  })
})
