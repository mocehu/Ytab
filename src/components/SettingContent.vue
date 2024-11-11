<template>
  <a-layout style="width: 100%">
    <a-layout-sider
      theme="light"
      :collapsed-width="0"
      :collapsed="collapsed"
      @collapse="onCollapse"
    >
      <a-menu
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
    </a-layout-sider>
    <a-layout style="width: fit-content">
      <div
        :style="{
          padding: '24px',
          background: '#fff',
          minHeight: props.isModelOrDrawer === 'drawer' ? '100%' : '26rem',
          maxHeight: props.isModelOrDrawer === 'drawer' ? '100%' : '53vh',
          overflow: 'auto',
        }"
      >
        <component :is="currentComponent" />
      </div>
    </a-layout>
  </a-layout>
</template>

<script setup>
import { ref, shallowRef } from "vue";
import GroupManagement from "./GroupManagement.vue";
import PersonalSettings from "./PersonalSettings.vue";
import About from "./About.vue";
import MenuTest from "./MenuTest.vue";

const props = defineProps(["isModelOrDrawer"]);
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
const collapsed = ref(false);
const currentComponent = shallowRef(GroupManagement);

const onCollapse = (coll) => {
  collapsed.value = coll;
};
const onSelect = ({ key }) => {
  const selectedItem = settings_items.find((item) => item.key === key);
  if (selectedItem) {
    currentComponent.value = selectedItem.component;
  }
};
</script>
<style scoped lang="less"></style>
