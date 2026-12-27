import { CompileErrorCodes, createCompileError } from '../src/errors'

describe('createCompileError', () => {
  test('text of the code', () => {
    const error = createCompileError(
      CompileErrorCodes.INVALID_TOKEN_IN_PLACEHOLDER,
      null,
      { args: ['.'] }
    )
    expect(error).toBeInstanceOf(SyntaxError)
    expect(error.code).toBe(CompileErrorCodes.INVALID_TOKEN_IN_PLACEHOLDER)
    expect(error.message).toBe(`Invalid token in placeholder: '.'`)
  })

  test('texts of the caller', () => {
    const error = createCompileError(100, null, {
      messages: { 100: 'Hello {0}' },
      args: ['world']
    })
    expect(error.message).toBe('Hello world')
  })

  test('code without a text', () => {
    expect(createCompileError(100, null).message).toBe('100')
    expect(createCompileError(100, null, { messages: {} }).message).toBe('100')
  })
})
