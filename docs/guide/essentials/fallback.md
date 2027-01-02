# Fallbacking

`fallbackLocale: '<lang>'` to choose which language to use when your preferred language lacks a translation.

## Implicit fallback using locales

If a `locale` is given containing a territory and an optional dialect, the implicit fallback is activated automatically.

For example `de-DE-bavarian` would fallback
1. `de-DE-bavarian`
1. `de-DE`
1. `de`

Vue I18n splits the locale at `-`, so specify it as a BCP 47 language tag. For example, `pt_BR` does not fall back to `pt`.

To suppress the automatic fallback, add the postfix exclamation mark `!`, for example `de-DE!`

The implicit fallback goes only through the parts of a locale that have up to 32 subtags and up to 256 characters. If the locale comes from a request, such as the `Accept-Language` header, a query or a cookie, check it against the locales of your application before you set it.

## Explicit fallback with one locale

Sometimes some items will not be translated into some languages. In this example, the item `hello` is available in English but not Japanese:

```js
const messages = {
  en: {
    hello: 'Hello, world!'
  },
  ja: {
  }
}
```

If you want to use (say) `en` items when an item is not available in your desired locale, set the `fallbackLocale` option in the `createI18n`:

```js
const i18n = createI18n({
  locale: 'ja',
  fallbackLocale: 'en',
  messages
})
```

Template:

```html
<p>{{ $t('hello') }}</p>
```

Output:

```html
<p>Hello, world!</p>
```

By default, falling back to `fallbackLocale` generates two console warnings:

```
[intlify] Not found 'hello' key in 'ja' locale messages.
[intlify] Fall back to translate 'hello' key with 'en' locale.
```

The first warning message is printed the key, due to  given to the translation function `$t` is not in the `ja` locale messages and the second warning message that comes out when you fall back to resolve localized messages from `en` locale messages. These warning messages are output to support debugging using Vue I18n.

:::tip NOTE
These warning messages are only warned in development mode (`process.env`<wbr/>`.NODE_ENV !== 'production'`) by default, not for production.
:::

To suppress the first warning(`Not found key...`), set `silentTranslationWarn: true` in Legacy API mode or set `missingWarn: false` in Composition API mode when initializing the `createI18n`.

To suppress the second warning(`Fall back to...`), set `silentFallbackWarn: true` in Legacy API mode or set `fallbackWarn: false` in Composition API mode when initializing the `createI18n`.

Note that `missingWarn: false` suppresses the first warning for every locale, including the warning for a key that no locale has. And `fallbackWarn: false` suppresses only the second warning, so the first warning remains even when the `en` locale messages have the key.

If you set a regular expression to `missingWarn` or `fallbackWarn`, the warnings are output only for the keys that match it.

The warning when a component falls back to the global scope (`Fall back to translate '…' with root locale.`) is output if either `missingWarn` or `fallbackWarn` outputs a warning for the key.

The `missingWarn` and `fallbackWarn` options of a call, such as `t('hello', {}, { missingWarn: false, fallbackWarn: false })`, take the place of these options for that call, also for this warning.

To suppress the warnings of one component only, set the options in its `useI18n`:

```vue
<script setup>
import { useI18n } from 'vue-i18n'

const { t } = useI18n({
  useScope: 'local',
  missingWarn: false,
  fallbackWarn: false,
  messages: {
    en: { title: 'Title' }
  }
})
</script>
```

They are for the messages of its local scope. The global scope uses its own options when the component falls back to it, so the warnings for a key that no scope has are still output.

In Legacy API mode, set `silentTranslationWarn: true` and `silentFallbackWarn: true` in the `i18n` option of the component.

### Warning only when no locale has the key

To warn only when no locale has the key, turn off both warnings and use the `missing` handler. Vue I18n calls it for each locale that does not have the key, in the order of the fallback, so it is called with the last locale to fall back to only when no locale has the key:

```js
const i18n = createI18n({
  locale: 'ja',
  fallbackLocale: 'en',
  missingWarn: false,
  fallbackWarn: false,
  missing: (locale, key) => {
    // `en` is the last locale to fall back to
    if (locale === 'en') {
      console.warn(`Not found '${key}' key in the locale messages of any locale.`)
    }
  },
  messages
})
```

In Legacy API mode, set `silentTranslationWarn: true` and `silentFallbackWarn: true` instead of `missingWarn: false` and `fallbackWarn: false`.

Unless a component sets its own `missingWarn` and `fallbackWarn`, its local scope takes them from the global scope. It does not take `missing`. So with the settings above, a key that only the global scope has is translated without warnings, too.

## Explicit fallback with an array of locales

It is possible to set more than one fallback locale by using an array of locales. For example

```javascript
fallbackLocale: [ 'fr', 'en' ],
```

## Explicit fallback with decision maps

If more complex decision maps for fallback locales are required, it is possible to define decision maps with according fallback locales.

Using the following decision map:

```javascript
fallbackLocale: {
  /* 1 */ 'de-CH':   ['fr', 'it'],
  /* 2 */ 'zh-Hant': ['zh-Hans'],
  /* 3 */ 'es-CL':   ['es-AR'],
  /* 4 */ 'es':      ['en-GB'],
  /* 5 */ 'pt':      ['es-AR'],
  /* 6 */ 'default': ['en', 'da']
},
```

Will result in the following fallback chains:

| locale | fallback chains |
|--------|-----------------|
| `'de-CH'`   | de-CH > fr > it > en > da |
| `'de'`      | de > en > da |
| `'zh-Hant'` | zh-Hant > zh-Hans > zh > en > da |
| `'es-SP'`   | es-SP > es > en-GB > en > da |
| `'es-SP!'`  | es-SP > en > da |
| `'fr'`      | fr > en > da |
| `'pt-BR'`   | pt-BR > pt > es-AR > es > en-GB > en > da |
| `'es-CL'`   | es-CL > es-AR > es > en-GB > en > da |

## Fallback interpolation

Set `formatFallbackMessages: true` to do template interpolation on translation keys when your language lacks a translation for a key.

In the local scope of a component, the key is used only when the global scope does not have the message either. A default message given to `$t` or `t` is used in the same way.

Since the keys to the translations are strings, you can use a user-readable message (for a particular language) as a key.
E.g.

```javascript
const messages = {
  ja: {
    'Hello, world!': 'こんにちは、世界!'
  }
}
```

This is useful because you don’t have to specify a translation for the string "Hello, world!" into English.

In fact, you can even include template parameters in a key. Together with `formatFallbackMessages: true`, this lets you skip writing templates for your "base" language; the keys *are* your templates.

```javascript
const messages = {
  ru: {
    'Hello {name}': 'Здравствуйте {name}'
  }
}

const i18n = createI18n({
  locale: 'ru',
  fallbackLocale: 'en',
  formatFallbackMessages: true,
  messages
})
```

When the template is as below:

```html
<p>{{ $t('Hello {name}', { name: 'John' }) }}</p>
<p>{{ $t('The weather today is {condition}!', { condition: 'sunny' }) }}</p>
```

The following will be output:

```html
<p>Здравствуйте, John</p>
<p>The weather today is sunny!</p>
```
