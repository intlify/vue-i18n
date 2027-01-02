import { renderToString } from '@vue/server-renderer'
import { createSSRApp, defineComponent, h, resolveComponent } from 'vue'
import { I18nT, createI18n, useI18n } from '../src/index'

// @ts-ignore -- NOTE(kazupon): import mock
// utils
vi.mock('@intlify/shared', async () => {
  const actual = await vi.importActual<object>('@intlify/shared')
  return {
    ...actual,
    warnOnce: vi.fn()
  }
})

test('ssr', async () => {
  const i18n = createI18n({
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

test('component: i18n-t', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {}
  })

  const App = defineComponent({
    setup() {
      useI18n({
        locale: 'ja',
        inheritLocale: false,
        messages: {
          ja: { hello: 'やあ！' },
          en: { hello: 'hi!' }
        }
      })
      return () => h(resolveComponent('i18n-t'), { tag: 'p', keypath: 'hello' })
    }
    // template: `<i18n-t tag="p" keypath="hello"/>`
  })
  const app = createSSRApp(App)
  app.use(i18n)

  expect(await renderToString(app)).toMatch(`<p>やあ！</p>`)
})

test('component: i18n-t with slots', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages: { en: { named: 'Dear {name}, {name}!', list: '{0} or {1}' } }
  })

  const App = defineComponent(() => () => [
    h(I18nT, { tag: 'p', keypath: 'named' }, { name: () => h('b', 'Bob') }),
    h(I18nT, { tag: 'p', keypath: 'list' }, () => [h('i', 'tea'), h('b', 'coffee')])
  ])
  const app = createSSRApp(App)
  app.use(i18n)

  // only the named slots have the comments of a fragment
  expect(await renderToString(app)).toBe(
    '<!--[--><p>Dear <!--[--><b>Bob</b><!--]-->, <!--[--><b>Bob</b><!--]-->!</p>' +
      '<p><i>tea</i> or <b>coffee</b></p><!--]-->'
  )
})

test('escapeParameter: neutralize script elements in v-html', async () => {
  const i18n = createI18n({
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

test('escapeParameter: the local scopes use the setting of createI18n', async () => {
  const i18n = createI18n({
    locale: 'en',
    escapeParameter: true,
    warnHtmlMessage: false,
    messages: {}
  })
  const messages = { en: { hello: 'hello, <b>{name}</b>!' } }
  const name = '<i>kazupon</i>'

  const Child = defineComponent({
    setup() {
      const { t } = useI18n({ messages })
      return () => h('p', { innerHTML: t('hello', { name }) })
    }
  })
  const App = defineComponent({
    setup() {
      const { t } = useI18n({ messages })
      return () => [h('p', { innerHTML: t('hello', { name }) }), h(Child)]
    }
  })
  const app = createSSRApp(App)
  app.use(i18n)

  const escaped = '<p>hello, <b>&lt;i&gt;kazupon&lt;&#x2F;i&gt;</b>!</p>'
  expect(await renderToString(app)).toBe(`<!--[-->${escaped}${escaped}<!--]-->`)
})

test('escapeParameter: turn unclosed tags in v-html into text', async () => {
  const i18n = createI18n({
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
      return () => [h('p', { innerHTML: t('tag') }), h('p', { innerHTML: t('element') })]
    }
  })
  const app = createSSRApp(App)
  app.use(i18n)

  // on the server, the rest of the page follows the translation, and would be read as a part of the tag
  expect(await renderToString(app)).toBe(
    '<!--[--><p>hello &lt;a title="x</p><p>hello &lt;textarea>x</p><!--]-->'
  )
})
