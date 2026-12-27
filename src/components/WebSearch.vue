<template>
  <div class="web-search" @keydown.esc="showManager = false">
    <form class="web-search-box" role="search" :aria-label="`使用${currentEngine.name}搜索网页`" @submit.prevent="submitSearch">
      <SearchOutlined class="web-search-icon" aria-hidden="true" />
      <input
        ref="inputRef"
        v-model="query"
        class="web-search-input"
        type="search"
        name="search"
        inputmode="search"
        enterkeyhint="search"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        :placeholder="`使用 ${currentEngine.name} 搜索`"
        :aria-label="`搜索关键词，当前搜索引擎为${currentEngine.name}`"
        @keydown.esc="clearQuery"
      />
      <button
        v-if="query"
        type="button"
        class="web-search-clear"
        aria-label="清除搜索内容"
        title="清除搜索内容"
        @click="clearQuery"
      >
        <CloseCircleFilled aria-hidden="true" />
      </button>
      <label class="web-search-engine" :title="`切换搜索引擎，当前为${currentEngine.name}`">
        <span class="web-search-sr">选择搜索引擎</span>
        <select v-model="engineId" class="web-search-select" aria-label="选择搜索引擎">
          <option v-for="engine in engines" :key="engine.id" :value="engine.id">{{ engine.label }}</option>
        </select>
        <DownOutlined class="web-search-chevron" aria-hidden="true" />
      </label>
      <button type="button" class="web-search-manage" aria-label="管理搜索引擎" title="管理搜索引擎" :aria-expanded="showManager" @click="showManager = !showManager"><SettingOutlined /></button>
    </form>
    <div v-if="showManager" class="search-engine-manager" role="dialog" aria-label="管理搜索引擎">
      <div class="search-engine-manager-heading"><strong>自定义搜索引擎</strong><button type="button" @click="showManager = false">完成</button></div>
      <div v-if="customEngines.length" class="custom-engine-list">
        <div v-for="engine in customEngines" :key="engine.id" class="custom-engine-row">
          <span><strong>{{ engine.label }}</strong><small>{{ engine.template }}</small></span>
          <button type="button" aria-label="编辑搜索引擎" @click="editCustomEngine(engine)">编辑</button>
          <button type="button" aria-label="删除搜索引擎" @click="removeCustomEngine(engine.id)">删除</button>
        </div>
      </div>
      <form class="custom-engine-form" @submit.prevent="addCustomEngine">
        <input v-model="newEngineLabel" aria-label="搜索引擎名称" placeholder="名称，例如：知乎" maxlength="20" />
        <input v-model="newEngineTemplate" aria-label="搜索网址模板" placeholder="网址模板，使用 %s 代替关键词" maxlength="500" />
        <button type="submit">{{ editingId ? '保存' : '添加' }}</button>
      </form>
      <p v-if="error" class="engine-error" role="alert">{{ error }}</p>
      <button v-if="editingId" type="button" @click="clearDraft">取消编辑</button>
      <small class="search-engine-tip">网址模板必须包含 <code>%s</code> 或 <code>{query}</code>，只支持 http / https。</small>
    </div>
    <div v-if="showAiHint" class="ai-hint" role="group" aria-label="切换到 AI 问答">
      <span role="status">{{ aiHintMessage }}</span>
      <button v-if="manualCopy" type="button" @mousedown.prevent @click="copyAiPrompt">复制提示词</button>
      <button
        v-for="provider in aiProviders"
        :key="provider.name"
        type="button"
        @mousedown.prevent
        @click="askAi(provider)"
      >{{ provider.name }}</button>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { CloseCircleFilled, DownOutlined, SearchOutlined, SettingOutlined } from '@/utils/kubaiIcons';
import { openUrl } from '@/utils/link';

import { SEARCH_ENGINES_KEY as CUSTOM_STORAGE_KEY, SEARCH_ENGINE_KEY as STORAGE_KEY, readEngines, searchUrl } from '@/utils/searchEngines';
import { AI_PROVIDERS, buildAiPromptUrl } from '@/utils/aiProviders';

const editingId = ref('');
const error = ref('');
const builtinEngines = Object.freeze([
  { id: 'bing', name: 'Bing', label: 'Bing', search: (keyword) => `https://www.bing.com/search?q=${encodeURIComponent(keyword)}` },
  { id: 'baidu', name: '百度', label: '百度', search: (keyword) => `https://www.baidu.com/s?wd=${encodeURIComponent(keyword)}` },
  { id: 'google', name: 'Google', label: 'Google', search: (keyword) => `https://www.google.com/search?q=${encodeURIComponent(keyword)}` },
  { id: 'duckduckgo', name: 'DuckDuckGo', label: 'DuckDuckGo', search: (keyword) => `https://duckduckgo.com/?q=${encodeURIComponent(keyword)}` },
]);

function readCustomEngines() {
  try {
    return readEngines(window.localStorage.getItem(CUSTOM_STORAGE_KEY));
  } catch { return []; }
}

const customEngines = ref(readCustomEngines());
const engines = computed(() => [...builtinEngines, ...customEngines.value.map((item) => ({
  ...item,
  name: item.label,
  search: keyword => searchUrl(item.template, keyword),
}))]);

function storedEngine() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

const initialEngine = storedEngine();
const engineId = ref(engines.value.some((engine) => engine.id === initialEngine) ? initialEngine : 'bing');
const currentEngine = computed(() => engines.value.find((engine) => engine.id === engineId.value) || engines.value[0]);
const query = ref('');
const inputRef = ref(null);
const showManager = ref(false);
const newEngineLabel = ref('');
const newEngineTemplate = ref('');
const aiProviders = AI_PROVIDERS;
const manualCopy = ref(false);
const aiOpened = ref(false);
const aiHintMessage = computed(() => {
  if (manualCopy.value) return '自动复制失败，返回此页后可手动复制提示词';
  if (aiOpened.value) return '已打开 AI 页面，提示词已预填，可直接发送';
  return '问 AI · 打开后尝试预填到输入框';
});
const showAiHint = computed(() => {
  const text = query.value.trim();
  if (!/[\p{L}\p{N}]/u.test(text)) return false;
  const prose = text.replace(/(?:https?:\/\/|www\.)[^\s，。！？；、]+|\b[\w.-]+\.[a-z]{2,}(?:[/?#][^\s，。！？；、]+)?/gi, '');
  return /[，。！？；、…!?;]|\.(?=\s|$)|(?<!\d),|,(?!\d)/.test(prose);
});

watch(query, () => {
  manualCopy.value = false;
  aiOpened.value = false;
});

async function askAi(provider) {
  const question = query.value.trim();
  if (!question) return;

  // 先同步打开，避免等待剪贴板权限后触发浏览器的弹窗拦截。
  const opened = openUrl(buildAiPromptUrl(provider, question));
  if (!opened) return;
  aiOpened.value = true;

  if (await copyPrompt(question)) {
    manualCopy.value = false;
  } else {
    // 平台已经带着 q 参数打开。剪贴板只作“平台未识别预填参数”时的兜底。
    manualCopy.value = true;
    inputRef.value?.focus();
    inputRef.value?.select();
  }
}

async function copyPrompt(question) {
  try {
    await navigator.clipboard.writeText(question);
    return true;
  } catch {
    return false;
  }
}

async function copyAiPrompt() {
  const question = query.value.trim();
  if (!question) return;
  if (await copyPrompt(question)) {
    manualCopy.value = false;
    inputRef.value?.focus();
    inputRef.value?.select();
  } else {
    inputRef.value?.focus();
    inputRef.value?.select();
  }
}

watch(engineId, (id) => {
  if (!engines.value.some((engine) => engine.id === id)) {
    engineId.value = 'bing';
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // 浏览器禁用本地存储时，仅在本次页面中保留所选引擎。
  }
});

function persistCustomEngines(next) {
  try {
    window.localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(next));
    customEngines.value = next;
    return true;
  } catch {
    error.value = '浏览器存储不可用，搜索引擎尚未保存';
    return false;
  }
}

function clearDraft() {
  newEngineLabel.value = '';
  newEngineTemplate.value = '';
  editingId.value = '';
  error.value = '';
}

function editCustomEngine(engine) {
  clearDraft();
  editingId.value = engine.id;
  newEngineLabel.value = engine.label;
  newEngineTemplate.value = engine.template;
}

function resetEngines() {
  clearDraft();
  customEngines.value = [];
  engineId.value = 'bing';
  newEngineLabel.value = '';
  newEngineTemplate.value = '';
  showManager.value = false;
}

onMounted(() => window.addEventListener('ytab-search-reset', resetEngines));
onBeforeUnmount(() => window.removeEventListener('ytab-search-reset', resetEngines));

function addCustomEngine() {
  const label = newEngineLabel.value.trim();
  const template = newEngineTemplate.value.trim();
  if (!label) { error.value = '请填写搜索引擎名称'; return; }
  if (!searchUrl(template, 'ytab')) {
    error.value = '请填写有效的 HTTP(S) 地址，在路径或参数中放入 %s 或 {query}，不要包含账号密码';
    return;
  }
  if (engines.value.some(item => item.id !== editingId.value && item.label.toLowerCase() === label.toLowerCase())) {
    error.value = '已有同名搜索引擎，请换一个名称';
    return;
  }
  const id = editingId.value || 'custom-' + crypto.randomUUID();
  const record = { id, label, template };
  const next = editingId.value ? customEngines.value.map(item => item.id === id ? record : item) : [...customEngines.value, record];
  if (!persistCustomEngines(next)) return;
  engineId.value = id;
  clearDraft();
}

function removeCustomEngine(id) {
  if (!persistCustomEngines(customEngines.value.filter(engine => engine.id !== id))) return;
  if (engineId.value === id) engineId.value = 'bing';
  if (editingId.value === id) clearDraft();
}

function submitSearch() {
  const keyword = query.value.trim();
  if (!keyword) {
    inputRef.value?.focus();
    return;
  }
  query.value = keyword;
  openUrl(currentEngine.value.search(keyword));
}

function clearQuery() {
  query.value = '';
  inputRef.value?.focus();
}
</script>

<style scoped>
.web-search {
  position: relative;
  z-index: 30;
  width: min(100%, 620px);
  container-type: inline-size;
}

.web-search:not(:focus-within) .ai-hint {
  display: none;
}

.ai-hint {
  position: absolute;
  inset: 100% 0 auto;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-panel);
  background: var(--surface-solid);
  color: var(--text-soft);
  box-shadow: var(--shadow-sm);
  font-size: 13px;
}

.ai-hint span {
  margin-right: auto;
}

.ai-hint button {
  border: 0;
  border-radius: calc(var(--radius-panel) - 9px);
  padding: 8px 12px;
  background: var(--soft-fill);
  color: var(--text);
  font: inherit;
  cursor: pointer;
}

.ai-hint button:hover,
.ai-hint button:focus-visible {
  background: var(--soft-fill-hover);
  color: var(--accent);
}

.web-search-box {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 56px;
  padding: 0 9px 0 20px;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-solid) 78%, transparent);
  box-shadow: var(--shadow-sm), inset 0 1px 0 rgba(255, 255, 255, 0.2);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  corner-shape: round;
  transition: border-color 0.18s ease, background-color 0.18s ease, box-shadow 0.18s ease;
}

.web-search-box:focus-within {
  border-color: rgba(var(--accent-rgb), 0.5);
  background: color-mix(in srgb, var(--surface-solid) 90%, transparent);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.12), var(--shadow-md);
}

.web-search-icon {
  flex: 0 0 auto;
  color: var(--muted);
  font-size: 19px;
  transition: color 0.18s ease;
}

.web-search-box:focus-within .web-search-icon {
  color: var(--accent);
}

.web-search-input {
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  outline: 0;
  color: var(--text);
  background: transparent;
  font-family: inherit;
  font-size: 16px;
  font-weight: 460;
  line-height: 1.2;
  letter-spacing: -0.01em;
  appearance: none;
  -webkit-appearance: none;
}

.web-search-input::placeholder {
  color: var(--muted);
  opacity: 1;
}

.web-search-input::-webkit-search-cancel-button,
.web-search-input::-webkit-search-decoration {
  display: none;
  -webkit-appearance: none;
}

.web-search-clear {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: var(--muted);
  background: transparent;
  font-size: 17px;
  cursor: pointer;
  transition: color 0.16s ease, background-color 0.16s ease, transform 0.16s ease;
}

.web-search-clear:hover {
  color: var(--text);
  background: var(--soft-fill-hover);
}

.web-search-clear:active {
  transform: scale(0.9);
}

.web-search-clear:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.web-search-engine {
  position: relative;
  display: flex;
  align-items: center;
  flex: 0 0 auto;
  height: 36px;
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--text-soft);
  background: var(--soft-fill);
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
  corner-shape: round;
}

.web-search-engine:hover {
  border-color: var(--border-strong);
  color: var(--text);
  background: var(--soft-fill-hover);
}

.web-search-engine:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.web-search-manage {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 50%;
  color: var(--muted);
  background: transparent;
  cursor: pointer;
}
.web-search-manage:hover, .web-search-manage:focus-visible { color: var(--accent); background: var(--soft-fill-hover); }
.search-engine-manager {
  position: absolute;
  z-index: 3;
  top: 62px;
  max-height: min(48dvh, 360px);
  overflow-y: auto;
  right: 0;
  width: min(100%, 430px);
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-panel);
  color: var(--text);
  background: var(--surface-solid);
  box-shadow: var(--shadow-md);
}
.search-engine-manager-heading, .custom-engine-row { display: flex; align-items: center; gap: 8px; }
.search-engine-manager-heading { justify-content: space-between; margin-bottom: 10px; }
.search-engine-manager button { border: 0; border-radius: 8px; padding: 6px 9px; color: var(--accent); background: var(--soft-fill); cursor: pointer; }
.custom-engine-list { display: grid; gap: 6px; margin-bottom: 10px; }
.custom-engine-row { justify-content: space-between; padding: 7px 8px; border-radius: 8px; background: var(--soft-fill); }
.custom-engine-row button { flex: none; }
.custom-engine-row span { flex: 1; display: grid; min-width: 0; }
.custom-engine-row small { overflow: hidden; color: var(--muted); text-overflow: ellipsis; white-space: nowrap; }
.engine-error { font-size: 13px; margin: 8px 0; color: var(--text); }
.custom-engine-form { display: grid; grid-template-columns: 92px minmax(0, 1fr) auto; gap: 6px; }
.custom-engine-form input { min-width: 0; padding: 7px 8px; border: 1px solid var(--border); border-radius: 8px; color: var(--text); background: var(--surface); }
.search-engine-tip { display: block; margin-top: 8px; color: var(--muted); }

.web-search-select {
  field-sizing: content;
  min-width: 76px;
  height: 100%;
  max-width: 132px;
  padding: 0 28px 0 11px;
  overflow: hidden;
  border: 0;
  border-radius: inherit;
  outline: 0;
  color: inherit;
  background: transparent;
  font-family: inherit;
  font-size: 13px;
  font-weight: 580;
  line-height: 1.2;
  text-overflow: ellipsis;
  cursor: pointer;
  appearance: none;
  -webkit-appearance: none;
  corner-shape: inherit;
}

.web-search-chevron {
  position: absolute;
  top: 50%;
  right: 9px;
  color: var(--muted);
  font-size: 9px;
  pointer-events: none;
  transform: translateY(-50%);
}

.web-search-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 520px) {
  .ai-hint span {
    width: 100%;
  }

  .ai-hint button {
    flex: 1;
    min-height: 44px;
    padding-inline: 6px;
  }

  .web-search-box {
    gap: 4px;
    height: 54px;
    padding: 0 4px 0 14px;
  }

  .web-search-icon {
    font-size: 17px;
  }

  .web-search-input {
    font-size: 16px;
  }

  .web-search-clear {
    width: 44px;
    height: 44px;
  }

  .web-search-engine {
    height: 44px;
  }

  .web-search-manage {
    width: 36px;
    height: 36px;
  }

  .web-search-select {
    min-width: 66px;
    max-width: 110px;
    padding-inline: 9px 24px;
    font-size: 12px;
  }

  .custom-engine-form { grid-template-columns: 1fr; }
}

/* 侧边 Dock 会压缩可用宽度。清除按钮出现后也要留出输入文字的空间。 */
@container (max-width: 300px) {
  .web-search-box:has(.web-search-clear) .web-search-manage { display: none; }
}

@container (max-width: 264px) {
  .web-search-icon {
    display: none;
  }

  .web-search-select {
    max-width: calc(100cqi - 140px);
    padding-inline: 6px 18px;
  }

  .web-search-chevron {
    right: 6px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .web-search-box,
  .web-search-icon,
  .web-search-clear,
  .web-search-engine {
    transition: none;
  }
}
</style>
