import { reactive, toRaw } from 'vue'
import { deepCopy } from '../src/index'

test('deepCopy merges without mutating src argument', () => {
  const msg1 = {
    hello: 'Greetings',
    about: {
      title: 'About us'
    },
    overwritten: 'Original text',
    fruit: [{ name: 'Apple' }]
  }
  const copy1 = structuredClone(msg1)

  const msg2 = {
    bye: 'Goodbye',
    about: {
      content: 'Some text'
    },
    overwritten: 'New text',
    fruit: [{ name: 'Strawberry' }],
    // @ts-ignore
    car: ({ plural }) => plural(['car', 'cars'])
  }

  const merged = {}

  deepCopy(msg1, merged)
  deepCopy(msg2, merged)

  expect(merged).toMatchInlineSnapshot(`
    {
      "about": {
        "content": "Some text",
        "title": "About us",
      },
      "bye": "Goodbye",
      "car": [Function],
      "fruit": [
        {
          "name": "Strawberry",
        },
      ],
      "hello": "Greetings",
      "overwritten": "New text",
    }
  `)

  // should not mutate source object
  expect(msg1).toStrictEqual(copy1)
})

test('deepCopy replaces arrays without retaining source references', () => {
  const source = {
    fruit: [{ name: 'Apple' }],
    nested: [['value']]
  }
  const destination = {
    fruit: [{ name: 'Strawberry' }, { name: 'Banana' }],
    nested: [['old']]
  }

  deepCopy(source, destination)

  expect(destination).toEqual(source)
  expect(destination.fruit).not.toBe(source.fruit)
  expect(destination.fruit[0]).not.toBe(source.fruit[0])
  expect(destination.nested).not.toBe(source.nested)
  expect(destination.nested[0]).not.toBe(source.nested[0])

  source.fruit[0].name = 'Pear'
  source.fruit.push({ name: 'Orange' })
  source.nested[0].push('new value')

  expect(destination).toEqual({
    fruit: [{ name: 'Apple' }],
    nested: [['value']]
  })
})

test('deepCopy keeps destination keys the source does not mention', () => {
  const destination = { keep: 'mine', overwritten: 'old' }

  deepCopy({ overwritten: 'new', added: 1 }, destination)

  expect(destination).toEqual({ keep: 'mine', overwritten: 'new', added: 1 })
})

test('deepCopy merges into an existing destination object rather than replacing it', () => {
  const existing = { fromDes: 2 }
  const destination: Record<string, unknown> = { nested: existing }

  deepCopy({ nested: { fromSrc: 1 } }, destination)

  expect(destination.nested).toBe(existing)
  expect(destination).toEqual({ nested: { fromDes: 2, fromSrc: 1 } })
})

test('deepCopy builds a fresh container when the destination cannot hold the source', () => {
  const source = { fromNull: { a: 1 }, fromPrimitive: { b: 2 }, fromArray: { c: 3 } }
  const destination: Record<string, unknown> = {
    fromNull: null,
    fromPrimitive: 7,
    fromArray: [1, 2]
  }

  deepCopy(source, destination)

  expect(destination).toEqual(source)
  // a source object is never installed by reference, whatever the destination held
  expect(destination.fromNull).not.toBe(source.fromNull)
  expect(destination.fromPrimitive).not.toBe(source.fromPrimitive)
  expect(destination.fromArray).not.toBe(source.fromArray)
})

test('deepCopy walks deep chains iteratively', () => {
  const source: Record<string, unknown> = {}
  let node = source
  for (let i = 0; i < 10000; i++) {
    const child: Record<string, unknown> = {}
    node.depth = i
    node.child = child
    node = child
  }

  const destination: Record<string, unknown> = {}
  expect(() => deepCopy(source, destination)).not.toThrow()

  let cursor = destination
  for (let i = 0; i < 10000; i++) {
    expect(cursor.depth).toBe(i)
    cursor = cursor.child as Record<string, unknown>
  }
})

test('deepCopy sets a new object or array as a whole', () => {
  const source = { hello: { deep: { a: 'A' } }, list: [{ b: 'B' }, ['c']] }
  const values: string[] = []
  // a sync watcher of Vue runs as soon as a value is set, so it would get a message that is not complete
  const destination = new Proxy({} as Record<string, any>, {
    set(target, key, value) {
      values.push(JSON.stringify(value))
      return Reflect.set(target, key, value)
    }
  })

  deepCopy(source, destination)

  expect(values).toEqual([JSON.stringify(source.hello), JSON.stringify(source.list)])
  // without retaining source references
  expect(destination.hello.deep).not.toBe(source.hello.deep)
  expect(destination.list[0]).not.toBe(source.list[0])
})

describe('CVE-2024-52810', () => {
  test('__proto__', () => {
    const source = '{ "__proto__": { "pollutedKey": 123 } }'
    const dest = {}

    deepCopy(JSON.parse(source), dest)
    expect(dest).toEqual({})
    // @ts-ignore -- initialize polluted property
    expect(JSON.parse(JSON.stringify({}.__proto__))).toEqual({})
  })

  test('nest __proto__', () => {
    const source = '{ "foo": { "__proto__": { "pollutedKey": 123 } } }'
    const dest = {}

    deepCopy(JSON.parse(source), dest)
    expect(dest).toEqual({ foo: {} })
    // @ts-ignore -- initialize polluted property
    expect(JSON.parse(JSON.stringify({}.__proto__))).toEqual({})
  })

  test('constructor prototype', () => {
    const source = '{ "constructor": { "prototype": { "polluted": 1 } } }'
    const dest = {}

    deepCopy(JSON.parse(source), dest)
    // @ts-ignore -- initialize polluted property
    expect({}.polluted).toBeUndefined()
  })

  test('__proto__ nested in array', () => {
    const source = '{ "list": [{ "__proto__": { "pollutedKey": 123 } }] }'
    const dest = {}

    deepCopy(JSON.parse(source), dest)
    expect(dest).toEqual({ list: [{}] })
    // @ts-ignore -- initialize polluted property
    expect(JSON.parse(JSON.stringify({}.__proto__))).toEqual({})
  })
})

test('deepCopy does not copy into Object.prototype', () => {
  expect(() => deepCopy({ polluted: 'yes' }, Object.prototype)).toThrow('Invalid value')
  // @ts-ignore -- initialize polluted property
  expect({}.polluted).toBeUndefined()
})

describe('message AST', () => {
  // the shapes that `@intlify/unplugin-vue-i18n` makes of `Welcome` and `Hi, {name}`
  const long = {
    plain: () => ({ type: 0, body: { type: 2, items: [{ type: 3 }], static: 'Welcome' } }),
    named: () => ({
      type: 0,
      body: {
        type: 2,
        items: [
          { type: 3, value: 'Hi, ' },
          { type: 4, key: 'name' }
        ]
      }
    })
  }
  const short = {
    plain: () => ({ t: 0, b: { t: 2, i: [{ t: 3 }], s: 'Welcome' } }),
    named: () => ({
      t: 0,
      b: {
        t: 2,
        i: [
          { t: 3, v: 'Hi, ' },
          { t: 4, k: 'name' }
        ]
      }
    })
  }

  test.each([
    ['long names', long, long],
    ['short names', short, short],
    ['short names, then long names', short, long],
    ['long names, then short names', long, short]
  ])('overrides the old one: %s', (_, from, to) => {
    const destination = { hello: { ...from.plain(), cacheKey: 'key', start: 0 } }
    const source = { hello: to.named() }

    deepCopy(source, destination)

    expect(destination).toEqual({ hello: to.named() })
    // without retaining source references
    expect(source).toEqual({ hello: to.named() })
    expect(Object.values(destination.hello)[1]).not.toBe(Object.values(source.hello)[1])
  })

  test('keeps the nested messages', () => {
    const destination = {
      hello: { ...short.plain(), kept: short.plain(), deep: { over: short.plain() } }
    }

    deepCopy(
      { hello: { ...short.named(), deep: { over: short.named() }, added: short.plain() } },
      destination
    )

    expect(destination).toEqual({
      hello: {
        ...short.named(),
        kept: short.plain(),
        deep: { over: short.named() },
        added: short.plain()
      }
    })
  })

  test('sets a new object for a message over nested messages', () => {
    const sub = { a: 'A' }
    const hello: Record<string, any> = { kept: short.plain(), deep: { a: 'A' }, sub }
    const destination: Record<string, any> = { hello }

    deepCopy(
      { hello: { ...short.named(), deep: { b: 'B' }, sub: short.named() } },
      reactive(destination)
    )

    expect(destination).toEqual({
      hello: {
        ...short.named(),
        kept: short.plain(),
        deep: { a: 'A', b: 'B' },
        sub: { ...short.named(), a: 'A' }
      }
    })
    // Vue does not notice a message that is written into the old object
    expect(destination.hello).not.toBe(hello)
    expect(destination.hello.sub).not.toBe(sub)
    // the nested messages are not copied
    expect(destination.hello.deep).toBe(hello.deep)
  })

  test.each([
    ['a frozen object', (parent: object) => Object.freeze(parent)],
    // the module namespaces of bundlers
    [
      'an object with a getter',
      (parent: any) =>
        Object.defineProperty({}, 'hello', { enumerable: true, get: () => parent.hello })
    ]
  ])('merges a message over nested messages in %s', (_, create) => {
    const destination: any = create({ hello: { kept: 'Kept', sub: 'Sub' } })

    deepCopy({ hello: { ...short.named(), sub: 'New' } }, reactive(destination))

    expect(destination.hello).toEqual({ ...short.named(), kept: 'Kept', sub: 'New' })
  })

  test('sets a new object for a message over nested messages if there is an error', () => {
    const source = { hello: short.named(), frozen: { sub: 'New' } }
    const old = [{ sub: 'Sub' }, { sub: 'Sub' }]
    const destination = { hello: old[0], frozen: Object.freeze({ sub: 'Sub' }) }
    const next = { hello: old[1] }

    expect(() => deepCopy(source, reactive(destination))).toThrow(TypeError)

    expect(destination.hello).not.toBe(old[0])
    expect(destination.hello).toEqual({ ...short.named(), sub: 'Sub' })

    // the next merge is not a part of the one with the error
    deepCopy(source, reactive(next))
    expect(next.hello).not.toBe(old[1])
  })

  test.each([
    ['it is not reactive', {}],
    ['a message has the name of the flag of Vue', { __v_isReactive: 'Message' }]
  ])('merges a message into the same object if %s', (_, more) => {
    const hello = { kept: 'Kept' }
    const destination = { hello, ...more }

    deepCopy({ hello: short.named() }, destination)

    expect(destination.hello).toBe(hello)
    expect(hello).toEqual({ ...short.named(), kept: 'Kept' })
  })

  test('keeps a frozen object that a message can not be merged into', () => {
    const hello = Object.freeze({ deep: { a: 'A' } })
    const destination = reactive({ hello })

    expect(() => deepCopy({ hello: short.named() }, destination)).toThrow(TypeError)

    expect(toRaw(destination).hello).toBe(hello)
    expect(destination.hello.deep.a).toBe('A')
  })

  test.each([
    ['setting one of them throws', {}, 'one of them'],
    // the first error is thrown
    ['the merge throws too', { frozen: { sub: 'New' } }, 'read only']
  ])('sets the other new objects if %s', (_, more, message) => {
    const old = { a: { sub: 'Sub' }, b: { sub: 'Sub' }, c: { sub: 'Sub' } }
    const destination = { ...old, frozen: Object.freeze({ sub: 'Sub' }) }
    Object.defineProperty(destination, 'b', {
      enumerable: true,
      get: () => old.b,
      set() {
        throw new Error('one of them')
      }
    })
    const source = { a: short.named(), b: short.named(), c: short.named(), ...more }

    expect(() => deepCopy(source, reactive(destination))).toThrow(message)

    expect(destination.a).not.toBe(old.a)
    expect(destination.c).not.toBe(old.c)
  })

  test('walks deep chains of messages over nested messages iteratively', () => {
    const chain = (props: object) => {
      let node: Record<string, any> = {}
      for (let i = 0; i < 10000; i++) {
        node = { ...props, child: node }
      }
      return node
    }
    const destination = { hello: chain({ kept: 'Kept' }) }

    deepCopy({ hello: chain(short.plain()) }, reactive(destination))

    let merged = 0
    for (let node = destination.hello; node.child; node = node.child) {
      if (node.t === 0 && node.kept === 'Kept') {
        merged++
      }
    }
    expect(merged).toBe(10000)
  })

  test('keeps the message if only nested messages are merged into it', () => {
    const destination = { hello: short.plain() }
    deepCopy({ hello: { sub: short.named() } }, destination)
    expect(destination).toEqual({ hello: { ...short.plain(), sub: short.named() } })
  })

  test('keeps the message if the same object comes again', () => {
    const messages = { hello: { ...short.named(), sub: short.plain() } }
    deepCopy(messages, messages)
    expect(messages).toEqual({ hello: { ...short.named(), sub: short.plain() } })
  })

  test('merges messages that only have the same keys as a message AST', () => {
    const destination = { form: { t: 'Title', b: { s: 'Save' }, type: 'Type' } }
    deepCopy({ form: { t: short.plain(), b: { i: 'Info' } } }, destination)
    expect(destination).toEqual({
      form: { t: short.plain(), b: { s: 'Save', i: 'Info' }, type: 'Type' }
    })
  })
})
