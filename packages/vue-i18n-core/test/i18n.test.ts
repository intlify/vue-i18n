/**
 * @vitest-environment jsdom
 */

// utils
import * as shared from '@intlify/shared'
vi.mock('@intlify/shared', async () => {
  const actual = await vi.importActual<object>('@intlify/shared')
  return {
    ...actual,
    warn: vi.fn(),
    warnOnce: vi.fn()
  }
})

import {
  compile,
  fallbackWithLocaleChain,
  registerLocaleFallbacker,
  registerMessageCompiler,
  registerMessageResolver,
  resolveValue,
  resolveWithKeyValue,
  setDevToolsHook
} from '@intlify/core-base'
import { createEmitter } from '@intlify/shared'
import {
  ComponentOptions,
  createApp,
  defineComponent,
  defineCustomElement,
  h,
  nextTick,
  ref
} from 'vue'
import { Composer } from '../src/composer'
import { errorMessages, I18nErrorCodes } from '../src/errors'
import { createI18n, useI18n } from '../src/i18n'
import { getCurrentInstance } from '../src/utils'
import { I18nWarnCodes, warnMessages } from '../src/warnings'
import { pluralRules as _pluralRules, mount, randStr } from './helper'

import type { IntlifyDevToolsEmitterHooks } from '@intlify/devtools-types'
import type { App } from 'vue'
import type { I18n, UseI18nOptions } from '../src/i18n'
import type { VueI18n } from '../src/legacy'
/* eslint-disable @typescript-eslint/no-explicit-any */
// allow any in error
const container = document.createElement('div')
document.body.appendChild(container)

beforeAll(() => {
  registerMessageCompiler(compile)
  registerMessageResolver(resolveValue)
  registerLocaleFallbacker(fallbackWithLocaleChain)
})

beforeEach(() => {
  container.innerHTML = ''
})

afterEach(() => {
  setDevToolsHook(null)
})

describe('createI18n', () => {
  test('legacy mode', () => {
    const i18n = createI18n({})

    expect(i18n.mode).toEqual('legacy')
  })

  test('composition mode', () => {
    const i18n = createI18n({
      legacy: false
    })

    expect(i18n.mode).toEqual('composition')
  })
})

describe('createI18n with flat json messages', () => {
  test('legacy mode', () => {
    const i18n = createI18n({
      flatJson: true,
      messages: {
        en: { 'mainMenu.buttonStart': 'Start!' }
      }
    })
    const messages = i18n.global.messages
    // @ts-ignore
    expect(messages.en.mainMenu.buttonStart).toEqual('Start!')
  })

  test('composition mode', () => {
    const i18n = createI18n<false>({
      legacy: false,
      flatJson: true,
      messages: {
        en: { 'mainMenu.buttonStart': 'Start!' }
      }
    })
    const messages = i18n.global.messages.value
    // @ts-ignore
    expect(messages.en.mainMenu.buttonStart).toEqual('Start!')
  })
})

describe('useI18n', () => {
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

  test('basic', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'ja',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    let composer: unknown
    const App = defineComponent({
      setup() {
        composer = useI18n({
          inheritLocale: false,
          locale: 'en',
          messages: {
            en: {
              hello: 'hello!'
            }
          }
        })
        return {}
      },
      template: `<p>foo</p>`
    })
    await mount(App, i18n)

    expect(i18n.global).not.toEqual(composer)
    expect((composer as Composer).locale.value).toEqual('en')
  })

  describe('warning options of a local scope', () => {
    const quiet = {
      missingWarn: false,
      fallbackWarn: false,
      warnHtmlMessage: false
    }
    const messages = { en: { local: '<b>Local</b>' } }

    // mount a component with a local scope, and return its HTML and the number of the warnings
    async function render(
      global: typeof quiet | undefined,
      options: object | undefined,
      block?: typeof messages
    ) {
      const mockWarn = vi.spyOn(shared, 'warn')
      mockWarn.mockClear()
      mockWarn.mockImplementation(() => {})
      const i18n = createI18n({
        legacy: false,
        locale: 'en',
        messages: { en: { title: 'Global title' } },
        ...global
      })
      const App = defineComponent({
        __i18n: block && [{ locale: '', resource: block }],
        setup() {
          const { t } = useI18n(options as UseI18nOptions)
          return { t }
        },
        template: `<p>{{ t('title') }} / {{ t('local') }}</p>`
      } as ComponentOptions)
      const { html } = await mount(App, i18n)
      return [html(), mockWarn.mock.calls.length]
    }
    const html = '<p>Global title / &lt;b&gt;Local&lt;/b&gt;</p>'

    test('useI18n', async () => {
      // not found, fall back to the root, and HTML
      expect(await render(undefined, { messages })).toEqual([html, 3])
      expect(await render(undefined, { messages, ...quiet })).toEqual([html, 0])
      expect(await render(undefined, quiet, messages)).toEqual([html, 0])
    })

    test('createI18n', async () => {
      expect(await render(quiet, { messages })).toEqual([html, 0])
      expect(await render(quiet, undefined, messages)).toEqual([html, 0])
    })
  })

  test('global scope', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'ja',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    let composer: unknown
    const App = defineComponent({
      setup() {
        composer = useI18n({ useScope: 'global' })
        return {}
      },
      template: `<p>foo</p>`
    })
    await mount(App, i18n)

    expect(i18n.global).toEqual(composer)
    expect((composer as Composer).locale.value).toEqual('ja')
  })

  test('global scope with legacy mode', async () => {
    const i18n = createI18n({
      allowComposition: true,
      legacy: true,
      locale: 'en',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    const App = defineComponent({
      setup() {
        const { locale, t } = useI18n({
          useScope: 'global'
        })
        return { locale, t }
      },
      i18n: {},
      template: `<p>{{ locale }}:{{ t('hello') }}</p>`
    })
    const { html } = await mount(App, i18n)
    expect(html()).toEqual('<p>en:hello!</p>')
  })

  test('parent scope', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'ja',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    let leaf: unknown
    let parent: unknown
    const App = defineComponent({
      components: {
        Leaf: {
          template: '<p>local</p>',
          setup() {
            leaf = useI18n({ useScope: 'parent' })
            return {}
          }
        }
      },
      setup() {
        parent = useI18n({
          inheritLocale: false,
          locale: 'en',
          messages: {
            en: {
              hello: 'hello!'
            }
          }
        })
        return {}
      },
      template: `<div>parent</div><Leaf />`
    })
    await mount(App, i18n)

    expect(i18n.global).not.toEqual(leaf)
    expect(i18n.global).not.toEqual(parent)
    expect(parent).toEqual(leaf)
    expect((leaf as Composer).locale.value).toEqual('en')
  })

  test('not found parent composer with parent scope', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'ja',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    let composer: unknown
    const App = defineComponent({
      components: {
        Leaf: {
          template: '<p>local</p>',
          setup() {
            composer = useI18n({ useScope: 'parent' })
            return {}
          }
        }
      },
      setup() {
        return {}
      },
      template: `<div>parent</div><Leaf />`
    })
    await mount(App, i18n)

    expect(i18n.global).toEqual(composer)
    expect((composer as Composer).locale.value).toEqual('ja')
  })

  test('empty options', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'ja',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    let composer: unknown
    const App = defineComponent({
      setup() {
        composer = useI18n()
        return {}
      },
      template: `<p>foo</p>`
    })
    await mount(App, i18n)

    expect(i18n.global).toEqual(composer)
    expect((composer as Composer).locale.value).toEqual('ja')
  })

  test('empty options, when have i18n custom blocks', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'ja',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    let composer: unknown
    const App = defineComponent({
      setup() {
        const instance = getCurrentInstance()
        if (instance == null) {
          throw new Error()
        }
        const options = instance.type as ComponentOptions
        options.__i18n = [
          {
            locale: '',
            resource: { en: { hello: 'Hello,world!' } }
          },
          {
            locale: '',
            resource: { ja: { hello: 'こんにちは、世界！' } }
          }
        ] as any // eslint-disable-line @typescript-eslint/no-explicit-any
        composer = useI18n()
        return { t: (composer as Composer).t }
      },
      template: `<p>{{ t('hello', ['foo'], { locale: 'ja' }) }}</p>`
    })
    const { html } = await mount(App, i18n)

    expect(html()).toEqual('<p>こんにちは、世界！</p>')
    expect(i18n.global).not.toEqual(composer)
    expect((composer as Composer).locale.value).toEqual('ja')
  })

  test('escapeParameter of createI18n, when have i18n custom blocks', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      escapeParameter: true,
      warnHtmlMessage: false,
      messages: {}
    })

    let composer: unknown
    const App = defineComponent({
      setup() {
        const instance = getCurrentInstance()
        if (instance == null) {
          throw new Error()
        }
        const options = instance.type as ComponentOptions
        options.__i18n = [
          {
            locale: 'en',
            resource: { hello: 'hello, <b>{name}</b>!' }
          }
        ] as any // eslint-disable-line @typescript-eslint/no-explicit-any
        composer = useI18n()
        return { t: (composer as Composer).t, name: '<i>kazupon</i>' }
      },
      template: `<p v-html="t('hello', { name })"></p>`
    })
    const { html } = await mount(App, i18n)

    expect((composer as Composer).escapeParameter).toEqual(true)
    // the parameter is text, not an element (the DOM writes the text back without `&#x2F;`)
    expect(html()).toEqual('<p>hello, <b>&lt;i&gt;kazupon&lt;/i&gt;</b>!</p>')
  })

  test(errorMessages[I18nErrorCodes.MUST_BE_CALL_SETUP_TOP], async () => {
    let error = ''
    try {
      useI18n({})
    } catch (e: any) {
      error = e.message
    }
    expect(error).toEqual(errorMessages[I18nErrorCodes.MUST_BE_CALL_SETUP_TOP])
  })

  test(errorMessages[I18nErrorCodes.NOT_INSTALLED], async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'ja',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    let error = ''
    const App = defineComponent({
      setup() {
        try {
          useI18n({})
        } catch (e: any) {
          error = e.message
        }
        return {}
      }
    })
    await mount(App, i18n, { installI18n: false })
    expect(error).toEqual(errorMessages[I18nErrorCodes.NOT_INSTALLED])
  })

  describe('On legacy', () => {
    describe('enable', () => {
      describe('t', () => {
        test('translation & locale changing', async () => {
          const i18n = createI18n({
            allowComposition: true,
            locale: 'ja',
            messages: {
              en: {
                hello: 'hello!'
              },
              ja: {
                hello: 'こんにちは！'
              }
            }
          })

          const App = defineComponent({
            setup() {
              const { locale, t } = useI18n()
              return { locale, t }
            },
            template: `<p>{{ t('hello') }}</p>`
          })
          const { html } = await mount(App, i18n)
          expect(html()).toEqual('<p>こんにちは！</p>')

          i18n.global.locale = 'en'
          await nextTick()
          expect(html()).toEqual('<p>hello!</p>')
        })

        test('local scope', async () => {
          const i18n = createI18n({
            allowComposition: true,
            locale: 'en',
            messages: {
              en: {
                hello: 'hello!'
              },
              ja: {}
            }
          })

          const App = defineComponent({
            setup() {
              const { locale, t } = useI18n({
                useScope: 'local',
                messages: {
                  en: {
                    world: 'world!'
                  },
                  ja: {
                    world: '世界！'
                  }
                }
              })
              return { locale, t }
            },
            i18n: {},
            template: `<p>{{ locale }}:{{ t('world') }}</p>`
          })
          const { html } = await mount(App, i18n)
          expect(html()).toEqual('<p>en:world!</p>')

          i18n.global.locale = 'ja'
          await nextTick()
          expect(html()).toEqual('<p>ja:世界！</p>')
        })

        test('use custom block', async () => {
          const i18n = createI18n({
            allowComposition: true,
            locale: 'ja',
            messages: {
              en: {
                hello: 'hello!'
              },
              ja: {}
            }
          })

          const App = defineComponent({
            setup() {
              const instance = getCurrentInstance()
              if (instance == null) {
                throw new Error()
              }
              const options = instance.type as ComponentOptions
              options.__i18n = [
                {
                  locale: 'ja',
                  resource: {
                    hello: 'こんにちは!'
                  }
                }
              ]
              const { locale, t } = useI18n({
                inheritLocale: true,
                useScope: 'local'
              })
              return { locale, t }
            },
            template: `<p>{{ locale }}:{{ t('hello') }}</p>`
          })
          const { html } = await mount(App, i18n)
          expect(html()).toEqual('<p>ja:こんにちは!</p>')
        })
      })
    })

    describe('d', () => {
      test('datetime formatting', async () => {
        const i18n = createI18n({
          allowComposition: true,
          locale: 'en-US',
          fallbackLocale: ['ja-JP'],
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
            },
            'ja-JP': {
              long: {
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                timeZone: 'Asia/Tokyo'
              },
              short: {
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'Asia/Tokyo'
              }
            }
          }
        })

        const App = defineComponent({
          setup() {
            const { d } = useI18n()
            const dt = new Date(Date.UTC(2012, 11, 20, 3, 0, 0))
            return { d, dt }
          },
          template: `<p>{{ d(dt, 'long') }}</p>`
        })
        const { html } = await mount(App, i18n)
        expect(html()).toEqual('<p>2012/12/20 12:00:00</p>')
      })
    })

    describe('n', () => {
      test('number formatting', async () => {
        const i18n = createI18n({
          allowComposition: true,
          locale: 'en-US',
          fallbackLocale: ['ja-JP'],
          numberFormats: {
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
        })

        const App = defineComponent({
          setup() {
            const { n } = useI18n()
            const value = 0.99
            return { n, value }
          },
          template: `<p>{{ n(value, { key: 'percent' }) }}</p>`
        })
        const { html } = await mount(App, i18n)
        expect(html()).toEqual('<p>99%</p>')
      })
    })
  })

  test(errorMessages[I18nErrorCodes.NOT_INSTALLED_WITH_PROVIDE], async () => {
    const randCusumerTag = `my-consumer-${randStr()}`
    const randProviderTag = `my-provider-${randStr()}`
    const Provider = defineCustomElement({
      setup() {
        createI18n<false>({ legacy: false })
        return () => h(randCusumerTag)
      }
    })
    customElements.define(randProviderTag, Provider)

    let error = ''
    const Consumer = defineCustomElement({
      setup() {
        try {
          useI18n()
        } catch (e: any) {
          error = e.message
        }
        return () => h('div')
      }
    })
    customElements.define(randCusumerTag, Consumer)

    container.innerHTML = `<${randProviderTag}></${randProviderTag}>`
    await nextTick()

    expect(error).toEqual(
      errorMessages[I18nErrorCodes.NOT_INSTALLED_WITH_PROVIDE]
    )
  })

  test(warnMessages[I18nWarnCodes.DUPLICATE_USE_I18N_CALLING], async () => {
    const mockWarn = vi.spyOn(shared, 'warn')
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    mockWarn.mockImplementation(() => {})

    const i18n = createI18n<false>({
      legacy: false,
      locale: 'en',
      fallbackLocale: ['en'],
      messages: {
        en: { hello: 'hello!' }
      }
    })

    const useMyComposable = () => {
      const count = ref(0)
      const { t } = useI18n({
        messages: {
          en: {
            there: 'hi there! {count}'
          }
        }
      })
      return { message: t('there', { count: count.value }) }
    }

    const App = defineComponent({
      setup() {
        let message: string = ''
        let t: any // eslint-disable-line @typescript-eslint/no-explicit-any
        const i18n = useI18n({
          messages: {
            en: {
              hi: 'hi!'
            }
          }
        })
        t = i18n.t
        const ret = useMyComposable()
        useMyComposable()
        message = ret.message
        return { t, message }
      },
      template: `
        <h1>Root</h1>
          <form>
            <select v-model="locale">
              <option value="en">en</option>
              <option value="ja">ja</option>
            </select>
          </form>
          <p>{{ t('hi') }}</p>
          <p>{{ message }}</p>
      `
    })
    await mount(App, i18n as any) // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(mockWarn.mock.calls[0][0]).toBe(
      warnMessages[I18nWarnCodes.DUPLICATE_USE_I18N_CALLING]
    )
  })

  describe('isolated scope', () => {
    test('basic', async () => {
      const i18n = createI18n({
        legacy: false,
        locale: 'en',
        messages: {
          en: {
            hello: 'hello!'
          }
        }
      })

      let composer: unknown
      const App = defineComponent({
        setup() {
          composer = useI18n({
            useScope: 'isolated',
            messages: {
              en: {
                greeting: 'hi there!'
              }
            }
          })
          return {}
        },
        template: `<p>foo</p>`
      })
      await mount(App, i18n)

      expect(i18n.global).not.toEqual(composer)
      expect((composer as Composer).t('greeting')).toEqual('hi there!')
    })

    test('multiple isolated scopes per component', async () => {
      const i18n = createI18n({
        legacy: false,
        locale: 'en',
        messages: {
          en: {
            hello: 'hello!'
          }
        }
      })

      let composer1: unknown
      let composer2: unknown
      const App = defineComponent({
        setup() {
          composer1 = useI18n({
            useScope: 'isolated',
            messages: {
              en: { msg: 'from first' }
            }
          })
          composer2 = useI18n({
            useScope: 'isolated',
            messages: {
              en: { msg: 'from second' }
            }
          })
          return {}
        },
        template: `<p>foo</p>`
      })
      await mount(App, i18n)

      expect((composer1 as Composer).t('msg')).toEqual('from first')
      expect((composer2 as Composer).t('msg')).toEqual('from second')
      expect(composer1).not.toEqual(composer2)
    })

    test('coexists with local scope', async () => {
      const i18n = createI18n({
        legacy: false,
        locale: 'en',
        messages: {
          en: {
            hello: 'hello!'
          }
        }
      })

      const useMyComposable = () => {
        const { t } = useI18n({
          useScope: 'isolated',
          messages: {
            en: {
              status: 'composable status'
            }
          }
        })
        return { status: t('status') }
      }

      let localComposer: unknown
      let composableResult: { status: string } | undefined
      const App = defineComponent({
        setup() {
          localComposer = useI18n({
            messages: {
              en: { hi: 'hi from component!' }
            }
          })
          composableResult = useMyComposable()
          return {}
        },
        template: `<p>foo</p>`
      })
      await mount(App, i18n)

      expect((localComposer as Composer).t('hi')).toEqual('hi from component!')
      expect(composableResult!.status).toEqual('composable status')
    })

    test('inherits locale from global', async () => {
      const i18n = createI18n({
        legacy: false,
        locale: 'ja',
        messages: {
          en: { hello: 'hello!' },
          ja: { hello: 'こんにちは！' }
        }
      })

      let composer: unknown
      const App = defineComponent({
        setup() {
          composer = useI18n({
            useScope: 'isolated',
            messages: {
              en: { greeting: 'hi!' },
              ja: { greeting: 'やあ！' }
            }
          })
          return {}
        },
        template: `<p>foo</p>`
      })
      await mount(App, i18n)

      expect((composer as Composer).locale.value).toEqual('ja')
      expect((composer as Composer).t('greeting')).toEqual('やあ！')
    })

    test('falls back to root for missing keys', async () => {
      const i18n = createI18n({
        legacy: false,
        locale: 'en',
        messages: {
          en: { globalKey: 'from global' }
        }
      })

      let composer: unknown
      const App = defineComponent({
        setup() {
          composer = useI18n({
            useScope: 'isolated',
            messages: {
              en: { localKey: 'from isolated' }
            }
          })
          return {}
        },
        template: `<p>foo</p>`
      })
      await mount(App, i18n)

      expect((composer as Composer).t('localKey')).toEqual('from isolated')
      expect((composer as Composer).t('globalKey')).toEqual('from global')
    })

    test('throws error in Legacy API mode', async () => {
      const i18n = createI18n({
        // legacy: true is the default in v11
        locale: 'en',
        messages: {
          en: { hello: 'hello!' }
        }
      })

      let error = ''
      const App = defineComponent({
        setup() {
          try {
            useI18n({
              useScope: 'isolated',
              messages: {
                en: { greeting: 'hi!' }
              }
            })
          } catch (e: any) {
            // eslint-disable-line @typescript-eslint/no-explicit-any
            error = e.message
          }
          return {}
        },
        template: `<p>foo</p>`
      })
      await mount(App, i18n)

      expect(error).toEqual(
        errorMessages[I18nErrorCodes.NOT_AVAILABLE_COMPOSITION_IN_LEGACY]
      )
    })
  })
})

describe('slot reactivity', () => {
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

  test('legacy', async () => {
    const i18n = createI18n({
      locale: 'ja',
      fallbackLocale: ['en'],
      messages: {
        en: {
          hello: 'hello!'
        },
        ja: {
          hello: 'こんにちは！'
        }
      }
    })

    const SlotChild = {
      template: `<p><slot/></p>`
    }

    const SubChild = {
      template: `
        <div class="sub-child">
          <h1>Sub Child</h1>
          <form>
            <select v-model="$i18n.locale">
              <option value="en">en</option>
              <option value="ja">ja</option>
            </select>
          </form>
          <p>{{ $t('hello') }}</p>
        </div>
      `
    }

    const Child = {
      components: {
        SubChild,
        SlotChild
      },
      template: `
        <div class="child">
          <h1>Child</h1>
          <form>
            <select v-model="$i18n.locale">
              <option value="en">en</option>
              <option value="ja">ja</option>
            </select>
          </form>
          <p>{{ $t('hello') }}</p>
          <SubChild />
          $t inside of slot
          <SlotChild>
            {{ $t('hello') }}
          </SlotChild>
          i18n-t inside of slot
          <SlotChild>
            <i18n-t keypath='hello'/>
          </SlotChild>
        </div>
      `
    }

    const App = defineComponent({
      components: {
        Child
      },
      template: `
        <h1>Root</h1>
          <form>
            <select v-model="$i18n.locale">
              <option value="en">en</option>
              <option value="ja">ja</option>
            </select>
          </form>
          <p>{{ $t('hello') }}</p>
        <Child />
      `
    })
    const { html } = await mount(App, i18n)
    expect(html()).toMatchSnapshot('ja')
    i18n.global.locale = 'en'
    await nextTick()
    expect(html()).toMatchSnapshot('en')
  })

  test('composable', async () => {
    const i18n = createI18n<false>({
      legacy: false,
      locale: 'ja',
      fallbackLocale: ['en'],
      messages: {
        en: {
          hello: 'hello!'
        },
        ja: {
          hello: 'こんにちは！'
        }
      }
    })

    const SlotChild = {
      template: `<p><slot/></p>`
    }

    const SubChild = {
      template: `
        <div class="sub-child">
          <h1>Sub Child</h1>
          <form>
            <select v-model="locale">
              <option value="en">en</option>
              <option value="ja">ja</option>
            </select>
          </form>
          <p>{{ t('hello') }}</p>
        </div>
      `,
      setup() {
        return useI18n()
      }
    }

    const Child = {
      components: {
        SubChild,
        SlotChild
      },
      template: `
        <div class="child">
          <h1>Child</h1>
          <form>
            <select v-model="locale">
              <option value="en">en</option>
              <option value="ja">ja</option>
            </select>
          </form>
          <p>{{ t('hello') }}</p>
          <SubChild />
          t inside of slot
          <SlotChild>
            {{ t('hello') }}
          </SlotChild>
          i18n-t inside of slot
          <SlotChild>
            <i18n-t keypath='hello'/>
          </SlotChild>
        </div>
      `,
      setup() {
        return useI18n()
      }
    }

    const App = defineComponent({
      components: {
        Child
      },
      setup() {
        return useI18n()
      },
      template: `
        <h1>Root</h1>
          <form>
            <select v-model="locale">
              <option value="en">en</option>
              <option value="ja">ja</option>
            </select>
          </form>
          <p>{{ t('hello') }}</p>
        <Child />
      `
    })
    const { html } = await mount(App, i18n as any) // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(html()).toMatchSnapshot('ja')
    i18n.global.locale.value = 'en'
    await nextTick()
    expect(html()).toMatchSnapshot('en')
  })
})

test('multi instance', async () => {
  const i18n1 = createI18n({
    legacy: false,
    locale: 'ja',
    messages: {
      en: {
        hello: 'hello!'
      }
    }
  })
  const i18n2 = createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      ja: {
        hello: 'こんにちは！'
      }
    }
  })

  const App = defineComponent({
    setup() {
      const i18n = useI18n({
        locale: 'en',
        messages: {
          en: {
            hello: 'hello!'
          }
        }
      })
      return { ...i18n }
    },
    template: `<p>foo</p>`
  })
  const { app: app1 } = await mount(App, i18n1)
  const { app: app2 } = await mount(App, i18n2)

  expect(app1.__VUE_I18N_SYMBOL__).not.toEqual(app2.__VUE_I18N_SYMBOL__)
  expect(i18n1.global).not.toEqual(i18n2.global)
})

test('merge useI18n resources to global scope', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'ja',
    messages: {
      en: {
        hi: { hello: 'hello!' }
      }
    }
  })

  const App = defineComponent({
    setup() {
      useI18n({
        useScope: 'global',
        messages: {
          en: {
            hi: { hi: 'hi!' }
          },
          ja: {
            hello: 'こんにちは！'
          }
        },
        datetimeFormats: {
          'en-US': {
            short: {
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit'
            }
          }
        },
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
      return {}
    },
    template: `<p>foo</p>`
  })
  await mount(App, i18n)

  expect(i18n.global.getLocaleMessage('en')).toEqual({
    hi: {
      hi: 'hi!',
      hello: 'hello!'
    }
  })
  expect(i18n.global.getLocaleMessage('ja')).toEqual({ hello: 'こんにちは！' })
  expect(i18n.global.getDateTimeFormat('en-US')).toEqual({
    short: {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }
  })
  expect(i18n.global.getNumberFormat('en-US')).toEqual({
    currency: {
      style: 'currency',
      currency: 'USD',
      currencyDisplay: 'symbol'
    }
  })
})

describe('merge i18n custom blocks to global scope', () => {
  test('composition mode', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'ja',
      messages: {
        en: {
          hi: { hello: 'hello!' }
        }
      }
    })

    const App = defineComponent({
      setup() {
        const instance = getCurrentInstance()
        if (instance == null) {
          throw new Error()
        }
        const options = instance.type as ComponentOptions
        options.__i18nGlobal = [
          {
            locale: 'en',
            resource: {
              hi: { hi: 'hi!' },
              foo: 'foo!'
            }
          },
          {
            locale: 'ja',
            resource: { foo: 'ふー！' }
          }
        ]
        useI18n({
          useScope: 'global',
          messages: {
            ja: {
              hello: 'こんにちは！'
            }
          }
        })
        return {}
      },
      template: `<p>foo</p>`
    })
    await mount(App, i18n)

    expect(i18n.global.getLocaleMessage('en')).toEqual({
      hi: {
        hi: 'hi!',
        hello: 'hello!'
      },
      foo: 'foo!'
    })
    expect(i18n.global.getLocaleMessage('ja')).toEqual({
      hello: 'こんにちは！',
      foo: 'ふー！'
    })
  })

  test('legacy mode', async () => {
    const i18n = createI18n({
      legacy: true,
      locale: 'ja',
      messages: {
        en: {
          hi: { hello: 'hello!' }
        },
        ja: {
          hello: 'こんにちは！'
        }
      }
    })

    const App = defineComponent({
      __i18nGlobal: [
        {
          locale: 'en',
          resource: {
            hi: { hi: 'hi!' },
            foo: 'foo!'
          }
        },
        {
          locale: 'ja',
          resource: { foo: 'ふー！' }
        }
      ],
      template: `<p>foo</p>`
    })
    await mount(App, i18n)

    expect(i18n.global.getLocaleMessage('en')).toEqual({
      hi: {
        hi: 'hi!',
        hello: 'hello!'
      },
      foo: 'foo!'
    })
    expect(i18n.global.getLocaleMessage('ja')).toEqual({
      hello: 'こんにちは！',
      foo: 'ふー！'
    })
  })
})

describe('global merges with flatJson and messageResolver', () => {
  test('composition mode', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      flatJson: true,
      messageResolver: resolveWithKeyValue
    })

    const App = defineComponent({
      __i18nGlobal: [{ locale: 'en', resource: { 'c.d': 'block' } }],
      setup() {
        useI18n({
          useScope: 'global',
          messages: { en: { 'a.b': 'global' } }
        })
        return {}
      },
      template: `<p>foo</p>`
    })
    await mount(App, i18n)

    expect(i18n.global.getLocaleMessage('en')).toEqual({
      'a.b': 'global',
      'c.d': 'block'
    })
  })

  test('legacy mode', async () => {
    const i18n = createI18n({
      legacy: true,
      locale: 'en',
      flatJson: true,
      messageResolver: resolveWithKeyValue
    })

    const App = defineComponent({
      __i18nGlobal: [{ locale: 'en', resource: { 'c.d': 'block' } }],
      template: `<p>foo</p>`
    })
    await mount(App, i18n)

    expect(i18n.global.getLocaleMessage('en')).toEqual({ 'c.d': 'block' })
  })
})

test('flatJson keeps the local messages and the messages of local custom blocks', async () => {
  const nested = { menu: { file: { open: 'Open' } } }
  const flat = { 'menu.file': 'File' }
  for (const [first, second] of [
    [nested, flat],
    [flat, nested]
  ]) {
    for (const messages of [{ en: first }, undefined]) {
      const i18n = createI18n({
        legacy: false,
        locale: 'en',
        flatJson: true
      })
      const App = defineComponent({
        // with the `messages` option, or in two custom blocks
        __i18n: [...(messages ? [] : [first]), second].map(resource => ({
          locale: 'en',
          resource
        })) as any,
        setup() {
          const { t } = useI18n({
            useScope: 'local',
            inheritLocale: true,
            flatJson: true,
            messages: messages as any
          })
          return () => h('p', `${t('menu.file')}/${t('menu.file.open')}`)
        }
      })
      const wrapper = await mount(App, i18n)
      expect(wrapper.html()).toEqual('<p>File/Open</p>')
    }
  }
})

test('flatJson keeps the global messages and the messages of global custom blocks', async () => {
  for (const [first, second] of [
    [{ 'menu.file': 'File' }, { 'menu.file.open': 'Open' }],
    [{ 'menu.file.open': 'Open' }, { 'menu.file': 'File' }]
  ]) {
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      flatJson: true,
      messages: { en: first as any }
    })
    const App = defineComponent({
      __i18nGlobal: [{ locale: 'en', resource: second }],
      setup() {
        const { t } = useI18n({ useScope: 'global' })
        return () => h('p', `${t('menu.file')}/${t('menu.file.open')}`)
      }
    })
    const wrapper = await mount(App, i18n)
    expect(wrapper.html()).toEqual('<p>File/Open</p>')
  }
})

describe('custom pluralization', () => {
  const mockWarn = vi.spyOn(shared, 'warnOnce')
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  mockWarn.mockImplementation(() => {})

  test('legacy', async () => {
    const i18n = createI18n({
      locale: 'ru',
      pluralizationRules: _pluralRules,
      messages: {
        ru: {
          car: '0 машин | {n} машина | {n} машины | {n} машин'
        }
      }
    })

    const App = defineComponent({
      template: `
        <p>{{ $t('car', 1) }}</p>
        <p>{{ $t('car', 2) }}</p>
        <p>{{ $t('car', 4) }}</p>
        <p>{{ $t('car', 12) }}</p>
        <p>{{ $t('car', 21) }}</p>
      `
    })
    const { find } = await mount(App, i18n)
    await nextTick()
    expect(find('p:nth-child(1)')!.innerHTML).toEqual('1 машина')
    expect(find('p:nth-child(2)')!.innerHTML).toEqual('2 машины')
    expect(find('p:nth-child(3)')!.innerHTML).toEqual('4 машины')
    expect(find('p:nth-child(4)')!.innerHTML).toEqual('12 машин')
    expect(find('p:nth-child(5)')!.innerHTML).toEqual('21 машина')
  })

  test('legacy + custom block', async () => {
    const i18n = createI18n({
      locale: 'ru',
      pluralizationRules: _pluralRules
    })

    const App = defineComponent({
      __i18n: [
        {
          locale: 'ru',
          resource: {
            car: '0 машин | {n} машина | {n} машины | {n} машин'
          }
        }
      ],
      template: `
        <p>{{ $t('car', 1) }}</p>
        <p>{{ $t('car', 2) }}</p>
        <p>{{ $t('car', 4) }}</p>
        <p>{{ $t('car', 12) }}</p>
        <p>{{ $t('car', 21) }}</p>
      `
    })
    const { find } = await mount(App, i18n)
    await nextTick()
    expect(find('p:nth-child(1)')!.innerHTML).toEqual('1 машина')
    expect(find('p:nth-child(2)')!.innerHTML).toEqual('2 машины')
    expect(find('p:nth-child(3)')!.innerHTML).toEqual('4 машины')
    expect(find('p:nth-child(4)')!.innerHTML).toEqual('12 машин')
    expect(find('p:nth-child(5)')!.innerHTML).toEqual('21 машина')
  })

  test('composition', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'ru',
      pluralRules: _pluralRules,
      messages: {
        ru: {
          car: '0 машин | {n} машина | {n} машины | {n} машин'
        }
      }
    })

    const App = defineComponent({
      setup() {
        const { t } = useI18n()
        return { t }
      },
      template: `
        <p>{{ t('car', 1) }}</p>
        <p>{{ t('car', 2) }}</p>
        <p>{{ t('car', 4) }}</p>
        <p>{{ t('car', 12) }}</p>
        <p>{{ t('car', 21) }}</p>
      `
    })
    const { find } = await mount(App, i18n)
    await nextTick()
    expect(find('p:nth-child(1)')!.innerHTML).toEqual('1 машина')
    expect(find('p:nth-child(2)')!.innerHTML).toEqual('2 машины')
    expect(find('p:nth-child(3)')!.innerHTML).toEqual('4 машины')
    expect(find('p:nth-child(4)')!.innerHTML).toEqual('12 машин')
    expect(find('p:nth-child(5)')!.innerHTML).toEqual('21 машина')
  })

  test('composition + custom block', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'ru'
    })

    const App = defineComponent({
      setup() {
        const instance = getCurrentInstance()
        if (instance == null) {
          throw new Error()
        }
        const options = instance.type as ComponentOptions
        options.__i18n = [
          {
            locale: 'ru',
            resource: {
              car: '0 машин | {n} машина | {n} машины | {n} машин'
            }
          }
        ]
        const { t } = useI18n({
          inheritLocale: true,
          useScope: 'local',
          pluralRules: _pluralRules
        })
        return { t }
      },
      template: `
        <p>{{ t('car', 1) }}</p>
        <p>{{ t('car', 2) }}</p>
        <p>{{ t('car', 4) }}</p>
        <p>{{ t('car', 12) }}</p>
        <p>{{ t('car', 21) }}</p>
      `
    })
    const { find } = await mount(App, i18n)
    await nextTick()
    expect(find('p:nth-child(1)')!.innerHTML).toEqual('1 машина')
    expect(find('p:nth-child(2)')!.innerHTML).toEqual('2 машины')
    expect(find('p:nth-child(3)')!.innerHTML).toEqual('4 машины')
    expect(find('p:nth-child(4)')!.innerHTML).toEqual('12 машин')
    expect(find('p:nth-child(5)')!.innerHTML).toEqual('21 машина')
  })
})

test('Intlify devtools hooking', () => {
  const emitter = createEmitter<IntlifyDevToolsEmitterHooks>()
  setDevToolsHook(emitter)

  const fnI18nInit = vi.fn()
  const fnTranslate = vi.fn()
  emitter.on('i18n:init', fnI18nInit)
  emitter.on('function:translate', fnTranslate)

  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: {
        hello: 'Hello {name}!'
      }
    }
  })
  i18n.global.t('hello', { name: 'DIO' })

  expect(fnI18nInit).toHaveBeenCalled()
  expect(fnTranslate).toHaveBeenCalled()
})

describe('release global scope', () => {
  test('call dispose', () => {
    let i18n: I18n | undefined
    let error = ''
    try {
      i18n = createI18n({})
    } catch (e: any) {
      error = e.message
    } finally {
      i18n!.dispose()
    }
    expect(error).not.toEqual(errorMessages[I18nErrorCodes.UNEXPECTED_ERROR])
  })

  test('unmount', async () => {
    let app: App | undefined
    let error = ''
    try {
      const i18n = createI18n({
        legacy: false,
        locale: 'ja',
        messages: {}
      })
      const wrapper = await mount({ template: '<p>unmound</p>' }, i18n)
      app = wrapper.app
    } catch (e: any) {
      error = e.message
    } finally {
      app!.unmount()
    }
    expect(error).not.toEqual(errorMessages[I18nErrorCodes.UNEXPECTED_ERROR])
  })
})

describe('install', () => {
  test('return synchronously', () => {
    const i18n = createI18n({ legacy: false, locale: 'en' })
    expect(i18n.install(createApp({}))).toBeUndefined()
  })

  test('throw an error from app.use', () => {
    const i18n = createI18n({ legacy: false, locale: 'en' })
    const app = createApp({})
    // another plugin has defined `$t`, so vue-i18n cannot define it
    Object.defineProperty(app.config.globalProperties, '$t', {
      value: () => ''
    })
    expect(() => app.use(i18n)).toThrow(TypeError)
  })
})

describe('Composer & VueI18n extend hooking', () => {
  test('composition', async () => {
    const composerDisposeSpy = vi.fn()
    let counter = 0
    const composerExtendSpy = vi
      .fn()
      .mockImplementation((composer: Composer) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        counter += 1
        ;(composer as any).foo = ref(`foo${counter}`)
        return composerDisposeSpy
      })
    const vueI18nExtendSpy = vi.fn()
    const i18n = createI18n({
      legacy: false
    })

    const GrandChild = defineComponent({
      setup() {
        // @ts-ignore
        const { foo } = useI18n({
          useScope: 'local'
        })
        return { foo }
      },
      template: '<p class="grand-child">{{ foo }}</p>'
    })

    const Child = defineComponent({
      components: {
        GrandChild
      },
      setup() {
        // @ts-ignore
        const { foo } = useI18n({
          useScope: 'local'
        })
        return { foo }
      },
      template: '<p class="child">{{ foo }}</p><GrandChild />'
    })

    const App = defineComponent({
      components: {
        Child
      },
      setup() {
        // @ts-ignore
        const { foo } = useI18n() // global scope
        return { foo }
      },
      template: '<p>{{ foo }}</p><Child />'
    })
    const { html, app } = await mount(App, i18n, {
      pluginOptions: {
        __composerExtend: composerExtendSpy,
        __vueI18nExtend: vueI18nExtendSpy
      } as any // eslint-disable-line @typescript-eslint/no-explicit-any
    })

    // Check that global is not extended
    expect((i18n.global as any).foo).toBeUndefined() // eslint-disable-line @typescript-eslint/no-explicit-any

    expect(html()).toBe(
      '<p></p><p class="child">foo1</p><p class="grand-child">foo2</p>'
    )
    expect(composerExtendSpy).toHaveBeenCalledTimes(2)
    expect(vueI18nExtendSpy).not.toHaveBeenCalled()

    // dispose checking
    app.unmount()
    expect(composerDisposeSpy).toHaveBeenCalledTimes(2)
  })

  test('legacy', async () => {
    const composerExtendSpy = vi.fn()
    const vueI18nDisposeSpy = vi.fn()
    let counter = 0
    const vueI18nExtendSpy = vi.fn().mockImplementation((vueI18n: VueI18n) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      counter += 1
      ;(vueI18n as any).foo = `foo${counter}`
      return vueI18nDisposeSpy
    })
    const i18n = createI18n({ legacy: true })

    const GrandChild = defineComponent({
      i18n: {
        messages: {
          en: { hello: 'hello, grand child!' }
        }
      },
      template: '<span class="grand-child">{{ $i18n.foo }}</span>'
    })

    const Child = defineComponent({
      components: {
        GrandChild
      },
      __i18n: [
        {
          locale: '',
          resource: { en: { hello: 'hello, child!' } }
        }
      ] as any,
      template: '<span class="child">{{ $i18n.foo }}</span><GrandChild />'
    })
    const App = defineComponent({
      components: {
        Child
      },
      template: '<p>{{ $i18n.foo }}</p><Child />'
    })
    const { html, app } = await mount(App, i18n, {
      pluginOptions: {
        __composerExtend: composerExtendSpy,
        __vueI18nExtend: vueI18nExtendSpy
      } as any // eslint-disable-line @typescript-eslint/no-explicit-any
    })

    // Check that global is not extended
    expect((i18n.global as any).foo).toBeUndefined() // eslint-disable-line @typescript-eslint/no-explicit-any

    expect(composerExtendSpy).not.toHaveBeenCalled()
    expect(vueI18nExtendSpy).toHaveBeenCalledTimes(2)
    expect(html()).toBe(
      '<p></p><span class="child">foo1</span><span class="grand-child">foo2</span>'
    )

    // dispose checking
    app.unmount()
    expect(vueI18nDisposeSpy).toHaveBeenCalledTimes(2)
  })
})

describe('legacy mixin unmounted (#2524)', () => {
  test('should not throw when setup-only component unmounts without $i18n', async () => {
    const errorHandler = vi.fn()
    const i18n = createI18n({
      locale: 'en',
      messages: { en: { hello: 'hello' } }
    })

    const SetupOnly = defineComponent({
      name: 'SetupOnly',
      setup: () => () => null
    })

    const Parent = defineComponent({
      components: { SetupOnly },
      props: {
        show: { type: Boolean, default: true }
      },
      template: '<SetupOnly v-if="show" />'
    })

    const { app, setProps } = await mount(Parent, i18n)
    app.config.errorHandler = errorHandler

    await setProps({ show: false })

    expect(errorHandler).not.toHaveBeenCalled()
    app.unmount()
  })

  test('should still dispose local i18n with __disposer on unmount', async () => {
    const vueI18nDisposeSpy = vi.fn()
    const vueI18nExtendSpy = vi.fn().mockReturnValue(vueI18nDisposeSpy)
    const i18n = createI18n({
      locale: 'en',
      messages: { en: {} }
    })

    const Child = defineComponent({
      i18n: {
        locale: 'en',
        messages: { en: { key: 'value' } }
      },
      template: '<p>{{ $t("key") }}</p>'
    })

    const Parent = defineComponent({
      components: { Child },
      props: {
        show: { type: Boolean, default: true }
      },
      template: '<Child v-if="show" />'
    })

    const { app, setProps } = await mount(Parent, i18n, {
      pluginOptions: {
        __vueI18nExtend: vueI18nExtendSpy
      } as any // eslint-disable-line @typescript-eslint/no-explicit-any
    })

    await setProps({ show: false })

    expect(vueI18nDisposeSpy).toHaveBeenCalled()
    app.unmount()
  })
})

describe('dollar prefixed API (component injections)', () => {
  const mockWarn = vi.spyOn(shared, 'warn')
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  mockWarn.mockImplementation(() => {})

  const messages = {
    en: {
      hello: 'hello world!',
      list: 'hello, {0}!',
      named: 'hello, {name}!',
      plural: 'no apples | one apple | {count} apples'
    },
    ja: {
      hello: 'こんにちは、世界！',
      list: 'こんにちは、{0}！',
      named: 'こんにちは、{name}！',
      plural: 'りんご無い | りんご1個 | りんご{count}個'
    }
  }

  test('composition mode', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages
    })
    const App = defineComponent({
      setup() {
        useI18n()
        return {}
      },
      template: `<div>
<p>{{ $t('hello') }}</p>
<p>{{ $t('list', ['world']) }}</p>
<p>{{ $t('named', { name: 'world' }) }}</p>
<p>{{ $t('plural', 0) }}</p>
<p>{{ $t('plural', 1, { locale: 'ja' }) }}</p>
<p>{{ $t('default', 'default message') }}</p>
<p>{{ $t('default', 'default {msg}', { named: { msg: 'msg' } }) }}</p>
<p>{{ $t('plural', ['many'], 4) }}</p>
<p>{{ $t('default', ['list msg'], 'default {0}') }}</p>
<p>{{ $t('list', ['世界'], { locale: 'ja' }) }}</p>
<p>{{ $t('plural', { count: 'many' }, 4) }}</p>
<p>{{ $t('default', { msg: 'named msg' }, 'default {msg}') }}</p>
<p>{{ $t('named', { name: '世界' }, { locale: 'ja' }) }}</p>
<p>{{ $t('hello', {}, { locale: 'en' }) }}</p>
<p>{{ $t('hello', [], { locale: 'ja' }) }}</p>
</div>`
    })
    const wrapper = await mount(App, i18n)

    expect(wrapper.html()).toEqual(
      '<div><p>hello world!</p><p>hello, world!</p><p>hello, world!</p><p>no apples</p><p>りんご1個</p><p>default message</p><p>default msg</p><p>4 apples</p><p>default list msg</p><p>こんにちは、世界！</p><p>many apples</p><p>default named msg</p><p>こんにちは、世界！</p><p>hello world!</p><p>こんにちは、世界！</p></div>'
    )
  })

  test('legacy mode', async () => {
    const i18n = createI18n({
      legacy: true,
      locale: 'en',
      messages
    })
    const App = defineComponent({
      template: `<div>
<p>{{ $t('hello') }}</p>
<p>{{ $t('list', ['world']) }}</p>
<p>{{ $t('named', { name: 'world' }) }}</p>
<p>{{ $t('plural', 0) }}</p>
<p>{{ $t('plural', 1, { locale: 'ja' }) }}</p>
<p>{{ $t('default', 'default message') }}</p>
<p>{{ $t('default', 'default {msg}', { named: { msg: 'msg' } }) }}</p>
<p>{{ $t('plural', ['many'], 4) }}</p>
<p>{{ $t('default', ['list msg'], 'default {0}') }}</p>
<p>{{ $t('list', ['世界'], { locale: 'ja' }) }}</p>
<p>{{ $t('plural', { count: 'many' }, 4) }}</p>
<p>{{ $t('default', { msg: 'named msg' }, 'default {msg}') }}</p>
<p>{{ $t('named', { name: '世界' }, { locale: 'ja' }) }}</p>
<p>{{ $t('hello', {}, { locale: 'en' }) }}</p>
<p>{{ $t('hello', [], { locale: 'ja' }) }}</p>
</div>`
    })
    const wrapper = await mount(App, i18n)

    expect(wrapper.html()).toEqual(
      '<div><p>hello world!</p><p>hello, world!</p><p>hello, world!</p><p>no apples</p><p>りんご1個</p><p>default message</p><p>default msg</p><p>4 apples</p><p>default list msg</p><p>こんにちは、世界！</p><p>many apples</p><p>default named msg</p><p>こんにちは、世界！</p><p>hello world!</p><p>こんにちは、世界！</p></div>'
    )
  })
})

test('`t` on Legacy API mode', async () => {
  const messages = {
    en: {
      hello: 'hello world!',
      list: 'hello, {0}!',
      named: 'hello, {name}!',
      plural: 'no apples | one apple | {count} apples'
    },
    ja: {
      hello: 'こんにちは、世界！',
      list: 'こんにちは、{0}！',
      named: 'こんにちは、{name}！',
      plural: 'りんご無い | りんご1個 | りんご{count}個'
    }
  }

  const i18n = createI18n({
    legacy: true,
    locale: 'en',
    messages
  })

  expect(i18n.global.t('hello')).toEqual('hello world!')
  expect(i18n.global.t('list', ['world'])).toEqual('hello, world!')
  expect(i18n.global.t('named', { name: 'world' })).toEqual('hello, world!')
  expect(i18n.global.t('plural', 0)).toEqual('no apples')
  expect(i18n.global.t('plural', 1)).toEqual('one apple')
  expect(i18n.global.t('default', 'default message')).toEqual('default message')
  expect(
    i18n.global.t('default', 'default {msg}', { named: { msg: 'msg' } })
  ).toEqual('default msg')
  expect(i18n.global.t('plural', ['many'], 4)).toEqual('4 apples')
  expect(i18n.global.t('default', ['list msg'], 'default {0}')).toEqual(
    'default list msg'
  )
  expect(i18n.global.t('list', ['世界'], { locale: 'ja' })).toEqual(
    'こんにちは、世界！'
  )
  expect(i18n.global.t('plural', { count: 'many' }, 4)).toEqual('many apples')
  expect(
    i18n.global.t('default', { msg: 'named msg' }, 'default {msg}')
  ).toEqual('default named msg')
  expect(i18n.global.t('named', { name: '世界' }, { locale: 'ja' })).toEqual(
    'こんにちは、世界！'
  )
  expect(i18n.global.t('hello', {}, { locale: 'en' })).toEqual('hello world!')
  expect(i18n.global.t('hello', [], { locale: 'ja' })).toEqual(
    'こんにちは、世界！'
  )
})

test('`t` on Composition API mode', async () => {
  const messages = {
    en: {
      hello: 'hello world!',
      list: 'hello, {0}!',
      named: 'hello, {name}!',
      plural: 'no apples | one apple | {count} apples'
    },
    ja: {
      hello: 'こんにちは、世界！',
      list: 'こんにちは、{0}！',
      named: 'こんにちは、{name}！',
      plural: 'りんご無い | りんご1個 | りんご{count}個'
    }
  }

  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    messages
  })

  expect(i18n.global.t('hello')).toEqual('hello world!')
  expect(i18n.global.t('list', ['world'])).toEqual('hello, world!')
  expect(i18n.global.t('named', { name: 'world' })).toEqual('hello, world!')
  expect(i18n.global.t('plural', 0)).toEqual('no apples')
  expect(i18n.global.t('plural', 1)).toEqual('one apple')
  expect(i18n.global.t('default', 'default message')).toEqual('default message')
  expect(
    i18n.global.t('default', 'default {msg}', { named: { msg: 'msg' } })
  ).toEqual('default msg')
  expect(i18n.global.t('plural', ['many'], 4)).toEqual('4 apples')
  expect(i18n.global.t('default', ['list msg'], 'default {0}')).toEqual(
    'default list msg'
  )
  expect(i18n.global.t('list', ['世界'], { locale: 'ja' })).toEqual(
    'こんにちは、世界！'
  )
  expect(i18n.global.t('plural', { count: 'many' }, 4)).toEqual('many apples')
  expect(
    i18n.global.t('default', { msg: 'named msg' }, 'default {msg}')
  ).toEqual('default named msg')
  expect(i18n.global.t('named', { name: '世界' }, { locale: 'ja' })).toEqual(
    'こんにちは、世界！'
  )
  expect(i18n.global.t('hello', {}, { locale: 'en' })).toEqual('hello world!')
  expect(i18n.global.t('hello', [], { locale: 'ja' })).toEqual(
    'こんにちは、世界！'
  )
})

describe('a local scope of useI18n in the Legacy API mode', () => {
  test('parent scope', async () => {
    const i18n = createI18n({
      legacy: true,
      locale: 'en',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    const Child = defineComponent({
      setup() {
        const { t } = useI18n({ useScope: 'parent' })
        return { t }
      },
      template: `<p>{{ t('world') }}</p>`
    })
    const App = defineComponent({
      components: { Child },
      setup() {
        useI18n({
          useScope: 'local',
          messages: { en: { world: 'world!' } }
        })
        return {}
      },
      template: `<Child />`
    })
    const { html } = await mount(App, i18n)

    expect(html()).toEqual('<p>world!</p>')
  })

  test('the i18n option comes first for the components', async () => {
    const i18n = createI18n({
      legacy: true,
      locale: 'en',
      messages: {
        en: {}
      }
    })

    const App = defineComponent({
      i18n: {
        messages: { en: { hello: 'option {name}' } }
      },
      setup() {
        const { t } = useI18n({
          useScope: 'local',
          messages: { en: { hello: 'local {name}' } }
        })
        return { t }
      },
      template: `<i18n-t tag="p" keypath="hello"><template #name>x</template></i18n-t><p>{{ t('hello', { name: 'x' }) }}</p>`
    })
    const { html } = await mount(App, i18n)

    // `<i18n-t>` uses the local scope of the `i18n` option, as `$t` does
    expect(html()).toEqual('<p>option x</p><p>local x</p>')
  })

  test('the i18n option of the root component comes first', async () => {
    const i18n = createI18n({
      legacy: true,
      locale: 'en',
      messages: {
        en: {}
      }
    })

    // the root component of the app itself (`mount()` puts a wrapper above
    // the component), whose `i18n` option is merged into the global scope
    const App = defineComponent({
      i18n: {
        messages: { en: { hello: 'option {name}' } }
      },
      setup() {
        useI18n({
          useScope: 'local',
          messages: { en: { hello: 'local {name}' } }
        })
        return {}
      },
      template: `<div><p v-t="{ path: 'hello', args: { name: 'x' } }"></p><i18n-t tag="p" keypath="hello"><template #name>x</template></i18n-t></div>`
    })
    const el = document.createElement('div')
    document.body.appendChild(el)
    const app = createApp(App)
    app.use(i18n)
    app.mount(el)
    await nextTick()

    expect(el.innerHTML).toEqual('<div><p>option x</p><p>option x</p></div>')
    app.unmount()
    el.remove()
  })
})
