import {
  getGlobalThis,
  hasOwn,
  isFunction,
  isObject,
  isPlainObject
} from '@intlify/shared'
import { isReadonly, toRaw } from 'vue'

/**
 * A composer as the HMR hook uses it
 *
 * @internal
 */
export interface HmrComposer {
  readonly messages: { readonly value: object }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
   * such as `{ en: { ... } }`. Nothing is replaced, as reloading the page would give another result, if:
   * - the locales of messages keyed by locale are added or removed
   * - a composer holds a copy that vue-i18n made from `prev`, which would keep the old messages
   * - a composer holds messages of `prev` that vue-i18n wrote other messages into, which would be lost
   */
  replaceLocaleMessages(prev: unknown, next: unknown): number
  /**
   * Register a composer, and return the function that unregisters it.
   * Other copies of vue-i18n on the page also register their composers here.
   */
  register(composer: HmrComposer): () => void
  /**
   * The latest messages for `value` of `locale`, after the replacements so far, or `value` itself.
   *
   * @remarks
   * A module that imports a locale resource keeps its old export after a hot update. So vue-i18n resolves
   * the messages that it gets, such as in a component mounted after the update, before it holds or copies
   * them.
   */
  resolve(value: unknown, locale: string): unknown
  /**
   * Record that vue-i18n made the locale messages `copy` from `sources`.
   * Other copies of vue-i18n on the page also record their copies here.
   */
  recordCopy(copy: object, sources: object[]): void
  /**
   * Record that vue-i18n wrote `sources` into the locale messages `target`, which can be an object of the
   * application. `target` is then no longer the messages of one resource, and can't be replaced as a whole.
   *
   * @remarks
   * v11 writes into the messages that it gets. v12 copies before it writes, so it does not call this, and
   * the hook of v12.0.0-alpha.24 does not have it.
   */
  recordWrite?(target: object, sources: object[]): void
  /**
   * Whether a copy of vue-i18n on the page found this hook with another version, and so could not register
   * its composers. Then `replaceLocaleMessages()` replaces nothing, as those composers would keep the old
   * messages.
   */
  incompatible: boolean
}

// a replacement of locale messages, numbered in order. A replacement in messages keyed by locale has the locale,
// as it applies only to that locale
interface Replacement {
  seq: number
  next: unknown
  locale?: string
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
  // the objects that each copied locale was made from, including the sources of the copies among them
  const copies = new WeakMap<object, Set<object>>()
  // the locales that vue-i18n wrote other messages into
  const written = new WeakSet<object>()
  // the replacements of each object, in order
  let sequence = 0
  const history = new WeakMap<object, Replacement[]>()

  function record(value: object, replacement: Replacement): void {
    let replacements = history.get(value)
    if (replacements == null) {
      history.set(value, (replacements = []))
    }
    replacements.push(replacement)
  }

  // follow, in order, the first replacement of each object that applies to `locale` and comes after the one
  // that led to the object. The numbers only grow, so this ends, also when an object comes back
  function resolve(value: unknown, locale: string): unknown {
    let current = value
    let seq = 0
    while (isObject(current)) {
      const replacements = history.get(toRaw(current))
      let found: Replacement | undefined
      for (let i = 0; replacements != null && i < replacements.length; i++) {
        const replacement = replacements[i]
        if (
          replacement.seq > seq &&
          (replacement.locale == null || replacement.locale === locale)
        ) {
          found = replacement
          break
        }
      }
      if (found == null) {
        break
      }
      current = found.next
      seq = found.seq
    }
    return current
  }

  function register(composer: HmrComposer): () => void {
    const ref = new WeakRef(composer)
    composers.add(ref)
    return () => {
      composers.delete(ref)
    }
  }

  function recordCopy(copy: object, sources: object[]): void {
    let made = copies.get(copy)
    if (made == null) {
      copies.set(copy, (made = new Set()))
    }
    for (let i = 0; i < sources.length; i++) {
      const source = sources[i]
      if (source === copy) {
        continue
      }
      made.add(source)
      const inner = copies.get(source)
      if (inner != null) {
        for (const s of inner) {
          made.add(s)
        }
      }
    }
  }

  function recordWrite(target: object, sources: object[]): void {
    // the messages are compared as raw objects, and another copy of vue-i18n can pass reactive proxies
    const raw = toRaw(target)
    written.add(raw)
    recordCopy(
      raw,
      sources.map(source => toRaw(source))
    )
  }

  // whether `value` is a copy that vue-i18n made from `prev`, or from a locale of `prev`
  function isCopiedFrom(
    value: unknown,
    prev: Record<string, unknown>
  ): boolean {
    const sources = isObject(value) ? copies.get(value) : undefined
    if (sources == null) {
      return false
    }
    if (sources.has(prev)) {
      return true
    }
    const locales = Object.keys(prev)
    for (let i = 0; i < locales.length; i++) {
      const locale = toRaw(prev[locales[i]])
      if (isObject(locale) && sources.has(locale)) {
        return true
      }
    }
    return false
  }

  function replaceLocaleMessages(prev: unknown, next: unknown): number {
    if (
      runtime.incompatible ||
      !isPlainObject(prev) ||
      !isPlainObject(next) ||
      toRaw(prev) === toRaw(next)
    ) {
      return 0
    }
    const prevLocales = toRaw(prev) as Record<string, unknown>
    const nextLocales = next as Record<string, unknown>

    // collect first, so that nothing is replaced if the page is to be reloaded
    const replacements: [HmrComposer, string, unknown, unknown][] = []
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
        // a locale can be held through a reactive proxy, such as the one that `getLocaleMessage()` returns
        const message = toRaw(messages[locale])
        const held =
          message === prevLocales ||
          (hasOwn(prevLocales, locale) &&
            message === toRaw(prevLocales[locale]))
        if (held && isObject(message) && written.has(message)) {
          // the messages that were written into it would be lost
          return 0
        }
        if (held && isReadonly(composer.messages.value)) {
          // v11 holds the `messages` object of the application as it is, and Vue only warns when a readonly one
          // is set. This is not checked after the setter, as bundler plugins register objects whose setter does
          // nothing, to know whether vue-i18n refuses to replace
          return 0
        }
        if (message === prevLocales) {
          // the messages of one locale
          replacements.push([composer, locale, message, next])
        } else if (
          hasOwn(prevLocales, locale) &&
          message === toRaw(prevLocales[locale])
        ) {
          // messages keyed by locale
          replacements.push([composer, locale, message, nextLocales[locale]])
          keyed = true
        } else if (isCopiedFrom(message, prevLocales)) {
          return 0
        }
      }
    }

    if (keyed && !hasSameKeys(prevLocales, nextLocales)) {
      return 0
    }
    if (replacements.length === 0) {
      return 0
    }

    // record before replacing, so that a composer created meanwhile, such as by a watcher, also gets `next`
    const seq = ++sequence
    record(prevLocales, { seq, next })
    if (keyed) {
      const locales = Object.keys(prevLocales)
      for (let i = 0; i < locales.length; i++) {
        const value = toRaw(prevLocales[locales[i]])
        if (isObject(value)) {
          record(value, {
            seq,
            next: nextLocales[locales[i]],
            locale: locales[i]
          })
        }
      }
    }
    for (let i = 0; i < replacements.length; i++) {
      const [, locale, , message] = replacements[i]
      if (toRaw(resolve(message, locale)) !== toRaw(message)) {
        // `message` was replaced itself before, so `setLocaleMessage()` would take what it was replaced with,
        // while the composers created later get `message`
        return 0
      }
    }
    for (let i = 0; i < replacements.length; i++) {
      const [composer, locale, held, message] = replacements[i]
      // a watcher run by an earlier replacement can change this composer, such as by merging into it
      const messages = toRaw(composer.messages.value) as Record<string, unknown>
      const current = toRaw(messages[locale])
      const incoming = toRaw(message)
      if (isObject(incoming) && written.has(incoming)) {
        // such a watcher can also write into the new messages, which are then not the ones of the resource
        return 0
      }
      if (current === incoming && current !== held) {
        // replaced already, through another composer that holds the same `messages` object, as v11 allows
        continue
      }
      if (current !== held || (isObject(held) && written.has(held))) {
        return 0
      }
      try {
        composer.setLocaleMessage(locale, message)
      } catch {
        // such as the `messages` object that the application has frozen, which v11 holds as it is
        return 0
      }
    }
    return replacements.length
  }

  const runtime: VueI18nHmrRuntime = {
    version: HMR_RUNTIME_VERSION,
    replaceLocaleMessages,
    register,
    recordCopy,
    recordWrite,
    resolve,
    incompatible: false
  }
  return runtime
}

// the hook on the page, created by the first call. `undefined` in a browser without `WeakRef`, and if another
// copy of vue-i18n has created a hook of another version, which is marked, so that it replaces nothing and the
// page is reloaded
function getHmrRuntime(): VueI18nHmrRuntime | undefined {
  const target = getGlobalThis()
  let runtime = target[HMR_RUNTIME_KEY] as VueI18nHmrRuntime | undefined
  if (runtime == null) {
    if (typeof WeakRef === 'undefined') {
      // an old browser: go on without the hook, and the page is reloaded as before
      return undefined
    }
    runtime = target[HMR_RUNTIME_KEY] = createHmrRuntime()
  }
  if (runtime.version !== HMR_RUNTIME_VERSION) {
    runtime.incompatible = true
    return undefined
  }
  return runtime
}

/**
 * Register a composer to the HMR hook, and return the function that unregisters it
 *
 * @remarks
 * If another copy of vue-i18n has created a hook of another version, the composer is not registered,
 * and the page is reloaded as without the hook.
 *
 * @internal
 */
export function registerHmrComposer(
  composer: HmrComposer
): (() => void) | undefined {
  const runtime = getHmrRuntime()
  return runtime && isFunction(runtime.register)
    ? runtime.register(composer)
    : undefined
}

/**
 * Record that vue-i18n wrote `sources` into the locale messages `target`, for the HMR hook
 *
 * @internal
 */
export function recordLocaleWrite(
  target: unknown,
  ...sources: unknown[]
): void {
  const runtime = getHmrRuntime()
  if (runtime == null || !isObject(target)) {
    return
  }
  if (!isFunction(runtime.recordWrite)) {
    // the hook of vue-i18n 12.0.0-alpha.24 can't know about writes, so reload the page
    runtime.incompatible = true
    return
  }
  const raws: object[] = []
  for (let i = 0; i < sources.length; i++) {
    if (isObject(sources[i])) {
      raws.push(toRaw(sources[i] as object))
    }
  }
  runtime.recordWrite(toRaw(target), raws)
}

/**
 * The latest messages for `value` of `locale`, after the HMR replacements so far, or `value` itself
 *
 * @internal
 */
export function resolveLocaleMessage<T>(value: T, locale: string): T {
  const runtime = getHmrRuntime()
  return runtime && isFunction(runtime.resolve)
    ? (runtime.resolve(value, locale) as T)
    : value
}
