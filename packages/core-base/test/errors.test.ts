import {
  CORE_ERROR_CODES_EXTEND_POINT,
  CoreErrorCodes,
  createCoreError
} from '../src/errors'

test('CoreErrorCodes', () => {
  expect(CORE_ERROR_CODES_EXTEND_POINT).toBe(24)
})

test('createCoreError', () => {
  expect(() => {
    throw createCoreError(CoreErrorCodes.INVALID_ARGUMENT)
  }).toThrow('Invalid arguments')

  // the texts of the caller, such as `createI18nError()` of vue-i18n-core
  expect(() => {
    throw createCoreError(100, {
      messages: { 100: 'Hello {0}' },
      args: ['world']
    })
  }).toThrow('Hello world')
})
