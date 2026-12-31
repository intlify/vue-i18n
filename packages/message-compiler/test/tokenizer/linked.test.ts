import { CompileErrorCodes, errorMessages } from '../../src/errors'
import {
  createTokenizer,
  TokenTypes,
  ERROR_DOMAIN,
  parse
} from '../../src/tokenizer'

import type { TokenizeOptions } from '../../src/options'
import type { CompileError } from '../../src/errors'

test('linked key', () => {
  const tokenizer = createTokenizer('hi @:name !')
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: 'hi ',
    loc: {
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 4, offset: 3 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedAlias,
    value: '@',
    loc: {
      start: { line: 1, column: 4, offset: 3 },
      end: { line: 1, column: 5, offset: 4 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDelimiter,
    value: ':',
    loc: {
      start: { line: 1, column: 5, offset: 4 },
      end: { line: 1, column: 6, offset: 5 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedKey,
    value: 'name',
    loc: {
      start: { line: 1, column: 6, offset: 5 },
      end: { line: 1, column: 10, offset: 9 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: ' !',
    loc: {
      start: { line: 1, column: 10, offset: 9 },
      end: { line: 1, column: 12, offset: 11 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.EOF,
    loc: {
      start: { line: 1, column: 12, offset: 11 },
      end: { line: 1, column: 12, offset: 11 }
    }
  })
})

test('linked key with literal', () => {
  const tokenizer = createTokenizer(`hi @:{'hello world'} !`)
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: 'hi ',
    loc: {
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 4, offset: 3 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedAlias,
    value: '@',
    loc: {
      start: { line: 1, column: 4, offset: 3 },
      end: { line: 1, column: 5, offset: 4 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDelimiter,
    value: ':',
    loc: {
      start: { line: 1, column: 5, offset: 4 },
      end: { line: 1, column: 6, offset: 5 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.BraceLeft,
    value: '{',
    loc: {
      start: { line: 1, column: 6, offset: 5 },
      end: { line: 1, column: 7, offset: 6 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Literal,
    value: 'hello world',
    loc: {
      start: { line: 1, column: 7, offset: 6 },
      end: { line: 1, column: 20, offset: 19 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.BraceRight,
    value: '}',
    loc: {
      start: { line: 1, column: 20, offset: 19 },
      end: { line: 1, column: 21, offset: 20 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: ' !',
    loc: {
      start: { line: 1, column: 21, offset: 20 },
      end: { line: 1, column: 23, offset: 22 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.EOF,
    loc: {
      start: { line: 1, column: 23, offset: 22 },
      end: { line: 1, column: 23, offset: 22 }
    }
  })
})

test('linked refer with name', () => {
  const tokenizer = createTokenizer('hi @:{name}\n !')
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: 'hi ',
    loc: {
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 4, offset: 3 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedAlias,
    value: '@',
    loc: {
      start: { line: 1, column: 4, offset: 3 },
      end: { line: 1, column: 5, offset: 4 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDelimiter,
    value: ':',
    loc: {
      start: { line: 1, column: 5, offset: 4 },
      end: { line: 1, column: 6, offset: 5 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.BraceLeft,
    value: '{',
    loc: {
      start: { line: 1, column: 6, offset: 5 },
      end: { line: 1, column: 7, offset: 6 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Named,
    value: 'name',
    loc: {
      start: { line: 1, column: 7, offset: 6 },
      end: { line: 1, column: 11, offset: 10 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.BraceRight,
    value: '}',
    loc: {
      start: { line: 1, column: 11, offset: 10 },
      end: { line: 1, column: 12, offset: 11 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: '\n !',
    loc: {
      start: { line: 1, column: 12, offset: 11 },
      end: { line: 2, column: 3, offset: 14 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.EOF,
    loc: {
      start: { line: 2, column: 3, offset: 14 },
      end: { line: 2, column: 3, offset: 14 }
    }
  })
})

test('linked modifier', () => {
  const tokenizer = createTokenizer('hi @.upper:name !')
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: 'hi ',
    loc: {
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 4, offset: 3 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedAlias,
    value: '@',
    loc: {
      start: { line: 1, column: 4, offset: 3 },
      end: { line: 1, column: 5, offset: 4 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDot,
    value: '.',
    loc: {
      start: { line: 1, column: 5, offset: 4 },
      end: { line: 1, column: 6, offset: 5 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedModifier,
    value: 'upper',
    loc: {
      start: { line: 1, column: 6, offset: 5 },
      end: { line: 1, column: 11, offset: 10 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDelimiter,
    value: ':',
    loc: {
      start: { line: 1, column: 11, offset: 10 },
      end: { line: 1, column: 12, offset: 11 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedKey,
    value: 'name',
    loc: {
      start: { line: 1, column: 12, offset: 11 },
      end: { line: 1, column: 16, offset: 15 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: ' !',
    loc: {
      start: { line: 1, column: 16, offset: 15 },
      end: { line: 1, column: 18, offset: 17 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.EOF,
    loc: {
      start: { line: 1, column: 18, offset: 17 },
      end: { line: 1, column: 18, offset: 17 }
    }
  })
})

test('underscore in modifier and refer', () => {
  const tokenizer = createTokenizer('hi @._upper:{_name} !')
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: 'hi ',
    loc: {
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 4, offset: 3 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedAlias,
    value: '@',
    loc: {
      start: { line: 1, column: 4, offset: 3 },
      end: { line: 1, column: 5, offset: 4 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDot,
    value: '.',
    loc: {
      start: { line: 1, column: 5, offset: 4 },
      end: { line: 1, column: 6, offset: 5 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedModifier,
    value: '_upper',
    loc: {
      start: { line: 1, column: 6, offset: 5 },
      end: { line: 1, column: 12, offset: 11 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDelimiter,
    value: ':',
    loc: {
      start: { line: 1, column: 12, offset: 11 },
      end: { line: 1, column: 13, offset: 12 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.BraceLeft,
    value: '{',
    loc: {
      start: { line: 1, column: 13, offset: 12 },
      end: { line: 1, column: 14, offset: 13 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Named,
    value: '_name',
    loc: {
      start: { line: 1, column: 14, offset: 13 },
      end: { line: 1, column: 19, offset: 18 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.BraceRight,
    value: '}',
    loc: {
      start: { line: 1, column: 19, offset: 18 },
      end: { line: 1, column: 20, offset: 19 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: ' !',
    loc: {
      start: { line: 1, column: 20, offset: 19 },
      end: { line: 1, column: 22, offset: 21 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.EOF,
    loc: {
      start: { line: 1, column: 22, offset: 21 },
      end: { line: 1, column: 22, offset: 21 }
    }
  })
})

test('dot in refer key', () => {
  const tokenizer = createTokenizer('hi @:foo.bar')
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: 'hi ',
    loc: {
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 4, offset: 3 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedAlias,
    value: '@',
    loc: {
      start: { line: 1, column: 4, offset: 3 },
      end: { line: 1, column: 5, offset: 4 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDelimiter,
    value: ':',
    loc: {
      start: { line: 1, column: 5, offset: 4 },
      end: { line: 1, column: 6, offset: 5 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedKey,
    value: 'foo.bar',
    loc: {
      start: { line: 1, column: 6, offset: 5 },
      end: { line: 1, column: 13, offset: 12 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.EOF,
    loc: {
      start: { line: 1, column: 13, offset: 12 },
      end: { line: 1, column: 13, offset: 12 }
    }
  })
})

test('with modulo', () => {
  const tokenizer = createTokenizer('hi %@:name !')
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: 'hi %',
    loc: {
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 5, offset: 4 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedAlias,
    value: '@',
    loc: {
      start: { line: 1, column: 5, offset: 4 },
      end: { line: 1, column: 6, offset: 5 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDelimiter,
    value: ':',
    loc: {
      start: { line: 1, column: 6, offset: 5 },
      end: { line: 1, column: 7, offset: 6 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedKey,
    value: 'name',
    loc: {
      start: { line: 1, column: 7, offset: 6 },
      end: { line: 1, column: 11, offset: 10 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: ' !',
    loc: {
      start: { line: 1, column: 11, offset: 10 },
      end: { line: 1, column: 13, offset: 12 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.EOF,
    loc: {
      start: { line: 1, column: 13, offset: 12 },
      end: { line: 1, column: 13, offset: 12 }
    }
  })
})

test('multiple', () => {
  const tokenizer = createTokenizer('hi @:{name} @:{0}!')
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: 'hi ',
    loc: {
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 4, offset: 3 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedAlias,
    value: '@',
    loc: {
      start: { line: 1, column: 4, offset: 3 },
      end: { line: 1, column: 5, offset: 4 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDelimiter,
    value: ':',
    loc: {
      start: { line: 1, column: 5, offset: 4 },
      end: { line: 1, column: 6, offset: 5 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.BraceLeft,
    value: '{',
    loc: {
      start: { line: 1, column: 6, offset: 5 },
      end: { line: 1, column: 7, offset: 6 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Named,
    value: 'name',
    loc: {
      start: { line: 1, column: 7, offset: 6 },
      end: { line: 1, column: 11, offset: 10 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.BraceRight,
    value: '}',
    loc: {
      start: { line: 1, column: 11, offset: 10 },
      end: { line: 1, column: 12, offset: 11 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: ' ',
    loc: {
      start: { line: 1, column: 12, offset: 11 },
      end: { line: 1, column: 13, offset: 12 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedAlias,
    value: '@',
    loc: {
      start: { line: 1, column: 13, offset: 12 },
      end: { line: 1, column: 14, offset: 13 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDelimiter,
    value: ':',
    loc: {
      start: { line: 1, column: 14, offset: 13 },
      end: { line: 1, column: 15, offset: 14 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.BraceLeft,
    value: '{',
    loc: {
      start: { line: 1, column: 15, offset: 14 },
      end: { line: 1, column: 16, offset: 15 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.List,
    value: '0',
    loc: {
      start: { line: 1, column: 16, offset: 15 },
      end: { line: 1, column: 17, offset: 16 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.BraceRight,
    value: '}',
    loc: {
      start: { line: 1, column: 17, offset: 16 },
      end: { line: 1, column: 18, offset: 17 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: '!',
    loc: {
      start: { line: 1, column: 18, offset: 17 },
      end: { line: 1, column: 19, offset: 18 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.EOF,
    loc: {
      start: { line: 1, column: 19, offset: 18 },
      end: { line: 1, column: 19, offset: 18 }
    }
  })
})

test('wrap with paren', () => {
  const tokenizer = createTokenizer(`Welcome (@.upper:foo)`)
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: 'Welcome (',
    loc: {
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 10, offset: 9 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedAlias,
    value: '@',
    loc: {
      start: { line: 1, column: 10, offset: 9 },
      end: { line: 1, column: 11, offset: 10 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDot,
    value: '.',
    loc: {
      start: { line: 1, column: 11, offset: 10 },
      end: { line: 1, column: 12, offset: 11 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedModifier,
    value: 'upper',
    loc: {
      start: { line: 1, column: 12, offset: 11 },
      end: { line: 1, column: 17, offset: 16 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDelimiter,
    value: ':',
    loc: {
      start: { line: 1, column: 17, offset: 16 },
      end: { line: 1, column: 18, offset: 17 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedKey,
    value: 'foo',
    loc: {
      start: { line: 1, column: 18, offset: 17 },
      end: { line: 1, column: 21, offset: 20 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: ')',
    loc: {
      start: { line: 1, column: 21, offset: 20 },
      end: { line: 1, column: 22, offset: 21 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.EOF,
    loc: {
      start: { line: 1, column: 22, offset: 21 },
      end: { line: 1, column: 22, offset: 21 }
    }
  })
})

test('wrap with paren, inside brace', () => {
  const tokenizer = createTokenizer(`Welcome (@.upper:{param} )`)
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: 'Welcome (',
    loc: {
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 10, offset: 9 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedAlias,
    value: '@',
    loc: {
      start: { line: 1, column: 10, offset: 9 },
      end: { line: 1, column: 11, offset: 10 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDot,
    value: '.',
    loc: {
      start: { line: 1, column: 11, offset: 10 },
      end: { line: 1, column: 12, offset: 11 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedModifier,
    value: 'upper',
    loc: {
      start: { line: 1, column: 12, offset: 11 },
      end: { line: 1, column: 17, offset: 16 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDelimiter,
    value: ':',
    loc: {
      start: { line: 1, column: 17, offset: 16 },
      end: { line: 1, column: 18, offset: 17 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.BraceLeft,
    value: '{',
    loc: {
      start: { line: 1, column: 18, offset: 17 },
      end: { line: 1, column: 19, offset: 18 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Named,
    value: 'param',
    loc: {
      start: { line: 1, column: 19, offset: 18 },
      end: { line: 1, column: 24, offset: 23 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.BraceRight,
    value: '}',
    loc: {
      start: { line: 1, column: 24, offset: 23 },
      end: { line: 1, column: 25, offset: 24 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.Text,
    value: ' )',
    loc: {
      start: { line: 1, column: 25, offset: 24 },
      end: { line: 1, column: 27, offset: 26 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.EOF,
    loc: {
      start: { line: 1, column: 27, offset: 26 },
      end: { line: 1, column: 27, offset: 26 }
    }
  })
})

describe('errors', () => {
  let errors: CompileError[], options: TokenizeOptions
  beforeEach(() => {
    errors = []
    options = {
      onError: err => {
        errors.push({ ...err, message: err.message })
      }
    } as TokenizeOptions
  })

  test('invalid letter before dot', () => {
    parse(`foo@bar.com`, options)
    expect(errors).toEqual([
      {
        code: CompileErrorCodes.INVALID_LINKED_FORMAT,
        domain: ERROR_DOMAIN,
        message: errorMessages[CompileErrorCodes.INVALID_LINKED_FORMAT],
        location: {
          start: {
            line: 1,
            offset: 4,
            column: 5
          },
          end: {
            line: 1,
            offset: 4,
            column: 5
          }
        }
      }
    ] as CompileError[])
  })

  test('new line after @', () => {
    parse(`hi @\n:name !`, options)
    expect(errors).toEqual([
      {
        code: CompileErrorCodes.INVALID_LINKED_FORMAT,
        domain: ERROR_DOMAIN,
        message: errorMessages[CompileErrorCodes.INVALID_LINKED_FORMAT],
        location: {
          start: {
            line: 1,
            offset: 4,
            column: 5
          },
          end: {
            line: 1,
            offset: 4,
            column: 5
          }
        }
      }
    ] as CompileError[])
  })

  test('space after @', () => {
    parse(`hi @ :name !`, options)
    expect(errors).toEqual([
      {
        code: CompileErrorCodes.INVALID_LINKED_FORMAT,
        domain: ERROR_DOMAIN,
        message: errorMessages[CompileErrorCodes.INVALID_LINKED_FORMAT],
        location: {
          start: {
            line: 1,
            offset: 4,
            column: 5
          },
          end: {
            line: 1,
            offset: 4,
            column: 5
          }
        }
      }
    ] as CompileError[])
  })

  test('new line after dot', () => {
    parse(`hi @.\n{name} !`, options)
    expect(errors).toEqual([
      {
        code: CompileErrorCodes.INVALID_LINKED_FORMAT,
        domain: ERROR_DOMAIN,
        message: errorMessages[CompileErrorCodes.INVALID_LINKED_FORMAT],
        location: {
          start: {
            line: 1,
            offset: 5,
            column: 6
          },
          end: {
            line: 1,
            offset: 5,
            column: 6
          }
        }
      }
    ] as CompileError[])
  })

  test('space after dot', () => {
    parse(`hi @. {name} !`, options)
    expect(errors).toEqual([
      {
        code: CompileErrorCodes.INVALID_LINKED_FORMAT,
        domain: ERROR_DOMAIN,
        message: errorMessages[CompileErrorCodes.INVALID_LINKED_FORMAT],
        location: {
          start: {
            line: 1,
            offset: 5,
            column: 6
          },
          end: {
            line: 1,
            offset: 5,
            column: 6
          }
        }
      }
    ] as CompileError[])
  })

  test('new line after modifier', () => {
    parse(`hi @.upper\n{name} !`, options)
    expect(errors).toEqual([
      {
        code: CompileErrorCodes.INVALID_LINKED_FORMAT,
        domain: ERROR_DOMAIN,
        message: errorMessages[CompileErrorCodes.INVALID_LINKED_FORMAT],
        location: {
          start: {
            line: 1,
            offset: 10,
            column: 11
          },
          end: {
            line: 1,
            offset: 10,
            column: 11
          }
        }
      }
    ] as CompileError[])
  })

  test('space after modifier', () => {
    parse(`hi @.upper\n{name} !`, options)
    expect(errors).toEqual([
      {
        code: CompileErrorCodes.INVALID_LINKED_FORMAT,
        domain: ERROR_DOMAIN,
        message: errorMessages[CompileErrorCodes.INVALID_LINKED_FORMAT],
        location: {
          start: {
            line: 1,
            offset: 10,
            column: 11
          },
          end: {
            line: 1,
            offset: 10,
            column: 11
          }
        }
      }
    ] as CompileError[])
  })

  test('new line after delimiter', () => {
    parse(`hi @:\nname !`, options)
    expect(errors).toEqual([
      {
        code: CompileErrorCodes.INVALID_LINKED_FORMAT,
        domain: ERROR_DOMAIN,
        message: errorMessages[CompileErrorCodes.INVALID_LINKED_FORMAT],
        location: {
          start: {
            line: 1,
            offset: 5,
            column: 6
          },
          end: {
            line: 1,
            offset: 5,
            column: 6
          }
        }
      }
    ] as CompileError[])
  })

  test('space after delimiter', () => {
    parse(`hi @: {'name'} !`, options)
    expect(errors).toEqual([
      {
        code: CompileErrorCodes.INVALID_LINKED_FORMAT,
        domain: ERROR_DOMAIN,
        message: errorMessages[CompileErrorCodes.INVALID_LINKED_FORMAT],
        location: {
          start: {
            line: 1,
            offset: 5,
            column: 6
          },
          end: {
            line: 1,
            offset: 5,
            column: 6
          }
        }
      }
    ] as CompileError[])
  })
})

test('issue #1547', () => {
  const tokenizer = createTokenizer('@:product.tc.howToUse.content1')
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedAlias,
    value: '@',
    loc: {
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: 2, offset: 1 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedDelimiter,
    value: ':',
    loc: {
      start: { line: 1, column: 2, offset: 1 },
      end: { line: 1, column: 3, offset: 2 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.LinkedKey,
    value: 'product.tc.howToUse.content1',
    loc: {
      start: { line: 1, column: 3, offset: 2 },
      end: { line: 1, column: 31, offset: 30 }
    }
  })
  expect(tokenizer.nextToken()).toEqual({
    type: TokenTypes.EOF,
    loc: {
      start: { line: 1, column: 31, offset: 30 },
      end: { line: 1, column: 31, offset: 30 }
    }
  })
})

describe('a line break or a tab ends a linked key, as a space does (#2777)', () => {
  const tokens = (source: string) => parse(source, { location: false })

  test('line break', () => {
    const tokenizer = createTokenizer('hi @:name\n!')
    expect(tokenizer.nextToken()).toEqual({
      type: TokenTypes.Text,
      value: 'hi ',
      loc: {
        start: { line: 1, column: 1, offset: 0 },
        end: { line: 1, column: 4, offset: 3 }
      }
    })
    expect(tokenizer.nextToken()).toEqual({
      type: TokenTypes.LinkedAlias,
      value: '@',
      loc: {
        start: { line: 1, column: 4, offset: 3 },
        end: { line: 1, column: 5, offset: 4 }
      }
    })
    expect(tokenizer.nextToken()).toEqual({
      type: TokenTypes.LinkedDelimiter,
      value: ':',
      loc: {
        start: { line: 1, column: 5, offset: 4 },
        end: { line: 1, column: 6, offset: 5 }
      }
    })
    expect(tokenizer.nextToken()).toEqual({
      type: TokenTypes.LinkedKey,
      value: 'name',
      loc: {
        start: { line: 1, column: 6, offset: 5 },
        end: { line: 1, column: 10, offset: 9 }
      }
    })
    expect(tokenizer.nextToken()).toEqual({
      type: TokenTypes.Text,
      value: '\n!',
      loc: {
        start: { line: 1, column: 10, offset: 9 },
        end: { line: 2, column: 2, offset: 11 }
      }
    })
    expect(tokenizer.nextToken()).toEqual({
      type: TokenTypes.EOF,
      loc: {
        start: { line: 2, column: 2, offset: 11 },
        end: { line: 2, column: 2, offset: 11 }
      }
    })
  })

  test('CRLF', () => {
    // the scanner reads CRLF as LF
    expect(tokens('hi @:name\r\n!')).toEqual([
      { type: TokenTypes.Text, value: 'hi ' },
      { type: TokenTypes.LinkedAlias, value: '@' },
      { type: TokenTypes.LinkedDelimiter, value: ':' },
      { type: TokenTypes.LinkedKey, value: 'name' },
      { type: TokenTypes.Text, value: '\n!' },
      { type: TokenTypes.EOF }
    ])
  })

  test('tab', () => {
    expect(tokens('hi @:name\t!')).toEqual([
      { type: TokenTypes.Text, value: 'hi ' },
      { type: TokenTypes.LinkedAlias, value: '@' },
      { type: TokenTypes.LinkedDelimiter, value: ':' },
      { type: TokenTypes.LinkedKey, value: 'name' },
      { type: TokenTypes.Text, value: '\t!' },
      { type: TokenTypes.EOF }
    ])
  })

  test('with modifier', () => {
    expect(tokens('@.upper:name\nx')).toEqual([
      { type: TokenTypes.LinkedAlias, value: '@' },
      { type: TokenTypes.LinkedDot, value: '.' },
      { type: TokenTypes.LinkedModifier, value: 'upper' },
      { type: TokenTypes.LinkedDelimiter, value: ':' },
      { type: TokenTypes.LinkedKey, value: 'name' },
      { type: TokenTypes.Text, value: '\nx' },
      { type: TokenTypes.EOF }
    ])
  })

  test('line break at the end', () => {
    expect(tokens('hi @:name\n')).toEqual([
      { type: TokenTypes.Text, value: 'hi ' },
      { type: TokenTypes.LinkedAlias, value: '@' },
      { type: TokenTypes.LinkedDelimiter, value: ':' },
      { type: TokenTypes.LinkedKey, value: 'name' },
      { type: TokenTypes.Text, value: '\n' },
      { type: TokenTypes.EOF }
    ])
  })

  test('line break and indent', () => {
    expect(tokens('hi @:name\n  !')).toEqual([
      { type: TokenTypes.Text, value: 'hi ' },
      { type: TokenTypes.LinkedAlias, value: '@' },
      { type: TokenTypes.LinkedDelimiter, value: ':' },
      { type: TokenTypes.LinkedKey, value: 'name' },
      { type: TokenTypes.Text, value: '\n  !' },
      { type: TokenTypes.EOF }
    ])
  })

  test('tab right after delimiter', () => {
    // skipped, so that the key does not end before it starts
    expect(tokens('hi @:\tname')).toEqual([
      { type: TokenTypes.Text, value: 'hi ' },
      { type: TokenTypes.LinkedAlias, value: '@' },
      { type: TokenTypes.LinkedDelimiter, value: ':' },
      { type: TokenTypes.LinkedKey, value: 'name' },
      { type: TokenTypes.EOF }
    ])
  })
})

describe('an escape sequence ends a linked key', () => {
  const tokens = (source: string) => parse(source, { location: false })

  test.each(['\\{', '\\}', '\\@', '\\|', '\\\\'])('%s', escape => {
    expect(tokens(`@:name${escape} x`)).toEqual([
      { type: TokenTypes.LinkedAlias, value: '@' },
      { type: TokenTypes.LinkedDelimiter, value: ':' },
      { type: TokenTypes.LinkedKey, value: 'name' },
      { type: TokenTypes.Text, value: `${escape} x` },
      { type: TokenTypes.EOF }
    ])
  })

  test('escaped backslash before a placeholder', () => {
    expect(tokens('@:name\\\\{0}')).toEqual([
      { type: TokenTypes.LinkedAlias, value: '@' },
      { type: TokenTypes.LinkedDelimiter, value: ':' },
      { type: TokenTypes.LinkedKey, value: 'name' },
      { type: TokenTypes.Text, value: '\\\\' },
      { type: TokenTypes.BraceLeft, value: '{' },
      { type: TokenTypes.List, value: '0' },
      { type: TokenTypes.BraceRight, value: '}' },
      { type: TokenTypes.EOF }
    ])
  })

  test('right after the delimiter', () => {
    expect(tokens('@:\\{x\\}')).toEqual([
      { type: TokenTypes.LinkedAlias, value: '@' },
      { type: TokenTypes.LinkedDelimiter, value: ':' },
      { type: TokenTypes.Text, value: '\\{x\\}' },
      { type: TokenTypes.EOF }
    ])
  })

  test('backslash that escapes nothing', () => {
    expect(tokens('@:a\\b\\')).toEqual([
      { type: TokenTypes.LinkedAlias, value: '@' },
      { type: TokenTypes.LinkedDelimiter, value: ':' },
      { type: TokenTypes.LinkedKey, value: 'a\\b\\' },
      { type: TokenTypes.EOF }
    ])
  })
})

test('long linked key', () => {
  // the key is read in a loop, not with a recursive call per character
  const key = 'a'.repeat(100000)
  expect(parse(`@:${key}`, { location: false })).toEqual([
    { type: TokenTypes.LinkedAlias, value: '@' },
    { type: TokenTypes.LinkedDelimiter, value: ':' },
    { type: TokenTypes.LinkedKey, value: key },
    { type: TokenTypes.EOF }
  ])
})
