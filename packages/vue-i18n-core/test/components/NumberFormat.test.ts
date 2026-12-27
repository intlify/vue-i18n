/**
 * @vitest-environment jsdom
 */

import {
  compile,
  fallbackWithLocaleChain,
  registerLocaleFallbacker,
  registerMessageCompiler,
  registerMessageResolver,
  resolveValue
} from '@intlify/core-base'
import { defineComponent, h, SetupContext, VNodeChild } from 'vue'
import { createI18n, useI18n } from '../../src/index'
import { mount } from '../helper'

import type { IntlNumberFormats } from '../../src/index'

const numberFormats: IntlNumberFormats = {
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
      currency: 'JPY',
      currencyDisplay: 'symbol'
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

beforeAll(() => {
  registerMessageCompiler(compile)
  registerMessageResolver(resolveValue)
  registerLocaleFallbacker(fallbackWithLocaleChain)
})

let org: any // eslint-disable-line @typescript-eslint/no-explicit-any
let spy: any // eslint-disable-line @typescript-eslint/no-explicit-any
beforeEach(() => {
  org = console.warn
  spy = vi.fn()
  console.warn = spy
})
afterEach(() => {
  console.warn = org
})

test('basic usage', async () => {
  const i18n = createI18n({
    locale: 'en-US',
    numberFormats
  })

  const App = defineComponent({
    template: `
<i18n-n tag="p" :value="100"></i18n-n>
<i18n-n tag="p" :value="100" format="currency"></i18n-n>
<i18n-n tag="p" :value="100" format="currency" locale="ja-JP"></i18n-n>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(`<p>100</p><p>$100.00</p><p>￥100</p>`)
})

test('numbering system in format', async () => {
  const i18n = createI18n({
    locale: 'ar-EG',
    numberFormats
  })

  const App = defineComponent({
    template: `<i18n-n tag="p" :value="1234" :format="{ numberingSystem: 'latn' }"></i18n-n>`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(`<p>1,234</p>`)
})

test('slots', async () => {
  const i18n = createI18n({
    locale: 'en-US',
    numberFormats
  })

  const App = defineComponent({
    template: `
<i18n-n :value="1234" :format="{ key: 'currency', currency: 'EUR' }">
  <template #currency="props"
    ><span style="color: green;">{{ props.currency }}</span></template
  >
  <template #integer="props"
    ><span style="font-weight: bold;">{{ props.integer }}</span></template
  >
  <template #group="props"
    ><span style="font-weight: bold;">{{ props.group }}</span></template
  >
  <template #fraction="props"
    ><span style="font-size: small;">{{ props.fraction }}</span></template
  >
</i18n-n>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(
    `<span style=\"color: green;\">€</span><span style=\"font-weight: bold;\">1</span><span style=\"font-weight: bold;\">,</span><span style=\"font-weight: bold;\">234</span>.<span style=\"font-size: small;\">00</span>`
  )
})

test('options of undefined in format', async () => {
  const i18n = createI18n({
    locale: 'en-US',
    numberFormats: {
      'en-US': {
        price: {
          style: 'currency',
          currency: 'USD',
          currencyDisplay: 'code',
          minimumFractionDigits: 0
        }
      }
    }
  })

  const App = defineComponent({
    template: `
<i18n-n tag="p" :value="100" :format="{ key: 'price', minimumFractionDigits: undefined }"></i18n-n>
<i18n-n tag="p" :value="100" :format="{ key: 'price', currencyDisplay: undefined }"></i18n-n>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(`<p>USD&nbsp;100.00</p><p>$100</p>`)
})

test('component', async () => {
  const i18n = createI18n({
    locale: 'en-US',
    numberFormats
  })

  const MyComponent = defineComponent({
    setup(props, context: SetupContext) {
      return (): VNodeChild => h('span', context.slots.default!())
    }
  })

  const App = defineComponent({
    data: () => ({ MyComponent }),
    template: `
<i18n-n :tag="MyComponent" :value="100"></i18n-n>
<i18n-n :tag="MyComponent" :value="100" format="currency"></i18n-n>
<i18n-n :tag="MyComponent" :value="100" format="currency" locale="ja-JP"></i18n-n>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(
    `<span>100</span><span>$100.00</span><span>￥100</span>`
  )
  expect(spy).not.toHaveBeenCalledWith(
    expect.stringContaining('Non-function value encountered for default slot')
  )
})

test('a local scope of useI18n in the Legacy API mode', async () => {
  const i18n = createI18n({
    legacy: true,
    locale: 'en-US'
  })

  const App = defineComponent({
    setup() {
      useI18n({ useScope: 'local', numberFormats })
      return {}
    },
    template: `<i18n-n tag="p" :value="100" format="currency"></i18n-n>`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(`<p>$100.00</p>`)
})

describe('bigint', () => {
  test('keeps all the digits without a prop type warning', async () => {
    const i18n = createI18n({
      locale: 'en-US',
      numberFormats
    })

    const App = defineComponent({
      data: () => ({ value: 12345678901234567890n }),
      template: `
<i18n-n tag="p" :value="value"></i18n-n>
<i18n-n tag="p" :value="value" format="currency"></i18n-n>
<i18n-n tag="p" :value="value" :format="{ key: 'currency', currency: 'EUR' }"></i18n-n>
<i18n-n tag="p" :value="value" format="currency" locale="ja-JP"></i18n-n>
<p>{{ $n(value, 'currency') }}</p>
`
    })
    const wrapper = await mount(App, i18n)

    expect(wrapper.html()).toEqual(
      `<p>12,345,678,901,234,567,890</p><p>$12,345,678,901,234,567,890.00</p><p>€12,345,678,901,234,567,890.00</p><p>￥12,345,678,901,234,567,890</p><p>$12,345,678,901,234,567,890.00</p>`
    )
    expect(spy.mock.calls.flat()).not.toContainEqual(
      expect.stringContaining('Invalid prop')
    )
  })

  test('a string is still an invalid value', async () => {
    const i18n = createI18n({
      locale: 'en-US',
      numberFormats
    })

    const App = defineComponent({
      template: `<i18n-n tag="p" value="100"></i18n-n>`
    })
    const wrapper = await mount(App, i18n)

    expect(wrapper.html()).toEqual(`<p></p>`)
    expect(spy.mock.calls.flat()).toContainEqual(
      expect.stringContaining('Invalid prop')
    )
  })

  test('the component module loads on an engine without BigInt', async () => {
    vi.resetModules()
    vi.stubGlobal('BigInt', undefined)
    try {
      const { NumberFormatImpl } = await import(
        '../../src/components/NumberFormat'
      )
      expect((NumberFormatImpl.props as any).value.type).toBe(Number)
    } finally {
      vi.unstubAllGlobals()
      vi.resetModules()
    }
  })
})
