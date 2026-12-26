import type { ComponentCustomProperties } from 'vue'

test('$n accepts a number and a bigint', () => {
  const { $n } = {} as ComponentCustomProperties
  const check = () => {
    expectTypeOf($n(1)).toEqualTypeOf<string>()
    expectTypeOf($n(1n)).toEqualTypeOf<string>()
    expectTypeOf($n(1n, 'currency')).toEqualTypeOf<string>()
    expectTypeOf($n(1n, 'currency', 'en-US')).toEqualTypeOf<string>()
    expectTypeOf(
      $n(1n, 'currency', { useGrouping: false })
    ).toEqualTypeOf<string>()
    expectTypeOf(
      $n(1n, 'currency', 'en-US', { useGrouping: false })
    ).toEqualTypeOf<string>()
    // the options overloads return the same type as for a number
    const options = { key: 'currency', part: true } as const
    expectTypeOf($n(1n, options)).toEqualTypeOf($n(1, options))
    // @ts-expect-error -- a numeric string is not supported
    $n('1')
  }
  expectTypeOf(check).toBeFunction()
})
