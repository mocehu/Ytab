<template>
  <a-typography-title>WebTab</a-typography-title>

  <div>
    <a-tag color="success">
      <template #icon>
        <CodeOutlined/>
      </template>
      Vue.js
    </a-tag>
    <a-tag color="cyan">
      <template #icon>
        <ThunderboltOutlined/>
      </template>
      Vite
    </a-tag>
    <a-tag color="processing">
      <template #icon>
        <AntDesignOutlined/>
      </template>
      AntDesign
    </a-tag>

  </div>
  <a-divider />
  <a-typography-title :level="5">屎山代码遥遥领先</a-typography-title>

</template>
<script setup>
import {
  CodeOutlined,
  ThunderboltOutlined,
  AntDesignOutlined

} from '@ant-design/icons-vue';
</script>