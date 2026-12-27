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
  isEmptyObject,
  isFunction,
  isNumber,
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
  CoreContext,
  getAdditionalMeta,
  handleMissing,
  isAlmostSameLocale,
  isImplicitFallback,
  isTranslateFallbackWarn,
  NOT_REOSLVED
} from './context'
import { translateDevTools } from './devtools'
import { CoreErrorCodes, createCoreError, describeError } from './errors'
import { getLocale } from './fallbacker'
import { createMessageContext } from './runtime'
import { StaticMessageSymbol } from './symbols'
import { CoreWarnCodes, getWarnMessage } from './warnings'

import type { AdditionalPayloads } from '@intlify/devtools-types'
import type { CompileError, ResourceNode } from '@intlify/message-compiler'
import type {
  CoreInternalContext,
  DefineCoreLocaleMessage,
  LocaleMessageValue,
  MessageCompilerContext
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

const NOOP_MESSAGE_FUNCTION = () => ''
// the options of a call with a key only are never written to, so every such call shares these
const EMPTY_OPTIONS = Object.freeze(create()) as TranslateOptions

export const isMessageFunction = <T>(val: unknown): val is MessageFunction<T> =>
  isFunction(val)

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
export interface TranslateOptions<Locales = Locale>
  extends LocaleOptions<Locales> {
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
/*
type ResolveTranslateResourceKeys<
  Context extends CoreContext<string, {}, {}, {}>,
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  Result extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
    ? IsNever<ContextMessages> extends false
      ? CoreMessages | ContextMessages
      : CoreMessages
    : IsNever<ContextMessages> extends false
    ? ContextMessages
    : never
> = Result
*/

/**
 * `translate` function overloads
 */

export function translate<
  Context extends CoreContext<Message>,
  Key extends string = string,
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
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
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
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
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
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
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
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
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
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
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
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
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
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
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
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
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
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
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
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
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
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
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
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
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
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
  DefinedLocaleMessage extends
    RemovedIndexResources<DefineCoreLocaleMessage> = RemovedIndexResources<DefineCoreLocaleMessage>,
  CoreMessages = IsEmptyObject<DefinedLocaleMessage> extends false
    ? PickupPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  ContextMessages = IsEmptyObject<Context['messages']> extends false
    ? PickupKeys<Context['messages']>
    : never,
  ResourceKeys extends
    | CoreMessages
    | ContextMessages = IsNever<CoreMessages> extends false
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
export function translate<
  Context extends CoreContext<Message, {}, {}, {}>,
  Message = string
>(
  context: Context,
  ...args: unknown[]
): MessageFunctionReturn<Message> | number {
  const {
    fallbackFormat,
    postTranslation,
    unresolving,
    messageCompiler,
    fallbackLocale,
    messages
  } = context
  const [key, options] = parseTranslateArgs<Message>(...args)

  const missingWarn = isBoolean(options.missingWarn)
    ? options.missingWarn
    : context.missingWarn

  const fallbackWarn = isBoolean(options.fallbackWarn)
    ? options.fallbackWarn
    : context.fallbackWarn

  const escapeParameter = isBoolean(options.escapeParameter)
    ? options.escapeParameter
    : context.escapeParameter

  const resolvedMessage = !!options.resolvedMessage

  // a boolean `default` option is used in place of the `fallbackFormat` option
  // prettier-ignore
  const defaultMsgOrKey =
    isString(options.default)
      ? options.default // default by string option
      : (isBoolean(options.default) ? options.default : fallbackFormat)
        ? (!messageCompiler ? () => key : key) // default by key
        : null
  const enableDefaultMsg =
    defaultMsgOrKey != null &&
    (isString(defaultMsgOrKey) || isFunction(defaultMsgOrKey))
  const locale = getLocale(context, options)

  // escape params
  escapeParameter && escapeParams(options)

  // resolve message format
  // eslint-disable-next-line prefer-const
  let [formatScope, targetLocale, message]: [
    PathValue | MessageFunction<Message> | ResourceNode,
    Locale | undefined,
    LocaleMessageValue<Message>
  ] = !resolvedMessage
    ? resolveMessageFormat(
        context,
        key as string,
        locale,
        fallbackLocale as FallbackLocale,
        fallbackWarn,
        missingWarn
      )
    : [key, locale, getOwn(messages, locale) || create()]
  // NOTE:
  //  Fix to work around `ssrTransfrom` bug in Vite.
  //  https://github.com/vitejs/vite/issues/4306
  //  To get around this, use temporary variables.
  //  https://github.com/nuxt/framework/issues/1461#issuecomment-954606243
  let format = formatScope

  // if you use default message, set it as message format!
  let cacheBaseKey = key
  if (!resolvedMessage && !isMessageFormat<Message>(format)) {
    if (enableDefaultMsg) {
      format = defaultMsgOrKey
      // the default message is passed as its own key (see `compile()`)
      cacheBaseKey = format as Path | MessageFunction<Message>
    }
  }

  // checking message format and target locale
  if (
    !resolvedMessage &&
    (!isMessageFormat<Message>(format) || !isString(targetLocale))
  ) {
    return unresolving ? NOT_REOSLVED : (key as MessageFunctionReturn<Message>)
  }

  // without a message compiler, `compileMessageFormat()` returns the message as is
  if (__DEV__ && isString(format) && context.messageCompiler == null) {
    warn(
      `The message format compilation is not supported in this build. ` +
        `Because message compiler isn't included. ` +
        `You need to pre-compilation all message format. ` +
        `So translate function returns the message as is.`
    )
  }

  // setup compile error detecting
  let occurred = false
  const onError: OnCompileError = (err, own) => {
    occurred = true
    if (!__DEV__ && (__ESM_BUNDLER__ || __NODE_JS__) && own) {
      const found =
        !resolvedMessage &&
        findMessageLocale(
          context,
          key as string,
          locale,
          fallbackLocale as FallbackLocale,
          null,
          format
        )
      // name the key only if the messages have it, or if the call has a default message for it. Any other
      // key can be a text with data of users, such as an email address
      const named = found || (format === options.default && format !== key)
      return describeError(
        err,
        named ? `${found || locale}: ${key as string}` : locale
      )
    }
    return err
  }

  // compile message format
  const msg = !isMessageFunction(format)
    ? compileMessageFormat(
        context,
        key as string,
        targetLocale!,
        format,
        cacheBaseKey as string,
        onError
      )
    : format

  // if occurred compile error, return the message format
  if (occurred) {
    return format as MessageFunctionReturn<Message>
  }

  // a static message is its own translation, it only needs a message context when a processor has to see it
  const staticMessage =
    context.processor == null
      ? (msg as StaticMessage)[StaticMessageSymbol]
      : undefined

  // evaluate message with context
  const msgContext =
    staticMessage === undefined
      ? createMessageContext<Message>(
          getMessageContextOptions(
            context,
            targetLocale!,
            message,
            options,
            escapeParameter
          )
        )
      : undefined
  const messaged = evaluateMessage(
    context,
    msg as MessageFunction<Message>,
    msgContext,
    staticMessage
  )

  // if use post translation option, proceed it with handler
  let ret = postTranslation
    ? postTranslation(messaged, key as string)
    : messaged

  // apply HTML sanitization for security
  if (escapeParameter && isString(ret)) {
    ret = sanitizeTranslatedHtml(ret) as MessageFunctionReturn<Message>
  }

  // NOTE: experimental !!
  if (__DEV__ || __FEATURE_PROD_INTLIFY_DEVTOOLS__) {
    // prettier-ignore
    const payloads = {
      timestamp: Date.now(),
      key: isString(key)
        ? key
        : isMessageFunction(format)
          ? (format as MessageFunctionInternal).key!
          : '',
      locale: targetLocale || (isMessageFunction(format)
        ? (format as MessageFunctionInternal).locale!
        : ''),
      format:
        isString(format)
          ? format
          : isMessageFunction(format)
            ? (format as MessageFunctionInternal).source!
            : '',
      message: ret as string
    }
    ;(payloads as AdditionalPayloads).meta = assign(
      {},
      (context as unknown as CoreInternalContext).__meta,
      getAdditionalMeta() || {}
    )
    translateDevTools(payloads)
  }

  return ret
}

// values that are not strings, such as arrays and objects, are kept here,
// and their text is escaped when they are interpolated (see `resolveProcessor()`).
// named values are escaped when the message reads them (`escapeNamed` of the
// message context), so that the message reads the same named values as without
// escaping, such as the getters of class instances, and the values of the
// caller are not rewritten
function escapeParams(options: TranslateOptions) {
  if (isArray(options.list)) {
    options.list = options.list.map(item =>
      isString(item) ? escapeHtml(item) : item
    )
  }
}

// strings have been escaped (the list by `escapeParams()`, and the named
// values when the message reads them). other values are turned into text here,
// with `JSON.stringify()` for arrays and plain objects and `String()` for the
// rest, so escape that text
function interpolateEscaped(value: unknown): string {
  return isString(value) ? value : escapeHtml(toDisplayString(value))
}

function resolveProcessor<Message>(
  processor: MessageProcessor<Message> | null,
  escapeParameter: boolean
): MessageProcessor<Message> | null {
  // keep a processor that interpolates values by itself, such as the one of `<i18n-t>`, which renders VNodes
  if (!escapeParameter || isFunction(processor?.interpolate)) {
    return processor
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
): [PathValue, Locale | undefined, LocaleMessageValue<Message>] {
  const {
    messages,
    onWarn,
    messageResolver: resolveValue,
    localeFallbacker
  } = context
  const locales = localeFallbacker(context as any, fallbackLocale, locale) // eslint-disable-line @typescript-eslint/no-explicit-any

  let message: LocaleMessageValue<Message> = create()
  let targetLocale: Locale | undefined
  let format: PathValue = null
  let from: Locale = locale
  let to: Locale | null = null
  const type = 'translate'

  for (let i = 0; i < locales.length; i++) {
    targetLocale = to = locales[i]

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

    const emitter = __DEV__
      ? (context as unknown as CoreInternalContext).__v_emitter
      : undefined

    // for vue-devtools timeline event
    if (__DEV__ && locale !== targetLocale) {
      if (emitter) {
        emitter.emit('fallback', {
          type,
          key,
          from,
          to,
          groupId: toDevtoolsGroupId(type, key)
        })
      }
    }

    // read only own properties, so that a locale such as `constructor` does not
    // read a built-in object
    message = getOwn(messages, targetLocale) || create()

    // for vue-devtools timeline event
    let start: number | null = null
    let startTag: string | undefined
    let endTag: string | undefined
    if (__DEV__ && inBrowser && emitter) {
      start = window.performance.now()
      startTag = 'intlify-message-resolve-start'
      endTag = 'intlify-message-resolve-end'
      mark && mark(startTag)
    }

    if ((format = resolveValue(message, key)) === null) {
      // if null, resolve with object key path, from own properties only
      format = getOwn(message as object, key)
    }

    // for vue-devtools timeline event
    if (__DEV__ && inBrowser && emitter) {
      const end = window.performance.now()
      if (emitter && start && format) {
        emitter.emit('message-resolve', {
          type: 'message-resolve',
          key,
          message: format,
          time: end - start,
          groupId: toDevtoolsGroupId(type, key)
        })
      }
      if (startTag && endTag && mark && measure) {
        mark(endTag)
        measure('intlify message resolve', startTag, endTag)
      }
    }

    if (isMessageFormat(format)) {
      break
    }

    if (!isImplicitFallback(targetLocale, locales)) {
      const missingRet = handleMissing(
        context as any, // eslint-disable-line @typescript-eslint/no-explicit-any
        key,
        targetLocale,
        missingWarn,
        type
      )
      if (missingRet !== key) {
        format = missingRet as PathValue
      }
    }
    from = to
  }

  return [format, targetLocale, message]
}

// `own` is set for the errors of `compile()`, and not for the errors of a custom message compiler, which
// are thrown as they are in production
type OnCompileError = (err: CompileError, own?: boolean) => CompileError

function compileMessageFormat<Messages, Message>(
  context: CoreContext<Message, Messages>,
  key: string,
  targetLocale: string,
  format: PathValue | ResourceNode | MessageFunction<Message>,
  cacheBaseKey: string,
  onError: OnCompileError
): MessageFunctionInternal {
  const { messageCompiler, warnHtmlMessage } = context

  if (isMessageFunction<Message>(format)) {
    const msg = format as MessageFunctionInternal
    msg.locale = msg.locale || targetLocale
    msg.key = msg.key || key
    return msg
  }

  if (messageCompiler == null) {
    const msg = (() => format) as MessageFunctionInternal
    msg.locale = targetLocale
    msg.key = key
    return msg
  }

  // for vue-devtools timeline event
  const emitter = __DEV__
    ? (context as unknown as CoreInternalContext).__v_emitter
    : undefined
  let start: number | null = null
  let startTag: string | undefined
  let endTag: string | undefined
  if (__DEV__ && inBrowser && emitter) {
    start = window.performance.now()
    startTag = 'intlify-message-compilation-start'
    endTag = 'intlify-message-compilation-end'
    mark && mark(startTag)
  }

  const msg = messageCompiler(
    format as string | ResourceNode,
    getCompileContext(
      context,
      targetLocale,
      cacheBaseKey,
      format as string | ResourceNode,
      warnHtmlMessage,
      onError
    )
  ) as MessageFunctionInternal

  // for vue-devtools timeline event
  if (__DEV__ && inBrowser && emitter) {
    const end = window.performance.now()
    if (emitter && start) {
      emitter.emit('message-compilation', {
        type: 'message-compilation',
        message: format as string | ResourceNode | MessageFunction,
        time: end - start,
        groupId: toDevtoolsGroupId('translate', key)
      })
    }
    if (startTag && endTag && mark && measure) {
      mark(endTag)
      measure('intlify message compilation', startTag, endTag)
    }
  }

  msg.locale = targetLocale
  msg.key = key
  msg.source = format as string

  return msg
}

function evaluateMessage<Messages, Message>(
  context: CoreContext<Message, Messages>,
  msg: MessageFunction<Message>,
  msgCtx: MessageContext<Message> | undefined,
  staticMessage: string | undefined
): MessageFunctionReturn<Message> {
  // for vue-devtools timeline event
  const emitter = __DEV__
    ? (context as unknown as CoreInternalContext).__v_emitter
    : undefined
  let start: number | null = null
  let startTag: string | undefined
  let endTag: string | undefined
  if (__DEV__ && inBrowser && emitter) {
    start = window.performance.now()
    startTag = 'intlify-message-evaluation-start'
    endTag = 'intlify-message-evaluation-end'
    mark && mark(startTag)
  }

  const messaged = msgCtx
    ? msg(msgCtx)
    : (staticMessage as MessageFunctionReturn<Message>)

  // for vue-devtools timeline event
  if (__DEV__ && inBrowser && emitter) {
    const end = window.performance.now()
    if (emitter && start) {
      emitter.emit('message-evaluation', {
        type: 'message-evaluation',
        value: messaged,
        time: end - start,
        groupId: toDevtoolsGroupId(
          'translate',
          (msg as MessageFunctionInternal).key
        )
      })
    }
    if (startTag && endTag && mark && measure) {
      mark(endTag)
      measure('intlify message evaluation', startTag, endTag)
    }
  }

  return messaged
}

// an object whose prototype is Object.prototype or null, such as an object
// literal. an instance of a class can have its named values only in the getters
// of its class
function isLiteralObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** @internal */
export function parseTranslateArgs<Message = string>(
  ...args: unknown[]
): [Path | MessageFunction<Message> | ResourceNode, TranslateOptions] {
  const [arg1, arg2, arg3] = args

  if (
    !isString(arg1) &&
    !isNumber(arg1) &&
    !isMessageFunction(arg1) &&
    !isMessageAST(arg1)
  ) {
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
  } else if (
    isPlainObject(arg2) &&
    !(isEmptyObject(arg2) && isLiteralObject(arg2))
  ) {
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
  onError: OnCompileError
): MessageCompilerContext {
  return {
    locale,
    key,
    warnHtmlMessage,
    onError: (err: CompileError, own?: boolean): void => {
      const error = onError(err, own)
      if (__DEV__) {
        const _source = getSourceForCodeFrame(source)
        const codeFrame =
          err.location &&
          _source &&
          generateCodeFrame(
            _source,
            err.location.start.offset,
            err.location.end.offset
          )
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
      throw error
    },
    onCacheKey: (source: string): string =>
      generateFormatCacheKey(locale, key, source)
  }
}

function getSourceForCodeFrame(
  source: string | ResourceNode
): string | undefined {
  if (isString(source)) {
    return source
  } else {
    if (source.loc && source.loc.source) {
      return source.loc.source
    }
  }
}

// find the locale that has a message under a key in a context, through its fallback locales, as
// `resolveMessageFormat()` does, but without the missing handler and the warnings.
// `resolved` is the message that the caller has already looked up the key in with the message
// resolver. With `format`, only the locale that has this message is found
function findMessageLocale<Messages, Message>(
  context: CoreContext<Message, Messages>,
  key: string,
  locale: Locale,
  fallbackLocale: FallbackLocale,
  resolved?: LocaleMessageValue<Message> | null,
  format?: unknown
): Locale | undefined {
  const { messages, messageResolver: resolveValue, localeFallbacker } = context
  const locales = localeFallbacker(context as any, fallbackLocale, locale) // eslint-disable-line @typescript-eslint/no-explicit-any

  for (let i = 0; i < locales.length; i++) {
    const message = getOwn(messages, locales[i])
    if (message == null) {
      continue
    }
    let found = message === resolved ? null : resolveValue(message, key)
    if (found === null) {
      // the key that contains dots, from own properties only
      found = getOwn(message as object, key)
    }
    if (format ? found === format : isMessageFormat(found)) {
      return locales[i]
    }
  }
}

function getMessageContextOptions<Messages, Message = string>(
  context: CoreContext<Message, Messages>,
  locale: Locale,
  message: LocaleMessageValue<Message>,
  options: TranslateOptions,
  escapeParameter: boolean
): MessageContextOptions<Message> {
  const {
    modifiers,
    pluralRules,
    messageResolver: resolveValue,
    fallbackLocale,
    fallbackContext
  } = context

  // a linked key warns with the warning options of the call, as the key of the call does
  const fallbackWarn = isBoolean(options.fallbackWarn)
    ? options.fallbackWarn
    : context.fallbackWarn
  const missingWarn = isBoolean(options.missingWarn)
    ? options.missingWarn
    : context.missingWarn

  const resolveMessage = (
    key: string,
    useLinked: boolean
  ): MessageFunction<Message> => {
    let val = resolveValue(message, key)

    // a context with `fallbackContext`, such as the one of a local composer, resolves a linked
    // key in itself first, with its fallback locales and the keys that contain dots, as a context
    // without `fallbackContext` does. When the context has the key, resolve it again with the
    // missing handler and the warnings, as such a context does. Otherwise, the key is resolved in
    // `fallbackContext` below, without them in this context
    if (
      val == null &&
      useLinked &&
      fallbackContext &&
      findMessageLocale(
        context,
        key,
        locale,
        fallbackLocale as FallbackLocale,
        message
      ) != null
    ) {
      val = resolveMessageFormat(
        context,
        key,
        locale,
        fallbackLocale as FallbackLocale,
        fallbackWarn,
        missingWarn
      )[0]
    }

    // fallback
    if (val == null && (fallbackContext || useLinked)) {
      const [format, , message] = resolveMessageFormat(
        fallbackContext || context, // NOTE: if has fallbackContext, fallback to root, else if use linked, fallback to local context
        key,
        locale,
        fallbackLocale as FallbackLocale,
        fallbackWarn,
        missingWarn
      )
      val = format ?? resolveValue(message, key)
    }

    if (isString(val) || isMessageAST(val)) {
      let occurred = false
      const onError: OnCompileError = (err, own) => {
        occurred = true
        if (!__DEV__ && (__ESM_BUNDLER__ || __NODE_JS__) && own) {
          const find = (target: CoreContext<Message, Messages>) =>
            findMessageLocale(
              target,
              key,
              locale,
              fallbackLocale as FallbackLocale,
              null,
              val
            )
          const found =
            find(context) ||
            (fallbackContext && find(fallbackContext as typeof context))
          // the key can come from a value, so name it only if the messages have it
          return describeError(err, found ? `${found}: ${key}` : locale)
        }
        return err
      }
      const msg = compileMessageFormat<Messages, Message>(
        context,
        key,
        locale,
        val,
        key,
        onError
      ) as unknown as MessageFunction<Message>
      return !occurred
        ? msg
        : (NOOP_MESSAGE_FUNCTION as MessageFunction<Message>)
    } else if (isMessageFunction<Message>(val)) {
      return val
    } else {
      // TODO: should be implemented warning message
      return NOOP_MESSAGE_FUNCTION as MessageFunction<Message>
    }
  }

  const ctxOptions: MessageContextOptions<Message> = {
    locale,
    modifiers,
    pluralRules,
    messages: resolveMessage
  }

  const processor = resolveProcessor(context.processor, escapeParameter)
  if (processor) {
    ctxOptions.processor = processor
  }
  if (options.list) {
    ctxOptions.list = options.list
  }
  if (options.named) {
    ctxOptions.named = options.named
    if (escapeParameter) {
      ctxOptions.escapeNamed = true
    }
  }
  if (isNumber(options.plural)) {
    ctxOptions.pluralIndex = options.plural
  }

  return ctxOptions
}
