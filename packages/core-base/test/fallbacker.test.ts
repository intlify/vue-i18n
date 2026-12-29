import {
  createCoreContext as context,
  CoreContext,
  CoreInternalContext,
  updateFallbackLocale
} from '../src/context'
import {
  fallbackWithLocaleChain,
  fallbackWithSimple,
  resolveLocale
} from '../src/fallbacker'
import { errorMessages, CoreErrorCodes } from '../src/errors'
import { LocaleDetector } from '@intlify/core-base'

describe('fallbackWithSimple', () => {
  let ctx: CoreContext<string>
  beforeEach(() => {
    ctx = context({})
  })

  describe('none', () => {
    test('en', () => {
      expect(fallbackWithSimple(ctx, false, 'en')).toEqual(['en'])
    })
  })

  describe('string locale: "en"', () => {
    test('en', () => {
      expect(fallbackWithSimple(ctx, 'en', 'en')).toEqual(['en'])
    })

    test('ja', () => {
      expect(fallbackWithSimple(ctx, 'en', 'ja')).toEqual(['ja', 'en'])
    })
  })

  describe('array locales: ["en"]', () => {
    test('en', () => {
      expect(fallbackWithSimple(ctx, ['en'], 'en')).toEqual(['en'])
    })

    test('ja', () => {
      expect(fallbackWithSimple(ctx, ['en'], 'ja')).toEqual(['ja', 'en'])
    })
  })

  describe('object locales: { en: [], ja: [] }', () => {
    test('en', () => {
      expect(fallbackWithSimple(ctx, { en: [], ja: [] }, 'en')).toEqual([
        'en',
        'ja'
      ])
    })

    test('ca', () => {
      expect(fallbackWithSimple(ctx, { en: [], ja: [] }, 'ca')).toEqual([
        'ca',
        'en',
        'ja'
      ])
    })
  })

  describe('object locales with default key', () => {
    test('omits the default key from the chain', () => {
      expect(
        fallbackWithSimple(ctx, { en: [], ja: [], default: ['en'] }, 'ca')
      ).toEqual(['ca', 'en', 'ja'])
    })
  })
})

describe('fallbackWithLocaleChain', () => {
  let ctx: CoreContext<string>
  beforeEach(() => {
    ctx = context({})
  })

  describe('none', () => {
    test('en', () => {
      expect(fallbackWithLocaleChain(ctx, false, 'en')).toEqual(['en'])
    })

    test('en-GB', () => {
      expect(fallbackWithLocaleChain(ctx, false, 'en-GB')).toEqual([
        'en-GB',
        'en'
      ])
    })

    test('en-GB!', () => {
      expect(fallbackWithLocaleChain(ctx, false, 'en-GB!')).toEqual(['en-GB'])
    })

    test('de-DE-bavarian', () => {
      expect(fallbackWithLocaleChain(ctx, false, 'de-DE-bavarian')).toEqual([
        'de-DE-bavarian',
        'de-DE',
        'de'
      ])
    })
  })

  describe(`simple: 'en'`, () => {
    test('empty string', () => {
      expect(fallbackWithLocaleChain(ctx, 'en', '')).toEqual(['en'])
    })

    test('en', () => {
      expect(fallbackWithLocaleChain(ctx, 'en', 'en')).toEqual(['en'])
    })

    test('ja', () => {
      expect(fallbackWithLocaleChain(ctx, 'en', 'ja')).toEqual(['ja', 'en'])
    })

    test('en-GB', () => {
      expect(fallbackWithLocaleChain(ctx, 'en', 'en-GB')).toEqual([
        'en-GB',
        'en'
      ])
    })

    test('en-GB!', () => {
      expect(fallbackWithLocaleChain(ctx, 'en', 'en-GB!')).toEqual([
        'en-GB',
        'en'
      ])
    })

    test('de-DE-bavarian', () => {
      expect(fallbackWithLocaleChain(ctx, 'en', 'de-DE-bavarian')).toEqual([
        'de-DE-bavarian',
        'de-DE',
        'de',
        'en'
      ])
    })

    test('de', () => {
      expect(fallbackWithLocaleChain(ctx, 'en', 'de')).toEqual(['de', 'en'])
    })

    test('de-CH', () => {
      expect(fallbackWithLocaleChain(ctx, 'en', 'de-CH')).toEqual([
        'de-CH',
        'de',
        'en'
      ])
    })
  })

  describe(`array: ['en', 'ja']`, () => {
    test('en', () => {
      expect(fallbackWithLocaleChain(ctx, ['en', 'ja'], 'en')).toEqual([
        'en',
        'ja'
      ])
    })

    test('en-GB', () => {
      expect(fallbackWithLocaleChain(ctx, ['en', 'ja'], 'en-GB')).toEqual([
        'en-GB',
        'en',
        'ja'
      ])
    })

    test('en-GB!', () => {
      expect(fallbackWithLocaleChain(ctx, ['en', 'ja'], 'en-GB!')).toEqual([
        'en-GB',
        'en',
        'ja'
      ])
    })

    test('de-DE-bavarian', () => {
      expect(
        fallbackWithLocaleChain(ctx, ['en', 'ja'], 'de-DE-bavarian')
      ).toEqual(['de-DE-bavarian', 'de-DE', 'de', 'en', 'ja'])
    })

    test('de', () => {
      expect(fallbackWithLocaleChain(ctx, ['en', 'ja'], 'de')).toEqual([
        'de',
        'en',
        'ja'
      ])
    })

    test('de-CH', () => {
      expect(fallbackWithLocaleChain(ctx, ['en', 'ja'], 'de-CH')).toEqual([
        'de-CH',
        'de',
        'en',
        'ja'
      ])
    })
  })

  describe('complex', () => {
    const fallbackLocale = {
      'de-CH': ['fr', 'it'],
      'zh-Hant': ['zh-Hans'],
      'es-CL': ['es-AR'],
      es: ['en-GB'],
      pt: ['es-AR'],
      default: ['en', 'da']
    }

    test('de-CH', () => {
      expect(fallbackWithLocaleChain(ctx, fallbackLocale, 'de-CH')).toEqual([
        'de-CH',
        'fr',
        'it',
        'en',
        'da'
      ])
    })

    test('de-CH!', () => {
      expect(fallbackWithLocaleChain(ctx, fallbackLocale, 'de-CH!')).toEqual([
        'de-CH',
        'fr',
        'it',
        'en',
        'da'
      ])
    })

    test('de-DE-bavarian', () => {
      expect(
        fallbackWithLocaleChain(ctx, fallbackLocale, 'de-DE-bavarian')
      ).toEqual(['de-DE-bavarian', 'de-DE', 'de', 'en', 'da'])
    })

    test('de', () => {
      expect(fallbackWithLocaleChain(ctx, fallbackLocale, 'de')).toEqual([
        'de',
        'en',
        'da'
      ])
    })

    test('zh-Hant', () => {
      expect(fallbackWithLocaleChain(ctx, fallbackLocale, 'zh-Hant')).toEqual([
        'zh-Hant',
        'zh-Hans',
        'zh',
        'en',
        'da'
      ])
    })

    test('es-SP', () => {
      expect(fallbackWithLocaleChain(ctx, fallbackLocale, 'es-SP')).toEqual([
        'es-SP',
        'es',
        'en-GB',
        'en',
        'da'
      ])
    })

    test('es-SP!', () => {
      expect(fallbackWithLocaleChain(ctx, fallbackLocale, 'es-SP!')).toEqual([
        'es-SP',
        'en',
        'da'
      ])
    })

    test('fr', () => {
      expect(fallbackWithLocaleChain(ctx, fallbackLocale, 'fr')).toEqual([
        'fr',
        'en',
        'da'
      ])
    })

    test('pt-BR', () => {
      expect(fallbackWithLocaleChain(ctx, fallbackLocale, 'pt-BR')).toEqual([
        'pt-BR',
        'pt',
        'es-AR',
        'es',
        'en-GB',
        'en',
        'da'
      ])
    })

    test('es-CL', () => {
      expect(fallbackWithLocaleChain(ctx, fallbackLocale, 'es-CL')).toEqual([
        'es-CL',
        'es-AR',
        'es',
        'en-GB',
        'en',
        'da'
      ])
    })
  })

  describe('locales with "!"', () => {
    test('skips duplicate locales', () => {
      expect(fallbackWithLocaleChain(ctx, 'en-US!', 'en-US!')).toEqual([
        'en-US'
      ])
      expect(fallbackWithLocaleChain(ctx, ['en-US!', 'ja'], 'en-US')).toEqual([
        'en-US',
        'en',
        'ja'
      ])
    })

    test('skips empty locales', () => {
      expect(fallbackWithLocaleChain(ctx, '!', 'en')).toEqual(['en'])
      expect(fallbackWithLocaleChain(ctx, 'en', '!')).toEqual(['en'])
      expect(fallbackWithLocaleChain(ctx, false, '!')).toEqual([])
    })

    test('stops at a circular fallback', () => {
      const fallback = {
        'en-US': ['en-GB!'],
        'en-GB': ['en-US!'],
        default: ['ja']
      }
      expect(fallbackWithLocaleChain(ctx, fallback, 'en-US')).toEqual([
        'en-US',
        'en-GB',
        'ja'
      ])
    })

    test('continues after a self-reference', () => {
      const fallback = { 'en-US': ['en-US!', 'fr'], default: ['ja'] }
      expect(fallbackWithLocaleChain(ctx, fallback, 'en-US')).toEqual([
        'en-US',
        'fr',
        'ja'
      ])
    })
  })

  describe('cache invalidation', () => {
    test('recomputes the chain when the fallback locale changes (#2562)', () => {
      expect(fallbackWithLocaleChain(ctx, 'en', 'ja')).toEqual(['ja', 'en'])
      expect(fallbackWithLocaleChain(ctx, 'ja', 'ja')).toEqual(['ja'])
    })

    test('recomputes the chain for different fallback objects with the same start locale (#2562)', () => {
      expect(
        fallbackWithLocaleChain(ctx, { sl: ['en'], default: ['en'] }, 'sl')
      ).toEqual(['sl', 'en'])

      expect(
        fallbackWithLocaleChain(
          ctx,
          { sl: ['de', 'hr'], default: ['de'] },
          'sl'
        )
      ).toEqual(['sl', 'de', 'hr'])
    })

    test('recomputes the chain when the fallback is mutated in place and invalidated', () => {
      const fallback: Record<string, string[]> = {
        sl: ['en'],
        default: ['en']
      }
      expect(fallbackWithLocaleChain(ctx, fallback, 'sl')).toEqual(['sl', 'en'])

      fallback.sl = ['de']
      updateFallbackLocale(ctx, 'sl', fallback)

      expect(fallbackWithLocaleChain(ctx, fallback, 'sl')).toEqual([
        'sl',
        'de',
        'en'
      ])
    })

    test('keeps cache hit when the same fallback is used again (#2562)', () => {
      const fallback = ['en', 'ja']
      const chain = fallbackWithLocaleChain(ctx, fallback, 'fr')
      expect(chain).toEqual(['fr', 'en', 'ja'])
      expect(fallbackWithLocaleChain(ctx, fallback, 'fr')).toBe(chain)
    })

    test('does not accumulate entries for distinct object fallbacks (#2620)', () => {
      for (let i = 0; i < 1000; i++) {
        fallbackWithLocaleChain(ctx, { ja: ['en'], default: [`fb-${i}`] }, 'ja')
      }
      const internal = ctx as unknown as CoreInternalContext
      expect(internal.__localeChainCache?.size ?? 0).toBe(0)
    })

    test('keeps chains for two fallbacks used in alternation', () => {
      const rootFallback = ['en']
      const localFallback = ['ja']
      const a = fallbackWithLocaleChain(ctx, rootFallback, 'fr')
      const b = fallbackWithLocaleChain(ctx, localFallback, 'fr')

      expect(fallbackWithLocaleChain(ctx, rootFallback, 'fr')).toBe(a)
      expect(fallbackWithLocaleChain(ctx, localFallback, 'fr')).toBe(b)
      expect(a).not.toBe(b)
    })

    test('updateFallbackLocale() also invalidates the root context', () => {
      const root: CoreContext<string> = context({})
      const local: CoreContext<string> = context({})
      local.fallbackContext = root
      const fallback: Record<string, string[]> = { sl: ['en'], default: ['en'] }
      expect(fallbackWithLocaleChain(root, fallback, 'sl')).toEqual([
        'sl',
        'en'
      ])

      fallback.sl = ['de']
      updateFallbackLocale(local, 'sl', fallback)

      expect(fallbackWithLocaleChain(root, fallback, 'sl')).toEqual([
        'sl',
        'de',
        'en'
      ])
    })
  })

  describe('long locales', () => {
    // a well-formed language tag with private use subtags: `en-x-a-a-...`,
    // with `count` subtags
    const longLocale = (count: number) =>
      ['en', 'x', ...Array.from({ length: count - 2 }, () => 'a')].join('-')
    // the parts of a locale from `count` subtags down to the first one
    const parts = (locale: string, count: number) =>
      Array.from({ length: count }, (_, i) =>
        locale
          .split('-')
          .slice(0, count - i)
          .join('-')
      )

    test('goes through the parts of a locale up to 32 subtags', () => {
      const locale = longLocale(4000)
      const chain = fallbackWithLocaleChain(ctx, 'ja', locale)
      expect(chain).toEqual([locale, ...parts(locale, 32), 'ja'])
    })

    test('goes through the parts of a locale up to 256 characters', () => {
      // `en-x-` and 40 subtags of 8 characters: 364 characters
      const locale = [
        'en',
        'x',
        ...Array.from({ length: 40 }, () => 'abcdefgh')
      ].join('-')
      const chain = fallbackWithLocaleChain(ctx, false, locale)
      // the longest part within 256 characters has 30 subtags
      // (2 + 2 + 28 * 9 = 256 characters)
      expect(chain).toEqual([locale, ...parts(locale, 30)])
    })

    test('keeps the chain of a locale of 32 subtags', () => {
      const locale = longLocale(32)
      expect(fallbackWithLocaleChain(ctx, false, locale)).toEqual(
        parts(locale, 32)
      )
    })

    test('goes through the region and the language of a valid tag over 32 subtags', () => {
      // a tag with every key of the Unicode locale extension: 34 subtags, 146 characters
      const locale =
        'en-US-u-ca-gregory-co-standard-cu-usd-fw-sun-hc-h23-kn-ks-level1-lb-strict-lw-normal-ms-metric-nu-latn-rg-uszzzz-sd-usca-ss-none-tz-uslax-va-posix'
      const chain = fallbackWithLocaleChain(ctx, 'ja', locale)
      expect(chain).toEqual([locale, ...parts(locale, 32), 'ja'])
      expect(chain.slice(-3)).toEqual(['en-US', 'en', 'ja'])
    })

    test('keeps the stop of the implicit fallback and the fallback locales of a long locale', () => {
      const locale = longLocale(100)
      expect(fallbackWithLocaleChain(ctx, ['ja'], `${locale}!`)).toEqual([
        locale,
        'ja'
      ])
      expect(
        fallbackWithLocaleChain(
          ctx,
          { [locale]: ['fr'], default: ['ja'] },
          locale
        )
      ).toEqual([locale, 'fr', 'ja'])
    })

    test('does not keep the chain of a locale over the limits', () => {
      const internal = ctx as unknown as CoreInternalContext
      for (const locale of [longLocale(33), `en-${'a'.repeat(254)}`]) {
        const chain = fallbackWithLocaleChain(ctx, false, locale)
        expect(fallbackWithLocaleChain(ctx, false, locale)).not.toBe(chain)
        expect(fallbackWithLocaleChain(ctx, false, locale)).toEqual(chain)
        expect(internal.__localeChainCache?.get(false)?.has(locale)).toBe(false)
      }
      const locale = longLocale(32)
      const chain = fallbackWithLocaleChain(ctx, false, locale)
      expect(fallbackWithLocaleChain(ctx, false, locale)).toBe(chain)
    })

    test('keeps the chains of up to 1000 start locales for a fallback', () => {
      for (let i = 0; i < 1100; i++) {
        fallbackWithLocaleChain(ctx, 'en', `en-x-u${i}`)
      }
      const chains = (
        ctx as unknown as CoreInternalContext
      ).__localeChainCache?.get('en')
      expect(chains?.size).toBe(1000)
      // the oldest ones are dropped
      expect(chains?.has('en-x-u99')).toBe(false)
      expect(chains?.has('en-x-u100')).toBe(true)
      expect(chains?.has('en-x-u1099')).toBe(true)
    })
  })
})

describe('resolveLocale', () => {
  test('string', () => {
    expect(resolveLocale('en')).toEqual('en')
  })

  test('function return promise value', () => {
    expect(() => resolveLocale(() => Promise.resolve('en'))).toThrowError(
      errorMessages[CoreErrorCodes.NOT_SUPPORT_LOCALE_PROMISE_VALUE]
    )
  })

  test('function return string', () => {
    const fn = vi.fn(() => 'en')
    expect(resolveLocale(fn)).toEqual('en')
    expect(resolveLocale(fn)).toEqual('en')
  })

  test('function with resolvedOnce is called once', () => {
    const fn = Object.assign(
      vi.fn<() => string>(() => 'en'),
      { resolvedOnce: true }
    )
    expect(resolveLocale(fn)).toEqual('en')
    expect(resolveLocale(fn)).toEqual('en')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  test('each function with resolvedOnce resolves its own locale', () => {
    const plain = vi.fn<() => string>(() => 'ja')
    const once = Object.assign(
      vi.fn<() => string>(() => 'en'),
      { resolvedOnce: true }
    )
    const other = Object.assign(
      vi.fn<() => string>(() => 'fr'),
      { resolvedOnce: true }
    )
    // the locale of a function without resolvedOnce is not used for the others
    expect(resolveLocale(plain)).toEqual('ja')
    expect(resolveLocale(once)).toEqual('en')
    expect(resolveLocale(other)).toEqual('fr')
    expect(resolveLocale(once)).toEqual('en')
    expect(resolveLocale(other)).toEqual('fr')
    expect(once).toHaveBeenCalledTimes(1)
    expect(other).toHaveBeenCalledTimes(1)
  })

  test('async function', () => {
    expect(() => resolveLocale(async () => Promise.resolve('en'))).toThrowError(
      errorMessages[CoreErrorCodes.NOT_SUPPORT_LOCALE_ASYNC_FUNCTION]
    )
  })

  test('other type value', () => {
    const fn = 1 as unknown as LocaleDetector
    expect(() => resolveLocale(fn)).toThrowError(
      errorMessages[CoreErrorCodes.NOT_SUPPORT_LOCALE_TYPE]
    )
  })
})
