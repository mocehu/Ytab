<template>
  <a-config-provider :theme="themeConfig">
    <a-flex gap="middle" vertical class="app_main_box">
      <Home />
    </a-flex>
  </a-config-provider>
</template>

<script setup>
import { ref } from "vue";
import useThemeStore from "@/stores/modules/theme";
import Home from "@/views/home.vue";
const themeStore = useThemeStore();
const themeConfig = ref(themeStore.theme);
</script>

<style>
</style>