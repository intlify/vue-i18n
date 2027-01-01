/**
 * @vitest-environment jsdom
 */

import {
  compile,
  fallbackWithLocaleChain,
  registerLocaleFallbacker,
  registerMessageCompiler,
  registerMessageResolver,
  resolveValue
} from '@intlify/core-base'
import {
  defineComponent,
  h,
  nextTick,
  ref,
  SetupContext,
  VNodeChild
} from 'vue'
import { createI18n, useI18n } from '../../src/index'
import { mount } from '../helper'

import type { Path, PathValue } from '@intlify/core-base'
import type { Ref } from 'vue'

const messages = {
  en: {
    message: {
      hello: 'hello',
      language: 'English',
      quantity: 'Quantity',
      list: 'hello, {0}!',
      list_multi: 'hello, {0}! Do you like {1}?',
      named: 'hello, {name}!',
      linked: '@:message.named How are you?',
      plural: 'no bananas | {n} banana | {n} bananas'
    }
  },
  ja: {
    message: {
      hello: 'こんにちは',
      language: '日本語',
      list: 'こんにちは、{0}！',
      named: 'こんにちは、{name}！',
      linked: '@:message.named ごきげんいかが？'
    }
  }
}

beforeAll(() => {
  registerMessageCompiler(compile)
  registerMessageResolver(resolveValue)
  registerLocaleFallbacker(fallbackWithLocaleChain)
})

let org: any // eslint-disable-line @typescript-eslint/no-explicit-any
let spy: any // eslint-disable-line @typescript-eslint/no-explicit-any
beforeEach(() => {
  org = console.warn
  spy = vi.fn()
  console.warn = spy
})
afterEach(() => {
  console.warn = org
})

test('slot contents', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages
  })

  const App = defineComponent({
    template: `
<i18n-t tag="p" class="name" keypath="message.named">
  <template #name>
    <span>kazupon</span>
  </template>
</i18n-t>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(
    `<p class="name">hello, <span>kazupon</span>!</p>`
  )
})

test('slot contents with escapeParameter', async () => {
  const i18n = createI18n({
    locale: 'en',
    escapeParameter: true,
    messages
  })

  const App = defineComponent({
    template: `
<i18n-t tag="p" class="name" keypath="message.named">
  <template #name>
    <span>kazupon</span>
  </template>
</i18n-t>
`
  })
  const wrapper = await mount(App, i18n)

  // the slots are VNodes, so they are rendered as they are, not as escaped text
  expect(wrapper.html()).toEqual(
    `<p class="name">hello, <span>kazupon</span>!</p>`
  )
})

test('slot contents with escapeParameter of the global scope in a local scope', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    escapeParameter: true,
    messages: {}
  })

  const App = defineComponent({
    setup() {
      useI18n({ messages })
      return {}
    },
    template: `
<i18n-t tag="p" class="name" keypath="message.named">
  <template #name>
    <span>kazupon</span>
  </template>
</i18n-t>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(
    `<p class="name">hello, <span>kazupon</span>!</p>`
  )
})

test('DOM contents', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    messages
  })

  const App = defineComponent({
    setup() {
      return { ...useI18n() }
    },
    template: `
<i18n-t keypath="message.list" locale="en">
  <span class="lang">
    {{ t('message.language', {}, { locale: 'en' }) }}
  </span>
</i18n-t>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(`hello, <span class="lang">English</span>!`)
})

test('linked contents', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    messages
  })

  const App = defineComponent({
    setup() {
      return { ...useI18n() }
    },
    template: `
<i18n-t keypath="message.linked">
  <template #name>
    <span>かずぽん</span>
  </template>
</i18n-t>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(`hello, <span>かずぽん</span>! How are you?`)
})

test('linked contents that are empty', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    // a modifier gets a vnode here
    modifiers: {
      shout: (val: any) => ({
        ...val,
        children: val.children && `${val.children}!`
      })
    },
    messages: {
      en: {
        text: 'text',
        empty: '',
        emptyFunction: () => '',
        linkedText: '(@:text)',
        linkedEmpty: '(@:empty)',
        linkedFunction: '(@:emptyFunction)',
        modifiedText: '(@.shout:text)',
        modifiedEmpty: '(@.shout:empty)',
        modifiedFunction: '(@.shout:emptyFunction)'
      }
    }
  })

  const App = defineComponent({
    template: `
<i18n-t tag="p" keypath="linkedText" />
<i18n-t tag="p" keypath="linkedEmpty" />
<i18n-t tag="p" keypath="linkedFunction" />
<i18n-t tag="p" keypath="modifiedText" />
<i18n-t tag="p" keypath="modifiedEmpty" />
<i18n-t tag="p" keypath="modifiedFunction" />
`
  })
  const wrapper = await mount(App, i18n)

  const texts = Array.from(
    wrapper.rootEl.querySelectorAll('p'),
    p => p.textContent
  )
  expect(texts).toEqual(['(text)', '()', '()', '(text!)', '()', '()'])
})

test('plural contents', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    messages
  })

  const App = defineComponent({
    setup() {
      const count = ref(2)
      return { ...useI18n(), count }
    },
    template: `
<i18n-t keypath="message.plural" locale="en" :plural="count">
  <template #n>
    <b>{{ count }}</b>
  </template>
</i18n-t>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(`<b>2</b> bananas`)
})

test('linked plural contents in a fallback locale', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'ja',
    fallbackLocale: 'en',
    missingWarn: false,
    fallbackWarn: false,
    // the same form for every number
    pluralRules: { ja: () => 0 },
    messages: {
      ja: { link: '(@:cars)' },
      en: { cars: '{n} car | {n} cars' }
    }
  })

  const App = defineComponent({
    template: `
<i18n-t tag="p" keypath="cars" :plural="2" />
<i18n-t tag="p" keypath="link" :plural="2" />
<i18n-t tag="p" keypath="link" :plural="2"><template #n><b>2</b></template></i18n-t>
`
  })
  const wrapper = await mount(App, i18n)

  const contents = Array.from(
    wrapper.rootEl.querySelectorAll('p'),
    p => p.innerHTML
  )
  expect(contents).toEqual(['2 cars', '(2 cars)', '(<b>2</b> cars)'])
})

test('scope', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        global: 'this is global'
      }
    }
  })

  const Child = defineComponent({
    template: `
<i18n-t keypath="global" scope="global">
  <p>Child</p>
</i18n-t>
`
  })

  const Container = defineComponent({
    components: {
      Child
    },
    template: `
<i18n-t keypath="root">
  <p>Container</p>
</i18n-t>
<Child>
`
  })

  const App = defineComponent({
    components: {
      Container
    },
    setup() {
      return {
        ...useI18n({
          locale: 'en',
          messages: {
            en: {
              root: 'this is root'
            }
          }
        })
      }
    },
    template: `<Container>`
  })

  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(`this is rootthis is global`)
})

test('the messages of the global scope come before the key of fallbackFormat', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        named: 'hello, {name}!'
      }
    }
  })

  const App = defineComponent({
    setup() {
      useI18n({
        fallbackFormat: true,
        messages: {
          en: {}
        }
      })
      return {}
    },
    template: `
<i18n-t tag="p" keypath="named">
  <template #name><span>kazupon</span></template>
</i18n-t>
<i18n-t tag="p" keypath="nothing {name}">
  <template #name><span>kazupon</span></template>
</i18n-t>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(
    `<p>hello, <span>kazupon</span>!</p><p>nothing <span>kazupon</span></p>`
  )
})

test('component', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages
  })

  const MyComponent = defineComponent({
    setup(props, context: SetupContext) {
      return (): VNodeChild => h('p', context.slots.default!())
    }
  })

  const App = defineComponent({
    data: () => ({ MyComponent }),
    template: `
<i18n-t :tag="MyComponent" class="name" keypath="message.named">
  <template #name>
    <span>kazupon</span>
  </template>
</i18n-t>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(
    `<p class="name">hello, <span>kazupon</span>!</p>`
  )
  expect(spy).not.toHaveBeenCalledWith(
    expect.stringContaining('Non-function value encountered for default slot')
  )
})

test('message resolver', async () => {
  const mockMessageResolver = vi.fn()
  mockMessageResolver.mockImplementation(
    (obj: unknown, path: Path): PathValue => {
      const msg = (obj as any)[path] // eslint-disable-line @typescript-eslint/no-explicit-any
      return msg != null ? msg : null
    }
  )
  const en = {
    'message.named': 'hello, {name}!'
  }
  const i18n = createI18n({
    locale: 'en',
    messageResolver: mockMessageResolver,
    messages: { en }
  })

  const MyComponent = defineComponent({
    setup(props, context: SetupContext) {
      return (): VNodeChild => h('p', context.slots.default!())
    }
  })

  const App = defineComponent({
    data: () => ({ MyComponent }),
    template: `
<i18n-t :tag="MyComponent" class="name" keypath="message.named">
  <template #name>
    <span>kazupon</span>
  </template>
</i18n-t>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(
    `<p class="name">hello, <span>kazupon</span>!</p>`
  )
  expect(mockMessageResolver).toHaveBeenCalledTimes(1)
  expect(mockMessageResolver.mock.calls[0][0]).toEqual(en)
  expect(mockMessageResolver.mock.calls[0][1]).toEqual('message.named')
})

test('v-if / v-else', async () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    messages
  })

  let toggle: Ref<boolean>
  const App = defineComponent({
    setup() {
      useI18n()
      toggle = ref(true)
      return { toggle }
    },
    template: `
<i18n-t tag="p" class="name" keypath="message.named">
  <template #name>
    <span v-if="toggle">kazupon</span>
    <span v-else="toggle">kazu_pon</span>
  </template>
</i18n-t>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(
    `<p class="name">hello, <span>kazupon</span>!</p>`
  )

  toggle!.value = false
  await nextTick()
  expect(wrapper.html()).toEqual(
    `<p class="name">hello, <span>kazu_pon</span>!</p>`
  )
})

test('vue/core slot changing', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages
  })

  const App = defineComponent({
    setup() {
      const { t, locale } = useI18n()
      return { t, locale }
    },
    template: `<h1>{{ t('hello') }}</h1>
<form>
  <label>{{ t('language') }}: </label>
  <select v-model="locale">
    <option value="en">en</option>
    <option value="ja">ja</option>
  </select>

  <br />
  First slot <br />
  <i18n-t tag="div" keypath="with_single_slot">
    <template #name>
      <h1>name</h1>
    </template>
  </i18n-t>

  <br />
  Second slot <br />
  <i18n-t tag="div" keypath="with_double_slot">
    <template #a>
      <h1>a</h1>
    </template>

    <template #blaha>
      <h1>b</h1>
    </template>

    <template> testa </template>
  </i18n-t>
</form>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(
    `<h1>hello</h1><form><label>language: </label><select><option value="en">en</option><option value="ja">ja</option></select><br> First slot <br><div>with_single_slot</div><br> Second slot <br><div>with_double_slot</div></form>`
  )
})

test('a local scope of useI18n in the Legacy API mode', async () => {
  const i18n = createI18n({
    legacy: true,
    locale: 'en',
    messages: {}
  })

  const App = defineComponent({
    setup() {
      useI18n({ useScope: 'local', fallbackFormat: true, messages })
      return {}
    },
    template: `
<i18n-t tag="p" keypath="message.named">
  <template #name><span>kazupon</span></template>
</i18n-t>
<i18n-t tag="p" keypath="nothing {name}">
  <template #name><span>kazupon</span></template>
</i18n-t>
`
  })
  const wrapper = await mount(App, i18n)

  // the messages and the fallbackFormat of the local scope, not of the global scope
  expect(wrapper.html()).toEqual(
    `<p>hello, <span>kazupon</span>!</p><p>nothing <span>kazupon</span></p>`
  )
})
