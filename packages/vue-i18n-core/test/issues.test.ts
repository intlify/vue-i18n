/**
 * @vitest-environment jsdom
 */

// utils
import * as shared from '@intlify/shared'
vi.mock('@intlify/shared', async () => {
  const actual = await vi.importActual<object>('@intlify/shared')
  return {
    ...actual,
    warn: vi.fn()
  }
})

import { registerMessageCompiler } from '@intlify/core-base'
import { computed, defineComponent, getCurrentInstance, nextTick, ref, watch } from 'vue'
import { baseCompile } from '@intlify/message-compiler'
import { createComposer } from '../src/composer'
import { createI18n, useI18n } from '../src/i18n'
import { ast } from './fixtures/ast'
import { mount } from './helper'

import type { ComponentOptions } from 'vue'
import type { IntlDateTimeFormats, IntlNumberFormats } from '../src/index'

const container = document.createElement('div')
document.body.appendChild(container)

let org: any
let spy: any
beforeEach(() => {
  container.innerHTML = ''

  org = console.warn
  spy = vi.fn()
  console.warn = spy
})

afterEach(() => {
  console.warn = org
  vi.clearAllMocks()
})

const messages = {
  en: {
    message: {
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
      language: '日本語',
      list: 'こんにちは、{0}！',
      named: 'こんにちは、{name}！',
      linked: '@:message.named ごきげんいかが？'
    }
  },
  'en-US': {
    named: 'hello, {name}!'
  }
}

const datetimeFormats: IntlDateTimeFormats = {
  'en-US': {
    long: {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }
  },
  'ja-JP-u-ca-japanese': {
    long: {
      era: 'long',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      weekday: 'long',
      hour12: true,
      timeZoneName: 'long'
    }
  }
}

const numberFormats: IntlNumberFormats = {
  'en-US': {
    currency: {
      style: 'currency',
      currency: 'USD',
      currencyDisplay: 'symbol'
    },
    decimal: {
      style: 'decimal',
      useGrouping: false
    }
  },
  'ja-JP': {
    currency: {
      style: 'currency',
      currency: 'JPY',
      currencyDisplay: 'symbol'
    },
    numeric: {
      style: 'decimal',
      useGrouping: false
    },
    percent: {
      style: 'percent',
      useGrouping: false
    }
  }
}

describe('issue #722', () => {
  test('issue #722', async () => {
    const messages = {
      en: { language: 'English' },
      ja: { language: '日本語' }
    }

    const i18n = createI18n({
      locale: 'en',
      messages
    })

    const App = defineComponent({
      setup() {
        const { t } = useI18n({
          inheritLocale: true,
          messages: {
            en: {
              hello: 'Hello {world}',
              world: 'world!'
            }
          }
        })
        return { t }
      },
      template: `<transition name="fade">
	  <i18n-t keypath="hello" tag="p">
	    <template #world>
		<b>{{ t("world") }}</b>
	    </template>
	  </i18n-t>
      </transition>`
    })
    const wrapper = await mount(App, i18n)

    expect(wrapper.html()).toEqual(`<p>Hello <b>world!</b></p>`)
  })

  test('v-if', async () => {
    const messages = {
      en: { language: 'English' },
      ja: { language: '日本語' }
    }

    const i18n = createI18n({
      locale: 'en',
      messages
    })

    const App = defineComponent({
      setup() {
        const { t } = useI18n({
          inheritLocale: true,
          messages: {
            en: {
              hello: 'Hello {world}',
              world: 'world!'
            }
          }
        })
        const flag = ref(true)
        return { t, flag }
      },
      template: `<div v-if="flag">
	  <i18n-t keypath="hello" tag="p">
	    <template #world>
		<b>{{ t("world") }}</b>
	    </template>
	  </i18n-t>
      </div>`,
      i18n: {
        messages: {
          en: {
            hello: 'Hello {world}',
            world: 'world!'
          }
        }
      }
    })
    const wrapper = await mount(App, i18n)

    expect(wrapper.html()).toEqual(`<div><p>Hello <b>world!</b></p></div>`)
  })
})

test('issue #819: v-for', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages
  })

  const App = defineComponent({
    setup() {
      useI18n()
      const values = ref(['kazupon', 'oranges'])
      return { values }
    },
    template: `
      <i18n-t keypath="message.list_multi" locale="en">
	<span v-for="(value, index) in values" :key="index" class="bold">
	  {{ value }}
	</span>
      </i18n-t>
      `
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(
    `hello, <span class="bold">kazupon</span>! Do you like <span class="bold">oranges</span>?`
  )
})

describe('issue #853', () => {
  test('compostion', async () => {
    const mockWarn = vi.spyOn(shared, 'warn')

    mockWarn.mockImplementation(() => {})

    const i18n = createI18n({
      locale: 'en',
      fallbackLocale: 'en',
      warnHtmlMessage: false,
      messages: {
        en: {
          hello: '<p>hello</p>'
        }
      }
    })

    const Child = defineComponent({
      setup() {
        const { t } = useI18n({
          messages: {
            en: { child: '<p>child</p>' }
          }
        })
        return { t }
      },
      template: `<div v-html="t('child')"></div>`
    })

    const App = defineComponent({
      components: {
        Child
      },
      template: `
        <div>
          <Child />
          <div v-html="$t('hello')"></div>
        </div>`
    })

    await mount(App, i18n)

    expect(mockWarn).toHaveBeenCalledTimes(0)
  })
})

test('issue #854', async () => {
  const mockWarn = vi.spyOn(shared, 'warn')

  mockWarn.mockImplementation(() => {})

  const i18n = createI18n({
    locale: 'en',
    fallbackLocale: 'en',
    messages: {
      en: {
        hello: 'hello man!'
      }
    }
  })

  const App = defineComponent({
    setup() {
      const { t } = useI18n({
        messages: {
          en: {
            hi: 'hi!'
          }
        }
      })
      return { t }
    },
    template: `<div>{{ t('hello') }}</div>`
  })
  await mount(App, i18n)

  expect(mockWarn).toHaveBeenCalledTimes(2)
  expect(mockWarn.mock.calls[0][0]).toEqual(`Not found 'hello' key in 'en' locale messages.`)
  expect(mockWarn.mock.calls[1][0]).toEqual(`Fall back to translate 'hello' with root locale.`)
})

test('issue #933', async () => {
  const i18n = createI18n({
    locale: 'en',
    fallbackLocale: 'en',
    messages: {
      en: {
        hello: 'hello man!'
      }
    }
  })

  const App = defineComponent({
    setup() {
      const { t } = useI18n({
        messages: {
          en: {
            hi: 'hi! @:hello - @:local',
            local: 'local!'
          }
        }
      })
      return { t }
    },
    template: `<div>{{ t('hi') }}</div>`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual('<div>hi! hello man! - local!</div>')
})

test('issue #964', async () => {
  const i18n = createI18n({
    locale: 'ja',
    fallbackLocale: 'en',
    messages: {
      en: {
        hello: 'hello man!'
      }
    }
  })
  const { t } = i18n.global

  // set no compiler
  registerMessageCompiler(null as any)

  const defaultMsg = t('foo')
  expect(defaultMsg).toEqual('foo')
  expect(t('bar', defaultMsg)).toEqual('foo')
})

test('issue #968', async () => {
  const i18n = createI18n({
    locale: 'en-GB',
    numberFormats: {
      'en-GB': {
        currency: {
          style: 'currency',
          currency: 'GBP',
          notation: 'standard',
          useGrouping: true
        }
      }
    }
  })

  const App = defineComponent({
    data() {
      return { amountFloat: parseFloat('115000120') / 100 }
    },
    template: `
  <i18n-n :value="amountFloat" format="currency">
    <template #currency="slotProps">
      <div class="col-auto text-h6">{{ slotProps.currency }}</div>
    </template>
    <template #group="slotProps">
      <div class="col-auto text-subtitle1 self-end text-amber">
        {{ slotProps.group }}
      </div>
    </template>
    <template #integer="slotProps">
      <div class="col-auto text-h3">{{ slotProps.integer }}</div>
    </template>
    <template #fraction="slotProps">
      <div class="col-auto text-subtitle1 self-end text-red">
        {{ slotProps.fraction }}
      </div>
    </template>
    <template #decimal="slotProps">
      <div class="col-auto text-subtitle2 self-end text-primary">
        {{ slotProps.decimal }}
      </div>
    </template>
  </i18n-n>
`
  })
  const wrapper = await mount(App, i18n)
  expect(wrapper.html()).toMatchSnapshot()
})

test('issue #1014', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: {
        add_tpl: 'add',
        add_tpl_u: '@.capitalize:add_tpl'
      }
    }
  })

  const App = defineComponent({
    template: `
      <i18n-t tag="span" keypath="add_tpl_u" scope="global"></i18n-t>
    `
  })

  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toMatchSnapshot()
})

test('issue #1054, #1053', async () => {
  const i18n = createI18n({
    locale: 'en-US',
    datetimeFormats: {}
  })
  const App = defineComponent({
    setup() {
      return {
        amount: 123456.789,
        format: {
          style: 'currency',
          currency: 'USD',
          signDisplay: 'always'
        }
      }
    },
    template: `
    <p>{{ $n(amount, format) }}</p>
    <i18n-n tag="span" :value="amount" :format="format" scope="global"></i18n-n>
    `
  })

  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toMatchSnapshot()
})

test('issue #1083', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: {
        hello_world: 'Hello World!'
      },
      ja: {
        hello_world: 'こんにちは世界！'
      }
    }
  })

  const LanguageSelector = defineComponent({
    setup() {
      const { locale, availableLocales } = useI18n({
        useScope: 'global'
      })
      function selectLocale(newLocale: string) {
        locale.value = newLocale
      }
      return { availableLocales, selectLocale, locale }
    },
    template: `<div>
  <div :id="l" v-for="l in availableLocales" @click="selectLocale(l)">
    {{ l }}
  </div>
  <p id="locale">{{ locale }}</p>
<div>`
  })

  const App = defineComponent({
    components: {
      LanguageSelector
    },
    template: `
  <LanguageSelector />
`
  })

  const wrapper = await mount(App, i18n)

  const enEl = wrapper.rootEl.querySelector('#en')
  const jaEl = wrapper.rootEl.querySelector('#ja')

  jaEl!.dispatchEvent(new Event('click'))
  await nextTick()

  enEl!.dispatchEvent(new Event('click'))
  await nextTick()
})

test('issue #1123', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages
  })

  const App = defineComponent({
    setup() {
      useI18n()
      const values = ref(['kazupon', 'oranges'])
      return { values }
    },
    template: `
      <i18n-t keypath="message.list_multi" locale="en">
      <span>Hello</span>
      <a
      >
        <strong>Vue </strong>
        I18n
      </a>
      </i18n-t>
      `
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(
    `hello, <span>Hello</span>! Do you like <a><strong>Vue </strong> I18n </a>?`
  )
})

test('issue #1365', async () => {
  const i18n = createI18n({
    locale: 'en',
    flatJson: true,
    messages: {
      en: {
        'animal.dog': 'Dog',
        animal: 'Animal'
      }
    }
  })
  const App = defineComponent({
    template: `
    <p>{{ $t('animal') }}</p>
    `
  })

  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toMatchSnapshot()
})

test('issue #1373', async () => {
  const i18n = createI18n({
    locale: 'en-US',
    messages,
    datetimeFormats,
    numberFormats
  })

  const App = defineComponent({
    template: `
<I18nT tag="p" class="name" keypath="message.named">
  <template #name>
    <span>kazupon</span>
  </template>
</I18nT>
<I18nD tag="p" :value="new Date(1685951676578)"></I18nD>
<I18nN tag="p" :value="100" format="currency"></I18nN>
`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toMatchSnapshot()
})

test('issue #1392', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: { hello: 'world' }
    }
  })

  const Test = defineComponent({
    setup() {
      const instance = getCurrentInstance()
      if (instance == null) {
        throw new Error()
      }
      // emulate i18n custom block
      const options = instance.type as ComponentOptions
      options.__i18n = [
        {
          locale: 'en',
          resource: {
            any: 'thing'
          }
        }
      ]
      const { t } = useI18n()
      return { t }
    },
    template: `<slot />`
  })

  const App = defineComponent({
    components: {
      Test
    },
    setup() {
      const instance = getCurrentInstance()
      if (instance == null) {
        throw new Error()
      }
      // emulate i18n custom block
      const options = instance.type as ComponentOptions
      options.__i18n = [
        {
          locale: 'en',
          resource: {
            doesNotWork: 'works'
          }
        }
      ]
      const { t } = useI18n()

      return { t }
    },
    template: `<div>
  <Test>
    component: <i18n-t keypath="doesNotWork" />
    <br />
    t: {{ t('doesNotWork') }}
  </Test>
</div>`
  })

  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual(`<div> component: works<br> t: works</div>`)
})

test('issue #1538', async () => {
  const i18n = createI18n({
    locale: 'en',
    fallbackLocale: 'en',
    messages: {
      en: {
        'my-message': {
          the_world: 'the world',
          dio: 'DIO:',
          linked: '@:my-message.dio @:my-message.the_world !!!!'
        }
      }
    }
  })

  const App = defineComponent({
    setup() {
      const { t } = useI18n()
      return { t }
    },
    template: `<div>{{ t('my-message.linked') }}</div>`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual('<div>DIO: the world !!!!</div>')
})

test('issue #1547', async () => {
  const i18n = createI18n({
    locale: 'en',
    fallbackLocale: 'en',
    messages: {
      en: {
        product: {
          tc: {
            howToUse: {
              content1: 'Deep Linked message'
            },
            usage: {
              content2: {
                content: '@:product.tc.howToUse.content1'
              }
            }
          }
        }
      }
    }
  })

  const App = defineComponent({
    setup() {
      const { t } = useI18n()
      return { t }
    },
    template: `<div>{{ t('product.tc.usage.content2.content') }}</div>`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual('<div>Deep Linked message</div>')
})

test('issue #1559', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: {
        hello: 'Hello, Vue I18n',
        language: 'Languages',
        keyAndNotTranslation: {
          entry1: 'TRANSLATION FOR sub entry1',
          entry2: 'TRANSLATION FOR sub entry2'
        }
      }
    }
  })

  const App = defineComponent({
    setup() {
      const { t } = useI18n()
      return { t }
    },
    template: `
<h1>{{ t('keyAndNotTranslation.entry1') }}</h1>
  <div v-if="$te('keyAndNotTranslation')">{{ $t('keyAndNotTranslation') }}</div>`
  })
  const wrapper = await mount(App, i18n)

  expect(wrapper.html()).toEqual('<h1>TRANSLATION FOR sub entry1</h1><!--v-if-->')
})

test('issue #1595', async () => {
  const i18n = createI18n({
    locale: 'en',
    flatJson: true,
    messages: {
      en: {
        simple: 'Simple',
        'deep.key': 'Deep',
        content: '@:simple @:deep.key'
      }
    }
  })

  const ja = {
    simple: 'シンプル',
    'deep.key': 'ディープ',
    content: '@:simple @:deep.key'
  }
  i18n.global.setLocaleMessage('ja', ja)

  const App = defineComponent({
    setup() {
      const { t, locale } = useI18n()
      return { t, locale }
    },
    template: `<form>
  <select v-model="locale">
    <option value="en">en</option>
    <option value="ja">ja</option>
  </select>
</form>
{{ t('content') }}
`
  })

  expect(i18n.global.getLocaleMessage('ja')).toEqual({
    simple: 'シンプル',
    deep: {
      key: 'ディープ'
    },
    content: '@:simple @:deep.key'
  })

  const wrapper = await mount(App, i18n)
  expect(wrapper.html()).toEqual(
    '<form><select><option value="en">en</option><option value="ja">ja</option></select></form> Simple Deep'
  )
  // @ts-ignore
  i18n.global.locale.value = 'ja'
  await nextTick()

  expect(wrapper.html()).toEqual(
    '<form><select><option value="en">en</option><option value="ja">ja</option></select></form> シンプル ディープ'
  )
})

test('issue #1595 merge case', async () => {
  const i18n = createI18n({
    locale: 'en',
    flatJson: true,
    messages: {
      en: {
        simple: 'Simple',
        'deep.key': 'Deep',
        content: '@:simple @:deep.key'
      },
      ja: {
        simple: 'シンプル',
        content: '@:simple @:deep.key'
      }
    }
  })

  const ja = {
    'deep.key': 'ディープ'
  }
  i18n.global.mergeLocaleMessage('ja', ja)

  const App = defineComponent({
    setup() {
      const { t, locale } = useI18n()
      return { t, locale }
    },
    template: `<form>
  <select v-model="locale">
    <option value="en">en</option>
    <option value="ja">ja</option>
  </select>
</form>
{{ $t('content') }}
`
  })

  expect(i18n.global.getLocaleMessage('ja')).toEqual({
    simple: 'シンプル',
    deep: {
      key: 'ディープ'
    },
    content: '@:simple @:deep.key'
  })

  const wrapper = await mount(App, i18n)
  expect(wrapper.html()).toEqual(
    '<form><select><option value="en">en</option><option value="ja">ja</option></select></form> Simple Deep'
  )
  // @ts-ignore
  i18n.global.locale.value = 'ja'
  await nextTick()

  expect(wrapper.html()).toEqual(
    '<form><select><option value="en">en</option><option value="ja">ja</option></select></form> シンプル ディープ'
  )
})

test('issue #1610', async () => {
  const en = {
    hello: 'Hello, Vue I18n',
    language: 'Languages'
  }
  const i18n = createI18n({
    locale: 'en',
    globalInjection: true,
    messages: {
      en: {}
    }
  })

  const App = defineComponent({
    template: `
<h1>{{ $t('hello') }}</h1>
{{ $te('hello') }} (...but this should be true)
`
  })
  const wrapper = await mount(App, i18n)

  i18n.global.setLocaleMessage('en', en)
  await nextTick()

  expect(wrapper.html()).include(`<h1>Hello, Vue I18n</h1> true (...but this should be true)`)
})

test('issue #1615', async () => {
  const en = {
    hello: (() => {
      const fn = (ctx: any) => {
        const { normalize: _normalize } = ctx
        return _normalize(['Hello, Vue I18n'])
      }
      fn.source = 'Hello, Vue I18n'
      return fn
    })(),
    language: (() => {
      const fn = (ctx: any) => {
        const { normalize: _normalize } = ctx
        return _normalize(['Languages'])
      }
      fn.source = 'Languages'
      return fn
    })()
  }
  const i18n = createI18n({
    locale: 'en',
    globalInjection: true,
    messages: {
      en: {}
    }
  })

  const App = defineComponent({
    template: `
<h1>{{ $t('hello.name') }}</h1>
<p>(( "hello.name" does not exist. correct path would just be "hello")</p>
<p id="te">{{ $te('hello.name') }} (...but this should be false)</p>
`
  })
  const wrapper = await mount(App, i18n)

  i18n.global.setLocaleMessage('en', en)
  await nextTick()

  expect(wrapper.find('#te')?.textContent).toEqual(`false (...but this should be false)`)
})

test('issue #1717', async () => {
  const en = {
    'a.b.c': 'Hello, Vue I18n'
  }
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: {}
    }
  })
  i18n.global.mergeLocaleMessage('en', en)
  expect(i18n.global.getLocaleMessage('en')).toEqual({
    'a.b.c': 'Hello, Vue I18n' // should not be transformed to nested object like in issue
  })
})

describe('issue #1768', () => {
  test('Implicit fallback using locales', async () => {
    const mockWarn = vi.spyOn(shared, 'warn')

    mockWarn.mockImplementation(() => {})

    const i18n = createI18n({
      locale: 'en-US',
      fallbackLocale: 'en',
      messages: {
        en: {
          hello: {
            'vue-i18n': 'Hello, Vue I18n'
          }
        }
      }
    })

    const App = defineComponent({
      template: `<div>{{ $t('hello.vue-i18n') }}</div>`
    })
    const wrapper = await mount(App, i18n)

    expect(wrapper.html()).toEqual('<div>Hello, Vue I18n</div>')
    expect(mockWarn).toHaveBeenCalledTimes(0)
  })

  test('Explicit fallback with decision maps', async () => {
    const mockWarn = vi.spyOn(shared, 'warn')

    mockWarn.mockImplementation(() => {})

    const i18n = createI18n({
      locale: 'zh-Hant',
      fallbackLocale: {
        'de-CH': ['fr', 'it'],
        'zh-Hant': ['zh-Hans'],
        'es-CL': ['es-AR'],
        es: ['en-GB'],
        pt: ['es-AR'],
        default: ['en', 'da']
      },
      messages: {
        zh: {
          hello: {
            'vue-i18n': '你好，Vue I18n'
          }
        }
      }
    })

    const App = defineComponent({
      template: `<div>{{ $t('hello.vue-i18n') }}</div>`
    })
    const wrapper = await mount(App, i18n)

    expect(wrapper.html()).toEqual('<div>你好，Vue I18n</div>')
    expect(mockWarn).toHaveBeenCalledTimes(0)
  })
})

test('#1796', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: {
        hello: 'hello world',
        'message-with-placeholder-using-hyphens': 'My message with {placeholder-hyphens}.'
      }
    }
  })
  expect(
    i18n.global.t('message-with-placeholder-using-hyphens', {
      'placeholder-hyphens': i18n.global.t('hello')
    })
  ).toEqual('My message with hello world.')
})

test('#1809', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: {
        hi: 'hi @:名前',
        名前: 'kazupon'
      }
    }
  })
  expect(i18n.global.t('hi')).toEqual('hi kazupon')
})

test('#1912', async () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: {
        hello: 'Hello, Vue I18n',
        language: 'Languages',
        apples: 'Apples',
        no_results: 'No @.lower:{0} found'
      },
      'en-variant': {
        no_results: 'No @.lower:{0} found'
      }
    }
  })

  let loc: ReturnType<typeof useI18n>['locale']
  const App = defineComponent({
    setup() {
      const { t, locale } = useI18n()
      // @ts-ignore
      loc = locale
      return { t, locale }
    },
    template: `
  <form>
    <select v-model="locale">
      <option value="en">en</option>
      <option value="en-variant">en-variant</option>
    </select>
  </form>
  <p>{{ t('no_results', ['apples']) }}</p>
`
  })
  const wrapper = await mount(App, i18n)
  await nextTick()

  const el = wrapper.find('p')
  expect(el?.innerHTML).include(`No apples found`)
  // @ts-ignore
  loc.value = 'en-variant'
  await nextTick()

  expect(el?.innerHTML).include(`No apples found`)
})

test('#1972', () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: {
        test: "{''} | {n} test | {n} tests"
      }
    }
  })
  expect(i18n.global.t('test', 0)).toEqual('')
})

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
    const en = {
      hello: {
        type: 0,
        body: {
          type: 2,
          static: 'hello world',
          items: [
            {
              type: 3
            }
          ]
        }
      }
    }
    const i18n = createI18n({
      locale: 'en',
      messages: {
        en
      }
    })
    expect(i18n.global.t('hello')).toEqual('hello world')
  })

  test('error', () => {
    Object.defineProperty(Object.prototype, 'static', {
      configurable: true,
      get: attackGetter
    })
    const en = {
      hello: {
        type: 0,
        body: {
          type: 2,
          items: [
            {
              type: 3
            }
          ]
        }
      }
    }
    const i18n = createI18n({
      locale: 'en',
      messages: {
        en
      }
    })
    expect(() => i18n.global.t('hello')).toThrow(`unhandled node type: 3`)
  })
})

describe('#2156', () => {
  test('flatJson: false', () => {
    const i18n = createI18n({
      locale: 'en',
      messages: {
        en: ast
      }
    })
    expect(i18n.global.t('product')).toEqual('Product')
    expect(i18n.global.t('product.type')).toEqual('Product type')
    expect(i18n.global.t('product.test.type')).toEqual('Product test type')
  })

  test('flatJson: true', () => {
    const i18n = createI18n({
      locale: 'en',
      flatJson: true,
      messages: {
        en: ast
      }
    })
    expect(i18n.global.t('product')).toEqual('Product')
    expect(i18n.global.t('product.type')).toEqual('Product type')
    expect(i18n.global.t('product.test.type')).toEqual('Product test type')
  })

  // a message AST compiled with `location`, as `@intlify/unplugin-vue-i18n` does in development,
  // has `start`, `end` and `loc`. a flat key with these names does not go into the message AST
  describe('flat keys named after the locations of a message AST', () => {
    const toAST = (message: string) => baseCompile(message, { jit: true, location: true }).ast

    test('flatJson: false', () => {
      const i18n = createI18n({
        locale: 'en',
        messages: {
          en: {
            product: toAST('Product'),
            'product.start': toAST('Product start'),
            'product.end': toAST('Product end'),
            'product.loc.source': toAST('Product source'),
            linked: toAST('@:product.start')
          }
        }
      })
      expect(i18n.global.t('product')).toEqual('Product')
      expect(i18n.global.t('product.start')).toEqual('Product start')
      expect(i18n.global.t('product.end')).toEqual('Product end')
      expect(i18n.global.t('product.loc.source')).toEqual('Product source')
      expect(i18n.global.t('linked')).toEqual('Product start')
      expect(i18n.global.te('product.start')).toEqual(true)
      expect(i18n.global.rt(i18n.global.tm('product.start'))).toEqual('Product start')
    })

    test('flatJson: true', () => {
      const i18n = createI18n({
        locale: 'en',
        flatJson: true,
        messages: {
          en: {
            product: toAST('Product'),
            'product.start': toAST('Product start'),
            'product.loc.source': toAST('Product source')
          }
        }
      })
      expect(i18n.global.t('product')).toEqual('Product')
      expect(i18n.global.t('product.start')).toEqual('Product start')
      expect(i18n.global.t('product.loc.source')).toEqual('Product source')
      // the locations of the message AST are kept
      const product = (i18n.global.getLocaleMessage('en') as any).product
      expect(product.start).toEqual(0)
      expect(product.loc.source).toEqual('Product')
    })
  })
})

describe('intlify/bundle-tools#498', () => {
  const toAST = (message: string) => baseCompile(message, { jit: true, location: false }).ast
  const toMangledAST = (message: string) =>
    baseCompile(message, { jit: true, location: false, mangle: true }).ast

  describe.each([
    ['message ASTs', toAST],
    ['mangled message ASTs', toMangledAST]
  ])('flatJson with %s', (_, toMessage) => {
    test('resolves the flat keys before a shorter key', () => {
      const i18n = createI18n({
        locale: 'en',
        flatJson: true,
        messages: {
          en: {
            'navBar.orders.buy.now': toMessage('Buy now'),
            'navBar.orders.buy': toMessage('Buy'),
            'navBar.orders': toMessage('Orders')
          }
        }
      })
      expect(i18n.global.t('navBar.orders')).toEqual('Orders')
      expect(i18n.global.t('navBar.orders.buy')).toEqual('Buy')
      expect(i18n.global.t('navBar.orders.buy.now')).toEqual('Buy now')
      expect(i18n.global.te('navBar.orders.buy.now')).toEqual(true)
    })

    test('resolves the flat keys under another message', () => {
      const i18n = createI18n({
        locale: 'en',
        flatJson: true,
        messages: {
          en: {
            'navBar.orders': toMessage('Orders'),
            'navBar.orders.buy': toMessage('Buy'),
            'navBar.orders.buy.now': toMessage('Buy now')
          }
        }
      })
      expect(i18n.global.t('navBar.orders')).toEqual('Orders')
      expect(i18n.global.t('navBar.orders.buy')).toEqual('Buy')
      expect(i18n.global.t('navBar.orders.buy.now')).toEqual('Buy now')
      expect(Object.keys(i18n.global.getLocaleMessage('en'))).toEqual(['navBar'])
    })

    test('resolves the flat keys under another message in a nested object', () => {
      const i18n = createI18n({
        locale: 'en',
        flatJson: true,
        messages: {
          en: {
            navBar: {
              orders: toMessage('Orders'),
              'orders.buy': toMessage('Buy')
            }
          }
        }
      })
      expect(i18n.global.t('navBar.orders')).toEqual('Orders')
      expect(i18n.global.t('navBar.orders.buy')).toEqual('Buy')
    })

    test('flattens an object under another message', () => {
      const i18n = createI18n({
        locale: 'en',
        flatJson: true,
        messages: {
          en: {
            'navBar.orders': toMessage('Orders'),
            'navBar.orders.menu': { 'buy.now': toMessage('Buy now') }
          }
        }
      })
      expect(i18n.global.t('navBar.orders')).toEqual('Orders')
      expect(i18n.global.t('navBar.orders.menu.buy.now')).toEqual('Buy now')
    })

    test('keeps the flat keys that end with cacheKey', () => {
      const i18n = createI18n({
        locale: 'en',
        flatJson: true,
        messages: {
          en: {
            first: toMessage('First'),
            'first.cacheKey': toMessage('First cache key'),
            second: toMessage('Second'),
            'second.cacheKey': toMessage('Second cache key')
          }
        }
      })
      expect(i18n.global.t('first')).toEqual('First')
      expect(i18n.global.t('second')).toEqual('Second')
      expect(i18n.global.t('first.cacheKey')).toEqual('First cache key')
      expect(i18n.global.t('second.cacheKey')).toEqual('Second cache key')
    })

    test('keeps the flat keys that go through a prop key of another message', () => {
      const i18n = createI18n({
        locale: 'en',
        flatJson: true,
        messages: {
          en: {
            search: toMessage('Search'),
            'search.type.placeholder': toMessage('Type to search'),
            product: toMessage('Product'),
            'product.t.name': toMessage('Product name'),
            'field.value': toMessage('Value'),
            'field.value.value.hint': toMessage('Value hint')
          }
        }
      })
      expect(i18n.global.t('search')).toEqual('Search')
      expect(i18n.global.t('search.type.placeholder')).toEqual('Type to search')
      expect(i18n.global.t('product')).toEqual('Product')
      expect(i18n.global.t('product.t.name')).toEqual('Product name')
      expect(i18n.global.t('field.value')).toEqual('Value')
      expect(i18n.global.t('field.value.value.hint')).toEqual('Value hint')
    })

    test('keeps the flat keys that go through cacheKey of another message', () => {
      const i18n = createI18n({
        locale: 'en',
        flatJson: true,
        messages: {
          en: {
            first: toMessage('First'),
            'first.cacheKey.x': toMessage('First x')
          }
        }
      })
      expect(i18n.global.t('first')).toEqual('First')
      expect(i18n.global.t('first.cacheKey.x')).toEqual('First x')
    })
  })
})

describe('issue #2455', () => {
  test('without flatJson', async () => {
    const i18n = createI18n({
      locale: 'en',
      messages: {
        en: {
          linkedBase: 'Base',
          'linkedBase.deep': 'Deep',
          'linkedBase.deep.deeper': 'Deeper',
          testBase: 'Test: @:linkedBase',
          testDeep: 'Test: @:linkedBase.deep',
          testDeeper: 'Test: @:linkedBase.deep.deeper'
        }
      }
    })

    const App = defineComponent({
      setup() {
        const { t } = useI18n()
        return { t }
      },
      template: `<div>{{ t('testBase') }} | {{ t('testDeep') }} | {{ t('testDeeper') }}</div>`
    })
    const wrapper = await mount(App, i18n)

    expect(wrapper.html()).toEqual('<div>Test: Base | Test: Deep | Test: Deeper</div>')
  })

  test('with flatJson', async () => {
    const i18n = createI18n({
      locale: 'en',
      flatJson: true,
      messages: {
        en: {
          linkedBase: 'Base',
          'linkedBase.deep': 'Deep',
          'linkedBase.deep.deeper': 'Deeper',
          testBase: 'Test: @:linkedBase',
          testDeep: 'Test: @:linkedBase.deep',
          testDeeper: 'Test: @:linkedBase.deep.deeper'
        }
      }
    })

    const App = defineComponent({
      setup() {
        const { t } = useI18n()
        return { t }
      },
      template: `<div>{{ t('testBase') }} | {{ t('testDeep') }} | {{ t('testDeeper') }}</div>`
    })
    const wrapper = await mount(App, i18n)

    expect(wrapper.html()).toEqual('<div>Test: Base | Test: Deep | Test: Deeper</div>')
  })
})

test('#2777', () => {
  const i18n = createI18n({
    locale: 'en',
    messages: {
      en: {
        home: 'Home',
        nextLine: 'Go to @:home\nor stay here',
        crlf: 'Go to @:home\r\nor stay here',
        tab: '@:home\tpage',
        upper: '@.upper:home\nx',
        indent: 'Go to @:home\n  stay here'
      }
    }
  })
  expect(i18n.global.t('nextLine')).toEqual('Go to Home\nor stay here')
  expect(i18n.global.t('crlf')).toEqual('Go to Home\nor stay here')
  expect(i18n.global.t('tab')).toEqual('Home\tpage')
  expect(i18n.global.t('upper')).toEqual('HOME\nx')
  expect(i18n.global.t('indent')).toEqual('Go to Home\n  stay here')
})

test('#2823', () => {
  const i18n = createI18n({
    legacy: false,
    locale: 'en',
    missingWarn: false,
    messages: { en: { app: { title: 'App' } } }
  })
  const { t, te, mergeLocaleMessage } = i18n.global
  // the first merge replaces the locale with a copy, later merges write into that copy
  mergeLocaleMessage('en', { app: { home: 'Home' } })

  // resolved while `app.status` does not exist yet
  const label = computed(() => t('app.status.ready'))
  const exists = computed(() => te('app.status.ready'))
  expect(label.value).toEqual('app.status.ready')
  expect(exists.value).toEqual(false)

  mergeLocaleMessage('en', { app: { status: { ready: 'Ready' } } })
  expect(label.value).toEqual('Ready')
  expect(exists.value).toEqual(true)
})

describe('#3047: override a precompiled message with one that has an interpolation or a linked message', () => {
  const precompile = (source: string) =>
    baseCompile(source, { jit: true, location: false, mangle: true }).ast as any

  test.each([
    ['Hi, {name}', { name: 'Vue' }, 'Hi, Vue'],
    ['Hi, {0}', ['Vue'], 'Hi, Vue'],
    ['Hi, @:name', {}, 'Hi, linked'],
    ['', {}, '']
  ])('mergeLocaleMessage(): %s', async (source, params, expected) => {
    const global = createI18n({
      legacy: false,
      locale: 'en',
      messages: { en: { hello: precompile('Welcome'), name: 'linked' } }
    }).global as any
    const texts: string[] = []
    const stop = watch(
      () => global.t('hello', params),
      text => texts.push(text),
      { flush: 'sync' }
    )

    global.mergeLocaleMessage('en', { hello: { sub: precompile('Sub') } })
    global.mergeLocaleMessage('en', { hello: precompile(source) })
    stop()

    expect(global.t('hello', params)).toEqual(expected)
    expect(global.t('hello.sub')).toEqual('Sub')
    // a sync watcher gets the new message, and nothing in between
    expect(texts).toEqual([expected])
  })

  test('two custom blocks', () => {
    const { t } = createComposer({
      locale: 'en',
      __i18n: [
        { locale: 'en', resource: { hello: precompile('Welcome') } },
        { locale: 'en', resource: { hello: precompile('Hi, {name}') } }
      ]
    } as any)
    expect(t('hello', { name: 'Vue' })).toEqual('Hi, Vue')
  })
})
