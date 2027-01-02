import {
  compile,
  fallbackWithLocaleChain,
  registerLocaleFallbacker,
  registerMessageCompiler,
  registerMessageResolver,
  resolveValue
} from '@intlify/core-base'
import { renderToString } from '@vue/server-renderer'
import {
  createSSRApp,
  defineComponent,
  h,
  ref,
  resolveComponent,
  resolveDirective,
  withDirectives
} from 'vue'
import { createI18n, I18nT, useI18n } from '../src/index'

// utils
import * as shared from '@intlify/shared'
vi.mock('@intlify/shared', async () => {
  const actual = await vi.importActual<object>('@intlify/shared')
  return {
    ...actual,
    warnOnce: vi.fn()
  }
})

beforeAll(() => {
  registerMessageCompiler(compile)
  registerMessageResolver(resolveValue)
  registerLocaleFallbacker(fallbackWithLocaleChain)
})

test('composition mode', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    messages: {}
  })

  const App = defineComponent({
    setup() {
      const { t } = useI18n({
        locale: 'ja',
        inheritLocale: false,
        messages: {
          ja: { hello: 'こんにちは！' },
          en: { hello: 'hello!' }
        }
      })
      return () => h('p', t('hello'))
    }
  })
  const app = createSSRApp(App)
  app.use(i18n)

  expect(await renderToString(app)).toMatch(`<p>こんにちは！</p>`)
})

test('legacy mode', async () => {
  const mockWarn = vi.spyOn(shared, 'warnOnce')
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  mockWarn.mockImplementation(() => {})

  const i18n = createI18n({
    locale: 'ja',
    messages: {
      ja: { hello: 'こんにちは！' },
      en: { hello: 'hello!' }
    }
  })

  // NOTE: template: `<p>{{ $t('hello') }}</p>`
  const App = () => h('p', i18n.global.t('hello'))
  const app = createSSRApp(App)
  app.use(i18n)

  expect(await renderToString(app)).toMatch(`<p>こんにちは！</p>`)
})

test('composition mode: escapeParameter neutralizes script elements', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    escapeParameter: true,
    warnHtmlMessage: false,
    messages: {
      en: { hello: '<script>alert(1)</script>hello' }
    }
  })

  const App = defineComponent({
    setup() {
      const { t } = useI18n()
      return () => h('p', { innerHTML: t('hello') })
    }
  })
  const app = createSSRApp(App)
  app.use(i18n)

  // the browser runs a `<script>` in the HTML rendered on the server
  expect(await renderToString(app)).toBe('<p>&lt;script>alert(1)hello</p>')
})

test('legacy mode: escapeParameterHtml neutralizes script elements', async () => {
  const i18n = createI18n({
    locale: 'en',
    escapeParameterHtml: true,
    messages: {
      en: { hello: '<script>alert(1)</script>hello' }
    }
  })

  const App = () => h('p', { innerHTML: i18n.global.t('hello') })
  const app = createSSRApp(App)
  app.use(i18n)

  expect(await renderToString(app)).toBe('<p>&lt;script>alert(1)hello</p>')
})

test('composition mode: the local scopes use escapeParameter of createI18n', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    escapeParameter: true,
    warnHtmlMessage: false,
    messages: {}
  })
  const messages = { en: { hello: 'hello, <b>{name}</b>!' } }
  const name = '<i>kazupon</i>'

  const App = defineComponent({
    setup() {
      const { t } = useI18n({ messages })
      return () => h('p', { innerHTML: t('hello', { name }) })
    }
  })
  const app = createSSRApp(App)
  app.use(i18n)

  expect(await renderToString(app)).toBe(
    '<p>hello, <b>&lt;i&gt;kazupon&lt;&#x2F;i&gt;</b>!</p>'
  )
})

test('legacy mode: the local scopes use escapeParameterHtml of createI18n', async () => {
  const i18n = createI18n({
    locale: 'en',
    escapeParameterHtml: true,
    warnHtmlInMessage: 'off',
    messages: {}
  })
  const messages = { en: { hello: 'hello, <b>{name}</b>!' } }
  const name = '<i>kazupon</i>'

  // the `i18n` component option, and the `<i18n>` custom block
  const Option = defineComponent({
    i18n: { messages },
    render() {
      return h('p', { innerHTML: this.$t('hello', { name }) })
    }
  })
  const Block = defineComponent({
    __i18n: [
      {
        locale: '',
        resource: messages as any // eslint-disable-line @typescript-eslint/no-explicit-any
      }
    ],
    render() {
      return h('p', { innerHTML: this.$t('hello', { name }) })
    }
  })
  const app = createSSRApp({ render: () => [h(Option), h(Block)] })
  app.use(i18n)

  const escaped = '<p>hello, <b>&lt;i&gt;kazupon&lt;&#x2F;i&gt;</b>!</p>'
  expect(await renderToString(app)).toBe(`<!--[-->${escaped}${escaped}<!--]-->`)
})

test('composition mode: escapeParameter turns unclosed tags into text', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    escapeParameter: true,
    warnHtmlMessage: false,
    messages: {
      en: { tag: 'hello <a title="x', element: 'hello <textarea>x' }
    }
  })

  const App = defineComponent({
    setup() {
      const { t } = useI18n()
      return () => [
        h('p', { innerHTML: t('tag') }),
        h('p', { innerHTML: t('element') })
      ]
    }
  })
  const app = createSSRApp(App)
  app.use(i18n)

  // on the server, the rest of the page follows the translation, and would be read as a part of the tag
  expect(await renderToString(app)).toBe(
    '<!--[--><p>hello &lt;a title="x</p><p>hello &lt;textarea>x</p><!--]-->'
  )
})

test('legacy mode: escapeParameterHtml turns unclosed tags into text', async () => {
  const i18n = createI18n({
    locale: 'en',
    escapeParameterHtml: true,
    messages: {
      en: { tag: 'hello <a title="x' }
    }
  })

  const App = () => h('p', { innerHTML: i18n.global.t('tag') })
  const app = createSSRApp(App)
  app.use(i18n)

  expect(await renderToString(app)).toBe('<p>hello &lt;a title="x</p>')
})

test('component: i18n-t', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    messages: {}
  })

  const App = defineComponent({
    setup() {
      useI18n({
        locale: 'ja',
        inheritLocale: false,
        messages: {
          ja: { hello: 'こんにちは！' },
          en: { hello: 'hello!' }
        }
      })
      return () => h(resolveComponent('i18n-t'), { tag: 'p', keypath: 'hello' })
    }
    // template: `<i18n-t tag="p" keypath="hello"/>`
  })
  const app = createSSRApp(App)
  app.use(i18n)

  expect(await renderToString(app)).toMatch(`<p>こんにちは！</p>`)
})

test('component: i18n-t with slots', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    messages: { en: { named: 'Dear {name}, {name}!', list: '{0} or {1}' } }
  })

  const App = defineComponent(() => () => [
    h(I18nT, { tag: 'p', keypath: 'named' }, { name: () => h('b', 'Bob') }),
    h(I18nT, { tag: 'p', keypath: 'list' }, () => [
      h('i', 'tea'),
      h('b', 'coffee')
    ])
  ])
  const app = createSSRApp(App)
  app.use(i18n)

  // only the named slots have the comments of a fragment
  expect(await renderToString(app)).toBe(
    '<!--[--><p>Dear <!--[--><b>Bob</b><!--]-->, <!--[--><b>Bob</b><!--]-->!</p>' +
      '<p><i>tea</i> or <b>coffee</b></p><!--]-->'
  )
})

describe('custom directive: v-t', () => {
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

    const App = defineComponent({
      setup() {
        // <p v-t="'hello'"></p>
        const t = resolveDirective('t')
        return () => {
          return withDirectives(h('p'), [[t!, 'hello']])
        }
      }
    })
    const app = createSSRApp(App)
    app.use(i18n)

    expect(await renderToString(app)).toEqual('<p>hello!</p>')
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
    const app = createSSRApp(App)
    app.use(i18n)

    expect(await renderToString(app)).toEqual('<p>hello!</p>')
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
    const app = createSSRApp(App)
    app.use(i18n)

    expect(await renderToString(app)).toEqual('<p>こんにちは、kazupon！</p>')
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
    const app = createSSRApp(App)
    app.use(i18n)

    expect(await renderToString(app)).toEqual('<p>2 bananas</p>')
  })
})
