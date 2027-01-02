/**
 * @vitest-environment jsdom
 */

import {
  createComponent,
  createVaporApp,
  defineVaporComponent,
  nextTick,
  ref,
  renderEffect,
  vaporInteropPlugin
} from 'vue'
import { I18nT } from '../src/components'
import { I18nErrorCodes, errorMessages } from '../src/errors'
import { createI18n, useI18n } from '../src/i18n'

import type { MissingHandler } from '../src/composer'

test('uses useI18n() in a Vapor component', async () => {
  const container = document.createElement('div')
  const missing = vi.fn<MissingHandler>()
  const i18n = createI18n({
    locale: 'en',
    missing,
    messages: {
      en: { hello: 'Hello' },
      ja: { hello: 'こんにちは' }
    }
  })
  let duplicateError: string | undefined
  const App = defineVaporComponent({
    setup() {
      const local = useI18n({
        messages: {
          en: { hello: 'Hello from Vapor' },
          ja: { hello: 'Vaporからこんにちは' }
        }
      })
      // the uid of the instance detects a second call in the same component
      try {
        useI18n({ messages: {} })
      } catch (error) {
        duplicateError = (error as Error).message
      }
      const global = useI18n({ useScope: 'global' })
      const element = document.createElement('p')

      renderEffect(() => {
        element.textContent = `${local.t('hello')} / ${global.t('hello')} / ${global.t('nothing')}`
      })

      return element
    }
  })
  const app = createVaporApp(App)

  app.use(i18n)
  app.mount(container)

  expect(duplicateError).toBe(errorMessages[I18nErrorCodes.DUPLICATE_USE_I18N_CALLING])
  expect(container.innerHTML).toBe('<p>Hello from Vapor / Hello / nothing</p>')
  // the 3rd argument of the missing handler is the uid of the current instance
  expect(missing).toHaveBeenCalledWith('en', 'nothing', expect.any(Number), 'translate')

  i18n.global.locale.value = 'ja'
  await nextTick()
  expect(container.innerHTML).toBe('<p>Vaporからこんにちは / こんにちは / nothing</p>')

  app.unmount()
})

test('uses a slot of a Vapor component in two places of `<i18n-t>`', async () => {
  const container = document.createElement('div')
  const i18n = createI18n({
    locale: 'en',
    messages: { en: { dear: 'Dear {name}, {name}!' } }
  })
  const name = ref('Bob')
  const App = defineVaporComponent({
    setup: () =>
      createComponent(
        I18nT as any,
        { keypath: 'dear', tag: 'p', scope: 'global' },
        {
          name: () => {
            const element = document.createElement('b')
            renderEffect(() => {
              element.textContent = name.value
            })
            return element
          }
        }
      )
  })
  const app = createVaporApp(App)

  app.use(vaporInteropPlugin)
  app.use(i18n)
  app.mount(container)
  expect(container.textContent).toBe('Dear Bob, Bob!')

  name.value = 'Al'
  await nextTick()
  expect(container.textContent).toBe('Dear Al, Al!')

  app.unmount()
})
