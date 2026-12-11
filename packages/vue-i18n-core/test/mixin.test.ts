/**
 * @vitest-environment jsdom
 */

// utils
vi.mock('@intlify/shared', async () => {
  const actual = await vi.importActual<object>('@intlify/shared')
  return {
    ...actual,
    warnOnce: vi.fn()
  }
})

import {
  compile,
  fallbackWithLocaleChain,
  registerLocaleFallbacker,
  registerMessageCompiler,
  registerMessageResolver,
  resolveValue
} from '@intlify/core-base'
import { defineComponent, nextTick } from 'vue'
import { errorMessages, I18nErrorCodes } from '../src/errors'
import { createI18n } from '../src/index'
import { VueI18n } from '../src/legacy'
import { mount } from './helper'

beforeAll(() => {
  registerMessageCompiler(compile)
  registerMessageResolver(resolveValue)
  registerLocaleFallbacker(fallbackWithLocaleChain)
})

describe('beforeCreate', () => {
  test('i18n option', async () => {
    const i18n = createI18n({
      legacy: true,
      locale: 'en',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    const App = defineComponent({
      template: `<p>{{ $t('bye') }}</p>`,
      i18n: {
        locale: 'ja',
        sync: false,
        messages: {
          ja: {
            bye: 'さようなら'
          }
        }
      }
    })
    const { html } = await mount(App, i18n)

    expect(html()).toEqual('<p>さようなら</p>')
  })

  test('__i18n option', async () => {
    const i18n = createI18n({
      legacy: true,
      locale: 'en',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    const messages = {
      en: {
        bye: 'good bye!'
      }
    }
    const App = defineComponent({
      template: `<p>{{ $t('bye') }}</p>`,
      __i18n: [
        {
          locale: '',
          resource: messages as any // eslint-disable-line @typescript-eslint/no-explicit-any
        }
      ]
    })
    const { html } = await mount(App, i18n)

    expect(html()).toEqual('<p>good bye!</p>')
  })

  test('does not write into the i18n option of the component', async () => {
    const i18n = createI18n({
      legacy: true,
      locale: 'en',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    const options = {
      messages: {
        en: {
          bye: 'good bye!'
        }
      }
    }
    const App = defineComponent({
      template: `<p>{{ $t('bye') }} {{ $t('block') }} {{ $t('hello') }}</p>`,
      i18n: options,
      __i18n: [
        {
          locale: 'en',
          resource: { block: 'block!' } as any // eslint-disable-line @typescript-eslint/no-explicit-any
        }
      ]
    })
    const { html } = await mount(App, i18n)

    expect(html()).toEqual('<p>good bye! block! hello!</p>')
    expect(Object.keys(options)).toEqual(['messages'])
  })
})

test('$t', async () => {
  const i18n = createI18n({
    legacy: true,
    locale: 'en',
    messages: {
      en: {
        hello: 'hello!'
      }
    }
  })

  const App = defineComponent({ template: '<br/>' })
  const { vm } = await mount(App, i18n)

  expect(vm.$t!('hello')).toEqual('hello!')
})

test('$t with formatFallbackMessages of the i18n option', async () => {
  const i18n = createI18n({
    legacy: true,
    locale: 'en',
    messages: {
      en: {
        hello: 'hello, {name}!'
      }
    }
  })

  const App = defineComponent({
    template: '<br/>',
    i18n: {
      formatFallbackMessages: true,
      messages: {
        en: {}
      }
    }
  })
  const { vm } = await mount(App, i18n)

  expect(vm.$t!('hello', { name: 'kazupon' })).toEqual('hello, kazupon!')
  // no messages have the key
  expect(vm.$t!('nothing {name}', { name: 'kazupon' })).toEqual(
    'nothing kazupon'
  )
})

test('$t with escapeParameterHtml of the global scope', async () => {
  const i18n = createI18n({
    legacy: true,
    locale: 'en',
    escapeParameterHtml: true,
    warnHtmlInMessage: 'off',
    messages: {
      en: {
        hello: 'hello, <b>{name}</b>!'
      }
    }
  })

  const App = defineComponent({
    template: '<br/>',
    i18n: {
      messages: {
        en: {
          bye: 'good bye, <b>{name}</b>!'
        }
      }
    }
  })
  const { vm } = await mount(App, i18n)

  expect((vm.$i18n! as VueI18n).escapeParameterHtml).toEqual(true)
  expect(vm.$t!('bye', { name: '<i>kazupon</i>' })).toEqual(
    'good bye, <b>&lt;i&gt;kazupon&lt;&#x2F;i&gt;</b>!'
  )
  // falls back to the global scope
  expect(vm.$t!('hello', { name: '<i>kazupon</i>' })).toEqual(
    'hello, <b>&lt;i&gt;kazupon&lt;&#x2F;i&gt;</b>!'
  )
})

test('$rt', async () => {
  const i18n = createI18n({
    legacy: true,
    locale: 'en',
    messages: {
      en: {
        contents: [
          {
            title: 'Title {0}'
          },
          {
            title: () => 'Title 2'
          }
        ]
      }
    }
  })

  const App = defineComponent({
    template: `<p v-for="(content, index) in $tm('contents')">{{ $rt(content.title, [index + 1]) }}</p>`
  })
  const { html } = await mount(App, i18n)

  expect(html()).toEqual('<p>Title 1</p><p>Title 2</p>')
})

test('$te', async () => {
  const i18n = createI18n({
    legacy: true,
    locale: 'en',
    messages: {
      en: {
        hello: 'hello!'
      }
    }
  })

  const App = defineComponent({ template: '<br/>' })
  const { vm } = await mount(App, i18n)

  expect(vm.$te!('hello')).toBe(true)
  expect(vm.$te!('foo')).toBe(false)
})

test('$d', async () => {
  const i18n = createI18n({
    legacy: true,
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

  const App = defineComponent({ template: '<br/>' })
  const { vm } = await mount(App, i18n)

  const dt = new Date(Date.UTC(2012, 11, 20, 3, 0, 0))
  expect(vm.$d!(dt, 'short')).toEqual('12/19/2012, 10:00 PM')
})

test('$n', async () => {
  const i18n = createI18n({
    legacy: true,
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

  const App = defineComponent({ template: '<br/>' })
  const { vm } = await mount(App, i18n)

  expect(vm.$n!(0.99, 'percent')).toEqual('99%')
})

test('$i18n', async () => {
  const i18n = createI18n({
    legacy: true,
    locale: 'en',
    messages: {
      en: {
        hello: 'hello!'
      }
    }
  })

  const App = defineComponent({ template: '<br/>' })
  const { vm } = await mount(App, i18n)

  expect((vm.$i18n! as VueI18n).t('hello')).toEqual('hello!')
})

test.skip('beforeDestroy', async () => {
  const i18n = createI18n({
    legacy: true,
    locale: 'en',
    messages: {
      en: {
        hello: 'hello!'
      }
    }
  })

  const App = defineComponent({ template: '<br/>' })
  const { app, vm } = await mount(App, i18n)

  app.unmount()
  await nextTick()

  expect(vm.$i18n).toBeUndefined()
})

describe.skip('errors', () => {
  test(errorMessages[I18nErrorCodes.UNEXPECTED_ERROR], async () => {
    const i18n = createI18n({
      legacy: true,
      locale: 'en',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    const App = defineComponent({
      template: '<p>foo</p>'
    })

    let error: Error | null = null
    try {
      await mount(App, i18n)
    } catch (e) {
      error = e as Error
    }
    expect(error!.message).toEqual(
      errorMessages[I18nErrorCodes.UNEXPECTED_ERROR]
    )
  })
})
