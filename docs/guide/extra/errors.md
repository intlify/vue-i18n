---
outline: deep
---

# Error Reference

In production, the errors of Vue I18n have a link to this page instead of a text, to keep the bundle small:

```txt
https://vue-i18n.intlify.dev/guide/extra/errors#v11-10 (en: mail)
```

- `v11-10` is the major version and the code of the error. The error also has the code in its `code` property.
- `(en: mail)` is the locale and the key of the locale message that cannot be compiled. Only the errors of locale messages have it.
- `(en)`, without a key, is for a text that is not in your locale messages: the argument of `rt`, a default message of `t`, a key that is used as the message with [fallback interpolation](../essentials/fallback#fallback-interpolation), or a text that a `missing` handler returns. The error does not show the text, or a key and a locale that your locale messages do not have, since they can have data of your users.

In development, the errors have a text, and the errors of locale messages also show the position in the message.

:::tip NOTE
Older versions show only the code in production, such as `SyntaxError: 10` or `SyntaxError: 26`. The production builds for browsers without a bundler (`*.global.prod.js` and `*.esm-browser.prod.js`) also show only the code, such as `Error: 26`, and do not report the errors of locale messages.
:::

## Errors of locale messages

A locale message with a syntax error throws an error when you translate it. The [`valid-message-syntax`](https://eslint-plugin-vue-i18n.intlify.dev/rules/valid-message-syntax.html) rule of `@intlify/eslint-plugin-vue-i18n` finds such messages before you release your application.

<a id="v11-10"></a><a id="v11-12"></a><a id="v11-13"></a><a id="v11-14"></a>
<a id="v12-10"></a><a id="v12-12"></a><a id="v12-13"></a><a id="v12-14"></a>

### `@` in a message

| v11 | v12 | Error |
| --- | --- | --- |
| 10 | 10 | Invalid linked format |
| 12 | 12 | Unexpected empty linked modifier |
| 13 | 13 | Unexpected empty linked key |
| 14 | 14 | Unexpected lexical analysis in token: '…' |

`@` starts a [linked message](../essentials/syntax#linked-messages), so you cannot write an email address or a user name as it is. Write `{'@'}` instead of `@`, with [literal interpolation](../essentials/syntax#literal-interpolation):

```js
const messages = {
  en: {
    // not 'support@example.com'
    mail: "support{'@'}example.com"
  }
}
```

<a id="v11-2"></a><a id="v11-3"></a><a id="v11-6"></a><a id="v11-7"></a><a id="v11-8"></a><a id="v11-9"></a>
<a id="v12-2"></a><a id="v12-3"></a><a id="v12-6"></a><a id="v12-7"></a><a id="v12-8"></a><a id="v12-9"></a>

### `{` and `}` in a message

| v11 | v12 | Error |
| --- | --- | --- |
| 2 | 2 | Invalid token in placeholder: '…' |
| 3 | 3 | Unterminated single quote in placeholder |
| 6 | 6 | Unbalanced closing brace |
| 7 | 7 | Unterminated closing brace |
| 8 | 8 | Empty placeholder |
| 9 | 9 | Not allowed nest placeholder |

`{` and `}` are for [interpolations](../essentials/syntax#interpolations), such as `{name}`, `{0}` and `{'text'}`:

| Error | Correct |
| --- | --- |
| <code v-pre>Hello {{name}}</code> | `Hello {name}` |
| `Hello {user.name}` | `Hello {name}`, and `t('hello', { name: user.name })` |
| `Hello {user name}` | `Hello {userName}` |
| `Hello {name` | `Hello {name}` |
| `Use {} for objects` | `Use {'{}'} for objects` |

<a id="v11-11"></a>
<a id="v12-11"></a>

### `|` in a message

| v11 | v12 | Error |
| --- | --- | --- |
| 11 | 11 | Plural must have messages |

`|` separates the [plural forms](../essentials/pluralization) of a message, and each form must have a text. Write `{'|'}` for the character `|`.

<a id="v11-4"></a><a id="v11-5"></a>
<a id="v12-4"></a><a id="v12-5"></a>

### `\` in a literal

| v11 | v12 | Error |
| --- | --- | --- |
| 4 | 4 | Unknown escape sequence: \… |
| 5 | 5 | Invalid unicode escape sequence: … |

In a literal, such as `{'text'}`, `\` starts an escape sequence: `\'`, `\\`, `\u` with 4 hexadecimal digits, or `\U` with 6 hexadecimal digits. Write `\\` for the character `\`.

## Errors of APIs

<a id="v11-26"></a>
<a id="v12-25"></a>

### `useI18n` outside of `setup`

| v11 | v12 | Error |
| --- | --- | --- |
| 26 | 25 | Must be called at the top of a `setup` function |

Call `useI18n` at the top of `<script setup>` or `setup`. In an async `setup`, call it before the first `await`. In event handlers, use the `t` that `useI18n` returned in `setup`.

Outside of components, such as in navigation guards, use the `global` property of the instance that `createI18n` returns:

```js
import { createI18n } from 'vue-i18n'

const i18n = createI18n({
  locale: 'en',
  messages: {
    en: { hello: 'Hello!' }
  }
})

i18n.global.t('hello')
```

<a id="v11-27"></a><a id="v11-31"></a>
<a id="v12-26"></a><a id="v12-28"></a>

### Vue I18n is not installed

| v11 | v12 | Error |
| --- | --- | --- |
| 27 | 26 | Need to install with `app.use` function |
| 31 | 28 | Need to install with `provide` function |

Install the instance that `createI18n` returns with `app.use(i18n)`, before you mount the application. A test that mounts a component needs it too, such as `mount(Component, { global: { plugins: [i18n] } })` with Vue Test Utils.

In a custom element, provide the instance with `I18nInjectionKey` instead. See [Web Components](../advanced/wc).

<a id="v11-34"></a>
<a id="v12-30"></a>

### Scope of `useI18n`

| v11 | v12 | Error |
| --- | --- | --- |
| 34 | - | Not available Compostion API in Legacy API mode. Please make sure that the legacy API mode is working properly |
| - | 30 | Duplicate local-scope `useI18n` call detected. Call `useI18n` only once per component. |

- In v11, `useScope: 'isolated'` is not available in the Legacy API mode. Set `legacy: false` in the options of `createI18n`.
- In v12, a component can have only one local scope. Use what the first call of `useI18n` returned, or `useScope: 'isolated'` for another scope. Only development has this error.

<a id="v11-17"></a><a id="v11-18"></a><a id="v11-19"></a><a id="v11-21"></a><a id="v11-22"></a><a id="v11-23"></a><a id="v11-24"></a><a id="v11-25"></a><a id="v11-28"></a><a id="v11-29"></a>
<a id="v12-17"></a><a id="v12-18"></a><a id="v12-19"></a><a id="v12-20"></a><a id="v12-21"></a><a id="v12-22"></a><a id="v12-23"></a><a id="v12-24"></a>

### Invalid values

| v11 | v12 | Error |
| --- | --- | --- |
| 17 | 17 | Invalid arguments |
| 18 | 18 | The date provided is an invalid Date object.Make sure your Date represents a valid date. |
| 19 | 19 | The argument provided is not a valid ISO date string |
| 21 | 20 | cannot support promise value |
| 22 | 21 | cannot support async function |
| 23 | 22 | cannot support locale type |
| 24 | 23 | Unexpected return type in composer |
| 25 | 24 | Invalid argument |
| 28 | - | Required in value: … |
| 29 | - | Invalid value |

- `t` and `rt` need a key or a message. The first argument is often `undefined` before the data of the component is loaded. The third argument of `rt` must be an object.
- `d` needs a valid `Date`, a number, or a string in the ISO 8601 format, such as `2026-12-27` or `2026-12-27T09:00:00Z`.
- The `locale` option must be a string, or a function that returns a string. The function cannot be async.
- For `t` and `rt`, message functions and `postTranslation` must return a string. For `<i18n-t>`, they must return an array.
- `v-t` needs a key, or an object with `path`.

<a id="v11-1"></a><a id="v11-15"></a><a id="v11-16"></a><a id="v11-20"></a><a id="v11-30"></a><a id="v11-32"></a><a id="v11-33"></a>
<a id="v12-1"></a><a id="v12-15"></a><a id="v12-16"></a><a id="v12-27"></a><a id="v12-29"></a>

## Other errors

| v11 | v12 | Error |
| --- | --- | --- |
| 1 | 1 | Expected token: '…' |
| 15 | 15 | unhandled codegen node type: '…' |
| 16 | 16 | unhandled mimifier node type: '…' |
| 20 | - | Not support non-string message |
| 30 | 27 | Cannot setup vue-devtools plugin |
| 32 | 29 | Unexpected error |
| 33 | - | Not compatible legacy VueI18n. |

These errors should not happen. If you see one of them, please [open an issue](https://github.com/intlify/vue-i18n/issues).
