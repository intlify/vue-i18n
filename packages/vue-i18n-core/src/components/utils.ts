import { assign, create, isArray, isObject } from '@intlify/shared'
import { Fragment, cloneVNode, createVNode, isVNode } from 'vue'

import type { NamedValue } from '@intlify/core-base'
import type { VNode, VNodeArrayChildren } from 'vue'

// the slot that a value of a message comes from
interface SlotSource {
  // the name of the slot, or the number of the vnode in the default slot. with
  // the branch of its `v-if`
  key: string
  // call the slot again
  render: () => unknown
  // the message has used the value already
  used?: boolean
  // the value is in the finished message already
  placed?: boolean
}

const SlotSourceSymbol: unique symbol = /* #__PURE__*/ Symbol('__slotSource')

const getSlotSource = (value: unknown): SlotSource | undefined =>
  isObject(value)
    ? (value as { [SlotSourceSymbol]?: SlotSource })[SlotSourceSymbol]
    : undefined

// make a value of a message from the content of a slot. a slot with static
// content can return the same array and the same vnodes for each call, so the
// value is a copy
function createSlotValue(
  { key, render }: SlotSource,
  content: unknown = render()
): unknown {
  const value = isArray(content)
    ? [...content]
    : isVNode(content)
      ? cloneVNode(content, content.key == null ? { key } : null)
      : null
  return value
    ? assign(value, { [SlotSourceSymbol]: { key, render } })
    : content
}

// get the vnodes of a slot for one place of a message. a vnode can be in one
// place only, so the slot is called again for each of the other places
export function interpolateSlot(value: unknown): unknown {
  const source = getSlotSource(value)
  if (source?.used) {
    return createSlotValue(source)
  }
  if (source) {
    source.used = true
  }
  return value
}

// give a key to each slot in a finished message, as `<slot />` does. the locale
// or the plural form can change the order of the slots. without a key, Vue
// patches the vnodes of one slot with the ones of another slot. it skips what
// the compiler found static, so a link keeps the `href` and the event handlers
// of the other slot
export function keySlotValues(
  children: VNodeArrayChildren
): VNodeArrayChildren {
  // how many places each slot has so far
  const uses = create() as Record<string, number>
  return children.map(child => {
    const source = getSlotSource(child)
    if (!source) {
      // a linked message is an array of its parts. Vue makes a fragment for it,
      // so it has its own keys
      return isArray(child) ? keySlotValues(child) : child
    }
    // a message function can return the same value in two places
    const value = (source.placed ? createSlotValue(source) : child) as
      | VNode
      | VNode[]
    source.placed = true
    const use = (uses[source.key] = (uses[source.key] || 0) + 1)
    const suffix = use > 1 ? `:${use}` : ''
    if (isArray(value)) {
      // Vue makes a fragment for an array too, but without a key
      return createVNode(Fragment, { key: source.key + suffix }, value)
    }
    return suffix
      ? cloneVNode(value, { key: String(value.key) + suffix })
      : value
  })
}

// get the key of a slot. when a slot has `v-if` / `v-else`, Vue marks what it
// returns with the key of the branch
const getSlotKey = (name: string, content: unknown): string => {
  const key = (content as { key?: unknown } | null)?.key
  return key == null ? name : `${name}/${String(key)}`
}

export function getInterpolateArg(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  { slots }: any, // SetupContext,
  keys: string[]
): NamedValue | unknown[] {
  if (keys.length === 1 && keys[0] === 'default') {
    // default slot with list
    const render = (): VNode[] => (slots.default ? slots.default() : [])
    const flatten = (vnodes: VNode[]): unknown[] =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vnodes.reduce((slot: (VNode | typeof Fragment)[], current: any) => {
        return [
          ...slot,
          // prettier-ignore
          ...(current.type === Fragment ? current.children : [current])
        ]
      }, [])
    const content = render()
    return flatten(content).map((vnode, i) =>
      createSlotValue(
        {
          key: getSlotKey(`_${i}`, content),
          render: () => flatten(render())[i]
        },
        vnode
      )
    )
  } else {
    // named slots
    return keys.reduce((arg, key) => {
      const slot = slots[key]
      if (slot) {
        const content = slot()
        arg[key] = createSlotValue(
          { key: getSlotKey(key, content), render: slot },
          content
        )
      }
      return arg
    }, create() as NamedValue)
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getFragmentableTag(): any {
  return Fragment
}
