# Breaking Changes in v12

## Require Vue 3.6 or later

**Reason**: Vue I18n v12 gets the information of the current component instance with `useInstanceInfo()`, which Vue 3.6.0-rc.17 added, instead of `getCurrentInstance()` (see [Change `MissingHandler` signature](#change-missinghandler-signature)). `getCurrentInstance()` returns `null` in a Vapor component, while `useInstanceInfo()` works in both vdom and Vapor components. Vue 3.6.0-rc.16 and earlier do not have `useInstanceInfo()`, so Vue I18n v12 cannot be loaded with them:

```text
SyntaxError: The requested module 'vue' does not provide an export named 'useInstanceInfo'
```

### Migration

Update Vue to 3.6.0-rc.17 or later. The `peerDependencies` of `vue-i18n`, `petite-vue-i18n` and `@intlify/vue-i18n-core` require `vue` `^3.6.0-rc.17`.

## Require Node.js 24 or later

**Reason**: Node.js 22 reaches its [end of life](https://github.com/nodejs/Release#release-schedule) on April 30, 2027, so Vue I18n v12 is no longer tested with it. The `engines` of the packages require Node.js 24 or later, while v11 supports Node.js 22 or later.

This is about the Node.js that you use for development, builds and server-side rendering. It does not change the browsers that Vue I18n supports.

### Migration

Update Node.js to 24 or later.

## Drop CommonJS builds

**Reason**: Node.js 24, which Vue I18n v12 requires, can load ES modules with `require()`, so the packages do not need separate builds for CommonJS. All packages of v12 are ES modules only.

### What changed

The CommonJS files are gone: `index.js`, and `*.cjs`, `*.cjs.js` and `*.cjs.prod.js` in `dist`.

The ES module files for bundlers and Node.js in `dist` have the extension `.js` instead of `.mjs`:

| v11 | v12 |
| --- | --- |
| `vue-i18n.mjs` | `vue-i18n.js` |
| `vue-i18n.runtime.mjs` | `vue-i18n.runtime.js` |
| `vue-i18n.node.mjs` | `vue-i18n.node.js` |
| `vue-i18n.runtime.node.mjs` | `vue-i18n.runtime.node.js` |

The other files in `dist`, such as `vue-i18n.global.js`, `vue-i18n.esm-browser.js` and `vue-i18n.esm-bundler.js`, have the same names as in v11. `petite-vue-i18n` and the `@intlify/*` packages changed in the same way.

### Migration

If you load the packages by their names, you do not need to change your code. `require('vue-i18n')` also works, in Node.js and in bundlers, and gives the same module as `import`.

In the following cases, you need to change your code or settings:

- **Paths to the files in `dist`**, such as an alias in the settings of your bundler: use the new names in the table above.
- **TypeScript**: if [`module`](https://www.typescriptlang.org/tsconfig/#module) is `node16` or `node18`, TypeScript reports an error for the CommonJS files that load the packages. Set it to `node20` or `nodenext`.
- **Jest**: Jest cannot load the ES modules in `node_modules` as they are. Let it transform them, as it does with your own code:

<!-- eslint-skip -->

```js
// jest.config.js
module.exports = {
  // ...
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|vue-i18n|petite-vue-i18n|@intlify)/)'
  ]
}
```

The transformer also needs to handle `.js` files and turn ES modules into CommonJS:

- `babel-jest`, which Jest uses by default, does so with `@babel/preset-env`. Set the preset in `babel.config.js`, because [`.babelrc` does not apply to the files in `node_modules`](https://babeljs.io/docs/config-files#file-relative-configuration).
- The default preset of `ts-jest` transforms only TypeScript files. Use its preset `ts-jest/presets/js-with-ts` instead (`ts-jest` 29.3.2 or later).

## Drop Legacy API mode

**Reason**: Legacy API mode was deprecated in v11 as announced in the [v11 breaking changes](./breaking11.md#deprecate-legacy-api-mode). It was the API mode compatible with Vue I18n v8 for Vue 2, provided to smooth the migration from v8 to v9.

With v12, Legacy API mode has been completely removed. The `legacy` option in `createI18n` is no longer available, and all applications must use Composition API mode.

This only removes Vue I18n's Legacy API mode. It does **not** mean that every Vue component must be rewritten as `<script setup>` or Composition API-only component code. Vue Options API components can still use Vue I18n v12 by adding Vue's `setup()` option, calling `useI18n()` there, and returning the Composer APIs that the rest of the component needs.

### What's removed

- `legacy: true` option in `createI18n`
- `VueI18n` instance (the legacy interface)
- `VueI18nOptions` type
- `allowComposition` option (no longer needed as Composition API is the only mode)
- Legacy-specific injection APIs that depended on `VueI18n` instance

### Before (v11)

```ts
import { createI18n } from 'vue-i18n'

// Legacy API mode
const i18n = createI18n({
  legacy: true, // This was the default in earlier versions
  locale: 'en',
  messages: {
    en: { hello: 'Hello!' },
    ja: { hello: 'こんにちは！' }
  }
})

// Access via VueI18n instance
i18n.global.locale = 'ja'
```

```html
<!-- In Options API component -->
<template>
  <p>{{ $t('hello') }}</p>
</template>

<script>
export default {
  mounted() {
    // Access via this.$i18n (VueI18n instance)
    console.log(this.$i18n.locale)
    this.$i18n.locale = 'ja'
  }
}
</script>
```

### After (v12)

```ts
import { createI18n } from 'vue-i18n'

// Composition API mode (only mode available)
const i18n = createI18n({
  locale: 'en',
  messages: {
    en: { hello: 'Hello!' },
    ja: { hello: 'こんにちは！' }
  }
})

// Access via Composer instance
i18n.global.locale.value = 'ja'
```

```html
<!-- Using Composition API -->
<template>
  <p>{{ t('hello') }}</p>
</template>

<script setup>
import { useI18n } from 'vue-i18n'

const { t, locale } = useI18n()

// Change locale
locale.value = 'ja'
</script>
```

```html
<!-- Options API with useI18n in setup -->
<template>
  <p>{{ t('hello') }}</p>
</template>

<script>
import { useI18n } from 'vue-i18n'

export default {
  setup() {
    const { t, locale } = useI18n()
    return { t, locale }
  }
}
</script>
```

The `setup()` option is the bridge between a Vue Options API component and Vue I18n's Composition API. Call `useI18n()` at the top level of `setup()` and return the Composer properties or functions you want to use in the template, `computed`, `methods`, watchers, or lifecycle hooks.

### Migration

1. Remove `legacy: true` option from `createI18n`
2. Change locale access from `i18n.global.locale` to `i18n.global.locale.value`
3. Replace `this.$i18n` usage that depended on the `VueI18n` instance with `useI18n()` in the `setup()` function
4. For component-local translations or Composer APIs in Options API code, return `t()`, `d()`, `n()`, `locale`, etc. from `setup()`

For detailed migration guide, see:
- [Migration from Legacy API mode to Composition API mode](https://vue-i18n.intlify.dev/guide/migration/vue3.html)
- [Composition API usage](https://vue-i18n.intlify.dev/guide/advanced/composition.html)

### Detailed migration guide

#### Global `$t` / `$d` / `$n` usage

In v12, `$t()`, `$d()`, `$n()`, `$rt()`, `$tm()`, `$te()` remain available when `globalInjection: true` (the default). These are injected into Vue components from `app.config.globalProperties` and reference the **global scope** Composer. For component-local scope, use `t()` from `useI18n()`.

```html
<!-- v12: $t is still available in templates (global scope) -->
<template>
  <p>{{ $t('hello') }}</p>
</template>
```

You can still use globally injected `$t()` / `$d()` / `$n()` from templates and Options API instance code such as `methods` or `computed`. However, global injection only gives access to the global scope. If the component needs local messages, local datetime or number formats, or Composer methods that are not exposed through global injection, call `useI18n()` in `setup()` instead.

:::warning NOTICE
`useI18n()` must be called at the top level of `setup()`. Do not call it directly from `methods`, `computed`, watchers, or lifecycle hooks.
:::

When you need to migrate Options API code away from the legacy `VueI18n` instance, expose the Composer API from `setup()` and use the returned bindings from the rest of the component:

**Before (v11):**

```js
export default {
  methods: {
    greet() {
      return this.$t('hello')
    }
  },
  computed: {
    message() {
      return this.$t('welcome', { name: this.user })
    }
  },
  watch: {
    lang(val) {
      this.$i18n.locale = val
    }
  },
  mounted() {
    console.log(this.$t('ready'))
    console.log(this.$d(new Date(), 'long'))
    console.log(this.$n(1000, 'currency'))
  }
}
```

**After (v12) - `<script setup>`:**

```vue
<script setup>
import { useI18n } from 'vue-i18n'
import { watch, onMounted, computed } from 'vue'

const { t, d, n, locale } = useI18n()

function greet() {
  return t('hello')
}

const message = computed(() => t('welcome', { name: user.value }))

watch(lang, (val) => {
  locale.value = val
})

onMounted(() => {
  console.log(t('ready'))
  console.log(d(new Date(), 'long'))
  console.log(n(1000, 'currency'))
})
</script>
```

**After (v12) - Options API with `setup()`:**

```js
import { useI18n } from 'vue-i18n'

export default {
  props: {
    user: {
      type: String,
      required: true
    },
    lang: {
      type: String,
      default: 'en'
    }
  },

  setup() {
    const { t, d, n, locale } = useI18n()

    return {
      t,
      d,
      n,
      i18nLocale: locale
    }
  },

  computed: {
    message() {
      return this.t('welcome', { name: this.user })
    }
  },

  watch: {
    lang(val) {
      this.i18nLocale = val
    }
  },

  methods: {
    greet() {
      return this.t('hello')
    }
  },

  mounted() {
    console.log(this.t('ready'))
    console.log(this.d(new Date(), 'long'))
    console.log(this.n(1000, 'currency'))
  }
}
```

Properties returned from `setup()` are exposed to the template and to the Options API component instance. Returned refs, such as `locale`, are automatically unwrapped on `this`, so the example above assigns to `this.i18nLocale` instead of `this.i18nLocale.value`.

#### `$i18n` property changes

In v11, `this.$i18n` was a `VueI18n` instance with full access to all methods and properties. In v12, `$i18n` is changed to the `ExportedGlobalComposer` type, which exposes only the following properties:

| Property | Type | Description |
|---|---|---|
| `$i18n.locale` | `Locale` (string) | Current locale (get/set) |
| `$i18n.fallbackLocale` | `FallbackLocale` | Fallback locale (get/set) |
| `$i18n.availableLocales` | `Locale[]` | Available locales (read-only) |

Methods such as `this.$i18n.t()`, `this.$i18n.setLocaleMessage()`, etc. are no longer accessible via `$i18n`. Use `useI18n()` instead.

**Before (v11):**

```js
export default {
  mounted() {
    // VueI18n instance - full access to all methods
    this.$i18n.locale = 'ja'
    this.$i18n.setLocaleMessage('fr', { hello: 'Bonjour' })
    this.$i18n.mergeLocaleMessage('en', { goodbye: 'Goodbye' })
    console.log(this.$i18n.getLocaleMessage('en'))
    console.log(this.$i18n.t('hello'))
    console.log(this.$i18n.te('hello'))
    console.log(this.$i18n.tm('messages'))
    console.log(this.$i18n.d(new Date(), 'long'))
    console.log(this.$i18n.n(1000, 'currency'))
    this.$i18n.setDateTimeFormat('ja', { long: { /* ... */ } })
    this.$i18n.setNumberFormat('ja', { currency: { /* ... */ } })
    console.log(this.$i18n.silentTranslationWarn)
    console.log(this.$i18n.missing)
  }
}
```

**After (v12):**

```vue
<script setup>
import { useI18n } from 'vue-i18n'
import { onMounted } from 'vue'

const {
  locale,
  t, te, tm, d, n,
  setLocaleMessage, mergeLocaleMessage, getLocaleMessage,
  setDateTimeFormat, setNumberFormat,
  getMissingHandler
} = useI18n()

onMounted(() => {
  locale.value = 'ja'
  setLocaleMessage('fr', { hello: 'Bonjour' })
  mergeLocaleMessage('en', { goodbye: 'Goodbye' })
  console.log(getLocaleMessage('en'))
  console.log(t('hello'))
  console.log(te('hello'))
  console.log(tm('messages'))
  console.log(d(new Date(), 'long'))
  console.log(n(1000, 'currency'))
  setDateTimeFormat('ja', { long: { /* ... */ } })
  setNumberFormat('ja', { currency: { /* ... */ } })
  console.log(getMissingHandler())
})
</script>
```

#### Component-local messages

In v11, the `i18n` component option allowed defining local messages. In v12, the `i18n` component option has been removed from `ComponentCustomOptions`.

**Before (v11):**

```js
export default {
  i18n: {
    messages: {
      en: { title: 'My Component' },
      ja: { title: 'マイコンポーネント' }
    }
  },
  template: '<h1>{{ $t("title") }}</h1>'
}
```

**After (v12) - Use `useI18n` with `useScope: 'local'`:**

```vue
<script setup>
import { useI18n } from 'vue-i18n'

const { t } = useI18n({
  useScope: 'local',
  messages: {
    en: { title: 'My Component' },
    ja: { title: 'マイコンポーネント' }
  }
})
</script>

<template>
  <h1>{{ t('title') }}</h1>
</template>
```

If you keep the component written in Options API style, use the same `setup()` bridge:

```js
import { useI18n } from 'vue-i18n'

export default {
  setup() {
    const { t } = useI18n({
      useScope: 'local',
      messages: {
        en: { title: 'My Component' },
        ja: { title: 'マイコンポーネント' }
      }
    })

    return { t }
  },

  template: '<h1>{{ t("title") }}</h1>'
}
```

**After (v12) - Using SFC `<i18n>` custom block:**

```vue
<script setup>
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>

<template>
  <h1>{{ t('title') }}</h1>
</template>

<i18n>
{
  "en": { "title": "My Component" },
  "ja": { "title": "マイコンポーネント" }
}
</i18n>
```

When a `<i18n>` custom block is present, `useI18n()` automatically uses local scope.

#### `createI18n` option name changes

The following table maps v11 Legacy API option names to their v12 Composition API equivalents:

| v11 (VueI18nOptions) | v12 (ComposerOptions) | Change |
|---|---|---|
| `legacy: true` | (removed) | Composition API only |
| `silentTranslationWarn` | `missingWarn` | Logic inverted (`true` → `false`, `false` → `true`) |
| `silentFallbackWarn` | `fallbackWarn` | Logic inverted |
| `formatFallbackMessages` | `fallbackFormat` | Renamed |
| `warnHtmlInMessage` | `warnHtmlMessage` | Type changed: `'off'\|'warn'` → `boolean` (`'off'` → `false`, `'warn'` → `true`) |
| `escapeParameterHtml` | `escapeParameter` | Renamed |
| `sync` | `inheritLocale` | Renamed |
| `pluralizationRules` | `pluralRules` | Renamed |
| `sharedMessages` | (removed) | Merge into `messages` directly |

**Before (v11):**

```js
const i18n = createI18n({
  legacy: true,
  locale: 'en',
  silentTranslationWarn: true,
  silentFallbackWarn: true,
  formatFallbackMessages: true,
  warnHtmlInMessage: 'off',
  escapeParameterHtml: true,
  sync: false,
  pluralizationRules: { ru: customRule },
  sharedMessages: { en: { shared: 'Shared' } },
  messages: { en: { hello: 'Hello' } }
})
```

**After (v12):**

```js
const i18n = createI18n({
  locale: 'en',
  missingWarn: false,          // silentTranslationWarn: true → missingWarn: false
  fallbackWarn: false,         // silentFallbackWarn: true → fallbackWarn: false
  fallbackFormat: true,        // formatFallbackMessages → fallbackFormat
  warnHtmlMessage: false,      // warnHtmlInMessage: 'off' → warnHtmlMessage: false
  escapeParameter: true,       // escapeParameterHtml → escapeParameter
  inheritLocale: false,        // sync → inheritLocale
  pluralRules: { ru: customRule },  // pluralizationRules → pluralRules
  messages: {
    en: {
      hello: 'Hello',
      shared: 'Shared'          // sharedMessages merged directly into messages
    }
  }
})
```

#### `VueI18n` instance methods

In v11, message management was done via the `VueI18n` instance. In v12, use the equivalent methods on `Composer`:

| VueI18n Method | Composer Method | Change |
|---|---|---|
| `t()` | `t()` | Same |
| `rt()` | `rt()` | Same |
| `te()` | `te()` | Same |
| `tm()` | `tm()` | Same |
| `d()` | `d()` | Same |
| `n()` | `n()` | Same |
| `getLocaleMessage()` | `getLocaleMessage()` | Same |
| `setLocaleMessage()` | `setLocaleMessage()` | Same |
| `mergeLocaleMessage()` | `mergeLocaleMessage()` | Same |
| `getDateTimeFormat()` | `getDateTimeFormat()` | Same |
| `setDateTimeFormat()` | `setDateTimeFormat()` | Same |
| `mergeDateTimeFormat()` | `mergeDateTimeFormat()` | Same |
| `getNumberFormat()` | `getNumberFormat()` | Same |
| `setNumberFormat()` | `setNumberFormat()` | Same |
| `mergeNumberFormat()` | `mergeNumberFormat()` | Same |
| `missing` (property) | `getMissingHandler()` / `setMissingHandler()` | Property → Methods |
| `postTranslation` (property) | `getPostTranslationHandler()` / `setPostTranslationHandler()` | Property → Methods |

**Before (v11):**

```js
// Via i18n instance created by createI18n
i18n.global.locale = 'ja'
i18n.global.setLocaleMessage('fr', { hello: 'Bonjour' })
i18n.global.missing = (locale, key) => { /* ... */ }
```

**After (v12):**

```js
// locale is now a Ref, so .value is required
i18n.global.locale.value = 'ja'
// Methods are available with the same name
i18n.global.setLocaleMessage('fr', { hello: 'Bonjour' })
// missing is now accessed via methods
i18n.global.setMissingHandler((locale, key) => { /* ... */ })
```

#### `i18n.global` changes

In v11 Legacy API, `i18n.global` returned a `VueI18n` instance. In v12, it returns a `Composer` instance.

Key differences:
- `i18n.global.locale` — Changed from `string` to `WritableComputedRef<string>` (`.value` required)
- `i18n.global.fallbackLocale` — Changed to `WritableComputedRef` (`.value` required)
- `i18n.global.messages` — Changed to `ComputedRef` (`.value` required, read-only)
- `i18n.global.availableLocales` — Changed to `ComputedRef` (`.value` required, read-only)


## Drop Custom Directive `v-t`

**Reason**: The `v-t` custom directive was deprecated in v11 with a warning about being dropped in v12. See the [v11 breaking changes](./breaking11.md#deprecate-custom-directive-v-t) for details.

Replace all `v-t` directive usage with `$t()` (global scope) or `t()` from `useI18n()`.

### String syntax

```html
<!-- Before (v11) -->
<p v-t="'hello'"></p>

<!-- After (v12) -->
<p>{{ $t('hello') }}</p>
<!-- or with useI18n() -->
<p>{{ t('hello') }}</p>
```

### Object syntax (named arguments)

```html
<!-- Before (v11) -->
<p v-t="{ path: 'hello', args: { name: userName } }"></p>

<!-- After (v12) -->
<p>{{ $t('hello', { name: userName }) }}</p>
```

### Object syntax (pluralization)

```html
<!-- Before (v11) -->
<p v-t="{ path: 'car', plural: count }"></p>
<!-- or -->
<p v-t="{ path: 'car', choice: count }"></p>

<!-- After (v12) -->
<p>{{ $t('car', count) }}</p>
```

### Object syntax (locale override)

```html
<!-- Before (v11) -->
<p v-t="{ path: 'hello', locale: 'ja' }"></p>

<!-- After (v12) -->
<p>{{ $t('hello', {}, { locale: 'ja' }) }}</p>
<!-- or with useI18n() -->
<p>{{ t('hello', {}, { locale: 'ja' }) }}</p>
```

### Detection with eslint-plugin-vue-i18n

You can use the `@intlify/vue-i18n/no-deprecated-v-t` rule to detect all `v-t` usage in your codebase.

## Default pluralization now uses `Intl.PluralRules`

**Reason**: The previous default pluralization rule was a simple English-only implementation that did not correctly handle languages with complex plural categories (e.g., Russian, Arabic, Polish). Vue I18n v12 now uses `Intl.PluralRules` to automatically select the correct plural form based on the current locale.

### What changed

- When no custom `pluralRules` is set for a locale, Vue I18n automatically uses `Intl.PluralRules` to determine the correct plural category (zero, one, two, few, many, other)
- Message cases must be ordered according to the CLDR plural category order: `zero | one | two | few | many | other` (only include categories that exist for the locale)
- If the number of message cases exceeds the locale's plural category count, Vue I18n falls back to the previous default rule
- If `Intl.PluralRules` is not available in the runtime environment, or does not support the locale (e.g. `pt_BR`, which is not a BCP 47 language tag), Vue I18n falls back to the previous default rule

### Migration

If you were relying on the previous default rule for non-English locales **without** custom `pluralRules`, you need to reorder your message cases to match the CLDR plural category order for the locale.

**Before (v11) — Russian with custom `pluralRules`:**

No change needed. Custom `pluralRules` take priority and continue to work as before.

**After (v12) — Russian (automatic, no custom `pluralRules` needed):**

```js
const i18n = createI18n({
  locale: 'ru',
  // No pluralRules needed — Intl.PluralRules handles it automatically
  messages: {
    ru: {
      // Order: one | few | many | other (CLDR order for Russian)
      car: '{n} машина | {n} машины | {n} машин | {n} машин'
    }
  }
})
```

## The number for pluralization takes priority over a named `count` or `n`

**Reason**: If you passed a number for pluralization and a different number as the named value `count` or `n`, the named number selected the plural form. So a message that shows two numbers could get the wrong form.

### What changed

- The number for pluralization (an argument, or the `plural` option) always selects the plural form. A number in `count` or `n` selects it only if you don't pass the number for pluralization.
- If you also pass `0`, `false` or an empty string as `count` or `n`, the message shows that value. Before, it showed the number for pluralization instead.

### Before (v11)

```js
const messages = { en: { selected: '{count} of 1 file | {count} of {n} files' } }
const i18n = createI18n({ locale: 'en', messages })

i18n.global.t('selected', { count: 1 }, 10) // '1 of 1 file'
```

### After (v12)

```js
const messages = { en: { selected: '{count} of 1 file | {count} of {n} files' } }
const i18n = createI18n({ locale: 'en', messages })

i18n.global.t('selected', { count: 1 }, 10) // '1 of 10 files'
```

### Migration

- If you pass only the number for pluralization, only named values, or the same number for both, this change does not affect you.
- If the numbers are different, pass the one that should select the plural form as the number for pluralization.
- If a message now shows `0`, `false` or an empty string, and it should show the number for pluralization, leave out that named value.

## Change `MissingHandler` signature

**Reason**: Vue 3.6+ deprecates `getCurrentInstance()` API. The `MissingHandler` type previously received a `ComponentInternalInstance` as the third parameter, but this is no longer available.

### Before (v11)

```typescript
type MissingHandler = (
  locale: Locale,
  key: Path,
  instance?: ComponentInternalInstance,
  type?: string
) => string | void

const i18n = createI18n({
  missing: (locale, key, instance, type) => {
    // instance was ComponentInternalInstance
    console.warn(`Missing: ${key}`, instance?.uid)
  }
})
```

### After (v12)

```typescript
type MissingHandler = (
  locale: Locale,
  key: Path,
  uid?: number,
  type?: string
) => string | void

const i18n = createI18n({
  missing: (locale, key, uid, type) => {
    // uid is now passed directly as a number
    console.warn(`Missing: ${key}`, uid)
  }
})
```

### Migration

Replace `instance` parameter with `uid`:

```diff
 const i18n = createI18n({
-  missing: (locale, key, instance, type) => {
-    console.warn(`Missing key "${key}" in ${locale}`, instance?.uid)
+  missing: (locale, key, uid, type) => {
+    console.warn(`Missing key "${key}" in ${locale}`, uid)
   }
 })
```

## `$t` / `t()` type signature change for better key completion

**Reason**: The generic type parameter `Key extends string` in `$t` and `t()` function overloads prevented IDE autocompletion from showing `DefineLocaleMessage` resource keys. The `Key` type was too broad (`string`), causing IDEs to not prioritize the specific resource key literals.

### What changed

The `Key extends string` generic parameter has been removed from all `$t` and `t()` overloads. The `key` parameter type changed from `Key | ResourceKeys | number` to `ResourceKeys | (string & {}) | number`.

### Before (v11)

<!-- eslint-skip -->
```ts
$t<
  Key extends string,
  DefinedLocaleMessage extends ...,
  Keys = ...,
  ResourceKeys extends Keys = ...
>(
  key: Key | ResourceKeys | number
): string
```

### After (v12)

<!-- eslint-skip -->
```ts
$t<
  DefinedLocaleMessage extends ...,
  Keys = ...,
  ResourceKeys extends Keys = ...
>(
  key: ResourceKeys | (string & {}) | number
): string
```

### Impact

- **IDE autocompletion**: Resource keys defined via `DefineLocaleMessage` are now shown as suggestions
- **Any string is still accepted**: `string & {}` is compatible with `string`, so existing code continues to work
- **Generic type parameter removed**: If you were explicitly specifying the `Key` generic (e.g., `$t<'myKey'>(...)`), this will need to be removed

### Migration

Most code requires no changes. If you explicitly passed the `Key` generic type parameter, remove it:

```diff
- $t<'myKey'>('myKey')
+ $t('myKey')
```

## Deprecate `registerMessageCompiler`, `registerMessageResolver`, `registerLocaleFallbacker`

**Reason**: These global registration functions set module-scope variables, which causes several problems:

1. **`sideEffects: false` incompatibility** — Bundlers may tree-shake the module-scope calls, silently breaking the library at runtime
2. **Per-app customization not possible** — Global variables are shared across all Vue app instances, making it impossible to use different implementations per app
3. **Implicit dependency** — The registration happens at import time, making the dependency between packages implicit and hard to trace

### What changed

`registerMessageCompiler`, `registerMessageResolver`, and `registerLocaleFallbacker` are deprecated. Use the `messageCompiler`, `messageResolver`, and `localeFallbacker` options of `createI18n` (or `createCoreContext` for `@intlify/core-base` users) instead.

The deprecated functions still work for backward compatibility but will emit a warning in development mode. They will be removed in v13.

### Before (v11)

```ts
import { createI18n } from 'vue-i18n'
import { registerMessageResolver, resolveValue } from '@intlify/core-base'

registerMessageResolver(resolveValue)

const i18n = createI18n({
  locale: 'en',
  messages: { en: { hello: 'Hello!' } }
})
```

### After (v12)

```ts
import { createI18n } from 'vue-i18n'
import { resolveValue } from '@intlify/core-base'

const i18n = createI18n({
  locale: 'en',
  messageResolver: resolveValue,
  messages: { en: { hello: 'Hello!' } }
})
```

### For `@intlify/core-base` users

```diff
- import { createCoreContext, registerMessageCompiler, compile } from '@intlify/core-base'
- registerMessageCompiler(compile)
- const ctx = createCoreContext({ locale: 'en', messages: { ... } })
+ import { createCoreContext, compile, resolveValue, fallbackWithLocaleChain } from '@intlify/core-base'
+ const ctx = createCoreContext({
+   locale: 'en',
+   messages: { ... },
+   messageCompiler: compile,
+   messageResolver: resolveValue,
+   localeFallbacker: fallbackWithLocaleChain,
+ })
```

### Multiple Vue apps with different configurations

With the new option-based approach, each `createI18n` instance can have its own configuration:

```ts
// App A: custom resolver
const i18nA = createI18n({
  messageResolver: myCustomResolver,
  // ...
})
appA.use(i18nA)

// App B: default resolver
const i18nB = createI18n({
  // uses default resolveValue automatically
  // ...
})
appB.use(i18nB)
```

## `CoreErrorCodes` and `CompileErrorCodes` of `@intlify/core-base` are only types

**Reason**: They are the numbers of the errors. As values, they would add the numbers of all compile errors to the builds without the message compiler.

### What changed

`@intlify/core-base` and `@intlify/core` export `CoreErrorCodes` and `CompileErrorCodes` only as types. If you import them as values, TypeScript, Node.js and most bundlers report an error.

### Migration

- Compare the `code` of the error with its number. [Error Reference](../extra/errors) lists the numbers of v11 and v12, which are not always the same.
- `@intlify/message-compiler` still exports `CompileErrorCodes` as a value.

```diff
- import { CoreErrorCodes, datetime } from '@intlify/core-base'
+ import { datetime } from '@intlify/core-base'

  try {
    datetime(context, value)
  } catch (error) {
-   if (error.code === CoreErrorCodes.INVALID_ISO_DATE_ARGUMENT) {
+   if (error.code === 19) {
      // `value` is not an ISO date string
    }
  }
```

## `messages`, `datetimeFormats` and `numberFormats` are no longer written into

**Reason**: Vue I18n used the `messages`, `datetimeFormats` and `numberFormats` objects passed to `createI18n()` and `useI18n()` as its own state, and wrote into them. If several i18n instances got the same object, for example a module-level object passed to `createI18n()` on every server-side request, a change made through one instance appeared in all the others, including later requests from other users.

### What changed

- Vue I18n copies these objects and keeps its own state in the copies.
- `setLocaleMessage()`, `mergeLocaleMessage()`, `setDateTimeFormat()`, `mergeDateTimeFormat()`, `setNumberFormat()` and `mergeNumberFormat()` no longer write into your objects, and neither do SFC `<i18n>` blocks or the `flatJson` option.
- Writing into your objects after `createI18n()` is not supported: a new locale is not seen, and a change inside an existing locale may or may not be seen.

### Before (v11)

```js
const messages = { en: { hello: 'hello' } }
const i18n = createI18n({ locale: 'en', messages })

i18n.global.setLocaleMessage('ja', { hello: 'konnichiwa' })
console.log(messages.ja) // { hello: 'konnichiwa' }
```

### After (v12)

```js
const messages = { en: { hello: 'hello' } }
const i18n = createI18n({ locale: 'en', messages })

i18n.global.setLocaleMessage('ja', { hello: 'konnichiwa' })
console.log(messages.ja) // undefined
console.log(i18n.global.getLocaleMessage('ja')) // { hello: 'konnichiwa' }
```

### Migration

- If you add or change messages by writing into the object that you passed in, call `setLocaleMessage()` or `mergeLocaleMessage()` instead.
- If you read your object to get the current messages, read `i18n.global.messages.value` or call `getLocaleMessage()` instead.
- During server-side rendering, if you relied on an instance writing lazily loaded messages into a shared object so that later requests could skip loading them, keep the loaded messages in your own cache and pass them to each instance, for example with `setLocaleMessage()`.

## Unclosed placeholders at the end of a message are compile errors

**Reason**: The message compiler reported `Unterminated closing brace` for a placeholder that is not closed, such as `hi {name`, but not when the message ended with a space, a line break or a tab after it (`hi {name `), with a literal (`hi {'foo'`), or with `{` alone (`hi {`). Such messages compiled without an error, and were rendered as if the placeholder were closed, or without the `{`.

### What changed

A placeholder that is still open at the end of a message is now reported as `Unterminated closing brace`, like `hi {name`. As with other compile errors, `t()` throws, and `@intlify/unplugin-vue-i18n` fails the build.

### Before (v11)

```js
const i18n = createI18n({ locale: 'en', messages: { en: { hello: 'hi {name ' } } })

i18n.global.t('hello', { name: 'world' }) // 'hi world'
```

### After (v12)

```js
const i18n = createI18n({ locale: 'en', messages: { en: { hello: 'hi {name ' } } })

i18n.global.t('hello', { name: 'world' }) // throws SyntaxError: Message compilation error: Unterminated closing brace
```

### Migration

- Close the placeholder: `hi {name}`.
- To show `{` as text, use a literal: `hi {'{'}`.

## `availableLocales` is now a `ComputedRef`

**Reason**: `availableLocales` was a new array each time you read it. If you destructured it from `useI18n()` or `i18n.global`, it did not change when locales were added later.

### What changed

`availableLocales` of `useI18n()` and `i18n.global` is now a read-only `ComputedRef`, and it follows the locales that you add. This also applies if you already used the Composition API (`legacy: false`) in v11.

`$i18n.availableLocales` is still an array.

### Before (v11)

```js
if (!i18n.global.availableLocales.includes('ja')) {
  // load the messages of `ja`
}
```

### After (v12)

```js
if (!i18n.global.availableLocales.value.includes('ja')) {
  // load the messages of `ja`
}
```

### Migration

- In scripts, add `.value` where you read `availableLocales` from `useI18n()` or `i18n.global`. Without it, calls such as `includes()` and `forEach()` throw a `TypeError`. Do not add it to `this.$i18n.availableLocales`, which is still an array.
- In templates, `availableLocales` destructured from `useI18n()` works as before, because Vue unwraps top-level refs. If you read it through an object, such as `composer.availableLocales`, add `.value` there too.

## `fallbackRoot` of `useI18n()` is no longer ignored

**Reason**: `useI18n()` ignored `fallbackRoot`. A local scope always took the setting of `createI18n()`, so with `fallbackRoot: false` it still used the messages of the global scope.

### What changed

- `useI18n()` uses `fallbackRoot` with `useScope: 'local'` and `useScope: 'isolated'`. With `false`, a message, a datetime format or a number format that the scope does not have is no longer taken from the global scope or a parent scope. A linked message, such as `@:title`, still finds the messages of the global scope.
- Without the option, a scope takes the setting of its root (the global scope, or the parent scope). So a local scope inside a component with `fallbackRoot: false` does not fall back either.

In these examples, only the global scope has the message `title`: `'Global title'`.

### Before (v11)

```vue
<script setup>
import { useI18n } from 'vue-i18n'

const { t } = useI18n({ useScope: 'local', fallbackRoot: false })
</script>

<template>
  <!-- Global title -->
  <p>{{ t('title') }}</p>
</template>
```

### After (v12)

```vue
<script setup>
import { useI18n } from 'vue-i18n'

const { t } = useI18n({ useScope: 'local', fallbackRoot: false })
</script>

<template>
  <!-- title -->
  <p>{{ t('title') }}</p>
</template>
```

### Migration

- If a component now shows keys instead of messages, remove `fallbackRoot: false`, or add the missing messages to its scope.
- If the component gets `false` from a parent scope, pass `fallbackRoot: true` to use the messages of that parent scope. The messages of the global scope are used only if the parent scope falls back to it.
- If you set `composer.fallbackRoot = false` for a local or isolated scope because the option had no effect, you can pass the option to `useI18n()` instead.

## `modifiers` of `useI18n()` is no longer ignored

**Reason**: `useI18n()` ignored `modifiers`. A local scope always used the modifiers of `createI18n()`.

### What changed

- `useI18n()` uses `modifiers` with `useScope: 'local'` and `useScope: 'isolated'`.
- The messages of the scope can still use the modifiers of its root (the global scope, or the parent scope). When both have a modifier with the same name, they use the one of the scope.
- The messages of the global scope still use the modifiers of `createI18n()`, also when the scope links to them.

In these examples, `createI18n()` has no `kebabCase` modifier.

### Before (v11)

```vue
<script setup>
import { useI18n } from 'vue-i18n'

const { t } = useI18n({
  useScope: 'local',
  messages: { en: { name: 'My Button', label: 'id: @.kebabCase:name' } },
  modifiers: { kebabCase: (str) => str.toLowerCase().split(' ').join('-') }
})
</script>

<template>
  <!-- id: My Button -->
  <p>{{ t('label') }}</p>
</template>
```

### After (v12)

```vue
<script setup>
import { useI18n } from 'vue-i18n'

const { t } = useI18n({
  useScope: 'local',
  messages: { en: { name: 'My Button', label: 'id: @.kebabCase:name' } },
  modifiers: { kebabCase: (str) => str.toLowerCase().split(' ').join('-') }
})
</script>

<template>
  <!-- id: my-button -->
  <p>{{ t('label') }}</p>
</template>
```

### Migration

- If a component now shows another text, rename its modifier, or remove it from `useI18n()` to use the one of `createI18n()`.
- If you added the modifiers of a component to `createI18n()` because the option had no effect, you can move them to its `useI18n()`, unless messages of the global scope use them.

## Modifiers of linked messages get only texts in `<i18n-t>`

**Reason**: In `<i18n-t>`, a linked message can have elements and components from slots. If it had only one part, such as `{0}`, its modifier got that part, whatever it was. So `@.upper` removed the tag of an element, and did not change a text from a named slot.

### What changed

- In `<i18n-t>`, a modifier is called for each text of the linked message, also for the texts from slots.
- Elements and components from slots are no longer passed to modifiers. They and the texts inside them stay as they are.

`t()` and `$t()` work as before.

These examples use the following messages and custom modifier:

```js
import { h } from 'vue'
import { createI18n } from 'vue-i18n'

const i18n = createI18n({
  locale: 'en',
  messages: {
    en: {
      name: '{0}',
      upper: 'Hello @.upper:name',
      marked: 'Hello @.mark:name'
    }
  },
  modifiers: {
    mark: (value, type) => (type === 'vnode' ? h('mark', [value]) : value)
  }
})
```

### Before (v11)

```vue
<template>
  <!-- Hello BOB -->
  <i18n-t keypath="upper">
    <b>Bob</b>
  </i18n-t>

  <!-- Hello <mark><b>Bob</b></mark> -->
  <i18n-t keypath="marked">
    <b>Bob</b>
  </i18n-t>
</template>
```

### After (v12)

```vue
<template>
  <!-- Hello <b>Bob</b> -->
  <i18n-t keypath="upper">
    <b>Bob</b>
  </i18n-t>

  <!-- Hello <b>Bob</b> -->
  <i18n-t keypath="marked">
    <b>Bob</b>
  </i18n-t>
</template>
```

### Migration

- To change the text of an element, change it in the slot, for example <code v-pre>&lt;b&gt;{{ name.toUpperCase() }}&lt;/b&gt;</code>.
- If a custom modifier adds an element, put that element into the slot instead, for example `<mark><b>Bob</b></mark>`.
