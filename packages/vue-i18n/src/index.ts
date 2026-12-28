/**
 * Vue I18n General APIs
 *
 * This is providing APIs for internationalization functionalities.
 *
 * @module general
 */

import { initDev, initFeatureFlags } from '@intlify/vue-i18n-core'

if (__ESM_BUNDLER__ && !__TEST__) {
  initFeatureFlags()
}

export type {
  CompileError,
  DateTimeOptions,
  FallbackLocale,
  GeneratedTypeConfig,
  DateTimeFormat as IntlDateTimeFormat,
  DateTimeFormats as IntlDateTimeFormats,
  FormatMatcher as IntlFormatMatcher,
  LocaleMatcher as IntlLocaleMatcher,
  NumberFormat as IntlNumberFormat,
  NumberFormats as IntlNumberFormats,
  LinkedModifiers,
  Locale,
  LocaleMessageDictionary,
  LocaleMessages,
  LocaleMessageType,
  LocaleMessageValue,
  MessageCompiler,
  MessageCompilerContext,
  MessageContext,
  MessageFunction,
  MessageFunctions,
  MessageResolver,
  NamedValue,
  NumberOptions,
  Path,
  PathValue,
  PluralizationRule,
  PostTranslationHandler,
  RemovedIndexResources,
  TranslateOptions
} from '@intlify/core-base'
export {
  createI18n,
  DatetimeFormat,
  I18nD,
  I18nInjectionKey,
  I18nN,
  I18nT,
  NumberFormat,
  Translation,
  useI18n,
  VERSION
} from '@intlify/vue-i18n-core'
export type {
  BaseFormatProps,
  ComponentI18nScope,
  Composer,
  ComposerAdditionalOptions,
  ComposerCustom,
  ComposerDateTimeFormatting,
  ComposerExtender,
  ComposerNumberFormatting,
  ComposerOptions,
  ComposerResolveLocaleMessageTranslation,
  ComposerTranslation,
  CustomBlock,
  CustomBlocks,
  DatetimeFormatProps,
  DefaultDateTimeFormatSchema,
  DefaultLocaleMessageSchema,
  DefaultNumberFormatSchema,
  DefineDateTimeFormat,
  DefineLocaleMessage,
  DefineNumberFormat,
  Disposer,
  ExportedGlobalComposer,
  FormattableProps,
  I18n,
  I18nAdditionalOptions,
  I18nOptions,
  I18nPluginOptions,
  I18nScope,
  MissingHandler,
  NumberFormatProps,
  TranslationProps,
  UseI18nOptions,
  VueI18nInstance,
  VueMessageType
} from '@intlify/vue-i18n-core'

export type {
  IsEmptyObject,
  IsNever,
  IsPart,
  JsonPaths,
  PickupFormatPathKeys,
  PickupKeys,
  PickupPaths
} from '@intlify/core-base'

if (__DEV__) {
  initDev()
}
