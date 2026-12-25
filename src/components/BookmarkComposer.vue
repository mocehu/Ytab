<template>
  <form
    id="desktop-bookmark-composer"
    class="bookmark-composer"
    aria-label="添加书签到桌面"
    :aria-busy="submitting"
    novalidate
    @submit.prevent="submit"
    @keydown.esc.prevent.stop="emit('cancel')"
  >
    <div class="composer-intro" aria-hidden="true">
      <BookmarkGlyph :bookmark="previewBookmark" :size="34" />
      <span class="composer-intro-copy">
        <strong>新书签</strong>
        <small>{{ titleLoading ? '正在读取网页标题…' : '直接放在桌面' }}</small>
      </span>
    </div>

    <div class="composer-fields">
      <label class="composer-field" :class="{ 'is-invalid': Boolean(error) }">
        <span class="composer-field-icon" aria-hidden="true"><LinkOutlined /></span>
        <input
          ref="urlInputRef"
          v-model="rawUrl"
          class="composer-input"
          type="text"
          inputmode="url"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          placeholder="输入网址，例如 apple.com"
          aria-label="网址"
          :aria-invalid="Boolean(error)"
          :aria-describedby="error ? 'bookmark-composer-error' : undefined"
          @input="clearError"
        />
      </label>

      <label class="composer-field">
        <input
          v-model="bookmarkName"
          class="composer-input"
          type="text"
          autocomplete="off"
          maxlength="120"
          :placeholder="pageTitle || '名称（可选，留空用网页标题）'"
          aria-label="书签名称（可选）"
          @input="clearError"
        />
      </label>
    </div>

    <div class="composer-actions">
      <button type="submit" class="composer-save" :disabled="submitting">
        <LoadingOutlined v-if="submitting" aria-hidden="true" />
        <PlusOutlined v-else aria-hidden="true" />
        <span>{{ submitting ? '添加中…' : '添加到桌面' }}</span>
      </button>
      <button
        type="button"
        class="composer-cancel"
        aria-label="取消添加书签"
        title="取消添加书签"
        @click="emit('cancel')"
      >
        <CloseOutlined aria-hidden="true" />
      </button>
    </div>

    <p v-if="error" id="bookmark-composer-error" class="composer-error" role="alert">
      {{ error }}
    </p>
  </form>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue';
import { message } from 'ant-design-vue';
import { CloseOutlined, LinkOutlined, LoadingOutlined, PlusOutlined } from '@ant-design/icons-vue';
import BookmarkGlyph from '@/components/BookmarkGlyph.vue';
import { usePageTitle } from '@/composables/usePageTitle';
import useDataStore from '@/stores/modules/data';
import useDesktopStore from '@/stores/modules/desktop';
import { normalizeUrl, suggestBookmarkName } from '@/utils/link';

const emit = defineEmits(['saved', 'cancel']);
const data = useDataStore();
const desktop = useDesktopStore();

const rawUrl = ref('');
const bookmarkName = ref('');
const error = ref('');
const submitting = ref(false);
const urlInputRef = ref(null);

const normalizedPreviewUrl = computed(() => normalizeUrl(rawUrl.value));
const { pageTitle, titleLoading, resolveTitle } = usePageTitle(
  computed(() => rawUrl.value),
  { active: computed(() => !bookmarkName.value.trim()) },
);
const previewBookmark = computed(() => ({
  name:
    bookmarkName.value.trim() ||
    pageTitle.value ||
    (titleLoading.value ? '读取中…' : suggestBookmarkName(normalizedPreviewUrl.value) || '新'),
  url: normalizedPreviewUrl.value || rawUrl.value,
}));

function clearError() {
  if (error.value) error.value = '';
}

function focus() {
  urlInputRef.value?.focus();
  urlInputRef.value?.select();
}

async function submit() {
  if (submitting.value) return;

  const normalized = normalizeUrl(rawUrl.value);
  if (!normalized) {
    error.value = '请输入有效的 http 或 https 网址，例如 apple.com';
    await nextTick();
    urlInputRef.value?.focus();
    return;
  }
  if (normalized.length > 2048) {
    error.value = '网址过长，请控制在 2048 个字符以内';
    await nextTick();
    urlInputRef.value?.focus();
    return;
  }

  error.value = '';
  submitting.value = true;

  let saved = null;
  try {
    const detected = bookmarkName.value.trim() ? '' : await resolveTitle();
    if (normalizeUrl(rawUrl.value) !== normalized) throw new Error('网址已更改，请重新保存');
    const name = bookmarkName.value.trim() || detected || suggestBookmarkName(normalized);
    saved = await data.addBookmark({
      url: normalized,
      name,
      group_id: null,
      icon: '',
    });
  } catch (reason) {
    console.error('保存桌面书签失败：', reason);
    error.value = reason?.message || '保存书签失败，请稍后重试';
    submitting.value = false;
    return;
  }

  try {
    await desktop.ensureBookmarkItem(saved.id);
    message.success(`已把「${saved.name}」添加到桌面`);
  } catch (reason) {
    // 书签本身已经写入本地数据，不再保留表单，避免用户重试时产生重复书签。
    console.error('同步桌面书签失败：', reason);
    message.warning(`「${saved.name}」已保存，但同步桌面时遇到问题`);
  }

  rawUrl.value = '';
  bookmarkName.value = '';
  submitting.value = false;
  emit('saved', saved);
}

defineExpose({ focus });
</script>

<style scoped>
.bookmark-composer {
  --composer-surface: rgba(255, 255, 255, 0.74);
  --composer-input: rgba(255, 255, 255, 0.56);
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px 12px;
  margin: 0 0 14px;
  padding: 11px 12px;
  border: 1px solid var(--widget-border);
  border-radius: var(--radius-panel);
  background: var(--composer-surface);
  box-shadow:
    0 14px 34px rgba(30, 48, 92, 0.09),
    0 2px 6px rgba(30, 48, 92, 0.035),
    inset 0 1px 0 rgba(255, 255, 255, 0.85);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  corner-shape: var(--ui-corner-shape);
  transition: background 0.25s ease, box-shadow 0.25s ease;
}

:global(html.dark .bookmark-composer) {
  --composer-surface: rgba(20, 32, 56, 0.78);
  --composer-input: rgba(255, 255, 255, 0.055);
  box-shadow:
    0 16px 34px rgba(0, 0, 0, 0.28),
    inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.composer-intro {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.composer-intro-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  white-space: nowrap;
}

.composer-intro-copy strong {
  color: var(--text);
  font-size: 12px;
  font-weight: 650;
  line-height: 1.2;
}

.composer-intro-copy small {
  color: var(--muted);
  font-size: 10px;
  line-height: 1.2;
}

.composer-fields {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(120px, 0.82fr);
  gap: 8px;
  min-width: 0;
}

.composer-field {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  height: 38px;
  padding: 0 11px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  background: var(--composer-input);
  box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.035);
  cursor: text;
  transition: border-color 0.18s ease, background 0.18s ease, box-shadow 0.18s ease;
}

.composer-field:focus-within {
  border-color: rgba(var(--accent-rgb), 0.55);
  background: rgba(255, 255, 255, 0.86);
  box-shadow:
    0 0 0 3px rgba(var(--accent-rgb), 0.12),
    inset 0 1px 2px rgba(15, 23, 42, 0.025);
}

:global(html.dark .composer-field:focus-within) {
  background: rgba(31, 46, 76, 0.88);
}

.composer-field.is-invalid {
  border-color: #d65f56;
  box-shadow: 0 0 0 3px rgba(214, 95, 86, 0.11);
}

.composer-field-icon {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  color: var(--muted);
  font-size: 13px;
}

.composer-field:focus-within .composer-field-icon {
  color: var(--accent);
}

.composer-input {
  flex: 1;
  width: 100%;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  outline: none;
  color: var(--text);
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  line-height: 1.3;
}

.composer-input:focus-visible {
  outline: none;
}

.composer-input::placeholder {
  color: var(--faint);
  opacity: 1;
}

.composer-actions {
  display: flex;
  align-items: center;
  gap: 5px;
}

.composer-save {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 38px;
  padding: 0 14px;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  color: #fff;
  background: var(--accent);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.26),
    0 5px 12px rgba(var(--accent-rgb), 0.2);
  font-family: inherit;
  font-size: 12px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition: transform 0.18s ease, filter 0.18s ease, box-shadow 0.18s ease, opacity 0.18s ease;
}

.composer-save:hover:not(:disabled) {
  filter: brightness(1.045);
  transform: translateY(-1px);
}

.composer-save:active:not(:disabled) {
  transform: translateY(0) scale(0.98);
}

.composer-save:disabled {
  cursor: progress;
  opacity: 0.64;
}

.composer-save :deep(.anticon) {
  font-size: 11px;
}

.composer-cancel {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-control);
  color: var(--muted);
  background: transparent;
  font-size: 12px;
  cursor: pointer;
  transition: color 0.18s ease, background 0.18s ease;
}

.composer-cancel:hover {
  color: var(--text);
  background: var(--soft-fill-hover);
}

.composer-error {
  grid-column: 1 / -1;
  margin: -3px 3px 0;
  color: #c94e46;
  font-size: 11px;
  font-weight: 550;
  line-height: 1.4;
}

:global(html.dark .composer-error) {
  color: #ffa49d;
}

@media (max-width: 820px) {
  .bookmark-composer {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .composer-intro {
    display: none;
  }
}

@media (max-width: 640px) {
  .bookmark-composer {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }

  .composer-fields {
    grid-template-columns: minmax(0, 1fr);
  }

  .composer-actions {
    justify-content: flex-end;
  }

  .composer-error {
    grid-column: 1;
    margin: 0 3px;
  }
}
</style>
