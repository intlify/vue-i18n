# Using `@intlify/core` without Vue

`@intlify/core` is the framework-agnostic core that `vue-i18n` is built on. You can use it directly in a plain Node.js app (for example a CLI, a server, or a bot) to share the same locale messages and message format syntax with your Vue application.

## Installation

::: code-group

```sh [npm]
npm install @intlify/core@next --save
```

```sh [yarn]
yarn add @intlify/core@next
```

```sh [pnpm]
pnpm add @intlify/core@next
```
:::

## Basic usage

Create a context with `createCoreContext`, then pass it to `translate`, `number` and `datetime`:

```js
// i18n.js
import {
  createCoreContext,
  compile,
  resolveValue,
  fallbackWithLocaleChain,
  translate,
  number,
  datetime
} from '@intlify/core'

const messages = {
  en: {
    greeting: 'Hello, {name}!',
    cart: {
      items: 'no items | one item | {count} items'
    },
    farewell: 'Goodbye!'
  },
  ja: {
    greeting: 'こんにちは、{name}さん！',
    cart: {
      items: '商品はありません | 商品が1個あります | 商品が{count}個あります'
    }
  }
}

const numberFormats = {
  en: { currency: { style: 'currency', currency: 'USD' } },
  ja: { currency: { style: 'currency', currency: 'JPY' } }
}

const datetimeFormats = {
  en: { short: { year: 'numeric', month: 'short', day: 'numeric' } },
  ja: { short: { year: 'numeric', month: 'short', day: 'numeric' } }
}

const contexts = new Map()

export function getI18n(locale) {
  if (!contexts.has(locale)) {
    contexts.set(
      locale,
      createCoreContext({
        locale,
        fallbackLocale: 'en',
        messages,
        numberFormats,
        datetimeFormats,
        messageCompiler: compile,
        messageResolver: resolveValue,
        localeFallbacker: fallbackWithLocaleChain
      })
    )
  }
  const context = contexts.get(locale)

  return {
    t: (key, ...args) => translate(context, key, ...args),
    n: (value, ...args) => number(context, value, ...args),
    d: (value, ...args) => datetime(context, value, ...args)
  }
}
```

```js
// index.js
import { getI18n } from './i18n.js'

const { t, n, d } = getI18n('ja')

t('greeting', { name: 'Alice' }) // こんにちは、Aliceさん！
t('cart.items', 3) // 商品が3個あります
t('farewell') // Goodbye! (fallback to `en`)
n(1234.5, 'currency') // ￥1,235
d(new Date(2026, 11, 5), 'short') // 2026年12月5日
```

## Context options

Unlike `createI18n` of `vue-i18n`, `createCoreContext` keeps the bundle small by default, so you need to pass the following options to get the same behavior as `vue-i18n`:

| Option | Default without the option | Value to pass |
| --- | --- | --- |
| `messageCompiler` | No compiler is set. Messages are returned as is, so `'Hello, {name}!'` is not interpolated | `compile` |
| `messageResolver` | Flat key-value lookup only. `'cart.items'` is not resolved from nested messages | `resolveValue` |
| `localeFallbacker` | Falls back in the array order of `fallbackLocale` | `fallbackWithLocaleChain` |

If your messages are flat and have no placeholders, you can leave out the options you don't need.

## One context per locale

A context holds its current `locale`. In a server that handles requests for different locales at the same time, don't change the `locale` of a shared context per request. Create one context per locale instead and reuse it, as `getI18n` above does with a `Map`.

## Warnings

In development, `@intlify/core` logs warnings for missing keys and locale fallback, the same as `vue-i18n`. You can turn them off with the `missingWarn` and `fallbackWarn` options of `createCoreContext`, or handle them with `onWarn`.

## Real world examples

- [`@intlify/h3`](https://github.com/intlify/h3): internationalization middleware for h3
- [`@intlify/cli`](https://github.com/intlify/cli): command line interface for intlify
