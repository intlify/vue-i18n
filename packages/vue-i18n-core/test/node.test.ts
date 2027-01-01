/**
 * @vitest-environment node
 */

import { computed, nextTick, watch, watchEffect, watchSyncEffect } from 'vue'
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

  describe.each(['pre', 'sync'] as const)('two plugins using watchEffect (%s)', flush => {
    function setup() {
      const composer = createComposer<ComposerOptions>({
        locale: 'en',
        fallbackLocale: false,
        missingWarn: false
      })
      const { locale } = composer
      const runs: string[][] = []

      function plugin<T extends object>(
        update: (locale: string, resource: T) => void,
        resource: (locale: string) => T
      ) {
        const seen: string[] = []
        runs.push(seen)
        const stop = watchEffect(
          () => {
            const current = locale.value
            seen.push(current)
            // Bound the loop if the plugins start triggering each other again.
            if (seen.length <= 2) {
              update(current, resource(current))
            }
          },
          { flush }
        )
        onTestFinished(stop)
      }

      async function changeLocale() {
        await nextTick()
        expect(runs).toEqual([['en'], ['en']])
        locale.value = 'fr'
        await nextTick()
        expect(runs).toEqual([
          ['en', 'fr'],
          ['en', 'fr']
        ])
      }

      return { composer, plugin, changeLocale }
    }

    test.each(['setLocaleMessage', 'mergeLocaleMessage'] as const)('%s', async method => {
      const { composer, plugin, changeLocale } = setup()
      const text = computed(() => [composer.t('a'), composer.t('b')])
      expect(text.value).toEqual(['a', 'b'])
      plugin(composer[method], locale => ({ a: `A-${locale}` }))
      expect(text.value).toEqual(['A-en', 'b'])
      plugin(composer.mergeLocaleMessage, locale => ({ b: `B-${locale}` }))
      expect(text.value).toEqual(['A-en', 'B-en'])
      await changeLocale()
      expect(text.value).toEqual(['A-fr', 'B-fr'])
    })

    test.each(['setDateTimeFormat', 'mergeDateTimeFormat'] as const)('%s', async method => {
      const { composer, plugin, changeLocale } = setup()
      const date = Date.UTC(2024, 5, 15)
      const dates = computed(() => [composer.d(date, 'a'), composer.d(date, 'b')])
      expect(dates.value).toEqual(['', ''])
      plugin(composer[method], () => ({ a: { month: 'long' } }))
      expect(dates.value).toEqual(['June', ''])
      plugin(composer.mergeDateTimeFormat, () => ({ b: { year: '2-digit' } }))
      expect(dates.value).toEqual(['June', '24'])
      await changeLocale()
      expect(dates.value).toEqual(['juin', '24'])
    })

    test.each(['setNumberFormat', 'mergeNumberFormat'] as const)('%s', async method => {
      const { composer, plugin, changeLocale } = setup()
      const numbers = computed(() => [composer.n(1, 'a'), composer.n(1, 'b')])
      expect(numbers.value).toEqual(['', ''])
      plugin(composer[method], () => ({ a: { minimumFractionDigits: 1 } }))
      expect(numbers.value).toEqual(['1.0', ''])
      plugin(composer.mergeNumberFormat, () => ({ b: { minimumFractionDigits: 2 } }))
      expect(numbers.value).toEqual(['1.0', '1.00'])
      await changeLocale()
      expect(numbers.value).toEqual(['1,0', '1,00'])
    })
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

  test('a sync watcher sees the message of the new fallbackLocale', () => {
    const { t, fallbackLocale } = createComposer({
      locale: 'en',
      fallbackLocale: 'de',
      messages: { en: {}, de: { msg: 'from de' }, fr: { msg: 'from fr' } },
      missingWarn: false,
      fallbackWarn: false
    })
    const seen: string[] = []
    const stop = watchSyncEffect(() => {
      seen.push(t('msg'))
    })
    fallbackLocale.value = ['fr']
    stop()

    expect(seen).toEqual(['from de', 'from fr'])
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
