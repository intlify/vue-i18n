/**
 * @vitest-environment node
 */

import { computed, nextTick, watch, watchSyncEffect } from 'vue'
import { createComposer } from '../src/composer'

import type { ComposerOptions } from '../src/composer'

// without `window`, the composer keeps the messages and formats in a `shallowRef`, as during SSR
test('runs without window', () => {
  expect(typeof window).toEqual('undefined')
})

describe('resource updates', () => {
  test('updates availableLocales when adding locales', () => {
    const composer = createComposer({ locale: 'en' })
    expect(composer.availableLocales.value).toEqual(['en'])
    composer.setLocaleMessage('ja', {})
    expect(composer.availableLocales.value).toEqual(['en', 'ja'])
    composer.mergeLocaleMessage('fr', {})
    expect(composer.availableLocales.value).toEqual(['en', 'fr', 'ja'])
  })

  test.each(['pre', 'sync'] as const)('notifies once per new locale (%s)', async flush => {
    const composer = createComposer({ locale: 'en' })
    const onChange = vi.fn<() => void>().mockImplementationOnce(() => {
      composer.mergeLocaleMessage('ja', { shared: 'default' })
    })
    const stop = watch(composer.availableLocales, onChange, { flush })
    composer.setLocaleMessage('ja', {})
    await nextTick()
    expect(onChange).toHaveBeenCalledTimes(1)

    composer.setLocaleMessage('ja', { hello: 'Hi' })
    composer.mergeLocaleMessage('ja', { shared: 'new' })
    await nextTick()
    stop()
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  test('updates computed message lookups', () => {
    const composer = createComposer({ locale: 'en', missingWarn: false })
    const text = computed(() => composer.t('hello'))
    const exists = computed(() => composer.te('hello'))
    const message = computed(() => composer.tm('hello'))
    const read = () => [text.value, exists.value, message.value]

    expect(read()).toEqual(['hello', false, {}])
    composer.mergeLocaleMessage('en', { hello: 'Hi' })
    expect(read()).toEqual(['Hi', true, 'Hi'])
    composer.mergeLocaleMessage('en', { hello: 'Hey' })
    expect(read()).toEqual(['Hey', true, 'Hey'])
    composer.setLocaleMessage('en', {})
    expect(read()).toEqual(['hello', false, {}])
  })

  test('a sync watcher sees the latest messages and formats', () => {
    const composer = createComposer<ComposerOptions>({
      locale: 'en',
      messages: { en: { hello: 'Hello' } },
      datetimeFormats: { en: { short: { year: 'numeric' } } },
      numberFormats: { en: { decimal: { minimumFractionDigits: 0 } } }
    })
    const date = computed(() => composer.d(Date.UTC(2024, 5, 1), 'short'))
    const number = computed(() => composer.n(1, 'decimal'))
    const seen: string[][] = []
    const stop = watchSyncEffect(() => {
      seen.push([composer.t('hello'), date.value, number.value])
    })
    const formats: string[] = []
    const stopDate = watchSyncEffect(() => {
      composer.getDateTimeFormat('en')
      formats.push('date')
    })
    const stopNumber = watchSyncEffect(() => {
      composer.getNumberFormat('en')
      formats.push('number')
    })
    composer.setLocaleMessage('en', { hello: 'Hi' })
    composer.setDateTimeFormat('en', { short: { year: '2-digit' } })
    composer.mergeDateTimeFormat('en', { short: { year: 'numeric' } })
    composer.setNumberFormat('en', { decimal: { minimumFractionDigits: 1 } })
    composer.mergeNumberFormat('en', { decimal: { minimumFractionDigits: 2 } })
    stop()
    stopDate()
    stopNumber()

    expect(formats).toEqual(['date', 'number', 'date', 'date', 'number', 'number'])
    expect(seen).toEqual([
      ['Hello', '2024', '1'],
      ['Hi', '2024', '1'],
      ['Hi', '24', '1'],
      ['Hi', '2024', '1'],
      ['Hi', '2024', '1.0'],
      ['Hi', '2024', '1.00']
    ])
  })
})

describe('locales named after Object.prototype properties', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    for (const target of [Object.prototype, Object, Object.prototype.toString]) {
      delete (target as Record<string, unknown>).polluted
    }
  })

  test.each([
    'setLocaleMessage',
    'mergeLocaleMessage',
    'setDateTimeFormat',
    'mergeDateTimeFormat',
    'setNumberFormat',
    'mergeNumberFormat'
  ] as const)('%s ignores them', method => {
    for (const locale of ['__proto__', 'constructor', 'toString']) {
      const options = {
        locale: 'en',
        messages: { en: {} },
        datetimeFormats: { en: {} },
        numberFormats: { en: {} }
      }
      const composer = createComposer(options)
      const write: (locale: string, value: object) => void = composer[method]
      const lookup = vi.fn<() => boolean>(() => composer.te('hello'))
      const stop = watchSyncEffect(lookup)
      write(locale, { polluted: {} })
      stop()

      expect(lookup).toHaveBeenCalledTimes(1)
      for (const target of [Object.prototype, Object, Object.prototype.toString]) {
        expect(Object.prototype.hasOwnProperty.call(target, 'polluted')).toBe(false)
      }
      for (const container of [options.messages, options.datetimeFormats, options.numberFormats]) {
        expect(Object.getPrototypeOf(container)).toBe(Object.prototype)
        expect(Object.keys(container)).toEqual(['en'])
      }
    }
  })
})

describe('objects passed in as resources', () => {
  // `ComposerOptions` keeps the composer untyped, so that any locale can be set
  const create = (options: ComposerOptions) => createComposer(options)

  test('composers that share them do not see the writes of each other', () => {
    const messages = { en: { hello: 'hello' } }
    const a = create({ locale: 'en', messages })
    const b = create({ locale: 'en', missingWarn: false, fallbackWarn: false, messages })
    a.setLocaleMessage('ja', { hello: 'konnichiwa' })
    a.mergeLocaleMessage('en', { bye: 'bye' })

    expect(messages).toEqual({ en: { hello: 'hello' } })
    b.locale.value = 'ja'
    expect(b.t('hello')).toEqual('hello')
    expect(b.te('bye', 'en')).toEqual(false)
    a.locale.value = 'ja'
    expect(a.t('hello')).toEqual('konnichiwa')
  })
})

describe('lookups with locales and keys named after Object.prototype properties', () => {
  test('t and te do not read built-in objects', () => {
    const composer = createComposer({
      locale: 'constructor',
      fallbackLocale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: { en: { name: 'Name', keys: 'Keys' } }
    })
    expect(composer.t('name')).toEqual('Name')
    expect(composer.t('keys')).toEqual('Keys')
    expect(composer.te('toString')).toBe(false)
  })
})
