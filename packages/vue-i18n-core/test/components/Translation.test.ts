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
import { renderToString } from '@vue/server-renderer'
import {
  createSSRApp,
  defineComponent,
  Fragment,
  h,
  nextTick,
  onUnmounted,
  ref,
  SetupContext,
  VNodeChild
} from 'vue'
import { createI18n, I18nT, useI18n } from '../../src/index'
import { compileTemplate, mount } from '../helper'

import type { Path, PathValue } from '@intlify/core-base'
import type { Ref, VNode } from 'vue'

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

describe('linked messages with modifiers', () => {
  const render = async (
    keypath: string,
    slots = '<template #name><b>Bob</b></template>',
    plural = 2
  ) => {
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: {
        en: {
          greeting: 'Dear {name}, WELCOME back',
          apples: "Apples {'|'} Pears",
          lead: '{name} is HERE',
          lower: "Note: @.lower:{'greeting'}!",
          upper: '@.upper:greeting',
          capitalize: '@.capitalize:inner',
          inner: 'hi {name} and all',
          capitalizeSlotFirst: '@.capitalize:welcome',
          welcome: '{name}welcome HOME',
          literal: '@.upper:apples',
          slotFirst: '@.upper:lead',
          nested: '@.upper:lower',
          single: '@.upper:word done',
          word: 'word',
          onlySlot: '@.upper:only',
          only: '{0}',
          wrapDefaultSlot: '@.wrap:only',
          wrapNamedSlot: '@.wrap:onlyName',
          onlyName: '{name}',
          wrapParts: '@.wrap:greeting',
          wrapLink: '@.wrap:link',
          link: '@:greeting',
          exclaimSlot: '@.exclaim:only',
          lowerOnly: '@.lower:greeting',
          upperLower: '@.upper:lowerOnly',
          exclaimLower: '@.exclaim:lowerOnly',
          upperUnknown: '@.upper:unknown',
          upperForms: '@.upper:forms',
          forms: '@.lower:greeting | @.lower:greeting',
          upperFunction: '@.upper:function',
          function: ({ linked, type }: any) =>
            linked('greeting', 'lower', type),
          custom: '@.exclaim:greeting',
          unknown: '@.unknown:greeting',
          plural: '@.upper:cars',
          cars: 'one car for {name} | many cars for {name}'
        }
      },
      modifiers: {
        exclaim: (val: any, type: string) =>
          `${type === 'vnode' ? val.children : val}!`,
        wrap: (val: any, type: string) =>
          type === 'vnode' ? h('mark', [val]) : val
      }
    })
    const App = defineComponent({
      template: `<i18n-t tag="p" keypath="${keypath}" :plural="${plural}">${slots}</i18n-t>`
    })
    const wrapper = await mount(App, i18n)
    return wrapper.html()
  }

  test.each([
    ['lower', '<p>Note: dear <b>Bob</b>, welcome back!</p>'],
    ['upper', '<p>DEAR <b>Bob</b>, WELCOME BACK</p>'],
    ['capitalize', '<p>Hi <b>Bob</b> and all</p>'],
    ['capitalizeSlotFirst', '<p><b>Bob</b>welcome HOME</p>'],
    ['literal', '<p>APPLES | PEARS</p>'],
    ['slotFirst', '<p><b>Bob</b> IS HERE</p>'],
    ['nested', '<p>NOTE: DEAR <b>Bob</b>, WELCOME BACK!</p>'],
    ['single', '<p>WORD done</p>'],
    ['custom', '<p>Dear !<b>Bob</b>, WELCOME back!</p>'],
    ['unknown', '<p>Dear <b>Bob</b>, WELCOME back</p>'],
    ['plural', '<p>MANY CARS FOR <b>Bob</b></p>'],
    // the linked message is only another link with a modifier
    ['upperLower', '<p>DEAR <b>Bob</b>, WELCOME BACK</p>'],
    ['exclaimLower', '<p>dear !<b>Bob</b>, welcome back!</p>'],
    ['upperUnknown', '<p>DEAR <b>Bob</b>, WELCOME BACK</p>'],
    ['upperFunction', '<p>DEAR <b>Bob</b>, WELCOME BACK</p>']
  ])('%s', async (keypath, html) => {
    expect(await render(keypath)).toEqual(html)
  })

  // all the forms are evaluated before one is selected
  test.each([1, 2])(
    'a plural message of links with modifiers: %i',
    async plural => {
      expect(await render('upperForms', undefined, plural)).toEqual(
        '<p>DEAR <b>Bob</b>, WELCOME BACK</p>'
      )
    }
  )

  test.each([
    ['an empty text', '{{ "" }}'],
    ['a comment', '<i v-if="false" />']
  ])('capitalize after %s', async (_, content) => {
    expect(
      await render(
        'capitalizeSlotFirst',
        `<template #name>${content}</template>`
      )
    ).toMatch(/^<p>(?:<!--v-if-->)?Welcome HOME<\/p>$/)
  })

  test.each([
    // the built-in modifiers return only the text of an element
    ['an element', '<b>Bob</b>', '<p>BOB</p>'],
    ['an element without children', '<br>', '<p><br></p>'],
    [
      'a component',
      '<component :is="{ render: () => \'Bob\' }" />',
      '<p>Bob</p>'
    ],
    ['a text', 'Bob', '<p>BOB</p>']
  ])('only %s from the default slot', async (_, content, html) => {
    expect(await render('onlySlot', content)).toEqual(html)
  })

  // a modifier gets the only part of a message as it is
  test.each([
    ['wrapDefaultSlot', '<b>Bob</b>', '<p><mark><b>Bob</b></mark></p>'],
    [
      'wrapDefaultSlot',
      '<component :is="{ render: () => \'Bob\' }" />',
      '<p><mark>Bob</mark></p>'
    ],
    [
      'wrapNamedSlot',
      '<template #name><b>Bob</b></template>',
      '<p><mark><b>Bob</b></mark></p>'
    ],
    [
      'wrapParts',
      '<template #name><b>Bob</b></template>',
      '<p><mark>Dear </mark><b>Bob</b><mark>, WELCOME back</mark></p>'
    ],
    [
      'wrapLink',
      '<template #name><b>Bob</b></template>',
      '<p><mark>Dear <b>Bob</b>, WELCOME back</mark></p>'
    ]
  ])('a custom modifier with vnodes: %s %s', async (keypath, slots, html) => {
    expect(await render(keypath, slots)).toEqual(html)
  })

  test('without the slot', async () => {
    // a custom modifier is not called
    expect(await render('exclaimSlot', '')).toEqual('<p><!----></p>')
    expect(await render('slotFirst', '')).toEqual('<p><!----> IS HERE</p>')
  })

  // the types of the vnodes are not registered symbols before Vue 3.3
  test('the types of the vnodes come from Vue', async () => {
    const symbolFor = vi.spyOn(Symbol, 'for').mockImplementation(() => Symbol())
    const html = await render(
      'upper',
      `<template #name>Bob<i v-if="false" /><template v-for="name in ['Al']">{{ name }} <b>x</b></template></template>`
    ).finally(() => symbolFor.mockRestore())
    expect(html).toEqual('<p>DEAR BOB<!--v-if-->AL <b>x</b>, WELCOME BACK</p>')
  })

  test('text in a fragment of a slot', async () => {
    expect(
      await render(
        'upper',
        `<template #name><template v-for="name in ['Bob', 'Al']">{{ name }} <b>x</b></template></template>`
      )
    ).toEqual('<p>DEAR BOB <b>x</b>AL <b>x</b>, WELCOME BACK</p>')
  })

  test('keyed fragments of a slot keep their elements in a new order', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: { greeting: 'dear {names}', upper: '@.upper:greeting' } }
    })
    const names = ref(['Bob', 'Al'])
    const App = defineComponent({
      setup: () => ({ names }),
      template: `<i18n-t tag="p" keypath="upper"><template #names><template v-for="name in names" :key="name">{{ name }}<input></template></template></i18n-t>`
    })
    const wrapper = await mount(App, i18n)
    const [bob, al] = wrapper.rootEl.querySelectorAll('input')

    names.value = ['Al', 'Bob', 'Cy']
    await nextTick()

    const inputs = wrapper.rootEl.querySelectorAll('input')
    expect(wrapper.html()).toEqual('<p>DEAR AL<input>BOB<input>CY<input></p>')
    expect(inputs[0]).toBe(al)
    expect(inputs[1]).toBe(bob)
  })

  test('text and comments in a slot', async () => {
    expect(
      await render('upper', '<template #name>Bob<i v-if="false" /></template>')
    ).toEqual('<p>DEAR BOB<!--v-if-->, WELCOME BACK</p>')
  })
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

// the order of the slots in a message can change with the locale and the plural
// number
describe('slots in another order', () => {
  const terms = `<a href="/terms" @click.prevent="open('terms')">{{ names.terms }}</a>`
  const privacy = `<a href="/privacy" @click.prevent="open('privacy')">{{ names.privacy }}</a>`
  const named = `<template #terms>${terms}</template><template #privacy>${privacy}</template>`
  const unnamed = terms + privacy

  // for each link, its text, its address and what a click on it opens
  const links = { t: 'Terms /terms terms', p: 'Privacy /privacy privacy' }
  const linksOf = (order: string) =>
    order.split('').map(link => links[link as 't' | 'p'])

  const render = async (slots: string, en: unknown, ja = en) => {
    const linked = { terms: 'the {terms}', privacy: 'the {privacy}' }
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: {
        en: { message: en, ...linked },
        ja: { message: ja, ...linked }
      } as any
    })
    const count = ref(1)
    let opened = ''
    const wrapper = await mount(
      defineComponent({
        setup: () => ({
          count,
          names: { terms: 'Terms', privacy: 'Privacy' },
          open: (page: string) => (opened = page)
        }),
        render: compileTemplate(
          `<i18n-t keypath="message" tag="p" :plural="count">${slots}</i18n-t>`
        )
      }),
      i18n
    )
    const elements = () => [...wrapper.rootEl.querySelectorAll('a')]
    const readLinks = () =>
      elements().map(a => {
        a.click()
        return `${a.textContent} ${a.getAttribute('href')} ${opened}`
      })
    return { i18n, count, elements, readLinks }
  }

  test.each<[string, string, unknown, string, unknown, string]>([
    [
      'named slots',
      named,
      'Read {terms} and {privacy}',
      'tp',
      '{privacy}, {terms}',
      'pt'
    ],
    ['the default slot', unnamed, 'Read {0} and {1}', 'tp', '{1}, {0}', 'pt'],
    [
      'linked messages',
      named,
      '@:terms and @:privacy',
      'tp',
      '@:privacy , @:terms',
      'pt'
    ],
    [
      'linked messages with a modifier',
      named,
      '@.upper:terms and @.upper:privacy',
      'tp',
      '@.upper:privacy , @.upper:terms',
      'pt'
    ]
  ])('%s', async (_, slots, en, enLinks, ja, jaLinks) => {
    const { i18n, readLinks } = await render(slots, en, ja)
    expect(readLinks()).toEqual(linksOf(enLinks))

    i18n.global.locale.value = 'ja'
    await nextTick()
    expect(readLinks()).toEqual(linksOf(jaLinks))

    i18n.global.locale.value = 'en'
    await nextTick()
    expect(readLinks()).toEqual(linksOf(enLinks))
  })

  test.each<[string, string, unknown, unknown]>([
    [
      'named slots',
      named,
      '{terms}{terms}{privacy}{privacy}',
      '{privacy}{privacy}{terms}{terms}'
    ],
    ['the default slot', unnamed, '{0}{0}{1}{1}', '{1}{1}{0}{0}'],
    [
      'message functions',
      unnamed,
      ({ list }: any) => [list(0), list(0), list(1), list(1)],
      ({ list }: any) => [list(1), list(1), list(0), list(0)]
    ]
  ])('the elements move with their slots: %s', async (_, slots, en, ja) => {
    const { i18n, elements, readLinks } = await render(slots, en, ja)
    const before = elements()
    expect(readLinks()).toEqual(linksOf('ttpp'))

    i18n.global.locale.value = 'ja'
    await nextTick()
    expect(readLinks()).toEqual(linksOf('pptt'))
    expect(elements().map(a => before.indexOf(a))).toEqual([2, 3, 0, 1])
  })

  test('another slot in a plural form', async () => {
    const { count, readLinks } = await render(
      named,
      'Read {terms} | Read {privacy}'
    )
    expect(readLinks()).toEqual(linksOf('t'))

    count.value = 2
    await nextTick()
    expect(readLinks()).toEqual(linksOf('p'))
  })

  test.each([
    ['a named slot', '{link}', 'link', terms, privacy],
    [
      'the default slot',
      '{0}',
      'default',
      `<i>${terms}</i>`,
      `<i>${privacy}</i>`
    ]
  ])('v-if / v-else on %s', async (_, message, name, first, second) => {
    const { count, elements, readLinks } = await render(
      `<template v-if="count === 1" #${name}>${first}</template><template v-else #${name}>${second}</template>`,
      `${message}${message}`
    )
    const before = elements()
    expect(readLinks()).toEqual(linksOf('tt'))

    count.value = 2
    await nextTick()
    expect(readLinks()).toEqual(linksOf('pp'))
    expect(elements().map(a => before.indexOf(a))).toEqual([-1, -1])
  })

  test('components keep their props and their state', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: {
        en: { send: 'Send {amount} to {person}' },
        ja: { send: '{person}, {amount}' }
      }
    })
    const unmounted = vi.fn<() => void>()
    const Field = defineComponent({
      inheritAttrs: false,
      setup(_, { attrs }) {
        const count = ref(0)
        onUnmounted(unmounted)
        return () =>
          h(
            'b',
            { onClick: () => count.value++ },
            [attrs.name, attrs.label, count.value].join('')
          )
      }
    })
    const wrapper = await mount(
      defineComponent({
        components: { Field },
        setup: () => ({ labels: ['A', 'P'] }),
        render: compileTemplate(
          `<i18n-t keypath="send" tag="p">
            <template #amount><Field name="amount" :label="labels[0]" /></template>
            <template #person><Field name="person" :label="labels[1]" /></template>
          </i18n-t>`
        )
      }),
      i18n
    )
    wrapper.rootEl.querySelector('b')!.click()
    await nextTick()
    expect(wrapper.html()).toEqual(
      '<p>Send <b>amountA1</b> to <b>personP0</b></p>'
    )

    i18n.global.locale.value = 'ja'
    await nextTick()
    expect(wrapper.html()).toEqual('<p><b>personP0</b>, <b>amountA1</b></p>')
    expect(unmounted).not.toHaveBeenCalled()
  })

  test('the keys of the vnodes in the default slot', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: { list: '{0}, {1}' } }
    })
    const ids = ref(['a', 'b'])
    const wrapper = await mount(
      defineComponent({
        setup: () => ({ ids }),
        template: `<i18n-t keypath="list" tag="p"><b v-for="id in ids" :key="id">{{ id }}</b></i18n-t>`
      }),
      i18n
    )
    const [a, b] = wrapper.rootEl.querySelectorAll('b')

    ids.value = ['b', 'a']
    await nextTick()
    expect(wrapper.html()).toEqual('<p><b>b</b>, <b>a</b></p>')
    expect([...wrapper.rootEl.querySelectorAll('b')]).toEqual([b, a])
  })
})

describe('a slot in two places of a message', () => {
  const render = async (slots: string, message: unknown, options = {}) => {
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: { message, link: '{name}', dear: 'dear {name}' } } as any,
      ...options
    })
    const n = ref(1)
    const wrapper = await mount(
      defineComponent({
        setup: () => ({ n }),
        template: `<i18n-t keypath="message" tag="p" :plural="2">${slots}</i18n-t>`
      }),
      i18n
    )
    return { n, wrapper }
  }

  // `#` is the content of the slot
  test.each<[string, unknown, string, object?]>([
    ['named', '{name}, {name}', '#, #'],
    ['a linked message', '{name} and @:link', '# and #'],
    ['linked messages with a modifier', '@.upper:link , @.upper:link', '# , #'],
    ['a plural message', '{name} | {name}, {name}', '#, #'],
    ['escapeParameter', '{name}, {name}', '#, #', { escapeParameter: true }],
    [
      'a message function with `named`',
      ({ named, normalize }: any) =>
        normalize([named('name'), ' / ', named('name')]),
      '# / #'
    ],
    [
      'a message function with `values`',
      ({ values }: any) => [values.name, ' / ', values.name],
      '# / #'
    ]
  ])('%s', async (_, message, expected, options) => {
    const { n, wrapper } = await render(
      '<template #name><a><b>{{ n }}</b></a></template>',
      message,
      options
    )
    for (const value of [1, 2, 3]) {
      n.value = value
      await nextTick()
      expect(wrapper.html()).toEqual(
        `<p>${expected.replaceAll('#', `<a><b>${value}</b></a>`)}</p>`
      )
    }
  })

  test.each([
    ['v-for in an element', '<a><b v-for="i in n" :key="i">{{ i }}</b></a>'],
    [
      'v-if / v-else',
      '<b v-if="n === 1">{{ n }}</b><template v-else>{{ n }}<i>i</i></template>'
    ]
  ])('%s', async (_, content) => {
    const { n, wrapper } = await render(
      `<template #name>${content}</template>`,
      '{name}, {name}'
    )
    for (const value of [1, 2, 3]) {
      n.value = value
      await nextTick()
      const [first, second] = wrapper
        .html()
        .replace(/<\/?p>/g, '')
        .split(', ')
      expect(first).toContain(String(value))
      expect(second).toEqual(first)
    }
  })

  test('the text of the slot with a modifier', async () => {
    const { n, wrapper } = await render(
      '<template #name>bob {{ n }}</template>',
      '@.upper:dear , @.upper:dear'
    )
    n.value = 2
    await nextTick()
    expect(wrapper.html()).toEqual('<p>DEAR BOB 2 , DEAR BOB 2</p>')
  })

  // Vue caches static content, so a slot can return the same array and the same
  // vnodes for each call
  test.each([
    ['name', '{name} , @.upper:dear | {name}'],
    ['default', '{0} , @.upper:hi | {0}']
  ])(
    'a slot that always returns the same vnodes: %s',
    async (name, message) => {
      const i18n = createI18n({
        legacy: false,
        locale: 'en',
        messages: { en: { message, dear: 'dear {name}', hi: 'dear {0}' } }
      })
      const count = ref(1)
      const vnodes = [h(Fragment, [h(Fragment, ['Bob', h('b', 'by')])])]
      const wrapper = await mount(
        defineComponent(
          () => () =>
            h(
              I18nT,
              { keypath: 'message', tag: 'p', plural: count.value },
              { [name]: () => vnodes, _: 1 }
            )
        ),
        i18n
      )
      const html = [
        '<p>Bob<b>by</b> , DEAR BOB<b>by</b></p>',
        '<p>Bob<b>by</b></p>'
      ]
      for (const value of [1, 2, 1, 2]) {
        count.value = value
        await nextTick()
        expect(wrapper.html()).toEqual(html[value - 1])
      }
    }
  )

  test('a custom modifier that wraps the slot', async () => {
    const { n, wrapper } = await render(
      '<template #name><a><b>{{ n }}</b></a></template>',
      '@.wrap:link , @.wrap:link',
      {
        modifiers: {
          wrap: (val: any, type: string) =>
            type === 'vnode' ? h('i', [val]) : val
        }
      }
    )
    n.value = 2
    await nextTick()
    expect(wrapper.html()).toEqual(
      '<p><i><a><b>2</b></a></i> , <i><a><b>2</b></a></i></p>'
    )
  })

  test('the default slot', async () => {
    const { n, wrapper } = await render(
      '<a><b>{{ n }}</b></a><br>',
      '{0}{1}{0}{1}'
    )
    n.value = 2
    await nextTick()
    expect(wrapper.html()).toEqual(
      '<p><a><b>2</b></a><br><a><b>2</b></a><br></p>'
    )
  })

  test('the components in the slot are unmounted', async () => {
    let mounted = 0
    const Count = defineComponent({
      inheritAttrs: false,
      setup(_, { attrs }) {
        mounted++
        onUnmounted(() => mounted--)
        return () => h('b', attrs.n as string)
      }
    })
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: { message: '{name}, {name}' } }
    })
    const n = ref(1)
    const show = ref(true)
    const wrapper = await mount(
      defineComponent({
        components: { Count },
        setup: () => ({ n, show }),
        template: `<i18n-t v-if="show" keypath="message" tag="p"><template #name><a><Count :n="n" /></a></template></i18n-t>`
      }),
      i18n
    )
    n.value = 2
    await nextTick()
    expect(wrapper.html()).toEqual('<p><a><b>2</b></a>, <a><b>2</b></a></p>')
    expect(mounted).toBe(2)

    show.value = false
    await nextTick()
    expect(mounted).toBe(0)
  })

  test.each([
    ['Dear {name}', 1],
    ['@:link', 1],
    ['{name}, {name}', 2]
  ])('the calls of the slot: %s', async (message, calls) => {
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: { message, link: '{name}' } }
    })
    const name = vi.fn<() => VNode>(() => h('b', 'Bob'))
    await mount(
      defineComponent(() => () => h(I18nT, { keypath: 'message' }, { name })),
      i18n
    )
    expect(name).toHaveBeenCalledTimes(calls)
  })

  // after an app is hydrated, Vue uses the renderer for hydration in the whole
  // page, so this is the last test
  test('hydration', async () => {
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: { message: '{name}, {name}' } }
    })
    const n = ref(1)
    const App = defineComponent({
      components: { Child: { template: '<a><slot /></a>' } },
      setup: () => ({ n }),
      template: `<i18n-t keypath="message" tag="p"><template #name><Child>{{ n }}</Child></template></i18n-t>`
    })
    const html = (n: number) => `<p><a>${n}</a>, <a>${n}</a></p>`
    const strip = (html: string) => html.replace(/<!--.*?-->/g, '')
    const el = document.createElement('div')
    el.innerHTML = await renderToString(createSSRApp(App).use(i18n))
    expect(strip(el.innerHTML)).toEqual(html(1))

    const error = vi.spyOn(console, 'error')
    const app = createSSRApp(App).use(i18n)
    app.mount(el)
    n.value = 2
    await nextTick()
    expect(strip(el.innerHTML)).toEqual(html(2))
    expect(error).not.toHaveBeenCalled()
    app.unmount()

    const wrapper = await mount(App, i18n)
    expect(strip(wrapper.html())).toEqual(html(2))
  })
})
