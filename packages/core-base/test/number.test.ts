// utils
import * as shared from '@intlify/shared'
vi.mock('@intlify/shared', async () => {
  const actual = await vi.importActual<object>('@intlify/shared')
  return {
    ...actual,
    warn: vi.fn()
  }
})

// runtime/types
import { Availabilities } from '../src/intl'
vi.mock('../src/intl', async () => {
  const actual = await vi.importActual<object>('../src/intl')
  return {
    ...actual,
    Availabilities: vi.fn()
  }
})

import { compile } from '../src/compilation'
import { createCoreContext, NOT_RESOLVED, updateFallbackLocale } from '../src/context'
import { fallbackWithLocaleChain } from '../src/fallbacker'
import { number } from '../src/number'

import type { NumberFormats } from '../src/types/index'

function context(options: any = {}) {
  return createCoreContext({
    messageCompiler: compile,
    localeFallbacker: fallbackWithLocaleChain,
    ...options
  })
}

type MyNumberSchema = {
  currency: {} // loose schema
  decimal: {} // loose schema
  percent: {} // loose schema
  numeric: {} // loose schema
}

const numberFormats: NumberFormats<MyNumberSchema, 'en-US' | 'ja-JP'> = {
  // @ts-ignore NOTE: checking fallback tests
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
  // @ts-ignore NOTE: checking fallback tests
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

afterEach(() => {
  vi.clearAllMocks()
})

test('value argument only', () => {
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = true

  const ctx = context({
    locale: 'en-US',
    fallbackLocale: ['ja-JP'],
    numberFormats
  })

  expect(number(ctx, 10100)).toEqual('10,100')
})

test('key argument', () => {
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = true

  const ctx = context({
    locale: 'en-US',
    fallbackLocale: ['ja-JP'],
    numberFormats
  })

  expect(number(ctx, 10100, 'currency')).toEqual('$10,100.00')
})

test('locale argument', () => {
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = true

  const ctx = context({
    locale: 'en-US',
    fallbackLocale: ['ja-JP'],
    numberFormats
  })

  expect(number(ctx, 10100, 'currency', 'ja-JP')).toEqual('￥10,100')
})

test('with object argument', () => {
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = true

  const ctx = context({
    locale: 'en-US',
    fallbackLocale: ['ja-JP'],
    numberFormats
  })

  expect(number(ctx, 10100, { key: 'currency', locale: 'ja-JP' })).toEqual('￥10,100')
})

test('override format options with number function options', () => {
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = true

  const ctx = context({
    locale: 'en-US',
    fallbackLocale: ['ja-JP'],
    numberFormats
  })

  expect(number(ctx, 10100, 'currency', { currency: 'EUR' })).toEqual('€10,100.00')
  expect(number(ctx, 10100, 'currency', 'ja-JP', { currency: 'EUR' })).toEqual('€10,100.00')
  expect(number(ctx, 10100, { key: 'currency', locale: 'ja-JP' }, { currency: 'EUR' })).toEqual(
    '€10,100.00'
  )
  expect(number(ctx, 10100, { key: 'currency', locale: 'ja-JP', currency: 'EUR' })).toEqual(
    '€10,100.00'
  )
  expect(
    number(ctx, 123456.789, {
      style: 'currency',
      currency: 'USD',
      signDisplay: 'always'
    })
  ).toEqual('+$123,456.79')
})

test('override numbering system with number function options', () => {
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = true

  const ctx = context({
    locale: 'ar-EG',
    numberFormats: { 'ar-EG': { decimal: { style: 'decimal' } } }
  })

  expect(number(ctx, 1234)).toEqual('١٬٢٣٤')
  expect(number(ctx, 1234, { numberingSystem: 'latn' })).toEqual('1,234')
  expect(number(ctx, 1234, { key: 'decimal', numberingSystem: 'latn' })).toEqual('1,234')
})

test('fallback', () => {
  const mockWarn = vi.spyOn(shared, 'warn')
  mockWarn.mockImplementation(() => {})
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = true

  const ctx = context({
    locale: 'en-US',
    fallbackLocale: ['ja-JP'],
    missingWarn: false,
    numberFormats
  })

  expect(number(ctx, 0.99, 'percent')).toEqual('99%')
  expect(mockWarn).toHaveBeenCalledTimes(2)
  expect(mockWarn.mock.calls[0][0]).toEqual(
    `Fall back to number format 'percent' key with 'en' locale.`
  )
  expect(mockWarn.mock.calls[1][0]).toEqual(
    `Fall back to number format 'percent' key with 'ja-JP' locale.`
  )
})

test('missing warning', () => {
  const mockWarn = vi.spyOn(shared, 'warn')
  mockWarn.mockImplementation(() => {})
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = true

  const ctx = context({
    locale: 'en-US',
    fallbackLocale: ['ja-JP'],
    fallbackWarn: false,
    numberFormats
  })

  number(ctx, 1, 'unknown')
  expect(mockWarn.mock.calls.map(([message]) => message)).toEqual([
    `Not found 'unknown' key in 'en-US' locale number formats.`,
    `Not found 'unknown' key in 'en' locale number formats.`,
    `Not found 'unknown' key in 'ja-JP' locale number formats.`,
    `Not found 'unknown' key in 'ja' locale number formats.`
  ])
})

test(`context fallbackWarn 'false' option`, () => {
  const mockWarn = vi.spyOn(shared, 'warn')
  mockWarn.mockImplementation(() => {})
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = true

  const ctx = context({
    locale: 'en-US',
    fallbackLocale: ['ja-JP'],
    missingWarn: false,
    fallbackWarn: false,
    numberFormats
  })

  expect(number(ctx, 0.99, 'percent')).toEqual('99%')
  expect(mockWarn).not.toHaveBeenCalled()
})

test(`number function fallbackWarn 'false' option`, () => {
  const mockWarn = vi.spyOn(shared, 'warn')
  mockWarn.mockImplementation(() => {})
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = true

  const ctx = context({
    locale: 'en-US',
    fallbackLocale: ['ja-JP'],
    missingWarn: false,
    numberFormats
  })

  expect(number(ctx, 0.99, { key: 'percent', fallbackWarn: false })).toEqual('99%')
  expect(mockWarn).not.toHaveBeenCalled()
})

test(`number function missingWarn 'false' option`, () => {
  const mockWarn = vi.spyOn(shared, 'warn')
  mockWarn.mockImplementation(() => {})
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = true

  const ctx = context({
    locale: 'en-US',
    fallbackLocale: ['ja-JP'],
    fallbackWarn: false,
    numberFormats
  })

  expect(number(ctx, 1, { key: 'unknown', missingWarn: false })).toEqual('unknown')
  expect(mockWarn).not.toHaveBeenCalled()
})

describe('context unresolving option', () => {
  test('not specify fallbackLocales', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})
    const mockAvailabilities = Availabilities
    mockAvailabilities.numberFormat = true

    const ctx = context({
      locale: 'en-US',
      missingWarn: false,
      fallbackWarn: false,
      unresolving: true,
      numberFormats
    })

    expect(number(ctx, 0.99, 'percent')).toEqual(NOT_RESOLVED)
    expect(mockWarn).not.toHaveBeenCalled()
  })

  test('not found key in fallbackLocales', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})
    const mockAvailabilities = Availabilities
    mockAvailabilities.numberFormat = true

    const ctx = context({
      locale: 'en-US',
      fallbackLocale: ['ja-JP'],
      missingWarn: false,
      fallbackWarn: false,
      unresolving: true,
      numberFormats
    })

    expect(number(ctx, 123456789, 'custom')).toEqual(NOT_RESOLVED)
    expect(mockWarn).not.toHaveBeenCalled()
  })
})

test('part', () => {
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = true

  const ctx = context({
    locale: 'en-US',
    numberFormats
  })

  expect(number(ctx, 10100, { key: 'currency', locale: 'ja-JP', part: true })).toEqual([
    { type: 'currency', value: '￥' },
    { type: 'integer', value: '10' },
    { type: 'group', value: ',' },
    { type: 'integer', value: '100' }
  ])
})

test('part without key', () => {
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = true

  const ctx = context({
    locale: 'en-US',
    numberFormats
  })

  expect(number(ctx, 1000, { useGrouping: true, part: true })).toEqual([
    { type: 'integer', value: '1' },
    { type: 'group', value: ',' },
    { type: 'integer', value: '000' }
  ])
})

test('not available Intl API', () => {
  const mockWarn = vi.spyOn(shared, 'warn')
  mockWarn.mockImplementation(() => {})
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = false

  const ctx = context({
    locale: 'en-US',
    fallbackLocale: ['ja-JP'],
    numberFormats
  })

  expect(number(ctx, 100, 'currency')).toEqual('')
  expect(mockWarn.mock.calls[0][0]).toEqual(
    `Cannot format a number value due to not supported Intl.NumberFormat.`
  )
})

describe('error', () => {
  test('invalid argument returns empty string with warning', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})
    const mockAvailabilities = Availabilities
    mockAvailabilities.numberFormat = true
    const ctx = context({
      locale: 'en-US',
      numberFormats
    })
    // Should not throw, returns empty string instead
    expect(number(ctx, '111' as any)).toBe('')
    expect(number(ctx, undefined as any)).toBe('')
    expect(number(ctx, null as any)).toBe('')
    expect(mockWarn).toHaveBeenCalled()
  })

  test('locale with ! suffix should not break number formatting', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})
    const mockAvailabilities = Availabilities
    mockAvailabilities.numberFormat = true
    const ctx = context({
      locale: 'en-US!',
      numberFormats
    })
    // Should not throw RangeError for locale with ! suffix
    expect(() => number(ctx, 1000)).not.toThrow()
    // and should not fall back to another locale with a warning
    expect(mockWarn).not.toHaveBeenCalled()
  })
})

test('locale named after an Object.prototype property', () => {
  const mockAvailabilities = Availabilities
  mockAvailabilities.numberFormat = true

  const ctx = context({
    locale: 'constructor',
    fallbackLocale: 'en-US',
    missingWarn: false,
    fallbackWarn: false,
    numberFormats
  })
  // `Object.prototype` is a plain object, but not a format of the `constructor` locale
  expect(number(ctx, 0.5, 'prototype')).toEqual('prototype')
  expect(number(ctx, 0.5, 'currency')).toEqual(
    number(context({ locale: 'en-US', numberFormats }), 0.5, 'currency')
  )
})

describe('locale that is not a language tag', () => {
  test('falls back to the first language tag in the locale chain', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})
    const mockAvailabilities = Availabilities
    mockAvailabilities.numberFormat = true

    const ctx = context({
      locale: 'ja_JP',
      fallbackLocale: 'en-US',
      numberFormats: { ja_JP: numberFormats['ja-JP'] }
    })
    // `Intl.NumberFormat` throws a RangeError for `ja_JP`
    expect(number(ctx, 1234.5)).toEqual(new Intl.NumberFormat('en-US').format(1234.5))
    expect(number(ctx, 1234, 'currency')).toEqual(
      new Intl.NumberFormat('en-US', numberFormats['ja-JP'].currency).format(1234)
    )
    expect(mockWarn).toHaveBeenCalledWith(
      `Fall back to 'en-US' locale for number formatting with 'ja_JP' locale: it is not a BCP 47 language tag`
    )
  })

  test('falls back to the default locale without a language tag in the locale chain', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})
    const mockAvailabilities = Availabilities
    mockAvailabilities.numberFormat = true

    const ctx = context({ locale: 'ja_JP' })
    expect(number(ctx, 1234.5)).toEqual(new Intl.NumberFormat('en-US').format(1234.5))
  })

  test('uses the new locale chain after updateFallbackLocale()', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})
    const mockAvailabilities = Availabilities
    mockAvailabilities.numberFormat = true

    const ctx = context({
      locale: 'ja_JP',
      fallbackLocale: 'en-US',
      numberFormats: { ja_JP: numberFormats['ja-JP'] }
    })
    expect(number(ctx, 1234, 'currency')).toEqual(
      new Intl.NumberFormat('en-US', numberFormats['ja-JP'].currency).format(1234)
    )
    ctx.fallbackLocale = 'de-DE'
    updateFallbackLocale(ctx, 'ja_JP', 'de-DE')
    expect(number(ctx, 1234, 'currency')).toEqual(
      new Intl.NumberFormat('de-DE', numberFormats['ja-JP'].currency).format(1234)
    )
  })

  test('throws an error of the options', () => {
    const mockAvailabilities = Availabilities
    mockAvailabilities.numberFormat = true

    const ctx = context({ locale: 'en-US' })
    expect(() => number(ctx, 1, { style: 'currency' })).toThrow(TypeError)
  })
})

describe('bigint', () => {
  // `Number(value)` is 12345678901234567000 in a string
  const value = 12345678901234567890n

  beforeEach(() => {
    const mockAvailabilities = Availabilities
    mockAvailabilities.numberFormat = true
  })

  test('value only', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})
    const ctx = context({ locale: 'en-US', numberFormats })

    expect(number(ctx, value)).toEqual('12,345,678,901,234,567,890')
    expect(number(ctx, -value)).toEqual('-12,345,678,901,234,567,890')
    expect(number(ctx, 0n)).toEqual('0')
    expect(mockWarn).not.toHaveBeenCalled()
  })

  test('named format, locale and overrides', () => {
    const ctx = context({ locale: 'en-US', numberFormats })

    expect(number(ctx, value, 'currency')).toEqual('$12,345,678,901,234,567,890.00')
    expect(number(ctx, value, 'currency', 'ja-JP')).toEqual('￥12,345,678,901,234,567,890')
    expect(number(ctx, value, 'currency', { useGrouping: false })).toEqual(
      '$12345678901234567890.00'
    )
    expect(number(ctx, value, 'currency', 'ja-JP', { useGrouping: false })).toEqual(
      '￥12345678901234567890'
    )
    expect(number(ctx, value, { useGrouping: false })).toEqual('12345678901234567890')
  })

  test('part', () => {
    const ctx = context({ locale: 'en-US', numberFormats })

    expect(number(ctx, value, { part: true, useGrouping: false })).toEqual([
      { type: 'integer', value: '12345678901234567890' }
    ])
    expect(number(ctx, value, { key: 'currency', part: true, useGrouping: false })).toEqual([
      { type: 'currency', value: '$' },
      { type: 'integer', value: '12345678901234567890' },
      { type: 'decimal', value: '.' },
      { type: 'fraction', value: '00' }
    ])
  })

  test('strings, NaN and Infinity are still invalid', () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    mockWarn.mockImplementation(() => {})
    const ctx = context({ locale: 'en-US', numberFormats })

    for (const invalid of ['12345678901234567890', NaN, Infinity, -Infinity]) {
      mockWarn.mockClear()
      expect(number(ctx, invalid as any)).toBe('')
      expect(mockWarn).toHaveBeenCalledTimes(1)
      expect(mockWarn.mock.calls[0][0]).toEqual(
        `Invalid argument for number formatting: expected a number or bigint but received '${invalid}'.`
      )
    }
  })
})
