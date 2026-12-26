import { format } from '@intlify/shared'
import { SourceMapConsumer } from 'source-map-js'
import { CompileErrorCodes, errorMessages } from '../src/errors'
import { generate } from '../src/generator'
import { createParser } from '../src/parser'
import { CHAR_CR, CHAR_LF, CHAR_LS, CHAR_PS } from '../src/scanner'
import { transform } from '../src/transformer'

import type { RawSourceMap } from 'source-map-js'
import type { ResourceNode } from '../src/nodes'
import type { CodeGenOptions } from '../src/options'

interface Pos {
  line: number
  column: number
  name?: string
}

// @ts-ignore -- NOTE(kazupon): keep unused function, because it will be used in future
// oxlint-disable-next-line @typescript-eslint/no-unused-vars -- ignore
function getPositionInCode(code: string, token: string, expectName: string | boolean = false): Pos {
  const generatedOffset = code.indexOf(token)
  // console.log('getPositionInCode', code, token, generatedOffset)
  const pos: Pos = {
    line: 1,
    column: generatedOffset
  }
  if (generatedOffset !== -1) {
    for (let i = generatedOffset; i < generatedOffset + token.length; i++) {
      if (
        (code[i] === CHAR_CR && code[i] === CHAR_LF) ||
        code[i] === CHAR_LF ||
        code[i] === CHAR_LS ||
        code[i] === CHAR_PS
      ) {
        pos.line++
        pos.column = 0
      } else {
        pos.column++
      }
    }
  }
  if (expectName) {
    pos.name = typeof expectName === 'string' ? expectName : token
  }
  // console.log('getPositionInCode ret', generatedOffset, pos)
  return pos
}

describe('text', () => {
  test('basic', async () => {
    const parser = createParser()
    const msg = 'hello world'
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(code).toMatch(`return _normalize([`)
    expect(code).toMatch(`"hello world"`)
    expect(code).toMatch(`])`)

    expect(map!.sources).toEqual([`message.intl`])
    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('multline', async () => {
    const parser = createParser()
    const msg = 'hello\n world'
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, {
      sourceMap: true,
      filename: 'foo.bar'
    })

    expect(code).toMatchSnapshot(msg)
    expect(code).toMatch(`return _normalize([`)
    expect(code).toMatch(`"hello\\n world"`)
    expect(code).toMatch(`])`)

    expect(map!.sources).toEqual([`foo.bar`])
    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })
})

describe('list', () => {
  test('basic', async () => {
    const parser = createParser()
    const msg = 'hi {0} !'
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(code).toMatch(`return _normalize([`)
    expect(code).toMatch(`"hi ", _interpolate(_list(0)), " !"`)
    expect(code).toMatch(`])`)

    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('multiple', async () => {
    const parser = createParser()
    const msg = '{0} {1} !'
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(code).toMatch(`return _normalize([`)
    expect(code).toMatch(`_interpolate(_list(0)), " ", _interpolate(_list(1)), " !"`)
    expect(code).toMatch(`])`)

    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })
})

describe('named', () => {
  test('basic', async () => {
    const parser = createParser()
    const msg = 'hi {name} !'
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(code).toMatch(`return _normalize([`)
    expect(code).toMatch(`"hi ", _interpolate(_named("name")), " !"`)
    expect(code).toMatch(`])`)

    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('multiple', async () => {
    const parser = createParser()
    const msg = '{greeting} {name} !'
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(code).toMatch(`return _normalize([`)
    expect(code).toMatch(
      `_interpolate(_named("greeting")), " ", _interpolate(_named("name")), " !"`
    )
    expect(code).toMatch(`])`)

    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })
})

describe('literal', () => {
  test('ascii', async () => {
    const parser = createParser()
    const msg = `hi {'kazupon'} !`
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('multibytes', async () => {
    const parser = createParser()
    const msg = `hi {'かずぽん'} !`
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('emoji', async () => {
    const parser = createParser()
    const msg = `hi {'😺'} !`
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('{}', async () => {
    const parser = createParser()
    const msg = `{'{}'}`
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('!#%^&*()-_+=[]:;?.<>"`', async () => {
    const parser = createParser()
    const msg = `hi {'${'!#%^&*()-_+=[]:;?.<>"`'}'} !`
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('escaped single quote', async () => {
    const parser = createParser()
    const msg = `hi {'\\''} !`
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('escaped slash', async () => {
    const parser = createParser()
    const msg = `hi {'\\\\'} !`
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('unicode 4 digits', async () => {
    const parser = createParser()
    const msg = `hi {'${'\u0041'}'} !`
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('escaped unicode 4 digits', async () => {
    const parser = createParser()
    const msg = `hi {'\\\\u0041'} !`
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('unicode 6 digits', async () => {
    const parser = createParser()
    const msg = `hi {'${'U01F602'}'} !`
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('escaped unicode 6 digits', async () => {
    const parser = createParser()
    const msg = `hi {'\\\\U01F602'} !`
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })
})

describe('linked', () => {
  test('key', async () => {
    const parser = createParser()
    const msg = 'hi @:name !'
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(code).toMatch(`return _normalize([`)
    expect(code).toMatch(`"hi ", _linked("name", undefined, _type), " !"`)
    expect(code).toMatch(`])`)

    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('list', async () => {
    const parser = createParser()
    const msg = 'hi @:{0} !'
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(code).toMatch(`return _normalize([`)
    expect(code).toMatch(`"hi ", _linked(_interpolate(_list(0)), undefined, _type), " !"`)
    expect(code).toMatch(`])`)

    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('named', async () => {
    const parser = createParser()
    const msg = 'hi @:{name} !'
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(code).toMatch(`return _normalize([`)
    expect(code).toMatch(`"hi ", _linked(_interpolate(_named("name")), undefined, _type), " !"`)
    expect(code).toMatch(`])`)

    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('modifier', async () => {
    const parser = createParser()
    const msg = `hi @.upper:{'name'} !`
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(code).toMatch(`return _normalize([`)
    expect(code).toMatch(`"hi ", _linked("name", "upper", _type), " !"`)
    expect(code).toMatch(`])`)

    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('key that ends at a line break (#2777)', () => {
    const parser = createParser()
    const msg = 'hi @:name\n!'
    const ast = parser.parse(msg)
    transform(ast)
    const { code } = generate(ast)

    expect(code).toMatch(`"hi ", _linked("name", undefined, _type), "\\n!"`)
  })
})

describe('plural', () => {
  test('simple', async () => {
    const parser = createParser()
    const msg = 'no apples | one apple  |  too much apples  '
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(code).toMatch(`return _plural([`)
    expect(code).toMatch(`_normalize([`)
    expect(code).toMatch(`"no apples"`)
    expect(code).toMatch(` ]), _normalize([`)
    expect(code).toMatch(`"one apple"`)
    expect(code).toMatch(` ]), _normalize([`)
    expect(code).toMatch(`"too much apples  "`)
    expect(code).toMatch(` ])`)
    expect(code).toMatch(`])`)

    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('complex', async () => {
    const parser = createParser()
    const msg = `@.caml:{'no apples'} | {0} apple | {n}　apples`
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true })

    expect(code).toMatchSnapshot(msg)
    expect(code).toMatch(`return _plural([`)
    expect(code).toMatch(`_normalize([`)
    expect(code).toMatch(`_linked("no apples", "caml", _type)`)
    expect(code).toMatch(` ]), _normalize([`)
    expect(code).toMatch(`_interpolate(_list(0)), " apple"`)
    expect(code).toMatch(` ]), _normalize([`)
    expect(code).toMatch(`_interpolate(_named("n")), "　apples"`)
    expect(code).toMatch(` ])`)
    expect(code).toMatch(`])`)

    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })
})

describe('arrow mode', () => {
  test('complex', async () => {
    const parser = createParser()
    const msg = `@.caml:{'no apples'} | {0} apple | {n}　apples`
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, { sourceMap: true, mode: 'arrow' })

    expect(code).toMatchSnapshot(msg)
    expect(code).toMatch(`(ctx) => {`)

    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })

  test('needIndent: true', async () => {
    const parser = createParser()
    const msg = 'hi {name} !'
    const ast = parser.parse(msg)
    transform(ast)
    const { code, map } = generate(ast, {
      sourceMap: true,
      mode: 'arrow',
      needIndent: true
    })

    expect(code).toMatchSnapshot(msg)
    expect(code).toMatch(`(ctx) => {\n`)
    expect(code).toMatch(`return _normalize([\n`)

    expect(map!.sourcesContent).toEqual([msg])
    // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
    const consumer = await new SourceMapConsumer(map as RawSourceMap)
    consumer.eachMapping(mapping => {
      expect(mapping.generatedLine).toEqual(4)
      expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
    })
  })
})

describe('needIndent', () => {
  const messages = [
    'hello world',
    'hi {name}!',
    `hi @.upper:{'name'} !`,
    'no apple | {0} apple | {n} apples'
  ]

  function compile(message: string, options: CodeGenOptions): string {
    const ast = createParser().parse(message)
    transform(ast)
    return generate(ast, options).code
  }

  // run the generated function, with helpers that write the source of the message back
  function run(code: string): string {
    // oxlint-disable-next-line @typescript-eslint/no-implied-eval -- ignore
    return new Function(`return ${code}`)()({
      normalize: (values: string[]) => values.join(''),
      plural: (cases: string[]) => cases.join(' | '),
      interpolate: (value: string | number) => `{${value}}`,
      list: (index: number) => index,
      named: (key: string) => key,
      linked: (key: string, modifier: string) => `@.${modifier}:{'${key}'}`
    })
  }

  test.each(messages)('arrow mode, true: %s', message => {
    const code = compile(message, { mode: 'arrow', needIndent: true })
    const normal = compile(message, { mode: 'normal' })
    expect(code).toEqual(normal.replace('function __msg__ (ctx) {', '(ctx) => {'))
    expect(run(code)).toEqual(message)
  })

  test.each(messages)('normal mode, false: %s', message => {
    const code = compile(message, { mode: 'normal', needIndent: false })
    const arrow = compile(message, { mode: 'arrow' })
    expect(code).toEqual(arrow.replace('(ctx) => {', 'function __msg__ (ctx) {'))
    expect(code).not.toContain('\n')
    expect(run(code)).toEqual(message)
  })

  test.each(messages)('the same as the default of the mode: %s', message => {
    const normal = compile(message, { mode: 'normal' })
    expect(compile(message, { mode: 'normal', needIndent: true })).toEqual(normal)
    expect(run(normal)).toEqual(message)

    const arrow = compile(message, { mode: 'arrow' })
    expect(compile(message, { mode: 'arrow', needIndent: false })).toEqual(arrow)
    expect(run(arrow)).toEqual(message)
  })

  test.each(messages)('with breakLineCode: %s', message => {
    for (const mode of ['normal', 'arrow'] as const) {
      const indented = compile(message, { mode, needIndent: true })
      expect(compile(message, { mode, needIndent: true, breakLineCode: '\n' })).toEqual(indented)

      const oneLine = compile(message, { mode, needIndent: false })
      expect(compile(message, { mode, needIndent: false, breakLineCode: ';' })).toEqual(oneLine)

      // only the statements are on their own lines
      const statements = compile(message, { mode, needIndent: false, breakLineCode: '\n' })
      expect(statements).toEqual(oneLine.replace('} = ctx;return ', '} = ctx\nreturn '))
      expect(run(statements)).toEqual(message)
    }
  })
})

test('disable source map with location: false', async () => {
  const parser = createParser({ location: false })
  const msg = 'hello world'
  const ast = parser.parse(msg)
  transform(ast)
  const { map } = generate(ast, { sourceMap: true, location: false })

  expect(map!.sourcesContent).toBeUndefined()
  // oxlint-disable-next-line @typescript-eslint/await-thenable -- ignore
  const consumer = await new SourceMapConsumer(map as RawSourceMap)
  consumer.eachMapping(mapping => {
    expect(mapping).toMatchSnapshot(`${mapping.name} mapping`)
  })
})

test('unhandle error', () => {
  // wrong node type
  const type = 1024
  const ast = {
    type
  } as unknown as ResourceNode
  expect(() => generate(ast, { sourceMap: true, location: false })).toThrowError(
    format(errorMessages[CompileErrorCodes.UNHANDLED_CODEGEN_NODE_TYPE], type)
  )
})
