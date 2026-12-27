<template>
  <section class="usage-settings" aria-label="最近打开与隐私">
    <div class="heading">
      <strong>最近打开的网页</strong>
      <a-switch aria-label="显示最近打开的网页" :disabled="busy || stats.privateWindow"
        :checked="stats.enabled" @change="value => setMode(value ? 'app' : 'off')" />
    </div>
    <p v-if="stats.privateWindow">隐私窗口不记录最近打开的网页。</p>
    <p v-else-if="stats.mode === 'history'">按已收藏网址读取近 30 天的本机历史，按最近访问时间排序。结果只在当前页内存中使用。</p>
    <p v-else>从 Y-Tab 打开书签后，网页立即出现在 Dock 固定项右侧，最近打开的排在最前。每个网址只在本机保留最后一次打开时间，最多保留 30 天。</p>
    <p v-if="stats.canUseHistory && stats.mode !== 'history' && !stats.privateWindow">可单独授权使用已收藏网址的近 30 天本机历史。切换会清空已有打开记录。</p>
    <button v-if="stats.canUseHistory && !stats.privateWindow" type="button" :disabled="busy"
      @click="setMode(stats.mode === 'history' ? 'app' : 'history')">
      {{ stats.mode === 'history' ? '改用 Y-Tab 打开记录' : '授权并仅使用已收藏网址的本机历史' }}
    </button>
    <p v-if="stats.historyBusy" role="status">正在核对本机记录…</p>
    <button v-if="stats.historyError" type="button" @click="stats.refreshHistory">{{ stats.historyError }} · 重试</button>
    <template v-if="stats.enabled">
      <p>固定书签不会重复显示。右键最近打开的网页可排除网页或主机。关闭此功能会清空记录。</p>
      <div class="heading">
        <span>已记录 {{ Object.keys(stats.entries).length }} 个网址</span>
        <button type="button" :disabled="busy" @click="run(stats.clear, '已清空打开记录')">清空打开记录</button>
      </div>
    </template>
    <details v-if="stats.excluded.length || stats.hosts.length">
      <summary>已排除 {{ stats.excluded.length + stats.hosts.length }} 项 · 恢复后从下次打开开始记录</summary>
      <div v-for="host in stats.hosts" :key="host" class="heading">
        <span>{{ host }}</span>
        <button type="button" @click="run(() => stats.restore({ host }))">恢复主机</button>
      </div>
      <div v-for="id in stats.excluded" :key="id" class="heading">
        <span>{{ data.urls.find(item => item.id === id)?.name || '已删除的书签' }}</span>
        <button type="button" @click="run(() => stats.restore({ id }))">恢复网页</button>
      </div>
    </details>
  </section>
</template>

<script setup>
import { ref } from 'vue';
import { message } from 'ant-design-vue';
import useDataStore from '@/stores/modules/data';
import useUsageStore from '@/stores/modules/usage';

const data = useDataStore();
const stats = useUsageStore();
const busy = ref(false);

async function run(task, success) {
  if (busy.value) return;
  busy.value = true;
  try {
    await task();
    if (success) message.success(success);
  } catch (error) {
    message.error(error.message || '无法更新最近打开设置');
  } finally {
    busy.value = false;
  }
}

function setMode(value) {
  return run(() => stats.setMode(value));
}
</script>

<style scoped>
.usage-settings { display: grid; gap: 6px; padding-block: 12px; border-top: 1px solid var(--border); color: var(--text); font-size: .8125rem; }
.heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.heading span { overflow-wrap: anywhere; }
p { margin: 0; font-size: .75rem; line-height: 1.6; color: var(--muted); }
button:not(.ant-switch), summary { padding: 6px 0; border: none; color: var(--text-soft); background: transparent; text-align: left; cursor: pointer; }
.heading button { flex: none; }
button:not(.ant-switch):hover { text-decoration: underline; }
</style>
