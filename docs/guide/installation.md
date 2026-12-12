# Installation


## Compatibility Note

- Vue.js `3.0.0`+

## Package managers

> [!IMPORTANT]
> When running `npm install`, v11 may appear as deprecated. **This was a mistake when deprecating v9 and v10. v11 will continue to be maintained**.

::: code-group

```sh [npm]
npm install vue-i18n@11
```

```sh [yarn]
yarn add vue-i18n@11
```

```sh [pnpm]
pnpm add vue-i18n@11
```

:::

When using with a module system, you must explicitly install the `vue-i18n`
via `app.use()`:


```js
import { createApp } from 'vue'
import { createI18n } from 'vue-i18n'

const i18n = createI18n({
  // something vue-i18n options here ...
})

const app = createApp({
  // something vue options here ...
})

app.use(i18n)
app.mount('#app')
```


## Direct Download

<https://unpkg.com/vue-i18n@11>

[unpkg.com](https://unpkg.com) provides a npm-based CDN links. The above link will always point to the latest release on npm.

### Global import

```html
<script src="https://unpkg.com/vue@3"></script>
<script src="https://unpkg.com/vue-i18n@11"></script>
```

You can also use a specific version/tag via URLs like <https://unpkg.com/vue-i18n@11.0.0/dist/vue-i18n.global.js>

### ES Modules import

The ES module build of Vue I18n imports `vue` by its name, so tell the browser where `vue` is with an [import map](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/script/type/importmap), as [the Quick Start of Vue](https://vuejs.org/guide/quick-start.html#enabling-import-maps) does. Put the import map before the module scripts that use it:

```html
<script type="importmap">
  {
    "imports": {
      "vue": "https://unpkg.com/vue@3/dist/vue.esm-browser.js",
      "vue-i18n": "https://unpkg.com/vue-i18n@11/dist/vue-i18n.esm-browser.js"
    }
  }
</script>

<script type="module">
  import { createApp } from 'vue'
  import { createI18n } from 'vue-i18n'

  const i18n = createI18n({
    // something vue-i18n options here ...
  })

  const app = createApp({
    // something vue options here ...
  })

  app.use(i18n)
  app.mount('#app')
</script>
```

For production, use the `*.esm-browser.prod.js` files, such as <https://unpkg.com/vue-i18n@11/dist/vue-i18n.esm-browser.prod.js>.

You can also use a specific version/tag via URLs like <https://unpkg.com/vue-i18n@11.0.0/dist/vue-i18n.esm-browser.js>

