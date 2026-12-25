import {
  AST_NODE_PROPS_KEYS,
  CoreWarnCodes,
  getWarnMessage as getCoreWarnMessage,
  isMessageAST,
  isMessageFormat
} from '@intlify/core-base'
import {
  create,
  deepCopy,
  getOwn,
  hasOwn,
  inBrowser,
  isArray,
  isObject,
  isObjectPrototypeKey,
  isPlainObject,
  warn
} from '@intlify/shared'
import { Text, createVNode, toRaw } from 'vue'
import { recordLocaleCopy, resolveLocaleMessage } from './hmr'
import { I18nWarnCodes, getWarnMessage } from './warnings'

import type { Locale, MessageResolver } from '@intlify/core-base'
import type { RendererElement, RendererNode } from 'vue'
import type { Composer, ComposerOptions, CustomBlocks, VueMessageType } from './composer'

type GetLocaleMessagesOptions<Messages = {}> = {
  messages?: { [K in keyof Messages]: Messages[K] }
  __i18n?: CustomBlocks<VueMessageType>
  messageResolver?: MessageResolver
  flatJson?: boolean
}

declare module 'vue' {
  // oxlint-disable-next-line @typescript-eslint/no-unused-vars -- type declaration
  interface VNode<HostNode = RendererNode, HostElement = RendererElement> {
    toString: () => string // mark for vue-i18n message runtime
  }
}

/**
 * Whether `locale` can't be a key of the locale messages and formats.
 * A property name of `Object.prototype`, such as `__proto__` or `constructor`, would read or replace
 * a built-in object, so it is ignored with a warning.
 */
export function isUnsafeLocale(locale: Locale): boolean {
  if (isObjectPrototypeKey(locale)) {
    __DEV__ && warn(getCoreWarnMessage(CoreWarnCodes.IGNORE_UNSAFE_LOCALE, { locale }))
    return true
  }
  return false
}

/**
 * Copy the locales of `resources` into a new object, so that the composer adds and replaces
 * locales in its own object, not in the one the application passed in.
 * The locales themselves are shared until they are written into (see `copyMerge()`).
 * Locales named after `Object.prototype` properties are skipped, as `isUnsafeLocale()` does on write.
 */
export function copyResources<Resources extends object>(resources: Resources): Resources {
  const ret = {} as Record<string, unknown>
  const locales = Object.keys(resources)
  for (let i = 0; i < locales.length; i++) {
    const locale = locales[i]
    if (!isUnsafeLocale(locale)) {
      ret[locale] = (resources as Record<string, unknown>)[locale]
    }
  }
  return ret as Resources
}

/**
 * Deep copy `sources` into a new object, later ones over earlier ones, without writing into any of them.
 * `null` and `undefined` are skipped.
 */
export function copyMerge(...sources: unknown[]): Record<string, any> {
  const ret = {}
  for (let i = 0; i < sources.length; i++) {
    if (sources[i] != null) {
      deepCopy(sources[i], ret)
    }
  }
  // for the HMR hook, which reloads the page instead of leaving copies with old messages
  if (__DEV__ && inBrowser) {
    recordLocaleCopy(ret, ...sources)
  }
  return ret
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
            isMessage(obj[key]) && hasOwn(obj, flatKey) && isMessage(obj[flatKey])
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
          (AST_NODE_PROPS_KEYS.includes(subKeys[i + 1]) || (i > 0 && hasOwn(obj, flatKey)))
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
export function mergeFlatJson(src: Record<string, any>, des: Record<string, any>): void {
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
  ordered.forEach(([keys, value]) => {
    // an empty object does not replace a message or other objects
    const empty = isDictionary(value) && Object.keys(value).length === 0
    const last = keys.length - 1
    let current: any = des
    for (let i = 0; i <= last; i++) {
      // a nested message can't be resolved with a property name of the message AST
      if (AST_NODE_PROPS_KEYS.includes(keys[i]) && isMessageAST(current)) {
        if (!empty) {
          des[keys.join('.')] = value
        }
        return
      }
      if (i < last) {
        const next: unknown = getOwn(current, keys[i])
        if (isDictionary(next) || (isArray(next) && /^\d+$/.test(keys[i + 1]))) {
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
          if (!empty) {
            des[keys.join('.')] = value
          }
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

/**
 * The parts of the locale messages `message` that have to be transformed: the ones with a flat key, together with the
 * others that have the same first name (e.g. `a` and `a.b`), by that name. The rest can be resolved as it is.
 */
function getFlatParts(message: Record<string, any>): Map<string, Record<string, any>> {
  const parts = new Map<string, Record<string, any>>()
  const keys = Object.keys(message)
  const nameOf = (key: string): string => key.split('.', 1)[0]
  keys.forEach(key => {
    const value = message[key]
    if (key.includes('.') || (isObject(value) && hasFlatKey(value))) {
      parts.set(nameOf(key), {})
    }
  })
  parts.size &&
    keys.forEach(key => {
      const part = parts.get(nameOf(key))
      if (part) {
        part[key] = message[key]
      }
    })
  return parts
}

/**
 * Transform the locale messages `message`, which can have both nested objects and flat keys, so that all of them can
 * be resolved. The objects in `message` are used in the returned one, so pass a copy.
 */
export function convertFlatJson(message: unknown): unknown {
  if (!isPlainObject(message)) {
    return handleFlatJson(message)
  }
  const source = message as Record<string, any>
  const parts = getFlatParts(source)
  if (!parts.size) {
    return message
  }
  const ret = {} as Record<string, any>
  const done = new Set<string>()
  Object.keys(source).forEach(key => {
    const name = key.split('.', 1)[0]
    const part = parts.get(name)
    if (!part) {
      ret[key] = source[key]
    } else if (!done.has(name)) {
      done.add(name)
      mergeFlatJson(part, ret)
    }
  })
  // for the HMR hook, as `copyMerge()` does
  if (__DEV__ && inBrowser) {
    recordLocaleCopy(ret, message)
  }
  return ret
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
  const ret = {}
  mergeFlatJson(found, ret)
  return ret
}

/**
 * Get the locale messages for a composer from its `messages` option and SFC custom blocks.
 * The returned object is a copy: the objects that the application passed in are not written into.
 * The locales that are copied by this function are added to `copied`.
 */
export function getLocaleMessages<Messages = {}>(
  locale: Locale,
  options: GetLocaleMessagesOptions<Messages>,
  copied: Set<string> = new Set()
): { [K in keyof Messages]: Messages[K] } {
  const { messages, __i18n, messageResolver, flatJson } = options

  // prettier-ignore
  const ret = (isPlainObject(messages)
    ? copyResources(messages)
    : isArray(__i18n)
      ? create()
      : { [locale]: create() }) as Record<string, any>
  // for the HMR hook: a module keeps the old export of a locale resource after a hot update
  if (__DEV__ && inBrowser && isPlainObject(messages)) {
    const locales = Object.keys(ret)
    for (let i = 0; i < locales.length; i++) {
      ret[locales[i]] = resolveLocaleMessage(ret[locales[i]], locales[i])
    }
  }

  // copy a locale before the first write into it, then write into the copy
  const mergeLocale = (locale: string, resource: unknown) => {
    if (isUnsafeLocale(locale)) {
      return
    }
    // for the HMR hook, as above
    if (__DEV__ && inBrowser) {
      resource = resolveLocaleMessage(resource, locale)
    }
    if (copied.has(locale)) {
      deepCopy(resource, ret[locale])
      if (__DEV__ && inBrowser) {
        recordLocaleCopy(ret[locale], resource)
      }
    } else {
      ret[locale] = copyMerge(getOwn(ret, locale), resource)
      copied.add(locale)
    }
  }
  const mergeLocales = (resources: unknown) => {
    if (!isPlainObject(resources)) {
      deepCopy(resources, create()) // throws for an invalid resource, as copying it did before
      return
    }
    const locales = Object.keys(resources)
    for (let i = 0; i < locales.length; i++) {
      const value = (resources as Record<string, unknown>)[locales[i]]
      if (isPlainObject(value)) {
        mergeLocale(locales[i], value)
      } else if (!isUnsafeLocale(locales[i])) {
        ret[locales[i]] = value
        copied.delete(locales[i])
      }
    }
  }

  // merge locale messages of i18n custom block
  // bundler plugins generate `{ locale, resource }` objects, and other values are ignored
  if (isArray(__i18n)) {
    __i18n.forEach(custom => {
      if (isObject(custom) && 'locale' in custom && 'resource' in custom) {
        const { locale, resource } = custom
        if (locale) {
          mergeLocale(locale, resource)
        } else {
          mergeLocales(resource)
        }
      }
    })
  }

  // handle messages for flat json
  if (messageResolver == null && flatJson) {
    for (const key in ret) {
      if (hasOwn(ret, key)) {
        // the objects of the locale are used in the converted one, so copy the locales from the application first
        if (!copied.has(key) && isPlainObject(ret[key])) {
          ret[key] = copyMerge(ret[key])
          copied.add(key)
        }
        ret[key] = convertFlatJson(ret[key])
      }
    }
  }

  return ret as { [K in keyof Messages]: Messages[K] }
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
