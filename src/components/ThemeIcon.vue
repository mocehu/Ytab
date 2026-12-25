<template>
  <svg
    class="theme-icon"
    viewBox="0 0 24 24"
    width="1em"
    height="1em"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <template v-if="name === 'sun'">
      <circle cx="12" cy="12" r="4.1" />
      <path d="M12 2.2v2.1M12 19.7v2.1M4.1 4.1l1.5 1.5M18.4 18.4l1.5 1.5M2.2 12h2.1M19.7 12h2.1M4.1 19.9l1.5-1.5M18.4 5.6l1.5-1.5" />
    </template>
    <template v-else-if="name === 'moon'">
      <path d="M20.6 14.3A8.6 8.6 0 0 1 9.7 3.4 8.6 8.6 0 1 0 20.6 14.3Z" />
    </template>
    <template v-else>
      <rect x="3" y="4" width="18" height="13" rx="2.6" />
      <path d="M8 21h8M12 17v4" />
    </template>
  </svg>
</template>

<script setup>
defineProps({
  name: { type: String, default: 'system' },
});
</script>

<style scoped>
.theme-icon {
  display: inline-block;
  flex: 0 0 auto;
  vertical-align: -0.14em;
}
</style>
