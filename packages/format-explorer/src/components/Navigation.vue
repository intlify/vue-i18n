<!-- eslint-disable vue/multi-word-component-names -->
<script setup lang="ts">
const commitURL = `https://github.com/intlify/vue-i18n/tree/${__COMMIT__}`
const commitLabel = `@${__COMMIT__}`
</script>

<template>
  <div>
    <h1>Intlify Message Format Explorer</h1>
    <a :href="commitURL" target="_blank">{{ commitLabel }}</a>
  </div>
</template>

<style scoped>
h1 {
  font-size: 1.6rem;
  margin: 0;
  margin-left: 2rem;
  margin-right: 2rem;
  display: inline-block;
}
ul {
  list-style-type: none;
  display: inline-block;
}
a {
  font-weight: 600;
  color: #ffad33;
}
</style>
