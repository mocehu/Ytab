<template>
  <form class="web-search" role="search" :aria-label="`使用${currentEngine.name}搜索网页`" @submit.prevent="submitSearch">
    <div class="web-search-box">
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
    </div>
    <div v-if="showAiHint" class="ai-hint" role="group" aria-label="切换到 AI 问答">
      <span role="status">{{ manualCopy ? '请手动复制后再选平台' : '问 AI · 选择后复制，到新页面粘贴' }}</span>
      <button
        v-for="provider in aiProviders"
        :key="provider.name"
        type="button"
        @mousedown.prevent
        @click="askAi(provider)"
      >{{ provider.name }}</button>
    </div>
  </form>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { CloseCircleFilled, DownOutlined, SearchOutlined } from '@ant-design/icons-vue';
import { openUrl } from '@/utils/link';

const STORAGE_KEY = 'ytab.web-search.engine';
const engines = Object.freeze([
  { id: 'bing', name: 'Bing', label: 'Bing', search: (keyword) => `https://www.bing.com/search?q=${encodeURIComponent(keyword)}` },
  { id: 'baidu', name: '百度', label: '百度', search: (keyword) => `https://www.baidu.com/s?wd=${encodeURIComponent(keyword)}` },
  { id: 'google', name: 'Google', label: 'Google', search: (keyword) => `https://www.google.com/search?q=${encodeURIComponent(keyword)}` },
  { id: 'duckduckgo', name: 'DuckDuckGo', label: 'DuckDuckGo', search: (keyword) => `https://duckduckgo.com/?q=${encodeURIComponent(keyword)}` },
]);

function storedEngine() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

const initialEngine = storedEngine();
const engineId = ref(engines.some((engine) => engine.id === initialEngine) ? initialEngine : 'bing');
const currentEngine = computed(() => engines.find((engine) => engine.id === engineId.value) || engines[0]);
const query = ref('');
const inputRef = ref(null);
const aiProviders = [
  { name: '豆包', url: 'https://www.doubao.com/chat/' },
  { name: 'DeepSeek', url: 'https://chat.deepseek.com/' },
  { name: '千问', url: 'https://www.qianwen.com/' },
];
const manualCopy = ref(false);
const showAiHint = computed(() => {
  const text = query.value.trim();
  if (!/[\p{L}\p{N}]/u.test(text)) return false;
  const prose = text.replace(/(?:https?:\/\/|www\.)[^\s，。！？；、]+|\b[\w.-]+\.[a-z]{2,}(?:[/?#][^\s，。！？；、]+)?/gi, '');
  return /[，。！？；、…!?;]|\.(?=\s|$)|(?<!\d),|,(?!\d)/.test(prose);
});

watch(query, () => {
  manualCopy.value = false;
});

async function askAi(provider) {
  const question = query.value.trim();
  if (!manualCopy.value) {
    try {
      await navigator.clipboard.writeText(question);
    } catch {
      manualCopy.value = true;
      inputRef.value?.focus();
      inputRef.value?.select();
      return;
    }
  }
  openUrl(provider.url);
}

watch(engineId, (id) => {
  if (!engines.some((engine) => engine.id === id)) {
    engineId.value = 'bing';
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // 浏览器禁用本地存储时，仅在本次页面中保留所选引擎。
  }
});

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

  .web-search-select {
    min-width: 66px;
    max-width: 110px;
    padding-inline: 9px 24px;
    font-size: 12px;
  }
}

/* 侧边 Dock 会压缩可用宽度。清除按钮出现后也要留出输入文字的空间。 */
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
