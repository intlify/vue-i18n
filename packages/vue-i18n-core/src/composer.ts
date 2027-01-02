import {
  CoreWarnCodes,
  DEFAULT_LOCALE,
  MISSING_RESOLVE_VALUE,
  NOT_RESOLVED,
  clearDateTimeFormat,
  clearNumberFormat,
  compile,
  createCoreContext,
  datetime,
  fallbackWithLocaleChain,
  getWarnMessage as getCoreWarnMessage,
  isFallbackLocale,
  isMessageFormat,
  isTranslateFallbackWarn,
  isTranslateMissingWarn,
  isWarnOption,
  number,
  parseDateTimeArgs,
  parseNumberArgs,
  parseTranslateArgs,
  resolveValue,
  translate,
  updateFallbackLocale
} from '@intlify/core-base'
import {
  assign,
  create,
  deepCopy,
  getOwn,
  inBrowser,
  isArray,
  isBoolean,
  isEmptyObject,
  isFunction,
  isNumber,
  isObject,
  isPlainObject,
  isString,
  toDevtoolsGroupId,
  warn,
  warnOnce
} from '@intlify/shared'
import {
  computed,
  getCurrentScope,
  onScopeDispose,
  ref,
  shallowRef,
  toRaw,
  triggerRef,
  useInstanceInfo,
  watch
} from 'vue'
import { interpolateSlot } from './components/utils'
import { I18nErrorCodes, createI18nError } from './errors'
import { recordLocaleCopy, registerHmrComposer, resolveLocaleMessage } from './hmr'
import { VERSION } from './misc'
import {
  CoreContextSymbol,
  DisableEmitter,
  DisposeSymbol,
  EnableEmitter,
  GlobalContextSymbol,
  ResolveTranslateSymbol,
  TranslateVNodeSymbol
} from './symbols'
import {
  convertFlatJson,
  copyMerge,
  copyResources,
  createTextNode,
  getFlatMessages,
  getLocaleMessages,
  isUnsafeLocale,
  mergeFlatJson
} from './utils'
import { I18nWarnCodes, getWarnMessage } from './warnings'

import type {
  CoreContext,
  CoreInternalContext,
  CoreMissingHandler,
  CoreMissingType,
  CoreOptions,
  DateTimeFormat,
  DateTimeFormats as DateTimeFormatsType,
  DateTimeOptions,
  FallbackLocale,
  FallbackLocales,
  GeneratedLocale,
  LocaleFallbacker,
  IsEmptyObject,
  IsNever,
  IsPart,
  JsonPaths,
  LinkedModifiers,
  Locale,
  LocaleMessage,
  LocaleMessageDictionary,
  LocaleMessageValue,
  LocaleMessages,
  LocaleParams,
  MessageCompiler,
  MessageFunction,
  MessageProcessor,
  MessageResolver,
  MessageType,
  NamedValue,
  NumberFormat,
  NumberFormats as NumberFormatsType,
  NumberOptions,
  Path,
  PickupFormatKeys,
  PickupFormatPathKeys,
  PickupKeys,
  PickupLocales,
  PluralizationRules,
  PostTranslationHandler,
  RemoveIndexSignature,
  RemovedIndexResources,
  ResourceNode,
  ResourcePath,
  ResourceValue,
  SchemaParams,
  TranslateOptions,
  TranslationsPaths
} from '@intlify/core-base'
// NOTE(kazupon): workaround for rolldown-plugin-dts issue, which cannot resolve `Locale` correctly at `Composer`
import type { Locale as _Locale } from '@intlify/core-base'
import type { VueDevToolsEmitter } from '@intlify/devtools-types'
import type { ComputedRef, VNode, VNodeArrayChildren, WritableComputedRef } from 'vue'

/** @VueI18nComposition */
export type VueMessageType = string | ResourceNode | VNode

/**
 * The type definition of Locale Message
 *
 * @remarks
 * The typealias is used to strictly define the type of the Locale message.
 *
 * The type defined by this can be used in the global scope.
 *
 * @example
 * ```ts
 * // type.d.ts (`.d.ts` file at your app)
 * import { DefineLocaleMessage } from 'vue-i18n'
 *
 * declare module 'vue-i18n' {
 *   export interface DefineLocaleMessage {
 *     title: string
 *     menu: {
 *       login: string
 *     }
 *   }
 * }
 * ```
 *
 * @VueI18nGeneral
 */
export interface DefineLocaleMessage extends LocaleMessage<VueMessageType> {}

/**
 * The type definition of datetime format
 *
 * @remarks
 * The typealias is used to strictly define the type of the Datetime format.
 *
 * The type defined by this can be used in the global scope.
 *
 * @example
 * ```ts
 * // type.d.ts (`.d.ts` file at your app)
 * import { DefineDateTimeFormat } from 'vue-i18n'
 *
 * declare module 'vue-i18n' {
 *   export interface DefineDateTimeFormat {
 *     short: {
 *       hour: 'numeric'
 *       timeZone: string
 *     }
 *   }
 * }
 * ```
 *
 * @VueI18nGeneral
 */
export interface DefineDateTimeFormat extends DateTimeFormat {}

/**
 * The type definition of number format
 *
 * @remarks
 * The typealias is used to strictly define the type of the Number format.
 *
 * The type defined by this can be used in the global scope.
 *
 * @example
 * ```ts
 * // type.d.ts (`.d.ts` file at your app)
 * import { DefineNumberFormat } from 'vue-i18n'
 *
 * declare module 'vue-i18n' {
 *   export interface DefineNumberFormat {
 *     currency: {
 *       style: 'currency'
 *       currencyDisplay: 'symbol'
 *       currency: string
 *     }
 *   }
 * }
 * ```
 *
 * @VueI18nGeneral
 */
export interface DefineNumberFormat extends NumberFormat {}

export type DefaultLocaleMessageSchema<
  Schema = RemoveIndexSignature<{
    [K in keyof DefineLocaleMessage]: DefineLocaleMessage[K]
  }>
> = IsEmptyObject<Schema> extends true ? LocaleMessage<VueMessageType> : Schema

export type DefaultDateTimeFormatSchema<
  Schema = RemoveIndexSignature<{
    [K in keyof DefineDateTimeFormat]: DefineDateTimeFormat[K]
  }>
> = IsEmptyObject<Schema> extends true ? DateTimeFormat : Schema

export type DefaultNumberFormatSchema<
  Schema = RemoveIndexSignature<{
    [K in keyof DefineNumberFormat]: DefineNumberFormat[K]
  }>
> = IsEmptyObject<Schema> extends true ? NumberFormat : Schema

/** @VueI18nComposition */
export type MissingHandler = (
  locale: Locale,
  key: Path,
  uid?: number,
  type?: string
) => string | void

export interface CustomBlock<Message = VueMessageType> {
  locale: Locale
  resource: LocaleMessages<Message>
}

export type CustomBlocks<Message = VueMessageType> = Array<CustomBlock<Message>>

/**
 * Composer Options
 *
 * @remarks
 * This is options to create composer.
 *
 * @VueI18nComposition
 */
export interface ComposerOptions<
  Schema extends {
    message?: unknown
    datetime?: unknown
    number?: unknown
  } = {
    message: DefaultLocaleMessageSchema
    datetime: DefaultDateTimeFormatSchema
    number: DefaultNumberFormatSchema
  },
  Locales extends
    | {
        messages: unknown
        datetimeFormats: unknown
        numberFormats: unknown
      }
    | string = Locale,
  MessagesLocales = Locales extends { messages: infer M }
    ? M
    : Locales extends string
      ? Locales
      : Locale,
  DateTimeFormatsLocales = Locales extends { datetimeFormats: infer D }
    ? D
    : Locales extends string
      ? Locales
      : Locale,
  NumberFormatsLocales = Locales extends { numberFormats: infer N }
    ? N
    : Locales extends string
      ? Locales
      : Locale,
  MessageSchema = Schema extends { message: infer M } ? M : DefaultLocaleMessageSchema,
  DateTimeSchema = Schema extends { datetime: infer D } ? D : DefaultDateTimeFormatSchema,
  NumberSchema = Schema extends { number: infer N } ? N : DefaultNumberFormatSchema,
  _Messages extends LocaleMessages<MessageSchema, MessagesLocales, VueMessageType> = LocaleMessages<
    MessageSchema,
    MessagesLocales,
    VueMessageType
  >,
  _DateTimeFormats extends DateTimeFormatsType<DateTimeSchema, DateTimeFormatsLocales> =
    DateTimeFormatsType<DateTimeSchema, DateTimeFormatsLocales>,
  _NumberFormats extends NumberFormatsType<NumberSchema, NumberFormatsLocales> = NumberFormatsType<
    NumberSchema,
    NumberFormatsLocales
  >
> {
  /**
   * @remarks
   * The locale of localization.
   *
   * If the locale contains a territory and a dialect, this locale contains an implicit fallback.
   *
   * See about:
   * - [Scope and Locale Changing](../../../guide/essentials/scope)
   *
   * @default `'en-US'`
   */
  locale?: Locale
  /**
   * @remarks
   * The locale of fallback localization.
   *
   * For more complex fallback definitions see fallback.
   *
   * See about:
   * - [Fallbacking](../../../guide/essentials/fallback)
   *
   * @default The default `'en-US'` for the `locale` if it's not specified, or it's `locale` value
   */
  fallbackLocale?: FallbackLocale
  /**
   * @remarks
   * Whether inheritance the root level locale to the component localization locale.
   *
   * If `false`, regardless of the root level locale, localize for each component locale.
   *
   * See about:
   * - [Local Scope](../../../guide/essentials/scope#local-scope-1)
   *
   * @default `true`
   */
  inheritLocale?: boolean
  /**
   * @remarks
   * The locale messages of localization.
   *
   * See about:
   * - [Getting Started](../../../guide/essentials/started)
   *
   * @default `{}`
   */
  messages?: { [K in keyof _Messages]: MessageSchema }
  /**
   * @remarks
   * Allow use flat json messages or not
   *
   * @default `false`
   */
  flatJson?: boolean
  /**
   * @remarks
   * The datetime formats of localization.
   *
   * See about:
   * - [Datetime Formatting](../../../guide/essentials/datetime)
   *
   * @default `{}`
   */
  datetimeFormats?: { [K in keyof _DateTimeFormats]: DateTimeSchema }
  /**
   * @remarks
   * The number formats of localization.
   *
   * See about:
   * - [Number Formatting](../../../guide/essentials/number)
   *
   * @default `{}`
   */
  numberFormats?: { [K in keyof _NumberFormats]: NumberSchema }
  /**
   * @remarks
   * Custom Modifiers for linked messages.
   *
   * The messages of a local scope can also use the modifiers of the global scope (or of the parent scope). When both have a modifier with the same name, they use the one of the local scope.
   *
   * See about:
   * - [Custom Modifiers](../../../guide/essentials/syntax#custom-modifiers)
   */
  modifiers?: LinkedModifiers<VueMessageType>
  /**
   * @remarks
   * A set of rules for word pluralization
   *
   * See about:
   * - [Custom Pluralization](../../../guide/essentials/pluralization#custom-pluralization)
   *
   * @default `{}`
   */
  pluralRules?: PluralizationRules
  /**
   * @remarks
   * A handler for localization missing.
   *
   * The handler gets called with the localization target locale, localization path key, the Vue instance and values.
   *
   * If missing handler is assigned, and occurred localization missing, it's not warned.
   *
   * @default `null`
   */
  missing?: MissingHandler
  /**
   * @remarks
   * Whether to output a warning when the locale messages of a locale do not have the key.
   *
   * If `false`, no warnings are output, including the warning for a key that no locale has.
   *
   * If you use regular expression, the warnings are output only for the translation keys that match it (e.g. `t`).
   *
   * In a local scope, this option is for the messages of that scope. When it is not set, the setting of the global scope (or of the parent scope) is used. The global scope uses its own setting when a local scope falls back to it.
   *
   * See about:
   * - [Fallbacking](../../../guide/essentials/fallback)
   *
   * @default `true`
   */
  missingWarn?: boolean | RegExp
  /**
   * @remarks
   * Whether to output a warning when falling back to either `fallbackLocale` or root.
   *
   * If `false`, no warnings are output when falling back to `fallbackLocale`.
   *
   * If you use regular expression, the warnings are output only for the translation keys that match it (e.g. `t`).
   *
   * The warning when falling back to root is output if `fallbackWarn` or `missingWarn` outputs a warning for the key.
   *
   * In a local scope, this option is for the messages of that scope. When it is not set, the setting of the global scope (or of the parent scope) is used. The global scope uses its own setting when a local scope falls back to it.
   *
   * See about:
   * - [Fallbacking](../../../guide/essentials/fallback)
   *
   * @default `true`
   */
  fallbackWarn?: boolean | RegExp
  /**
   * @remarks
   * In the component localization, whether to fallback to root level (global scope) localization when localization fails.
   *
   * If `false`, it's not fallback to root.
   *
   * The root of a local scope is the global scope or, for a nested scope, the parent scope. When the option is not given, the setting of the root is used.
   *
   * See about:
   * - [Fallbacking](../../../guide/essentials/fallback)
   *
   * @default `true`
   */
  fallbackRoot?: boolean
  /**
   * @remarks
   * Whether do template interpolation on translation keys when your language lacks a translation for a key.
   *
   * In a local scope, the key is used only when the messages of the global scope (and of the parent scopes) do not have it either, as the `fallbackRoot` option does.
   *
   * If `true`, skip writing templates for your "base" language; the keys are your templates.
   *
   * See about:
   * - [Fallbacking](../../../guide/essentials/fallback)
   *
   * @default `false`
   */
  fallbackFormat?: boolean
  /**
   * @remarks
   * A handler for post processing of translation.
   *
   * The handler gets after being called with the `t`.
   *
   * This handler is useful if you want to filter on translated text such as space trimming.
   *
   * @default `null`
   */
  postTranslation?: PostTranslationHandler<VueMessageType>
  /**
   * @remarks
   * Whether to allow the use locale messages of HTML formatting.
   *
   * See the warnHtmlMessage property.
   *
   * In a local scope, this option is for the messages of that scope. When it is not set, the setting of the global scope (or of the parent scope) is used. The global scope uses its own setting when a local scope falls back to it.
   *
   * See about:
   * - [HTML Message](../../../guide/essentials/syntax#html-message)
   * - [Change `warnHtmlInMessage` option default value](../../../guide/migration/breaking#change-warnhtmlinmessage-option-default-value)
   *
   * @default `true`
   */
  warnHtmlMessage?: boolean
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
   * This is useful when translation output is used in `v-html` and the translation resource contains html markup (e.g. around a user provided value).
   *
   * This usage pattern mostly occurs when passing precomputed text strings into UI components.
   *
   * Setting `escapeParameter` as true should not break existing functionality but provides a safeguard against a subtle type of XSS attack vectors.
   *
   * In a local scope, the setting of the global scope (and of the parent scopes) is used when this option is not set. The messages of the global scope that a local scope falls back to are escaped too when the local scope escapes the parameters.
   *
   * See about:
   * - [HTML Message - Using the escapeParameter option](../../../guide/essentials/syntax#using-the-escapeparameter-option)
   *
   * @default `false`
   */
  escapeParameter?: boolean
  /**
   * @remarks
   * A message resolver to resolve {@link Composer#messages | messages}.
   *
   * If not specified, the vue-i18n internal message resolver will be used by default.
   *
   * You need to implement a message resolver yourself that supports the following requirements:
   *
   * - Resolve the message using the locale message of {@link Composer#locale | locale} passed as the first argument of the message resolver, and the path passed as the second argument.
   *
   * - If the message could not be resolved, you need to return `null`.
   *
   * - If you will be returned `null`, the message resolver will also be called on fallback if {@link Composer#fallbackLocale | fallbackLocale} is enabled, so the message will need to be resolved as well.
   *
   * The message resolver is called indirectly by the following APIs:
   *
   * - {@link Composer#t | t}
   * - {@link Composer#te | te}
   * - {@link Composer#tm | tm}
   * - {@link Translation | Translation component}
   *
   * @example
   * Here is an example of how to set it up using your `createI18n`:
   * ```js
   * import { createI18n } from 'vue-i18n'
   *
   * // your message resolver
   * function messageResolver(obj, path) {
   *   // simple message resolving!
   *   const msg = obj[path]
   *   return msg != null ? msg : null
   * }
   *
   * // call with I18n option
   * const i18n = createI18n({
   *   locale: 'ja',
   *   messageResolver, // set your message resolver
   *   messages: {
   *     en: { ... },
   *     ja: { ... }
   *   }
   * })
   *
   * // the below your something to do ...
   * // ...
   * ```
   *
   * > [!TIP]
   * > :new: v9.2+
   *
   * > [!WARNING]
   * > If you use the message resolver, the {@link Composer#flatJson} setting will be ignored. That is, you need to resolve the flat JSON by yourself.
   *
   * See about:
   * - [Fallbacking](../../../guide/essentials/fallback)
   *
   * @default `undefined`
   */
  messageResolver?: MessageResolver
  /**
   * @remarks
   * A compiler for custom message format.
   *
   * If not specified, the vue-i18n default message compiler will be used.
   *
   * You will need to implement your own message compiler that returns Message Functions
   *
   * @example
   * Here is an example of how to custom message compiler with `intl-messageformat`
   *
   * ```js
   * import { createI18n } from 'vue-i18n'
   * import IntlMessageFormat from 'intl-messageformat'
   *
   * function messageCompiler(message, { locale, key, onError }) {
   *   if (typeof message === 'string') {
   *     // You can tune your message compiler performance more with your cache strategy or also memoization at here
   *     const formatter = new IntlMessageFormat(message, locale)
   *     return ctx => formatter.format(ctx.values)
   *   } else {
   *     // If you would like to support it for AST,
   *     // You need to transform locale mesages such as `json`, `yaml`, etc. with the bundle plugin.
   *     onError && onError(new Error('not support for AST'))
   *     return () => key // return default with `key`
   *   }
   * }
   *
   * // call with I18n option
   * const i18n = createI18n({
   *   locale: 'ja',
   *   messageCompiler, // set your message compiler
   *   messages: {
   *     en: {
   *       hello: 'hello world!',
   *       greeting: 'hi, {name}!',
   *       // ICU Message format
   *       photo: `You have {numPhotos, plural,
   *         =0 {no photos.}
   *         =1 {one photo.}
   *         other {# photos.}
   *       }`
   *     },
   *   }
   * })
   *
   * // the below your something to do ...
   * // ...
   * ```
   *
   * > [!TIP]
   * :new: v9.3+
   *
   * > [!WARNING]
   * > The Custom Message Format is an experimental feature. It may receive breaking changes or be removed in the future.
   *
   * See about:
   * - [Custom Message Format](../../../guide/advanced/format)
   *
   * @default `undefined`
   */
  messageCompiler?: MessageCompiler
  /**
   * @remarks
   * A locale fallbacker for custom locale fallback strategy.
   *
   * If not specified, the vue-i18n default locale fallbacker will be used.
   *
   * @default `undefined`
   */
  localeFallbacker?: LocaleFallbacker
}

/**
 * @internal
 */
export interface ComposerInternalOptions<
  Messages extends Record<string, any> = {},
  DateTimeFormats extends Record<string, any> = {},
  NumberFormats extends Record<string, any> = {}
> {
  __i18n?: CustomBlocks<VueMessageType>
  __i18nGlobal?: CustomBlocks<VueMessageType>
  __root?: ComposerInternalInstance<Messages, DateTimeFormats, NumberFormats>
}

/**
 * Locale message translation functions
 *
 * The first argument is the key of a locale message. The type of the second argument decides how it is used, and a third argument can follow it.
 *
 * ```ts
 * t(key)
 * t(key, named)      // object: values for named interpolation, such as {name}
 * t(key, list)       // array: values for list interpolation, such as {0}
 * t(key, plural)     // number: used to choose the plural form
 * t(key, defaultMsg) // string: returned if no translation is found
 *
 * // with a third argument
 * t(key, named, plural | defaultMsg | options)
 * t(key, list, plural | defaultMsg | options)
 * t(key, plural, options)
 * t(key, defaultMsg, options)
 * ```
 *
 * `options` is {@link TranslateOptions}.
 *
 * ```ts
 * const { t } = useI18n({
 *   locale: 'en',
 *   messages: {
 *     en: {
 *       hello: 'Hello, {name}!',
 *       welcome: 'Welcome, {0}!',
 *       apple: 'no apples | one apple | {count} apples'
 *     },
 *     fr: { hello: 'Bonjour, {name} !' }
 *   }
 * })
 *
 * t('hello', { name: 'Vue' })                   // 'Hello, Vue!'
 * t('welcome', ['Vue'])                         // 'Welcome, Vue!'
 * t('apple', 1)                                 // 'one apple'
 * t('apple', 5)                                 // '5 apples'
 * t('apple', { count: 'many' }, 5)              // 'many apples'
 * t('missing', 'Not found')                     // 'Not found'
 * t('hello', { name: 'Vue' }, { locale: 'fr' }) // 'Bonjour, Vue !'
 * ```
 *
 * @remarks
 * This is the interface for {@link Composer}
 *
 * @VueI18nComposition
 */
export interface ComposerTranslation<
  Messages extends Record<string, any> = {},
  Locales = 'en-US',
  DefinedLocaleMessage extends RemovedIndexResources<DefineLocaleMessage> =
    RemovedIndexResources<DefineLocaleMessage>,
  C = IsEmptyObject<DefinedLocaleMessage> extends false
    ? JsonPaths<{
        [K in keyof DefinedLocaleMessage]: DefinedLocaleMessage[K]
      }>
    : never,
  M = IsEmptyObject<Messages> extends false ? TranslationsPaths<Messages> : never,
  ResourceKeys extends C | M = IsNever<C> extends false
    ? IsNever<M> extends false
      ? C | M
      : C
    : IsNever<M> extends false
      ? M
      : never
> {
  /**
   * Locale message translation
   *
   * @remarks
   * If this is used in a reactive context, it will re-evaluate once the locale changes.
   *
   * If {@link I18nScope} `'local'` or Some  {@link UseI18nOptions} are specified at `useI18n`, it’s translated in preferentially local scope locale messages than global scope locale messages.
   *
   * If not, then it’s translated with global scope locale messages.
   *
   * See about:
   * - [Scope and Locale Changing](../../../guide/essentials/scope)
   *
   * @param key - A target locale message key
   *
   * @returns Translated message
   *
   */
  (key: ResourceKeys | (string & {}) | number): string
  /**
   * Locale message translation for plurals
   *
   * @remarks
   * Overloaded `t`.
   *
   * In this overloaded `t`, return a pluralized translation message.
   *
   * You can also suppress the warning, when the translation missing according to the options.
   *
   * See about:
   * - [Pluralization](../../../guide/essentials/pluralization)
   *
   * @param key - A target locale message key
   * @param plural - The number used to choose the plural form, not the position of the form.
   *
   * @returns Translated message
   */
  (key: ResourceKeys | (string & {}) | number, plural: number): string
  /**
   * Locale message translation for plurals
   *
   * @remarks
   * Overloaded `t`.
   *
   * In this overloaded `t`, return a pluralized translation message.
   *
   * You can also suppress the warning, when the translation missing according to the options.
   *
   * About details of options, see the {@link TranslateOptions}.
   *
   * See about:
   * - [Pluralization](../../../guide/essentials/pluralization)
   *
   * @param key - A target locale message key
   * @param plural - The number used to choose the plural form, not the position of the form.
   * @param options - Additional {@link TranslateOptions | options} for translation
   *
   * @returns Translated message
   */
  (
    key: ResourceKeys | (string & {}) | number,
    plural: number,
    options: TranslateOptions<Locales>
  ): string
  /**
   * Locale message translation for missing default message
   *
   * @remarks
   * Overloaded `t`.
   *
   * In this overloaded `t`, if no translation was found, return a default message.
   *
   * In a local scope, the messages of the global scope (and of the parent scopes) are looked up before the default message is used, as the `fallbackRoot` option does.
   *
   * You can also suppress the warning, when the translation missing according to the options.
   *
   * @param key - A target locale message key
   * @param defaultMsg - A default message to return if no translation was found
   *
   * @returns Translated message
   */
  (key: ResourceKeys | (string & {}) | number, defaultMsg: string): string
  /**
   * Locale message translation for missing default message
   *
   * @remarks
   * Overloaded `t`.
   *
   * In this overloaded `t`, if no translation was found, return a default message.
   *
   * In a local scope, the messages of the global scope (and of the parent scopes) are looked up before the default message is used, as the `fallbackRoot` option does.
   *
   * You can also suppress the warning, when the translation missing according to the options.
   *
   * About details of options, see the {@link TranslateOptions}.
   *
   * @param key - A target locale message key
   * @param defaultMsg - A default message to return if no translation was found
   * @param options - Additional {@link TranslateOptions | options} for translation
   *
   * @returns Translated message
   */
  (
    key: ResourceKeys | (string & {}) | number,
    defaultMsg: string,
    options: TranslateOptions<Locales>
  ): string
  /**
   * Locale message translation for list interpolations
   *
   * @remarks
   * Overloaded `t`.
   *
   * In this overloaded `t`, the locale messages should contain a `{0}`, `{1}`, … for each placeholder in the list.
   *
   * You can also suppress the warning, when the translation missing according to the options.
   *
   * See about:
   * - [List interpolation](../../../guide/essentials/syntax#list-interpolation)
   *
   * @param key - A target locale message key
   * @param list - A values of list interpolation
   *
   * @returns Translated message
   */
  (key: ResourceKeys | (string & {}) | number, list: unknown[]): string
  /**
   * Locale message translation for list interpolations and plurals
   *
   * @remarks
   * Overloaded `t`.
   *
   * In this overloaded `t`, the locale messages should contain a `{0}`, `{1}`, … for each placeholder in the list, and return a pluralized translation message.
   *
   * See about:
   * - [Pluralization](../../../guide/essentials/pluralization)
   * - [List interpolation](../../../guide/essentials/syntax#list-interpolation)
   *
   * @param key - A target locale message key
   * @param list - A values of list interpolation
   * @param plural - The number used to choose the plural form, not the position of the form.
   *
   * @returns Translated message
   */
  (key: ResourceKeys | (string & {}) | number, list: unknown[], plural: number): string
  /**
   * Locale message translation for list interpolations and missing default message
   *
   * @remarks
   * Overloaded `t`.
   *
   * See about:
   * - [List interpolation](../../../guide/essentials/syntax#list-interpolation)
   *
   * In this overloaded `t`, the locale messages should contain a `{0}`, `{1}`, … for each placeholder in the list, and if no translation was found, return a default message.
   *
   * In a local scope, the messages of the global scope (and of the parent scopes) are looked up before the default message is used, as the `fallbackRoot` option does.
   *
   * @param key - A target locale message key
   * @param list - A values of list interpolation
   * @param defaultMsg - A default message to return if no translation was found
   *
   * @returns Translated message
   */
  (key: ResourceKeys | (string & {}) | number, list: unknown[], defaultMsg: string): string
  /**
   * Locale message translation for list interpolations
   *
   * @remarks
   * Overloaded `t`.
   *
   * In this overloaded `t`, the locale messages should contain a `{0}`, `{1}`, … for each placeholder in the list.
   *
   * You can also suppress the warning, when the translation missing according to the options.
   *
   * About details of options, see the {@link TranslateOptions}.
   *
   * How to usage for details:
   * - [List interpolation](../../../guide/essentials/syntax#list-interpolation)
   *
   * @param key - A target locale message key
   * @param list - A values of list interpolation
   * @param options - Additional {@link TranslateOptions | options} for translation
   *
   * @returns Translated message
   */
  (
    key: ResourceKeys | (string & {}) | number,
    list: unknown[],
    options: TranslateOptions<Locales>
  ): string
  /**
   * Locale message translation for named interpolations
   *
   * @remarks
   * Overloaded `t`.
   *
   * In this overloaded `t`, for each placeholder x, the locale messages should contain a `{x}` token.
   *
   * You can also suppress the warning, when the translation missing according to the options.
   *
   * See about:
   * - [Named interpolation](../../../guide/essentials/syntax#named-interpolation)
   *
   * @param key - A target locale message key
   * @param named - A values of named interpolation
   *
   * @returns Translated message
   */
  (key: ResourceKeys | (string & {}) | number, named: NamedValue): string
  /**
   * Locale message translation for named interpolations and plurals
   *
   * @remarks
   * Overloaded `t`.
   *
   * In this overloaded `t`, for each placeholder x, the locale messages should contain a `{x}` token, and return a pluralized translation message.
   *
   * See about:
   * - [Pluralization](../../../guide/essentials/pluralization)
   * - [Named interpolation](../../../guide/essentials/syntax#named-interpolation)
   *
   * @param key - A target locale message key
   * @param named - A values of named interpolation
   * @param plural - The number used to choose the plural form, not the position of the form.
   *
   * @returns Translated message
   */
  (key: ResourceKeys | (string & {}) | number, named: NamedValue, plural: number): string
  /**
   * Locale message translation for named interpolations and missing default message
   *
   * @remarks
   * Overloaded `t`.
   *
   * In this overloaded `t`, for each placeholder x, the locale messages should contain a `{x}` token, and if no translation was found, return a default message.
   *
   * In a local scope, the messages of the global scope (and of the parent scopes) are looked up before the default message is used, as the `fallbackRoot` option does.
   *
   * See about:
   * - [Named interpolation](../../../guide/essentials/syntax#named-interpolation)
   *
   * @param key - A target locale message key
   * @param named - A values of named interpolation
   * @param defaultMsg - A default message to return if no translation was found
   *
   * @returns Translated message
   */
  (key: ResourceKeys | (string & {}) | number, named: NamedValue, defaultMsg: string): string
  /**
   * Locale message translation for named interpolations
   *
   * @remarks
   * Overloaded `t`.
   *
   * In this overloaded `t`, for each placeholder x, the locale messages should contain a `{x}` token.
   *
   * You can also suppress the warning, when the translation missing according to the options.
   *
   * About details of options, see the {@link TranslateOptions}.
   *
   * How to usage for details:
   * - [Named interpolation](../../../guide/essentials/syntax#named-interpolation)
   *
   * @param key - A target locale message key
   * @param named - A values of named interpolation
   * @param options - Additional {@link TranslateOptions | options} for translation
   *
   * @returns Translated message
   */
  (
    key: ResourceKeys | (string & {}) | number,
    named: NamedValue,
    options: TranslateOptions<Locales>
  ): string
}

/**
 * Resolve locale message translation functions
 *
 * @remarks
 * This is the interface for {@link Composer}
 *
 * @VueI18nComposition
 */
export interface ComposerResolveLocaleMessageTranslation<Locales = 'en-US'> {
  /**
   * Resolve locale message translation
   *
   * @remarks
   * If this is used in a reactive context, it will re-evaluate once the locale changes.
   *
   * If {@link UseI18nScope} `'local'` or Some {@link UseI18nOptions} are specified at `useI18n`, it’s translated in preferentially local scope locale messages than global scope locale messages.
   *
   * If not, then it’s translated with global scope locale messages.
   *
   * > [!TIP]
   * > The use-case for `rt` is for programmatic locale messages translation with using `tm`, `v-for`, javascript `for` statement.
   *
   * > [!WARNING]
   * > `rt` differs from `t` in that it processes the locale message directly, not the key of the locale message. There is no internal fallback with `rt`. You need to understand and use the structure of the locale messge returned by `tm`.
   *
   * See about:
   * - [Scope and Locale Changing](../../../guide/essentials/scope)
   *
   * @param message - A target locale message to be resolved. You will need to specify the locale message returned by `tm`.
   *
   * @returns Translated message
   */
  (message: MessageFunction<VueMessageType> | VueMessageType): string
  /**
   * Resolve locale message translation for plurals
   *
   * @remarks
   * Overloaded `rt`.
   *
   * In this overloaded `rt`, return a pluralized translation message.
   *
   * > [!TIP]
   * > The use-case for `rt` is for programmatic locale messages translation with using `tm`, `v-for`, javascript `for` statement.
   *
   * > [!WARNING]
   * > `rt` differs from `t` in that it processes the locale message directly, not the key of the locale message. There is no internal fallback with `rt`. You need to understand and use the structure of the locale messge returned by `tm`.
   *
   * See about:
   * - [Pluralization](../../../guide/essentials/pluralization)
   *
   * @param message - A target locale message to be resolved. You will need to specify the locale message returned by `tm`.
   * @param plural - The number used to choose the plural form, not the position of the form.
   * @param options - Additional {@link TranslateOptions | options} for translation
   *
   * @returns Translated message
   */
  (
    message: MessageFunction<VueMessageType> | VueMessageType,
    plural: number,
    options?: TranslateOptions<Locales>
  ): string
  /**
   * Resolve locale message translation for list interpolations
   *
   * @remarks
   * Overloaded `rt`.
   *
   * In this overloaded `rt`, return a pluralized translation message.
   *
   * > [!TIP]
   * > The use-case for `rt` is for programmatic locale messages translation with using `tm`, `v-for`, javascript `for` statement.
   *
   * > [!WARNING]
   * > `rt` differs from `t` in that it processes the locale message directly, not the key of the locale message. There is no internal fallback with `rt`. You need to understand and use the structure of the locale messge returned by `tm`.
   *
   * See about:
   * - [List interpolation](../../../guide/essentials/syntax#list-interpolation)
   *
   * @param message - A target locale message to be resolved. You will need to specify the locale message returned by `tm`.
   * @param list - A values of list interpolation.
   * @param options - Additional {@link TranslateOptions | options} for translation
   *
   * @returns Translated message
   */
  (
    message: MessageFunction<VueMessageType> | VueMessageType,
    list: unknown[],
    options?: TranslateOptions<Locales>
  ): string
  /**
   * Resolve locale message translation for named interpolations
   *
   * @remarks
   * Overloaded `rt`.
   *
   * In this overloaded `rt`, for each placeholder x, the locale messages should contain a `{x}` token.
   *
   * > [!TIP]
   * > The use-case for `rt` is for programmatic locale messages translation with using `tm`, `v-for`, javascript `for` statement.
   *
   * > [!WARNING]
   * > `rt` differs from `t` in that it processes the locale message directly, not the key of the locale message. There is no internal fallback with `rt`. You need to understand and use the structure of the locale messge returned by `tm`.
   *
   * See about:
   * - [Named interpolation](../../../guide/essentials/syntax#named-interpolation)
   *
   * @param message - A target locale message to be resolved. You will need to specify the locale message returned by `tm`.
   * @param named - A values of named interpolation.
   * @param options - Additional {@link TranslateOptions | options} for translation
   *
   * @returns Translated message
   */
  (
    message: MessageFunction<VueMessageType> | VueMessageType,
    named: NamedValue,
    options?: TranslateOptions<Locales>
  ): string
}

/**
 * Datetime formatting functions
 *
 * @remarks
 * This is the interface for {@link Composer}
 *
 * @VueI18nComposition
 */
export interface ComposerDateTimeFormatting<
  DateTimeFormats extends Record<string, any> = {},
  Locales = 'en-US',
  DefinedDateTimeFormat extends RemovedIndexResources<DefineDateTimeFormat> =
    RemovedIndexResources<DefineDateTimeFormat>,
  C = IsEmptyObject<DefinedDateTimeFormat> extends false
    ? PickupFormatPathKeys<{
        [K in keyof DefinedDateTimeFormat]: DefinedDateTimeFormat[K]
      }>
    : never,
  M = IsEmptyObject<DateTimeFormats> extends false ? PickupFormatKeys<DateTimeFormats> : never,
  ResourceKeys extends C | M = IsNever<C> extends false
    ? IsNever<M> extends false
      ? C | M
      : C
    : IsNever<M> extends false
      ? M
      : never
> {
  /**
   * Datetime formatting
   *
   * @remarks
   * If this is used in a reactive context, it will re-evaluate once the locale changes.
   *
   * If {@link UseI18nScope} `'local'` or Some {@link UseI18nOptions} are specified at `useI18n`, it’s translated in preferentially local scope datetime formats than global scope datetime formats.
   *
   * If not, then it’s formatted with global scope datetime formats.
   *
   * See about:
   * - [Datetime formatting](../../../guide/essentials/datetime)
   *
   * @throws Error if `value` is not a valid date value.
   *
   * @param value - A value, timestamp number or `Date` instance or ISO 8601 string
   *
   * @returns Formatted value
   */
  (value: number | Date | string): string
  /**
   * Datetime formatting
   *
   * @remarks
   * Overloaded `d`.
   *
   * In this overloaded `d`, format in datetime format for a key registered in datetime formats.
   *
   * @param value - A value, timestamp number or `Date` instance or ISO 8601 string
   * @param keyOrOptions - A key of datetime formats, or additional {@link DateTimeOptions | options} for datetime formatting
   *
   * @returns Formatted value
   */
  <
    Value extends number | Date | string = number,
    Key extends string = string,
    OptionsType extends Key | ResourceKeys | DateTimeOptions<Key | ResourceKeys, Locales> =
      | Key
      | ResourceKeys
      | DateTimeOptions<Key | ResourceKeys, Locales>
  >(
    value: Value,
    keyOrOptions: OptionsType
  ): IsPart<OptionsType> extends true ? Intl.DateTimeFormatPart[] : string
  /**
   * Datetime formatting
   *
   * @remarks
   * Overloaded `d`.
   *
   * In this overloaded `d`, format in datetime format for a key registered in datetime formats at target locale
   *
   * @param value - A value, timestamp number or `Date` instance or ISO 8601 string
   * @param keyOrOptions - A key of datetime formats, or additional {@link DateTimeOptions | options} for datetime formatting
   * @param locale - A locale, it will be used over than global scope or local scope.
   *
   * @returns Formatted value
   */
  <
    Value extends number | Date | string = number,
    Key extends string = string,
    OptionsType extends Key | ResourceKeys | DateTimeOptions<Key | ResourceKeys, Locales> =
      | Key
      | ResourceKeys
      | DateTimeOptions<Key | ResourceKeys, Locales>
  >(
    value: Value,
    keyOrOptions: OptionsType,
    locale: Locales
  ): IsPart<OptionsType> extends true ? Intl.DateTimeFormatPart[] : string
}

/**
 * Number formatting functions
 *
 * @remarks
 * This is the interface for {@link Composer}
 *
 * @VueI18nComposition
 */
export interface ComposerNumberFormatting<
  NumberFormats extends Record<string, any> = {},
  Locales = 'en-US',
  DefinedNumberFormat extends RemovedIndexResources<DefineNumberFormat> =
    RemovedIndexResources<DefineNumberFormat>,
  C = IsEmptyObject<DefinedNumberFormat> extends false
    ? PickupFormatPathKeys<{
        [K in keyof DefinedNumberFormat]: DefinedNumberFormat[K]
      }>
    : never,
  M = IsEmptyObject<NumberFormats> extends false ? PickupFormatKeys<NumberFormats> : never,
  ResourceKeys extends C | M = IsNever<C> extends false
    ? IsNever<M> extends false
      ? C | M
      : C
    : IsNever<M> extends false
      ? M
      : never
> {
  /**
   * Number Formatting
   *
   * @remarks
   * If this is used in a reactive context, it will re-evaluate once the locale changes.
   *
   * If {@link UseI18nScope} `'local'` or Some {@link UseI18nOptions} are specified at `useI18n`, it’s translated in preferentially local scope datetime formats than global scope datetime formats.
   *
   * If not, then it’s formatted with global scope number formats.
   *
   * See about:
   * - [Number formatting](../../../guide/essentials/number)
   *
   * @throws Error if `value` is not a number or bigint.
   *
   * @param value - A number or bigint value
   *
   * @returns Formatted value
   */
  (value: number | bigint): string
  /**
   * Number Formatting
   *
   * @remarks
   * Overloaded `n`.
   *
   * In this overloaded `n`, format in number format for a key registered in number formats.
   *
   * @param value - A number or bigint value
   * @param keyOrOptions - A key of number formats, or additional {@link NumberOptions | options} for number formatting
   *
   * @returns Formatted value
   */
  <
    Key extends string = string,
    OptionsType extends Key | ResourceKeys | NumberOptions<Key | ResourceKeys, Locales> =
      | Key
      | ResourceKeys
      | NumberOptions<Key | ResourceKeys, Locales>
  >(
    value: number | bigint,
    keyOrOptions: OptionsType
  ): IsPart<OptionsType> extends true ? Intl.NumberFormatPart[] : string
  /**
   * Number Formatting
   *
   * @remarks
   * Overloaded `n`.
   *
   * In this overloaded `n`, format in number format for a key registered in number formats at target locale.
   *
   * @param value - A number or bigint value
   * @param keyOrOptions - A key of number formats, or additional {@link NumberOptions | options} for number formatting
   * @param locale - A locale, it will be used over than global scope or local scope.
   *
   * @returns Formatted value
   */
  <
    Key extends string = string,
    OptionsType extends Key | ResourceKeys | NumberOptions<Key | ResourceKeys, Locales> =
      | Key
      | ResourceKeys
      | NumberOptions<Key | ResourceKeys, Locales>
  >(
    value: number | bigint,
    keyOrOptions: OptionsType,
    locale: Locales
  ): IsPart<OptionsType> extends true ? Intl.NumberFormatPart[] : string
}

/**
 * The type custom definition of Composer
 *
 * @remarks
 *
 * The interface that can extend Composer.
 *
 * The type defined by 3rd party (e.g. nuxt/i18n)
 *
 * @example
 * ```ts
 * // vue-i18n.d.ts (`.d.ts` file at your app)
 *
 * declare module 'vue-i18n' {
 *   interface ComposerCustom {
 *     localeCodes: string[]
 *   }
 * }
 * ```
 *
 * @VueI18nComposition
 */
export interface ComposerCustom {}

/**
 * Composer interfaces
 *
 * @remarks
 * This is the interface for being used for Vue 3 Composition API.
 *
 * @VueI18nComposition
 */
export interface Composer<
  Messages extends Record<string, any> = {},
  DateTimeFormats extends Record<string, any> = {},
  NumberFormats extends Record<string, any> = {},
  OptionLocale = _Locale,
  ResourceLocales =
    | PickupLocales<NonNullable<Messages>>
    | PickupLocales<NonNullable<DateTimeFormats>>
    | PickupLocales<NonNullable<NumberFormats>>,
  Locales = _Locale extends GeneratedLocale
    ? GeneratedLocale
    : OptionLocale extends _Locale
      ? IsNever<ResourceLocales> extends true
        ? _Locale
        : ResourceLocales
      : OptionLocale | ResourceLocales
> extends ComposerCustom {
  /**
   * @remarks
   * Instance ID.
   */
  id: number
  /**
   * @remarks
   * The current locale this Composer instance is using.
   *
   * If the locale contains a territory and a dialect, this locale contains an implicit fallback.
   *
   * See about:
   * - [Scope and Locale Changing](../../../guide/essentials/scope)
   */
  locale: WritableComputedRef<Locales>
  /**
   * @remarks
   * The current fallback locales this Composer instance is using.
   *
   * See about:
   * - [Fallbacking](../../../guide/essentials/fallback)
   */
  fallbackLocale: WritableComputedRef<FallbackLocales<Locales>>
  /**
   * @remarks
   * Whether inherit the root level locale to the component localization locale.
   *
   * See about:
   * - [Local Scope](../../../guide/essentials/scope#local-scope-1)
   */
  inheritLocale: boolean
  /**
   * @remarks
   * The list of available locales in `messages` in lexical order.
   */
  readonly availableLocales: ComputedRef<Locales[]>
  /**
   * @remarks
   * The locale messages of localization.
   *
   * See about:
   * - [Getting Started](../../../guide/essentials/started)
   */
  readonly messages: ComputedRef<{ [K in keyof Messages]: Messages[K] }>
  /**
   * @remarks
   * The datetime formats of localization.
   *
   * See about:
   * - [Datetime Formatting](../../../guide/essentials/datetime)
   */
  readonly datetimeFormats: ComputedRef<{
    [K in keyof DateTimeFormats]: DateTimeFormats[K]
  }>
  /**
   * @remarks
   * The number formats of localization.
   *
   * See about:
   * - [Number Formatting](../../../guide/essentials/number)
   */
  readonly numberFormats: ComputedRef<{
    [K in keyof NumberFormats]: NumberFormats[K]
  }>
  /**
   * @remarks
   * Custom Modifiers for linked messages.
   *
   * See about:
   * - [Custom Modifiers](../../../guide/essentials/syntax#custom-modifiers)
   */
  readonly modifiers: LinkedModifiers<VueMessageType>
  /**
   * @remarks
   * A set of rules for word pluralization
   *
   * See about:
   * - [Custom Pluralization](../../../guide/essentials/pluralization#custom-pluralization)
   */
  readonly pluralRules: PluralizationRules
  /**
   * @remarks
   * Whether this composer instance is global or not
   */
  readonly isGlobal: boolean
  /**
   * @remarks
   * Whether to output a warning when the locale messages of a locale do not have the key.
   *
   * See about:
   * - [Fallbacking](../../../guide/essentials/fallback)
   */
  missingWarn: boolean | RegExp
  /**
   * @remarks
   * Whether to output a warning when falling back to either `fallbackLocale` or root.
   *
   * See about:
   * - [Fallbacking](../../../guide/essentials/fallback)
   */
  fallbackWarn: boolean | RegExp
  /**
   * @remarks
   * Whether to fall back to root level (global scope) localization when localization fails.
   *
   * See about:
   * - [Fallbacking](../../../guide/essentials/fallback)
   */
  fallbackRoot: boolean
  /**
   * @remarks
   * Whether do template interpolation on translation keys when your language lacks a translation for a key.
   *
   * In a local scope, the key is used only when the messages of the global scope (and of the parent scopes) do not have it either, as the `fallbackRoot` option does.
   *
   * See about:
   * - [Fallbacking](../../../guide/essentials/fallback)
   */
  fallbackFormat: boolean
  /**
   * @remarks
   * Whether to allow the use locale messages of HTML formatting.
   *
   * If you set `false`, will check the locale messages on the Composer instance.
   *
   * If you are specified `true`, a warning will be output at console.
   *
   * See about:
   * - [HTML Message](../../../guide/essentials/syntax#html-message)
   * - [Change `warnHtmlInMessage` option default value](../../../guide/migration/breaking#change-warnhtmlinmessage-option-default-value)
   */
  warnHtmlMessage: boolean
  /**
   * @remarks
   * Whether interpolation parameters are escaped before the message is translated.
   *
   * See about:
   * - [HTML Message](../../../guide/essentials/syntax#html-message)
   */
  escapeParameter: boolean
  /**
   * Locale message translation
   *
   * @remarks
   * For the call forms, the arguments and examples, see {@link ComposerTranslation}
   */
  t: ComposerTranslation<
    Messages,
    Locales,
    RemoveIndexSignature<{
      [K in keyof DefineLocaleMessage]: DefineLocaleMessage[K]
    }>
  >
  /**
   * Resolve locale message translation
   *
   * @remarks
   * About details functions, See the {@link ComposerResolveLocaleMessageTranslation}
   */
  rt: ComposerResolveLocaleMessageTranslation<Locales>
  /**
   * Datetime formatting
   *
   * @remarks
   * About details functions, See the {@link ComposerDateTimeFormatting}
   */
  d: ComposerDateTimeFormatting<
    DateTimeFormats,
    Locales,
    RemoveIndexSignature<{
      [K in keyof DefineDateTimeFormat]: DefineDateTimeFormat[K]
    }>
  >
  /**
   * Number Formatting
   *
   * @remarks
   * About details functions, See the {@link ComposerNumberFormatting}
   */
  n: ComposerNumberFormatting<
    NumberFormats,
    Locales,
    RemoveIndexSignature<{
      [K in keyof DefineNumberFormat]: DefineNumberFormat[K]
    }>
  >
  /**
   * Translation locale message exist
   *
   * @remarks
   * whether do exist locale message on Composer instance {@link Composer#messages}.
   *
   * If you specified `locale`, check the locale messages of `locale`, but not those of its fallback locales.
   *
   * If you did not specify `locale`, check the locale messages of the current `locale` and then those of its fallback locales, as `t` does (see [fallbacking](../../../guide/essentials/fallback)).
   *
   * @param key - A target locale message key
   * @param locale - A locale, it will be used over than global scope or local scope
   *
   * @returns If found locale message, `true`, else `false`, Note that `false` is returned even if the value present in the key is not translatable.
   */
  te<Str extends string, Key extends PickupKeys<Messages> = PickupKeys<Messages>>(
    this: void,
    key: Str | Key,
    locale?: Locales
  ): boolean
  /**
   * Locale messages getter
   *
   * @remarks
   * If {@link I18nScope} `'local'` or Some  {@link UseI18nOptions} are specified at `useI18n`, it’s translated in preferentially local scope locale messages than global scope locale messages.
   *
   * Based on the current `locale`, locale messages will be returned from Composer instance messages.
   *
   * If you change the `locale`, the locale messages returned will also correspond to the locale.
   *
   * If there are no locale messages for the given `key` in the composer instance messages, they will be returned with [fallbacking](../../../guide/essentials/fallback).
   *
   * > [!WARNING]
   * > You need to use `rt` for the locale message returned by `tm`. See the `rt` details.
   *
   * @example
   * template block:
   * ```html
   * <div class="container">
   *   <template v-for="content in tm('contents')">
   *     <h2>{{ rt(content.title) }}</h2>
   *     <p v-for="paragraph in content.paragraphs">
   *      {{ rt(paragraph) }}
   *     </p>
   *   </template>
   * </div>
   * ```
   * script block:
   * ```js
   * import { defineComponent } from 'vue
   * import { useI18n } from 'vue-i18n'
   *
   * export default defineComponent({
   *   setup() {
   *     const { rt, tm } = useI18n({
   *       messages: {
   *         en: {
   *           contents: [
   *             {
   *               title: 'Title1',
   *               // ...
   *               paragraphs: [
   *                 // ...
   *               ]
   *             }
   *           ]
   *         }
   *       }
   *       // ...
   *     })
   *     // ...
   *     return { ... , rt, tm }
   *   }
   * })
   * ```
   *
   * @param key - A target locale message key
   *
   * @returns Locale messages
   */
  tm<
    Key extends string,
    ResourceKeys extends PickupKeys<Messages> = PickupKeys<Messages>,
    Locale extends PickupLocales<NonNullable<Messages>> = PickupLocales<NonNullable<Messages>>,
    Target = IsEmptyObject<Messages> extends false
      ? NonNullable<Messages>[Locale]
      : RemoveIndexSignature<{
          [K in keyof DefineLocaleMessage]: DefineLocaleMessage[K]
        }>,
    Return = ResourceKeys extends ResourcePath<Target>
      ? ResourceValue<Target, ResourceKeys>
      : Record<string, any>
  >(
    key: Key | ResourceKeys
  ): Return
  /**
   * Get locale message
   *
   * @remarks
   * get locale message from Composer instance {@link Composer#messages}.
   *
   * @param locale - A target locale
   *
   * @typeParam MessageSchema - The locale message schema, default `never`
   *
   * @returns Locale messages
   */
  getLocaleMessage<
    MessageSchema extends LocaleMessage<VueMessageType> = never,
    LocaleSchema extends string = string,
    Locale extends PickupLocales<NonNullable<Messages>> = PickupLocales<NonNullable<Messages>>,
    Return = IsNever<MessageSchema> extends true
      ? IsEmptyObject<Messages> extends true
        ? RemoveIndexSignature<{
            [K in keyof DefineLocaleMessage]: DefineLocaleMessage[K]
          }>
        : NonNullable<Messages>[Locale]
      : MessageSchema
  >(
    locale: LocaleSchema | Locale
  ): Return
  /**
   * Set locale message
   *
   * @remarks
   * Set locale message to Composer instance  {@link Composer#messages}.
   *
   * @param locale - A target locale
   * @param message - A message
   *
   * @typeParam MessageSchema - The locale message schema, default `never`
   */
  setLocaleMessage<
    MessageSchema extends LocaleMessage<VueMessageType> = never,
    LocaleSchema extends string = string,
    Locale extends PickupLocales<NonNullable<Messages>> = PickupLocales<NonNullable<Messages>>,
    MessageType = IsNever<MessageSchema> extends true
      ? IsEmptyObject<Messages> extends true
        ? RemoveIndexSignature<{
            [K in keyof DefineLocaleMessage]: DefineLocaleMessage[K]
          }>
        : NonNullable<Messages>[Locale]
      : MessageSchema,
    Message extends MessageType = MessageType
  >(
    locale: LocaleSchema | Locale,
    message: Message
  ): void
  /**
   * Merge locale message
   *
   * @remarks
   * Merge locale message to Composer instance {@link Composer#messages}.
   *
   * @param locale - A target locale
   * @param message - A message
   *
   * @typeParam MessageSchema - The locale message schema, default `never`
   */
  mergeLocaleMessage<
    MessageSchema extends LocaleMessage<VueMessageType> = never,
    LocaleSchema extends string = string,
    Locale extends PickupLocales<NonNullable<Messages>> = PickupLocales<NonNullable<Messages>>,
    Message = IsNever<MessageSchema> extends true ? Record<string, any> : MessageSchema
  >(
    locale: LocaleSchema | Locale,
    message: Message
  ): void
  /**
   * Get datetime format
   *
   * @remarks
   * get datetime format from Composer instance {@link Composer#datetimeFormats}.
   *
   * @param locale - A target locale
   *
   * @typeParam DateTimeSchema - The datetime format schema, default `never`
   *
   * @returns Datetime format
   */
  getDateTimeFormat<
    DateTimeSchema extends Record<string, any> = never,
    LocaleSchema extends string = string,
    Locale extends PickupLocales<NonNullable<DateTimeFormats>> = PickupLocales<
      NonNullable<DateTimeFormats>
    >,
    Return = IsNever<DateTimeSchema> extends true
      ? IsEmptyObject<DateTimeFormats> extends true
        ? RemoveIndexSignature<{
            [K in keyof DefineDateTimeFormat]: DefineDateTimeFormat[K]
          }>
        : NonNullable<DateTimeFormats>[Locale]
      : DateTimeSchema
  >(
    locale: LocaleSchema | Locale
  ): Return
  /**
   * Set datetime format
   *
   * @remarks
   * Set datetime format to Composer instance {@link Composer#datetimeFormats}.
   *
   * @param locale - A target locale
   * @param format - A target datetime format
   *
   * @typeParam DateTimeSchema - The datetime format schema, default `never`
   */
  setDateTimeFormat<
    DateTimeSchema extends Record<string, any> = never,
    LocaleSchema extends string = string,
    Locale extends PickupLocales<NonNullable<DateTimeFormats>> = PickupLocales<
      NonNullable<DateTimeFormats>
    >,
    FormatsType = IsNever<DateTimeSchema> extends true
      ? IsEmptyObject<DateTimeFormats> extends true
        ? RemoveIndexSignature<{
            [K in keyof DefineDateTimeFormat]: DefineDateTimeFormat[K]
          }>
        : NonNullable<DateTimeFormats>[Locale]
      : DateTimeSchema,
    Formats extends FormatsType = FormatsType
  >(
    locale: LocaleSchema | Locale,
    format: Formats
  ): void
  /**
   * Merge datetime format
   *
   * @remarks
   * Merge datetime format to Composer instance {@link Composer#datetimeFormats}.
   *
   * @param locale - A target locale
   * @param format - A target datetime format
   *
   * @typeParam DateTimeSchema - The datetime format schema, default `never`
   */
  mergeDateTimeFormat<
    DateTimeSchema extends Record<string, any> = never,
    LocaleSchema extends string = string,
    Locale extends PickupLocales<NonNullable<DateTimeFormats>> = PickupLocales<
      NonNullable<DateTimeFormats>
    >,
    Formats = IsNever<DateTimeSchema> extends true ? Record<string, any> : DateTimeSchema
  >(
    locale: LocaleSchema | Locale,
    format: Formats
  ): void
  /**
   * Get number format
   *
   * @remarks
   * get number format from Composer instance {@link Composer#numberFormats}.
   *
   * @param locale - A target locale
   *
   * @typeParam NumberSchema - The number format schema, default `never`
   *
   * @returns Number format
   */
  getNumberFormat<
    NumberSchema extends Record<string, any> = never,
    LocaleSchema extends string = string,
    Locale extends PickupLocales<NonNullable<NumberFormats>> = PickupLocales<
      NonNullable<NumberFormats>
    >,
    Return = IsNever<NumberSchema> extends true
      ? IsEmptyObject<NumberFormats> extends true
        ? RemoveIndexSignature<{
            [K in keyof DefineNumberFormat]: DefineNumberFormat[K]
          }>
        : NonNullable<NumberFormats>[Locale]
      : NumberSchema
  >(
    locale: LocaleSchema | Locale
  ): Return
  /**
   * Set number format
   *
   * @remarks
   * Set number format to Composer instance {@link Composer#numberFormats}.
   *
   * @param locale - A target locale
   * @param format - A target number format
   *
   * @typeParam NumberSchema - The number format schema, default `never`
   */
  setNumberFormat<
    NumberSchema extends Record<string, any> = never,
    LocaleSchema extends string = string,
    Locale extends PickupLocales<NonNullable<NumberFormats>> = PickupLocales<
      NonNullable<NumberFormats>
    >,
    FormatsType = IsNever<NumberSchema> extends true
      ? IsEmptyObject<NumberFormats> extends true
        ? RemoveIndexSignature<{
            [K in keyof DefineNumberFormat]: DefineNumberFormat[K]
          }>
        : NonNullable<NumberFormats>[Locale]
      : NumberSchema,
    Formats extends FormatsType = FormatsType
  >(
    locale: LocaleSchema | Locale,
    format: Formats
  ): void
  /**
   * Merge number format
   *
   * @remarks
   * Merge number format to Composer instance {@link Composer#numberFormats}.
   *
   * @param locale - A target locale
   * @param format - A target number format
   *
   * @typeParam NumberSchema - The number format schema, default `never`
   */
  mergeNumberFormat<
    NumberSchema extends Record<string, any> = never,
    LocaleSchema extends string = string,
    Locale extends PickupLocales<NonNullable<NumberFormats>> = PickupLocales<
      NonNullable<NumberFormats>
    >,
    Formats = IsNever<NumberSchema> extends true ? Record<string, any> : NumberSchema
  >(
    locale: LocaleSchema | Locale,
    format: Formats
  ): void
  /**
   * Get post translation handler
   *
   * See about:
   * - {@link Composer#missing}
   *
   * @returns {@link PostTranslationHandler}
   */
  getPostTranslationHandler(): PostTranslationHandler<VueMessageType> | null
  /**
   * Set post translation handler
   *
   * See about:
   * - {@link Composer#missing}
   *
   * @param handler - A {@link PostTranslationHandler}
   */
  setPostTranslationHandler(handler: PostTranslationHandler<VueMessageType> | null): void
  /**
   * Get missing handler
   *
   * See about:
   * - {@link Composer#missing}
   *
   * @returns {@link MissingHandler}
   */
  getMissingHandler(): MissingHandler | null
  /**
   * Set missing handler
   *
   * See about:
   * - {@link Composer#missing}
   *
   * @param handler - A {@link MissingHandler}
   */
  setMissingHandler(handler: MissingHandler | null): void
}

/**
 * @internal
 */
export interface ComposerInternal {
  [CoreContextSymbol]: CoreContext<VueMessageType>
  [GlobalContextSymbol]: CoreContext<VueMessageType>
  [TranslateVNodeSymbol](...args: unknown[]): VNodeArrayChildren
  [ResolveTranslateSymbol](key: unknown, options: TranslateOptions, vnode?: boolean): unknown
  [EnableEmitter]?(emitter: VueDevToolsEmitter): void
  [DisableEmitter]?(): void
  [DisposeSymbol]?: () => void
}

/**
 * @internal
 */
export type ComposerInternalInstance<
  Messages extends Record<string, any> = {},
  DateTimeFormats extends Record<string, any> = {},
  NumberFormats extends Record<string, any> = {},
  OptionLocale = _Locale
> = Composer<Messages, DateTimeFormats, NumberFormats, OptionLocale> & ComposerInternal

type ComposerWarnType = CoreMissingType

const NOOP_RETURN_FALSE = () => false

let composerID = 0

function defineCoreMissingHandler(missing: MissingHandler): CoreMissingHandler<VueMessageType> {
  return ((
    _ctx: CoreContext<VueMessageType>,
    locale: Locale,
    key: Path,
    type: string
  ): string | void => {
    // eslint-disable-next-line vue-composable/composable-placement -- not composable
    const uid = useInstanceInfo()?.uid
    return missing(locale, key, uid, type)
  }) as CoreMissingHandler<VueMessageType>
}

export function createComposer<
  Options extends ComposerOptions = ComposerOptions,
  Messages extends Record<string, any> = Options['messages'] extends Record<string, any>
    ? Options['messages']
    : {},
  DateTimeFormats extends Record<string, any> = Options['datetimeFormats'] extends Record<
    string,
    any
  >
    ? Options['datetimeFormats']
    : {},
  NumberFormats extends Record<string, any> = Options['numberFormats'] extends Record<string, any>
    ? Options['numberFormats']
    : {}
>(options: Options): Composer<Messages, DateTimeFormats, NumberFormats>

export function createComposer<
  Schema extends object = DefaultLocaleMessageSchema,
  Locales extends string | object = 'en-US',
  Options extends ComposerOptions<SchemaParams<Schema, VueMessageType>, LocaleParams<Locales>> =
    ComposerOptions<SchemaParams<Schema, VueMessageType>, LocaleParams<Locales>>,
  Messages extends Record<string, any> = NonNullable<Options['messages']> extends Record<
    string,
    any
  >
    ? NonNullable<Options['messages']>
    : {},
  DateTimeFormats extends Record<string, any> = NonNullable<
    Options['datetimeFormats']
  > extends Record<string, any>
    ? NonNullable<Options['datetimeFormats']>
    : {},
  NumberFormats extends Record<string, any> = NonNullable<Options['numberFormats']> extends Record<
    string,
    any
  >
    ? NonNullable<Options['numberFormats']>
    : {}
>(options: Options): Composer<Messages, DateTimeFormats, NumberFormats>

/**
 * Create composer interface factory
 *
 * @internal
 */

export function createComposer(options: any = {}): ComposerInternalInstance {
  type Message = VueMessageType
  const { __root } = options as ComposerInternalOptions<
    LocaleMessages<LocaleMessage<Message>>,
    DateTimeFormatsType,
    NumberFormatsType
  >
  const _isGlobal = __root === undefined
  const flatJson = options.messageResolver == null && options.flatJson

  // warn only for the message compiler that users pass, not for the built-in `compile`
  if (
    __DEV__ &&
    !__GLOBAL__ &&
    !__TEST__ &&
    isFunction(options.messageCompiler) &&
    options.messageCompiler !== compile
  ) {
    warnOnce(getCoreWarnMessage(CoreWarnCodes.EXPERIMENTAL_CUSTOM_MESSAGE_COMPILER))
  }

  const _ref = inBrowser ? ref : shallowRef

  let _inheritLocale = isBoolean(options.inheritLocale) ? options.inheritLocale : true

  const _locale = _ref<Locale>(
    // prettier-ignore
    __root && _inheritLocale
      ? __root.locale.value
      : isString(options.locale)
        ? options.locale
        : DEFAULT_LOCALE
  )

  const _fallbackLocale = _ref<FallbackLocale>(
    // prettier-ignore
    __root && _inheritLocale
      ? __root.fallbackLocale.value
      : isFallbackLocale(options.fallbackLocale)
        ? options.fallbackLocale
        : _locale.value
  )

  // locales whose messages the composer has copied, so that `mergeLocaleMessage()` can write into them
  const _copiedLocales = new Set<Locale>()

  const _messages = _ref(
    getLocaleMessages<LocaleMessages<LocaleMessage<Message>>>(
      _locale.value as Locale,
      options,
      _copiedLocales
    )
  )

  // prettier-ignore
  const _datetimeFormats = !__LITE__
    ? _ref<DateTimeFormatsType>(
      isPlainObject(options.datetimeFormats)
        ? copyResources(options.datetimeFormats)
        : { [_locale.value]: {} }
    )
    : /* #__PURE__*/ _ref<DateTimeFormatsType>({})

  // prettier-ignore
  const _numberFormats = !__LITE__
    ? _ref<NumberFormatsType>(
      isPlainObject(options.numberFormats)
        ? copyResources(options.numberFormats)
        : { [_locale.value]: {} }
    )
    : /* #__PURE__*/ _ref<NumberFormatsType>({})

  // warning suppress options
  // a local scope takes the setting of its root when the option is not given
  let _missingWarn = isWarnOption(options.missingWarn)
    ? options.missingWarn
    : (__root?.missingWarn ?? true)

  let _fallbackWarn = isWarnOption(options.fallbackWarn)
    ? options.fallbackWarn
    : (__root?.fallbackWarn ?? true)

  // a local scope takes the setting of its root when the option is not given
  let _fallbackRoot = isBoolean(options.fallbackRoot)
    ? options.fallbackRoot
    : (__root?.fallbackRoot ?? true)

  // configure fall back to root
  let _fallbackFormat = !!options.fallbackFormat

  // runtime missing
  let _missing = isFunction(options.missing) ? options.missing : null
  let _runtimeMissing = isFunction(options.missing)
    ? defineCoreMissingHandler(options.missing)
    : null

  // postTranslation handler
  let _postTranslation = isFunction(options.postTranslation) ? options.postTranslation : null

  // a local scope takes the setting of its root when the option is not given
  let _warnHtmlMessage = isBoolean(options.warnHtmlMessage)
    ? options.warnHtmlMessage
    : (__root?.warnHtmlMessage ?? true)

  // a local scope takes the setting of its root (the global scope, or the parent scope) when the option
  // is not given, for `escapeParameter` of `createI18n()` to protect the local scopes too
  let _escapeParameter =
    options.escapeParameter == null ? !!__root && __root.escapeParameter : !!options.escapeParameter

  // custom linked modifiers
  // the messages of a local scope can also use the ones of its root. for the same name, they use the
  // one of the scope
  // prettier-ignore
  const _modifiers = (isPlainObject(options.modifiers)
    ? __root
      ? assign(create(), __root.modifiers, options.modifiers)
      : options.modifiers
    : __root
      ? __root.modifiers
      : {}) as LinkedModifiers<Message>

  // pluralRules
  let _pluralRules = options.pluralRules || (__root && __root.pluralRules)

  // runtime context

  const getCoreContext = () => {
    const ctxOptions = {
      version: VERSION,
      locale: _locale.value,
      fallbackLocale: _fallbackLocale.value,
      messages: _messages.value,
      modifiers: _modifiers,
      pluralRules: _pluralRules,
      missing: _runtimeMissing === null ? undefined : _runtimeMissing,
      missingWarn: _missingWarn,
      fallbackWarn: _fallbackWarn,
      fallbackFormat: _fallbackFormat,
      unresolving: true,
      postTranslation: _postTranslation === null ? undefined : _postTranslation,
      warnHtmlMessage: _warnHtmlMessage,
      escapeParameter: _escapeParameter,
      messageResolver: options.messageResolver,
      messageCompiler: options.messageCompiler || compile,
      localeFallbacker: options.localeFallbacker,
      __meta: { framework: 'vue' }
    } as CoreOptions<Message>

    if (!__LITE__) {
      // set default message resolver and locale fallbacker for full vue-i18n
      ctxOptions.messageResolver ||= resolveValue
      ctxOptions.localeFallbacker ||= fallbackWithLocaleChain
      ctxOptions.datetimeFormats = _datetimeFormats.value
      ctxOptions.numberFormats = _numberFormats.value
    }

    return createCoreContext<
      Message,
      CoreOptions<Message>,
      LocaleMessages<LocaleMessage<Message>>,
      DateTimeFormatsType,
      NumberFormatsType,
      Locale
    >(ctxOptions)
  }

  // Write through the context's shared resource objects so that watchEffect doesn't track
  // the shallow refs that these writes trigger on the server.
  const _context = getCoreContext()
  updateFallbackLocale(_context, _locale.value, _fallbackLocale.value)

  // the context of the global composer of this i18n instance, where the composers under it
  // resolve linked messages that they do not have. take it over from `__root`, since `__root`
  // can be the composer of a parent component (local and isolated scopes)
  const _globalContext = _isGlobal ? _context : __root[GlobalContextSymbol]

  // track reactivity
  function trackReactivityValues() {
    return !__LITE__
      ? [
          _locale.value,
          _fallbackLocale.value,
          _messages.value,
          _datetimeFormats.value,
          _numberFormats.value
        ]
      : [_locale.value, _fallbackLocale.value, _messages.value]
  }

  // locale
  const locale = computed({
    get: () => _locale.value,
    set: val => {
      _context.locale = val
      _locale.value = val
    }
  })

  function withRootFallbackContext<R>(fn: () => R): R {
    if (!_isGlobal) {
      _context.fallbackContext = _globalContext
    }
    try {
      return fn()
    } finally {
      if (!_isGlobal) {
        _context.fallbackContext = undefined
      }
    }
  }

  // NOTE: `_context.fallbackContext` points at the root context only while a
  // translation runs (see `wrapWithDeps`). Point it there while invalidating too,
  // so that the chain the root cached for this composer's fallbackLocale is dropped.
  function updateFallbackLocaleWithRoot(fallback: FallbackLocale) {
    withRootFallbackContext(() => updateFallbackLocale(_context, _locale.value, fallback))
  }

  // fallbackLocale
  const fallbackLocale = computed({
    get: () => _fallbackLocale.value,
    set: val => {
      // the same reference as `_fallbackLocale` will have, so that `t()` and `te()` share one cache entry
      const fallback = _ref<FallbackLocale>(val).value
      // update the context before the ref, as a sync watcher runs right when the ref changes
      updateFallbackLocaleWithRoot(fallback)
      _context.fallbackLocale = fallback
      _fallbackLocale.value = fallback
    }
  })

  // messages
  const messages = computed<LocaleMessages<LocaleMessage<Message>, Message>>(
    () => _messages.value as unknown as LocaleMessages<LocaleMessage<Message>, Message>
  )

  // availableLocales
  const availableLocales = computed<Locale[]>(prev => {
    const next = Object.keys(_messages.value).sort()
    if (prev?.length === next.length && next.every((locale, i) => locale === prev[i])) {
      return prev
    }
    return next
  })

  // datetimeFormats
  const datetimeFormats = /* #__PURE__*/ computed<DateTimeFormatsType>(() => _datetimeFormats.value)

  // numberFormats
  const numberFormats = /* #__PURE__*/ computed<NumberFormatsType>(() => _numberFormats.value)

  // getPostTranslationHandler
  function getPostTranslationHandler(): PostTranslationHandler<Message> | null {
    return isFunction(_postTranslation) ? _postTranslation : null
  }

  // setPostTranslationHandler
  function setPostTranslationHandler(handler: PostTranslationHandler<Message> | null): void {
    _postTranslation = handler
    _context.postTranslation = handler
  }

  // getMissingHandler
  function getMissingHandler(): MissingHandler | null {
    return _missing
  }

  // setMissingHandler
  function setMissingHandler(handler: MissingHandler | null): void {
    _runtimeMissing = isFunction(handler) ? defineCoreMissingHandler(handler) : null
    _missing = isFunction(handler) ? handler : null
    _context.missing = _runtimeMissing
  }

  function isResolvedTranslateMessage(type: ComposerWarnType, arg: any): boolean {
    return type !== 'translate' || !arg.resolvedMessage
  }

  const wrapWithDeps = <T extends Record<string, any>, U = T>(
    fn: (context: unknown) => unknown,
    argumentParser: () => unknown[],
    warnType: ComposerWarnType,
    fallbackSuccess: (root: Composer<T> & ComposerInternal) => U,
    fallbackFail: (key: unknown) => U,
    successCondition: (val: unknown) => boolean
  ): U => {
    trackReactivityValues() // track reactive dependency
    const ret = withRootFallbackContext(() => fn(_context))
    if (
      (warnType !== 'translate exists' && // for not `te` (e.g `t`)
        isNumber(ret) &&
        ret === NOT_RESOLVED) ||
      (warnType === 'translate exists' && !ret) // for `te`
    ) {
      const [key, arg2, arg3] = argumentParser()
      if (__DEV__ && __root && isString(key) && isResolvedTranslateMessage(warnType, arg2)) {
        // the warning options of the call take the place of the ones of the composer, as in
        // `translate()`. They are in the 2nd of the parsed arguments of `t()`, and in the 3rd of
        // `d()` and `n()`
        const options = ((warnType === 'translate' ? arg2 : arg3) || {}) as {
          missingWarn?: unknown
          fallbackWarn?: unknown
        }
        const missingWarn = isBoolean(options.missingWarn) ? options.missingWarn : _missingWarn
        const fallbackWarn = isBoolean(options.fallbackWarn) ? options.fallbackWarn : _fallbackWarn
        if (
          _fallbackRoot &&
          (isTranslateFallbackWarn(fallbackWarn, key) || isTranslateMissingWarn(missingWarn, key))
        ) {
          warn(
            getWarnMessage(I18nWarnCodes.FALLBACK_TO_ROOT, {
              key,
              type: warnType
            })
          )
        }
        // for vue-devtools timeline event
        if (__DEV__) {
          const { __v_emitter: emitter } = _context as unknown as CoreInternalContext
          if (emitter && _fallbackRoot) {
            emitter.emit('fallback', {
              type: warnType,
              key,
              to: 'global',
              groupId: toDevtoolsGroupId(warnType, key)
            })
          }
        }
      }
      return __root && _fallbackRoot
        ? fallbackSuccess(__root as unknown as Composer<T> & ComposerInternal)
        : fallbackFail(key)
    } else if (successCondition(ret)) {
      return ret as U
    } else {
      /* istanbul ignore next */
      throw createI18nError(I18nErrorCodes.UNEXPECTED_RETURN_TYPE)
    }
  }

  // run a translation of this composer, with the processor of `<i18n-t>` for VNodes
  function translateWith(context: unknown, vnode: boolean, args: unknown[]): unknown {
    if (!vnode) {
      return Reflect.apply(translate, null, [context, ...args])
    }
    const _context = context as CoreContext<VNode, LocaleMessages<LocaleMessage<Message>>>
    try {
      _context.processor = processor
      return Reflect.apply(translate, null, [_context, ...args])
    } finally {
      _context.processor = null
    }
  }

  // the message of `key` in this composer, or in its roots when this one does not have it, without
  // the default message and the key of `fallbackFormat`: `NOT_RESOLVED` when none of them has it
  function resolveTranslate(key: unknown, options: TranslateOptions, vnode = false): unknown {
    return wrapWithDeps<{}, unknown>(
      context => translateWith(context, vnode, [key, {}, assign({}, options, { default: false })]),
      () => [key, options],
      'translate',
      root => (root as unknown as ComposerInternal)[ResolveTranslateSymbol](key, options, vnode),
      () => NOT_RESOLVED,
      val => (vnode ? isArray(val) : isString(val))
    )
  }

  // the options of a translation in the roots: they escape the parameters too when this composer does,
  // as it does for its own messages and its default message
  function withEscapeParameter(options: TranslateOptions): TranslateOptions {
    return _escapeParameter && !isBoolean(options.escapeParameter)
      ? assign({}, options, { escapeParameter: true })
      : options
  }

  // in a local scope, the messages of this composer and of its roots come before the default message
  // (and the key of `fallbackFormat`), which this composer uses only when none of them has the message.
  // `NOT_RESOLVED` when the call uses no default message, for `t()` and `<i18n-t>` to translate as usual
  function translateRootsFirst(args: unknown[], vnode: boolean): unknown {
    if (!__root || !_fallbackRoot) {
      return NOT_RESOLVED
    }
    // a default message comes in the 2nd or 3rd argument: a cheap check first, for the calls without it
    // not to parse the arguments twice
    const [, arg2, arg3] = args
    if (
      !_fallbackFormat &&
      !isString(arg2) &&
      !isString(arg3) &&
      !(isPlainObject(arg3) && (arg3 as TranslateOptions).default != null)
    ) {
      return NOT_RESOLVED
    }
    const [key, options] = parseTranslateArgs(...args)
    const useDefault =
      isString(options.default) ||
      options.default === true ||
      (options.default !== false && _fallbackFormat)
    if (!useDefault || options.resolvedMessage) {
      return NOT_RESOLVED
    }
    const ret = resolveTranslate(key, withEscapeParameter(options), vnode)
    if (ret !== NOT_RESOLVED) {
      return ret
    }
    // the missing handler has already been called for `key` in the locales, and the warnings shown:
    // skip only those calls, not the ones for other keys in the meantime, such as a translation in
    // `postTranslation`
    const missing = _context.missing
    const skipKey: typeof missing = missing
      ? (context, locale, path, ...rest) =>
          path === key ? undefined : missing(context, locale, path, ...rest)
      : null
    _context.missing = skipKey
    try {
      return withRootFallbackContext(() =>
        translateWith(_context, vnode, [
          key,
          {},
          assign({}, options, { missingWarn: false, fallbackWarn: false })
        ])
      )
    } finally {
      // keep a missing handler that is set in the meantime (`setMissingHandler()`)
      if (_context.missing === skipKey) {
        _context.missing = missing
      }
    }
  }

  // t
  function t(...args: unknown[]): string {
    const ret = translateRootsFirst(args, false)
    if (ret !== NOT_RESOLVED) {
      return ret as string
    }
    return wrapWithDeps<{}, string>(
      context => Reflect.apply(translate, null, [context, ...args]) as string,
      () => parseTranslateArgs(...args),
      'translate',
      root => {
        if (!_escapeParameter) {
          return Reflect.apply(root.t, root, [...args])
        }
        const [key, options] = parseTranslateArgs(...args)
        return Reflect.apply(root.t, root, [key, {}, withEscapeParameter(options)])
      },
      key => key as string,
      val => isString(val)
    )
  }

  // rt
  function rt(...args: unknown[]): string {
    const [arg1, arg2, arg3] = args
    if (arg3 && !isObject(arg3)) {
      throw createI18nError(I18nErrorCodes.INVALID_ARGUMENT)
    }
    return t(arg1, arg2, assign({ resolvedMessage: true }, arg3 || {}))
  }

  // d
  function d(...args: unknown[]): string | Intl.DateTimeFormatPart[] {
    return wrapWithDeps<{}, string | Intl.DateTimeFormatPart[]>(
      context => Reflect.apply(datetime, null, [context, ...args]),
      () => parseDateTimeArgs(...args),
      'datetime format',
      root => Reflect.apply(root.d, root, [...args]),
      () => MISSING_RESOLVE_VALUE,
      val => isString(val) || isArray(val)
    )
  }

  // n
  function n(...args: unknown[]): string | Intl.NumberFormatPart[] {
    return wrapWithDeps<{}, string | Intl.NumberFormatPart[]>(
      context => Reflect.apply(number, null, [context, ...args]),
      () => parseNumberArgs(...args),
      'number format',
      root => Reflect.apply(root.n, root, [...args]),
      () => MISSING_RESOLVE_VALUE,
      val => isString(val) || isArray(val)
    )
  }

  // for custom processor
  function normalize(values: MessageType<string | VNode>[]): MessageType<VNode>[] {
    return values.map(val =>
      isString(val) || isNumber(val) || isBoolean(val) ? createTextNode(String(val)) : val
    )
  }
  const interpolate = (val: unknown): MessageType<VNode> =>
    (__LITE__ ? val : interpolateSlot(val)) as VNode
  const processor = {
    normalize,
    interpolate,
    type: 'vnode'
  } as MessageProcessor<VNode>

  // translateVNode, using for `i18n-t` component
  function translateVNode(...args: unknown[]): VNodeArrayChildren {
    const ret = translateRootsFirst(args, true)
    if (ret !== NOT_RESOLVED) {
      return ret as VNodeArrayChildren
    }
    return wrapWithDeps<VNode, VNodeArrayChildren>(
      context => {
        let ret: unknown
        const _context = context as CoreContext<VNode, LocaleMessages<LocaleMessage<Message>>>
        try {
          _context.processor = processor
          ret = Reflect.apply(translate, null, [_context, ...args])
        } finally {
          _context.processor = null
        }
        return ret
      },
      () => parseTranslateArgs(...args),
      'translate',

      root => root[TranslateVNodeSymbol](...args),
      key => [createTextNode(key as string)],
      val => isArray(val)
    )
  }

  // resolve the value of `key` in the locale messages of `locale`, in the same way as `t()`
  function resolveLocaleMessageValue(locale: Locale, key: Path): unknown {
    const message = getLocaleMessage(locale)
    const value = _context.messageResolver(message, key)
    // if null, resolve with object key path (for flat keys containing dots), from own properties only
    return value === null ? getOwn(message, key) : value
  }

  // te
  function te(key: Path, locale?: Locale): boolean {
    return wrapWithDeps<{}, boolean>(
      () => {
        if (!key) {
          return false
        }
        const targetLocale = isString(locale) ? locale : _locale.value
        // When locale is explicitly specified, check only that locale (no fallback chain)
        // When locale is not specified, check the locale chain, as `t()` does
        const locales = isString(locale)
          ? [targetLocale]
          : _context.localeFallbacker(_context, _fallbackLocale.value, targetLocale)
        for (let i = 0; i < locales.length; i++) {
          if (isMessageFormat(resolveLocaleMessageValue(locales[i], key))) {
            return true
          }
        }
        return false
      },
      () => [key],
      'translate exists',
      root => {
        return Reflect.apply(root.te, root, [key, locale])
      },
      NOOP_RETURN_FALSE,
      val => isBoolean(val)
    )
  }

  function resolveMessages(key: Path): LocaleMessageValue<Message> | null {
    let messages: LocaleMessageValue<Message> | null = null
    // the same locale chain as `t()`
    const locales = _context.localeFallbacker(_context, _fallbackLocale.value, _locale.value)
    for (let i = 0; i < locales.length; i++) {
      let messageValue = resolveLocaleMessageValue(locales[i], key)
      // an object whose messages are kept flat, as there is a message on its path
      if (flatJson && (messageValue == null || isEmptyObject(messageValue))) {
        messageValue = getFlatMessages(getLocaleMessage(locales[i]), key) ?? messageValue
      }
      if (messageValue != null) {
        messages = messageValue as LocaleMessageValue<Message>
        break
      }
    }
    return messages
  }

  // tm
  function tm(key: Path): LocaleMessageValue<Message> | {} {
    const messages = resolveMessages(key)
    // prettier-ignore
    return messages != null
      ? messages
      : __root && _fallbackRoot
        ? __root.tm(key) as LocaleMessageValue<Message> || {}
        : {}
  }

  // getLocaleMessage
  function getLocaleMessage(locale: Locale): LocaleMessage<Message> {
    return (getOwn(_messages.value, locale) || {}) as LocaleMessage<Message>
  }

  // setLocaleMessage
  function setLocaleMessage(locale: Locale, message: LocaleMessage<Message>) {
    if (isUnsafeLocale(locale)) {
      return
    }
    // for the HMR hook: a module keeps the old export of a locale resource after a hot update
    if (__DEV__ && inBrowser) {
      message = resolveLocaleMessage(message, locale)
    }
    if (flatJson && isPlainObject(message)) {
      // `convertFlatJson()` uses the objects of its source, so pass a copy of the caller's object
      message = convertFlatJson(copyMerge(message)) as LocaleMessage<Message>
      _copiedLocales.add(locale)
    } else {
      // keep the caller's object, and copy it before `mergeLocaleMessage()` writes into it
      _copiedLocales.delete(locale)
    }
    _context.messages[locale] = message
    if (!inBrowser) {
      triggerRef(_messages)
    }
  }

  // mergeLocaleMessage
  function mergeLocaleMessage(locale: Locale, message: LocaleMessageDictionary<Message>): void {
    if (isUnsafeLocale(locale)) {
      return
    }
    // for the HMR hook: a module keeps the old export of a locale resource after a hot update
    if (__DEV__ && inBrowser) {
      message = resolveLocaleMessage(message, locale)
    }
    const target = getOwn(_context.messages, locale)
    if (target != null && _copiedLocales.has(locale)) {
      if (flatJson) {
        // `mergeFlatJson()` uses the objects of its source, so pass a copy of the caller's object
        mergeFlatJson(copyMerge(message), target)
      } else {
        deepCopy(message, target)
      }
      if (__DEV__ && inBrowser) {
        recordLocaleCopy(target, message)
      }
    } else {
      // copy the locale before the first write, so that the object from the application is kept as is
      const merged = flatJson ? copyMerge(toRaw(target)) : copyMerge(toRaw(target), message)
      if (flatJson) {
        mergeFlatJson(copyMerge(message), merged)
        if (__DEV__ && inBrowser) {
          recordLocaleCopy(merged, message)
        }
      }
      // mark the copy before assignment, as a sync watcher can replace it with setLocaleMessage()
      _copiedLocales.add(locale)
      _context.messages[locale] = merged
    }
    if (!inBrowser) {
      triggerRef(_messages)
    }
  }

  // getDateTimeFormat
  function getDateTimeFormat(locale: Locale): DateTimeFormat {
    return getOwn(_datetimeFormats.value, locale) || {}
  }

  // setDateTimeFormat
  function setDateTimeFormat(locale: Locale, format: DateTimeFormat): void {
    if (isUnsafeLocale(locale)) {
      return
    }
    // clear the cached formatters before assignment, as a sync watcher can use the new format
    clearDateTimeFormat(_context, locale, format)
    _context.datetimeFormats[locale] = format
    if (!inBrowser) {
      triggerRef(_datetimeFormats)
    }
  }

  // mergeDateTimeFormat
  function mergeDateTimeFormat(locale: Locale, format: DateTimeFormat): void {
    if (isUnsafeLocale(locale)) {
      return
    }
    // merge into a new object, so that the object from the application is kept as is
    const merged = assign({}, toRaw(getOwn(_context.datetimeFormats, locale)), format)
    clearDateTimeFormat(_context, locale, format)
    _context.datetimeFormats[locale] = merged
    if (!inBrowser) {
      triggerRef(_datetimeFormats)
    }
  }

  // getNumberFormat
  function getNumberFormat(locale: Locale): NumberFormat {
    return getOwn(_numberFormats.value, locale) || {}
  }

  // setNumberFormat
  function setNumberFormat(locale: Locale, format: NumberFormat): void {
    if (isUnsafeLocale(locale)) {
      return
    }
    // clear the cached formatters before assignment, as a sync watcher can use the new format
    clearNumberFormat(_context, locale, format)
    _context.numberFormats[locale] = format
    if (!inBrowser) {
      triggerRef(_numberFormats)
    }
  }

  // mergeNumberFormat
  function mergeNumberFormat(locale: Locale, format: NumberFormat): void {
    if (isUnsafeLocale(locale)) {
      return
    }
    // merge into a new object, so that the object from the application is kept as is
    const merged = assign({}, toRaw(getOwn(_context.numberFormats, locale)), format)
    clearNumberFormat(_context, locale, format)
    _context.numberFormats[locale] = merged
    if (!inBrowser) {
      triggerRef(_numberFormats)
    }
  }

  // for debug
  composerID++

  // invalidate the locale chain cache when `fallbackLocale` is mutated in place.
  // `flush: 'sync'` so that a `t()` called right after the mutation sees the new chain.
  // NOTE: only effective in the browser, where `_fallbackLocale` is deeply reactive.
  watch(_fallbackLocale, () => updateFallbackLocaleWithRoot(_fallbackLocale.value), {
    deep: true,
    flush: 'sync'
  })

  // watch root locale & fallbackLocale
  if (__root && inBrowser) {
    watch(__root.locale, (val: Locale) => {
      if (_inheritLocale) {
        locale.value = val
      }
    })
    watch(__root.fallbackLocale, (val: FallbackLocale) => {
      if (_inheritLocale) {
        fallbackLocale.value = val
      }
    })
  }

  // define basic composition API!
  const composer = {
    [CoreContextSymbol]: _context,
    [GlobalContextSymbol]: _globalContext,
    [ResolveTranslateSymbol]: resolveTranslate,
    id: composerID,
    locale,
    fallbackLocale,
    get inheritLocale(): boolean {
      return _inheritLocale
    },
    set inheritLocale(val: boolean) {
      _inheritLocale = val
      if (val && __root) {
        locale.value = __root.locale.value as Locale
        fallbackLocale.value = __root.fallbackLocale.value
      }
    },
    availableLocales,
    messages,
    get modifiers(): LinkedModifiers<Message> {
      return _modifiers
    },
    get pluralRules(): PluralizationRules {
      return _pluralRules || {}
    },
    get isGlobal(): boolean {
      return _isGlobal
    },
    get missingWarn(): boolean | RegExp {
      return _missingWarn
    },
    set missingWarn(val: boolean | RegExp) {
      _missingWarn = val
      _context.missingWarn = _missingWarn
    },
    get fallbackWarn(): boolean | RegExp {
      return _fallbackWarn
    },
    set fallbackWarn(val: boolean | RegExp) {
      _fallbackWarn = val
      _context.fallbackWarn = _fallbackWarn
    },
    get fallbackRoot(): boolean {
      return _fallbackRoot
    },
    set fallbackRoot(val: boolean) {
      _fallbackRoot = val
    },
    get fallbackFormat(): boolean {
      return _fallbackFormat
    },
    set fallbackFormat(val: boolean) {
      _fallbackFormat = val
      _context.fallbackFormat = _fallbackFormat
    },
    get warnHtmlMessage(): boolean {
      return _warnHtmlMessage
    },
    set warnHtmlMessage(val: boolean) {
      _warnHtmlMessage = val
      _context.warnHtmlMessage = val
    },
    get escapeParameter(): boolean {
      return _escapeParameter
    },
    set escapeParameter(val: boolean) {
      _escapeParameter = val
      _context.escapeParameter = val
    },
    t,
    getLocaleMessage,
    setLocaleMessage,
    mergeLocaleMessage,
    getPostTranslationHandler,
    setPostTranslationHandler,
    getMissingHandler,
    setMissingHandler
  } as ComposerInternalInstance

  if (!__LITE__) {
    ;(
      composer as ComposerInternalInstance & {
        datetimeFormats: typeof datetimeFormats
      }
    ).datetimeFormats = datetimeFormats
    ;(
      composer as ComposerInternalInstance & {
        numberFormats: typeof numberFormats
      }
    ).numberFormats = numberFormats
    composer.rt = rt
    composer.te = te
    composer.tm = tm as ComposerInternalInstance['tm']
    composer.d = d as ComposerInternalInstance['d']
    composer.n = n as ComposerInternalInstance['n']
    composer.getDateTimeFormat = getDateTimeFormat as ComposerInternalInstance['getDateTimeFormat']
    composer.setDateTimeFormat = setDateTimeFormat as ComposerInternalInstance['setDateTimeFormat']
    composer.mergeDateTimeFormat =
      mergeDateTimeFormat as ComposerInternalInstance['mergeDateTimeFormat']
    composer.getNumberFormat = getNumberFormat as ComposerInternalInstance['getNumberFormat']
    composer.setNumberFormat = setNumberFormat as ComposerInternalInstance['setNumberFormat']
    composer.mergeNumberFormat = mergeNumberFormat as ComposerInternalInstance['mergeNumberFormat']
    composer[TranslateVNodeSymbol] = translateVNode
  }
  // for vue-devtools timeline event
  if (__DEV__) {
    composer[EnableEmitter] = (emitter: VueDevToolsEmitter): void => {
      ;(_context as unknown as CoreInternalContext).__v_emitter = emitter
    }
    composer[DisableEmitter] = (): void => {
      ;(_context as unknown as CoreInternalContext).__v_emitter = undefined
    }
  }

  // register to the HMR hook of locale messages, until the scope that creates the composer is disposed
  if (__DEV__ && inBrowser) {
    const unregister = registerHmrComposer(composer)
    if (unregister && getCurrentScope()) {
      onScopeDispose(unregister)
    }
  }

  return composer
}
