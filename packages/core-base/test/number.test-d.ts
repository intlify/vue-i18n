import { createCoreContext, number } from '../src'

test('number type check', () => {
  const ctx = createCoreContext({
    locale: 'en-US',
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

  expectTypeOf(number(ctx, 10100)).toEqualTypeOf<
    string | number | Intl.NumberFormatPart[]
  >()
  expectTypeOf(
    number(ctx, 10100, { locale: 'en-US', key: 'currency' })
  ).toEqualTypeOf<string | number | Intl.NumberFormatPart[]>()
  expectTypeOf(number(ctx, 10100, { key: 'currency' }, 'en-US')).toEqualTypeOf<
    string | number | Intl.NumberFormatPart[]
  >()
  expectTypeOf(
    number(ctx, 10100, { locale: 'en-US', key: 'currency' }, { unit: '' })
  ).toEqualTypeOf<string | number | Intl.NumberFormatPart[]>()
  expectTypeOf(
    number(ctx, 10100, { key: 'currency' }, 'en-US', { unit: '' })
  ).toEqualTypeOf<string | number | Intl.NumberFormatPart[]>()

  // bigint
  expectTypeOf(number(ctx, 10100n)).toEqualTypeOf<
    string | number | Intl.NumberFormatPart[]
  >()
  expectTypeOf(number(ctx, 10100n, 'currency')).toEqualTypeOf<
    string | number | Intl.NumberFormatPart[]
  >()
  expectTypeOf(number(ctx, 10100n, { key: 'currency' }, 'en-US')).toEqualTypeOf<
    string | number | Intl.NumberFormatPart[]
  >()
  expectTypeOf(number(ctx, 10100n, 'currency', { unit: '' })).toEqualTypeOf<
    string | number | Intl.NumberFormatPart[]
  >()
  expectTypeOf(
    number(ctx, 10100n, 'currency', 'en-US', { unit: '' })
  ).toEqualTypeOf<string | number | Intl.NumberFormatPart[]>()

  // @ts-expect-error -- a numeric string is not supported
  number(ctx, '10100')
})
