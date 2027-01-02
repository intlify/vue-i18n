import {
  assign,
  create,
  escapeHtml,
  generateCodeFrame,
  generateFormatCacheKey,
  getOwn,
  inBrowser,
  isArray,
  isBoolean,
  isFunction,
  isKeylessObject,
  isNumber,
  isObject,
  isPlainObject,
  isString,
  mark,
  measure,
  sanitizeTranslatedHtml,
  toDevtoolsGroupId,
  toDisplayString,
  warn
} from '@intlify/shared'
import { isMessageAST } from './ast'
import {
  handleMissing,
  isAlmostSameLocale,
  isImplicitFallback,
  isTranslateFallbackWarn,
  NOT_RESOLVED
} from './context'
import { CoreErrorCodes, createCoreError } from './errors'
import { getLocale } from './fallbacker'
import { createMessageContext } from './runtime'
import { StaticMessageSymbol } from './symbols'
import { CoreWarnCodes, getWarnMessage } from './warnings'

import type { VueDevToolsEmitter } from '@intlify/devtools-types'
import type { CompileError, ResourceNode } from '@intlify/message-compiler'
import type {
  CoreContext,
  CoreInternalContext,
  DefineCoreLocaleMessage,
  LocaleMessageValue,
  InternalMessageCompilerContext
} from './context'
import type { LocaleOptions } from './fallbacker'
import type { StaticMessage } from './symbols'
import type { Path, PathValue } from './resolver'
import type {
  FallbackLocale,
  Locale,
  MessageContext,
  MessageContextOptions,
  MessageFunction,
  MessageFunctionInternal,
  MessageFunctionReturn,
  MessageInterpolate,
  MessageProcessor,
  NamedValue
} from './runtime'
import type {
  IsEmptyObject,
  IsNever,
  PickupKeys,
  PickupPaths,
  RemovedIndexResources
} from './types'

// the options of a call with a key only are never written to, so every such call shares these
const EMPTY_OPTIONS = Object.freeze(create()) as TranslateOptions

export const isMessageFunction = <T>(val: unknown): val is MessageFunction<T> => isFunction(val)

/** @internal */
export const isMessageFormat = <T>(
  val: unknown
): val is string | ResourceNode | MessageFunction<T> =>
  isString(val) || isMessageAST(val) || isMessageFunction(val)

/**
 *  # translate
 *
 *  ## usages:
 *    // for example, locale messages key
 *    { 'foo.bar': 'hi {0} !' or 'hi {name} !' }
 *
 *    // no argument, context & path only
 *    translate(context, 'foo.bar')
 *
 *    // list argument
 *    translate(context, 'foo.bar', ['kazupon'])
 *
 *    // named argument
 *    translate(context, 'foo.bar', { name: 'kazupon' })
 *
 *    // plural choice number
 *    translate(context, 'foo.bar', 2)
 *
 *    // plural choice number with name argument
 *    translate(context, 'foo.bar', { name: 'kazupon' }, 2)
 *
 *    // default message argument
 *    translate(context, 'foo.bar', 'this is default message')
 *
 *    // default message with named argument
 *    translate(context, 'foo.bar', { name: 'kazupon' }, 'Hello {name} !')
 *
 *    // use key as default message
 *    translate(context, 'hi {0} !', ['kazupon'], { default: true })
 *
 *    // no default message, override context.fallbackFormat
 *    translate(context, 'hi {0} !', ['kazupon'], { default: false })
 *
 *    // locale option, override context.locale
 *    translate(context, 'foo.bar', { name: 'kazupon' }, { locale: 'ja' })
 *
 *    // suppress localize miss warning option, override context.missingWarn
 *    translate(context, 'foo.bar', { name: 'kazupon' }, { missingWarn: false })
 *
 *    // suppress localize fallback warning option, override context.fallbackWarn
 *    translate(context, 'foo.bar', { name: 'kazupon' }, { fallbackWarn: false })
 *
 *    // escape parameter option, override context.escapeParameter
 *    translate(context, 'foo.bar', { name: 'kazupon' }, { escapeParameter: true })
 */

/**
 * Translate Options
 *
 * @remarks
 * Options for Translation API
 *
 * @VueI18nGeneral
 */
export interface TranslateOptions<Locales = Locale> extends LocaleOptions<Locales> {
  /**
   * @remarks
   * List interpolation
   */
  list?: unknown[]
  /**
   * @remarks
   * Named interpolation
   */
  named?: NamedValue
  /**
   * @remarks
   * Plulralzation choice number
   */
  plural?: number
  /**
   * @remarks
   * Default message when is occurred translation missing.
   *
   * A string is used as the default message. `true` uses the key as
   * the default message, as the `fallbackFormat` option does, and
   * `false` uses no default message, even when the `fallbackFormat`
   * option is `true`.
   */
  default?: string | boolean
  /**
   * @remarks
   * Whether to output a warning when the locale messages of a locale do not have the key
   */
  missingWarn?: boolean
  /**
   * @remarks
   * Whether to output a warning when falling back to `fallbackLocale`
   */
  fallbackWarn?: boolean
  /**
   * @remarks
   * Whether to escape parameters for list or named interpolation values.
   * When enabled, this option:
   * - Escapes HTML special characters (`<`, `>`, `"`, `'`, `&`, `/`, `=`) in interpolation parameters
   * - Escapes the text of interpolation parameters that are not strings, such as arrays and objects
   * - Sanitizes the final translated HTML to prevent XSS attacks by:
   *   - Reading tags and attributes in the same way as the HTML parser of browsers, so that every attribute is checked
   *   - Escaping dangerous characters in HTML attribute values
   *   - Neutralizing event handler attributes (onclick, onerror, etc.)
   *   - Neutralizing the `srcdoc` attribute of `<iframe>`
   *   - Neutralizing `<base>`, `<script>` and `<plaintext>` elements, and SVG `<animate>` and `<set>` elements
   *   - Disabling javascript: URLs in href (and xlink:href of SVG), src, data, action, formaction, and style attributes
   *   - Disabling data: URLs in href and xlink:href of SVG `<use>`
   *   - Escaping `<` in the content of `<textarea>`, `<title>`, `<style>`, `<iframe>` and similar elements
   *   - Following elements as browsers do, closing those still open at the end and removing end tags that close nothing
   *   - Turning a tag, a comment, or an element like `<textarea>` that is not closed at the end into text
   *
   * @defaultValue false
   * @see [HTML Message - Using the escapeParameter option](https://vue-i18n.intlify.dev/guide/essentials/syntax.html#using-the-escapeparameter-option)
   */
  escapeParameter?: boolean
  /**
   * @remarks
   * Whether the message has been resolved
   */
  resolvedMessage?: boolean
}

/**
 * TODO:
 *  this type should be used (refactored) at `translate` type definition
 *  (Unfortunately, using this type will result in key completion failure due to type mismatch...)
 */
//
// type ResolveTranslateResourceKeys<
// Context extends CoreContext<string, {}, {}, {}>,
// DefinedLocaleMessage extends
//     RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
// CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
//     ? PickupPaths<{
//         [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
//       }>
//     : never,
// ContextMessages = IsEmptyObject<Context['messages']> extends false
//     ? PickupKeys<Context['messages']>
//     : never,
// Result extends
//     | CoreMessages
//     | ContextMessages = IsNever<CoreMessages> extends false
//     ? IsNever<ContextMessages> extends false
//       ? CoreMessages | ContextMessages
//       : CoreMessages
//     : IsNever<ContextMessages> extends false
//     ? ContextMessages
//     : never
// > = Result
//

/**
 * `translate` function overloads
 */

export function translate<
  Context extends CoreContext<Message>,
  Key extends string = string,
  DefinedLocaleMessage extends RemovedIndexResources<DefineCoreLocaleMessage> =
    RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends CoreMessages | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
      ? ContextMessages
      : never,
  Message = string
>(
  context: Context,
  key: Key | ResourceKeys | number | MessageFunction<Message>,
  plural: number
): MessageFunctionReturn<Message> | number

export function translate<
  Context extends CoreContext<Message, {}, {}, {}>,
  Key extends string = string,
  DefinedLocaleMessage extends RemovedIndexResources<DefineCoreLocaleMessage> =
    RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends CoreMessages | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
      ? ContextMessages
      : never,
  Message = string
>(
  context: Context,
  key: Key | ResourceKeys | number | MessageFunction<Message>
): MessageFunctionReturn<Message> | number

export function translate<
  Context extends CoreContext<Message, {}, {}, {}>,
  Key extends string = string,
  DefinedLocaleMessage extends RemovedIndexResources<DefineCoreLocaleMessage> =
    RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends CoreMessages | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
      ? ContextMessages
      : never,
  Message = string
>(
  context: Context,
  key: Key | ResourceKeys | number | MessageFunction<Message>,
  plural: number
): MessageFunctionReturn<Message> | number

export function translate<
  Context extends CoreContext<Message, {}, {}, {}>,
  Key extends string = string,
  DefinedLocaleMessage extends RemovedIndexResources<DefineCoreLocaleMessage> =
    RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends CoreMessages | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
      ? ContextMessages
      : never,
  Message = string
>(
  context: Context,
  key: Key | ResourceKeys | number | MessageFunction<Message>,
  plural: number,
  options: TranslateOptions<Context['locale']>
): MessageFunctionReturn<Message> | number

export function translate<
  Context extends CoreContext<Message, {}, {}, {}>,
  Key extends string = string,
  DefinedLocaleMessage extends RemovedIndexResources<DefineCoreLocaleMessage> =
    RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends CoreMessages | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
      ? ContextMessages
      : never,
  Message = string
>(
  context: Context,
  key: Key | ResourceKeys | number | MessageFunction<Message>,
  defaultMsg: string
): MessageFunctionReturn<Message> | number

export function translate<
  Context extends CoreContext<Message, {}, {}, {}>,
  Key extends string = string,
  DefinedLocaleMessage extends RemovedIndexResources<DefineCoreLocaleMessage> =
    RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends CoreMessages | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
      ? ContextMessages
      : never,
  Message = string
>(
  context: Context,
  key: Key | ResourceKeys | number | MessageFunction<Message>,
  defaultMsg: string,
  options: TranslateOptions<Context['locale']>
): MessageFunctionReturn<Message> | number

export function translate<
  Context extends CoreContext<Message, {}, {}, {}>,
  Key extends string = string,
  DefinedLocaleMessage extends RemovedIndexResources<DefineCoreLocaleMessage> =
    RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends CoreMessages | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
      ? ContextMessages
      : never,
  Message = string
>(
  context: Context,
  key: Key | ResourceKeys | number | MessageFunction<Message>,
  list: unknown[]
): MessageFunctionReturn<Message> | number

export function translate<
  Context extends CoreContext<Message, {}, {}, {}>,
  Key extends string = string,
  DefinedLocaleMessage extends RemovedIndexResources<DefineCoreLocaleMessage> =
    RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends CoreMessages | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
      ? ContextMessages
      : never,
  Message = string
>(
  context: Context,
  key: Key | ResourceKeys | number | MessageFunction<Message>,
  list: unknown[],
  plural: number
): MessageFunctionReturn<Message> | number

export function translate<
  Context extends CoreContext<Message, {}, {}, {}>,
  Key extends string = string,
  DefinedLocaleMessage extends RemovedIndexResources<DefineCoreLocaleMessage> =
    RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends CoreMessages | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
      ? ContextMessages
      : never,
  Message = string
>(
  context: Context,
  key: Key | ResourceKeys | number | MessageFunction<Message>,
  list: unknown[],
  defaultMsg: string
): MessageFunctionReturn<Message> | number

export function translate<
  Context extends CoreContext<Message, {}, {}, {}>,
  Key extends string = string,
  DefinedLocaleMessage extends RemovedIndexResources<DefineCoreLocaleMessage> =
    RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends CoreMessages | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
      ? ContextMessages
      : never,
  Message = string
>(
  context: Context,
  key: Key | ResourceKeys | number | MessageFunction<Message>,
  list: unknown[],
  options: TranslateOptions<Context['locale']>
): MessageFunctionReturn<Message> | number

export function translate<
  Context extends CoreContext<Message, {}, {}, {}>,
  Key extends string = string,
  DefinedLocaleMessage extends RemovedIndexResources<DefineCoreLocaleMessage> =
    RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends CoreMessages | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
      ? ContextMessages
      : never,
  Message = string
>(
  context: Context,
  key: Key | ResourceKeys | number | MessageFunction<Message>,
  named: NamedValue
): MessageFunctionReturn<Message> | number

export function translate<
  Context extends CoreContext<Message, {}, {}, {}>,
  Key extends string = string,
  DefinedLocaleMessage extends RemovedIndexResources<DefineCoreLocaleMessage> =
    RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends CoreMessages | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
      ? ContextMessages
      : never,
  Message = string
>(
  context: Context,
  key: Key | ResourceKeys | number | MessageFunction<Message>,
  named: NamedValue,
  plural: number
): MessageFunctionReturn<Message> | number

export function translate<
  Context extends CoreContext<Message, {}, {}, {}>,
  Key extends string = string,
  DefinedLocaleMessage extends RemovedIndexResources<DefineCoreLocaleMessage> =
    RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends CoreMessages | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
      ? ContextMessages
      : never,
  Message = string
>(
  context: Context,
  key: Key | ResourceKeys | number | MessageFunction<Message>,
  named: NamedValue,
  defaultMsg: string
): MessageFunctionReturn<Message> | number

export function translate<
  Context extends CoreContext<Message, {}, {}, {}>,
  Key extends string = string,
  DefinedLocaleMessage extends RemovedIndexResources<DefineCoreLocaleMessage> =
    RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends CoreMessages | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
      ? ContextMessages
      : never,
  Message = string
>(
  context: Context,
  key: Key | ResourceKeys | number | MessageFunction<Message>,
  named: NamedValue,
  options: TranslateOptions<Context['locale']>
): MessageFunctionReturn<Message> | number

// implementation of `translate` function
export function translate<Context extends CoreContext<Message, {}, {}, {}>, Message = string>(
  context: Context,
  ...args: unknown[]
): MessageFunctionReturn<Message> | number {
  const [key, options] = parseTranslateArgs<Message>(...args)
  const locale = getLocale(context, options)

  // escape params
  const escapeParameter = isBoolean(options.escapeParameter)
    ? options.escapeParameter
    : context.escapeParameter
  escapeParameter && escapeParams(options)

  // resolve message format
  const resolvedMessage = !!options.resolvedMessage

  let [format, targetLocale, message, found]: [
    PathValue | MessageFunction<Message> | ResourceNode,
    Locale | undefined,
    LocaleMessageValue<Message>,
    Locale?
  ] = !resolvedMessage
    ? resolveMessageFormat(
        context,
        key as string,
        locale,
        context.fallbackLocale as FallbackLocale,
        isBoolean(options.fallbackWarn) ? options.fallbackWarn : context.fallbackWarn,
        isBoolean(options.missingWarn) ? options.missingWarn : context.missingWarn
      )
    : [key, locale, getOwn(context.messages, locale) || create()]

  // if you use default message, set it as message format!
  let cacheBaseKey = key
  if (!resolvedMessage && !isMessageFormat<Message>(format)) {
    // a boolean `default` option is used in place of the `fallbackFormat` option
    // prettier-ignore
    const defaultMsgOrKey =
      isString(options.default)
        ? options.default // default by string option
        : (isBoolean(options.default) ? options.default : context.fallbackFormat)
          ? (!context.messageCompiler ? () => key : key) // default by key
          : null

    const enableDefaultMsg =
      defaultMsgOrKey != null && (isString(defaultMsgOrKey) || isFunction(defaultMsgOrKey))

    if (enableDefaultMsg) {
      format = defaultMsgOrKey
      // the default message is passed as its own key (see `compile()`)
      cacheBaseKey = format as Path | MessageFunction<Message>
    }
  }

  // checking message format and target locale
  if (!resolvedMessage && (!isMessageFormat<Message>(format) || !isString(targetLocale))) {
    return context.unresolving ? NOT_RESOLVED : (key as MessageFunctionReturn<Message>)
  }

  // without a message compiler, `compileMessageFormat()` returns the message as is
  if (__DEV__ && isString(format) && context.messageCompiler == null) {
    warn(
      `Cannot compile the message of '${stringifyKey(key)}' key, because no message compiler is set. ` +
        `Use 'messageCompiler' option of 'createCoreContext', or pre-compile the message. ` +
        `So translate function returns the message as is.`
    )
  }

  // setup compile error detecting
  let occurred = false
  const onError = () => {
    occurred = true
  }

  // compile message format
  const msg = !isMessageFunction(format)
    ? compileMessageFormat(
        context,
        key as string,
        targetLocale!,
        format,
        cacheBaseKey as string,
        onError,
        found
      )
    : format

  // if occurred compile error, return the message format
  if (occurred) {
    return format as MessageFunctionReturn<Message>
  }

  // a static message is its own translation, it only needs a message context when a processor has to see it
  const staticMessage =
    context.processor == null ? (msg as StaticMessage)[StaticMessageSymbol] : undefined

  // evaluate message with context
  const msgContext =
    staticMessage === undefined
      ? createMessageContext<Message>(
          getMessageContextOptions(context, targetLocale!, message, options, escapeParameter)
        )
      : undefined

  // for vue-devtools timeline event
  const timeline = __DEV__ ? startTimelineMeasure(context, 'evaluation') : null

  const messaged = msgContext
    ? (msg as MessageFunction<Message>)(msgContext)
    : (staticMessage as MessageFunctionReturn<Message>)

  // for vue-devtools timeline event
  if (__DEV__ && timeline) {
    timeline.emitter.emit('message-evaluation', {
      type: 'message-evaluation',
      value: messaged,
      time: endTimelineMeasure(timeline),
      groupId: toDevtoolsGroupId('translate', (msg as MessageFunctionInternal).key)
    })
  }

  // prettier-ignore
  // if use post translation option, proceed it with handler
  let ret = context.postTranslation
    ? context.postTranslation(messaged, key as string)
    : messaged

  // apply HTML sanitization for security
  if (escapeParameter && isString(ret)) {
    ret = sanitizeTranslatedHtml(ret) as MessageFunctionReturn<Message>
  }

  return ret
}

// values that are not strings, such as arrays and objects, are kept here,
// and their text is escaped when they are interpolated (see `resolveProcessor()`).
// named values are escaped when the message reads them (`escapeNamed` of the message context), so that the
// message reads the same named values as without escaping, such as the getters of class instances, and the
// values of the caller are not rewritten
function escapeParams(options: TranslateOptions) {
  if (isArray(options.list)) {
    options.list = options.list.map(item => (isString(item) ? escapeHtml(item) : item))
  }
}

// strings have been escaped (the list by `escapeParams()`, and the named values when the message reads them).
// other values are turned into text here, with `JSON.stringify()` for arrays and plain objects and `String()`
// for the rest, so escape that text
function interpolateEscaped(value: unknown): string {
  return isString(value) ? value : escapeHtml(toDisplayString(value))
}

function resolveProcessor<Message>(
  processor: MessageProcessor<Message> | null,
  escapeParameter: boolean
): MessageProcessor<Message> | undefined {
  // keep a processor that interpolates values by itself, such as the one of `<i18n-t>`, which renders VNodes
  if (!escapeParameter || isFunction(processor?.interpolate)) {
    return processor ?? undefined
  }
  return assign({}, processor, {
    interpolate: interpolateEscaped as unknown as MessageInterpolate<Message>
  })
}

function resolveMessageFormat<Messages, Message>(
  context: CoreContext<Message, Messages>,
  key: string,
  locale: Locale,
  fallbackLocale: FallbackLocale,
  fallbackWarn: boolean | RegExp,
  missingWarn: boolean | RegExp
): [PathValue, Locale | undefined, LocaleMessageValue<Message>, Locale?] {
  const { messages, onWarn, messageResolver: resolveValue, localeFallbacker } = context
  const locales = localeFallbacker(context as any, fallbackLocale, locale)

  let message: LocaleMessageValue<Message> = create()
  let targetLocale: Locale | undefined
  let format: PathValue = null
  // the locale whose messages have the key. It is not set for a message of the missing handler
  let found: Locale | undefined
  // for vue-devtools timeline event
  let from: Locale = locale
  const type = 'translate'

  for (let i = 0; i < locales.length; i++) {
    targetLocale = locales[i]

    if (
      __DEV__ &&
      locale !== targetLocale &&
      !isAlmostSameLocale(locale, targetLocale) &&
      isTranslateFallbackWarn(fallbackWarn, key)
    ) {
      onWarn(
        getWarnMessage(CoreWarnCodes.FALLBACK_TO_TRANSLATE, {
          key,
          target: targetLocale
        })
      )
    }

    // for vue-devtools timeline event
    if (__DEV__ && locale !== targetLocale) {
      const emitter = (context as unknown as CoreInternalContext).__v_emitter
      if (emitter) {
        emitter.emit('fallback', {
          type,
          key,
          from,
          to: targetLocale,
          groupId: toDevtoolsGroupId(type, key)
        })
      }
    }

    // read only own properties, so that a locale such as `constructor` does not read a built-in object
    message = getOwn(messages, targetLocale) || create()

    // for vue-devtools timeline event
    const timeline = __DEV__ ? startTimelineMeasure(context, 'resolve') : null

    if ((format = resolveValue(message, key)) === null) {
      // if null, resolve with object key path, from own properties only
      format = getOwn(message as object, key)
    }

    // for vue-devtools timeline event
    if (__DEV__ && timeline) {
      const time = endTimelineMeasure(timeline)
      if (format) {
        timeline.emitter.emit('message-resolve', {
          type: 'message-resolve',
          key,
          message: format,
          time,
          groupId: toDevtoolsGroupId(type, key)
        })
      }
    }

    if (isMessageFormat(format)) {
      found = targetLocale
      break
    }

    if (!isImplicitFallback(targetLocale, locales)) {
      const missingRet = handleMissing(context as any, key, targetLocale, missingWarn, type)
      if (missingRet !== key) {
        format = missingRet as PathValue
      }
    }
    if (__DEV__) {
      from = targetLocale
    }
  }

  return [format, targetLocale, message, found]
}

function stringifyKey(key: unknown): string {
  return isString(key)
    ? key
    : isObject(key)
      ? JSON.stringify(key)
      : isFunction(key)
        ? key.name || 'function'
        : ''
}

function compileMessageFormat<Messages, Message>(
  context: CoreContext<Message, Messages>,
  key: string,
  targetLocale: string,
  format: PathValue | ResourceNode | MessageFunction<Message>,
  cacheBaseKey: string,
  onError: () => void,
  found?: Locale,
  warnHtmlMessage = context.warnHtmlMessage
): MessageFunctionInternal {
  if (isMessageFunction<Message>(format)) {
    const msg = format as MessageFunctionInternal
    msg.locale = msg.locale || targetLocale
    msg.key = msg.key || key
    return msg
  }

  if (context.messageCompiler == null) {
    const msg = (() => format) as MessageFunctionInternal
    msg.locale = targetLocale
    msg.key = key
    return msg
  }

  // for vue-devtools timeline event
  const timeline = __DEV__ ? startTimelineMeasure(context, 'compilation') : null

  const msg = context.messageCompiler(
    format as string | ResourceNode,
    getCompileContext(
      context,
      targetLocale,
      cacheBaseKey,
      format as string | ResourceNode,
      warnHtmlMessage,
      onError,
      found
    )
  ) as MessageFunctionInternal

  // for vue-devtools timeline event
  if (__DEV__ && timeline) {
    timeline.emitter.emit('message-compilation', {
      type: 'message-compilation',
      message: format as string | ResourceNode | MessageFunction,
      time: endTimelineMeasure(timeline),
      groupId: toDevtoolsGroupId('translate', key)
    })
  }

  msg.locale = targetLocale
  msg.key = key
  msg.source = format as string

  return msg
}

// for vue-devtools timeline event
type TimelineMeasure = {
  emitter: VueDevToolsEmitter
  name: 'resolve' | 'compilation' | 'evaluation'
  start: number
}

// start to measure a step of `translate()`, only when the devtools emitter is set in a browser
function startTimelineMeasure<Messages, Message>(
  context: CoreContext<Message, Messages>,
  name: TimelineMeasure['name']
): TimelineMeasure | null {
  const emitter = (context as unknown as CoreInternalContext).__v_emitter
  if (!inBrowser || !emitter) {
    return null
  }
  const start = window.performance.now()
  // `mark` and `measure` are undefined without the User Timing API, such as in jsdom
  mark?.(`intlify-message-${name}-start`)
  return { emitter, name, start }
}

// end to measure, and return the time of the step in milliseconds
function endTimelineMeasure({ name, start }: TimelineMeasure): number {
  const time = window.performance.now() - start
  if (mark && measure) {
    const startTag = `intlify-message-${name}-start`
    const endTag = `intlify-message-${name}-end`
    mark(endTag)
    measure(`intlify message ${name}`, startTag, endTag)
  }
  return time
}

// an object whose prototype is Object.prototype or null, such as an object literal.
// an instance of a class can have its named values only in the getters of its class
function isLiteralObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** @internal */
export function parseTranslateArgs<Message = string>(
  ...args: unknown[]
): [Path | MessageFunction<Message> | ResourceNode, TranslateOptions] {
  const [arg1, arg2, arg3] = args

  if (!isString(arg1) && !isNumber(arg1) && !isMessageFunction(arg1) && !isMessageAST(arg1)) {
    throw createCoreError(CoreErrorCodes.INVALID_ARGUMENT)
  }

  // prettier-ignore
  const key = isNumber(arg1)
    ? String(arg1)
    : isMessageFunction(arg1)
      ? (arg1 as MessageFunction<Message>)
      : arg1

  if (arg2 === undefined && arg3 === undefined) {
    return [key, EMPTY_OPTIONS]
  }

  const options = create() as TranslateOptions
  if (isNumber(arg2)) {
    options.plural = arg2
  } else if (isString(arg2)) {
    options.default = arg2
  } else if (isPlainObject(arg2) && !(isKeylessObject(arg2) && isLiteralObject(arg2))) {
    options.named = arg2 as NamedValue
  } else if (isArray(arg2)) {
    options.list = arg2
  }

  if (isNumber(arg3)) {
    options.plural = arg3
  } else if (isString(arg3)) {
    options.default = arg3
  } else if (isPlainObject(arg3)) {
    assign(options, arg3)
  }

  return [key, options]
}

function getCompileContext<Messages, Message>(
  context: CoreContext<Message, Messages>,
  locale: Locale,
  key: string,
  source: string | ResourceNode,
  warnHtmlMessage: boolean,
  onError: (err: CompileError) => void,
  found?: Locale
): InternalMessageCompilerContext {
  return {
    locale,
    key,
    __found: found,
    warnHtmlMessage,
    onError: (err: CompileError): void => {
      onError?.(err)
      if (__DEV__) {
        const _source = getSourceForCodeFrame(source)
        const codeFrame =
          err.location &&
          _source &&
          generateCodeFrame(_source, err.location.start.offset, err.location.end.offset)
        const emitter = (context as unknown as CoreInternalContext).__v_emitter
        if (emitter && _source) {
          emitter.emit('compile-error', {
            message: _source,
            error: err.message,
            start: err.location && err.location.start.offset,
            end: err.location && err.location.end.offset,
            groupId: toDevtoolsGroupId('translate', key)
          })
        }
        const message = `Message compilation error: ${err.message}`
        throw new SyntaxError(codeFrame ? `${message}\n${codeFrame}` : message)
      }
      throw err
    },
    onCacheKey: (source: string): string => generateFormatCacheKey(locale, key, source)
  }
}

function getSourceForCodeFrame(source: string | ResourceNode): string | undefined {
  if (isString(source)) {
    return source
  } else if (source.loc?.source) {
    return source.loc.source
  }
}

// find the message format of a key in a context through its fallback locales, as
// `resolveMessageFormat()` does, but without the missing handler and the warnings.
// `resolved` is the message that the caller has already looked up the key in with the message
// resolver
function findMessageFormat<Messages, Message>(
  context: CoreContext<Message, Messages>,
  key: string,
  locale: Locale,
  fallbackLocale: FallbackLocale,
  resolved: LocaleMessageValue<Message>,
  resolvedValue: PathValue
): PathValue {
  const { messages, messageResolver: resolveValue, localeFallbacker } = context
  const locales = localeFallbacker(context as any, fallbackLocale, locale)

  for (let i = 0; i < locales.length; i++) {
    const message = getOwn(messages, locales[i]) || create()
    let format = message === resolved ? resolvedValue : resolveValue(message, key)
    if (format === null) {
      // the key that contains dots, from own properties only
      format = getOwn(message as object, key)
    }
    if (isMessageFormat(format)) {
      return format
    }
  }

  return null
}

function getMessageContextOptions<Messages, Message = string>(
  context: CoreContext<Message, Messages>,
  locale: Locale,
  message: LocaleMessageValue<Message>,
  options: TranslateOptions,
  escapeParameter: boolean
): MessageContextOptions<Message> {
  const { modifiers, pluralRules, messageResolver: resolveValue, fallbackContext } = context
  const fallbackLocale = context.fallbackLocale as FallbackLocale

  // a linked key warns with the warning options of the call, as the key of the call does. without
  // them, it warns with the options of the context that it is resolved in
  const resolveFormat = (target: CoreContext<Message, Messages>, key: string) =>
    resolveMessageFormat(
      target,
      key,
      locale,
      fallbackLocale,
      isBoolean(options.fallbackWarn) ? options.fallbackWarn : target.fallbackWarn,
      isBoolean(options.missingWarn) ? options.missingWarn : target.missingWarn
    )

  // it returns `undefined` for a key that is not found
  const resolveMessage = (
    key: string,
    useLinked: boolean,
    pluralIndex?: number
  ): MessageFunction<Message> | undefined => {
    let val = resolveValue(message, key)
    let targetLocale: Locale | undefined
    let found: Locale | undefined = locale
    // the context that the key is resolved in
    let owner = context

    // a context with `fallbackContext`, such as the one of a local composer, resolves a linked
    // key in itself first, with its fallback locales and the keys that contain dots, as a context
    // without `fallbackContext` does. When the context has the key, resolve it again with the
    // missing handler and the warnings, as such a context does. Otherwise, the key is resolved in
    // `fallbackContext` below, without them in this context
    if (
      useLinked &&
      fallbackContext &&
      !isMessageFormat(val) &&
      findMessageFormat(context, key, locale, fallbackLocale, message, val) != null
    ) {
      ;[val, targetLocale, , found] = resolveFormat(context, key)
    }

    // fallback
    if ((useLinked ? !isMessageFormat(val) : val == null) && (fallbackContext || useLinked)) {
      owner = fallbackContext || context // NOTE: if has fallbackContext, fallback to root, else if use linked, fallback to local context
      const [format, resolvedLocale, message, source] = resolveFormat(owner, key)
      val = format ?? resolveValue(message, key)
      targetLocale = resolvedLocale
      found = source
    }

    // a message of another locale or scope is pluralized with the rule there, and its links use the
    // modifiers there, as `t()` of its key does. the count and the rest of the context are the ones
    // of the outer message, which resolves its links
    const withOwner =
      (msg: MessageFunction<Message>): MessageFunction<Message> =>
      (ctx: MessageContext<Message>): MessageFunctionReturn<Message> => {
        const outerModifiers = ctxOptions.modifiers
        ctxOptions.modifiers = owner.modifiers
        try {
          return msg(
            targetLocale
              ? assign({}, ctx, {
                  plural: (messages: Message[]): Message =>
                    createMessageContext<Message>({
                      locale: targetLocale,
                      pluralRules: owner.pluralRules,
                      pluralIndex
                    }).plural(messages)
                })
              : ctx
          )
        } finally {
          ctxOptions.modifiers = outerModifiers
        }
      }

    if (isString(val) || isMessageAST(val)) {
      let occurred = false
      const onError = () => {
        occurred = true
      }
      const msg = compileMessageFormat<Messages, Message>(
        context,
        key,
        targetLocale ?? locale,
        val,
        key,
        onError,
        found,
        owner.warnHtmlMessage
      ) as unknown as MessageFunction<Message>
      return !occurred ? withOwner(msg) : undefined
    }
    return isMessageFunction<Message>(val) ? withOwner(val) : undefined
  }

  const ctxOptions: MessageContextOptions<Message> = {
    locale,
    modifiers,
    pluralRules,
    messages: resolveMessage,
    processor: resolveProcessor(context.processor, escapeParameter),
    list: options.list ?? undefined,
    named: options.named ?? undefined,
    escapeNamed: escapeParameter,
    pluralIndex: isNumber(options.plural) ? options.plural : undefined
  }
  return ctxOptions
}
