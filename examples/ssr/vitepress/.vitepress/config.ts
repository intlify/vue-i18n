import vueI18n from '@intlify/unplugin-vue-i18n/vite'
import { defineConfig } from 'vitepress'

// https://vitepress.dev/reference/site-config
export default defineConfig({
  vite: {
    // `vue-i18n` is linked in this repository, and Vite does not pre-bundle linked packages by default.
    // You do not need this option when you install `vue-i18n` from npm.
    optimizeDeps: { include: ['vue-i18n'] },
    plugins: [
      vueI18n({
        ssr: true
      })
    ]
  },
  title: 'My Awesome Project',
  description: 'A VitePress Site',
  themeConfig: {
    // https://vitepress.dev/reference/default-theme-config
    nav: [
      { text: 'Home', link: '/' },
      { text: 'Examples', link: '/markdown-examples' }
    ],

    sidebar: [
      {
        text: 'Examples',
        items: [
          { text: 'Markdown Examples', link: '/markdown-examples' },
          { text: 'Runtime API Examples', link: '/api-examples' }
        ]
      }
    ],

    socialLinks: [{ icon: 'github', link: 'https://github.com/vuejs/vitepress' }]
  }
})
