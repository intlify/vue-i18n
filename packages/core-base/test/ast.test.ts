import { baseCompile } from '@intlify/message-compiler'
import { deepCopy } from '@intlify/shared'
import { AST_NODE_PROPS_KEYS, isMessageAST } from '../src/index'

// `deepCopy()` of `@intlify/shared` can't import `isMessageAST()`, so it has the same check
describe('deepCopy() overrides a message with the values that are a message AST', () => {
  test.each([
    [{ t: 0, b: {} }],
    [{ type: 0, body: {} }],
    [{ t: 0, body: {} }],
    [{ type: 0, b: {} }],
    [{ t: null, type: 0, body: {} }],
    [{ t: 0, type: 1, b: {} }],
    [{ t: 1, type: 0, b: {} }],
    [{ t: 1, b: {} }],
    [{ t: '0', b: {} }],
    [{ t: { t: 0, b: {} }, b: {} }],
    [{ t: 0 }],
    [{ b: {} }],
    [{}],
    [Object.create({ t: 0, b: {} })]
  ])('%j', value => {
    const destination: Record<string, any> = { message: { b: { s: 'old' } } }
    deepCopy({ message: value }, destination)
    expect(destination.message.b?.s !== 'old').toEqual(isMessageAST(value))
  })

  test('the properties on the root of a message AST', () => {
    const { ast } = baseCompile('hello', {
      jit: true,
      location: true,
      onCacheKey: source => source
    })
    const props = Object.keys(ast)
    expect(props).toContain('cacheKey')
    expect(props).toContain('loc')
    expect(AST_NODE_PROPS_KEYS).toEqual(expect.arrayContaining(props))

    // all of them are removed when a message AST without them comes
    const destination = { message: { ...ast } }
    deepCopy({ message: { t: 0, b: {} } }, destination)
    expect(destination).toEqual({ message: { t: 0, b: {} } })
  })
})
