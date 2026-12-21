import { getGlobalThis, hasOwn, isFunction, isPlainObject } from '@intlify/shared'
import { toRaw } from 'vue'

/**
 * A composer as the HMR hook uses it
 *
 * @internal
 */
export interface HmrComposer {
  readonly messages: { readonly value: object }
  setLocaleMessage(locale: string, message: any): void
}

/**
 * The hook that replaces locale messages for HMR, at `globalThis.__VUE_I18N_HMR_RUNTIME__`
 *
 * @remarks
 * It is there only in development, in the browser. When a locale resource changes, a bundler plugin calls
 * `replaceLocaleMessages()` with the old and the new export of the resource, and reloads the page if it
 * returns `0`. This is an internal contract with the bundler plugins, not a public API.
 *
 * @internal
 */
export interface VueI18nHmrRuntime {
  readonly version: number
  /**
   * In every composer that holds `prev` as is, replace it with `next`, and return how many locales are
   * replaced.
   *
   * @remarks
   * `prev` is the messages of one locale, such as `en` in `messages: { en }`, or messages keyed by locale,
   * such as `{ en: { ... } }`. If the locales of messages keyed by locale are added or removed, nothing is
   * replaced, as reloading the page would give another result.
   */
  replaceLocaleMessages(prev: unknown, next: unknown): number
  /**
   * Register a composer, and return the function that unregisters it.
   * Other copies of vue-i18n on the page also register their composers here.
   */
  register(composer: HmrComposer): () => void
}

const HMR_RUNTIME_VERSION = 1
const HMR_RUNTIME_KEY = '__VUE_I18N_HMR_RUNTIME__'

function hasSameKeys(a: object, b: object): boolean {
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) {
    return false
  }
  for (let i = 0; i < keys.length; i++) {
    if (!hasOwn(b, keys[i])) {
      return false
    }
  }
  return true
}

function createHmrRuntime(): VueI18nHmrRuntime {
  // composers are held weakly, so that the ones that are never disposed, such as in tests, can be collected
  const composers = new Set<WeakRef<HmrComposer>>()

  function register(composer: HmrComposer): () => void {
    const ref = new WeakRef(composer)
    composers.add(ref)
    return () => {
      composers.delete(ref)
    }
  }

  function replaceLocaleMessages(prev: unknown, next: unknown): number {
    if (!isPlainObject(prev) || !isPlainObject(next) || prev === next) {
      return 0
    }
    const prevLocales = prev as Record<string, unknown>
    const nextLocales = next as Record<string, unknown>

    // collect first, so that nothing is replaced if the page is to be reloaded
    const replacements: [HmrComposer, string, unknown][] = []
    let keyed = false
    for (const ref of composers) {
      const composer = ref.deref()
      if (composer == null) {
        composers.delete(ref)
        continue
      }
      const messages = toRaw(composer.messages.value) as Record<string, unknown>
      const locales = Object.keys(messages)
      for (let i = 0; i < locales.length; i++) {
        const locale = locales[i]
        const message = messages[locale]
        if (message === prev) {
          // the messages of one locale
          replacements.push([composer, locale, next])
        } else if (hasOwn(prevLocales, locale) && message === prevLocales[locale]) {
          // messages keyed by locale
          replacements.push([composer, locale, nextLocales[locale]])
          keyed = true
        }
      }
    }

    if (keyed && !hasSameKeys(prevLocales, nextLocales)) {
      return 0
    }
    for (let i = 0; i < replacements.length; i++) {
      const [composer, locale, message] = replacements[i]
      composer.setLocaleMessage(locale, message)
    }
    return replacements.length
  }

  return { version: HMR_RUNTIME_VERSION, replaceLocaleMessages, register }
}

/**
 * Register a composer to the HMR hook, and return the function that unregisters it
 *
 * @remarks
 * The hook is created by the first call. If another copy of vue-i18n has created a hook of another version,
 * the composer is not registered, and the page is reloaded as without the hook.
 *
 * @internal
 */
export function registerHmrComposer(composer: HmrComposer): (() => void) | undefined {
  const target = getGlobalThis()
  let runtime = target[HMR_RUNTIME_KEY] as VueI18nHmrRuntime | undefined
  if (runtime == null) {
    runtime = target[HMR_RUNTIME_KEY] = createHmrRuntime()
  }
  if (runtime.version !== HMR_RUNTIME_VERSION || !isFunction(runtime.register)) {
    return
  }
  return runtime.register(composer)
}
