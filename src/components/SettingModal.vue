<template>
  <div>
    <a-float-button-group shape="circle" :style="{ right: '24px' }">
      <a-popover trigger="hover">
        <template #content>
          <p>{{ themes ? "深色" : "浅色" }}</p>
        </template>
        <a-float-button @click="changeTheme">
          <template #icon>
            <BulbOutlined v-if="themes" />
            <BulbFilled v-else />
          </template>
        </a-float-button>
      </a-popover>
      <a-popover v-if="isShowModel" trigger="hover">
        <template #content>
          <p>{{ props.showModel === 'card' ? "组件模式" : "卡片模式" }}</p>
        </template>
        <a-float-button @click="changeModel">
          <template #icon>
            <LayoutOutlined v-if="props.showModel === 'card'" />
            <AppstoreOutlined v-else />
          </template>
        </a-float-button>
      </a-popover>
      <a-float-button @click="showModal">
        <template #icon>
          <SettingOutlined />
        </template>
      </a-float-button>
      <a-float-button @click="reload">
        <template #icon>
          <SyncOutlined />
        </template>
      </a-float-button>
      <a-back-top :visibility-height="0" />
    </a-float-button-group>
    <a-modal v-model:open="open" @ok="handleOk" width="fit-content">
      <template #footer> </template>
      <a-typography-title :level="3">设置</a-typography-title>
      <a-layout style="position: relative">
        <a-layout-sider
          breakpoint="lg"
          :collapsed-width="0"
          :collapsed="collapsed"
          theme="light"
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
          <a-button
            v-if="isVisibleCollapsed"
            @click="toggle"
            class="trigger"
            size=""
            type="primary"
          >
            <MenuFoldOutlined v-if="collapsed" />
            <MenuUnfoldOutlined v-else />
          </a-button>
        </a-layout-sider>
        <a-layout style="width: fit-content">
          <div
            :style="{
              padding: '0.8rem',
              paddingLeft: isPaddingLeft ? '0.8rem' : '13.3rem',
              width: '30vw',
              background: 'transparent',
              minHeight: '26.25rem',
              minWidth: '18rem',
              maxHeight: '53vh',
              overflow: 'auto',
            }"
          >
            <component :is="currentComponent" />
          </div>
        </a-layout>
      </a-layout>
    </a-modal>
  </div>
</template>

<script setup>
import { ref, shallowRef, nextTick, onMounted, onUnmounted } from "vue";
import useThemeStore from "@/stores/modules/theme";
import GroupManagement from "./GroupManagement.vue"; // 假设有这个组件
import PersonalSettings from "./PersonalSettings.vue"; // 假设有这个组件
import About from "./About.vue";
import MenuTest from "@/components/MenuTest.vue";
import {
  BulbOutlined,
  SettingOutlined,
  SyncOutlined,
  BulbFilled,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  AppstoreOutlined,
  LayoutOutlined
} from "@ant-design/icons-vue";
const themeStore = useThemeStore();
const props = defineProps(["showModel"]);
const emit = defineEmits(["changeModel"]);
const themes = ref(true);
const loading = ref(false);
const open = ref(false);
const collapsed = ref(false);
const isVisibleCollapsed = ref(false);
const isPaddingLeft = ref(false);
const isShowModel = ref(true);
const selectedKeys = ref(["1"]); // 默认选中第一个
let currentComponent = shallowRef(GroupManagement);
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
const changeTheme = () => {
  themes.value = !themes.value;
  themeStore.changeTheme(themes.value);
};
const changeModel = () => {
  const model = props.showModel === "card" ? "component" : "card";
  emit("changeModel", model);
};
const showModal = async () => {
  await nextTick();
  open.value = true;
};
const reload = () => {
  window.location.reload();
};
const handleOk = () => {
  loading.value = true;
  setTimeout(() => {
    loading.value = false;
    open.value = false;
  }, 2000);
};

const onSelect = ({ key }) => {
  for (const item of settings_items) {
    if (item.key === key) {
      currentComponent.value = item.component;
      break;
    }
  }
};

// 折叠
const toggle = () => {
  collapsed.value = !collapsed.value;
  checkPadding();
};
const onCollapse = (coll) => {
  collapsed.value = coll;
};

// 检查设备宽度 是否添加内边距
const checkPadding = () => {
  if (window.innerWidth >= 1500) {
    isPaddingLeft.value = collapsed.value;
  } else {
    isPaddingLeft.value = true;
  }
};
// 检查设备宽度 显示与隐藏切换按钮
const checkDeviceType = () => {
  isVisibleCollapsed.value = window.innerWidth > 992 ? true : false;
};

// 检查组件模式是否显示
const checkModel = () => {
  if (window.innerWidth < 1330) {
    isShowModel.value = false;
  } else {
    isShowModel.value = true;
  }
};

// 监听视口变化
const handleResize = () => {
  checkDeviceType();
  checkPadding();
  checkModel();
};

onMounted(() => {
  handleResize();
  window.addEventListener("resize", handleResize);
});
onUnmounted(() => {
  window.removeEventListener("resize", handleResize);
});
</script>

<style scoped>
:deep(.ant-layout-sider-zero-width-trigger) {
  top: 0px;
}
:deep(.ant-layout-sider-light) {
  position: absolute;
  z-index: 1;
  height: 100%;
  .ant-layout-sider-zero-width-trigger {
    display: flex !important;
  }
}
.trigger {
  position: absolute;
  left: 60px;
  top: -42px;
  z-index: 1;
  font-size: 1.2rem;
}
</style>
