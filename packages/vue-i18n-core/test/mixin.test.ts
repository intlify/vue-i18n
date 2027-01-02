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
import { createApp, defineComponent } from 'vue'
import { errorMessages, I18nErrorCodes } from '../src/errors'
import { createI18n } from '../src/index'
import { VueI18n } from '../src/legacy'
import { mount } from './helper'

import type { ComponentOptions } from 'vue'
import type { I18nInternal } from '../src/i18n'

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

describe('warning options', () => {
  const quiet = {
    silentTranslationWarn: true,
    silentFallbackWarn: true,
    warnHtmlInMessage: 'off'
  } as const
  const messages = { en: { local: '<b>local</b>' } }

  // the number of the warnings of `$t` for a key of the global scope, for a key that no scope has,
  // and for a message with HTML
  async function countWarnings(global: object, component: object) {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const i18n = createI18n({
      legacy: true,
      locale: 'en',
      messages: { en: { title: 'Title' } },
      ...global
    })
    const App = defineComponent({
      template: '<br/>',
      ...component
    } as ComponentOptions)
    const { vm } = await mount(App, i18n)
    const counts = ['title', 'nope', 'local'].map(key => {
      warn.mockClear()
      vm.$t!(key)
      return warn.mock.calls.length
    })
    warn.mockRestore()
    return counts
  }

  test('i18n option of a component', async () => {
    expect(await countWarnings({}, { i18n: { messages } })).toEqual([2, 3, 1])
    // the global scope still warns of the key that it does not have
    const i18n = { messages, ...quiet }
    expect(await countWarnings({}, { i18n })).toEqual([0, 1, 0])
  })

  test('createI18n', async () => {
    const block = { __i18n: [{ locale: '', resource: messages }] }
    expect(await countWarnings(quiet, { i18n: { messages } })).toEqual([
      0, 0, 0
    ])
    expect(await countWarnings(quiet, block)).toEqual([0, 0, 0])
  })

  describe.each(['silentTranslationWarn', 'silentFallbackWarn'] as const)(
    '%s and the i18n option of the root component',
    name => {
      // the settings of the global scope after the root component is mounted
      function getSettings(global: object, component: object) {
        const i18n = createI18n({ legacy: true, locale: 'en', ...global })
        // `mount()` of the helper puts a component above the component
        const app = createApp({
          template: '<br/>',
          i18n: { messages, ...component }
        })
        app.use(i18n)
        app.mount(document.createElement('div'))
        const { silentTranslationWarn, silentFallbackWarn } = i18n.global
        app.unmount()
        return { silentTranslationWarn, silentFallbackWarn }
      }

      test('the setting of createI18n is kept', () => {
        expect(getSettings({ [name]: true }, {})).toEqual({
          silentTranslationWarn: false,
          silentFallbackWarn: false,
          [name]: true
        })
      })

      test.each([true, false])('%s of the component comes first', own => {
        const settings = {
          silentTranslationWarn: !own,
          silentFallbackWarn: !own
        }
        expect(getSettings(settings, { [name]: own })).toEqual({
          ...settings,
          [name]: own
        })
      })
    }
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

describe('after unmount (#990)', () => {
  // unmount `Child` while its `load` method waits, and return what `load` gives
  async function loadAcrossUnmount(options: ComponentOptions) {
    const dispose = vi.fn()
    const i18n = createI18n({
      legacy: true,
      locale: 'en',
      messages: { en: { hello: 'hello!' } }
    })
    const { __instances } = i18n as typeof i18n & I18nInternal
    const { promise, resolve } = Promise.withResolvers<void>()
    const Child = defineComponent({
      ...options,
      template: '<p>{{ $t("hello") }}</p>',
      methods: {
        async load() {
          await promise
          return {
            $t: this.$t('hello'),
            $rt: this.$rt('hi'),
            $te: this.$te('hello'),
            $d: this.$d(new Date(Date.UTC(2012, 11, 20)), { year: 'numeric' }),
            $n: this.$n(0.99, { style: 'percent' }),
            $tm: this.$tm('hello')
          }
        }
      }
    })
    const App = defineComponent({
      components: { Child },
      props: { show: { type: Boolean, default: true } },
      template: '<Child v-if="show" ref="child" />'
    })
    const { vm, html, setProps } = await mount(App, i18n, {
      pluginOptions: { __vueI18nExtend: () => dispose } as any // eslint-disable-line @typescript-eslint/no-explicit-any
    })
    const hasChild = () =>
      [...__instances.keys()].some(instance => instance.type === Child)
    expect(hasChild()).toBe(true)

    const loading = (vm.$refs.child as InstanceType<typeof Child>).load()
    await setProps({ show: false })
    expect(html()).toBe('<!--v-if-->')
    // the instance is still cleaned up
    expect(hasChild()).toBe(false)

    resolve()
    return { result: await loading, dispose }
  }

  test('global scope', async () => {
    const { result } = await loadAcrossUnmount({})

    expect(result).toEqual({
      $t: 'hello!',
      $rt: 'hi',
      $te: true,
      $d: '2012',
      $n: '99%',
      $tm: 'hello!'
    })
  })

  test('local scope', async () => {
    const { result, dispose } = await loadAcrossUnmount({
      i18n: { messages: { en: { hello: 'local hello!' } } }
    })

    expect(result.$t).toBe('local hello!')
    expect(result.$tm).toBe('local hello!')
    expect(dispose).toHaveBeenCalledTimes(1)
  })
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
