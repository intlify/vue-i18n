// oxlint-disable-next-line typescript-eslint/triple-slash-reference
/// <reference path="../src/vue.d.ts" />

import type {
  ComponentCustomOptions as VueComponentCustomOptions,
  ComponentCustomProperties as VueComponentCustomProperties
} from 'vue'
import type {
  ComponentCustomOptions as VueI18nComponentCustomOptions,
  ComponentCustomProperties as VueI18nComponentCustomProperties
} from '../src/vue'

test('augments Vue components with the canonical injection types', () => {
  expectTypeOf<
    Exclude<keyof VueI18nComponentCustomOptions, keyof VueComponentCustomOptions>
  >().toEqualTypeOf<never>()
  expectTypeOf<
    Exclude<keyof VueI18nComponentCustomProperties, keyof VueComponentCustomProperties>
  >().toEqualTypeOf<never>()
  expectTypeOf<VueComponentCustomProperties['$i18n']>().toEqualTypeOf<
    VueI18nComponentCustomProperties['$i18n']
  >()
})

test('$n accepts a number and a bigint', () => {
  const { $n } = {} as VueI18nComponentCustomProperties
  const check = () => {
    expectTypeOf($n(1)).toEqualTypeOf<string>()
    expectTypeOf($n(1n)).toEqualTypeOf<string>()
    expectTypeOf($n(1n, 'currency')).toEqualTypeOf<string>()
    expectTypeOf($n(1n, 'currency', 'en-US')).toEqualTypeOf<string>()
    // the options overloads return the same type as for a number
    const options = { key: 'currency', part: true } as const
    expectTypeOf($n(1n, options)).toEqualTypeOf($n(1, options))
    expectTypeOf($n(1n, options, 'en-US')).toEqualTypeOf($n(1, options, 'en-US'))
    // @ts-expect-error -- a numeric string is not supported
    $n('1')
  }
  expectTypeOf(check).toBeFunction()
})
