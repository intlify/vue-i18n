/**
 * @vitest-environment jsdom
 */

import {
  compile,
  registerMessageCompiler,
  registerMessageResolver,
  resolveValue
} from '@intlify/core-base'
import {
  defineComponent,
  h,
  nextTick,
  reactive,
  readonly,
  ref,
  toRaw,
  watch
} from 'vue'
import { createComposer } from '../src/composer'
import { createI18n, useI18n } from '../src/i18n'
import { mount } from './helper'

import type { Ref } from 'vue'
import type { ComposerOptions } from '../src/composer'
import type { VueI18nHmrRuntime } from '../src/hmr'

const HMR_RUNTIME_KEY = '__VUE_I18N_HMR_RUNTIME__'

function runtime(): VueI18nHmrRuntime {
  return (globalThis as Record<string, any>)[HMR_RUNTIME_KEY]
}

beforeAll(() => {
  registerMessageCompiler(compile)
  registerMessageResolver(resolveValue)
})

afterEach(() => {
  delete (globalThis as Record<string, unknown>)[HMR_RUNTIME_KEY]
})

describe('replaceLocaleMessages', () => {
  test('the messages of one locale in the global composer', () => {
    const en = { hello: 'hello' }
    const ja = { hello: 'こんにちは' }
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en, ja }
    })

    const next = { hello: 'hi' }
    expect(runtime().version).toBe(1)
    expect(runtime().replaceLocaleMessages(en, next)).toBe(1)
    expect(i18n.global.t('hello')).toBe('hi')
    expect(toRaw(i18n.global.getLocaleMessage('en'))).toBe(next)
    expect(toRaw(i18n.global.getLocaleMessage('ja'))).toBe(ja)

    // the new object is held as is, so the next change is replaced too
    const next2 = { hello: 'hey' }
    expect(runtime().replaceLocaleMessages(next, next2)).toBe(1)
    expect(i18n.global.t('hello')).toBe('hey')
  })

  test('the messages of one locale set with setLocaleMessage()', () => {
    const i18n = createI18n({ legacy: false, locale: 'en' })
    const en = { hello: 'hello' }
    i18n.global.setLocaleMessage('en', en)

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(1)
    expect(i18n.global.t('hello')).toBe('hi')
  })

  test('messages keyed by locale', () => {
    const resource = { en: { hello: 'hello' }, ja: { hello: 'こんにちは' } }
    const i18n = createI18n({ legacy: false, locale: 'en', messages: resource })

    const next = { en: { hello: 'hi' }, ja: { hello: 'やあ' } }
    expect(runtime().replaceLocaleMessages(resource, next)).toBe(2)
    expect(i18n.global.t('hello')).toBe('hi')
    expect(i18n.global.t('hello', {}, { locale: 'ja' })).toBe('やあ')
  })

  test('one locale of messages keyed by locale, as a messages bundle passes it', () => {
    const en = { hello: 'hello' }
    const ja = { hello: 'こんにちは' }
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en, ja }
    })

    expect(
      runtime().replaceLocaleMessages({ ja }, { ja: { hello: 'やあ' } })
    ).toBe(1)
    expect(toRaw(i18n.global.getLocaleMessage('en'))).toBe(en)
    expect(i18n.global.t('hello', {}, { locale: 'ja' })).toBe('やあ')
  })

  test('messages keyed by locale, whose locales are reactive proxies', () => {
    const seed = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: { hello: 'hello' } }
    })
    // `getLocaleMessage()` returns a reactive proxy
    const resource = {
      en: seed.global.getLocaleMessage('en'),
      ja: { hello: 'こんにちは' }
    }
    const i18n = createI18n({ legacy: false, locale: 'en', messages: resource })
    seed.dispose()

    const next = { en: { hello: 'hi' }, ja: { hello: 'やあ' } }
    expect(runtime().replaceLocaleMessages(resource, next)).toBe(2)
    expect(i18n.global.t('hello')).toBe('hi')
    expect(i18n.global.t('hello', {}, { locale: 'ja' })).toBe('やあ')
  })

  test('nothing, if the locales of messages keyed by locale are added or removed', () => {
    const resource = { en: { hello: 'hello' }, ja: { hello: 'こんにちは' } }
    const i18n = createI18n({ legacy: false, locale: 'en', messages: resource })

    // added
    const added = {
      en: { hello: 'hi' },
      ja: { hello: 'やあ' },
      fr: { hello: 'salut' }
    }
    expect(runtime().replaceLocaleMessages(resource, added)).toBe(0)
    // removed
    const removed = { en: { hello: 'hi' } }
    expect(runtime().replaceLocaleMessages(resource, removed)).toBe(0)

    expect(toRaw(i18n.global.getLocaleMessage('en'))).toBe(resource.en)
    expect(toRaw(i18n.global.getLocaleMessage('ja'))).toBe(resource.ja)
    expect(i18n.global.availableLocales).toEqual(['en', 'ja'])
  })

  test('nothing, for messages that vue-i18n copied', () => {
    // merged after creation
    const en = { hello: 'hello' }
    const merged = createI18n({ legacy: false, locale: 'en', messages: { en } })
    merged.global.mergeLocaleMessage('en', { bye: 'bye' })
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(merged.global.t('hello')).toBe('hello')
    expect(merged.global.t('bye')).toBe('bye')
  })

  test('nothing, for messages that the application merged', () => {
    const en = { hello: 'hello' }
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: { ...en, extra: 'extra' } }
    })

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(i18n.global.t('hello')).toBe('hello')
    expect(i18n.global.t('extra')).toBe('extra')
  })

  test('nothing, for values that are not plain objects or are the same object', () => {
    const en = { hello: 'hello' }
    createI18n({ legacy: false, locale: 'en', messages: { en } })

    expect(runtime().replaceLocaleMessages(en, en)).toBe(0)
    expect(runtime().replaceLocaleMessages(null, en)).toBe(0)
    expect(runtime().replaceLocaleMessages(en, 'hi')).toBe(0)
    expect(runtime().replaceLocaleMessages([en], [en])).toBe(0)
  })

  test('the messages of one locale held through a reactive proxy', () => {
    const en = { hello: 'hello' }
    const first = createI18n({ legacy: false, locale: 'en', messages: { en } })
    // `getLocaleMessage()` returns a reactive proxy of `en`
    const second = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: first.global.getLocaleMessage('en') }
    })

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(2)
    expect(first.global.t('hello')).toBe('hi')
    expect(second.global.t('hello')).toBe('hi')
  })

  test('the composer of createComposer()', () => {
    const en = { hello: 'hello' }
    const composer = createComposer({ locale: 'en', messages: { en } })

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(1)
    expect(composer.t('hello')).toBe('hi')
  })
})

describe('copies that vue-i18n made', () => {
  test('nothing, if a composer holds a copy made by mergeLocaleMessage()', () => {
    const en = { hello: 'hello' }
    const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
    i18n.global.mergeLocaleMessage('en', { extra: 'extra' })
    const local = createComposer({ locale: 'en', messages: { en } })

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(toRaw(local.getLocaleMessage('en'))).toBe(en)
    expect(i18n.global.t('hello')).toBe('hello')
  })

  test('nothing, if a composer holds a copy made with a custom block', () => {
    const en = { hello: 'hello' }
    const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
    const block = { locale: 'en', resource: { extra: 'extra' } }
    createComposer({
      locale: 'en',
      messages: { en },
      __i18n: [block]
    } as ComposerOptions)

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(toRaw(i18n.global.getLocaleMessage('en'))).toBe(en)
  })

  test('replaced, for flat JSON, as v11 transforms the object in place', () => {
    const flat = { 'a.b': 'flat' }
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      flatJson: true,
      messages: { en: flat }
    })

    expect(runtime().replaceLocaleMessages(flat, { 'a.b': 'changed' })).toBe(1)
    expect(i18n.global.t('a.b')).toBe('changed')

    // with a nested object under the flat key
    const both = { a: { b: { c: 'c' } }, 'a.b': 'b' }
    i18n.global.setLocaleMessage('en', both as any)
    expect([i18n.global.t('a.b'), i18n.global.t('a.b.c')]).toEqual(['b', 'c'])
    expect(
      runtime().replaceLocaleMessages(both, {
        a: { b: { c: 'C' } },
        'a.b': 'B'
      })
    ).toBe(1)
    expect([i18n.global.t('a.b'), i18n.global.t('a.b.c')]).toEqual(['B', 'C'])
  })

  test('nothing, if a composer holds a copy of a locale of messages keyed by locale', () => {
    const resource = { en: { hello: 'hello' } }
    const i18n = createI18n({ legacy: false, locale: 'en', messages: resource })
    const merged = createComposer({ locale: 'en', messages: resource })
    merged.mergeLocaleMessage('en', { extra: 'extra' })

    expect(
      runtime().replaceLocaleMessages(resource, { en: { hello: 'hi' } })
    ).toBe(0)
    expect(toRaw(i18n.global.getLocaleMessage('en'))).toBe(resource.en)
  })

  test('nothing, if a composer holds a copy of a copy', () => {
    const en = { hello: 'hello' }
    createI18n({ legacy: false, locale: 'en', messages: { en } })
    const first = createComposer({ locale: 'en', messages: { en } })
    first.mergeLocaleMessage('en', { a: 'a' })
    const second = createComposer({ locale: 'en' })
    second.mergeLocaleMessage('en', first.getLocaleMessage('en'))
    first.setLocaleMessage('en', { hello: 'other' })

    // only `second` holds a copy made from `en` now
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
  })

  test('nothing, if a composer holds a copy through a reactive proxy', () => {
    const en = { hello: 'hello' }
    const first = createI18n({ legacy: false, locale: 'en', messages: { en } })
    const second = createI18n({ legacy: false, locale: 'en', messages: { en } })
    second.global.mergeLocaleMessage('en', { extra: 'extra' })
    // `getLocaleMessage()` returns a reactive proxy of the copy
    createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: second.global.getLocaleMessage('en') }
    })
    second.dispose()

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(first.global.t('hello')).toBe('hello')
  })

  test('replaced, if a composer holds a copy made from other objects', () => {
    const en = { hello: 'hello' }
    const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
    const block = { locale: 'en', resource: { extra: 'extra' } }
    createComposer({ locale: 'en', __i18n: [block] } as ComposerOptions)

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(1)
    expect(i18n.global.t('hello')).toBe('hi')
  })
})

describe('composers created after a replacement', () => {
  test('a composer created with the old object gets the latest one', () => {
    const en = { hello: 'hello' }
    createI18n({ legacy: false, locale: 'en', messages: { en } })
    const next = { hello: 'hi' }
    const next2 = { hello: 'hey' }
    expect(runtime().replaceLocaleMessages(en, next)).toBe(1)
    expect(runtime().replaceLocaleMessages(next, next2)).toBe(1)

    // as created by a module that still imports the old export
    const later = createComposer({ locale: 'en', messages: { en } })
    expect(toRaw(later.getLocaleMessage('en'))).toBe(next2)
    expect(later.t('hello')).toBe('hey')

    // and the next change replaces it too
    expect(runtime().replaceLocaleMessages(next2, { hello: 'yo' })).toBe(2)
    expect(later.t('hello')).toBe('yo')
  })

  test('messages keyed by locale', () => {
    const resource = { en: { hello: 'hello' }, ja: { hello: 'こんにちは' } }
    createI18n({ legacy: false, locale: 'en', messages: resource })
    const next = { en: { hello: 'hi' }, ja: { hello: 'やあ' } }
    expect(runtime().replaceLocaleMessages(resource, next)).toBe(2)

    const later = createI18n({
      legacy: false,
      locale: 'en',
      messages: resource
    })
    expect(later.global.t('hello')).toBe('hi')
    expect(later.global.t('hello', {}, { locale: 'ja' })).toBe('やあ')
  })

  test('a long chain of replacements', () => {
    const en = { hello: 'hello 0' }
    createI18n({ legacy: false, locale: 'en', messages: { en } })
    let prev: Record<string, string> = en
    for (let i = 1; i <= 1100; i++) {
      const next = { hello: `hello ${i}` }
      expect(runtime().replaceLocaleMessages(prev, next)).toBe(1)
      prev = next
    }

    const later = createComposer({ locale: 'en', messages: { en } })
    expect(later.t('hello')).toBe('hello 1100')
  })

  test('an object that comes back', () => {
    const a = { hello: 'a' }
    const b = { hello: 'b' }
    createI18n({ legacy: false, locale: 'en', messages: { en: a } })
    expect(runtime().replaceLocaleMessages(a, b)).toBe(1)
    expect(runtime().replaceLocaleMessages(b, a)).toBe(1)

    // `a` is the latest
    expect(
      createComposer({ locale: 'en', messages: { en: a } }).t('hello')
    ).toBe('a')
    expect(
      createComposer({ locale: 'en', messages: { en: b } }).t('hello')
    ).toBe('a')
  })

  test('messages keyed by locale, with the same object for two locales', () => {
    const shared = { hello: 'hello' }
    const resource = { en: shared, 'en-GB': shared }
    createI18n({ legacy: false, locale: 'en', messages: resource })
    const next = { en: { hello: 'hi' }, 'en-GB': { hello: 'hiya' } }
    expect(runtime().replaceLocaleMessages(resource, next)).toBe(2)

    const later = createI18n({
      legacy: false,
      locale: 'en',
      messages: resource
    })
    expect(later.global.t('hello')).toBe('hi')
    expect(later.global.t('hello', {}, { locale: 'en-GB' })).toBe('hiya')
  })

  test('messages keyed by locale, with an object of a locale used for another locale', () => {
    const en = { hello: 'hello' }
    const resource = { en }
    createI18n({ legacy: false, locale: 'en', messages: resource })
    // `en` is used for `fr` too, which a change of `resource` does not replace
    const fr = createI18n({ locale: 'fr', messages: { fr: en } })
    expect(
      runtime().replaceLocaleMessages(resource, { en: { hello: 'hi' } })
    ).toBe(1)
    expect(fr.global.t('hello')).toBe('hello')

    // the same for a composer created later
    const later = createI18n({ locale: 'fr', messages: { fr: en } })
    expect(later.global.t('hello')).toBe('hello')
  })

  test('replacements are followed in order, for each locale', () => {
    const a = { hello: 'a' }
    const en = createI18n({ legacy: false, locale: 'en', messages: { en: a } })
    const fr = createI18n({ locale: 'fr', messages: { fr: a } })
    // the replacement keyed by locale applies to `en` only, and the next one to what still holds `a`
    expect(
      runtime().replaceLocaleMessages({ en: a }, { en: { hello: 'b' } })
    ).toBe(1)
    expect(runtime().replaceLocaleMessages(a, { hello: 'c' })).toBe(1)
    expect(en.global.t('hello')).toBe('b')
    expect(fr.global.t('hello')).toBe('c')

    // composers created later get what the existing ones have
    expect(
      createI18n({ legacy: false, locale: 'en', messages: { en: a } }).global.t(
        'hello'
      )
    ).toBe('b')
    expect(
      createI18n({ locale: 'fr', messages: { fr: a } }).global.t('hello')
    ).toBe('c')
  })

  test('nothing, if the new object itself was replaced before', () => {
    const a = { hello: 'a' }
    const b = { hello: 'b' }
    const fr = createI18n({ locale: 'fr', messages: { fr: a } })
    createI18n({ legacy: false, locale: 'en', messages: { en: a } })
    expect(runtime().replaceLocaleMessages({ en: a }, { en: b })).toBe(1)
    expect(runtime().replaceLocaleMessages(b, { hello: 'c' })).toBe(1)

    // `setLocaleMessage()` would take 'c' for `b`, but composers created later with `a` would get `b`
    expect(runtime().replaceLocaleMessages({ fr: a }, { fr: b })).toBe(0)
    expect(fr.global.t('hello')).toBe('a')
  })

  test('custom blocks are made from the latest object', () => {
    const en = { hello: 'hello' }
    const next = { hello: 'hi' }
    const keyed = { en }
    const blocks = [
      { locale: 'en', resource: en },
      { locale: '', resource: keyed }
    ]
    createComposer({ locale: 'en', messages: { en } })
    expect(runtime().replaceLocaleMessages(en, next)).toBe(1)

    for (const block of blocks) {
      const later = createComposer({
        locale: 'en',
        __i18n: [block]
      } as ComposerOptions)
      expect(later.t('hello')).toBe('hi')
    }
    expect(keyed.en).toBe(en)
    // and the next change finds those copies, so that the page is reloaded
    expect(runtime().replaceLocaleMessages(next, { hello: 'hey' })).toBe(0)
  })

  test('copies made later are made from the latest object', () => {
    const en = { hello: 'hello' }
    createI18n({ legacy: false, locale: 'en', messages: { en } })
    const next = { hello: 'hi' }
    expect(runtime().replaceLocaleMessages(en, next)).toBe(1)

    // a custom block, flat JSON, setLocaleMessage() and mergeLocaleMessage() take the latest object
    const block = { locale: 'en', resource: { extra: 'extra' } }
    const withBlock = createComposer({
      locale: 'en',
      messages: { en },
      __i18n: [block]
    } as ComposerOptions)
    expect(withBlock.t('hello')).toBe('hi')
    expect(withBlock.t('extra')).toBe('extra')
    expect(
      createComposer({ locale: 'en', flatJson: true, messages: { en } }).t(
        'hello'
      )
    ).toBe('hi')
    const set = createComposer({ locale: 'en' })
    set.setLocaleMessage('en', en)
    expect(toRaw(set.getLocaleMessage('en'))).toBe(next)
    const merged = createComposer({ locale: 'en' })
    merged.mergeLocaleMessage('en', en)
    expect(merged.t('hello')).toBe('hi')

    // and the next change finds those copies, so that the page is reloaded
    expect(runtime().replaceLocaleMessages(next, { hello: 'hey' })).toBe(0)
  })

  test('a component mounted after a replacement renders the latest messages', async () => {
    const en = { hello: 'hello' }
    const i18n = createI18n({ legacy: false, locale: 'en' })
    const App = defineComponent({
      setup() {
        const { t } = useI18n({ messages: { en } })
        return () => h('p', t('hello'))
      }
    })
    const first = await mount(App, i18n)
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(1)
    await nextTick()
    expect(first.html()).toEqual('<p>hi</p>')

    const second = await mount(App, i18n)
    expect(second.html()).toEqual('<p>hi</p>')
  })

  test('a composer created while the messages are replaced gets the new object', () => {
    const en = { hello: 'hello' }
    let created: ReturnType<typeof createComposer> | undefined
    // the first composer creates the hook
    createComposer({ locale: 'en' })
    // a composer whose replacement creates another composer with `en`, as a synchronous watcher could
    runtime().register({
      messages: { value: { en } },
      setLocaleMessage() {
        created = createComposer({ locale: 'en', messages: { en } })
      }
    })

    const next = { hello: 'hi' }
    expect(runtime().replaceLocaleMessages(en, next)).toBe(1)
    expect(created).toBeDefined()
    expect(toRaw(created!.getLocaleMessage('en'))).toBe(next)
  })
})

describe('composers that change while the messages are replaced', () => {
  test('nothing, if a composer is merged into by an earlier replacement', () => {
    const en = { hello: 'hello' }
    // the first composer creates the hook
    createComposer({ locale: 'en' })
    let other!: ReturnType<typeof createComposer>
    // a composer whose replacement merges into another composer, as a synchronous watcher could
    runtime().register({
      messages: { value: { en } },
      setLocaleMessage() {
        other.mergeLocaleMessage('en', { extra: 'extra' })
      }
    })
    other = createComposer({ locale: 'en', messages: { en } })

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(other.t('hello')).toBe('hello')
    expect(other.t('extra')).toBe('extra')
  })

  test('nothing, if an earlier replacement writes into the new messages', () => {
    const en = { hello: 'hello' }
    const next = { hello: 'hi' }
    const first = createComposer({ locale: 'en', messages: { en } })
    const last = createComposer({ locale: 'en', messages: { en } })
    const stop = watch(
      () => first.getLocaleMessage('en'),
      () => first.mergeLocaleMessage('en', { extra: 'extra' }),
      { flush: 'sync' }
    )

    expect(runtime().replaceLocaleMessages(en, next)).toBe(0)
    expect(first.t('extra')).toBe('extra')
    expect(toRaw(last.getLocaleMessage('en'))).toBe(en)
    stop()
  })
})

describe('composers of components', () => {
  test('local scope: the translation is rendered again, and the state is kept', async () => {
    const en = { message: 'count: {n}' }
    const i18n = createI18n({ legacy: false, locale: 'en' })

    let count!: Ref<number>
    const App = defineComponent({
      setup() {
        const { t } = useI18n({ messages: { en } })
        count = ref(0)
        return () => h('p', t('message', { n: count.value }))
      }
    })
    const wrapper = await mount(App, i18n)
    count.value = 3
    await nextTick()
    expect(wrapper.html()).toEqual('<p>count: 3</p>')

    expect(
      runtime().replaceLocaleMessages(en, { message: 'number: {n}' })
    ).toBe(1)
    await nextTick()
    expect(wrapper.html()).toEqual('<p>number: 3</p>')
  })

  test('isolated scope', async () => {
    const en = { status: 'active' }
    const i18n = createI18n({ legacy: false, locale: 'en' })

    function useStatus() {
      const { t } = useI18n({ useScope: 'isolated', messages: { en } })
      return () => t('status')
    }
    const App = defineComponent({
      setup() {
        const status = useStatus()
        return () => h('p', status())
      }
    })
    const wrapper = await mount(App, i18n)
    expect(wrapper.html()).toEqual('<p>active</p>')

    expect(runtime().replaceLocaleMessages(en, { status: 'running' })).toBe(1)
    await nextTick()
    expect(wrapper.html()).toEqual('<p>running</p>')
  })

  test('unregistered when the component is unmounted, and when i18n is disposed', async () => {
    const en = { hello: 'hello' }
    const global = { hello: 'global' }
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: global }
    })

    const App = defineComponent({
      setup() {
        const { t } = useI18n({ messages: { en } })
        return () => h('p', t('hello'))
      }
    })
    const wrapper = await mount(App, i18n)
    wrapper.app.unmount()
    // `app.unmount()` disposes i18n too
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(runtime().replaceLocaleMessages(global, { hello: 'hi' })).toBe(0)

    const disposed = { hello: 'disposed' }
    const other = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: disposed }
    })
    other.dispose()
    expect(runtime().replaceLocaleMessages(disposed, { hello: 'hi' })).toBe(0)
  })
})

describe('the hook', () => {
  test('registers to the hook of the same version from another copy of vue-i18n', () => {
    const unregister = vi.fn<() => void>()
    const hook = {
      version: 1,
      replaceLocaleMessages:
        vi.fn<VueI18nHmrRuntime['replaceLocaleMessages']>(),
      register: vi.fn<VueI18nHmrRuntime['register']>(() => unregister)
    }
    ;(globalThis as Record<string, unknown>)[HMR_RUNTIME_KEY] = hook

    const i18n = createI18n({ legacy: false, locale: 'en' })
    expect(runtime()).toBe(hook)
    expect(hook.register).toHaveBeenCalledWith(i18n.global)

    i18n.dispose()
    expect(unregister).toHaveBeenCalled()
  })

  test('counts an object that a bundler plugin registers, whose setter does nothing', () => {
    const en = { hello: 'hello' }
    createI18n({ legacy: false, locale: 'en', messages: { en } })
    const unregister = runtime().register({
      messages: { value: { '': en } },
      setLocaleMessage() {}
    })
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(2)
    unregister()
  })

  test('does not register to the hook of another version', () => {
    const hook = {
      version: 2,
      replaceLocaleMessages:
        vi.fn<VueI18nHmrRuntime['replaceLocaleMessages']>(),
      register: vi.fn<VueI18nHmrRuntime['register']>()
    }
    ;(globalThis as Record<string, unknown>)[HMR_RUNTIME_KEY] = hook

    createI18n({ legacy: false, locale: 'en' })
    expect(runtime()).toBe(hook)
    expect(hook.register).not.toHaveBeenCalled()
    // marked, so that it replaces nothing and the page is reloaded
    expect(runtime().incompatible).toBe(true)
  })

  test('marks a hook that can not know about writes, as the one of v12.0.0-alpha.24', () => {
    const en = { hello: 'hello' }
    // the first composer creates the hook
    createComposer({ locale: 'en' })
    delete runtime().recordWrite
    const composer = createComposer({ locale: 'en', messages: { en } })
    expect(runtime().incompatible).toBe(false)

    composer.mergeLocaleMessage('en', { extra: 'extra' })
    expect(runtime().incompatible).toBe(true)
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(composer.t('extra')).toBe('extra')
  })

  test('is not there in a browser without `WeakRef`, and composers work', () => {
    vi.stubGlobal('WeakRef', undefined)
    try {
      const composer = createComposer({
        locale: 'en',
        messages: { en: { hello: 'hello' } }
      })
      composer.mergeLocaleMessage('en', { extra: 'extra' })
      expect(composer.t('hello')).toBe('hello')
      expect(composer.t('extra')).toBe('extra')
      expect(runtime()).toBeUndefined()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  test('replaces nothing, when a copy of vue-i18n with another version has marked it', () => {
    const en = { hello: 'hello' }
    const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
    runtime().incompatible = true

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(i18n.global.t('hello')).toBe('hello')
  })
})

describe('messages that v11 writes into or shares', () => {
  test('composers with the same `messages` object', () => {
    const messages = { en: { hello: 'hello' }, ja: { hello: 'ja' } }
    const i18n = createI18n({ legacy: false, locale: 'en', messages })
    const local = createComposer({ locale: 'en', messages })
    const next = { en: { hello: 'hi' }, ja: { hello: 'ja2' } }
    expect(runtime().replaceLocaleMessages({ ...messages }, next)).toBe(4)
    expect(i18n.global.t('hello')).toBe('hi')
    expect(local.t('hello')).toBe('hi')
    const next2 = { en: { hello: 'hey' }, ja: { hello: 'ja3' } }
    expect(runtime().replaceLocaleMessages(next, next2)).toBe(4)
    expect(local.t('hello')).toBe('hey')
  })

  test('the `messages` object itself is `prev`, as with a messages bundle', () => {
    const bundle = { en: { hello: 'hello' }, ja: { hello: 'ja' } }
    const i18n = createI18n({ legacy: false, locale: 'en', messages: bundle })
    const b2 = { en: { hello: 'hi' }, ja: { hello: 'ja2' } }
    expect(runtime().replaceLocaleMessages(bundle, b2)).toBe(2)
    expect(i18n.global.t('hello')).toBe('hi')
    const b3 = { en: { hello: 'hey' }, ja: { hello: 'ja3' } }
    expect(runtime().replaceLocaleMessages(b2, b3)).toBe(2)
    expect(i18n.global.t('hello')).toBe('hey')
    // created later, with the first bundle and with the second one
    expect(createComposer({ locale: 'en', messages: bundle }).t('hello')).toBe(
      'hey'
    )
    expect(createComposer({ locale: 'en', messages: b2 }).t('hello')).toBe(
      'hey'
    )
  })

  test('the `messages` object is not written into when a composer is created later', () => {
    const en = { hello: 'hello' }
    createI18n({ legacy: false, locale: 'en', messages: { en } })
    const next = { hello: 'hi' }
    runtime().replaceLocaleMessages(en, next)
    const messages = Object.freeze({ en })
    expect(createComposer({ locale: 'en', messages }).t('hello')).toBe('hi')
    expect(messages.en).toBe(en)
  })

  test('nothing, if messages were merged into the object, whoever holds it', () => {
    const en = { hello: 'hello' }
    const a = createComposer({ locale: 'en', messages: { en } })
    const b = createComposer({ locale: 'en', messages: { en } })
    a.mergeLocaleMessage('en', { extra: 'extra' })
    a.setLocaleMessage('en', { hello: 'other' })
    expect(b.t('extra')).toBe('extra')
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(b.t('extra')).toBe('extra')
  })

  test('replaced, for the other locales', () => {
    const en = { hello: 'hello' }
    const ja = { hello: 'こんにちは' }
    const composer = createComposer({ locale: 'en', messages: { en, ja } })
    composer.mergeLocaleMessage('ja', { extra: 'extra' })

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(1)
    expect(composer.t('hello')).toBe('hi')
    expect(composer.t('extra', {}, { locale: 'ja' })).toBe('extra')
  })

  test('nothing, for the messages that were merged, whoever holds them', () => {
    const extra = { extra: 'extra' }
    const merged = createComposer({ locale: 'en', messages: { en: {} } })
    merged.mergeLocaleMessage('en', extra)
    // this one could be replaced, but the first one would keep the old messages
    const holder = createComposer({ locale: 'en', messages: { en: extra } })

    expect(runtime().replaceLocaleMessages(extra, { extra: 'more' })).toBe(0)
    expect(holder.t('extra')).toBe('extra')
  })

  test('nothing, for a custom block with messages keyed by locale', () => {
    const en = { hello: 'hello' }
    const block = { locale: '', resource: { en: { extra: 'extra' } } }
    const composer = createComposer({
      locale: 'en',
      messages: { en },
      __i18n: [block]
    } as ComposerOptions)

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(composer.t('hello')).toBe('hello')
    expect(composer.t('extra')).toBe('extra')
  })

  test('an own `__proto__` key stays a key, when the `messages` object is copied', () => {
    const en = { hello: 'hello' }
    createComposer({ locale: 'en', messages: { en } })
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(1)

    const messages = JSON.parse('{ "__proto__": { "ja": { "hello": "ja" } } }')
    messages.en = en
    const later = createComposer({ locale: 'en', messages })
    expect(later.t('hello')).toBe('hi')
    expect(Object.getPrototypeOf(toRaw(later.messages.value))).toBe(
      Object.prototype
    )
  })

  test('nothing, if a watcher changes the composer while messages are merged', () => {
    const en: Record<string, string> = { hello: 'hello' }
    const merging = createComposer({ locale: 'en', messages: { en } })
    const other = createComposer({ locale: 'en', messages: { en } })
    const stop = watch(
      () => merging.getLocaleMessage('en').extra,
      () => merging.setLocaleMessage('en', { hello: 'other' }),
      { flush: 'sync' }
    )
    merging.mergeLocaleMessage('en', { extra: 'extra' })
    stop()

    // the messages were merged into `en`, which only `other` holds now
    expect(merging.t('hello')).toBe('other')
    expect(other.t('extra')).toBe('extra')
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(other.t('extra')).toBe('extra')
  })

  test('nothing, if merging messages failed halfway', () => {
    const en = { hello: 'hello', locked: Object.freeze({ x: 'old' }) }
    const composer = createComposer({ locale: 'en', messages: { en } })
    expect(() =>
      composer.mergeLocaleMessage('en', {
        extra: 'extra',
        locked: { x: 'new' }
      })
    ).toThrow()
    expect(composer.t('extra')).toBe('extra')
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(composer.t('extra')).toBe('extra')
  })

  test.each([
    ['of a locale', { locale: 'en', resource: { extra: 'extra' } }],
    ['keyed by locale', { locale: '', resource: { en: { extra: 'extra' } } }]
  ])(
    'nothing, if a watcher changes the `messages` object while a custom block %s is merged',
    (_, block) => {
      const en: Record<string, string> = { hello: 'hello' }
      const holder = createComposer({ locale: 'en', messages: { en } })
      const messages = reactive<Record<string, Record<string, string>>>({ en })
      const stop = watch(
        () => messages.en.extra,
        () => (messages.en = { hello: 'other' }),
        { flush: 'sync' }
      )
      createComposer({
        locale: 'en',
        messages,
        __i18n: [block]
      } as ComposerOptions)
      stop()

      // the block was merged into `en`, which only `holder` holds now
      expect(holder.t('extra')).toBe('extra')
      expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
      expect(holder.t('extra')).toBe('extra')
    }
  )

  test('nothing, if the `messages` object is frozen', () => {
    const en = { hello: 'hello' }
    const messages = Object.freeze({ en })
    const composer = createComposer({ locale: 'en', messages })
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(composer.t('hello')).toBe('hello')
  })

  test('nothing, if the `messages` object is readonly', () => {
    const en = { hello: 'hello' }
    const messages = readonly({ en })
    const composer = createComposer({ locale: 'en', messages })
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(composer.t('hello')).toBe('hello')
  })

  test('nothing, if a lazy resource was merged', () => {
    const lazy = { bye: 'bye' }
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: { hello: 'hello' } }
    })
    i18n.global.mergeLocaleMessage('en', lazy)
    expect(runtime().replaceLocaleMessages(lazy, { bye: 'see you' })).toBe(0)
  })

  test('Legacy API: `$t` is rendered again, with global and component messages', async () => {
    const en = { hello: 'hello' }
    const own = { own: 'own' }
    const i18n = createI18n({ legacy: true, locale: 'en', messages: { en } })
    const Child = defineComponent({
      i18n: { messages: { en: own } },
      template: '<b>{{ $t("own") }} {{ $t("hello") }}</b>'
    } as any)
    const App = defineComponent({
      components: { Child },
      data: () => ({ n: 1 }),
      template: '<p>{{ n }} {{ $t("hello") }} <Child /></p>'
    })
    const wrapper = await mount(App, i18n)
    ;(wrapper.vm as any).n = 2
    await nextTick()
    expect(wrapper.html()).toEqual('<p>2 hello <b>own hello</b></p>')
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(1)
    expect(runtime().replaceLocaleMessages(own, { own: 'mine' })).toBe(1)
    await nextTick()
    expect(wrapper.html()).toEqual('<p>2 hi <b>mine hi</b></p>')
  })

  test('Legacy API: `sharedMessages`', () => {
    const en = { hello: 'hello' }
    const shared = { extra: 'extra' }
    const first = createI18n({ legacy: true, locale: 'en', messages: { en } })
    const next = { hello: 'hi' }
    expect(runtime().replaceLocaleMessages(en, next)).toBe(1)
    // created later with the old object
    const i18n = createI18n({
      legacy: true,
      locale: 'en',
      messages: { en },
      sharedMessages: { en: shared }
    } as any)
    expect((i18n.global as any).t('hello')).toBe('hi')
    expect((i18n.global as any).t('extra')).toBe('extra')
    expect(runtime().replaceLocaleMessages(next, { hello: 'hey' })).toBe(0)
    expect(runtime().replaceLocaleMessages(shared, { extra: 'more' })).toBe(0)
    expect((first.global as any).t('hello')).toBe('hi')
  })

  test('Legacy API: `sharedMessages`, without writing into the `messages` object', () => {
    const en = { hello: 'hello' }
    const shared = { extra: 'extra' }
    const messages = Object.freeze({ en })
    const options = {
      legacy: true,
      locale: 'en',
      messages,
      sharedMessages: { en: shared }
    } as any
    // the old objects of `messages` and `sharedMessages` are both replaced
    createComposer({ locale: 'en', messages: { en } })
    createComposer({ locale: 'en', messages: { en: shared } })
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(1)
    expect(runtime().replaceLocaleMessages(shared, { extra: 'more' })).toBe(1)

    const i18n = createI18n(options)
    expect((i18n.global as any).t('hello')).toBe('hi')
    expect((i18n.global as any).t('extra')).toBe('more')
    expect(messages.en).toBe(en)
    expect(en).toEqual({ hello: 'hello' })

    // nothing was replaced: the object is not assigned again
    const frozen = Object.freeze({ en: { hello: 'frozen' } })
    const other = createI18n({ ...options, messages: frozen })
    expect((other.global as any).t('hello')).toBe('frozen')
  })

  test('Legacy API: unregistered when the component is unmounted', async () => {
    const own = { own: 'own' }
    const i18n = createI18n({ legacy: true, locale: 'en' })
    const show = ref(true)
    const Child = defineComponent({
      i18n: { messages: { en: own } },
      template: '<b>{{ $t("own") }}</b>'
    } as any)
    const App = defineComponent({
      components: { Child },
      setup: () => ({ show }),
      template: '<p><Child v-if="show" /></p>'
    })
    await mount(App, i18n)
    const next = { own: 'mine' }
    expect(runtime().replaceLocaleMessages(own, next)).toBe(1)
    show.value = false
    await nextTick()
    expect(runtime().replaceLocaleMessages(next, own)).toBe(0)
  })

  test('`v-t` and `<i18n-t>`', async () => {
    const en = { hello: 'hello', to: 'to {who}' }
    const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
    const App = defineComponent({
      template: `<p v-t="'hello'"></p><i18n-t keypath="to" tag="b"><template #who>you</template></i18n-t>`
    })
    const wrapper = await mount(App, i18n)
    expect(wrapper.html()).toContain('<p>hello</p>')
    expect(
      runtime().replaceLocaleMessages(en, { hello: 'hi', to: 'for {who}' })
    ).toBe(1)
    await nextTick()
    await nextTick()
    expect(wrapper.html()).toContain('<b>for you</b>')
    expect(wrapper.html()).toContain('<p>hi</p>')
  })
})
