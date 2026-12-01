import { NodeTypes } from '@intlify/message-compiler'
import { compile } from '../src/compilation'
import { createCoreContext } from '../src/context'
import { format } from '../src/format'
import { createMessageContext as context } from '../src/runtime'
import { StaticMessageSymbol } from '../src/symbols'
import { translate } from '../src/translate'

import type { ResourceNode } from '@intlify/message-compiler'
import type { StaticMessage } from '../src/symbols'

describe('CVE-2024-52809', () => {
  function attackGetter() {
    return 'polluted'
  }

  afterEach(() => {
    // @ts-ignore -- initialize polluted property
    delete Object.prototype.static
  })

  test('success', () => {
    Object.defineProperty(Object.prototype, 'static', {
      configurable: true,
      get: attackGetter
    })
    const ast: ResourceNode = {
      type: NodeTypes.Resource,
      body: {
        type: NodeTypes.Message,
        static: 'hello world',
        items: [
          {
            type: NodeTypes.Text
          }
        ]
      }
    }
    const msg = format(ast)
    const ctx = context()
    expect(msg(ctx)).toEqual('hello world')
  })

  test('error', () => {
    Object.defineProperty(Object.prototype, 'static', {
      configurable: true,
      get: attackGetter
    })
    const ast: ResourceNode = {
      type: NodeTypes.Resource,
      body: {
        type: NodeTypes.Message,
        items: [
          {
            type: NodeTypes.Text
          }
        ]
      }
    }
    const msg = format(ast)
    const ctx = context()
    expect(() => msg(ctx)).toThrow(`unhandled node type: ${NodeTypes.Text}`)
  })

  test('static message', () => {
    Object.defineProperty(Object.prototype, 'static', {
      configurable: true,
      get: attackGetter
    })
    const ast: ResourceNode = {
      type: NodeTypes.Resource,
      cacheKey: 'CVE-2024-52809',
      body: {
        type: NodeTypes.Message,
        items: [
          {
            type: NodeTypes.Text,
            value: 'hello world'
          }
        ]
      }
    }
    const ctx = createCoreContext({
      locale: 'en',
      messageCompiler: compile,
      messages: { en: { hello: ast } }
    })
    const msg = compile(ast, { locale: 'en', key: 'hello' }) as StaticMessage
    expect(msg[StaticMessageSymbol]).toBeUndefined()
    expect(translate(ctx, 'hello')).toEqual('hello world')
  })
})
