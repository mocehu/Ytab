<template>
  <a-modal
    open :title="`整理「${group?.name || '文件夹'}」`" :width="480" centered wrap-class-name="ytab-modal"
    :keyboard="!busy" :mask-closable="!busy" :closable="!busy"
    :ok-text="split ? '确认拆分' : '移动文件夹'" cancel-text="取消" :confirm-loading="busy"
    :ok-button-props="{ disabled: !canSubmit }" :cancel-button-props="{ disabled: busy }"
    @ok="submit" @cancel="emit('close')"
  >
    <div class="organize-options">
      <button type="button" :aria-pressed="split" :disabled="busy || !plan.count" @click="split = true">按主题拆分</button>
      <button type="button" :aria-pressed="!split" :disabled="busy" @click="split = false">整体移动</button>
    </div>
    <template v-if="split">
      <p>将 {{ plan.count }} 个书签移到以下桌面，移除原文件夹。保留书签和图标，不影响浏览器收藏夹。</p>
      <BookmarkPlanPreview :plan="plan" />
    </template>
    <template v-else>
      <p>保留文件夹内的书签和排序，选择目标桌面。</p>
      <select v-model="target" aria-label="移动到桌面">
        <option v-for="page in otherPages" :key="page.id" :value="page.id">{{ page.name }}</option>
        <option value="">＋ 新建桌面</option>
      </select>
      <a-input v-if="!target" v-model:value="name" :maxlength="20" placeholder="新桌面名称" @press-enter="submit" />
    </template>
  </a-modal>
</template>

<script setup>
import { computed, ref } from 'vue';
import { message } from 'ant-design-vue';
import useDataStore from '@/stores/modules/data';
import useDesktopStore from '@/stores/modules/desktop';
import useDockStore from '@/stores/modules/dock';
import BookmarkPlanPreview from './BookmarkPlanPreview.vue';

const props = defineProps({ groupId: { type: Number, required: true } });
const emit = defineEmits(['close']);
const desktop = useDesktopStore();
const data = useDataStore();
const dock = useDockStore();
const group = data.groupById.get(props.groupId);
const plan = desktop.previewImport(data.urlsByGroup[props.groupId] || [], props.groupId);
const otherPages = computed(() => desktop.pages.filter((page) => page.id !== desktop.activeId));
const target = ref(otherPages.value[0]?.id || '');
const name = ref('');
const split = ref(plan.count > 0);
const busy = ref(false);
const canSubmit = computed(() => Boolean(split.value ? plan.count : target.value || name.value.trim()));

async function submit() {
  if (busy.value || !canSubmit.value) return;
  busy.value = true;
  try {
    if (split.value) {
      await desktop.applyImport(plan);
      dock.reloadFromData();
      message.success(`已将 ${plan.count} 个书签整理到 ${plan.desktops.length} 个桌面`);
    } else {
      await desktop.moveFolder(props.groupId, target.value, name.value);
      message.success('已移动文件夹');
    }
    emit('close');
  } catch (error) {
    message.error(error.message || '整理失败');
  } finally { busy.value = false; }
}
</script>

<style scoped>
.organize-options {
  display: flex;
  padding: 3px;
  border-radius: var(--radius-control);
  background: var(--soft-fill);
  margin-bottom: 14px;
}
.organize-options button {
  flex: 1;
  padding: 7px;
  border-radius: var(--radius-control);
  color: var(--text-soft);
  background: transparent;
  border: 0;
  cursor: pointer;
}
.organize-options button[aria-pressed="true"] {
  color: #fff;
  background: var(--accent);
  box-shadow: none;
}
.organize-options button:disabled { opacity: .55; }
p { color: var(--text-soft); font-size: 13px; }
select {
  width: 100%;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  padding: 8px;
  background: var(--surface-solid);
  color: var(--text);
  margin-bottom: 12px;
}
</style>
