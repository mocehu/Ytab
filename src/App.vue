<template>
  <a-config-provider
      :theme="{
      token: {
        borderRadiusLG :16,
        // borderRadius:10
      }
    }"
  >
    <a-flex gap="middle" vertical class="app_main_box">
      <Home/>
    </a-flex>
  </a-config-provider>
</template>

<script setup>

import Home from "@/views/home.vue"
</script>

<style>

.app_main_box {
  max-width: 1280px;
  margin: 0 auto;
}

body {
  background: linear-gradient(180deg, rgba(69, 146, 255, 0.8) 0%, rgba(255, 255, 255, 1) 65.97%);
  background-repeat: no-repeat;
  margin: 0;
  height: auto !important;
}
</style>
