<template>
  <nav class="desktop-nav" aria-label="切换桌面" @contextmenu.stop>
    <div ref="strip" class="desktop-strip">
      <button
        v-for="(page, index) in desktop.pages"
        :key="page.id"
        type="button"
        class="desktop-tab"
        :aria-current="desktop.activeId === page.id ? 'page' : undefined"
        :disabled="disabled"
        :title="page.name"
        @click="choose(page.id)"
        @keydown.left.prevent="step(index, -1)"
        @keydown.right.prevent="step(index, 1)"
        @keydown.home.prevent="step(0, 0)"
        @keydown.end.prevent="step(0, -1)"
      >
        <span>{{ page.name }}</span>
        <small>{{ desktop.countPage(page) }}</small>
      </button>
    </div>
    <div class="page-tools">
      <a-popover v-if="overflow" v-model:open="expanded" trigger="click" placement="bottomRight">
        <template #content>
          <div ref="pageList" class="page-list" @keydown.esc.stop.prevent="closeList">
            <button
              v-for="(page, index) in desktop.pages" :key="page.id" type="button" :disabled="disabled"
              :aria-current="page.id === desktop.activeId ? 'page' : undefined" @click="choose(page.id)"
              @keydown.up.prevent="focusChoice(index - 1)" @keydown.down.prevent="focusChoice(index + 1)"
              @keydown.home.prevent="focusChoice(0)" @keydown.end.prevent="focusChoice(-1)"
            >
              <span :title="page.name">{{ page.name }}</span>
              <small>{{ desktop.countPage(page) }}</small>
              <CheckOutlined v-if="page.id === desktop.activeId" />
            </button>
          </div>
        </template>
        <button type="button" class="overflow-toggle" :disabled="disabled" title="所有桌面" aria-label="所有桌面"
          :aria-expanded="expanded" @keydown.down.prevent="expanded = true" @keydown.esc="closeList"><DownOutlined /></button>
      </a-popover>
      <button type="button" :disabled="disabled" title="新建桌面" aria-label="新建桌面" aria-haspopup="dialog" @click="showManager('create')">
        <PlusOutlined />
      </button>
      <button type="button" class="manage-pages" :disabled="disabled" title="管理桌面" aria-label="管理桌面" aria-haspopup="dialog" @click="showManager('list')">
        <ControlOutlined /><span>管理</span>
      </button>
    </div>
  </nav>

  <DesktopManager ref="manager" />
</template>

<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { CheckOutlined, ControlOutlined, DownOutlined, PlusOutlined } from '@ant-design/icons-vue';
import { message } from 'ant-design-vue';
import useDesktopStore from '@/stores/modules/desktop';
import DesktopManager from './DesktopManager.vue';

const props = defineProps({ disabled: Boolean });
const desktop = useDesktopStore();
const strip = ref(null);
const pageList = ref(null);
const manager = ref(null);
const expanded = ref(false);
const overflow = ref(false);
let observer;

function focusChoice(index) {
  const list = pageList.value;
  if (!list || !expanded.value) return;
  const count = list.children.length;
  const button = list.children[(index + count) % count];
  button?.focus({ preventScroll: true });
  button?.scrollIntoView({ block: 'nearest' });
}
function closeList() {
  expanded.value = false;
  strip.value.parentElement.querySelector('.overflow-toggle')?.focus({ preventScroll: true });
}
watch([expanded, pageList], ([visible, list], previous, onCleanup) => {
  if (!visible || !list) return;
  // 弹层首次打开会延迟挂载，复用时则先处于 display: none。
  const ready = new ResizeObserver(() => {
    if (!list.clientHeight) return;
    ready.disconnect();
    focusChoice(desktop.pages.indexOf(desktop.activePage));
  });
  ready.observe(list);
  onCleanup(() => ready.disconnect());
}, { flush: 'post' });

function revealActive() {
  const el = strip.value;
  if (!el) return;
  const toggleWidth = el.parentElement.querySelector('.overflow-toggle')?.offsetWidth || 0;
  overflow.value = el.scrollWidth > el.clientWidth + toggleWidth + 1;
  if (!overflow.value) expanded.value = false;
  const tab = el.querySelector('[aria-current]');
  if (!tab) return;
  const offset = tab.getBoundingClientRect().left - el.getBoundingClientRect().left;
  if (offset < 0) el.scrollLeft += offset;
  else if (offset + tab.offsetWidth > el.clientWidth) el.scrollLeft += offset + tab.offsetWidth - el.clientWidth;
}
onMounted(() => {
  observer = new ResizeObserver(revealActive);
  observer.observe(strip.value);
  revealActive();
});
onBeforeUnmount(() => observer?.disconnect());
watch(() => [desktop.activeId, ...desktop.pages.map((page) => page.name), ...desktop.pages.map(desktop.countPage)],
  revealActive, { flush: 'post' });

async function choose(id) {
  const fromList = expanded.value;
  expanded.value = false;
  if (props.disabled) return;
  try {
    if (id !== desktop.activeId) await desktop.switchPage(id);
    if (fromList) strip.value.querySelector('[aria-current]')?.focus({ preventScroll: true });
  }
  catch { message.error('无法保存桌面选择'); }
}
function step(index, delta) {
  const pages = desktop.pages;
  const next = (index + delta + pages.length) % pages.length;
  choose(pages[next].id);
  strip.value.children[next]?.focus({ preventScroll: true });
}
function showManager(mode) {
  expanded.value = false;
  manager.value.show(mode);
}
</script>

<style scoped>
.desktop-nav, .desktop-strip, .page-tools, .desktop-tab, .page-tools button {
  display: flex;
  align-items: center;
}
.desktop-nav {
  width: fit-content;
  max-width: 100%;
  margin: 0 auto 24px;
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: 22px;
  background: var(--panel-glass);
  box-shadow: var(--shadow-sm);
  backdrop-filter: var(--glass-blur);
}
.desktop-strip {
  min-width: 0;
  gap: 2px;
  overflow-x: auto;
  scrollbar-width: none;
  border-radius: 18px;
}
.desktop-tab, .page-tools button, .page-list button {
  border: none;
  background: transparent;
  color: var(--text-soft);
  cursor: pointer;
  font: inherit;
}
.desktop-tab {
  flex: none;
  height: 34px;
  padding: 0 13px;
  gap: 7px;
  font-size: 13px;
  font-weight: 550;
  border-radius: 18px;
}
.desktop-tab span {
  max-width: min(32vw, 154px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.desktop-tab small, .page-list small {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.desktop-tab:hover, .page-tools button:hover, .page-list button:hover {
  background: var(--soft-fill-hover);
}
.desktop-tab[aria-current] {
  background: var(--accent);
  color: white;
}
.desktop-tab:focus-visible, .page-list button:focus-visible { outline-offset: -3px; }
.desktop-tab[aria-current]:focus-visible { outline-color: white; }
.desktop-nav button:disabled { cursor: default; }
.page-tools {
  flex: none;
  padding-left: 4px;
  margin-left: 4px;
  border-left: 1px solid var(--border-strong);
}
.page-tools button {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  justify-content: center;
  font-size: 15px;
}
.page-tools .manage-pages {
  width: auto;
  min-width: 32px;
  padding: 0 10px;
  gap: 5px;
  border-radius: 16px;
}
.manage-pages span:last-child { font-size: 13px; font-weight: 550; }
@media (max-width: 600px) {
  .page-tools .manage-pages { padding: 0; }
  .manage-pages span:last-child { display: none; }
  .desktop-tab { padding: 0 9px; gap: 5px; }
}
.page-list {
  min-width: 154px;
  max-width: min(76vw, 300px);
  max-height: 50vh;
  overflow: auto;
  overscroll-behavior: contain;
}
.page-list button > span:first-child {
  overflow-wrap: anywhere;
  text-align: left;
}
.page-list button {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 12px;
  gap: 8px;
  border-radius: 8px;
}
.page-list small { margin-left: auto; }
.page-list button[aria-current] { background: var(--soft-fill); font-weight: 600; }
</style>
