/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  AST_NODE_PROPS_KEYS,
  isMessageAST,
  isMessageFormat
} from '@intlify/core-base'
import {
  create,
  deepCopy,
  getGlobalThis,
  getOwn,
  hasOwn,
  inBrowser,
  isArray,
  isObject,
  isObjectPrototypeKey,
  isPlainObject,
  isString,
  warn
} from '@intlify/shared'
import * as Vue from 'vue'
import {
  Text,
  createVNode,
  getCurrentInstance as getVueCurrentInstance,
  onScopeDispose,
  toRaw
} from 'vue'
import { recordLocaleWrite, resolveLocaleMessage } from './hmr'
import { I18nWarnCodes, getWarnMessage } from './warnings'

import type { Locale, MessageResolver } from '@intlify/core-base'
import type {
  ComponentInternalInstance,
  EffectScope,
  GenericComponentInstance,
  RendererElement,
  RendererNode
} from 'vue'
import type {
  Composer,
  ComposerOptions,
  CustomBlocks,
  VueMessageType
} from './composer'

type GetLocaleMessagesOptions<Messages = {}> = {
  messages?: { [K in keyof Messages]: Messages[K] }
  __i18n?: CustomBlocks<VueMessageType>
  messageResolver?: MessageResolver
  flatJson?: boolean
}

type VueInstance = GenericComponentInstance | ComponentInternalInstance
type VueInstanceSetter = (instance: VueInstance | null) => void

let mirroredCurrentInstance: VueInstance | null = null

if (__ESM_BUNDLER__) {
  const setters = (
    getGlobalThis() as {
      __VUE_INSTANCE_SETTERS__?: VueInstanceSetter[]
    }
  ).__VUE_INSTANCE_SETTERS__

  // Vue 3.6's public getter excludes Vapor instances. Mirror Vue's private
  // cross-runtime setter registry for v11 compatibility in bundler builds.
  if (isArray(setters)) {
    setters.push(instance => {
      mirroredCurrentInstance = instance
    })
  }
}

declare module 'vue' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface VNode<HostNode = RendererNode, HostElement = RendererElement> {
    toString: () => string // mark for vue-i18n message runtime
  }
}

/**
 * Whether `locale` can't be a key of the locale messages and formats.
 * A property name of `Object.prototype`, such as `__proto__` or `constructor`,
 * would read or replace a built-in object, so it is ignored with a warning.
 */
export function isUnsafeLocale(locale: Locale): boolean {
  if (isObjectPrototypeKey(locale)) {
    __DEV__ &&
      warn(getWarnMessage(I18nWarnCodes.IGNORE_UNSAFE_LOCALE, { locale }))
    return true
  }
  return false
}

function isMessage(value: unknown): boolean {
  return !isObject(value) || isMessageAST(value)
}

/**
 * Transform flat json in obj to normal json in obj
 */
export function handleFlatJson(obj: unknown): unknown {
  // check obj
  if (!isObject(obj)) {
    return obj
  }

  if (isMessageAST(obj)) {
    return obj
  }

  for (const key in obj as object) {
    // check key
    if (!hasOwn(obj, key)) {
      continue
    }

    // handle for normal json
    if (!key.includes('.')) {
      // recursive process value if value is also a object
      if (isObject(obj[key])) {
        handleFlatJson(obj[key])
      }
    }
    // handle for flat json, transform to normal json
    else {
      // go to the last object
      const subKeys = key.split('.')
      const lastIndex = subKeys.length - 1
      let currentObj = obj
      let hasStringValue = false
      let flatKeyLength = -1
      for (let i = 0; i < lastIndex; i++) {
        flatKeyLength += subKeys[i].length + 1
        if (subKeys[i] === '__proto__') {
          throw new Error(`unsafe key: ${subKeys[i]}`)
        }
        const flatKey = key.slice(0, flatKeyLength)
        if (!(subKeys[i] in currentObj)) {
          // NOTE: a message of a shorter flat key may come later (e.g. `a.b` after `a.b.c`).
          // set it here already, so that the longer key is kept flat and not overwritten later.
          // an object is not kept flat, because its messages can't be resolved there
          currentObj[subKeys[i]] =
            isMessage(obj[key]) &&
            hasOwn(obj, flatKey) &&
            isMessage(obj[flatKey])
              ? obj[flatKey]
              : create()
        }
        if (!isObject(currentObj[subKeys[i]])) {
          __DEV__ &&
            warn(
              getWarnMessage(I18nWarnCodes.IGNORE_OBJ_FLATTEN, {
                key: subKeys[i]
              })
            )
          hasStringValue = true
          break
        }
        // NOTE: if the next object is a message AST and the next key is a message AST prop key
        // (including `cacheKey` and the locations), do not go into the message AST
        // and keep the flat key, so that the message AST is not broken.
        // the same goes for a message AST whose own flat key comes later
        if (
          isMessageAST(currentObj[subKeys[i]]) &&
          (AST_NODE_PROPS_KEYS.includes(subKeys[i + 1]) ||
            (i > 0 && hasOwn(obj, flatKey)))
        ) {
          hasStringValue = true
          break
        }
        currentObj = currentObj[subKeys[i]]
      }
      // update last object value, delete old property
      if (!hasStringValue) {
        currentObj[subKeys[lastIndex]] = obj[key]
        delete obj[key]
      }

      // recursive process value if value is also a object
      const target = currentObj[subKeys[lastIndex]]
      if (isObject(target)) {
        handleFlatJson(target)
      }
    }
  }

  return obj
}

function isDictionary(value: unknown): value is Record<string, any> {
  return isObject(value) && !isArray(value)
}

/**
 * Call `fn` with each message (or other value, such as an empty object) in `obj` and the keys to it.
 * Flat keys are split. If `incoming` is true, they are also converted in arrays, and unsafe keys throw an error
 * instead of being skipped.
 * A message AST comes first without the messages nested in it, and then they come.
 */
function eachMessage(
  obj: Record<string, any>,
  parents: string[],
  fn: (keys: string[], value: any) => void,
  incoming = false
): void {
  const ast = isMessageAST(obj)
  Object.keys(obj).forEach(key => {
    if (ast && AST_NODE_PROPS_KEYS.includes(key)) {
      return
    }
    const keys = parents.concat(key.split('.'))
    const unsafe = keys.indexOf('__proto__')
    if (unsafe !== -1) {
      if (incoming && unsafe < keys.length - 1) {
        throw new Error('unsafe key: __proto__')
      }
      return
    }
    const value: any = obj[key]
    if (!isDictionary(value)) {
      // an array is one value, but the objects in it can have flat keys
      fn(keys, incoming && isArray(value) ? handleFlatJson(value) : value)
      return
    }
    if (Object.keys(value).length === 0) {
      fn(keys, value)
      return
    }
    if (isMessageAST(value)) {
      const message = create() as Record<string, any>
      AST_NODE_PROPS_KEYS.forEach(prop => {
        if (hasOwn(value, prop)) {
          message[prop] = (value as Record<string, any>)[prop]
        }
      })
      fn(keys, message)
    }
    eachMessage(value as Record<string, any>, keys, fn, incoming)
  })
}

/**
 * Merge `src`, which can have flat keys, into `des`, which is transformed already.
 * A message that can't be resolved in the nested objects, as another message is on its path, is set to `des`
 * with the flat key, as `handleFlatJson()` does. The objects in `src` are used in `des`, so pass a copy.
 */
export function mergeFlatJson(
  src: Record<string, any>,
  des: Record<string, any>
): void {
  // collect them before writing, so that `des` is not changed if a key is unsafe
  const messages: [string[], any][] = []
  const arrays = new Set<string>()
  eachMessage(
    src,
    [],
    (keys, value) => {
      messages.push([keys, value])
      isArray(value) && arrays.add(keys.join('.'))
    },
    true
  )
  // keep the order of `src`, but set the messages in an array (e.g. `list.0.label`) after the array.
  // the arrays in it come first, the outer ones before the ones in them
  const rank = ([keys, value]: [string[], any]): number =>
    !keys.some((_, i) => i > 0 && arrays.has(keys.slice(0, i).join('.')))
      ? 0
      : isArray(value)
        ? keys.length
        : Infinity
  const ordered = arrays.size
    ? messages
        .map(message => [rank(message), message] as const)
        .sort(([a], [b]) => (a === b ? 0 : a - b))
        .map(([, message]) => message)
    : messages
  const keepFlat = (keys: string[], value: any, empty: boolean): void => {
    const key = keys.join('.')
    if (!empty || !hasOwn(des, key)) {
      des[key] = value
    }
  }
  ordered.forEach(([keys, value]) => {
    // an empty object does not replace a message or other objects
    const empty = isDictionary(value) && Object.keys(value).length === 0
    const last = keys.length - 1
    let current: any = des
    for (let i = 0; i <= last; i++) {
      // a nested message can't be resolved with a property name of the message AST
      if (AST_NODE_PROPS_KEYS.includes(keys[i]) && isMessageAST(current)) {
        keepFlat(keys, value, empty)
        return
      }
      if (i < last) {
        const next: unknown = getOwn(current, keys[i])
        if (
          isDictionary(next) ||
          (isArray(next) && /^\d+$/.test(keys[i + 1]))
        ) {
          current = next
          continue
        }
        // a new object would replace the message or the array, or hide the one that is kept flat.
        // a flat `length` can't be resolved, as the array has it
        if (
          isMessageFormat(next) ||
          (isArray(next) && keys[i + 1] !== 'length') ||
          (empty && next != null) ||
          (i > 0 && hasOwn(des, keys.slice(0, i + 1).join('.')))
        ) {
          keepFlat(keys, value, empty)
          return
        }
        // read it again, as `des` can be reactive, and the messages have to be set through the proxy
        current[keys[i]] = create()
        current = current[keys[i]]
      }
    }

    const old: unknown = getOwn(current, keys[last])
    if (empty && old != null) {
      return
    }
    if (isDictionary(old) && isMessageFormat(value)) {
      // keep the messages nested in the old value: in the message AST, or with their flat keys
      const ast = isMessageAST(old)
      Object.keys(old).forEach(key => {
        const isProp = AST_NODE_PROPS_KEYS.includes(key)
        if (ast && isProp) {
          return
        }
        const nested = toRaw((old as Record<string, any>)[key])
        if (isObject(value) && !isProp) {
          ;(value as Record<string, any>)[key] = nested
        } else {
          eachMessage({ [key]: nested }, keys, (path, message) => {
            des[path.join('.')] = message
          })
        }
      })
    }
    current[keys[last]] = value
  })
}

/**
 * Whether `obj` has a flat key, such as `a.b`, also in the nested objects.
 */
function hasFlatKey(obj: object): boolean {
  const ast = isMessageAST(obj)
  return Object.keys(obj).some(key => {
    if (ast && AST_NODE_PROPS_KEYS.includes(key)) {
      return false
    }
    const value = (obj as Record<string, unknown>)[key]
    return key.includes('.') || (isObject(value) && hasFlatKey(value))
  })
}

function firstName(key: string): string {
  const dot = key.indexOf('.')
  return dot === -1 ? key : key.slice(0, dot)
}

/**
 * The parts of the locale messages `message` that have to be transformed: the ones with a flat key, together with the
 * others that have the same first name (e.g. `a` and `a.b`), by that name. The rest can be resolved as it is.
 */
function getFlatParts(
  message: Record<string, any>
): Map<string, Record<string, any>> {
  const parts = new Map<string, Record<string, any>>()
  const keys = Object.keys(message)
  keys.forEach(key => {
    const value = message[key]
    if (key.includes('.') || (isObject(value) && hasFlatKey(value))) {
      parts.set(firstName(key), {})
    }
  })
  parts.size &&
    keys.forEach(key => {
      const part = parts.get(firstName(key))
      if (part) {
        part[key] = message[key]
      }
    })
  return parts
}

function isSameValue(a: unknown, b: unknown): boolean {
  if (a === b || !isObject(a) || !isObject(b)) {
    return a === b
  }
  const keys = Object.keys(a)
  return (
    isArray(a) === isArray(b) &&
    keys.length === Object.keys(b).length &&
    keys.every(
      key => hasOwn(b, key) && isSameValue((a as any)[key], (b as any)[key])
    )
  )
}

/**
 * Transform the locale messages `message`, which can have both nested objects and flat keys, so that all of them can
 * be resolved. `message` itself is rewritten, but not the objects in it, as the application can use them also for
 * other keys and locales. The messages that can be resolved already are not touched.
 */
export function convertFlatJson(message: unknown): void {
  if (!isPlainObject(message)) {
    handleFlatJson(message)
    return
  }
  const target = message as Record<string, any>
  const parts = getFlatParts(target)
  // transform all of them before writing, so that `message` is not changed if a key is unsafe
  const converted = {} as Record<string, any>
  parts.forEach(part => {
    const copied = {}
    deepCopy(part, copied)
    mergeFlatJson(copied, converted)
  })
  // `message` can be reactive, and a sync watcher can set messages while it is written: merge them at the end
  const updated = {} as Record<string, any>
  const checkUpdated = (key: string, given: unknown): void => {
    const value = target[key]
    if (value !== given && hasOwn(target, key)) {
      updated[key] = value
    }
  }
  // `message` can be frozen, so write only what is changed
  Object.keys(converted).forEach(key => {
    checkUpdated(key, getOwn(parts.get(firstName(key))!, key))
    if (
      !hasOwn(target, key) ||
      !isSameValue(toRaw(target[key]), converted[key])
    ) {
      target[key] = converted[key]
    }
  })
  parts.forEach(part => {
    Object.keys(part).forEach(key => {
      if (!hasOwn(converted, key)) {
        checkUpdated(key, part[key])
        delete target[key]
      }
    })
  })
  if (Object.keys(updated).length) {
    const copied = {}
    deepCopy(updated, copied)
    mergeFlatJson(copied, target)
  }
}

/**
 * Get the messages under `path` that are kept flat in `messages`, as another message is on their path.
 */
export function getFlatMessages(
  messages: Record<string, any>,
  path: string
): Record<string, any> | null {
  const prefix = path + '.'
  const found: Record<string, any> = {}
  Object.keys(messages).forEach(key => {
    if (key.startsWith(prefix)) {
      found[key.slice(prefix.length)] = messages[key]
    }
  })
  if (!Object.keys(found).length) {
    return null
  }
  // copy them, as `mergeFlatJson()` writes into the arrays of its source
  const copied = {}
  deepCopy(found, copied)
  const ret = {}
  mergeFlatJson(copied, ret)
  return ret
}

export function getLocaleMessages<Messages = {}>(
  locale: Locale,
  options: GetLocaleMessagesOptions<Messages>
): { [K in keyof Messages]: Messages[K] } {
  const { messages, __i18n, messageResolver, flatJson } = options

  // prettier-ignore
  let ret = (isPlainObject(messages)
    ? messages
    : isArray(__i18n)
      ? create()
      : { [locale]: create() }) as Record<string, any>

  // for the HMR hook: a module keeps the old export of a locale resource after a hot update
  if (__DEV__ && inBrowser && isPlainObject(messages)) {
    for (const key of Object.keys(ret)) {
      const latest = resolveLocaleMessage(ret[key], key)
      if (latest !== ret[key]) {
        // do not write into the object of the application
        ret = ret === messages ? { ...ret } : ret
        ret[key] = latest
      }
    }
  }

  // merge locale messages of i18n custom block
  if (isArray(__i18n)) {
    __i18n.forEach(custom => {
      if ('locale' in custom && 'resource' in custom) {
        const { locale } = custom
        let { resource } = custom
        if (locale) {
          if (isUnsafeLocale(locale)) {
            return
          }
          if (__DEV__ && inBrowser) {
            resource = resolveLocaleMessage(resource, locale)
          }
          ret[locale] = getOwn(ret, locale) || create()
          const target = ret[locale]
          // record first: a sync watcher can replace the locale during the copy, and the copy can fail halfway
          if (__DEV__ && inBrowser) {
            recordLocaleWrite(target, resource)
          }
          deepCopy(resource, target)
        } else {
          // messages keyed by locale
          if (__DEV__ && inBrowser && isPlainObject(resource)) {
            const latest = create() as Record<string, any>
            for (const key of Object.keys(resource)) {
              latest[key] = resolveLocaleMessage(resource[key], key)
              // record first, as above
              recordLocaleWrite(getOwn(ret, key), latest[key])
            }
            resource = latest as typeof resource
          }
          deepCopy(resource, ret)
          if (__DEV__ && inBrowser) {
            // and the locales that the copy added
            for (const key of Object.keys(resource as object)) {
              recordLocaleWrite(getOwn(ret, key), (resource as any)[key])
            }
          }
        }
      } else {
        isString(custom) && deepCopy(JSON.parse(custom), ret)
      }
    })
  }

  // handle messages for flat json
  if (messageResolver == null && flatJson) {
    for (const key in ret) {
      if (hasOwn(ret, key)) {
        convertFlatJson(ret[key])
      }
    }
  }

  return ret as { [K in keyof Messages]: Messages[K] }
}

export function getComponentOptions(
  instance: ComponentInternalInstance | GenericComponentInstance
): any {
  return instance.type
}

export function adjustI18nResources(
  gl: Composer,
  options: ComposerOptions,
  componentOptions: any
): void {
  // prettier-ignore
  let messages = isObject(options.messages)
    ? options.messages
    : create() as NonNullable<ComposerOptions['messages']>
  if ('__i18nGlobal' in componentOptions) {
    messages = getLocaleMessages(gl.locale.value as Locale, {
      messages,
      __i18n: componentOptions.__i18nGlobal
    })
  }
  // merge locale messages
  const locales = Object.keys(messages)
  if (locales.length) {
    locales.forEach(locale => {
      gl.mergeLocaleMessage(locale, messages[locale])
    })
  }
  if (!__LITE__) {
    // merge datetime formats
    if (isObject(options.datetimeFormats)) {
      const locales = Object.keys(options.datetimeFormats)
      if (locales.length) {
        locales.forEach(locale => {
          gl.mergeDateTimeFormat(locale, options.datetimeFormats![locale])
        })
      }
    }
    // merge number formats
    if (isObject(options.numberFormats)) {
      const locales = Object.keys(options.numberFormats)
      if (locales.length) {
        locales.forEach(locale => {
          gl.mergeNumberFormat(locale, options.numberFormats![locale])
        })
      }
    }
  }
}

export function createTextNode(key: string): any {
  return createVNode(Text, null, key, 0)
}

export function getCurrentInstance(): VueInstance | null {
  if (__ESM_BUNDLER__) {
    return mirroredCurrentInstance ?? getVueCurrentInstance()
  } else {
    // NOTE(kazupon): avoid missing-export warnings with Vue <= 3.5
    const key = 'currentInstance'
    if (key in Vue) {
      return (Vue as any)[key] as VueInstance | null
    }
    return getVueCurrentInstance()
  }
}

/**
 * Get the effect scope of a component instance.
 *
 * Every component instance has one, but it is not in the published types of Vue.
 */
export function getInstanceScope(instance: VueInstance): EffectScope {
  return (instance as VueInstance & { scope: EffectScope }).scope
}

/**
 * Run `fn` when the effect scope of a component instance stops.
 *
 * Vue stops this scope when it unmounts the component, and also when
 * `<Suspense>` discards a pending branch. In the second case, Vue drops the
 * post-render jobs of the branch, so `onUnmounted` hooks never run.
 *
 * If the scope has already stopped, `fn` runs right away. This happens when
 * `<Suspense>` discards a component while its async `setup()` is waiting,
 * and the `setup()` continues after the `await`.
 */
export function onInstanceScopeDispose(
  instance: VueInstance,
  fn: () => void
): void {
  const scope = getInstanceScope(instance)
  if (scope.active) {
    scope.run(() => onScopeDispose(fn))
  } else {
    fn()
  }
}

/* eslint-enable @typescript-eslint/no-explicit-any */
