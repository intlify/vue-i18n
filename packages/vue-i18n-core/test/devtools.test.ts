// Vue Devtools plugin API
import { setupDevtoolsPlugin } from '@vue/devtools-api'
vi.mock('@vue/devtools-api', async () => {
  const actual = await vi.importActual<object>('@vue/devtools-api')
  return {
    ...actual,
    setupDevtoolsPlugin: vi.fn<typeof setupDevtoolsPlugin>()
  }
})

import { createApp } from 'vue'
import { enableDevTools } from '../src/devtools'
import { createI18n } from '../src/i18n'

type Handler = (payload: any) => unknown

function setupDevtools(): Record<string, Handler> {
  const handlers: Record<string, Handler> = {}
  const api = {
    on: new Proxy(
      {},
      {
        get: (_, name: string) => (handler: Handler) => {
          handlers[name] = handler
        }
      }
    ),
    addInspector: () => {},
    addTimelineLayer: () => {},
    unhighlightElement: () => {},
    highlightElement: () => {},
    getComponentInstances: async () => []
  }
  vi.mocked(setupDevtoolsPlugin).mockImplementation((_descriptor, setup) =>
    setup(api as any)
  )
  return handlers
}

test('the inspector of a scope shows the datetime and number formats in their own sections', async () => {
  const handlers = setupDevtools()
  const datetimeFormats = { en: { short: { year: 'numeric' as const } } }
  const numberFormats = {
    en: { currency: { style: 'currency' as const, currency: 'USD' } }
  }
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    datetimeFormats,
    numberFormats
  })
  const app = createApp({})
  expect(await enableDevTools(app, i18n as any)).toBe(true)

  const payload = {
    app,
    inspectorId: 'vue-i18n-resource-inspector',
    nodeId: 'global',
    state: {} as Record<string, unknown>
  }
  await handlers.getInspectorState(payload)

  expect(Object.keys(payload.state)).toEqual([
    'Locale related info',
    'Locale messages info',
    'Datetime formats info',
    'Number formats info'
  ])
  expect(payload.state['Datetime formats info']).toEqual([
    {
      type: 'Datetime formats info',
      key: 'datetimeFormats',
      editable: false,
      value: datetimeFormats
    }
  ])
  expect(payload.state['Number formats info']).toEqual([
    {
      type: 'Number formats info',
      key: 'numberFormats',
      editable: false,
      value: numberFormats
    }
  ])
})
