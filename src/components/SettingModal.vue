<template>
  <div>
    <a-float-button-group shape="circle" :style="{ right: '24px' }">
      <a-float-button @click="showModal">
        <template #icon>
          <SettingOutlined/>
        </template>
      </a-float-button>
      <a-float-button>
        <template #icon>
          <SyncOutlined/>
        </template>
      </a-float-button>
      <a-back-top :visibility-height="0"/>
    </a-float-button-group>
    <a-modal v-model:open="open" @ok="handleOk" width="fit-content">
      <template #footer>
      </template>
      <a-typography-title :level="3">设置</a-typography-title>
      <a-layout>
        <a-layout-sider
            breakpoint="lg"
            collapsed-width="0"
            @collapse="onCollapse"
            @breakpoint="onBreakpoint"
            theme="light"
        >
          <a-menu v-model:selectedKeys="selectedKeys" mode="inline" @select="onSelect">
            <a-menu-item key="1">
              <span class="nav-text">分组管理</span>
            </a-menu-item>
            <a-menu-item key="2">
              <span class="nav-text">全局参数设置</span>
            </a-menu-item>
            <a-menu-item key="3">
              <span class="nav-text">关于</span>
            </a-menu-item>
          </a-menu>
        </a-layout-sider>
        <a-layout style="width: fit-content">
          <div :style="{ padding: '24px', background: '#fff', minHeight: '420px', minWidth: '540px' }">
            <component :is="settingComponent[currentComponent]"/>
          </div>
        </a-layout>
      </a-layout>
    </a-modal>
  </div>
</template>

<script setup>
import {ref} from 'vue';
import GroupManagement from './GroupManagement.vue'; // 假设有这个组件
import PersonalSettings from './PersonalSettings.vue'; // 假设有这个组件
import About from './About.vue';
import {SettingOutlined, SyncOutlined} from "@ant-design/icons-vue"; // 假设有这个组件

const loading = ref(false);
const open = ref(false);
const selectedKeys = ref(['1']); // 默认选中第一个
const settingComponent = {
  GroupManagement,
  PersonalSettings,
  About
}
const currentComponent = ref('GroupManagement'); // 默认显示的组件

const showModal = () => {
  open.value = true;
};

const handleOk = () => {
  loading.value = true;
  setTimeout(() => {
    loading.value = false;
    open.value = false;
  }, 2000);
};

const handleCancel = () => {
  open.value = false;
};

const onCollapse = (collapsed, type) => {
  console.log(collapsed, type);
};

const onBreakpoint = (broken) => {
  console.log(broken);
};

const onSelect = ({key}) => {
  switch (key) {
    case '1':
      currentComponent.value = 'GroupManagement';
      break;
    case '2':
      currentComponent.value = 'PersonalSettings';
      break;
    case '3':
      currentComponent.value = 'About';
      break;
  }
};
</script>

<style scoped>
</style>
