/**
 * Original Utilities
 * written by kazuya kawaguchi
 */

export const inBrowser: boolean = typeof window !== 'undefined'

export let mark: ((tag: string) => void) | undefined
export let measure: ((name: string, startTag: string, endTag: string) => void) | undefined

if (__DEV__) {
  const perf = inBrowser && window.performance

  if (
    perf &&
    perf.mark &&
    perf.measure &&
    perf.clearMarks &&
    // @ts-ignore browser compat
    perf.clearMeasures
  ) {
    mark = (tag: string): void => {
      perf.mark(tag)
    }
    measure = (name: string, startTag: string, endTag: string): void => {
      perf.measure(name, startTag, endTag)
      perf.clearMarks(startTag)
      perf.clearMarks(endTag)
      perf.clearMeasures(name)
    }
  }
}

const RE_ARGS = /\{([0-9a-z]+)\}/gi

export function format(message: string, ...args: any): string {
  if (args.length === 1 && isObject(args[0])) {
    args = args[0]
  }
  if (!args || !args.hasOwnProperty) {
    args = {}
  }
  return message.replace(RE_ARGS, (_match: string, identifier: string): string => {
    return args.hasOwnProperty(identifier) ? args[identifier] : ''
  })
}

export const makeSymbol = (name: string, shareable = false): symbol =>
  !shareable ? Symbol(name) : Symbol.for(name)

export const generateFormatCacheKey = (locale: string, key: string, source: string): string =>
  friendlyJSONstringify({ l: locale, k: key, s: source })

export const friendlyJSONstringify = (json: unknown): string =>
  JSON.stringify(json)
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
    .replace(/\u0027/g, '\\u0027')

export const isNumber = (val: unknown): val is number => typeof val === 'number' && isFinite(val)

export function toDevtoolsGroupId(type: string, key: unknown): string {
  return isString(key) || isNumber(key) ? `${type}:${key}` : type
}

export const isDate = (val: unknown): val is Date => toTypeString(val) === '[object Date]'

export const isRegExp = (val: unknown): val is RegExp => toTypeString(val) === '[object RegExp]'

/** @deprecated use {@link isPlainObject} and {@link isKeylessObject} together instead */
export const isEmptyObject = (val: unknown): val is boolean =>
  isPlainObject(val) && Object.keys(val).length === 0

export const isKeylessObject = <T extends Record<string, any>>(
  val: T extends readonly any[] ? never : T
): val is (T extends readonly any[] ? never : T) & Record<string, never> =>
  Object.keys(val).length === 0

export const assign: typeof Object.assign = Object.assign

const _create = Object.create
export const create = (obj: object | null = null): object => _create(obj)

let _globalThis: any
export const getGlobalThis = (): any => {
  // prettier-ignore
  return (
    _globalThis ||
    (_globalThis =
      typeof globalThis !== 'undefined'
        ? globalThis
        : typeof self !== 'undefined'
          ? self
          : typeof window !== 'undefined'
            ? window
            : typeof global !== 'undefined'
              ? global
              : create())
  )
}

const hasOwnProperty = Object.prototype.hasOwnProperty
export function hasOwn(obj: object | Array<any>, key: string): boolean {
  return hasOwnProperty.call(obj, key)
}

/**
 * Get `obj[key]` only when `key` is an own property of `obj`, so that a key such as `constructor`
 * does not read a property inherited from `Object.prototype`.
 * The property is read before the check, so that a reactive `obj` tracks `key` even when it is missing.
 */
export function getOwn(obj: object, key: string): any {
  const value = (obj as Record<string, unknown>)[key]
  return hasOwn(obj, key) ? value : undefined
}

/**
 * Whether `key` is a property name of `Object.prototype`, such as `__proto__`, `constructor` or `toString`.
 * On a plain object, such a key reads a built-in, and assigning to `__proto__` replaces the prototype.
 */
export function isObjectPrototypeKey(key: string): boolean {
  return hasOwn(Object.prototype, key)
}

/**
 * Useful Utilities By Evan you
 * Modified by kazuya kawaguchi
 * MIT License
 * https://github.com/vuejs/vue-next/blob/master/packages/shared/src/index.ts
 * https://github.com/vuejs/vue-next/blob/master/packages/shared/src/codeframe.ts
 */
export const isArray: typeof Array.isArray = Array.isArray

export const isFunction = (val: unknown): val is Function => typeof val === 'function'
export const isString = (val: unknown): val is string => typeof val === 'string'
export const isBoolean = (val: unknown): val is boolean => typeof val === 'boolean'
export const isSymbol = (val: unknown): val is symbol => typeof val === 'symbol'

export const isObject = (val: unknown): val is Record<any, any> =>
  val !== null && typeof val === 'object'

export const isPromise = <T = any>(val: unknown): val is Promise<T> => {
  return isObject(val) && isFunction(val.then) && isFunction(val.catch)
}

export const objectToString: typeof Object.prototype.toString = Object.prototype.toString
export const toTypeString = (value: unknown): string => objectToString.call(value)

export const isPlainObject = (val: unknown): val is object =>
  toTypeString(val) === '[object Object]'

// for converting list and named values to displayed strings.
export const toDisplayString = (val: unknown): string => {
  return val == null
    ? ''
    : isArray(val) ||
        (isPlainObject(val) && (val.toString === objectToString || !isFunction(val.toString)))
      ? JSON.stringify(val, null, 2)
      : String(val) // oxlint-disable-line @typescript-eslint/no-base-to-string -- use String()
}

export function join(items: string[], separator = ''): string {
  return items.reduce((str, item, index) => (index === 0 ? str + item : str + separator + item), '')
}

const RANGE = 2

export function generateCodeFrame(
  source: string,
  start: number = 0,
  end: number = source.length
): string {
  const lines = source.split(/\r?\n/)
  let count = 0
  const res: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const nl = source[count + lines[i].length] === '\r' ? 2 : 1
    count += lines[i].length + nl
    if (count > start) {
      for (let j = i - RANGE; j <= i + RANGE || end > count; j++) {
        if (j < 0 || j >= lines.length) continue
        const line = j + 1
        res.push(`${line}${' '.repeat(3 - String(line).length)}|  ${lines[j]}`)
        const lineLength = lines[j].length
        if (j === i) {
          // push underline
          const pad = start - (count - nl - lineLength)
          const length = Math.max(1, Math.min(end - start, lineLength - pad))
          res.push(`   |  ` + ' '.repeat(pad) + '^'.repeat(length))
        } else if (j > i) {
          if (end > count) {
            const length = Math.max(Math.min(end - count, lineLength), 1)
            res.push(`   |  ` + '^'.repeat(length))
          }
          const lineNl = source[count + lineLength] === '\r' ? 2 : 1
          count += lineLength + lineNl
        }
      }
      break
    }
  }
  return res.join('\n')
}
