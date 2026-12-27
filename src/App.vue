<template>
  <a-config-provider :theme="themeStore.antTheme" :locale="zhCN">
    <div class="app-viewport">
      <Home v-if="ready" />
      <div v-else-if="fatalError" class="boot-screen">
        <img class="boot-mark" :src="brandLogo" alt="Y-Tab" />
        <h1>暂时无法打开本地桌面</h1>
        <p>{{ fatalError }}</p>
        <button class="soft-button" type="button" @click="reload">重新加载</button>
      </div>
      <div v-else class="boot-screen" aria-live="polite">
        <img class="boot-mark boot-mark-pulse" :src="brandLogo" alt="Y-Tab" />
        <p class="boot-caption">正在打开你的本地桌面…</p>
      </div>
    </div>
  </a-config-provider>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue';
import zhCN from 'ant-design-vue/es/locale/zh_CN';
import Home from '@/views/home.vue';
import useDataStore from '@/stores/modules/data';
import useThemeStore from '@/stores/modules/theme';
import useGridStore from '@/stores/modules/grid';
import useDesktopStore from '@/stores/modules/desktop';
import useDockStore from '@/stores/modules/dock';

const dataStore = useDataStore();
const themeStore = useThemeStore();
const gridStore = useGridStore();
const desktopStore = useDesktopStore();
const dockStore = useDockStore();

const ready = ref(false);
const fatalError = ref('');
const brandLogo = import.meta.env.BASE_URL + 'ytab_logo.png';

watch(
  () => themeStore.title,
  (value) => {
    document.title = value || 'Y-Tab';
  },
  { immediate: true },
);

async function bootstrap() {
  try {
    await dataStore.init();
    await themeStore.init();
    await gridStore.init();
    await desktopStore.init();
    await dockStore.init();
    ready.value = true;
  } catch (error) {
    console.error('Y-Tab 初始化失败：', error);
    fatalError.value = error?.message || '本地存储不可用，请检查浏览器是否禁用了 IndexedDB。';
  }
}

function reload() {
  window.location.reload();
}

onMounted(bootstrap);
</script>
