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

import { resolveWithKeyValue } from '@intlify/core-base'
import {
  createApp,
  defineComponent,
  defineCustomElement,
  getCurrentInstance,
  h,
  nextTick,
  ref
} from 'vue'
import { errorMessages, I18nErrorCodes } from '../src/errors'
import { createI18n, useI18n } from '../src/i18n'
import { DisposeSymbol } from '../src/symbols'
import { pluralRules as _pluralRules, mount, randStr } from './helper'

import type {
  LocaleFallbacker,
  MessageFunction,
  Path,
  PathValue,
  ResourceNode
} from '@intlify/core-base'
import type { App, ComponentOptions } from 'vue'
import type { Composer, ComposerInternalInstance } from '../src/composer'
import type { I18n, I18nInternal, UseI18nOptions } from '../src/i18n'

// allow any in error
const container = document.createElement('div')
document.body.appendChild(container)

beforeEach(() => {
  container.innerHTML = ''
})

test('createI18n with flat json messages', () => {
  const i18n = createI18n({
    flatJson: true,
    messages: {
      en: { 'mainMenu.buttonStart': 'Start!' }
    }
  })
  const messages = i18n.global.messages.value
  // @ts-ignore
  expect(messages.en.mainMenu.buttonStart).toEqual('Start!')
})

describe('useI18n', () => {
  let org: any
  let spy: any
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

  test('local scope honors fallbackRoot: false', async () => {
    const i18n = createI18n({
      locale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: { en: { title: 'Global title', menu: { about: 'About' } } }
    })

    const App = defineComponent({
      setup() {
        const { t, tm } = useI18n({
          useScope: 'local',
          fallbackRoot: false,
          messages: { en: { local: 'Local' } }
        })
        return { t, tm }
      },
      template: `<p>{{ t('title') }} / {{ t('local') }} / {{ tm('menu') }}</p>`
    })
    const { html } = await mount(App, i18n)

    expect(html()).toEqual('<p>title / Local / {}</p>')
  })

  test('local scope honors modifiers', async () => {
    // a modifier gets a vnode in `<i18n-t>`
    const wrap = (name: string) => (value: any, type: string) =>
      `${name}(${type === 'vnode' ? value.children : value})`
    const i18n = createI18n({
      locale: 'en',
      messages: {},
      modifiers: { mark: wrap('global') }
    })

    const App = defineComponent({
      setup() {
        const { t } = useI18n({
          useScope: 'local',
          messages: { en: { name: 'name', link: '@.mark:name' } },
          modifiers: { mark: wrap('local') }
        })
        return { t }
      },
      template: `<p>{{ t('link') }} / <i18n-t keypath="link" /></p>`
    })
    const { html } = await mount(App, i18n)

    expect(html()).toEqual('<p>local(name) / local(name)</p>')
  })

  describe('warning options of a local scope', () => {
    const quiet = { missingWarn: false, fallbackWarn: false, warnHtmlMessage: false }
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

  test('parent scope', async () => {
    const i18n = createI18n({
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
        ] as any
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
        ] as any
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
      // eslint-disable-next-line vue-composable/composable-placement
      useI18n({})
    } catch (e: any) {
      error = e.message
    }
    expect(error).toEqual(errorMessages[I18nErrorCodes.MUST_BE_CALL_SETUP_TOP])
  })

  test(errorMessages[I18nErrorCodes.NOT_INSTALLED], async () => {
    const i18n = createI18n({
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

  test(errorMessages[I18nErrorCodes.NOT_INSTALLED_WITH_PROVIDE], async () => {
    const randCusumerTag = `my-consumer-${randStr()}`
    const randProviderTag = `my-provider-${randStr()}`
    const Provider = defineCustomElement({
      setup() {
        createI18n({})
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

    expect(error).toEqual(errorMessages[I18nErrorCodes.NOT_INSTALLED_WITH_PROVIDE])
  })

  test(errorMessages[I18nErrorCodes.DUPLICATE_USE_I18N_CALLING], async () => {
    const i18n = createI18n({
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

    let error = ''
    const App = defineComponent({
      setup() {
        let message: string = ''
        let t: any
        try {
          const i18n = useI18n({
            messages: {
              en: {
                hi: 'hi!'
              }
            }
          })
          t = i18n.t
          const ret = useMyComposable()
          message = ret.message
        } catch (e: any) {
          error = e.message
        }
        return { t, message, error }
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
          <p>{{ error }}</p>
      `
    })
    await mount(App, i18n as any)
    expect(error).toBe(errorMessages[I18nErrorCodes.DUPLICATE_USE_I18N_CALLING])
  })

  describe('isolated scope', () => {
    test('basic', async () => {
      const i18n = createI18n({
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
      let composableResult: { status: string }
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

    test('does not provide itself to child components', async () => {
      const i18n = createI18n({})

      let isolatedComposer: Composer
      let childComposer: Composer
      const Child = defineComponent({
        setup() {
          childComposer = useI18n({ useScope: 'parent' })
          return {}
        },
        template: `<p>child</p>`
      })
      const App = defineComponent({
        components: { Child },
        setup() {
          isolatedComposer = useI18n({ useScope: 'isolated' })
          return {}
        },
        template: `<Child />`
      })
      await mount(App, i18n)

      expect(childComposer!).toBe(i18n.global)
      expect(childComposer!).not.toBe(isolatedComposer!)
    })

    test('inherits locale from global', async () => {
      const i18n = createI18n({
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
  })

  describe.each(['local', 'isolated'] as const)('%s scoped Composer contract', scope => {
    test('falls back to the root Composer', async () => {
      const i18n = createI18n({
        locale: 'en',
        messages: {
          en: { globalKey: 'from global' }
        }
      })

      let composer: unknown
      const App = defineComponent({
        setup() {
          composer = useI18n({
            useScope: scope,
            messages: {
              en: { localKey: `from ${scope}` }
            }
          })
          return {}
        },
        template: `<p>foo</p>`
      })
      await mount(App, i18n)

      expect((composer as Composer).t('localKey')).toBe(`from ${scope}`)
      expect((composer as Composer).t('globalKey')).toBe('from global')
    })

    test('resolves linked messages from the global Composer under a local parent', async () => {
      const i18n = createI18n({
        locale: 'en',
        messages: {
          en: { globalKey: 'from global' }
        }
      })
      // another instance, created after the one that the app uses
      createI18n({
        locale: 'en',
        messages: {
          en: { globalKey: 'from another instance' }
        }
      })

      let composer: unknown
      const Child = defineComponent({
        setup() {
          composer = useI18n({
            useScope: scope,
            messages: {
              en: { linked: '@:globalKey' }
            }
          })
          return {}
        },
        template: `<p>foo</p>`
      })
      const App = defineComponent({
        components: { Child },
        setup() {
          useI18n({
            messages: {
              en: { parentKey: 'from parent' }
            }
          })
          return {}
        },
        template: `<Child />`
      })
      await mount(App, i18n)

      expect((composer as Composer).t('linked')).toBe('from global')
    })

    test('inherits runtime dependencies', async () => {
      const messageCompiler = vi.fn((message: string | ResourceNode): MessageFunction => {
        const source = typeof message === 'string' ? message : 'resource'
        return () => `compiled: ${source}`
      })
      const messageResolver = vi.fn(
        (messages: unknown, path: Path): PathValue => (messages as Record<string, PathValue>)[path]
      )
      const localeFallbacker = vi.fn(
        (_context: unknown, _fallbackLocale: unknown, start: string) => [start]
      )
      const i18n = createI18n({
        locale: 'en',
        messageCompiler,
        messageResolver,
        localeFallbacker: localeFallbacker as LocaleFallbacker
      })

      let translated = ''
      const App = defineComponent({
        setup() {
          const composer = useI18n({
            useScope: scope,
            messages: {
              en: { message: 'hello' }
            }
          })
          translated = composer.t('message')
          return {}
        },
        template: `<p>foo</p>`
      })
      await mount(App, i18n)

      expect(translated).toBe('compiled: hello')
      expect(messageCompiler).toHaveBeenCalled()
      expect(messageResolver).toHaveBeenCalled()
      expect(localeFallbacker).toHaveBeenCalled()
    })

    test('ignores flatJson with the inherited message resolver', async () => {
      const i18n = createI18n({ locale: 'en', messageResolver: resolveWithKeyValue })
      let messages: unknown
      const App = defineComponent({
        setup() {
          const composer = useI18n({ useScope: scope, flatJson: true })
          composer.setLocaleMessage('en', { 'a.b': 'set' })
          composer.mergeLocaleMessage('en', { 'c.d': 'merged' })
          messages = composer.getLocaleMessage('en')
          return () => h('div')
        }
      })
      await mount(App, i18n)

      expect(messages).toEqual({ 'a.b': 'set', 'c.d': 'merged' })
    })

    test('extends and disposes with its scope', async () => {
      const composerDispose = vi.fn()
      const composerExtend = vi.fn(() => composerDispose)
      const i18n = createI18n({})
      const i18nInternal = i18n as unknown as I18nInternal

      let composer: ComposerInternalInstance
      let uid = -1
      const App = defineComponent({
        name: 'ScopedComposer',
        setup() {
          const instance = getCurrentInstance()
          if (instance == null) {
            throw new Error()
          }
          uid = instance.uid
          composer = useI18n({ useScope: scope }) as ComposerInternalInstance
          return {}
        },
        template: `<p>foo</p>`
      })
      const { app } = await mount(App, i18n, {
        pluginOptions: {
          __composerExtend: composerExtend
        } as any
      })

      expect(composerExtend).toHaveBeenCalledOnce()
      expect(composerExtend).toHaveBeenCalledWith(composer!)
      expect(composer![DisposeSymbol]).toBe(composerDispose)
      if (scope === 'local') {
        expect(i18nInternal.__getInstance(uid)).toEqual({
          composer: composer!,
          label: 'ScopedComposer'
        })
      } else {
        expect(i18nInternal.__getInstance(uid)).toBeNull()
      }

      app.unmount()

      expect(i18nInternal.__getInstance(uid)).toBeNull()
      expect(composerDispose).toHaveBeenCalledOnce()
      expect(composer![DisposeSymbol]).toBeUndefined()
    })
  })
})

test('reuse i18n instance after dispose', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: { hello: 'Hello' },
      de: { hello: 'Hallo' }
    }
  })

  // First app: mount, verify, unmount (unmount triggers dispose via install wrapper)
  const App1 = defineComponent({
    setup() {
      const { t } = useI18n()
      return { t }
    },
    template: '<p>{{ t("hello") }}</p>'
  })
  const app1 = createApp(App1)
  app1.use(i18n)
  const el1 = document.createElement('div')
  document.body.appendChild(el1)
  app1.mount(el1)
  expect(i18n.global.t('hello')).toEqual('Hello')
  // unmount triggers dispose (globalScope.stop())
  app1.unmount()
  el1.remove()

  // Second app: mount same i18n, should still work
  const App2 = defineComponent({
    setup() {
      const { t } = useI18n()
      return { t }
    },
    template: '<p>{{ t("hello") }}</p>'
  })
  const app2 = createApp(App2)
  app2.use(i18n)
  const el2 = document.createElement('div')
  document.body.appendChild(el2)
  app2.mount(el2)

  expect(i18n.global.t('hello')).toEqual('Hello')
  i18n.global.locale.value = 'de'
  expect(i18n.global.t('hello')).toEqual('Hallo')

  app2.unmount()
  el2.remove()
})

test('slot reactivity', async () => {
  let org: any
  let spy: any
  beforeEach(() => {
    org = console.warn
    spy = vi.fn()
    console.warn = spy
  })
  afterEach(() => {
    console.warn = org
  })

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
          <i18n-t keypath='hello' />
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
  const { html } = await mount(App, i18n as any)
  expect(html()).toMatchSnapshot('ja')
  i18n.global.locale.value = 'en'
  await nextTick()
  expect(html()).toMatchSnapshot('en')
})

test('multi instance', async () => {
  const i18n1 = createI18n({
    locale: 'en',
    messages: {
      en: {
        root: 'A'
      }
    }
  })
  const i18n2 = createI18n({
    locale: 'en',
    messages: {
      en: {
        root: 'B'
      }
    }
  })

  const App = defineComponent({
    setup() {
      const i18n = useI18n({
        locale: 'en',
        messages: {
          en: {
            linked: '@:root'
          }
        }
      })
      return { ...i18n }
    },
    template: `<p>{{ t('linked') }}</p>`
  })
  const { app: app1, html: html1 } = await mount(App, i18n1)
  const { app: app2, html: html2 } = await mount(App, i18n2)

  expect(app1.__VUE_I18N_SYMBOL__).not.toEqual(app2.__VUE_I18N_SYMBOL__)
  expect(i18n1.global).not.toEqual(i18n2.global)
  expect(html1()).toEqual('<p>A</p>')
  expect(html2()).toEqual('<p>B</p>')
})

test('merge useI18n resources to global scope', async () => {
  const i18n = createI18n({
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

test('ignores flatJson when merging global messages and custom blocks with a resolver', async () => {
  const i18n = createI18n({
    locale: 'en',
    flatJson: true,
    messageResolver: resolveWithKeyValue
  })
  const App = defineComponent({
    __i18nGlobal: [{ locale: 'en', resource: { 'c.d': 'block' } }],
    setup() {
      useI18n({ useScope: 'global', messages: { en: { 'a.b': 'global' } } })
      return () => h('div')
    }
  })
  await mount(App, i18n)

  expect(i18n.global.getLocaleMessage('en')).toEqual({ 'a.b': 'global', 'c.d': 'block' })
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

test('merge i18n custom blocks to global scope', async () => {
  const i18n = createI18n({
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

describe('custom pluralization', () => {
  const mockWarn = vi.spyOn(shared, 'warnOnce')

  mockWarn.mockImplementation(() => {})

  test('pluralization', async () => {
    const i18n = createI18n({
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

  test('custom block', async () => {
    const i18n = createI18n({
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
    const i18n = createI18n({ locale: 'en' })
    expect(i18n.install(createApp({}))).toBeUndefined()
  })

  test('throw an error from app.use', () => {
    const i18n = createI18n({ locale: 'en' })
    const app = createApp({})
    // another plugin has defined `$t`, so vue-i18n cannot define it
    Object.defineProperty(app.config.globalProperties, '$t', { value: () => '' })
    expect(() => app.use(i18n)).toThrow(TypeError)
  })
})

test('Composer & VueI18n extend hooking', async () => {
  const composerDisposeSpy = vi.fn()
  let counter = 0
  const composerExtendSpy = vi.fn().mockImplementation((composer: Composer) => {
    counter += 1
    ;(composer as any).foo = ref(`foo${counter}`)
    return composerDisposeSpy
  })
  const vueI18nExtendSpy = vi.fn()
  const i18n = createI18n({})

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
    } as any
  })

  // Check that global is not extended
  expect((i18n.global as any).foo).toBeUndefined()

  expect(html()).toBe('<p></p><p class="child">foo1</p><p class="grand-child">foo2</p>')
  expect(composerExtendSpy).toHaveBeenCalledTimes(2)
  expect(vueI18nExtendSpy).not.toHaveBeenCalled()

  // dispose checking
  app.unmount()
  expect(composerDisposeSpy).toHaveBeenCalledTimes(2)
})

test('dollar prefixed API (component injections)', async () => {
  const mockWarn = vi.spyOn(shared, 'warn')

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

  const i18n = createI18n({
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

test('`t`', async () => {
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
    locale: 'en',
    messages
  })

  expect(i18n.global.t('hello')).toEqual('hello world!')
  expect(i18n.global.t('list', ['world'])).toEqual('hello, world!')
  expect(i18n.global.t('named', { name: 'world' })).toEqual('hello, world!')
  expect(i18n.global.t('plural', 0)).toEqual('no apples')
  expect(i18n.global.t('plural', 1)).toEqual('one apple')
  expect(i18n.global.t('default', 'default message')).toEqual('default message')
  expect(i18n.global.t('default', 'default {msg}', { named: { msg: 'msg' } })).toEqual(
    'default msg'
  )
  expect(i18n.global.t('plural', ['many'], 4)).toEqual('4 apples')
  expect(i18n.global.t('default', ['list msg'], 'default {0}')).toEqual('default list msg')
  expect(i18n.global.t('list', ['世界'], { locale: 'ja' })).toEqual('こんにちは、世界！')
  expect(i18n.global.t('plural', { count: 'many' }, 4)).toEqual('many apples')
  expect(i18n.global.t('default', { msg: 'named msg' }, 'default {msg}')).toEqual(
    'default named msg'
  )
  expect(i18n.global.t('named', { name: '世界' }, { locale: 'ja' })).toEqual('こんにちは、世界！')
  expect(i18n.global.t('hello', {}, { locale: 'en' })).toEqual('hello world!')
  expect(i18n.global.t('hello', [], { locale: 'ja' })).toEqual('こんにちは、世界！')
})
