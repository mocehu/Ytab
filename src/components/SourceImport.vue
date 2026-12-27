<template>
  <div class="source-import">
    <div class="import-copy">
      <strong>导入收藏夹</strong>
      <p v-if="available">读取前会申请收藏夹权限。权限包含读写，Y-Tab 仅读取。再次扫描可补充新增网址和来源，不会同步删除。</p>
      <p v-else>选择浏览器导出的 HTML 文件，在本机预览和分类。安装扩展后还可直接读取收藏夹。</p>
      <div class="actions">
        <button v-if="available" type="button" class="browser-import-button" :disabled="busy" @click="readBrowser">
          <ChromeOutlined /> {{ granted ? '重新扫描收藏夹' : '读取收藏夹' }}
        </button>
        <button type="button" :disabled="busy" @click="fileInput.click()">导入 HTML</button>
        <button v-if="granted" type="button" class="quiet" :disabled="busy" @click="revoke">移除授权</button>
        <input ref="fileInput" hidden type="file" accept=".htm,.html,text/html" @change="readFile" />
      </div>
    </div>
    <p v-if="status" role="status">{{ status }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <div v-if="entries.length" class="browser-import-preview">
      <div class="browser-import-preview-heading">
        <strong>已选 {{ report.rows.length }} 条 · 新增 {{ report.counts.added }} 条</strong>
        <p>已有 {{ report.counts.existing }} · 批内重复 {{ report.counts.duplicate }} · 无效 {{ report.counts.invalid }}</p>
        <p>跳过 {{ report.rows.length - report.counts.added }} 条，重复网址只补充来源。<template v-if="plan.aiCount && mode !== 'inbox'">{{ plan.aiCount }} 条由本地 AI 建议。</template></p>
      </div>
      <fieldset :disabled="busy">
        <details v-if="report.conflicts.length" open>
          <summary>来源网址已改变 · {{ report.conflicts.length }} 条</summary>
          <label v-for="{ entry, old } in report.conflicts" :key="entry.browserId">
            <input v-model="entry.saveCopy" type="checkbox" />
            <span>另存「{{ entry.name }}」并保留原书签，未选则跳过<br />{{ old.url }} → {{ entry.url }}</span>
          </label>
        </details>
        <details>
          <summary>选择原目录 · {{ directories.length }}</summary>
          <div class="actions">
            <button type="button" @click="selectAll(true)">全选</button>
            <button type="button" @click="selectAll(false)">取消全选</button>
          </div>
          <div class="scroll">
            <label v-for="dir in directories" :key="dir.path" :style="{ paddingLeft: Math.min(dir.depth, 6) * 12 + 'px' }">
              <input type="checkbox" :checked="dir.indices.every(i => entries[i].selected)"
                :indeterminate.prop="dir.indices.some(i => entries[i].selected) && dir.indices.some(i => !entries[i].selected)"
                @change="dir.indices.forEach(i => entries[i].selected = $event.target.checked)" />
              <span>{{ dir.name }} · {{ dir.indices.length }}</span>
            </label>
          </div>
        </details>
        <details @toggle="showRows = $event.target.open">
          <summary>查看明细 · 新增、已有、重复和无效</summary>
          <div v-if="showRows" class="scroll">
            <label v-for="({ entry, status: kind }, index) in report.rows" :key="index">
              <input v-model="entry.selected" type="checkbox" />
              <span>{{ labels[kind] }} · {{ entry.name }}<br />{{ entry.sourcePath }} · {{ kind === 'invalid' ? '仅支持不含账号密码的 HTTP(S) 地址' : entry.url }}</span>
            </label>
          </div>
        </details>
        <template v-if="report.counts.added">
          <select v-model="mode" aria-label="导入方式">
            <option value="library">导入书签库并按建议归类</option>
            <option value="inbox">仅导入，全部进入待整理</option>
            <option value="desktop">按主题创建桌面与文件夹</option>
          </select>
          <p v-if="mode === 'desktop'">将写入 {{ plan.desktops.length }} 个主题桌面。展开文件夹可排除书签或改选位置。</p>
          <p v-else-if="mode === 'library'">本机按站点、标题和原目录建议分类。展开核对后再应用，待整理项留在收件箱，不改变桌面。</p>
          <p v-else>只保存书签和来源，稍后可在书签库批量归类。</p>
          <BookmarkPlanPreview v-if="mode !== 'inbox'" :plan="plan" />
        </template>
      </fieldset>
      <div class="browser-import-preview-actions actions">
        <button type="button" class="quiet" :disabled="busy" @click="cancel">取消</button>
        <button type="button" class="primary" :disabled="busy || (!count && !report.counts.existing)" @click="commit">
          {{ busy ? '正在保存…' : count ? '确认导入 ' + count + ' 条' : '更新来源' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, toRaw } from 'vue';
import { ChromeOutlined } from '@/utils/kubaiIcons';
import { message } from 'ant-design-vue';
import { isChromeBookmarksAvailable, readChromeBookmarks } from '@/utils/browserBookmarks';
import { collectSources, directoryTree, INBOX, parseBookmarkHtml, planLibrary } from '@/utils/library';
import useDesktopStore from '@/stores/modules/desktop';
import useDataStore from '@/stores/modules/data';
import useDockStore from '@/stores/modules/dock';
import BookmarkPlanPreview from './BookmarkPlanPreview.vue';

const props = defineProps({ autoRead: Boolean });
const data = useDataStore();
const desktop = useDesktopStore();
const dock = useDockStore();
const available = isChromeBookmarksAvailable();
const granted = ref(Boolean(globalThis.chrome?.bookmarks?.getTree && globalThis.chrome?.permissions?.remove));
const labels = { invalid: '无效', existing: '已有', added: '新增', duplicate: '批内重复' };
const fileInput = ref(null);
const busy = ref(false);
const status = ref('');
const error = ref('');
const entries = ref([]);
const source = ref('');
const mode = ref('library');
const showRows = ref(false);
const directories = computed(() => directoryTree(entries.value));
const report = computed(() => collectSources(entries.value, data.urls));
const plan = computed(() => {
  if (mode.value === 'inbox') return { desktops: [], aiCount: 0 };
  const incoming = report.value.items.filter(item => item.existingId == null);
  const preview = mode.value === 'library'
    ? planLibrary(incoming, data.urls, data.groupById)
    : desktop.previewImport(incoming);
  return reactive(preview);
});
const prepared = computed(() => {
  const choices = new Map();
  const destinations = new Map();
  const desktops = [];
  if (mode.value === 'inbox') {
    for (const item of report.value.items) choices.set(item.url, { include: true, category: '', reason: '' });
    return { count: report.value.counts.added, choices };
  }
  for (const page of plan.value.desktops) {
    for (const folder of page.folders) {
      destinations.set(page.topic + '::' + folder.name, { page, folder, entries: [] });
    }
  }
  for (const [key, { folder }] of destinations) {
    for (const entry of folder.entries) {
      if (entry.included === false) continue;
      const target = destinations.get(entry.destination || key);
      target.entries.push(entry);
      const manual = Boolean(entry.destination && entry.destination !== key);
      choices.set(entry.url, {
        include: true, manual, reason: manual ? '手动选择' : entry.reason,
        category: target.page.topic === INBOX || target.folder.name === INBOX ? '' : target.folder.name,
      });
    }
  }
  for (const { page, folder, entries: selected } of destinations.values()) {
    if (!selected.length) continue;
    let target = desktops.find(item => item.topic === page.topic);
    if (!target) {
      target = { ...page, folders: [] };
      desktops.push(target);
    }
    target.folders.push({ ...folder, entries: selected });
  }
  return { choices, count: choices.size, plan: mode.value === 'desktop' ? { desktops, savedAt: plan.value.savedAt } : null };
});
const count = computed(() => prepared.value.count);

function cancel() {
  entries.value = [];
  status.value = '';
  error.value = '';
  mode.value = 'library';
}

function selectAll(value) {
  entries.value.forEach(entry => { entry.selected = value; });
}

async function read(task, label) {
  if (busy.value) return;
  cancel();
  busy.value = true;
  status.value = '正在读取' + label + '…';
  try {
    const rows = await task();
    source.value = label;
    entries.value = rows.map(item => ({ ...item, selected: true }));
    status.value = rows.length ? '' : '收藏夹为空，可回到桌面手动添加书签。';
    granted.value = Boolean(globalThis.chrome?.bookmarks?.getTree && globalThis.chrome?.permissions?.remove);
  } catch (err) {
    error.value = err.message || '读取失败，请重试';
    status.value = '';
  } finally {
    busy.value = false;
  }
}

function readBrowser() {
  return read(() => readChromeBookmarks({ includeInvalid: true }), '浏览器收藏夹');
}

async function revoke() {
  try {
    if (!await globalThis.chrome.permissions.remove({ permissions: ['bookmarks'] })) throw new Error('移除失败，请检查浏览器扩展权限');
    granted.value = false;
    cancel();
    message.success('已移除收藏夹权限');
  } catch (err) { error.value = err.message; }
}

function readFile(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  return read(async () => {
    if (file.size > 30 * 1024 * 1024) throw new Error('HTML 文件不能超过 30 MB');
    return parseBookmarkHtml(await file.text());
  }, 'HTML 收藏夹');
}

async function commit() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  status.value = '正在检查重复网址并保存 ' + count.value + ' 条书签…';
  try {
    const request = {
      ...prepared.value, signature: report.value.signature,
      entries: toRaw(entries.value), source: source.value,
    };
    await Promise.all([desktop.flush(), dock.flush()]);
    const result = await data.applySources(request);
    if (request.plan) await desktop.init(true);
    dock.reloadFromData();
    cancel();
    message.success('新增 ' + result.added + ' 条，更新 ' + result.linked + ' 条来源');
  } catch (err) {
    status.value = '';
    error.value = err.message || '导入失败，可重试';
    if (err.message?.includes('重新核对')) {
      await data.load();
      await desktop.init(true);
    }
  } finally { busy.value = false; }
}

onMounted(() => { if (props.autoRead && available) void readBrowser(); });
</script>

<style scoped>
.source-import { margin-bottom: 14px; min-width: 0; color: var(--text); font-size: .8125rem; }
.import-copy, .browser-import-preview {
  border: 1px solid var(--border-strong); border-radius: 16px; padding: 14px;
  background: var(--surface-solid); overflow-wrap: anywhere;
}
.import-copy > strong { font-size: .9375rem; }
.browser-import-preview { margin-top: 10px; }
.browser-import-preview-heading { margin-bottom: 10px; }
p { color: var(--muted); line-height: 1.55; margin: 4px 0; font-size: .78125rem; }
p[role="alert"] { color: var(--text); font-weight: 600; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
button, select {
  border: none; padding: 7px 12px; min-height: 34px; font: inherit; color: var(--text);
  background: var(--soft-fill); border-radius: 9px; cursor: pointer; max-width: 100%;
}
button.quiet { background: none; }
button.primary { color: #fff; background: #075cbd; font-weight: 600; }
button:hover { box-shadow: inset 0 0 0 1px var(--border-strong); }
button:disabled { opacity: .55; cursor: default; }
select { margin-block: 8px; width: 100%; padding-inline: 6px; }
select option { background: var(--surface-solid); }
fieldset { min-width: 0; padding: 0; margin: 0; border: none; }
details { border-top: 1px solid var(--border); }
summary { cursor: pointer; padding-block: 8px; }
label { display: flex; align-items: center; gap: 8px; padding-block: 6px; cursor: pointer; }
input[type=checkbox] { flex: none; width: 16px; height: 16px; }
.scroll { max-height: 190px; overflow-y: auto; overscroll-behavior: contain; }
.browser-import-preview-actions { border-top: 1px solid var(--border); padding-top: 10px; justify-content: flex-end; }
@media (max-width: 640px) {
  .import-copy, .browser-import-preview { padding: 10px; }
  button, select, summary, label { min-height: 44px; }
}
</style>
