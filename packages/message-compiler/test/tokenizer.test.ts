import { CompileErrorCodes } from '../src/errors'
import { parse, TokenTypes } from '../src/tokenizer'
import path from 'node:path'
import { promises as fs } from 'node:fs'

import type { CompileError } from '../src/errors'
import type { TokenizeOptions } from '../src/options'
import type { Scanner } from '../src/scanner'

// count how many times the tokenizer looks ahead
const scanner = vi.hoisted(() => ({ peeks: 0 }))
vi.mock('../src/scanner', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/scanner')>()
  return {
    ...actual,
    createScanner: (str: string): Scanner => {
      const scnr = actual.createScanner(str)
      const peek = scnr.peek
      scnr.peek = () => {
        scanner.peeks++
        return peek()
      }
      return scnr
    }
  }
})

const CASES = [
  `hello world`,
  `hi {name} !`,
  `{first} {middle}　{last}`, // eslint-disable-line no-irregular-whitespace
  `hi {  name } !`,
  `{first}\n{middle}\r\n{last}`,
  `hi {0} !`,
  `{0} {1}　{2}`, // eslint-disable-line no-irregular-whitespace
  `hi {  -1 } !`,
  `{0}\n{1}\r\n{2}`,
  `hi {'kazupon'} !`,
  `hi @:name !`,
  `hi @:{'hello world'} !`,
  `hi @:{name}\n !`,
  `hi @.upper:name !`,
  `hi @:{name} @:{0}!`,
  `no apples | one apple  |  too much apples `,
  `no apples |\n one apple  |\n  too much apples  `,
  `@.lower:{'no apples'} | {1} apple | {count}　apples`, // eslint-disable-line no-irregular-whitespace
  `hello\nworld`,
  `こんにちは、世界`,
  `😺`,
  ``,
  `...`,
  `hypen-nate`,
  `hello:`,
  `1 + 1`,
  `name = foo`,
  `'single-quote'`,
  `"double-qoute"`,
  ` hello world `,
  `hello\\nworld`,
  `hi, :-) !`,
  `hi, :-} !`,
  `hi {} !`,
  `hi {{ !`,
  `hi {{}} !`,
  `hi {  } !`,
  `hi %name`,
  `hi {name$} !`,
  `hi {snake_case} !`,
  `hi {\nname\n} !`,
  `hi {{name}} !`,
  `hi { { name } } !`,
  `hi {name`,
  `hi {name !`,
  `hi { name !`,
  `hi {  name !`,
  `hi {{0}} !`,
  `hi { { 0 } } !`,
  `hi {0`,
  `hi {0 !`,
  `hi {  0 !`,
  `hi {@.lower:name !`,
  `hi { @:name !`,
  `hi {  | hello {name} !`,
  `hi { @:name  | hello {name} !`,
  `hi { 'foo`,
  `hi { 'foo }`,
  `hi { 'foo\n' }`,
  `hi { '\\x41' }`,
  `hi { '\\uw' }`,
  `hi {$} !`,
  `hi {-} !`,
  `hi @:{ name } !`,
  `hi @:{ 'name' } !`,
  `hi @:{ {name} } !`,
  `foo@bar.com`,
  `hi @\n:name !`,
  `hi @ :name !`,
  `hi @. {name} !`,
  `hi @.\n{name} !`,
  `hi @.upper\n{name} !`,
  `hi @.upper {name} !`,
  `hi @:\nname !`,
  `hi @:名前`,
  `hi @: {'name'} !`,
  `hi @\n. upper\n:  {'name'}\n !`,
  ` | | |`,
  ` foo | | bar`,
  `@.lower: {'no apples'} | {1 apple | @:{count　apples` // eslint-disable-line no-irregular-whitespace
]

test('token analysis', () => {
  for (const _case of CASES) {
    const errors: CompileError[] = []
    const options: TokenizeOptions = {
      onError: err => {
        errors.push({ ...err, message: err.message })
      }
    }
    const tokens = parse(_case, options)
    expect(tokens).toMatchSnapshot(`${JSON.stringify(_case)} tokens`)
    if (errors.length) {
      expect(errors).toMatchSnapshot(`${JSON.stringify(_case)} errors`)
    }
  }
})

test('tokenize options: location disable', () => {
  for (const _case of CASES) {
    const errors: CompileError[] = []
    const options: TokenizeOptions = {
      location: false,
      onError: err => {
        errors.push({ ...err, message: err.message })
      }
    }
    const tokens = parse(_case, options)
    expect(tokens).toMatchSnapshot(`${JSON.stringify(_case)} tokens`)
    for (const token of tokens) {
      expect(token.loc).toBeUndefined()
    }
    if (errors.length) {
      expect(errors).toMatchSnapshot(`${JSON.stringify(_case)} errors`)
      for (const error of errors) {
        expect(error.location).toBeUndefined()
      }
    }
  }
})

describe('edge cases', () => {
  test('long text', async () => {
    const data = await fs.readFile(
      path.join(__dirname, './fixtures/20_newsgroups_alt_atheism_51060.txt'),
      'utf8'
    )
    expect(parse(data).length).toEqual(2)
  })

  test('long run of spaces and line breaks', () => {
    const run = ' \n'.repeat(50_000)
    expect(parse(`a${run}b`, { location: false })).toEqual([
      { type: TokenTypes.Text, value: `a${run}b` },
      { type: TokenTypes.EOF }
    ])
    expect(parse(`a${run}| b`, { location: false })).toEqual([
      { type: TokenTypes.Text, value: 'a' },
      { type: TokenTypes.Pipe, value: '|' },
      { type: TokenTypes.Text, value: 'b' },
      { type: TokenTypes.EOF }
    ])
  })

  test('long run of line breaks after a linked delimiter', () => {
    const errors: number[] = []
    const tokens = parse(`@:${'\n'.repeat(100_000)}a`, {
      location: false,
      onError: err => {
        errors.push(err.code)
      }
    })
    expect(tokens).toEqual([
      { type: TokenTypes.LinkedAlias, value: '@' },
      { type: TokenTypes.LinkedDelimiter, value: ':' },
      { type: TokenTypes.LinkedKey, value: 'a' },
      { type: TokenTypes.EOF }
    ])
    expect(errors).toEqual([CompileErrorCodes.INVALID_LINKED_FORMAT])
  })

  test('read a run of spaces in linear time', () => {
    const run = ' '.repeat(2_000)
    scanner.peeks = 0
    expect(parse(`a${run}b`, { location: false })).toEqual([
      { type: TokenTypes.Text, value: `a${run}b` },
      { type: TokenTypes.EOF }
    ])
    // the tokenizer reads the run a few times, not the rest of it again for
    // each space
    expect(scanner.peeks).toBeLessThan(run.length * 3)
  })
})
