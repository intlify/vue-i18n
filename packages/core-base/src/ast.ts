import { NodeTypes } from '@intlify/message-compiler'
import { hasOwn, isObject } from '@intlify/shared'

import type {
  LinkedModifierNode,
  LinkedNode,
  ListNode,
  MessageNode,
  NamedNode,
  Node,
  PluralNode,
  ResourceNode,
  TextNode
} from '@intlify/message-compiler'
import type { MessageType } from './runtime'

export function isMessageAST(val: unknown): val is ResourceNode {
  return (
    isObject(val) &&
    resolveType(val as Node) === 0 &&
    (hasOwn(val, 'b') || hasOwn(val, 'body'))
  )
}

const PROPS_BODY = ['b', 'body']

export function resolveBody(node: ResourceNode) {
  return resolveProps<MessageNode | PluralNode>(node, PROPS_BODY)
}

const PROPS_CASES = ['c', 'cases']

export function resolveCases(node: PluralNode) {
  return resolveProps<PluralNode['cases'], PluralNode['cases']>(
    node,
    PROPS_CASES,
    []
  )
}

const PROPS_STATIC = ['s', 'static']

export function resolveStatic(node: MessageNode) {
  return resolveProps(node, PROPS_STATIC)
}

const PROPS_ITEMS = ['i', 'items']

export function resolveItems(node: MessageNode) {
  return resolveProps<MessageNode['items'], MessageNode['items']>(
    node,
    PROPS_ITEMS,
    []
  )
}

const PROPS_TYPE = ['t', 'type']

export function resolveType(node: Node): ReturnType<typeof resolveProps> {
  return resolveProps<NodeTypes>(node, PROPS_TYPE)
}

const PROPS_VALUE = ['v', 'value']

export function resolveValue<Message = string>(
  node: { v?: MessageType<Message>; value?: MessageType<Message> },
  type: NodeTypes
): MessageType<Message> {
  const resolved = resolveProps<Message>(
    node as Node,
    PROPS_VALUE
  ) as MessageType<Message>
  if (resolved != null) {
    return resolved
  } else {
    throw createUnhandleNodeError(type)
  }
}

const PROPS_MODIFIER = ['m', 'modifier']

export function resolveLinkedModifier(node: LinkedNode) {
  return resolveProps<LinkedModifierNode>(node, PROPS_MODIFIER)
}

const PROPS_KEY = ['k', 'key']

export function resolveLinkedKey(node: LinkedNode) {
  const resolved = resolveProps<LinkedNode['key']>(node, PROPS_KEY)
  if (resolved) {
    return resolved
  } else {
    throw createUnhandleNodeError(NodeTypes.Linked)
  }
}

export function resolveProps<T = string, Default = undefined>(
  node: Node,
  props: string[],
  defaultValue?: Default
): T | Default {
  for (let i = 0; i < props.length; i++) {
    const prop = props[i]
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (hasOwn(node, prop) && (node as any)[prop] != null) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (node as any)[prop] as T
    }
  }
  return defaultValue as Default
}

export const AST_NODE_PROPS_KEYS = [
  ...PROPS_BODY,
  ...PROPS_CASES,
  ...PROPS_STATIC,
  ...PROPS_ITEMS,
  ...PROPS_KEY,
  ...PROPS_MODIFIER,
  ...PROPS_VALUE,
  ...PROPS_TYPE,
  // the props that a message AST can have besides those for the evaluation: the locations of an AST
  // compiled with `location` (such as in development), and the key to cache the compiled message
  'start',
  'end',
  'loc',
  'cacheKey'
]

/**
 * Make a node of an AST again, in the shape that the `minify` option of the
 * message compiler makes (the short names), as new objects
 *
 * @remarks
 * The parser adds the properties of each node after it makes the node, and
 * grows its arrays by `push()`, and the optimizer deletes the values of the
 * texts of a static message. In V8, such nodes take much more memory than new
 * objects that have only their own properties and arrays of the exact length.
 * The values are the same as those of the `minify` option, which keeps an empty
 * value and an empty static text with their long names.
 *
 * @param node - A node of an AST, which is not changed
 *
 * @returns The node in the shape of the `minify` option
 *
 * @internal
 */
export function rebuildMangled(node: Node): Node {
  switch (node.type) {
    case NodeTypes.Resource: {
      const resource = node as ResourceNode
      return {
        t: resource.type,
        b: rebuildMangled(resource.body)
      } as ResourceNode
    }
    case NodeTypes.Plural: {
      const plural = node as PluralNode
      return {
        t: plural.type,
        c: plural.cases.map(rebuildMangled)
      } as PluralNode
    }
    case NodeTypes.Message: {
      const message = node as MessageNode
      const items = message.items.map(rebuildMangled)
      return (
        message.static
          ? { t: message.type, i: items, s: message.static }
          : message.static === undefined
            ? { t: message.type, i: items }
            : { static: message.static, t: message.type, i: items }
      ) as MessageNode
    }
    case NodeTypes.Text:
    case NodeTypes.Literal:
    case NodeTypes.LinkedModifier:
    case NodeTypes.LinkedKey: {
      const value = (node as TextNode).value
      return (
        value
          ? { t: node.type, v: value }
          : value === undefined
            ? { t: node.type }
            : { value, t: node.type }
      ) as TextNode
    }
    case NodeTypes.Linked: {
      const linked = node as LinkedNode
      const key = rebuildMangled(linked.key)
      return (
        linked.modifier
          ? { t: linked.type, k: key, m: rebuildMangled(linked.modifier) }
          : { t: linked.type, k: key }
      ) as LinkedNode
    }
    case NodeTypes.List: {
      const list = node as ListNode
      return { t: list.type, i: list.index } as ListNode
    }
    case NodeTypes.Named: {
      const named = node as NamedNode
      return { t: named.type, k: named.key } as NamedNode
    }
    default:
      return node
  }
}

export function createUnhandleNodeError(type: NodeTypes) {
  return new Error(`unhandled node type: ${type}`)
}
