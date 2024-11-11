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
          <p>{{ props.showModel === "card" ? "组件模式" : "卡片模式" }}</p>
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
    <a-modal
      v-if="isModelOrDrawer === 'model' && isShowMenu !== 'Mobile'"
      v-model:open="open"
      @ok="handleOk"
      width="800px"
      :closable="false"
    >
      <template #footer> </template>
      <a-typography-title :level="3">设置</a-typography-title>
      <SettingContent :isShowMenu="isShowMenu" />
    </a-modal>
    <a-drawer
      v-if="isModelOrDrawer === 'drawer' && isShowMenu !== 'Mobile'"
      v-model:open="open"
      width="100%"
      title="设置"
      placement="right"
      style="min-width: 780px"
    >
      <SettingContent
        :isShowMenu="isShowMenu"
        :isModelOrDrawer="isModelOrDrawer"
      />
    </a-drawer>
    <a-drawer
      v-if="isShowMenu === 'Mobile'"
      v-model:open="MobileDrawer"
      title="设置"
      width="100%"
      :footer-style="{ textAlign: 'right' }"
    >
      <SettingContentMobile :isShow="isShow" />
    </a-drawer>
  </div>
</template>

<script setup>
import { ref, nextTick, onMounted, onUnmounted } from "vue";
import useThemeStore from "@/stores/modules/theme";
import SettingContent from "./SettingContent.vue";
import SettingContentMobile from "./SettingContentMobile.vue";
import {
  BulbOutlined,
  SettingOutlined,
  SyncOutlined,
  BulbFilled,
  AppstoreOutlined,
  LayoutOutlined,
} from "@ant-design/icons-vue";
const themeStore = useThemeStore();
const props = defineProps(["showModel"]);
const emit = defineEmits(["changeModel"]);
const themes = ref(true);
const loading = ref(false);
const open = ref(false);
const MobileDrawer = ref(false);
const isModelOrDrawer = ref("model");
const isShowModel = ref(true);
const isShowMenu = ref("PC");
const isShow = ref("");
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
  MobileDrawer.value = true;
  isShow.value = "menu";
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

// 检查设备类型
const isMobileDevice = () => {
  const res = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
  );
  return res;
};

// 检查设备宽度 显示与隐藏切换按钮
const checkDeviceType = () => {
  isModelOrDrawer.value = window.innerWidth > 992 ? "model" : "drawer";
  isShowMenu.value = isMobileDevice() ? "Mobile" : "PC";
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

<style scoped lang="less">
.ant-drawer-body {
  .ant-layout {
    background: transparent !important;
  }
}
</style>
