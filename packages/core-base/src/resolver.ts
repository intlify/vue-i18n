import { getOwn, isFunction, isObject } from '@intlify/shared'
import { AST_NODE_PROPS_KEYS, isMessageAST } from './ast'

// `resolveValue()` checks the keys of a path against the AST prop keys, and a
// Set is much faster for it than `Array.prototype.includes()`. the `ast` flag
// of the path cache and the check in the loop both use this Set, so that they
// always agree
const AST_NODE_PROPS_KEY_SET = /* @__PURE__ */ new Set(AST_NODE_PROPS_KEYS)

/** @VueI18nGeneral */
export type Path = string

// actions
const enum Actions {
  APPEND,
  PUSH,
  INC_SUB_PATH_DEPTH,
  PUSH_SUB_PATH
}

// states
const enum States {
  BEFORE_PATH,
  IN_PATH,
  BEFORE_IDENT,
  IN_IDENT,
  IN_SUB_PATH,
  IN_SINGLE_QUOTE,
  IN_DOUBLE_QUOTE,
  AFTER_PATH,
  ERROR
}

type StateAction = [States, Actions?]

const enum PathCharTypes {
  WORKSPACE = 'w',
  IDENT = 'i',
  LEFT_BRACKET = '[',
  RIGHT_BRACKET = ']',
  DOT = '.',
  ASTARISK = '*',
  ZERO = '0',
  ELSE = 'l',
  END_OF_FAIL = 'o',
  SINGLE_QUOTE = "'",
  DOUBLE_QUOTE = '"'
}

type PathState = StateAction | States.ERROR
type PathStateMachine = Record<string, PathState>

const pathStateMachine = [] as PathStateMachine[]

pathStateMachine[States.BEFORE_PATH] = {
  [PathCharTypes.WORKSPACE]: [States.BEFORE_PATH],
  [PathCharTypes.IDENT]: [States.IN_IDENT, Actions.APPEND],
  [PathCharTypes.LEFT_BRACKET]: [States.IN_SUB_PATH],
  [PathCharTypes.END_OF_FAIL]: [States.AFTER_PATH]
}

pathStateMachine[States.IN_PATH] = {
  [PathCharTypes.WORKSPACE]: [States.IN_PATH],
  [PathCharTypes.DOT]: [States.BEFORE_IDENT],
  [PathCharTypes.LEFT_BRACKET]: [States.IN_SUB_PATH],
  [PathCharTypes.END_OF_FAIL]: [States.AFTER_PATH]
}

pathStateMachine[States.BEFORE_IDENT] = {
  [PathCharTypes.WORKSPACE]: [States.BEFORE_IDENT],
  [PathCharTypes.IDENT]: [States.IN_IDENT, Actions.APPEND],
  [PathCharTypes.ZERO]: [States.IN_IDENT, Actions.APPEND]
}

pathStateMachine[States.IN_IDENT] = {
  [PathCharTypes.IDENT]: [States.IN_IDENT, Actions.APPEND],
  [PathCharTypes.ZERO]: [States.IN_IDENT, Actions.APPEND],
  [PathCharTypes.WORKSPACE]: [States.IN_PATH, Actions.PUSH],
  [PathCharTypes.DOT]: [States.BEFORE_IDENT, Actions.PUSH],
  [PathCharTypes.LEFT_BRACKET]: [States.IN_SUB_PATH, Actions.PUSH],
  [PathCharTypes.END_OF_FAIL]: [States.AFTER_PATH, Actions.PUSH]
}

pathStateMachine[States.IN_SUB_PATH] = {
  [PathCharTypes.SINGLE_QUOTE]: [States.IN_SINGLE_QUOTE, Actions.APPEND],
  [PathCharTypes.DOUBLE_QUOTE]: [States.IN_DOUBLE_QUOTE, Actions.APPEND],
  [PathCharTypes.LEFT_BRACKET]: [
    States.IN_SUB_PATH,
    Actions.INC_SUB_PATH_DEPTH
  ],
  [PathCharTypes.RIGHT_BRACKET]: [States.IN_PATH, Actions.PUSH_SUB_PATH],
  [PathCharTypes.END_OF_FAIL]: States.ERROR,
  [PathCharTypes.ELSE]: [States.IN_SUB_PATH, Actions.APPEND]
}

pathStateMachine[States.IN_SINGLE_QUOTE] = {
  [PathCharTypes.SINGLE_QUOTE]: [States.IN_SUB_PATH, Actions.APPEND],
  [PathCharTypes.END_OF_FAIL]: States.ERROR,
  [PathCharTypes.ELSE]: [States.IN_SINGLE_QUOTE, Actions.APPEND]
}

pathStateMachine[States.IN_DOUBLE_QUOTE] = {
  [PathCharTypes.DOUBLE_QUOTE]: [States.IN_SUB_PATH, Actions.APPEND],
  [PathCharTypes.END_OF_FAIL]: States.ERROR,
  [PathCharTypes.ELSE]: [States.IN_DOUBLE_QUOTE, Actions.APPEND]
}

/**
 * Check if an expression is a literal value.
 */
const literalValueRE =
  /^\s?(?:true|false|-?[\d.]+|'(?:\\'|[^'])*'|"(?:\\"|[^"])*")\s?$/
function isLiteral(exp: string): boolean {
  return literalValueRE.test(exp)
}

/**
 * Strip quotes from a string, and unescape the same quotes in it
 */
function stripQuotes(str: string): string {
  const a = str.charCodeAt(0)
  const b = str.charCodeAt(str.length - 1)
  return a === b && (a === 0x22 || a === 0x27)
    ? str.slice(1, -1).replace(a === 0x22 ? /\\"/g : /\\'/g, str[0])
    : str
}

/**
 * Determine the type of a character in a keypath.
 */
function getPathCharType(ch?: string): string {
  if (ch === undefined || ch === null) {
    return PathCharTypes.END_OF_FAIL
  }

  const code = ch.charCodeAt(0)

  switch (code) {
    case 0x5b: // [
    case 0x5d: // ]
    case 0x2e: // .
    case 0x22: // "
    case 0x27: // '
      return ch

    case 0x5f: // _
    case 0x24: // $
    case 0x2d: // -
      return PathCharTypes.IDENT

    case 0x09: // Tab (HT)
    case 0x0a: // Newline (LF)
    case 0x0d: // Return (CR)
    case 0xa0: // No-break space (NBSP)
    case 0xfeff: // Byte Order Mark (BOM)
    case 0x2028: // Line Separator (LS)
    case 0x2029: // Paragraph Separator (PS)
      return PathCharTypes.WORKSPACE
  }

  return PathCharTypes.IDENT
}

/**
 * Format a subPath, return its plain form if it is
 * a literal string or number. Otherwise prepend the
 * dynamic indicator (*).
 */
function formatSubPath(path: string): boolean | string {
  const trimmed = path.trim()
  // invalid leading 0
  if (path.charAt(0) === '0' && isNaN(parseInt(path))) {
    return false
  }

  return isLiteral(trimmed)
    ? stripQuotes(trimmed)
    : PathCharTypes.ASTARISK + trimmed
}

/**
 * Parse a string path into an array of segments
 */
export function parse(path: Path): string[] | undefined {
  const keys = [] as string[]
  let index = -1
  let mode = States.BEFORE_PATH
  let subPathDepth = 0
  let c: string | undefined
  let key: any // eslint-disable-line
  let newChar: string
  let type: string
  let transition: PathState
  let action: Function
  let typeMap: PathStateMachine
  // the index of the first char of the current identifier
  let identStart = 0
  const actions = [] as Function[]

  actions[Actions.APPEND] = (): void => {
    if (key === undefined) {
      key = newChar
    } else {
      key += newChar
    }
  }

  actions[Actions.PUSH] = () => {
    if (key !== undefined) {
      keys.push(key)
      key = undefined
    }
  }

  actions[Actions.INC_SUB_PATH_DEPTH] = () => {
    actions[Actions.APPEND]()
    subPathDepth++
  }

  actions[Actions.PUSH_SUB_PATH] = () => {
    if (subPathDepth > 0) {
      subPathDepth--
      mode = States.IN_SUB_PATH
      actions[Actions.APPEND]()
    } else {
      subPathDepth = 0
      if (key === undefined) {
        return false
      }
      key = formatSubPath(key)
      if (key === false) {
        return false
      } else {
        actions[Actions.PUSH]()
      }
    }
  }

  function maybeUnescapeQuote() {
    const nextChar = path[index + 1]
    if (
      (mode === States.IN_SINGLE_QUOTE &&
        nextChar === PathCharTypes.SINGLE_QUOTE) ||
      (mode === States.IN_DOUBLE_QUOTE &&
        nextChar === PathCharTypes.DOUBLE_QUOTE)
    ) {
      index++
      newChar = '\\' + nextChar
      actions[Actions.APPEND]()
      return true
    }
  }

  while (mode !== null) {
    index++
    c = path[index]

    if (c === '\\' && maybeUnescapeQuote()) {
      continue
    }

    type = getPathCharType(c)
    typeMap = pathStateMachine[mode]
    transition = typeMap[type] || typeMap[PathCharTypes.ELSE] || States.ERROR

    // check parse error
    if (transition === States.ERROR) {
      return
    }

    const lastMode = mode
    mode = transition[0]
    if (mode === States.IN_IDENT && lastMode !== States.IN_IDENT) {
      identStart = index
    }
    if (transition[1] !== undefined) {
      action = actions[transition[1]]
      if (action) {
        newChar = c
        if (action() === false) {
          return
        }
        // the identifier is built char by char, and a JS engine can keep such a
        // string as many small pieces (in V8, about 30 bytes for each char).
        // keep a slice of the path instead, so that a long key in the path
        // cache does not take much more memory than the path
        if (transition[1] === Actions.PUSH && lastMode === States.IN_IDENT) {
          keys[keys.length - 1] = path.slice(identStart, index)
        }
      }
    }

    // check parse finish
    if (mode === States.AFTER_PATH) {
      return keys
    }
  }
}

/** @VueI18nGeneral */
export type PathValue =
  | string
  | number
  | boolean
  | Function
  | null
  | { [key: string]: PathValue }
  | PathValue[]
/** @VueI18nGeneral */
export type MessageResolver = (obj: unknown, path: Path) => PathValue

type ParsedPath = {
  keys: string[]
  // whether a key can name a prop of an intlify message format AST node
  ast: boolean
}

// path token cache. it is shared by all the apps in the process, and a path can
// come from outside (e.g. `t(`product.${id}`)` with the id of a request), so
// keep it within these limits
const cache = new Map<Path, ParsedPath>()
const MAX_CACHE_SIZE = 10000
const MAX_CACHED_PATH_LENGTH = 1000
// the cached paths in the order of insertion, so that the oldest one can be
// deleted without iterating the Map, which gets slow when it has many deleted
// entries
const cachedPaths: Path[] = []
let cachedPathIndex = 0

/**
 * key-value message resolver
 *
 * @remarks
 * Resolves messages with the key-value structure. Note that messages with a hierarchical structure such as objects cannot be resolved
 *
 * @param obj - A target object to be resolved with path
 * @param path - A {@link Path | path} to resolve the value of message
 *
 * @returns A resolved {@link PathValue | path value}
 *
 * @VueI18nGeneral
 */
export function resolveWithKeyValue(obj: unknown, path: Path): PathValue {
  // read only own properties, so that a key such as `toString` does not
  // resolve a built-in function
  return isObject(obj) ? getOwn(obj, path) : null
}

/**
 * message resolver
 *
 * @remarks
 * Resolves messages. messages with a hierarchical structure such as objects can be resolved. This resolver is used in VueI18n as default.
 *
 * @param obj - A target object to be resolved with path
 * @param path - A {@link Path | path} to resolve the value of message
 *
 * @returns A resolved {@link PathValue | path value}
 *
 * @VueI18nGeneral
 */
export function resolveValue(obj: unknown, path: Path): PathValue {
  // check object
  if (!isObject(obj)) {
    return null
  }

  // parse path
  let hit = cache.get(path)
  if (!hit) {
    const keys = parse(path)
    if (keys) {
      hit = { keys, ast: keys.some(key => AST_NODE_PROPS_KEY_SET.has(key)) }
      if (path.length <= MAX_CACHED_PATH_LENGTH) {
        // when the cache is full, delete the oldest path
        const oldest = cachedPaths[cachedPathIndex]
        if (oldest !== undefined) {
          cache.delete(oldest)
        }
        cache.set(path, hit)
        cachedPaths[cachedPathIndex] = path
        cachedPathIndex = (cachedPathIndex + 1) % MAX_CACHE_SIZE
      }
    }
  }

  // check hit
  if (!hit) {
    return null
  }

  // resolve path value
  const { keys, ast } = hit
  const len = keys.length

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- for generic object
  let last: any = obj
  let i = 0
  while (i < len) {
    const key = keys[i]
    /**
     * NOTE:
     * if `key` is intlify message format AST node key and `last` is intlify message format AST, skip it.
     * because the AST node is not a key-value structure.
     */
    if (ast && AST_NODE_PROPS_KEY_SET.has(key) && isMessageAST(last)) {
      return null
    }
    if (!isObject(last)) {
      return null
    }
    const val = getOwn(last as object, key)
    if (val === undefined) {
      return null
    }
    if (isFunction(last)) {
      return null
    }
    last = val
    i++
  }

  return last
}
