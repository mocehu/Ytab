<template>
  <a-menu
    v-if="props.isShow === 'menu'"
    v-model:selectedKeys="selectedKeys"
    mode="inline"
    @select="onSelect"
  >
    <a-menu-item
      v-for="settings_item in settings_items"
      :key="settings_item.key"
    >
      <span class="nav-text">{{ settings_item.label }}</span>
    </a-menu-item>
  </a-menu>
  <a-drawer
    v-model:open="open"
    :title="currentTitle"
    width="100%"
  >
    <div
      :style="{
        padding: '24px',
        background: '#fff',
        overflow: 'auto',
      }"
    >
      <component :is="currentComponent" />
    </div>
  </a-drawer>
</template>

<script setup>
import { ref, shallowRef } from "vue";
import GroupManagement from "./GroupManagement.vue";
import PersonalSettings from "./PersonalSettings.vue";
import About from "./About.vue";
import MenuTest from "./MenuTest.vue";

const props = defineProps(["isShow"]);
const emit = defineEmits(["updateTitle"]);
const selectedKeys = ref(["1"]); // 默认选中第一个
const settings_items = [
  {
    key: "1",
    label: "分组管理",
    component: GroupManagement,
  },
  {
    key: "2",
    label: "全局参数设置",
    component: PersonalSettings,
  },
  {
    key: "3",
    label: "关于",
    component: About,
  },
  {
    key: "4",
    label: "测试",
    component: MenuTest,
  },
];
const open = ref(false);
const currentComponent = shallowRef(GroupManagement);
const currentTitle = ref("");
const onSelect = ({ key }) => {
  const selectedItem = settings_items.find((item) => item.key === key);
  if (selectedItem) {
    currentComponent.value = selectedItem.component;
    currentTitle.value = selectedItem.label;
    open.value = true;

  }
};
</script>
<style scoped lang="less"></style>
