<template>
  <a-modal
    v-model:open="visible"
    :width="524"
    centered
    wrap-class-name="ytab-modal editor-modal"
    :mask-closable="!saving"
    :keyboard="!saving"
    :confirm-loading="saving"
    :ok-text="isEdit ? '保存修改' : '添加书签'"
    cancel-text="取消"
    @ok="handleSave"
    @cancel="handleCancel"
  >
    <template #title>
      <div class="modal-heading">
        <span class="modal-heading-icon"><LinkOutlined /></span>
        <span class="modal-heading-title">{{ isEdit ? '编辑书签' : '添加书签' }}</span>
      </div>
    </template>

    <div class="editor-form">
      <div class="editor-field">
        <label class="modal-field-label" for="bookmark-url">
          <span>网址 <span class="required-dot">*</span></span>
          <span class="modal-field-hint">支持 http / https</span>
        </label>
        <a-input
          id="bookmark-url"
          v-model:value="form.url"
          placeholder="example.com 或 https://example.com"
          allow-clear
          :status="errors.url ? 'error' : ''"
          @press-enter="handleSave"
          @change="errors.url = ''"
        >
          <template #prefix><LinkOutlined class="field-prefix-icon" /></template>
        </a-input>
        <p v-if="errors.url" class="modal-field-error">{{ errors.url }}</p>
      </div>

      <div class="editor-field">
        <label class="modal-field-label" for="bookmark-name">
          <span>名称</span>
          <span class="modal-field-hint">留空时自动使用网页标题</span>
        </label>
        <a-input
          id="bookmark-name"
          v-model:value="form.name"
          placeholder="例如：设计灵感"
          :maxlength="120"
          allow-clear
          @press-enter="handleSave"
        />
        <p v-if="titleLoading || pageTitle" class="page-title-status" aria-live="polite">
          {{ titleLoading ? '正在读取网页标题…' : `将使用网页标题：${pageTitle}` }}
        </p>
      </div>

      <div class="editor-field">
        <span class="modal-field-label">
          <span>保存位置</span>
          <span class="modal-field-hint">选择桌面和文件夹</span>
        </span>
        <div class="location-row">
          <span class="location-icon" aria-hidden="true">
            <FolderOutlined v-if="targetFolder" />
            <DesktopOutlined v-else />
          </span>
          <div class="location-copy">
            <select v-model="form.pageId" aria-label="保存到桌面" @change="form.group_id = null">
              <option v-for="page in desktop.pages" :key="page.id" :value="page.id">{{ page.name }}</option>
            </select>
            <select v-model="form.group_id" aria-label="保存到文件夹">
              <option :value="null">直接放在桌面</option>
              <option v-for="group in folders" :key="group.id" :value="group.id">{{ group.name }}</option>
            </select>
          </div>
        </div>
      </div>

      <div class="editor-field">
        <span class="modal-field-label">卡片图标</span>
        <div class="icon-row">
          <div class="icon-preview" :class="`preview-mode-${form.icon_mode}`">
            <BookmarkGlyph :bookmark="previewBookmark" :size="58" />
          </div>
        <div class="icon-copy">
          <div class="icon-mode-tabs" role="group" aria-label="选择卡片图标样式">
            <button
              type="button"
              class="icon-mode-option"
              :class="{ 'is-active': form.icon_mode === 'favicon' }"
              :aria-pressed="form.icon_mode === 'favicon'"
              @click="setIconMode('favicon')"
            >
              <GlobalOutlined />
              <span>网站图标</span>
            </button>
            <button
              type="button"
              class="icon-mode-option"
              :class="{ 'is-active': form.icon_mode === 'text' }"
              :aria-pressed="form.icon_mode === 'text'"
              @click="setIconMode('text')"
            >
              <FontSizeOutlined />
              <span>文字</span>
            </button>
            <button
              type="button"
              class="icon-mode-option"
              :class="{ 'is-active': form.icon_mode === 'custom' }"
              :aria-pressed="form.icon_mode === 'custom'"
              @click="setIconMode('custom')"
            >
              <PictureOutlined />
              <span>自定义</span>
            </button>
          </div>

          <template v-if="form.icon_mode === 'favicon'">
            <div class="icon-mode-note">
              <GlobalOutlined />
              <span>获取图标时会向图标服务发送域名。</span>
            </div>
          </template>

          <template v-else-if="form.icon_mode === 'text'">
            <div class="icon-text-row">
              <a-input
                v-model:value="form.icon_text"
                size="small"
                :maxlength="4"
                allow-clear
                placeholder="例如：极简"
                aria-label="自定义图标文字，最多四个字"
              />
              <span class="icon-limit">最多 4 个字符 · 留空使用名称首字母</span>
            </div>
          </template>

          <template v-else>
            <div class="icon-actions">
              <a-upload
                :show-upload-list="false"
                accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon"
                :before-upload="beforeUpload"
              >
                <a-button size="small"><UploadOutlined /> {{ form.icon ? '更换图片 / SVG' : '选择图片 / SVG' }}</a-button>
              </a-upload>
              <a-button v-if="form.icon" size="small" type="text" @click="form.icon = ''">移除</a-button>
              <span class="icon-limit">≤ 1 MB</span>
            </div>
            <div v-if="form.icon" class="icon-mode-note is-ready">
              <CheckCircleOutlined />
              <span>已载入自定义图标</span>
            </div>
          </template>
          </div>
        </div>
      </div>

      <p class="local-note"><LockOutlined /> 名称留空时，若无法读取网页标题，会向元数据服务发送去除查询参数和片段的公开网址。</p>
    </div>
  </a-modal>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import {
  CheckCircleOutlined,
  DesktopOutlined,
  FolderOutlined,
  FontSizeOutlined,
  GlobalOutlined,
  LinkOutlined,
  LockOutlined,
  PictureOutlined,
  UploadOutlined,
} from '@ant-design/icons-vue';
import BookmarkGlyph from '@/components/BookmarkGlyph.vue';
import { usePageTitle } from '@/composables/usePageTitle';
import useDataStore from '@/stores/modules/data';
import useDesktopStore from '@/stores/modules/desktop';
import { pageGroupIds } from '@/utils/bookmarkPlan';
import {
  normalizeIconMode,
  normalizeIconText,
  normalizeLocalIcon,
  normalizeUrl,
  suggestBookmarkName,
} from '@/utils/link';

const props = defineProps({
  open: { type: Boolean, default: false },
  bookmark: { type: Object, default: null },
  targetGroupId: { type: [Number, String], default: null },
});

const emit = defineEmits(['update:open', 'saved']);
const data = useDataStore();
const desktop = useDesktopStore();

const saving = ref(false);
const form = reactive({
  url: '',
  name: '',
  group_id: null,
  pageId: '',
  icon: '',
  icon_mode: 'favicon',
  icon_text: '',
});
const errors = reactive({ url: '' });

const visible = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value),
});

const isEdit = computed(() => Boolean(props.bookmark?.id));
const targetFolder = computed(() => data.groupById.get(Number(form.group_id)) || null);
const folders = computed(() => {
  const page = desktop.pages.find((item) => item.id === form.pageId);
  if (!page) return [];
  return [...pageGroupIds(page)].map((id) => data.groupById.get(id)).filter(Boolean);
});

const iconSrc = computed(() => normalizeLocalIcon(form.icon));

const { pageTitle, titleLoading, resolveTitle } = usePageTitle(
  computed(() => form.url),
  { active: computed(() => visible.value && !form.name.trim()) },
);
const previewBookmark = computed(() => ({
  name:
    form.name.trim() ||
    pageTitle.value ||
    (titleLoading.value ? '读取中…' : suggestBookmarkName(form.url) || 'Y'),
  icon: iconSrc.value,
  site_icon: props.bookmark?.site_icon,
  icon_mode: form.icon_mode,
  icon_text: normalizeIconText(form.icon_text),
  url: form.url,
}));

function setIconMode(mode) {
  if (mode === 'favicon' || mode === 'text' || mode === 'custom') form.icon_mode = mode;
}

function resetForm() {
  errors.url = '';
  const bookmark = props.bookmark;
  form.pageId = desktop.pageFor(bookmark || { group_id: props.targetGroupId }).id;
  if (bookmark?.id) {
    form.url = bookmark.url || '';
    form.name = bookmark.name || '';
    form.group_id = bookmark.group_id == null ? null : Number(bookmark.group_id);
    form.icon = normalizeLocalIcon(bookmark.icon);
    form.icon_mode = normalizeIconMode(bookmark.icon_mode, form.icon);
    form.icon_text = normalizeIconText(bookmark.icon_text);
  } else {
    form.url = '';
    form.name = '';
    form.group_id = data.groupById.has(Number(props.targetGroupId))
      ? Number(props.targetGroupId)
      : null;
    form.icon = '';
    form.icon_mode = 'favicon';
    form.icon_text = '';
  }
}

watch(
  () => [props.open, props.bookmark?.id],
  ([open]) => {
    if (open) resetForm();
  },
  { immediate: true },
);

function beforeUpload(file) {
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '');
  const isRasterImage = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/x-icon', 'image/vnd.microsoft.icon'].includes(file.type);
  if (!isSvg && !isRasterImage) {
    message.error('请选择 PNG、JPG、WebP、GIF、ICO 图片或 SVG 文件');
    return false;
  }
  if (file.size > 1024 * 1024) {
    message.error('图标图片不能超过 1 MB，请压缩后再试');
    return false;
  }
  const reader = new FileReader();
  reader.onload = () => {
    form.icon = String(reader.result || '');
    form.icon_mode = 'custom';
    message.success('已载入自定义图标');
  };
  reader.onerror = () => message.error('读取图片失败，请重试');
  reader.readAsDataURL(file);
  return false;
}

function validate() {
  errors.url = '';
  const normalized = normalizeUrl(form.url);
  if (!normalized) errors.url = '请输入有效的 http 或 https 网址';
  else if (normalized.length > 2048) errors.url = '网址过长，请控制在 2048 个字符以内';
  if (errors.url) return false;
  if (form.icon_mode === 'custom' && !iconSrc.value) {
    message.warning('请先选择图片或 SVG，或切换到网站图标 / 文字图标');
    return false;
  }
  return true;
}

async function handleSave() {
  if (saving.value || !validate()) return;
  saving.value = true;
  try {
    const normalized = normalizeUrl(form.url);
    const detected = form.name.trim() ? '' : await resolveTitle();
    if (normalizeUrl(form.url) !== normalized) throw new Error('网址已更改，请重新保存');
    const name = form.name.trim() || detected || suggestBookmarkName(normalized);
    const payload = {
      url: normalized,
      name,
      group_id: data.groupById.has(Number(form.group_id)) ? Number(form.group_id) : null,
      icon: iconSrc.value,
      icon_mode: form.icon_mode,
      icon_text: normalizeIconText(form.icon_text),
    };
    const saved = isEdit.value
      ? await data.updateBookmark(props.bookmark.id, payload)
      : await data.addBookmark(payload);
    message.success(isEdit.value ? '书签已更新' : '书签已添加');
    emit('saved', { bookmark: saved, pageId: form.pageId, changedGroup: props.bookmark?.group_id !== saved.group_id });
    visible.value = false;
  } catch (error) {
    message.error(error?.message || '保存书签失败，请重试');
  } finally {
    saving.value = false;
  }
}

function handleCancel() {
  if (!saving.value) visible.value = false;
}
</script>

<style scoped>
.editor-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.editor-field {
  display: flex;
  flex-direction: column;
}

.required-dot {
  color: var(--accent);
  font-weight: 700;
}

.field-prefix-icon {
  color: var(--faint);
}

.page-title-status {
  margin: 6px 0 0;
  overflow: hidden;
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.location-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  background: var(--soft-fill);
}

.location-icon {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: var(--radius-chip);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.12);
  font-size: 15px;
}

.location-copy {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}
.location-copy select {
  flex: 1 1 130px;
  min-width: 0;
  padding: 7px 8px;
  border-radius: var(--radius-control);
  background: var(--surface-solid);
  color: var(--text);
  border: 1px solid var(--border);
  font-size: 13px;
}

.icon-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  background: var(--soft-fill);
}

.icon-preview {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  padding: 6px;
  border: 1px solid var(--border);
  border-radius: calc(var(--radius-chip) + 7px);
  background: rgba(var(--accent-rgb), 0.07);
}

.icon-preview :deep(.bookmark-glyph) {
  border-radius: var(--radius-chip);
  corner-shape: round;
}

.icon-copy {
  min-width: 0;
  flex: 1;
}

.icon-mode-tabs {
  display: inline-flex;
  gap: 2px;
  max-width: 100%;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  background: var(--soft-fill);
}

.icon-mode-option {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  padding: 5px 9px;
  border: 0;
  border-radius: var(--radius-control);
  color: var(--muted);
  background: transparent;
  font-family: inherit;
  font-size: 11px;
  font-weight: 560;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.16s ease, background 0.16s ease, box-shadow 0.16s ease;
}

.icon-mode-option .anticon {
  font-size: 11px;
}

.icon-mode-option:hover {
  color: var(--text);
}

.icon-mode-option.is-active {
  color: #fff;
  background: var(--accent);
  box-shadow: 0 3px 9px rgba(var(--accent-rgb), 0.25);
}

.icon-mode-option:focus-visible {
  outline: 2px solid rgba(var(--accent-rgb), 0.64);
  outline-offset: 1px;
}

.icon-mode-tabs + * {
  margin-top: 8px;
}

.icon-mode-note {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  color: var(--faint);
  font-size: 10.5px;
  line-height: 1.5;
}

.icon-mode-note .anticon {
  flex: 0 0 auto;
  margin-top: 2px;
  color: var(--accent);
}

.icon-mode-note.is-ready,
.icon-mode-note.is-ready .anticon {
  color: var(--success);
}

.icon-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}

.icon-actions .icon-limit {
  margin-left: 3px;
}

.icon-limit {
  color: var(--faint);
  font-size: 10.5px;
  line-height: 1.5;
}

.icon-text-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
}

.icon-text-row :deep(.ant-input-affix-wrapper) {
  width: 112px;
  border-radius: var(--radius-control);
}

.local-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: -1px 0 0;
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.5;
}

.local-note :deep(.anticon) {
  flex: 0 0 auto;
  margin-top: 2px;
  color: var(--success);
}

@media (max-width: 560px) {
  .icon-row {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
