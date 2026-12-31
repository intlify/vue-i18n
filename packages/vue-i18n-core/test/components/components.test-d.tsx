import 'vue/jsx'
import { DatetimeFormat, NumberFormat, Translation } from '../../src/components'

test('components type check', () => {
  // @ts-expect-error missing keypath
  expectTypeOf(<Translation />).toEqualTypeOf<JSX.Element>()
  // @ts-expect-error invalid props
  expectTypeOf(<Translation keypath={1} />).toEqualTypeOf<JSX.Element>()

  expectTypeOf(
    <Translation tag="span" keypath={'foo.bar'} />
  ).toEqualTypeOf<JSX.Element>()
  expectTypeOf(
    <NumberFormat format={'foo.bar'} value={1000} />
  ).toEqualTypeOf<JSX.Element>()
  expectTypeOf(
    <NumberFormat format={'foo.bar'} value={1000n} />
  ).toEqualTypeOf<JSX.Element>()
  expectTypeOf(
    <DatetimeFormat format={'foo.bar'} value={new Date().getTime()} />
  ).toEqualTypeOf<JSX.Element>()

  expectTypeOf(
    <NumberFormat format={{ key: 'currency', currency: 'EUR' }} value={1000} />
  ).toEqualTypeOf<JSX.Element>()
  expectTypeOf(
    <DatetimeFormat
      format={{ key: 'long', era: 'narrow' }}
      value={new Date()}
    />
  ).toEqualTypeOf<JSX.Element>()

  expectTypeOf(
    // @ts-expect-error the number format key must be a string
    <NumberFormat format={{ key: 1, currency: 'EUR' }} value={1000} />
  )
  expectTypeOf(
    // @ts-expect-error the datetime format key must be a string
    <DatetimeFormat format={{ key: 1, era: 'narrow' }} value={new Date()} />
  )
})
