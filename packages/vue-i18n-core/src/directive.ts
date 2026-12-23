import {
  inBrowser,
  isNumber,
  isPlainObject,
  isString,
  warnOnce
} from '@intlify/shared'
import { callWithErrorHandling, effect, queuePostFlushCb, stop } from 'vue'
import { createI18nError, I18nErrorCodes } from './errors'
import { getInstanceScope } from './utils'
import { getWarnMessage, I18nWarnCodes } from './warnings'

import type { Locale, NamedValue, TranslateOptions } from '@intlify/core-base'
import type {
  ComponentInternalInstance,
  DirectiveBinding,
  EffectScope,
  ObjectDirective,
  WatchStopHandle
} from 'vue'
import type { Composer } from './composer'
import type { I18n, I18nInternal } from './i18n'
import type { VueI18nInternal } from './legacy'

export type VTDirectiveValue = {
  path: string
  locale?: Locale
  args?: NamedValue
  choice?: number
  plural?: number
}

// `ErrorCodes.DIRECTIVE_HOOK` of Vue, which exports `ErrorCodes` since v3.4 only
const DIRECTIVE_HOOK_ERROR = 8

// Vue runs post-flush jobs in the order of their ids, and the ones without an id last. Vue v3.6 takes the id as
// an argument, and earlier versions read it from the job. `-1` has a special meaning in Vue
const WRITE_JOB_ID = -2

// How many errors one `v-t` reports in a flush, the same as the limit of Vue for recursive updates. An error
// handler can change to a locale that fails each time.
const REPORT_LIMIT = 100

const pendingWrites = /* #__PURE__*/ new Set<() => void>()
let isWriting = false

// Write the texts after the components are rendered, so that an element that is removed at the same time keeps
// its text in `<Transition>`, and before the post-flush watchers and the `updated` hooks of the application,
// which can read the text. One job writes all of them, so that it also finishes the writes that an error handler
// causes by changing the locale. Vue would run these after the hooks, or ignore them.
//
// Each batch is a new job, because Vue counts how often the same job runs in a flush, and skips it for good in
// development when post-flush watchers cause more than 100 batches.
let writeJob: SchedulerJob | undefined

function createWriteJob(): SchedulerJob {
  const job: SchedulerJob = () => {
    writeJob = undefined
    isWriting = true
    try {
      // this also visits what is added during the loop
      for (const write of pendingWrites) {
        pendingWrites.delete(write)
        write()
      }
    } finally {
      isWriting = false
    }
  }
  job.id = WRITE_JOB_ID
  return job
}

function queueWrite(write: () => void): void {
  pendingWrites.add(write)
  if (!isWriting) {
    queuePostFlushCb((writeJob ||= createWriteJob()), WRITE_JOB_ID)
  }
}

type SchedulerJob = (() => void) & { id?: number }

declare global {
  interface HTMLElement {
    __i18nWatcher?: WatchStopHandle
    __i18nUpdate?: (value: unknown) => void
    __composer?: Composer
  }
}

function getComposer(
  i18n: I18n,
  instance: ComponentInternalInstance
): Composer {
  const i18nInternal = i18n as unknown as I18nInternal
  if (i18n.mode === 'composition') {
    return (i18nInternal.__getInstance(instance) || i18n.global) as Composer
  } else {
    const vueI18n = i18nInternal.__getInstance(instance)
    return vueI18n != null
      ? // the composer of the local scope that `useI18n()` made has no `__composer`
        (vueI18n as unknown as VueI18nInternal).__composer ||
          (vueI18n as unknown as Composer)
      : (i18n.global as unknown as VueI18nInternal).__composer
  }
}

/**
 * Translation Directive (`v-t`)
 *
 * @remarks
 * Update the element `textContent` that localized with locale messages.
 *
 * You can use string syntax or object syntax.
 *
 * String syntax can be specified as a keypath of locale messages.
 *
 * If you can be used object syntax, you need to specify as the object key the following params
 *
 * ```
 * - path: required, key of locale messages
 * - locale: optional, locale
 * - args: optional, for list or named formatting
 * ```
 *
 * @example
 * ```html
 * <!-- string syntax: literal -->
 * <p v-t="'foo.bar'"></p>
 *
 * <!-- string syntax: binding via data or computed props -->
 * <p v-t="msg"></p>
 *
 * <!-- object syntax: literal -->
 * <p v-t="{ path: 'hi', locale: 'ja', args: { name: 'kazupon' } }"></p>
 *
 * <!-- object syntax: binding via data or computed props -->
 * <p v-t="{ path: greeting, args: { name: fullName } }"></p>
 * ```
 *
 * @deprecated will be removed at vue-i18n v12
 *
 * @VueI18nDirective
 */
export type TranslationDirective<T = HTMLElement> = ObjectDirective<T>

/**
 * @deprecated will be removed at vue-i18n v12
 */
export function vTDirective(i18n: I18n): TranslationDirective<HTMLElement> {
  const translate = (composer: Composer, value: unknown): string =>
    Reflect.apply(composer.t, composer, [...makeParams(parseValue(value))])

  const resolveComposer = (binding: DirectiveBinding): Composer => {
    if (__DEV__) {
      warnOnce(
        getWarnMessage(I18nWarnCodes.DEPRECATE_TRANSLATE_CUSTOME_DIRECTIVE)
      )
    }

    const { instance } = binding
    /* istanbul ignore if */
    if (!instance || !instance.$) {
      throw createI18nError(I18nErrorCodes.UNEXPECTED_ERROR)
    }

    return getComposer(i18n, instance.$)
  }

  const register = (el: HTMLElement, binding: DirectiveBinding): void => {
    const composer = resolveComposer(binding)
    if (inBrowser) {
      // Create the effect in the effect scope of the component, so that it also
      // stops when `<Suspense>` discards a pending branch (#2795).
      const instance = binding.instance!.$
      const scope = getInstanceScope(instance)
      if (scope.active) {
        trackTranslation(el, composer, binding.value, instance, scope)
        return
      }
    }
    el.__composer = composer
    el.textContent = translate(composer, binding.value)
  }

  // Track what the translation reads, such as the locale, the fallback locale and the messages, as `t()` in a
  // template does. The text is written without rendering the component again, because that does not reach an
  // element in a slot, and loops when the arguments differ in every render.
  const trackTranslation = (
    el: HTMLElement,
    composer: Composer,
    value: unknown,
    instance: ComponentInternalInstance,
    scope: EffectScope
  ): void => {
    let changed = false
    let failure: { error: unknown } | undefined
    let reported = 0

    // An effect that throws in its first run is stopped by Vue, so keep the error. The next change of what the
    // translation read before the error then translates again.
    const write = (): void => {
      changed = false
      failure = undefined
      try {
        const textContent = translate(composer, value)
        if (textContent !== el.textContent) {
          el.textContent = textContent
        }
      } catch (error) {
        failure = { error }
      }
    }
    const throwFailure = (): void => {
      if (failure) {
        throw failure.error
      }
    }

    const update = (): void => {
      // the element can be unmounted, or updated by `beforeUpdate`, after the write is queued
      if (!el.__i18nWatcher || !changed) {
        return
      }
      runner()
      if (!failure || reported >= REPORT_LIMIT) {
        return
      }
      if (!reported++) {
        // after the flush
        void Promise.resolve().then(() => (reported = 0))
      }
      try {
        // to the same handlers as an error in a hook of this directive
        callWithErrorHandling(throwFailure, instance, DIRECTIVE_HOOK_ERROR)
      } catch (error) {
        // In development, Vue throws an error that nothing handles. Vue never flushes again if a post-flush job
        // throws, so report the error outside of the flush.
        void Promise.reject(error as Error)
      }
    }

    const runner = scope.run(() =>
      effect(write, {
        scheduler: () => {
          changed = true
          queueWrite(update)
        }
      })
    )!
    el.__i18nWatcher = () => stop(runner)
    el.__i18nUpdate = newValue => {
      value = newValue
      runner()
      throwFailure()
    }
    // in the hook, which handles the error
    throwFailure()
  }

  const unregister = (el: HTMLElement): void => {
    if (inBrowser && el.__i18nWatcher) {
      el.__i18nWatcher()
      el.__i18nWatcher = undefined
      delete el.__i18nWatcher
    }
    if (el.__i18nUpdate) {
      el.__i18nUpdate = undefined
      delete el.__i18nUpdate
    }
    if (el.__composer) {
      el.__composer = undefined
      delete el.__composer
    }
  }

  const update = (el: HTMLElement, { value }: DirectiveBinding): void => {
    if (el.__i18nUpdate) {
      el.__i18nUpdate(value)
    } else if (el.__composer) {
      el.textContent = translate(el.__composer, value)
    }
  }
  const getSSRProps = (binding: DirectiveBinding) => {
    return { textContent: translate(resolveComposer(binding), binding.value) }
  }

  return {
    created: register,
    // `unmounted` is too late: the text would be written before it
    beforeUnmount: unregister,
    beforeUpdate: update,
    getSSRProps
  } as TranslationDirective<HTMLElement>
}

function parseValue(value: unknown): VTDirectiveValue {
  if (isString(value)) {
    return { path: value }
  } else if (isPlainObject(value)) {
    if (!('path' in value)) {
      throw createI18nError(I18nErrorCodes.REQUIRED_VALUE, 'path')
    }
    return value as VTDirectiveValue
  } else {
    throw createI18nError(I18nErrorCodes.INVALID_VALUE)
  }
}

function makeParams(value: VTDirectiveValue): unknown[] {
  const { path, locale, args, choice, plural } = value
  const options = {} as TranslateOptions
  const named: NamedValue = args || {}

  if (isString(locale)) {
    options.locale = locale
  }

  if (isNumber(choice)) {
    options.plural = choice
  }

  if (isNumber(plural)) {
    options.plural = plural
  }

  return [path, named, options]
}
