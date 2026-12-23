/**
 * @vitest-environment jsdom
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
// allow any in error
/* eslint-disable @typescript-eslint/no-empty-function */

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
  resolveValue
} from '@intlify/core-base'
import { format } from '@intlify/shared'
import {
  BaseTransition,
  defineComponent,
  h,
  nextTick,
  reactive,
  ref,
  resolveDirective,
  watch,
  withDirectives
} from 'vue'
import { errorMessages, I18nErrorCodes } from '../src/errors'
import { createI18n, useI18n } from '../src/index'
import { mount } from './helper'

beforeAll(() => {
  registerMessageCompiler(compile)
  registerMessageResolver(resolveValue)
  registerLocaleFallbacker(fallbackWithLocaleChain)
})

describe('basic', () => {
  test('literal', async () => {
    const i18n = createI18n({
      locale: 'en',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    const App = defineComponent({
      setup() {
        // <p v-t="'hello'"></p>
        const t = resolveDirective('t')
        return () => {
          return withDirectives(h('p'), [[t!, 'hello']])
        }
      }
    })
    const wrapper = await mount(App, i18n)

    expect(wrapper.html()).toEqual('<p>hello!</p>')
  })

  test('binding', async () => {
    const i18n = createI18n({
      locale: 'en',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    const App = defineComponent({
      setup() {
        // <p v-t="msg"></p>
        const msg = ref('hello')
        const t = resolveDirective('t')
        return () => {
          return withDirectives(h('p'), [[t!, msg.value]])
        }
      }
    })
    const wrapper = await mount(App, i18n)

    expect(wrapper.html()).toEqual('<p>hello!</p>')
  })
})

test('object literal', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: {
        hello: 'hello, {name}!'
      },
      ja: {
        hello: 'こんにちは、{name}！'
      }
    }
  })

  const App = defineComponent({
    setup() {
      // <p v-t="{ path: 'hello', locale: 'ja', args: { name: name.value } }"></p>
      const name = ref('kazupon')
      const t = resolveDirective('t')
      return () => {
        return withDirectives(h('p'), [
          [t!, { path: 'hello', locale: 'ja', args: { name: name.value } }]
        ])
      }
    }
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual('<p>こんにちは、kazupon！</p>')
})

test('plural', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: {
        banana: 'no bananas | {n} banana | {n} bananas'
      }
    }
  })

  const App = defineComponent({
    setup() {
      // <p v-t="{ path: 'banana', choice: 2 }"></p>
      const t = resolveDirective('t')
      return () => {
        return withDirectives(h('p'), [[t!, { path: 'banana', choice: 2 }]])
      }
    }
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual('<p>2 bananas</p>')
})

test('legacy mode', async () => {
  const mockWarn = vi.spyOn(shared, 'warnOnce')
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  mockWarn.mockImplementation(() => {})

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
    setup() {
      // <p v-t="'hello'"></p>
      const t = resolveDirective('t')
      return () => {
        return withDirectives(h('p'), [[t!, 'hello']])
      }
    }
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual('<p>hello!</p>')
})

test('fallback to global scope', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: {
        hello: 'hello!'
      }
    }
  })

  const Child = defineComponent({
    setup() {
      // <p v-t="'hello'"></p>
      const t = resolveDirective('t')
      return () => {
        return withDirectives(h('p'), [[t!, 'hello']])
      }
    }
  })

  const App = defineComponent({
    setup() {
      return () => h('div', [h(Child)])
    }
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual('<div><p>hello!</p></div>')
})

test('using in template', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: {
        hello: 'hello!'
      }
    }
  })

  const App = defineComponent({
    template: `<p v-t="'hello'"></p>`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual('<p>hello!</p>')
})

describe('errors', () => {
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

  test(errorMessages[I18nErrorCodes.REQUIRED_VALUE], async () => {
    const i18n = createI18n({
      locale: 'en',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    const App = defineComponent({
      setup() {
        // <p v-t="{ locale: 'ja' }"></p>
        const t = resolveDirective('t')
        return () => {
          return withDirectives(h('p'), [[t!, { locale: 'ja' }]])
        }
      }
    })

    let error: Error | null = null
    try {
      await mount(App, i18n)
    } catch (e: any) {
      error = e
    }
    expect(error!.message).toEqual(
      format(errorMessages[I18nErrorCodes.REQUIRED_VALUE], 'path')
    )
  })

  test(errorMessages[I18nErrorCodes.INVALID_VALUE], async () => {
    const i18n = createI18n({
      locale: 'en',
      messages: {
        en: {
          hello: 'hello!'
        }
      }
    })

    const App = defineComponent({
      setup() {
        // <p v-t="1"></p>
        const t = resolveDirective('t')
        return () => withDirectives(h('p'), [[t!, 1]])
      }
    })

    let error: Error | null = null
    try {
      await mount(App, i18n)
    } catch (e: any) {
      error = e
    }
    expect(error!.message).toEqual(errorMessages[I18nErrorCodes.INVALID_VALUE])
  })
})

/* eslint-enable @typescript-eslint/no-empty-function */

test('a local scope of useI18n in the Legacy API mode', async () => {
  const mockWarn = vi.spyOn(shared, 'warnOnce')
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  mockWarn.mockImplementation(() => {})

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
    setup() {
      useI18n({
        useScope: 'local',
        messages: { en: { hello: 'local hello!' } }
      })
      // <p v-t="'hello'"></p>
      const t = resolveDirective('t')
      return () => {
        return withDirectives(h('p'), [[t!, 'hello']])
      }
    }
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual('<p>local hello!</p>')
})

describe('updates the text', () => {
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
  const create = (options: Record<string, unknown> = {}) =>
    createI18n({
      legacy: false,
      locale: 'en',
      fallbackLocale: 'fr',
      missingWarn: false,
      fallbackWarn: false,
      messages: {
        en: { hello: 'hello', nested: { hello: 'nested' }, count: 'n: {n}' },
        ja: { hello: 'こんにちは' },
        fr: { only: 'fr' },
        de: { only: 'de' }
      },
      ...options
    } as any) as any

  test.each<[string, string, (composer: any) => void, string]>([
    ['locale', 'hello', c => (c.locale.value = 'ja'), 'こんにちは'],
    ['fallbackLocale', 'only', c => (c.fallbackLocale.value = 'de'), 'de'],
    [
      'setLocaleMessage()',
      'hello',
      c => c.setLocaleMessage('en', { hello: 'hi' }),
      'hi'
    ],
    [
      'setLocaleMessage() of the fallback locale',
      'only',
      c => c.setLocaleMessage('fr', { only: 'new' }),
      'new'
    ],
    [
      'mergeLocaleMessage()',
      'hello',
      c => c.mergeLocaleMessage('en', { hello: 'hi' }),
      'hi'
    ],
    [
      'mergeLocaleMessage() of a nested message',
      'nested.hello',
      c => c.mergeLocaleMessage('en', { nested: { hello: 'hi' } }),
      'hi'
    ],
    [
      'mergeLocaleMessage() of a missing message',
      'later',
      c => c.mergeLocaleMessage('en', { later: 'hi' }),
      'hi'
    ]
  ])('%s', async (_, key, change, expected) => {
    const i18n = create()
    const App = defineComponent({
      setup: () => ({ key }),
      template: `<p v-t="key"></p>`
    })
    const wrapper = await mount(App, i18n)

    change(i18n.global)
    await nextTick()
    expect(wrapper.html()).toEqual(`<p>${expected}</p>`)
  })

  test('in a slot', async () => {
    const i18n = create()
    const Box = defineComponent({ template: `<div><slot /></div>` })
    const App = defineComponent({
      components: { Box },
      template: `<Box><p v-t="'hello'"></p></Box>`
    })
    const wrapper = await mount(App, i18n)

    i18n.global.locale.value = 'ja'
    await nextTick()
    expect(wrapper.html()).toEqual('<div><p>こんにちは</p></div>')

    i18n.global.mergeLocaleMessage('ja', { hello: 'やあ' })
    await nextTick()
    expect(wrapper.html()).toEqual('<div><p>やあ</p></div>')
  })

  test('messages of the global scope, from a local scope', async () => {
    const i18n = create()
    const App = defineComponent({
      setup() {
        useI18n({ messages: { en: { local: 'local' } } })
      },
      template: `<p v-t="'hello'"></p>`
    })
    const wrapper = await mount(App, i18n)

    i18n.global.setLocaleMessage('en', { hello: 'hi' })
    await nextTick()
    expect(wrapper.html()).toEqual('<p>hi</p>')
  })

  test('the Legacy API mode', async () => {
    const i18n = create({ legacy: true })
    const App = defineComponent({ template: `<p v-t="'hello'"></p>` })
    const wrapper = await mount(App, i18n)

    i18n.global.setLocaleMessage('en', { hello: 'hi' })
    await nextTick()
    expect(wrapper.html()).toEqual('<p>hi</p>')
  })

  test('the value, and a property of reactive arguments', async () => {
    const i18n = create()
    const args = reactive({ n: 1 })
    const value = ref<unknown>({ path: 'count', args })
    const App = defineComponent({
      setup: () => ({ value }),
      template: `<p v-t="value"></p>`
    })
    const wrapper = await mount(App, i18n)

    args.n = 2
    await nextTick()
    expect(wrapper.html()).toEqual('<p>n: 2</p>')

    value.value = 'hello'
    await nextTick()
    expect(wrapper.html()).toEqual('<p>hello</p>')

    // the new value is tracked
    i18n.global.mergeLocaleMessage('en', { hello: 'hi' })
    await nextTick()
    expect(wrapper.html()).toEqual('<p>hi</p>')
  })

  test('without a render loop, for arguments that differ in every render', async () => {
    const i18n = create()
    const count = ref(0)
    let renders = 0
    const App = defineComponent({
      setup: () => ({ count, next: () => ++renders }),
      template: `<div>{{ count }}<p v-t="{ path: 'count', args: { n: next() } }"></p></div>`
    })
    const wrapper = await mount(App, i18n)

    count.value++
    await nextTick()
    expect(wrapper.html()).toEqual('<div>1<p>n: 2</p></div>')
    expect(renders).toBe(2)
  })

  test('before the post-flush watchers of the application', async () => {
    const i18n = create()
    const seen: (string | null)[] = []
    const App = defineComponent({
      setup() {
        const el = ref<HTMLElement>()
        watch(i18n.global.locale, () => seen.push(el.value!.textContent), {
          flush: 'post'
        })
        return { el }
      },
      template: `<p ref="el" v-t="'hello'"></p>`
    })
    await mount(App, i18n)

    i18n.global.locale.value = 'ja'
    await nextTick()
    expect(seen).toEqual(['こんにちは'])
  })

  test('not in an element that leaves with `<Transition>`', async () => {
    const i18n = create()
    let leaving: Element | undefined
    const Fade = defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h(
            BaseTransition,
            {
              // with `done`, the element stays until it is called
              // eslint-disable-next-line @typescript-eslint/no-unused-vars
              onLeave: (el: any, done: () => void) => {
                leaving = el as Element
              }
            },
            slots
          )
    })
    const App = defineComponent({
      components: { Fade },
      template: `<Fade><p :key="$i18n.locale" v-t="'hello'"></p></Fade>`
    })
    const wrapper = await mount(App, i18n)

    i18n.global.locale.value = 'ja'
    await nextTick()
    expect(leaving!.textContent).toBe('hello')
    expect(wrapper.html()).toEqual('<p>hello</p><p>こんにちは</p>')
  })

  test('without translating the old key, when the key changes at the same time', async () => {
    const missing = vi.fn<(locale: string, key: string) => string>(
      (_, key) => key
    )
    const i18n = create({ missing })
    const key = ref('hello')
    const App = defineComponent({
      setup: () => ({ key }),
      template: `<p v-t="key"></p>`
    })
    const wrapper = await mount(App, i18n)

    i18n.global.setLocaleMessage('en', { renamed: 'hi' })
    key.value = 'renamed'
    await nextTick()
    expect(wrapper.html()).toEqual('<p>hi</p>')
    expect(missing).not.toHaveBeenCalled()
  })

  test('an error of a translation goes to `onErrorCaptured()`', async () => {
    let failing = false
    const missing = (): string => {
      if (failing) {
        throw new Error('missing')
      }
      return 'text'
    }
    const i18n = create({ missing })
    const captured = vi.fn<(error: Error, info: string) => void>()
    const Child = defineComponent({ template: `<p v-t="'none'"></p>` })
    const App = defineComponent({
      components: { Child },
      errorCaptured(error: any, _instance: any, info: string) {
        captured(error, info)
        return false
      },
      template: `<Child />`
    })
    const wrapper = await mount(App, i18n)

    failing = true
    i18n.global.locale.value = 'ja'
    await nextTick()
    expect(captured).toHaveBeenCalledTimes(1)
    expect(captured).toHaveBeenCalledWith(
      new Error('missing'),
      'directive hook'
    )
    // the text is kept
    expect(wrapper.html()).toEqual('<p>text</p>')
  })

  test('once for each change', async () => {
    const missing = vi.fn(() => 'text')
    const i18n = create({ missing, fallbackLocale: false })
    const count = ref(0)
    const App = defineComponent({
      setup: () => ({ count }),
      template: `<div>{{ count }}<p v-t="{ path: 'none' }"></p></div>`
    })
    await mount(App, i18n)
    expect(missing).toHaveBeenCalledTimes(1)

    count.value++
    await nextTick()
    expect(missing).toHaveBeenCalledTimes(2)

    count.value++
    i18n.global.locale.value = 'ja'
    await nextTick()
    expect(missing).toHaveBeenCalledTimes(3)
  })

  test('after more than 100 post-flush watchers that change each other', async () => {
    const i18n = create()
    i18n.global.setLocaleMessage('en', { count: 'en {n}' })
    i18n.global.setLocaleMessage('ja', { count: 'ja {n}' })
    const items = Array.from({ length: 110 }, () => reactive({ n: 0 }))
    const App = defineComponent({
      setup() {
        items.slice(1).forEach((item, i) => {
          watch(
            () => items[i].n,
            n => {
              item.n = n
            },
            { flush: 'post' }
          )
        })
        return { items }
      },
      template: `<p v-for="item in items" v-t="{ path: 'count', args: item }"></p>`
    })
    const wrapper = await mount(App, i18n)
    const texts = (): Set<string | null> =>
      new Set(
        Array.from(wrapper.rootEl.querySelectorAll('p'), p => p.textContent)
      )

    items[0].n = 1
    await nextTick()
    expect(texts()).toEqual(new Set(['en 1']))

    i18n.global.locale.value = 'ja'
    await nextTick()
    expect(texts()).toEqual(new Set(['ja 1']))
  })

  describe('after an error of a translation', () => {
    // the translation of a missing message fails while `failing` is `true`
    let failing: boolean
    const missing = (): string => {
      if (failing) {
        throw new Error('missing')
      }
      return 'text'
    }

    test('of a new value, with that value', async () => {
      failing = false
      const i18n = create({ missing })
      const key = ref('hello')
      const Child = defineComponent({
        props: { path: String },
        template: `<p v-t="path"></p>`
      })
      const App = defineComponent({
        components: { Child },
        setup: () => ({ key }),
        errorCaptured: () => false,
        template: `<Child :path="key" />`
      })
      const wrapper = await mount(App, i18n)

      failing = true
      key.value = 'none'
      await nextTick()
      expect(wrapper.html()).toEqual('<p>hello</p>')

      failing = false
      i18n.global.locale.value = 'ja'
      await nextTick()
      expect(wrapper.html()).toEqual('<p>text</p>')
    })

    test('in the first translation, which is reported once', async () => {
      failing = true
      const i18n = create({ missing })
      const captured = vi.fn<() => void>()
      const Child = defineComponent({ template: `<p v-t="'none'"></p>` })
      const App = defineComponent({
        components: { Child },
        errorCaptured: () => captured(),
        template: `<Child />`
      })

      await expect(mount(App, i18n)).rejects.toThrow('missing')
      expect(captured).toHaveBeenCalledTimes(1)
    })

    test('in a slot, which goes to the component that renders the slot', async () => {
      failing = true
      const i18n = create({ missing })
      const captured = vi.fn<() => boolean>(() => false)
      const Inner = defineComponent({ template: `<div><slot /></div>` })
      const Boundary = defineComponent({
        components: { Inner },
        errorCaptured: () => captured(),
        template: `<Inner><slot /></Inner>`
      })
      const App = defineComponent({
        components: { Boundary },
        template: `<Boundary><p v-t="'none'"></p></Boundary>`
      })
      await mount(App, i18n)
      expect(captured).toHaveBeenCalledTimes(1)
    })

    test('whose handler changes the locale', async () => {
      failing = false
      const i18n = create({ missing })
      const App = defineComponent({
        components: { Child: { template: `<p v-t="'none'"></p>` } },
        errorCaptured() {
          failing = false
          i18n.global.locale.value = 'en'
          return false
        },
        template: `<Child />`
      })
      i18n.global.setLocaleMessage('en', { none: 'handled' })
      const wrapper = await mount(App, i18n)
      expect(wrapper.html()).toEqual('<p>handled</p>')

      i18n.global.setLocaleMessage('en', { none: 'handled again' })
      failing = true
      i18n.global.locale.value = 'ja'
      await nextTick()
      expect(wrapper.html()).toEqual('<p>handled again</p>')

      // the next change is written too
      i18n.global.locale.value = 'ja'
      await nextTick()
      expect(wrapper.html()).toEqual('<p>text</p>')
    })

    test('whose handler changes the locale, before the watchers and the hooks of the application', async () => {
      failing = false
      const i18n = create({ missing })
      i18n.global.setLocaleMessage('en', { none: 'handled', other: 'other' })
      i18n.global.setLocaleMessage('ja', { other: 'その他' })
      const count = ref(0)
      const seen: string[] = []
      const text = (): string => wrapper.rootEl.textContent!
      const Counter = defineComponent({
        setup: () => ({ count }),
        updated: () => seen.push(`updated ${text()}`),
        template: `<i :title="count"></i>`
      })
      const App = defineComponent({
        components: {
          Counter,
          Child: { template: `<p v-t="'other'"></p><p v-t="'none'"></p>` }
        },
        setup() {
          watch(count, () => seen.push(`watch ${text()}`), { flush: 'post' })
        },
        errorCaptured() {
          i18n.global.locale.value = 'en'
          return false
        },
        template: `<Counter /><Child />`
      })
      const wrapper = await mount(App, i18n)

      failing = true
      count.value++
      i18n.global.locale.value = 'ja'
      await nextTick()
      expect(seen.sort()).toEqual([
        'updated otherhandled',
        'watch otherhandled'
      ])
    })

    test('whose handler changes to a locale that fails each time', async () => {
      failing = false
      const i18n = create({ missing })
      const locale = i18n.global.locale as unknown as { value: string }
      i18n.global.setLocaleMessage('en', { none: 'handled' })
      let errors = 0
      const App = defineComponent({
        components: {
          Child: { template: `<p v-t="'none'"></p><p v-t="'none'"></p>` }
        },
        errorCaptured() {
          // do not hang without the limit
          if (++errors < 1000) {
            locale.value = locale.value === 'ja' ? 'fr' : 'ja'
          }
          return false
        },
        template: `<Child />`
      })
      const wrapper = await mount(App, i18n)

      failing = true
      locale.value = 'ja'
      await nextTick()
      expect(errors).toBe(200)

      // the next change is written, and its error is reported
      locale.value = 'en'
      await nextTick()
      expect(wrapper.html()).toEqual('<p>handled</p><p>handled</p>')
      errors = 1000
      locale.value = 'ja'
      await nextTick()
      expect(errors).toBe(1002)
    })

    test('that nothing handles, without stopping the post-flush jobs', async () => {
      failing = false
      const i18n = create({ missing })
      const reject = vi
        .spyOn(Promise, 'reject')
        .mockImplementation(() => new Promise<never>(() => {}))
      const seen: string[] = []
      const App = defineComponent({
        setup() {
          watch(i18n.global.locale, locale => seen.push(locale as string), {
            flush: 'post'
          })
        },
        template: `<p v-t="'none'"></p>`
      })
      await mount(App, i18n)

      failing = true
      i18n.global.locale.value = 'ja'
      await nextTick()
      failing = false
      i18n.global.locale.value = 'en'
      await nextTick()
      const errors = reject.mock.calls.map(([error]) => error)
      reject.mockRestore()

      expect(errors).toEqual([new Error('missing')])
      expect(seen).toEqual(['ja', 'en'])
    })
  })
})
