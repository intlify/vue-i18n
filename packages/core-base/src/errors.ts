import {
  COMPILE_ERROR_CODES_EXTEND_POINT,
  createCompileError
} from '@intlify/message-compiler'
import { assign, hasOwn } from '@intlify/shared'

import type {
  CompileError,
  CompileErrorOptions
} from '@intlify/message-compiler'
import type { BaseError } from '@intlify/shared'
import type { Locale } from './runtime'

export interface CoreError extends BaseError {}

export const CoreErrorCodes = {
  INVALID_ARGUMENT: COMPILE_ERROR_CODES_EXTEND_POINT, // 17
  INVALID_DATE_ARGUMENT: 18,
  INVALID_ISO_DATE_ARGUMENT: 19,
  NOT_SUPPORT_NON_STRING_MESSAGE: 20,
  NOT_SUPPORT_LOCALE_PROMISE_VALUE: 21,
  NOT_SUPPORT_LOCALE_ASYNC_FUNCTION: 22,
  NOT_SUPPORT_LOCALE_TYPE: 23
} as const

export const CORE_ERROR_CODES_EXTEND_POINT = 24

export type CoreErrorCodes =
  (typeof CoreErrorCodes)[keyof typeof CoreErrorCodes]

// `docs/guide/extra/errors.md`, which has an anchor for each code of each major
// version
const ERROR_REFERENCE = 'https://vue-i18n.intlify.dev/guide/extra/errors#v11-'

/**
 * In production, the message of an error is only its code. Create the error
 * again, with a link to the page that explains the code, and with the locale and
 * the key of the message that cannot be compiled.
 *
 * The message of the original error is not changed, since Chrome writes it into
 * `stack` when the error is created. The errors of a custom message compiler
 * stay as they are: only `createCompileError` creates a plain `SyntaxError`
 * that has `domain`, and the code as its message.
 *
 * The standalone production builds for browsers throw only the codes (see
 * `scripts/rolldown.ts`), so they do not have the link.
 */
export function describeError(
  error: CompileError,
  locale?: Locale,
  key?: string | null
): CompileError {
  if (
    !__DEV__ &&
    (__ESM_BUNDLER__ || __NODE_JS__) &&
    error.constructor === SyntaxError &&
    hasOwn(error, 'domain') &&
    error.message === String(error.code)
  ) {
    let message = ERROR_REFERENCE + error.code
    if (locale) {
      message += key == null ? ` (${locale})` : ` (${locale}: ${key})`
    }
    return assign(new SyntaxError(message), error)
  }
  return error
}

/**
 * @param options - The texts and the arguments for the codes that core-base
 * does not have
 */
export function createCoreError(
  code: number,
  options?: CompileErrorOptions
): CoreError {
  return describeError(
    createCompileError(
      code,
      null,
      __DEV__ ? options || { messages: errorMessages } : undefined
    )
  )
}

/** @internal */
export const errorMessages: { [code: number]: string } = {
  [CoreErrorCodes.INVALID_ARGUMENT]: 'Invalid arguments',
  [CoreErrorCodes.INVALID_DATE_ARGUMENT]:
    'The date provided is an invalid Date object.' +
    'Make sure your Date represents a valid date.',
  [CoreErrorCodes.INVALID_ISO_DATE_ARGUMENT]:
    'The argument provided is not a valid ISO date string',
  [CoreErrorCodes.NOT_SUPPORT_NON_STRING_MESSAGE]:
    'Not support non-string message',
  [CoreErrorCodes.NOT_SUPPORT_LOCALE_PROMISE_VALUE]:
    'cannot support promise value',
  [CoreErrorCodes.NOT_SUPPORT_LOCALE_ASYNC_FUNCTION]:
    'cannot support async function',
  [CoreErrorCodes.NOT_SUPPORT_LOCALE_TYPE]: 'cannot support locale type'
}
