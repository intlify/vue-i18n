/**
 * @vitest-environment jsdom
 */

// utils
const timing = vi.hoisted(() => ({ available: true, mark: vi.fn(), measure: vi.fn() }))
vi.mock('@intlify/shared', async () => {
  const actual = await vi.importActual<object>('@intlify/shared')
  return {
    ...actual,
    // `@intlify/shared` leaves them undefined without the User Timing API, as in the jsdom environment of Jest
    get mark() {
      return timing.available ? timing.mark : undefined
    },
    get measure() {
      return timing.available ? timing.measure : undefined
    }
  }
})

import { baseCompile } from '@intlify/message-compiler'
import { createEmitter } from '@intlify/shared'
import { compile } from '../src/compilation'
import { createCoreContext } from '../src/context'
import { translate } from '../src/translate'

import type { VueDevToolsEmitterEvents } from '@intlify/devtools-types'
import type { WildcardEventHandler } from '@intlify/shared'
import type { CoreInternalContext } from '../src/context'

afterEach(() => {
  timing.available = true
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

function setup(devtools: boolean) {
  const context = createCoreContext({
    locale: 'en',
    messageCompiler: compile,
    messages: { en: { hello: 'Hello {name}!' } }
  })
  const events: (keyof VueDevToolsEmitterEvents)[] = []
  if (devtools) {
    const emitter = createEmitter<VueDevToolsEmitterEvents>()
    const onEvent: WildcardEventHandler<VueDevToolsEmitterEvents> = event => {
      events.push(event)
    }
    emitter.on('*', onEvent)
    // the composer of vue-i18n sets the emitter in the same way, when the devtools are enabled
    ;(context as unknown as CoreInternalContext).__v_emitter = emitter
  }
  return { context, events }
}

test('does not measure the timeline without the devtools emitter', () => {
  const now = vi.spyOn(window.performance, 'now')
  const { context } = setup(false)

  expect(translate(context, 'hello', { name: 'DIO' })).toEqual('Hello DIO!')
  expect(now).not.toHaveBeenCalled()
  expect(timing.mark).not.toHaveBeenCalled()
  expect(timing.measure).not.toHaveBeenCalled()
})

test('measures the timeline with the devtools emitter', () => {
  const { context, events } = setup(true)

  expect(translate(context, 'hello', { name: 'DIO' })).toEqual('Hello DIO!')
  expect(events).toEqual(['message-resolve', 'message-compilation', 'message-evaluation'])
  expect(timing.mark.mock.calls.flat()).toEqual([
    'intlify-message-resolve-start',
    'intlify-message-resolve-end',
    'intlify-message-compilation-start',
    'intlify-message-compilation-end',
    'intlify-message-evaluation-start',
    'intlify-message-evaluation-end'
  ])
  expect(timing.measure.mock.calls).toEqual([
    ['intlify message resolve', 'intlify-message-resolve-start', 'intlify-message-resolve-end'],
    [
      'intlify message compilation',
      'intlify-message-compilation-start',
      'intlify-message-compilation-end'
    ],
    [
      'intlify message evaluation',
      'intlify-message-evaluation-start',
      'intlify-message-evaluation-end'
    ]
  ])
})

test('groups the timeline events by the key of messages with the same source', () => {
  const context = createCoreContext({
    locale: 'en',
    messageCompiler: compile,
    messages: { en: { hello: 'Hello!', greeting: 'Hello!' } }
  })
  const groups: [keyof VueDevToolsEmitterEvents, string | undefined][] = []
  const emitter = createEmitter<VueDevToolsEmitterEvents>()
  const onEvent: WildcardEventHandler<VueDevToolsEmitterEvents> = (event, payload) => {
    groups.push([event, payload?.groupId])
  }
  emitter.on('*', onEvent)
  ;(context as unknown as CoreInternalContext).__v_emitter = emitter

  translate(context, 'hello')
  translate(context, 'greeting')
  translate(context, 'hello')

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
  const { context, events } = setup(true)
  // optimized like the messages of a production build, the cache key keeps the compiled message
  const { ast } = baseCompile('Hello!', {
    jit: true,
    location: false,
    onCacheKey: source => `static:${source}`
  })
  ;(context.messages.en as Record<string, unknown>).static = ast

  expect(translate(context, 'static' as 'hello')).toEqual('Hello!')
  expect(events).toEqual(['message-resolve', 'message-compilation', 'message-evaluation'])
})

test('measures the timeline without the User Timing API', () => {
  timing.available = false
  const { context, events } = setup(true)

  expect(translate(context, 'hello', { name: 'DIO' })).toEqual('Hello DIO!')
  expect(events).toEqual(['message-resolve', 'message-compilation', 'message-evaluation'])
})
