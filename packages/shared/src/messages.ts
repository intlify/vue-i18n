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

/** Create an empty object or array to copy `value` into. An array has the same length, as it can have holes */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function createEmpty(value: object): any {
  if (!isArray(value)) {
    return create()
  }
  const ret: unknown[] = []
  ret.length = value.length
  return ret
}

/** Copy an object or an array with everything in it */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function copyValue(value: object): any {
  const ret = createEmpty(value)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const stack: any[] = [value, ret]
  while (stack.length) {
    const des = stack.pop()
    const src = stack.pop()
    const keys = Object.keys(src)
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i]
      if (key === '__proto__') {
        continue
      }
      const value = src[key]
      if (isObject(value)) {
        stack.push(value, (des[key] = createEmpty(value)))
      } else {
        des[key] = value
      }
    }
  }
  return ret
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
  const copied = copyValue(message)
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

// the objects that became a message in the running merges
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const messages: { des: any; key: string; desValue: object }[] = []
// the number of the running merges, as a sync watcher can merge during a merge
let merging = 0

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

  const errors: unknown[] = []
  merging++
  try {
    merge(src, des)
  } catch (e) {
    errors.push(e)
  }
  // nothing is replaced while a merge still writes into it
  if (!--merging) {
    replaceMessages(errors)
  }
  if (errors.length) {
    throw errors[0]
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function merge(src: any, des: any): void {
  const stack = [{ src, des }]
  while (stack.length) {
    const { src, des } = stack.pop()!

    // using `Object.keys` which skips prototype properties
    Object.keys(src).forEach(key => {
      if (key === '__proto__') {
        return
      }

      const value = src[key]
      if (isObject(value)) {
        // arrays are replaced instead of being merged
        const desValue = isArray(value) ? null : des[key]
        if (!isObject(desValue) || isArray(desValue)) {
          // set the copy as a whole: `des` can be reactive, and a sync watcher would get a message that is not complete
          des[key] = copyValue(value)
        } else if (!isMessageAST(value)) {
          stack.push({ src: value, des: desValue })
        } else {
          // nothing shows what is in an object that is not reactive, such as a copy that is not set yet
          if (des.__v_isReactive === true && !isMessageAST(desValue)) {
            messages.push({ des, key, desValue })
          }
          // a message AST is one message, so it is not merged into the old one
          stack.push({ src: overrideMessage(value, desValue), des: desValue })
        }
      } else {
        des[key] = value
      }
    })
  }
}

/**
 * Set a new object with the same properties in the place of each object that became a message. Vue does not track
 * whether an object is a message, so it would not update what shows the message.
 */
function replaceMessages(errors: unknown[]): void {
  // a sync watcher can merge too, so take them first. The messages in a message come after it, and are replaced first
  const replaced = messages.splice(0).reverse()
  replaced.forEach(({ des, key, desValue }) => {
    try {
      // it is not a message if the merge failed, and a sync watcher can have replaced it already
      if (isMessageAST(desValue) && des[key] === desValue) {
        // does not throw if `des` can't be changed, such as an object with a getter. The descriptors have the raw values,
        // and not the proxies of Vue
        Reflect.set(
          des,
          key,
          Object.create(
            Object.getPrototypeOf(desValue),
            Object.getOwnPropertyDescriptors(desValue)
          )
        )
      }
    } catch (e) {
      errors.push(e)
    }
  })
}
