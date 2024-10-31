<template>
  <a-config-provider
    :theme="themeConfig"
  >
    <a-flex gap="middle" vertical class="app_main_box">
      <Home @changeTheme="changeTheme"/>
    </a-flex>
  </a-config-provider>
</template>

<script setup>
import { ref } from "vue";
import { theme } from 'ant-design-vue';
import useThemeStore from '@/stores/modules/theme';
import Home from "@/views/home.vue";
const themeStore = useThemeStore();
const themeConfig = ref(themeStore.theme);
const changeTheme = (color) => {
  if (color === 'dark') {
    themeConfig.value.algorithm = theme.darkAlgorithm;
  } else {
    themeConfig.value.algorithm = theme.defaultAlgorithm;
  }
};

</script>

<style>
.app_main_box {
  max-width: 1280px;
  margin: 0 auto;
}

body {
  background: linear-gradient(
    180deg,
    rgba(69, 146, 255, 0.8) 0%,
    rgba(255, 255, 255, 1) 65.97%
  );
  background-repeat: no-repeat;
  margin: 0;
  height: auto !important;
}
.ant-popover-inner-content > p {
  margin: 0;
}
</style>
