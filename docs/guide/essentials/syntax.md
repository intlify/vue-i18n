# Message Format Syntax

Vue I18n can use message format syntax to localize the messages to be displayed in the UI. Vue I18n messages are interpolations and messages with various feature syntax.

:::tip NOTE
The examples in this section use `$t` in templates, which is available via global injection (enabled by default). You can also use `t()` from `useI18n()` in your `<script setup>` for the same functionality.
:::

## Interpolations

Vue I18n supports interpolation using placeholders `{}` like "Mustache".

### Named interpolation

The Named interpolation can be interpolated in the placeholder using variable names defined in JavaScript.

As an example, the following locale messages resource:

```js
const messages = {
  en: {
    message: {
      hello: '{msg} world'
    }
  }
}
```

The locale messages is the resource specified by the `messages` option of `createI18n`. It’s defined `en` locale with `{ message: { hello: '{msg} world' } }`.

Named interpolation allows you to specify variables defined in JavaScript. In the locale message above, you can localize it by giving the JavaScript defined `msg` as a parameter to the translation function.

The variable name inside `{}` must starts with a letter (a-z, A-Z) or an underscore (`_`), followed by any combination of letters, digits, underscores (`_`), hyphens (`-`), or dollar signs (`$`).

Examples: `{msg}`, `{_userName}`, `{user-id}`, `{total$}`

The following is an example of the use of `$t` in a template:

```html
<p>{{ $t('message.hello', { msg: 'hello' }) }}</p>
```

The first argument is `message.hello` as the locale messages key, and the second argument is an object with `msg` property as a parameter to `$t`.

<!-- eslint-disable markdown/no-missing-label-refs -->

> [!TIP]
> The locale message resource key for the translation function can be specified for a specific resource namespace with using `.` (dot), just like a JavaScript object.

> [!TIP]
> `$t` has some overloads. About these overloads, see the [API Reference](../../api/vue/interfaces/ComponentCustomProperties.md#t)

<!-- eslint-enable markdown/no-missing-label-refs -->

As result the below:

```html
<p>hello world</p>
```

### List interpolation

The List interpolation can be interpolated in the placeholder using an array defined in JavaScript.

As an example, the following locale messages resource:

```js
const messages = {
  en: {
    message: {
      hello: '{0} world'
    }
  }
}
```

It is defined `en` locale with `{ message: { hello: '{0} world' } }`.

List interpolation allows you to specify array defined in JavaScript. In the locale message above, you can be localized by giving the `0` index item of the array defined by JavaScript as a parameter to the translation function.

The following is an example of the use of `$t` in a template:

```html
<p>{{ $t('message.hello', ['hello']) }}</p>
```

The first argument is `message.hello` as the locale messages key, and the second argument is an array that have `'hello'` item as a parameter to `$t`.

As result the below:

```html
<p>hello world</p>
```

### Literal interpolation

The Literal interpolation can be interpolated in the placeholder using literal string.

As an example, the following locale messages resource:

```js
const messages = {
  en: {
    address: "{account}{'@'}{domain}"
  }
}
```

It is defined `en` locale with `{ address: "{account}{'@'}{domain}" }`.

Literal interpolation allows you to specify string literal that is quoted with single quotation `’`. The message specified with literal interpolation is localized **as the string** by the translation function.

The following is an example of the use of `$t` in a template:

```html
<p>email: {{ $t('address', { account: 'foo', domain: 'domain.com' }) }}</p>
```

The first argument is `address` as the locale messages key, and the second argument is an object with `account` and `domain` property as a parameter to `$t`.

As result the below:

```html
<p>email: foo@domain.com</p>
```

:::tip NOTE
Literal interpolation is useful for special characters in message format syntax, such as `{` and `}`, which cannot be used directly in the message.
:::

## Linked messages

If there’s a locale messages key that will always have the same concrete text as another one you can just link to it.

To link to another locale messages key, all you have to do is to prefix its contents with an *`@:key`* sign followed by the full name of the locale messages key including the namespace you want to link to.

Locale messages the below:

```js
const messages = {
  en: {
    message: {
      the_world: 'the world',
      dio: 'DIO:',
      linked: '@:message.dio @:message.the_world !!!!'
    }
  }
}
```

It’s `en` locale that has hierarchical structure in the object.

The `message.the_world` has `the world` and `message.dio`. The `message.linked` has `@:message.dio @:message.dio @:message.the_world !!!!`, and it’s linked to the locale messages key with `message.dio` and `message.the_world`.

The following is an example of the use of `$t` in a template:

```html
<p>{{ $t('message.linked') }}</p>
```

The first argument is `message.linked` as the locale messages key as a parameter to `$t`.

As result the below:

```html
<p>DIO: the world !!!!</p>
```

:::tip NOTE
A linked key ends at a space, a tab, a line break, an [escape sequence](#escape-sequences), or one of `{`, `@`, `|`, `(` and `)`. Other characters, such as `.` and `!`, are read as part of the key. To put such a character right after a linked message, write the key with [Literal interpolation](#literal-interpolation): `@:{'message.the_world'}!!!!` results in `the world!!!!`.
:::

:::tip NOTE
A linked message that links back to itself, directly or through other linked messages, is not resolved: the key is shown instead, with a warning in development. A chain of links deeper than 32 levels is not resolved either.
:::

### Built-in Modifiers

If the language distinguish cases of character, you may need control the case of the linked locale messages.
Linked messages can be formatted with modifier *`@.modifier:key`*

The below modifiers are built-in available currently.

* `upper`: Uppercase all characters in the linked message
* `lower`: Lowercase all characters in the linked message
* `capitalize`: Capitalize the first character in the linked message

Locale messages the below:

```js
const messages = {
  en: {
    message: {
      homeAddress: 'Home address',
      missingHomeAddress: 'Please provide @.lower:message.homeAddress'
    }
  }
}
```

It’s `en` locale that has hierarchical structure in the object.

The `message.homeAddress` has `Home address`. The `message.missingHomeAddress` has `Please provide @.lower:message.homeAddress`, and it’s linked to the locale messages key with `message.homeAddress`.

Since the modifier `.lower` is specified in the above example, so the linked `message.homeAddress` key is resolved, after that is evaluated it.

The following is an example of the use of `$t` in a template:

```html
<label>{{ $t('message.homeAddress') }}</label>
<p class="error">{{ $t('message.missingHomeAddress') }}</p>
```

As result the below:

```html
<label>Home address</label>
<p class="error">Please provide home address</p>
```

### Custom Modifiers

If you want to use non built-in modifiers, you can use your custom modifiers.

To use custom modifiers, you must specify them in `modifiers` option of `createI18n`:

```js
const i18n = createI18n({
  locale: 'en',
  messages: {
    // set something locale messages ...
  },
  // set custom modifiers at `modifiers` option
  modifiers: {
    snakeCase: (str) => str.split(' ').join('_')
  }
})
```

Locale messages the below:

```js
const messages = {
  en: {
    message: {
      snake: 'snake case',
      custom_modifier: "custom modifiers example: @.snakeCase:{'message.snake'}"
    }
  }
}
```

It’s `en` locale that has hierarchical structure in the object.

The `message.snake` has `snake case`. The `message.custom_modifier` has `custom modifiers example: @.snakeCase:{'message.snake'}`, and it’s linked to the locale messages key, which is interpolated with literal.

To use custom modifiers in the messages of one component only, specify them in the `modifiers` option of its `useI18n`:

```vue
<script setup>
import { useI18n } from 'vue-i18n'

const { t } = useI18n({
  useScope: 'local',
  messages: {
    en: {
      name: 'My Button',
      label: 'id: @.kebabCase:name'
    }
  },
  modifiers: {
    kebabCase: (str) => str.toLowerCase().split(' ').join('-')
  }
})
</script>

<template>
  <!-- id: my-button -->
  <p>{{ t('label') }}</p>
</template>
```

These messages can also use the modifiers of the root (the global scope, or the parent scope). When both have a modifier with the same name, they use the one of the component. The messages of the global scope always use the modifiers of `createI18n`, also when the component links to them.

:::tip NOTE
You can use the interpolations (Named, List, and Literal) for the key of Linked messages shown below.
:::


This example shows the use of modifiers (`@.lower`, `@.upper`, `@.capitalize`) combined with named, list, and literal interpolations.


```js
const messages = {
  en: {
    message: {
      greeting: "Hello, @.lower:{'message.name'}! You have {count} new messages.",
      name:"{name}"
    },

    welcome: "Welcome, @.upper:{'name'}! Today is @.capitalize:{'day'}.",
    name: '{0}',
    day: '{1}',

    literalMessage: "This is an email: foo{'@'}@.lower:domain",
    domain: 'SHOUTING'
  }
}
```
### Named interpolation with modifier

In `message.greeting`, we use a named interpolation for `{count}` and link to `message.name`, applying the .lower modifier.

The key `message.name` contains `{name}`, which will be interpolated with the passed `name` param.

The `message.greeting` is linked to the locale message key `message.name`.

```html
<p>{{ $t('message.greeting', { name: 'Alice', count: 5 }) }}</p>
```
As result, the below

```html
<p>Hello, alice! You have 5 new messages.</p>
```

### List interpolation with modifier

In this case, the values for `{0}` and `{1}` are passed as an array. The keys `name` and `day` are resolved using list interpolation and transformed with modifiers.

```html
<p>{{ $t('welcome', ['bob', 'monday']) }}</p>
```

As result, the below

```html
<p>Welcome, BOB! Today is Monday.</p>
```

### Literal interpolation with modifier

In this example, we use a literal string inside the message and apply the `.lower` modifier.

```html
<p>{{ $t('literalMessage') }}</p>
```

Here, the modifier is applied to the content inside `domain`, and the `@` is preserved as literal output.

As result, the below

```html
<p>This is an email: foo@shouting</p>
```

## Special Characters

The following characters used in the message format syntax are processed by the compiler as special characters:

- `{`
- `}`
- `@`
- `$`
- `|`

If you want to use these characters, you can use the [Literal interpolation](#literal-interpolation) or **escape sequences**.

### Escape Sequences

:::tip NOTE
Escape sequences are supported from v12 onwards.
:::

You can escape special characters with a backslash (`\`) prefix, similar to escape sequences in C:

| Escape | Result | Description |
|--------|--------|-------------|
| `\{` | `{` | Literal open brace |
| `\}` | `}` | Literal close brace |
| `\@` | `@` | Literal at sign |
| `\|` | `\|` | Literal pipe |
| `\\` | `\` | Literal backslash |

For example, the following locale messages resource:

```js
const messages = {
  en: {
    address: '{account}\\@{domain}',
    braces: 'hello \\{world\\}',
    choices: 'option A \\| option B'
  }
}
```

The following is an example of the use of `$t` in a template:

```html
<p>{{ $t('address', { account: 'foo', domain: 'domain.com' }) }}</p>
<p>{{ $t('braces') }}</p>
<p>{{ $t('choices') }}</p>
```

As result the below:

```html
<p>foo@domain.com</p>
<p>hello {world}</p>
<p>option A | option B</p>
```

:::tip NOTE
A backslash followed by a character that is not a special character is treated as a literal backslash. For example, `\n` in a message remains as `\n` (backslash + n), not a newline.
:::

## Usage in `<script setup>`

In `<script setup>` (Composition API), destructure `t` from `useI18n()` instead of using `$t`:

```vue
<script setup>
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>

<template>
  <p>{{ t('message.hello', { msg: 'hello' }) }}</p>
</template>
```

For more advanced usage (local scope messages, isolated scope for composables), see the [Composition API guide](../advanced/composition.md).

## HTML Message

You can localize it with messages that contain HTML.

:::danger DANGER
:warning: Dynamically localizing arbitrary HTML on your site can be very dangerous because it can easily lead to XSS vulnerabilities. Only use HTML interpolation on trusted content and never on user-provided content.

We recommended using the [Component interpolation](../advanced/component).
:::

:::warning NOTICE
If the message contains HTML, Vue I18n outputs a warning to console when development mode (`process.env`<wbr/>`.NODE_ENV !== 'production'`), Vue I18n outputs  warning to console.

You can control warning output with the `warnHtmlMessage` option in `createI18n` or `useI18n`.
:::

As an example, the following locale messages resource:

```js
const messages = {
  en: {
    message: {
      hello: 'hello <br> world'
    }
  }
}
```

It is defined `en` locale with `{ message: { hello: 'hello <br> world' } }`.

The following is an example of the use of `v-html` and `$t` in a template:

```html
<p v-html="$t('message.hello')"></p>
```

As result, the below:

```html
<p>hello
<!--<br> exists but is rendered as html and not a string-->
world</p>
```

### Using the escapeParameter option

To help mitigate XSS risks when using HTML messages, Vue I18n provides the `escapeParameter` option. When enabled, this option escapes interpolation parameters and sanitizes the final translated HTML.

Enable it globally via `createI18n`:

```js
const i18n = createI18n({
  locale: 'en',
  escapeParameter: true,
  messages: {
    en: {
      message: {
        welcome: 'Welcome <strong>{name}</strong>!'
      }
    }
  }
})
```

The local scopes, such as `useI18n()` with options and the `<i18n>` custom blocks of single-file components, use this setting too, unless they set `escapeParameter` themselves.

Or enable it per translation:

```vue
<script setup>
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const greeting = t('message.welcome', { name: userInput }, { escapeParameter: true })
</script>
```

#### How it works

When the `escapeParameter` option is enabled:
- HTML special characters (`<`, `>`, `"`, `'`, `&`, `/`, `=`) in interpolation parameters are escaped
- Interpolation parameters that are not strings, such as arrays and objects, are escaped after they are turned into text
- The final translated HTML is sanitized to prevent XSS attacks:
  - Tags and attributes are read in the same way as the HTML parser of browsers, so that every attribute is checked
  - Dangerous characters in HTML attribute values are escaped
  - Event handler attributes (`onclick`, `onerror`, etc.) are neutralized
  - The `srcdoc` attribute of `<iframe>` is neutralized, because its value is parsed as a nested HTML document
  - `<base>` elements are neutralized, because they change how the page resolves relative URLs
  - `<script>` elements are neutralized, because they run when the HTML is rendered on the server (SSR)
  - `<plaintext>` elements are neutralized, because they turn the rest of the page into text
  - SVG `<animate>` and `<set>` elements are neutralized, because they can change the target of an SVG link
  - JavaScript URLs in `href` (and `xlink:href` of SVG), `src`, `data`, `action`, `formaction`, and `style` attributes are disabled
  - `data:` URLs in `href` and `xlink:href` of SVG `<use>` are disabled, because `<use>` copies what they refer to into the page
  - `<` in the content of `<textarea>`, `<title>`, `<style>`, `<iframe>` and similar elements is escaped, and these elements are written with their end tags and without `/>` (`<style/>` becomes `<style>`), so that the content is read as text, and ends at the same place, in HTML and in SVG
  - SVG and MathML elements written as self-closing (`<path/>`) are written with their end tags (`<path></path>`), and a self-closing `<form/>` in SVG or MathML is turned into text, because in a table, browsers may read them as HTML elements, which ignore `/>` and stay open
  - Elements are followed as browsers open and close them, including SVG and MathML: an end tag that closes no element of the message is removed, and the elements that are still open at the end of the message are closed (a `<form>` is turned into text), because they would change how the rest of the page is read when the HTML is rendered on the server (SSR). For the same reason, `<foreignObject>`, `<desc>`, `<mi>` and similar SVG and MathML elements outside SVG and MathML are turned into text. A MathML `<annotation-xml>` is turned into text too when its `encoding` has a character reference that the sanitizer does not decode, because browsers may read its content as HTML
  - A `<form>` in a `<form>` of the message is turned into text (in SVG and MathML too), because browsers ignore an HTML `<form>` in a form, and its `</form>` could leave the outer form open, which would take in the fields that follow when the HTML is rendered on the server (SSR)
  - The attributes of `<html>` and `<body>` are removed, because browsers add them to the `<html>` and `<body>` of the page when the HTML is rendered on the server (SSR)
  - A tag, a comment, or an element like `<textarea>` that is not closed at the end of the message is turned into text, because it would take in the rest of the page when the HTML is rendered on the server (SSR)

#### Example

```js
const userInput = '<img src=x onerror=alert(1)>'

// Without escape parameter (DANGEROUS):
t('message.welcome', { name: userInput })
// Result: Welcome <strong><img src=x onerror=alert(1)></strong>!

// With escape parameter (SAFE):
t('message.welcome', { name: userInput }, { escapeParameter: true })
// Result: Welcome <strong>&lt;img src&#x3D;x onerror&#x3D;alert(1)&gt;</strong>!
```

:::warning IMPORTANT
`escapeParameter` protects HTML messages that you trust from the values passed to them. It does not make messages from untrusted sources safe to render with `v-html`.

A [message function](../advanced/function) receives the parameters as they are passed. Strings are already escaped, but other values, such as arrays, are not. Escape them when you put them into the result.

Even with the `escapeParameter` option enabled, you should still be cautious about using HTML in translations. Always validate and sanitize user input before using it in translations, and prefer [Component interpolation](../advanced/component) when possible.
:::
