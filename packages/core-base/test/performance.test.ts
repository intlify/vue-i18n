/**
 * @vitest-environment jsdom
 */

import { baseCompile } from '@intlify/message-compiler'
import { createEmitter } from '@intlify/shared'
import { createCoreContext, translate } from '../src'
import { compile } from '../src/compilation'

import type {
  IntlifyDevToolsEmitterHooks,
  VueDevToolsEmitterEvents
} from '@intlify/devtools-types'
import type { WildcardEventHandler } from '@intlify/shared'

afterEach(() => {
  vi.restoreAllMocks()
})

test('does not measure translation timeline without devtools emitter', () => {
  const now = vi.spyOn(window.performance, 'now')
  const ctx = createCoreContext({
    locale: 'en',
    messageCompiler: compile,
    messages: {
      en: {
        hello: 'Hello {name}!'
      }
    }
  })

  expect(translate(ctx, 'hello', { name: 'DIO' })).toEqual('Hello DIO!')
  expect(now).not.toHaveBeenCalled()
})

test('measures translation timeline with devtools emitter', () => {
  let timestamp = 0
  const now = vi
    .spyOn(window.performance, 'now')
    .mockImplementation(() => ++timestamp)
  const emitter = createEmitter<IntlifyDevToolsEmitterHooks>()
  const events: string[] = []
  // @ts-ignore -- for testing purposes, we ignore the type error of the emitter
  emitter.on('*', type => {
    events.push(type)
  })

  const ctx = createCoreContext({
    locale: 'en',
    messageCompiler: compile,
    messages: {
      en: {
        hello: 'Hi {name}!'
      }
    },
    __v_emitter: emitter
  })

  expect(translate(ctx, 'hello', { name: 'DIO' })).toEqual('Hi DIO!')
  expect(now).toHaveBeenCalled()
  expect(events).toContain('message-resolve')
  expect(events).toContain('message-compilation')
  expect(events).toContain('message-evaluation')
})

test('groups the timeline events by the key of messages with the same source', () => {
  let timestamp = 0
  vi.spyOn(window.performance, 'now').mockImplementation(() => ++timestamp)
  const emitter = createEmitter<VueDevToolsEmitterEvents>()
  const groups: [keyof VueDevToolsEmitterEvents, string | undefined][] = []
  const onEvent: WildcardEventHandler<VueDevToolsEmitterEvents> = (
    event,
    payload
  ) => {
    groups.push([event, payload?.groupId])
  }
  emitter.on('*', onEvent)

  const ctx = createCoreContext({
    locale: 'en',
    messageCompiler: compile,
    messages: {
      en: { hello: 'Hello!', greeting: 'Hello!' }
    },
    __v_emitter: emitter
  })

  translate(ctx, 'hello')
  translate(ctx, 'greeting')
  translate(ctx, 'hello')

  expect(groups.filter(([event]) => event !== 'message-resolve')).toEqual([
    ['message-compilation', 'translate:hello'],
    ['message-evaluation', 'translate:hello'],
    ['message-compilation', 'translate:greeting'],
    ['message-evaluation', 'translate:greeting'],
    ['message-compilation', 'translate:hello'],
    ['message-evaluation', 'translate:hello']
  ])
})

test('emits the evaluation of a static message', () => {
  let timestamp = 0
  vi.spyOn(window.performance, 'now').mockImplementation(() => ++timestamp)
  const emitter = createEmitter<VueDevToolsEmitterEvents>()
  const events: (keyof VueDevToolsEmitterEvents)[] = []
  const onEvent: WildcardEventHandler<VueDevToolsEmitterEvents> = event => {
    events.push(event)
  }
  emitter.on('*', onEvent)
  // the cache key keeps the compiled message
  const { ast } = baseCompile('Hello!', {
    jit: true,
    location: false,
    onCacheKey: source => `static:${source}`
  })

  const ctx = createCoreContext({
    locale: 'en',
    messageCompiler: compile,
    messages: {
      en: { hello: ast }
    },
    __v_emitter: emitter
  })

  expect(translate(ctx, 'hello')).toEqual('Hello!')
  expect(events).toEqual([
    'message-resolve',
    'message-compilation',
    'message-evaluation'
  ])
})
