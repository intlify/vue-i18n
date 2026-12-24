import { create, getOwn, hasOwn, isArray, isObject } from './utils'

const isNotObjectOrIsArray = (val: unknown) => !isObject(val) || isArray(val)

// the properties of a message AST (a precompiled message) on its root. They are all in `AST_NODE_PROPS_KEYS` of
// `@intlify/core-base`, so a nested message can't be resolved with these keys
const MESSAGE_AST_PROPS = [
  't',
  'type',
  'b',
  'body',
  'start',
  'end',
  'loc',
  'cacheKey'
]

// the same as `isMessageAST()` of `@intlify/core-base`, which depends on this package
function isMessageAST(val: object): boolean {
  return (
    (getOwn(val, 't') ?? getOwn(val, 'type')) === 0 &&
    (hasOwn(val, 'b') || hasOwn(val, 'body'))
  )
}

/**
 * Override the message of `des` with the message AST `src`, and return the other properties of `src`, which are
 * nested messages. The nested messages of `des` are kept.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function overrideMessage(src: any, des: any): object {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const message: any = create()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nested: any = create()
  Object.keys(src).forEach(key => {
    ;(MESSAGE_AST_PROPS.includes(key) ? message : nested)[key] = src[key]
  })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const copied: any = create()
  deepCopy(message, copied)
  // set the new body as a whole before the old properties are removed, as `des` can be reactive, and a sync watcher
  // would get a message that is not complete
  MESSAGE_AST_PROPS.forEach(prop => {
    if (hasOwn(copied, prop)) {
      des[prop] = copied[prop]
    }
  })
  MESSAGE_AST_PROPS.forEach(prop => {
    if (!hasOwn(copied, prop) && hasOwn(des, prop)) {
      delete des[prop]
    }
  })
  return nested
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function deepCopy(src: any, des: any): void {
  // src and des should both be objects, and none of them can be a array.
  // des can't be `Object.prototype` either: copying into it would pollute
  // every object
  if (
    isNotObjectOrIsArray(src) ||
    isNotObjectOrIsArray(des) ||
    des === Object.prototype
  ) {
    throw new Error('Invalid value')
  }

  const stack = [{ src, des }]
  while (stack.length) {
    const { src, des } = stack.pop()!

    // using `Object.keys` which skips prototype properties
    Object.keys(src).forEach(key => {
      if (key === '__proto__') {
        return
      }

      const value = src[key]
      if (isArray(value)) {
        // replace arrays instead of merging them, without retaining source references
        const copied: unknown[] = []
        copied.length = value.length
        des[key] = copied
        stack.push({ src: value, des: copied })
      } else if (isObject(value)) {
        if (!isObject(des[key]) || isArray(des[key])) {
          des[key] = create()
        } else if (isMessageAST(value)) {
          // a message AST is one message, so it is not merged into the old one
          stack.push({ src: overrideMessage(value, des[key]), des: des[key] })
          return
        }
        stack.push({ src: value, des: des[key] })
      } else {
        des[key] = value
      }
    })
  }
}
