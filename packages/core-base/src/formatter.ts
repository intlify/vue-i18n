import {
  getOwn,
  isEmptyObject,
  isPlainObject,
  isString,
  toDevtoolsGroupId
} from '@intlify/shared'
import { handleMissing, isTranslateFallbackWarn } from './context'
import { CoreWarnCodes, getWarnMessage } from './warnings'

import type { CoreContext, CoreInternalContext } from './context'
import type { CoreMissingType, FallbackLocale, Locale } from './runtime'

type FormatType = Extract<CoreMissingType, 'datetime format' | 'number format'>

export type FormatResources<Format> = Record<string, Record<string, Format>>

/**
 * The cached formatters by the locale, the name of the format, and the
 * overrides
 *
 * @remarks
 * These are not joined into one string, because a locale and a name can be any
 * string
 */
export type FormatterCache<Formatter> = Map<
  Locale,
  Map<string, Map<string, Formatter>>
>

export function resolveFormatLocale<Format, Message = string>(
  context: CoreContext<Message>,
  key: string,
  locale: Locale,
  formats: FormatResources<Format>,
  missingWarn: boolean | RegExp,
  fallbackWarn: boolean | RegExp,
  type: FormatType
): Locale | null {
  const { fallbackLocale, localeFallbacker, onWarn } = context
  const locales = localeFallbacker(
    context as any, // eslint-disable-line @typescript-eslint/no-explicit-any
    fallbackLocale as FallbackLocale,
    locale
  )
  let from = locale

  for (let i = 0; i < locales.length; i++) {
    const targetLocale = locales[i]
    if (
      __DEV__ &&
      locale !== targetLocale &&
      isTranslateFallbackWarn(fallbackWarn, key)
    ) {
      onWarn(
        getWarnMessage(
          type === 'datetime format'
            ? CoreWarnCodes.FALLBACK_TO_DATE_FORMAT
            : CoreWarnCodes.FALLBACK_TO_NUMBER_FORMAT,
          {
            key,
            target: targetLocale
          }
        )
      )
    }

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

    // read only own properties, so that a locale such as `constructor` does not
    // read a built-in object
    const format = getOwn(getOwn(formats, targetLocale) || {}, key)
    if (isPlainObject(format) && isString(targetLocale)) {
      return targetLocale
    }

    handleMissing(context, key, targetLocale, missingWarn, type)
    from = targetLocale
  }

  return null
}

/**
 * Get the formatter of a format with the overrides from the cache, or create it
 */
export function getCachedFormatter<Formatter>(
  formatters: FormatterCache<Formatter>,
  locale: Locale,
  key: string,
  overrides: unknown,
  create: () => Formatter
): Formatter {
  const id = getOverridesKey(overrides)
  let formatter = formatters.get(locale)?.get(key)?.get(id)
  if (!formatter) {
    formatter = create()
    // read the cache again, because `create()` can run code of the app that
    // clears it
    const formats =
      formatters.get(locale) || new Map<string, Map<string, Formatter>>()
    const cached = formats.get(key) || new Map<string, Formatter>()
    formatters.set(locale, formats.set(key, cached.set(id, formatter)))
  }
  return formatter
}

function getOverridesKey(overrides: unknown): string {
  let id = ''
  if (isPlainObject(overrides) && !isEmptyObject(overrides)) {
    id = JSON.stringify(overrides)
    // an option of `undefined` overrides the format too, but `JSON.stringify`
    // drops it
    for (const name of Object.keys(overrides)) {
      if ((overrides as Record<string, unknown>)[name] === undefined) {
        id += `,${JSON.stringify(name)}`
      }
    }
  }
  return id
}

export function clearFormatCache<Formatter>(
  formatters: FormatterCache<Formatter>,
  locale: Locale,
  format: Record<string, unknown>
): void {
  const formats = formatters.get(locale)
  if (formats) {
    for (const key in format) {
      formats.delete(key)
    }
  }
}

export function parseFormatArgs<Options extends { key?: string }, Overrides>(
  args: unknown[],
  options: Options,
  initialOverrides: Overrides,
  optionsKeys: readonly string[]
): Overrides {
  const [, arg2, arg3, arg4] = args
  let overrides = initialOverrides

  if (isString(arg2)) {
    options.key = arg2
  } else if (isPlainObject(arg2)) {
    Object.keys(arg2).forEach(key => {
      if (optionsKeys.includes(key)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(overrides as any)[key] = (arg2 as any)[key]
      } else {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(options as any)[key] = (arg2 as any)[key]
      }
    })
  }

  if (isString(arg3)) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(options as any).locale = arg3
  } else if (isPlainObject(arg3)) {
    overrides = arg3 as unknown as Overrides
  }

  if (isPlainObject(arg4)) {
    overrides = arg4 as unknown as Overrides
  }

  return overrides
}
