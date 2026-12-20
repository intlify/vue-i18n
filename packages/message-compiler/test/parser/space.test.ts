import { createParser } from '../../src/parser'
import { NodeTypes } from '../../src/nodes'

import type { MessageNode } from '../../src/nodes'

let spy: any
beforeEach(() => {
  spy = vi.fn()
})

// Space ::= (Tab | SpaceInline | LineEnd)+ (spec/syntax.ebnf), so a tab is allowed
// where a space or a line break is allowed
describe('tab as space in placeholder', () => {
  test(`{\\tname\\t}`, () => {
    const ast = createParser({ onError: spy }).parse(`{\tname\t}`)

    expect(spy).not.toHaveBeenCalled()
    const message = ast.body as MessageNode
    expect(message.items).toMatchObject([
      { type: NodeTypes.Named, key: 'name' }
    ])
  })

  test(`{\\t0\\t}`, () => {
    const ast = createParser({ onError: spy }).parse(`{\t0\t}`)

    expect(spy).not.toHaveBeenCalled()
    const message = ast.body as MessageNode
    expect(message.items).toMatchObject([{ type: NodeTypes.List, index: 0 }])
  })

  test(`{\\t'foo'\\t}`, () => {
    const ast = createParser({ onError: spy }).parse(`{\t'foo'\t}`)

    expect(spy).not.toHaveBeenCalled()
    const message = ast.body as MessageNode
    expect(message.items).toMatchObject([
      { type: NodeTypes.Literal, value: 'foo' }
    ])
  })
})
