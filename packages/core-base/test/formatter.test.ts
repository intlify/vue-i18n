import { createEmitter } from '@intlify/shared'

import { createCoreContext } from '../src/context'
import { clearDateTimeFormat, datetime } from '../src/datetime'
import { fallbackWithSimple } from '../src/fallbacker'
import { clearNumberFormat, number } from '../src/number'

import type { VueDevToolsEmitterEvents } from '@intlify/devtools-types'
import type { CoreInternalContext } from '../src/context'

const date = new Date(Date.UTC(2020, 0, 2))

// the formatters in the cache, whatever its form is
const listFormatters = (cache: unknown): unknown[] =>
  cache instanceof Map ? [...cache.values()].flatMap(listFormatters) : [cache]

const formatContracts = [
  {
    name: 'datetime',
    type: 'datetime format',
    resource: 'datetimeFormats',
    formatOptions: { year: 'numeric', timeZone: 'UTC' },
    overrides: { month: '2-digit' },
    otherOverrides: { month: 'long' },
    undefinedOptions: {
      format: { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' },
      texts: [
        [{ month: 'long' }, 'January 2, 2020'],
        [{ month: 'long', year: undefined }, 'January 2'],
        [{ month: 'long', day: undefined }, 'January 2020'],
        [{ year: undefined }, 'Jan 2'],
        [{ day: undefined }, 'Jan 2020'],
        [{ year: undefined, day: undefined }, 'Jan'],
        [{ 'year,day': undefined }, 'Jan 2, 2020']
      ]
    },
    format: (context: any, key: string, overrides?: Intl.DateTimeFormatOptions) =>
      overrides ? datetime(context, date, key, overrides) : datetime(context, date, key),
    formatters: (context: any) =>
      listFormatters((context as CoreInternalContext).__datetimeFormatters),
    clear: (context: any, formats: any) => clearDateTimeFormat(context, 'en-US', formats)
  },
  {
    name: 'number',
    type: 'number format',
    resource: 'numberFormats',
    formatOptions: { style: 'decimal' },
    overrides: { minimumFractionDigits: 2 },
    otherOverrides: { minimumFractionDigits: 1 },
    undefinedOptions: {
      format: {
        style: 'currency',
        currency: 'USD',
        currencyDisplay: 'code',
        minimumFractionDigits: 0
      },
      texts: [
        [{ useGrouping: false }, 'USD 1000'],
        [{ useGrouping: false, minimumFractionDigits: undefined }, 'USD 1000.00'],
        [{ useGrouping: false, currencyDisplay: undefined }, '$1000'],
        [{ minimumFractionDigits: undefined }, 'USD 1,000.00'],
        [{ currencyDisplay: undefined }, '$1,000'],
        [{ minimumFractionDigits: undefined, currencyDisplay: undefined }, '$1,000.00'],
        [{ 'minimumFractionDigits,currencyDisplay': undefined }, 'USD 1,000']
      ]
    },
    format: (context: any, key: string, overrides?: Intl.NumberFormatOptions) =>
      overrides ? number(context, 1000, key, overrides) : number(context, 1000, key),
    formatters: (context: any) =>
      listFormatters((context as CoreInternalContext).__numberFormatters),
    clear: (context: any, formats: any) => clearNumberFormat(context, 'en-US', formats)
  }
] as const

describe.each(formatContracts)('$name formatting pipeline', contract => {
  test('preserve fallback and missing event metadata', () => {
    const emitter = createEmitter<VueDevToolsEmitterEvents>()
    const onFallback = vi.fn()
    const onMissing = vi.fn()
    const missing = vi.fn()
    emitter.on('fallback', onFallback)
    emitter.on('missing', onMissing)

    const context = createCoreContext({
      locale: 'en-US',
      fallbackLocale: ['ja-JP'],
      localeFallbacker: fallbackWithSimple,
      fallbackWarn: false,
      missingWarn: false,
      missing,
      [contract.resource]: {
        'en-US': {},
        'ja-JP': { target: contract.formatOptions }
      }
    })
    // the composer of vue-i18n sets the emitter in the same way, when the devtools are enabled
    ;(context as unknown as CoreInternalContext).__v_emitter = emitter

    contract.format(context, 'target')

    expect(missing).toHaveBeenCalledWith(context, 'en-US', 'target', contract.type)
    expect(onMissing).toHaveBeenCalledWith({
      locale: 'en-US',
      key: 'target',
      type: contract.type,
      groupId: `${contract.type}:target`
    })
    expect(onFallback).toHaveBeenCalledWith({
      type: contract.type,
      key: 'target',
      from: 'en-US',
      to: 'ja-JP',
      groupId: `${contract.type}:target`
    })
  })

  test('reuse cached formatters and partition caches by overrides', () => {
    const formats = {
      'en-US': { target: contract.formatOptions }
    }
    const context = createCoreContext({
      locale: 'en-US',
      localeFallbacker: fallbackWithSimple,
      [contract.resource]: formats
    })

    contract.format(context, 'target')
    const cached = contract.formatters(context)
    expect(cached).toHaveLength(1)

    contract.format(context, 'target')
    expect(contract.formatters(context)).toHaveLength(1)
    expect(contract.formatters(context)[0]).toBe(cached[0])

    contract.format(context, 'target', contract.overrides)
    expect(contract.formatters(context)).toHaveLength(2)

    contract.format(context, 'target', contract.otherOverrides)
    expect(contract.formatters(context)).toHaveLength(3)
  })

  test('clear cached formatters for replaced resources', () => {
    const formats = {
      'en-US': { target: contract.formatOptions }
    }
    const context = createCoreContext({
      locale: 'en-US',
      localeFallbacker: fallbackWithSimple,
      [contract.resource]: formats
    })

    contract.format(context, 'target')
    contract.format(context, 'target', contract.overrides)
    expect(contract.formatters(context)).toHaveLength(2)

    contract.clear(context, formats['en-US'])
    expect(contract.formatters(context)).toHaveLength(0)
  })

  test('keep the cached formatters of formats with similar names', () => {
    const names = ['target', 'target__other', 'other__en-US__target']
    const context = createCoreContext({
      locale: 'en-US',
      localeFallbacker: fallbackWithSimple,
      [contract.resource]: {
        'en-US': Object.fromEntries(names.map(name => [name, contract.formatOptions]))
      }
    })
    for (const name of names) {
      contract.format(context, name)
      contract.format(context, name, contract.overrides)
    }
    const cached = contract.formatters(context)
    expect(cached).toHaveLength(6)

    contract.clear(context, { target: contract.formatOptions })
    const rest = contract.formatters(context)
    expect(rest).toHaveLength(4)
    // the first two were the ones of `target`
    expect(rest.every((formatter, i) => formatter === cached[i + 2])).toBe(true)
  })

  test('do not bring back the formatters that are cleared while another one is created', () => {
    const format = {
      ...contract.formatOptions,
      // an option that clears the cache when it is read to create a formatter
      get localeMatcher() {
        contract.clear(context, { target: contract.formatOptions })
        return 'lookup'
      }
    }
    const context = createCoreContext({
      locale: 'en-US',
      localeFallbacker: fallbackWithSimple,
      [contract.resource]: { 'en-US': { target: format } }
    })

    contract.format(context, 'target')
    expect(contract.formatters(context)).toHaveLength(1)

    contract.format(context, 'target', contract.overrides)
    expect(contract.formatters(context)).toHaveLength(1)
  })

  test('do not share a formatter between options that differ only in undefined', () => {
    const { format, texts } = contract.undefinedOptions
    const formatAll = (cases: readonly (readonly [any, string])[]) => {
      const context = createCoreContext({
        locale: 'en-US',
        localeFallbacker: fallbackWithSimple,
        [contract.resource]: { 'en-US': { target: format } }
      })
      return cases.map(([options]) => [
        options,
        // `Intl` separates the code of a currency with a no-break space
        String(contract.format(context, 'target', options)).replace(/\s/g, ' ')
      ])
    }

    expect(formatAll(texts)).toEqual(texts)
    expect(formatAll([...texts].reverse())).toEqual([...texts].reverse())
  })

  test('reuse and clear cached formatters for options of undefined', () => {
    const formats = { 'en-US': { target: contract.undefinedOptions.format } }
    const context = createCoreContext({
      locale: 'en-US',
      localeFallbacker: fallbackWithSimple,
      [contract.resource]: formats
    })
    const [options] = contract.undefinedOptions.texts[5]

    contract.format(context, 'target', options)
    contract.format(context, 'target', { ...options })
    expect(contract.formatters(context)).toHaveLength(1)

    contract.clear(context, formats['en-US'])
    expect(contract.formatters(context)).toHaveLength(0)
  })
})

test('a required option of undefined is an error after another call too', () => {
  const context = createCoreContext({
    locale: 'en-US',
    localeFallbacker: fallbackWithSimple,
    numberFormats: {
      'en-US': { target: { style: 'currency', currency: 'USD', currencyDisplay: 'code' } }
    }
  })

  expect(number(context, 1000, { key: 'target', currencyDisplay: undefined })).toBe('$1,000.00')
  expect(() => number(context, 1000, { key: 'target', currency: undefined })).toThrow(TypeError)
})

test.each([
  ['target__{"currencyDisplay":"code"}', { currencyDisplay: 'code' }],
  ['target__{}', { currencyDisplay: undefined }],
  ['target__{},currencyDisplay', { currencyDisplay: undefined }]
])('do not take the format %s for another format with overrides', (name, overrides) => {
  const context = createCoreContext({
    locale: 'en-US',
    localeFallbacker: fallbackWithSimple,
    numberFormats: {
      'en-US': { target: { style: 'currency', currency: 'USD' }, [name]: { style: 'percent' } }
    }
  })

  number(context, 0.5, 'target', overrides as Intl.NumberFormatOptions)
  expect(number(context, 0.5, name)).toBe('50%')
})

test('do not mix up locales and the names of formats', () => {
  // `en__US` is not a language tag, so its formatter uses the fallback locale
  const context = createCoreContext({
    locale: 'en',
    fallbackLocale: 'en',
    localeFallbacker: fallbackWithSimple,
    onWarn: vi.fn(),
    numberFormats: {
      en: { US__target: { style: 'percent' } },
      en__US: { target: { style: 'currency', currency: 'USD' } }
    }
  })

  expect(number(context, 0.5, 'US__target', 'en')).toBe('50%')
  expect(number(context, 0.5, 'target', 'en__US')).toBe('$0.50')
})
