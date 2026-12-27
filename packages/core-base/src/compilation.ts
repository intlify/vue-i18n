import {
  baseCompile as baseCompileCore,
  defaultOnError,
  detectHtmlTag,
  NodeTypes
} from '@intlify/message-compiler'
import { create, format, isBoolean, isString, warn } from '@intlify/shared'
import {
  isMessageAST,
  rebuildMangled,
  resolveBody,
  resolveStatic,
  resolveType
} from './ast'
import { describeError } from './errors'
import { format as formatMessage } from './format'
import { StaticMessageSymbol } from './symbols'

import type {
  CompileError,
  CompileOptions,
  CompilerResult,
  MessageNode,
  ResourceNode
} from '@intlify/message-compiler'
import type {
  InternalMessageCompilerContext,
  MessageCompilerContext
} from './context'
import type { MessageFunction, MessageFunctions } from './runtime'
import type { StaticMessage } from './symbols'

const WARN_MESSAGE = `Detected HTML in '{source}' message. Recommend not using HTML messages to avoid XSS.`

function checkHtmlMessage(source: string, warnHtmlMessage?: boolean): void {
  if (warnHtmlMessage && detectHtmlTag(source)) {
    warn(format(WARN_MESSAGE, { source }))
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CompileCache = MessageFunctions<any>

let compileCache = create() as CompileCache
// keyed by the message source itself, a key derived from it has to be built and hashed again on every lookup
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let sourceCompileCache = new Map<string, MessageFunction<any>>()
// a message that is its own key (`translate` passes a default message, such as
// the key with `fallbackFormat`, and a message of `rt()` so) can come from
// outside, such as a request, so keep such messages in another cache within
// these limits. the order of insertion is kept in an array, so that the oldest
// one can be deleted without iterating the Map
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let ownKeyCompileCache = new Map<string, MessageFunction<any>>()
let ownKeySources: string[] = []
let ownKeySourceIndex = 0
const MAX_OWN_KEY_CACHE_SIZE = 10000
const MAX_OWN_KEY_SOURCE_LENGTH = 256

export function clearCompileCache(): void {
  compileCache = create() as CompileCache
  sourceCompileCache = new Map()
  ownKeyCompileCache = new Map()
  ownKeySources = []
  ownKeySourceIndex = 0
}

// `translate` returns the text of a message without placeholders, plurals or linked messages as is
function markStaticMessage<Message>(
  msg: MessageFunction<Message>,
  ast: ResourceNode
): MessageFunction<Message> {
  const body = resolveBody(ast)
  if (body != null && resolveType(body) !== NodeTypes.Plural) {
    const text = resolveStatic(body as MessageNode)
    if (isString(text)) {
      ;(msg as StaticMessage)[StaticMessageSymbol] = text
    }
  }
  return msg
}

function baseCompile(
  message: string,
  options: CompileOptions & Partial<InternalMessageCompilerContext> = {}
): CompilerResult & { detectError: boolean } {
  // error detecting on compile
  let detectError = false
  const onError = options.onError || defaultOnError
  options.onError = (err: CompileError): void => {
    detectError = true
    // name the key only if the messages have it. Another text, such as a default message, is not in the messages,
    // and its key can have data of users, such as an email address
    onError(
      describeError(
        err,
        options.__found && `${options.__found}: ${options.key}`
      )
    )
  }

  // compile with mesasge-compiler
  const compiled = baseCompileCore(message, options)

  // in production, make the AST again in the shape of the `minify` option, as
  // new objects, which take much less memory (see `rebuildMangled()`)
  return {
    ...compiled,
    ast: __DEV__
      ? compiled.ast
      : (rebuildMangled(compiled.ast) as ResourceNode),
    detectError
  }
}

/* #__NO_SIDE_EFFECTS__ */
export function compile<
  Message = string,
  MessageSource = string | ResourceNode
>(
  message: MessageSource,
  context: MessageCompilerContext
): MessageFunction<Message> {
  if (
    !__RUNTIME__ &&
    (__ESM_BROWSER__ ||
      __NODE_JS__ ||
      __GLOBAL__ ||
      !__FEATURE_DROP_MESSAGE_COMPILER__) &&
    isString(message)
  ) {
    // check HTML message
    const warnHtmlMessage = isBoolean(context.warnHtmlMessage)
      ? context.warnHtmlMessage
      : true

    __DEV__ && checkHtmlMessage(message, warnHtmlMessage)

    // check caches
    const ownKey = context.key === message
    const cache = ownKey ? ownKeyCompileCache : sourceCompileCache
    const cached = cache.get(message)
    if (cached) {
      return cached
    }

    // compile with JIT mode, without `onCacheKey`: a string is cached by
    // itself, so its AST does not need `cacheKey` (the parser would keep a JSON
    // of the locale, the key and the source on its root)
    const { ast, detectError } = baseCompile(message, {
      ...context,
      onCacheKey: undefined,
      location: __DEV__,
      jit: true
    })

    // compose message function from AST
    const msg = formatMessage<Message>(ast)

    // if occurred compile error, don't cache
    if (!detectError) {
      const compiled = markStaticMessage(msg, ast)
      if (!ownKey) {
        sourceCompileCache.set(message, compiled)
      } else if (message.length <= MAX_OWN_KEY_SOURCE_LENGTH) {
        // when the cache is full, delete the oldest message
        const oldest = ownKeySources[ownKeySourceIndex]
        if (oldest !== undefined) {
          ownKeyCompileCache.delete(oldest)
        }
        ownKeyCompileCache.set(message, compiled)
        ownKeySources[ownKeySourceIndex] = message
        ownKeySourceIndex = (ownKeySourceIndex + 1) % MAX_OWN_KEY_CACHE_SIZE
      }
    }
    return msg
  } else {
    // the message compiler is not included in this build (e.g. the runtime-only builds), so return a string message as is
    if (!isMessageAST(message)) {
      if (__DEV__) {
        warn(
          `Cannot compile the message of '${context.key}' key, because the message compiler is not included in this build. ` +
            `Pre-compile the message. So translate function returns the message as is.`
        )
      }
      return (() => message) as MessageFunction<Message>
    }

    // AST case (passed from bundler)
    const cacheKey = (message as unknown as ResourceNode).cacheKey
    if (cacheKey) {
      const cached = compileCache[cacheKey]
      if (cached) {
        return cached
      }
      // compose message function from message (AST)
      return (compileCache[cacheKey] = markStaticMessage(
        formatMessage<Message>(message as unknown as ResourceNode),
        message as unknown as ResourceNode
      ))
    } else {
      return formatMessage<Message>(message as unknown as ResourceNode)
    }
  }
}
