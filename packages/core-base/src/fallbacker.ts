import {
  isString,
  isArray,
  isBoolean,
  isPlainObject,
  isObject,
  isPromise,
  isFunction
} from '@intlify/shared'
import { DEFAULT_LOCALE } from './context'
import { CoreErrorCodes, createCoreError } from './errors'

import type { Locale, LocaleDetector, FallbackLocale } from './runtime'
import type { CoreContext, CoreInternalContext } from './context'

/** @VueI18nGeneral */
export interface LocaleOptions<Locales = Locale> {
  /**
   * @remarks
   * The locale of localization
   */
  locale?: Locales | LocaleDetector
}

/** @internal */
export function getLocale<Messages, Message>(
  context: CoreContext<Message, Messages>,
  options: LocaleOptions
): string {
  return options.locale != null
    ? resolveLocale(options.locale)
    : resolveLocale(context.locale)
}

// the locales that the detectors with `resolvedOnce` returned, so that each
// detector is called once. The detectors are the keys, so that a detector that
// is no longer used, such as one made for a request, is collected with its
// locale
const resolvedLocales = new WeakMap<LocaleDetector, string>()

/** @internal */
export function resolveLocale(locale: Locale | LocaleDetector) {
  if (isString(locale)) {
    return locale
  } else {
    if (isFunction(locale)) {
      const resolved = locale.resolvedOnce
        ? resolvedLocales.get(locale)
        : undefined
      if (resolved != null) {
        return resolved
      } else if (locale.constructor.name === 'Function') {
        const resolve = locale()
        if (isPromise(resolve)) {
          throw createCoreError(CoreErrorCodes.NOT_SUPPORT_LOCALE_PROMISE_VALUE)
        }
        if (locale.resolvedOnce) {
          resolvedLocales.set(locale, resolve)
        }
        return resolve
      } else {
        throw createCoreError(CoreErrorCodes.NOT_SUPPORT_LOCALE_ASYNC_FUNCTION)
      }
    } else {
      throw createCoreError(CoreErrorCodes.NOT_SUPPORT_LOCALE_TYPE)
    }
  }
}

/**
 * The locale fallbacker
 *
 * @VueI18nGeneral
 */
export type LocaleFallbacker = <Message = string>(
  ctx: CoreContext<Message>,
  fallback: FallbackLocale,
  start: Locale
) => Locale[]

/**
 * Fallback with simple implemenation
 *
 * @remarks
 * A fallback locale function implemented with a simple fallback algorithm.
 *
 * Basically, the chain consists of `start` plus the specified fallback: for a string or array `fallbackLocale`, the value as specified in the props is used; for a map `fallbackLocale`, the map's **keys** are used and the `default` key is skipped since it is not a locale name.
 *
 * @param ctx - A context
 * @param fallback - A {@link FallbackLocale | fallback locale}
 * @param start - A starting {@link Locale | locale}
 *
 * @returns Fallback locales
 *
 * @VueI18nGeneral
 */
export function fallbackWithSimple<Message = string>(
  ctx: CoreContext<Message>,
  fallback: FallbackLocale,
  start: Locale
): Locale[] {
  // prettier-ignore
  return [...new Set(
    [
      start,
      ...(isArray(fallback)
        ? fallback
        : isObject(fallback)
          ? Object.keys(fallback).filter(locale => locale !== 'default')
          : isString(fallback)
            ? [fallback]
            : [start])
    ]
  )]
}

/**
 * Fallback with locale chain
 *
 * @remarks
 * A fallback locale function implemented with a fallback chain algorithm. It's used in VueI18n as default.
 *
 * For the implicit fallback, the chain has the locale and then its parts, from the longest one:
 * `de-DE-bavarian` falls back to `de-DE` and `de`. The parts that have more than 32 subtags or more
 * than 256 characters are skipped, so that a long locale does not make a long chain.
 *
 * Chains are cached per fallback identity, for up to 1000 start locales of each fallback. The chain of
 * a start locale over the limits above is not cached. If you mutate an object or array fallback in
 * place, pass a new object or array instead so that the chain is recomputed.
 *
 * @param ctx - A context
 * @param fallback - A {@link FallbackLocale | fallback locale}
 * @param start - A starting {@link Locale | locale}
 *
 * @returns Fallback locales
 *
 * @VueI18nSee [Fallbacking](../guide/essentials/fallback)
 *
 * @VueI18nGeneral
 */
export function fallbackWithLocaleChain<Message = string>(
  ctx: CoreContext<Message>,
  fallback: FallbackLocale,
  start: Locale
): Locale[] {
  const startLocale = isString(start) ? start : DEFAULT_LOCALE
  const context = ctx as unknown as CoreInternalContext

  // NOTE: chains are cached per fallback value, not per serialized content.
  // object / array fallbacks are keyed by identity in a WeakMap so that their
  // entries are released together with the fallback itself.
  let chains: Map<Locale, Locale[]> | undefined
  if (isObject(fallback)) {
    if (!context.__localeChainObjectCache) {
      context.__localeChainObjectCache = new WeakMap()
    }
    chains = context.__localeChainObjectCache.get(fallback)
    if (!chains) {
      chains = new Map()
      context.__localeChainObjectCache.set(fallback, chains)
    }
  } else {
    if (!context.__localeChainCache) {
      context.__localeChainCache = new Map()
    }
    chains = context.__localeChainCache.get(fallback)
    if (!chains) {
      chains = new Map()
      context.__localeChainCache.set(fallback, chains)
    }
  }

  const cached = chains.get(startLocale)
  if (cached) {
    return cached
  }

  const chain: Locale[] = []

  // first block defined by start
  let block: unknown = [start]

  // while any intervening block found
  while (isArray(block)) {
    block = appendBlockToChain(chain, block, fallback)
  }

  // prettier-ignore
  // last block defined by default
  const defaults = isArray(fallback) || !isPlainObject(fallback)
    ? fallback
    : fallback['default']
      ? fallback['default']
      : null

  // convert defaults to array
  block = isString(defaults) ? [defaults] : defaults
  if (isArray(block)) {
    appendBlockToChain(chain, block, false)
  }

  // keep only the chains of locales within the limits, and only so many of
  // them: the locale can come from outside (e.g. a request), and a new value
  // would otherwise stay for good
  if (isWithinLocaleChainLimits(startLocale)) {
    if (chains.size >= LOCALE_CHAIN_CACHE_SIZE) {
      // delete the oldest entry (a Map keeps the insertion order)
      chains.delete(chains.keys().next().value!)
    }
    chains.set(startLocale, chain)
  }

  return chain
}

// The implicit fallback goes through the parts of a locale (e.g. `de-DE` and
// `de` for `de-DE-bavarian`) that have up to this many subtags and characters.
// Making every part of a long locale would take time and memory in proportion
// to the square of its length
const LOCALE_CHAIN_MAX_SUBTAGS = 32
const LOCALE_CHAIN_MAX_LENGTH = 256

// The number of start locales whose chains are kept for each fallback
const LOCALE_CHAIN_CACHE_SIZE = 1000

function isWithinLocaleChainLimits(locale: Locale): boolean {
  if (locale.length > LOCALE_CHAIN_MAX_LENGTH) {
    return false
  }
  let subtags = 1
  for (let i = locale.indexOf('-'); i !== -1; i = locale.indexOf('-', i + 1)) {
    subtags++
  }
  return subtags <= LOCALE_CHAIN_MAX_SUBTAGS
}

function appendBlockToChain(
  chain: Locale[],
  block: Locale[],
  blocks: FallbackLocale
): unknown {
  let follow: unknown = true
  for (let i = 0; i < block.length && isBoolean(follow); i++) {
    const locale = block[i]
    if (isString(locale)) {
      follow = appendLocaleToChain(chain, block[i], blocks)
    }
  }
  return follow
}

function appendLocaleToChain(
  chain: Locale[],
  locale: Locale,
  blocks: FallbackLocale
): unknown {
  // the locale itself
  let follow = appendItemToChain(chain, locale, blocks)
  if (follow !== true) {
    return follow
  }
  // then its parts within the limits, from the longest one: the ends of the
  // parts are the `-` before the second subtag, the third subtag, and so on
  const ends: number[] = []
  for (
    let i = locale.indexOf('-');
    i !== -1 &&
    i <= LOCALE_CHAIN_MAX_LENGTH &&
    ends.length < LOCALE_CHAIN_MAX_SUBTAGS;
    i = locale.indexOf('-', i + 1)
  ) {
    ends.push(i)
  }
  for (let i = ends.length - 1; i >= 0 && follow === true; i--) {
    follow = appendItemToChain(chain, locale.slice(0, ends[i]), blocks)
  }
  return follow
}

function appendItemToChain(
  chain: Locale[],
  target: Locale,
  blocks: FallbackLocale
): unknown {
  let follow: unknown = false
  if (!chain.includes(target)) {
    follow = true
    if (target) {
      follow = target[target.length - 1] !== '!'
      const locale = target.replace(/!/g, '')
      chain.push(locale)
      if (
        (isArray(blocks) || isPlainObject(blocks)) &&
        (blocks as any)[locale] // eslint-disable-line @typescript-eslint/no-explicit-any
      ) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        follow = (blocks as any)[locale]
      }
    }
  }
  return follow
}
