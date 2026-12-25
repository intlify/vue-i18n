/**
 * @vitest-environment jsdom
 */

import { defineComponent, h, nextTick, reactive, readonly, ref, toRaw } from 'vue'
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

afterEach(() => {
  delete (globalThis as Record<string, unknown>)[HMR_RUNTIME_KEY]
})

describe('replaceLocaleMessages', () => {
  test('the messages of one locale in the global composer', () => {
    const en = { hello: 'hello' }
    const ja = { hello: 'こんにちは' }
    const i18n = createI18n({ locale: 'en', messages: { en, ja } })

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
    const i18n = createI18n({ locale: 'en' })
    const en = { hello: 'hello' }
    i18n.global.setLocaleMessage('en', en)

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(1)
    expect(i18n.global.t('hello')).toBe('hi')
  })

  test('messages keyed by locale', () => {
    const resource = { en: { hello: 'hello' }, ja: { hello: 'こんにちは' } }
    const i18n = createI18n({ locale: 'en', messages: resource })

    const next = { en: { hello: 'hi' }, ja: { hello: 'やあ' } }
    expect(runtime().replaceLocaleMessages(resource, next)).toBe(2)
    expect(i18n.global.t('hello')).toBe('hi')
    expect(i18n.global.t('hello', {}, { locale: 'ja' })).toBe('やあ')
  })

  test('one locale of messages keyed by locale, as a messages bundle passes it', () => {
    const en = { hello: 'hello' }
    const ja = { hello: 'こんにちは' }
    const i18n = createI18n({ locale: 'en', messages: { en, ja } })

    expect(runtime().replaceLocaleMessages({ ja }, { ja: { hello: 'やあ' } })).toBe(1)
    expect(toRaw(i18n.global.getLocaleMessage('en'))).toBe(en)
    expect(i18n.global.t('hello', {}, { locale: 'ja' })).toBe('やあ')
  })

  test('messages keyed by locale, whose locales are reactive proxies', () => {
    const seed = createI18n({ locale: 'en', messages: { en: { hello: 'hello' } } })
    // `getLocaleMessage()` returns a reactive proxy
    const resource = { en: seed.global.getLocaleMessage('en'), ja: { hello: 'こんにちは' } }
    const i18n = createI18n({ locale: 'en', messages: resource })
    seed.dispose()

    const next = { en: { hello: 'hi' }, ja: { hello: 'やあ' } }
    expect(runtime().replaceLocaleMessages(resource, next)).toBe(2)
    expect(i18n.global.t('hello')).toBe('hi')
    expect(i18n.global.t('hello', {}, { locale: 'ja' })).toBe('やあ')
  })

  test('nothing, if the locales of messages keyed by locale are added or removed', () => {
    const resource = { en: { hello: 'hello' }, ja: { hello: 'こんにちは' } }
    const i18n = createI18n({ locale: 'en', messages: resource })

    // added
    const added = { en: { hello: 'hi' }, ja: { hello: 'やあ' }, fr: { hello: 'salut' } }
    expect(runtime().replaceLocaleMessages(resource, added)).toBe(0)
    // removed
    const removed = { en: { hello: 'hi' } }
    expect(runtime().replaceLocaleMessages(resource, removed)).toBe(0)

    expect(toRaw(i18n.global.getLocaleMessage('en'))).toBe(resource.en)
    expect(toRaw(i18n.global.getLocaleMessage('ja'))).toBe(resource.ja)
    expect(i18n.global.availableLocales.value).toEqual(['en', 'ja'])
  })

  test('nothing, for messages that vue-i18n copied', () => {
    // merged after creation
    const en = { hello: 'hello' }
    const merged = createI18n({ locale: 'en', messages: { en } })
    merged.global.mergeLocaleMessage('en', { bye: 'bye' })
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(merged.global.t('hello')).toBe('hello')
    expect(merged.global.t('bye')).toBe('bye')

    // flat JSON
    const flat = { 'a.b': 'flat' }
    const flatI18n = createI18n({ locale: 'en', flatJson: true, messages: { en: flat } })
    expect(runtime().replaceLocaleMessages(flat, { 'a.b': 'changed' })).toBe(0)
    expect(flatI18n.global.t('a.b')).toBe('flat')
    // also when it is set later
    const flat2 = { a: { b: { c: 'c' } }, 'a.b': 'flat' }
    flatI18n.global.setLocaleMessage('en', flat2 as any)
    expect(runtime().replaceLocaleMessages(flat2, { 'a.b': 'changed' })).toBe(0)
    expect(flatI18n.global.t('a.b')).toBe('flat')
  })

  test('nothing, for messages that the application merged', () => {
    const en = { hello: 'hello' }
    const i18n = createI18n({ locale: 'en', messages: { en: { ...en, extra: 'extra' } } })

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(i18n.global.t('hello')).toBe('hello')
    expect(i18n.global.t('extra')).toBe('extra')
  })

  test('nothing, for values that are not plain objects or are the same object', () => {
    const en = { hello: 'hello' }
    createI18n({ locale: 'en', messages: { en } })

    expect(runtime().replaceLocaleMessages(en, en)).toBe(0)
    expect(runtime().replaceLocaleMessages(null, en)).toBe(0)
    expect(runtime().replaceLocaleMessages(en, 'hi')).toBe(0)
    expect(runtime().replaceLocaleMessages([en], [en])).toBe(0)
  })

  test('the messages of one locale held through a reactive proxy', () => {
    const en = { hello: 'hello' }
    const first = createI18n({ locale: 'en', messages: { en } })
    // `getLocaleMessage()` returns a reactive proxy of `en`
    const second = createI18n({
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
    const i18n = createI18n({ locale: 'en', messages: { en } })
    i18n.global.mergeLocaleMessage('en', { extra: 'extra' })
    const local = createComposer({ locale: 'en', messages: { en } })

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(toRaw(local.getLocaleMessage('en'))).toBe(en)
    expect(i18n.global.t('hello')).toBe('hello')
  })

  test('nothing, if a composer holds a copy made with a custom block', () => {
    const en = { hello: 'hello' }
    const i18n = createI18n({ locale: 'en', messages: { en } })
    const block = { locale: 'en', resource: { extra: 'extra' } }
    createComposer({ locale: 'en', messages: { en }, __i18n: [block] } as ComposerOptions)

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(toRaw(i18n.global.getLocaleMessage('en'))).toBe(en)
  })

  test('nothing, if a composer holds a copy made for flat JSON', () => {
    const flat = { 'a.b': 'flat' }
    const composer = createComposer({ locale: 'en', messages: { en: flat } })
    createComposer({ locale: 'en', flatJson: true, messages: { en: flat } })

    expect(runtime().replaceLocaleMessages(flat, { 'a.b': 'changed' })).toBe(0)
    expect(toRaw(composer.getLocaleMessage('en'))).toBe(flat)
  })

  test('nothing, if a composer holds a copy of a locale of messages keyed by locale', () => {
    const resource = { en: { hello: 'hello' } }
    const i18n = createI18n({ locale: 'en', messages: resource })
    const merged = createComposer({ locale: 'en', messages: resource })
    merged.mergeLocaleMessage('en', { extra: 'extra' })

    expect(runtime().replaceLocaleMessages(resource, { en: { hello: 'hi' } })).toBe(0)
    expect(toRaw(i18n.global.getLocaleMessage('en'))).toBe(resource.en)
  })

  test('nothing, if a composer holds a copy of a copy', () => {
    const en = { hello: 'hello' }
    createI18n({ locale: 'en', messages: { en } })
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
    const first = createI18n({ locale: 'en', messages: { en } })
    const second = createI18n({ locale: 'en', messages: { en } })
    second.global.mergeLocaleMessage('en', { extra: 'extra' })
    // `getLocaleMessage()` returns a reactive proxy of the copy
    createI18n({ locale: 'en', messages: { en: second.global.getLocaleMessage('en') } })
    second.dispose()

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(first.global.t('hello')).toBe('hello')
  })

  test('replaced, if a composer holds a copy made from other objects', () => {
    const en = { hello: 'hello' }
    const i18n = createI18n({ locale: 'en', messages: { en } })
    const block = { locale: 'en', resource: { extra: 'extra' } }
    createComposer({ locale: 'en', __i18n: [block] } as ComposerOptions)

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(1)
    expect(i18n.global.t('hello')).toBe('hi')
  })
})

// vue-i18n v11 on the same page writes into the messages that it gets, and records that
describe('messages that vue-i18n wrote into', () => {
  test('nothing, for the messages of one locale', () => {
    const en = { hello: 'hello' }
    const i18n = createI18n({ locale: 'en', messages: { en } })
    Object.assign(en, { extra: 'extra' })
    runtime().recordWrite!(en, [{ extra: 'extra' }])

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(i18n.global.t('hello')).toBe('hello')
    expect(i18n.global.t('extra')).toBe('extra')
  })

  test('nothing, for a locale of messages keyed by locale', () => {
    const resource = { en: { hello: 'hello' }, ja: { hello: 'こんにちは' } }
    const i18n = createI18n({ locale: 'en', messages: resource })
    runtime().recordWrite!(resource.ja, [{ extra: 'extra' }])

    const next = { en: { hello: 'hi' }, ja: { hello: 'やあ' } }
    expect(runtime().replaceLocaleMessages(resource, next)).toBe(0)
    expect(i18n.global.t('hello')).toBe('hello')
  })

  test('nothing, for the messages that were written', () => {
    const en = { hello: 'hello' }
    const extra = { extra: 'extra' }
    createI18n({ locale: 'en', messages: { en } })
    // this one could be replaced, but the first one would keep the old messages
    const holder = createI18n({ locale: 'en', messages: { en: extra } })
    runtime().recordWrite!(en, [extra])

    expect(runtime().replaceLocaleMessages(extra, { extra: 'more' })).toBe(0)
    expect(holder.global.t('extra')).toBe('extra')
  })

  test('nothing, if the write was recorded with reactive proxies', () => {
    const en = { hello: 'hello' }
    const extra = { extra: 'extra' }
    createI18n({ locale: 'en', messages: { en } })
    createI18n({ locale: 'en', messages: { en: extra } })
    runtime().recordWrite!(reactive(en), [reactive(extra)])

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(runtime().replaceLocaleMessages(extra, { extra: 'more' })).toBe(0)
  })

  test('replaced, for the other locales', () => {
    const en = { hello: 'hello' }
    const ja = { hello: 'こんにちは' }
    const i18n = createI18n({ locale: 'en', messages: { en, ja } })
    runtime().recordWrite!(ja, [{ extra: 'extra' }])

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(1)
    expect(i18n.global.t('hello')).toBe('hi')
  })
})

describe('composers created after a replacement', () => {
  test('a composer created with the old object gets the latest one', () => {
    const en = { hello: 'hello' }
    createI18n({ locale: 'en', messages: { en } })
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
    createI18n({ locale: 'en', messages: resource })
    const next = { en: { hello: 'hi' }, ja: { hello: 'やあ' } }
    expect(runtime().replaceLocaleMessages(resource, next)).toBe(2)

    const later = createI18n({ locale: 'en', messages: resource })
    expect(later.global.t('hello')).toBe('hi')
    expect(later.global.t('hello', {}, { locale: 'ja' })).toBe('やあ')
  })

  test('a long chain of replacements', () => {
    const en = { hello: 'hello 0' }
    createI18n({ locale: 'en', messages: { en } })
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
    createI18n({ locale: 'en', messages: { en: a } })
    expect(runtime().replaceLocaleMessages(a, b)).toBe(1)
    expect(runtime().replaceLocaleMessages(b, a)).toBe(1)

    // `a` is the latest
    expect(createComposer({ locale: 'en', messages: { en: a } }).t('hello')).toBe('a')
    expect(createComposer({ locale: 'en', messages: { en: b } }).t('hello')).toBe('a')
  })

  test('messages keyed by locale, with the same object for two locales', () => {
    const shared = { hello: 'hello' }
    const resource = { en: shared, 'en-GB': shared }
    createI18n({ locale: 'en', messages: resource })
    const next = { en: { hello: 'hi' }, 'en-GB': { hello: 'hiya' } }
    expect(runtime().replaceLocaleMessages(resource, next)).toBe(2)

    const later = createI18n({ locale: 'en', messages: resource })
    expect(later.global.t('hello')).toBe('hi')
    expect(later.global.t('hello', {}, { locale: 'en-GB' })).toBe('hiya')
  })

  test('messages keyed by locale, with an object of a locale used for another locale', () => {
    const en = { hello: 'hello' }
    const resource = { en }
    createI18n({ locale: 'en', messages: resource })
    // `en` is used for `fr` too, which a change of `resource` does not replace
    const fr = createI18n({ locale: 'fr', messages: { fr: en } })
    expect(runtime().replaceLocaleMessages(resource, { en: { hello: 'hi' } })).toBe(1)
    expect(fr.global.t('hello')).toBe('hello')

    // the same for a composer created later
    const later = createI18n({ locale: 'fr', messages: { fr: en } })
    expect(later.global.t('hello')).toBe('hello')
  })

  test('replacements are followed in order, for each locale', () => {
    const a = { hello: 'a' }
    const en = createI18n({ locale: 'en', messages: { en: a } })
    const fr = createI18n({ locale: 'fr', messages: { fr: a } })
    // the replacement keyed by locale applies to `en` only, and the next one to what still holds `a`
    expect(runtime().replaceLocaleMessages({ en: a }, { en: { hello: 'b' } })).toBe(1)
    expect(runtime().replaceLocaleMessages(a, { hello: 'c' })).toBe(1)
    expect(en.global.t('hello')).toBe('b')
    expect(fr.global.t('hello')).toBe('c')

    // composers created later get what the existing ones have
    expect(createI18n({ locale: 'en', messages: { en: a } }).global.t('hello')).toBe('b')
    expect(createI18n({ locale: 'fr', messages: { fr: a } }).global.t('hello')).toBe('c')
  })

  test('nothing, if the new object itself was replaced before', () => {
    const a = { hello: 'a' }
    const b = { hello: 'b' }
    const fr = createI18n({ locale: 'fr', messages: { fr: a } })
    createI18n({ locale: 'en', messages: { en: a } })
    expect(runtime().replaceLocaleMessages({ en: a }, { en: b })).toBe(1)
    expect(runtime().replaceLocaleMessages(b, { hello: 'c' })).toBe(1)

    // `setLocaleMessage()` would take 'c' for `b`, but composers created later with `a` would get `b`
    expect(runtime().replaceLocaleMessages({ fr: a }, { fr: b })).toBe(0)
    expect(fr.global.t('hello')).toBe('a')
  })

  test.each([
    ['of a locale', (en: object) => ({ locale: 'en', resource: en })],
    ['keyed by locale', (en: object) => ({ locale: '', resource: { en } })]
  ])('a custom block %s is merged from the latest object', (_, toBlock) => {
    const en = { hello: 'hello' }
    const next = { hello: 'hi' }
    const block = toBlock(en)
    createI18n({ locale: 'en', messages: { en } })
    expect(runtime().replaceLocaleMessages(en, next)).toBe(1)

    const later = createComposer({ locale: 'en', __i18n: [block] } as ComposerOptions)
    expect(later.t('hello')).toBe('hi')
    expect(block).toEqual(toBlock({ hello: 'hello' }))
    // and the next change finds that copy, so that the page is reloaded
    expect(runtime().replaceLocaleMessages(next, { hello: 'hey' })).toBe(0)
  })

  test('copies made later are made from the latest object', () => {
    const en = { hello: 'hello' }
    createI18n({ locale: 'en', messages: { en } })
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
    expect(createComposer({ locale: 'en', flatJson: true, messages: { en } }).t('hello')).toBe('hi')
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
    const i18n = createI18n({ locale: 'en' })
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

  test('nothing, if an earlier replacement writes into the messages of another composer', () => {
    const en = { hello: 'hello' }
    // the first composer creates the hook
    createComposer({ locale: 'en' })
    runtime().register({
      messages: { value: { en } },
      setLocaleMessage() {
        runtime().recordWrite!(en, [{ extra: 'extra' }])
      }
    })
    const other = createComposer({ locale: 'en', messages: { en } })

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(toRaw(other.getLocaleMessage('en'))).toBe(en)
  })

  test('nothing, if an earlier replacement writes into the new messages', () => {
    const en = { hello: 'hello' }
    const next = { hello: 'hi' }
    // the first composer creates the hook
    createComposer({ locale: 'en' })
    const messages: Record<string, unknown> = { en }
    const setLocaleMessage = (locale: string, message: unknown): void => {
      messages[locale] = message
      runtime().recordWrite!(next, [{ extra: 'extra' }])
    }
    // two composers that hold the same `messages` object, and one with its own
    runtime().register({ messages: { value: messages }, setLocaleMessage })
    runtime().register({ messages: { value: messages }, setLocaleMessage })
    const other = createComposer({ locale: 'en', messages: { en } })

    expect(runtime().replaceLocaleMessages(en, next)).toBe(0)
    expect(toRaw(other.getLocaleMessage('en'))).toBe(en)
  })

  test('replaced, if composers hold the same `messages` object', () => {
    const en = { hello: 'hello' }
    const next = { hello: 'hi' }
    // the first composer creates the hook
    createComposer({ locale: 'en' })
    const messages: Record<string, unknown> = { en }
    const setLocaleMessage = vi.fn((locale: string, message: unknown) => {
      messages[locale] = message
    })
    runtime().register({ messages: { value: messages }, setLocaleMessage })
    runtime().register({ messages: { value: messages }, setLocaleMessage })

    expect(runtime().replaceLocaleMessages(en, next)).toBe(2)
    expect(messages.en).toBe(next)
    expect(setLocaleMessage).toHaveBeenCalledTimes(1)
  })
})

// v11 holds the `messages` object of the application as it is, and can share the hook on one page
describe('composers of v11 whose `messages` object can not be written into', () => {
  test.each([
    ['frozen', (messages: Record<string, unknown>) => Object.freeze(messages)],
    ['readonly', (messages: Record<string, unknown>) => readonly(messages)]
  ])('nothing, if it is %s', (_, wrap) => {
    const en = { hello: 'hello' }
    createI18n({ locale: 'en' })
    const messages = ref(wrap({ en })) as Ref<Record<string, unknown>>
    const unregister = runtime().register({
      messages,
      setLocaleMessage(locale, message) {
        messages.value[locale] = message
      }
    })
    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(toRaw(messages.value.en)).toBe(en)
    unregister()
  })
})

describe('composers of components', () => {
  test('local scope: the translation is rendered again, and the state is kept', async () => {
    const en = { message: 'count: {n}' }
    const i18n = createI18n({ locale: 'en' })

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

    expect(runtime().replaceLocaleMessages(en, { message: 'number: {n}' })).toBe(1)
    await nextTick()
    expect(wrapper.html()).toEqual('<p>number: 3</p>')
  })

  test('isolated scope', async () => {
    const en = { status: 'active' }
    const i18n = createI18n({ locale: 'en' })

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
    const i18n = createI18n({ locale: 'en', messages: { en: global } })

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
    const other = createI18n({ locale: 'en', messages: { en: disposed } })
    other.dispose()
    expect(runtime().replaceLocaleMessages(disposed, { hello: 'hi' })).toBe(0)
  })
})

describe('the hook', () => {
  test('registers to the hook of the same version from another copy of vue-i18n', () => {
    const unregister = vi.fn<() => void>()
    const hook = {
      version: 1,
      replaceLocaleMessages: vi.fn<VueI18nHmrRuntime['replaceLocaleMessages']>(),
      register: vi.fn<VueI18nHmrRuntime['register']>(() => unregister)
    }
    ;(globalThis as Record<string, unknown>)[HMR_RUNTIME_KEY] = hook

    const i18n = createI18n({ locale: 'en' })
    expect(runtime()).toBe(hook)
    expect(hook.register).toHaveBeenCalledWith(i18n.global)

    i18n.dispose()
    expect(unregister).toHaveBeenCalled()
  })

  test('counts an object that a bundler plugin registers, whose setter does nothing', () => {
    const en = { hello: 'hello' }
    createI18n({ locale: 'en', messages: { en } })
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
      replaceLocaleMessages: vi.fn<VueI18nHmrRuntime['replaceLocaleMessages']>(),
      register: vi.fn<VueI18nHmrRuntime['register']>()
    }
    ;(globalThis as Record<string, unknown>)[HMR_RUNTIME_KEY] = hook

    createI18n({ locale: 'en' })
    expect(runtime()).toBe(hook)
    expect(hook.register).not.toHaveBeenCalled()
    // marked, so that it replaces nothing and the page is reloaded
    expect(runtime().incompatible).toBe(true)
  })

  test('is not there in a browser without `WeakRef`, and composers work', () => {
    vi.stubGlobal('WeakRef', undefined)
    try {
      const composer = createComposer({ locale: 'en', messages: { en: { hello: 'hello' } } })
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
    const i18n = createI18n({ locale: 'en', messages: { en } })
    runtime().incompatible = true

    expect(runtime().replaceLocaleMessages(en, { hello: 'hi' })).toBe(0)
    expect(i18n.global.t('hello')).toBe('hello')
  })
})
