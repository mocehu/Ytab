<template>
  <div
    class="home-page"
    :class="{
      'has-photo': Boolean(theme.backgroundImage),
      'settings-open': settingsOpen,
      'hide-labels': !theme.showLabels && !desktop.editMode,
      'is-minimal': minimal,
      'has-dock': !minimal && dock.enabled,
      'has-dock-bottom': !minimal && dock.enabled && dock.position === 'bottom',
      'has-dock-left': !minimal && dock.enabled && dock.position === 'left',
      'has-dock-right': !minimal && dock.enabled && dock.position === 'right',
    }"
    @contextmenu="openDesktopContextMenu"
  >
    <div v-if="theme.backgroundImage" class="wallpaper-layer" aria-hidden="true">
      <img class="wallpaper-image" :src="theme.backgroundImage" alt="" draggable="false" fetchpriority="high" referrerpolicy="no-referrer" />
    </div>

    <div class="page-shell">
      <header class="topbar">
        <div class="brand">
          <img class="brand-mark" :src="brandLogo" alt="Y-Tab" draggable="false" />
        </div>

        <nav class="top-actions" aria-label="起始页操作">
          <button type="button" class="icon-button minimal-toggle" :aria-pressed="minimal"
            :aria-label="minimal ? '退出极简模式' : '开启极简模式'" :title="minimal ? '退出极简模式' : '开启极简模式'"
            :disabled="Boolean(desktop.dragItemId) || groupBusy" @click="toggleMinimal">
            <CompressOutlined v-if="minimal" /><ExpandOutlined v-else />
          </button>
          <template v-if="!minimal">
          <button type="button" class="icon-button library-button"
            :aria-label="'书签库，待整理 ' + data.inboxCount + ' 条'" :title="'书签库 · 待整理 ' + data.inboxCount + ' 条'"
            @click="libraryOpen = true">
            <BookOutlined />
            <span v-if="data.inboxCount" aria-hidden="true">{{ data.inboxCount > 99 ? '99+' : data.inboxCount }}</span>
          </button>
          <button
            type="button"
            class="icon-button"
            :title="`搜索书签（${modifierLabel} + K）`"
            :aria-label="`搜索书签（${modifierLabel} + K）`"
            @click="searchOpen = true"
          >
            <SearchOutlined />
          </button>
          <button
            type="button"
            class="icon-button"
            title="设置"
            aria-label="打开设置"
            @click="openSettings()"
          >
            <SettingOutlined />
          </button>
          <button
            type="button"
            class="icon-button theme-button"
            :title="theme.isDark ? '切换到浅色模式' : '切换到深色模式'"
            :aria-label="theme.isDark ? '切换到浅色模式' : '切换到深色模式'"
            @click="theme.toggleMode()"
          >
            <ThemeIcon :name="theme.isDark ? 'sun' : 'moon'" />
          </button>
          </template>
        </nav>
      </header>

      <section class="hero" aria-label="本地时间">
        <Clock />
      </section>
      <!-- 与页脚共用吸顶容器，避免多行页脚在滚到底时把搜索框向上推。 -->
      <WebSearch class="hero-search" />

      <main v-if="!minimal" class="desktop-main">
        <BrowserTopSites />

        <section class="widget-section" aria-label="桌面">
          <DesktopTabs :disabled="groupBusy || Boolean(desktop.dragItemId)" />
          <div v-if="desktop.widgetItems.length" class="section-heading">
            <div class="heading-main">
              <span class="heading-caption glass-copy">{{ headingCaption }}</span>
            </div>
            <div class="heading-actions">
              <a-popover
                v-model:open="newFolderOpen"
                trigger="click"
                placement="bottomRight"
                overlay-class-name="folder-create-popover"
              >
                <template #content>
                  <form class="folder-create" @submit.prevent="createFolder">
                    <a-input
                      v-model:value="newFolderName"
                      class="folder-create-input"
                      placeholder="文件夹名称"
                      :maxlength="20"
                      allow-clear
                      @keydown.esc="newFolderOpen = false"
                    />
                    <button
                      type="submit"
                      class="folder-create-submit"
                      :disabled="!newFolderName.trim()"
                    >
                      创建
                    </button>
                  </form>
                </template>
                <button type="button" class="manage-button">
                  <FolderAddOutlined />
                  <span>新建文件夹</span>
                </button>
              </a-popover>
              <button
                type="button"
                class="manage-button"
                :class="{ 'is-active': desktop.editMode }"
                :aria-pressed="desktop.editMode"
                @click="handleToggleEdit"
              >
                <CheckOutlined v-if="desktop.editMode" />
                <HolderOutlined v-else />
                <span>{{ desktop.editMode ? '完成整理' : '整理桌面' }}</span>
              </button>
            </div>
          </div>

          <div v-if="desktop.editMode && desktop.bookmarkItems.length" class="selection-bar">
            <div class="selection-summary">
              <span role="status">已选 {{ selectedBookmarks.length }} 个书签</span>
              <span v-if="selectedBookmarks.length > 1" class="selection-drag-tip">
                <HolderOutlined />
                <span>按住任一已选图标拖到文件夹，可一起移动</span>
              </span>
            </div>
            <button type="button" class="quiet-button" :disabled="groupBusy" @click="toggleAll">
              {{ selectedBookmarks.length === desktop.bookmarkItems.length ? '取消全选' : '全选' }}
            </button>
            <button type="button" class="secondary-button" :disabled="groupBusy || !selectedBookmarks.length" @click="openMergeFolder(selectedBookmarks)">归入新文件夹</button>
            <button type="button" class="quiet-button delete-selection" :disabled="groupBusy || !selectedBookmarks.length" @click="deleteSelection">删除</button>
          </div>
          <div
            v-if="desktop.widgetItems.length"
            class="widget-stage-wrap"
            :class="{
              'is-arranging': Boolean(desktop.dragItemId),
              'is-arranging-group': Boolean(groupDrag),
              'is-group-busy': groupBusy,
            }"
          >
            <div
              :key="desktop.activeId"
              v-draggable="[stageDrag]"
              class="widget-stage desktop-grid"
              :class="{
                'is-group-dragging': Boolean(groupDrag),
                'is-group-landing': groupDrag?.phase === 'landing',
                'is-group-returning': groupDrag?.phase === 'returning',
              }"
              :style="stageStyle"
              aria-label="桌面书签网格"
              @animationend="finishWidgetEntrance"
            >
              <template v-for="(item, index) in desktop.items" :key="item.id">
                <FolderWidget
                  v-if="item.type === 'folder'"
                  :widget="item"
                  :index="index"
                  :group-drop-bookmarks="folderGroupDropBookmarks(item.id)"
                  :group-drop-count="folderGroupDropCount(item.id)"
                  :receiving-count="folderReceivingCount(item.id)"
                  :received-count="folderReceivedCount(item.id)"
                  @add="handleWidgetAdd"
                  @organize="organizeGroupId = $event"
                  @open-folder="handleOpenFolder"
                  @edit="handleSearchEdit"
                />
                <BookmarkTile
                  v-else-if="item.type === 'bookmark'"
                  :widget="item"
                  :index="index"
                  :selected="selectedIds.has(item.urlId)"
                  :selected-count="selectedBookmarks.length"
                  :group-source="Boolean(groupDrag && groupDrag.ids.includes(item.urlId))"
                  @select="toggleSelection"
                  @edit="handleSearchEdit"
                />
                <AddBookmarkTile
                  v-else-if="item.type === 'add'"
                  :index="index"
                  @add="openAddBookmark"
                />
              </template>
            </div>
          </div>

          <section
            v-if="!desktop.widgetItems.length"
            class="empty-desktop"
            aria-labelledby="empty-desktop-title"
          >
              <div class="empty-visual" aria-hidden="true">
                <span class="empty-tile et-1"></span>
                <span class="empty-tile et-2"></span>
                <span class="empty-tile et-3"></span>
                <span class="empty-glyph"><FolderAddOutlined /></span>
              </div>
              <h2 id="empty-desktop-title">{{ desktop.hiddenGroups.length ? '文件夹已隐藏' : libraryCount ? '从书签库添加到桌面' : '添加第一个书签' }}</h2>
              <p class="empty-copy">
                {{
                  desktop.hiddenGroups.length
                    ? '从下方恢复文件夹，或添加新的书签。'
                    : libraryCount ? '有 ' + libraryCount + ' 条书签仅保存在库中。勾选后可加入当前桌面。' : '把常用网站放在桌面，或用文件夹分类。'
                }}
              </p>
              <div class="empty-actions">
                <button v-if="libraryCount" type="button" class="primary-button" @click="libraryOpen = true">
                  <BookOutlined /> 打开书签库
                </button>
                <button type="button" :class="libraryCount ? 'secondary-button' : 'primary-button'" @click="openAddBookmark">
                  <PlusOutlined />
                  <span>添加书签</span>
                </button>
                <button
                  v-if="browserBookmarksAvailable"
                  type="button"
                  class="secondary-button import-empty-button"
                  @click="openSettings('data', true)"
                >
                  <DownloadOutlined />
                  <span>导入浏览器收藏夹</span>
                </button>
                <button type="button" class="secondary-button" @click="openSettings('data')">
                  <DownloadOutlined /> {{ browserBookmarksAvailable ? '从备份恢复' : '导入收藏或恢复备份' }}
                </button>
                <a-popover
                  v-model:open="newFolderOpen"
                  trigger="click"
                  placement="bottom"
                  overlay-class-name="folder-create-popover"
                >
                  <template #content>
                    <form class="folder-create" @submit.prevent="createFolder">
                      <a-input
                        v-model:value="newFolderName"
                        class="folder-create-input"
                        placeholder="文件夹名称"
                        :maxlength="20"
                        allow-clear
                        @keydown.esc="newFolderOpen = false"
                      />
                      <button
                        type="submit"
                        class="folder-create-submit"
                        :disabled="!newFolderName.trim()"
                      >
                        创建
                      </button>
                    </form>
                  </template>
                  <button type="button" class="secondary-button">
                    <FolderAddOutlined />
                    <span>新建文件夹</span>
                  </button>
                </a-popover>
                <button
                  v-if="desktop.hiddenGroups.length"
                  type="button"
                  class="quiet-button"
                  @click="restoreGroup(desktop.hiddenGroups[0])"
                >
                  <EyeOutlined />
                  <span>恢复一个文件夹</span>
                </button>
              </div>
          </section>

          <div v-if="desktop.hiddenGroups.length" class="hidden-tray">
            <div class="hidden-tray-label">
              <EyeInvisibleOutlined />
              <span>已收起的文件夹</span>
              <small>{{ desktop.hiddenGroups.length }}</small>
            </div>
            <div class="hidden-list">
              <button
                v-for="group in desktop.hiddenGroups"
                :key="group.id"
                type="button"
                class="hidden-chip"
                :title="`点击将「${group.name}」重新显示到桌面`"
                :aria-label="`将文件夹 ${group.name} 重新显示到桌面`"
                @click="restoreGroup(group)"
              >
                <span class="hidden-chip-plus" aria-hidden="true"><PlusOutlined /></span>
                <span class="hidden-chip-name">{{ group.name }}</span>
                <small>{{ countForGroup(group.id) }}</small>
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer
        v-if="!minimal || (theme.wallpaperMode === 'random' && theme.backgroundImage && theme.wallpaper?.license)"
        class="page-footer"
        :style="{ '--dock-size': `${dockBarRef?.effectiveBaseSize ?? dock.iconSize}px` }"
      >
        <p v-if="!minimal && displayFooter" class="footer-copy glass-copy">{{ displayFooter }}</p>
        <div v-if="theme.wallpaperMode === 'random' && theme.backgroundImage && theme.wallpaper?.license" class="photo-credit">
          <a :href="theme.wallpaper.creditUrl" target="_blank" rel="noopener noreferrer">
            {{ theme.wallpaper.name }} · {{ theme.wallpaper.credit }}
          </a>
          <span aria-hidden="true"> · </span>
          <a v-if="licenseLinks[theme.wallpaper.license]" :href="licenseLinks[theme.wallpaper.license]" target="_blank" rel="noopener noreferrer">
            {{ theme.wallpaper.license }}
          </a>
          <span v-else>{{ theme.wallpaper.license }}</span>
        </div>
        <div v-if="!minimal" class="footer-meta">
          <span class="footer-shortcut">
            <kbd class="kbd">{{ modifierLabel }}</kbd>
            <kbd class="kbd">K</kbd>
            <span>搜索书签</span>
          </span>
          <span class="footer-sep" aria-hidden="true"></span>
          <span>Y-Tab v2.1</span>
          <template v-if="isWebBuild">
            <span class="footer-sep" aria-hidden="true"></span>
            <a
              class="footer-product-link"
              :href="productPageHref"
              rel="noopener noreferrer"
              title="查看产品介绍并下载 Chrome 插件"
            >
              <DownloadOutlined aria-hidden="true" />
              <span>产品页与下载</span>
            </a>
          </template>
        </div>
      </footer>
    </div>

    <Transition name="desktop-menu-pop">
      <div
        v-if="desktopMenu"
        ref="desktopMenuRef"
        class="desktop-context-menu"
        :style="{ left: `${desktopMenu.left}px`, top: `${desktopMenu.top}px` }"
        role="menu"
        aria-label="桌面设置"
        @contextmenu.prevent
        @keydown="onDesktopMenuKeydown"
      >
        <div class="desktop-menu-caption">桌面</div>
        <button type="button" role="menuitem" class="desktop-menu-item" @click="handleDesktopMenuAction('add')">
          <PlusOutlined />
          <span>添加书签</span>
        </button>
        <button type="button" role="menuitem" class="desktop-menu-item" @click="handleDesktopMenuAction('folder')">
          <FolderAddOutlined />
          <span>新建文件夹</span>
        </button>
        <button type="button" role="menuitem" class="desktop-menu-item" @click="handleDesktopMenuAction('edit')">
          <CheckOutlined v-if="desktop.editMode" />
          <HolderOutlined v-else />
          <span>{{ desktop.editMode ? '完成整理' : '整理桌面' }}</span>
        </button>
        <button type="button" role="menuitem" class="desktop-menu-item" @click="handleDesktopMenuAction('wallpaper')">
          <SyncOutlined />
          <span>随机换一张壁纸</span>
        </button>
        <div class="desktop-menu-divider"></div>
        <button type="button" role="menuitem" class="desktop-menu-item" @click="handleDesktopMenuAction('appearance')">
          <SettingOutlined />
          <span>打开外观设置…</span>
        </button>
        <button type="button" role="menuitem" class="desktop-menu-item is-danger" @click="handleDesktopMenuAction('reset')">
          <ThunderboltOutlined />
          <span>恢复默认布局</span>
        </button>
      </div>
    </Transition>

    <BookmarkLibrary v-if="libraryOpen" @close="libraryOpen = false"
      @edit="item => { libraryOpen = false; handleSearchEdit(item) }"
      @import="libraryOpen = false; openSettings('data')" />
    <SearchUrl v-model:open="searchOpen" @edit="handleSearchEdit" />
    <FolderModal
      v-model:open="folderOpen"
      :group-id="activeFolderGroupId"
      @add="handleFolderAdd"
      @edit="handleFolderEdit"
      @changed="handleFolderChanged"
    />
    <BookmarkEditor
      v-model:open="editorOpen"
      :bookmark="editorBookmark"
      :target-group-id="editorTargetGroupId"
      @saved="handleBookmarkSaved"
    />
    <a-modal
      v-model:open="mergeFolderOpen"
      :width="440"
      centered
      :footer="null"
      wrap-class-name="ytab-modal merge-folder-modal"
      title="新建文件夹"
      @cancel="closeMergeFolder"
    >
      <form v-if="mergeFolderContext" class="merge-folder-form" @submit.prevent="confirmMergeFolder">
        <div class="merge-folder-preview">
          <span class="merge-folder-icon"><FolderAddOutlined /></span>
          <div class="merge-folder-copy">
            <strong>将 {{ mergeFolderContext.ids.length }} 个书签放入文件夹</strong>
            <p>{{ mergeFolderContext.summary }}</p>
          </div>
        </div>
        <label class="merge-folder-label" for="merge-folder-name">文件夹名称</label>
        <a-input
          id="merge-folder-name"
          ref="mergeFolderInputRef"
          v-model:value="newFolderName"
          size="large"
          :maxlength="40"
          placeholder="给新文件夹起个名字"
          allow-clear
          @keydown.esc.stop.prevent="closeMergeFolder"
        />
        <p class="merge-folder-tip">创建后可以在文件夹中拖动书签调整顺序。</p>
        <div class="merge-folder-actions">
          <button type="button" class="merge-folder-cancel" :disabled="mergeFolderBusy" @click="closeMergeFolder">取消</button>
          <button type="submit" class="merge-folder-confirm" :disabled="!newFolderName.trim() || mergeFolderBusy">
            {{ mergeFolderBusy ? '正在创建…' : '创建文件夹' }}
          </button>
        </div>
      </form>
    </a-modal>
    <FolderOrganizer v-if="organizeGroupId" :group-id="organizeGroupId" @close="organizeGroupId = null" />
    <SettingsModal
      v-model:open="settingsOpen"
      :initial-tab="settingsInitialTab"
      :auto-prepare-import="settingsAutoPrepareImport"
    />
    <DockBar
      v-if="!minimal"
      ref="dockBarRef"
      :settings-open="settingsOpen"
      :external-drag-over="dockExternalOver"
      :external-drop-index="dockExternalIndex"
      @open-folder="handleOpenFolder"
      @edit="handleFolderEdit"
      @open-settings="openSettings('layout')"
    />
    <Teleport to="body">
      <div
        v-if="groupDrag"
        ref="groupDragPreviewRef"
        class="group-drag-preview"
        :class="[
          `is-${groupDrag.phase}`,
          {
            'is-over-folder': Boolean(groupDragFolder),
          },
        ]"
        :style="groupDragPreviewStyle"
        aria-hidden="true"
      >
        <div class="group-drag-stack">
          <span
            v-for="(bookmark, index) in groupDrag.preview"
            :key="bookmark.id"
            class="group-drag-glyph"
            :style="{ '--glyph-index': index }"
          >
            <BookmarkGlyph :bookmark="bookmark" :size="28" fill />
          </span>
        </div>
        <div class="group-drag-copy">
          <strong>{{ groupDragTitle }}</strong>
          <span>{{ groupDragSubtitle }}</span>
        </div>
        <span class="group-drag-count">{{ groupDrag.count }}</span>
      </div>
      <div v-if="landingFlyers.length" class="group-drop-flyers" aria-hidden="true">
        <div
          v-for="flyer in landingFlyers"
          :key="flyer.key"
          class="group-drop-flyer"
          :style="flyer.style"
        >
          <BookmarkGlyph :bookmark="flyer.bookmark" :size="flyer.glyphSize" fill />
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { licenseLinks } from '@/utils/wallpaperCollections';
import { Modal, message } from 'ant-design-vue';
import { vDraggable } from 'vue-draggable-plus';
import {
  BookOutlined,
  CompressOutlined,
  ExpandOutlined,
  CheckOutlined,
  DownloadOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  FolderAddOutlined,
  HolderOutlined,
  PlusOutlined,
  SearchOutlined,
  SettingOutlined,
  SyncOutlined,
  ThunderboltOutlined,
} from '@/utils/kubaiIcons';
import BookmarkLibrary from '@/components/BookmarkLibrary.vue';
import BookmarkEditor from '@/components/BookmarkEditor.vue';
import BookmarkGlyph from '@/components/BookmarkGlyph.vue';
import BookmarkTile from '@/components/BookmarkTile.vue';
import AddBookmarkTile from '@/components/AddBookmarkTile.vue';
import Clock from '@/components/Clock.vue';
import DesktopTabs from '@/components/DesktopTabs.vue';
import BrowserTopSites from '@/components/BrowserTopSites.vue';
import FolderOrganizer from '@/components/FolderOrganizer.vue';
import FolderWidget from '@/components/FolderWidget.vue';
import FolderModal from '@/components/FolderModal.vue';
import SearchUrl from '@/components/SearchUrl.vue';
import SettingsModal from '@/components/SettingsModal.vue';
import DockBar from '@/components/DockBar.vue';
import ThemeIcon from '@/components/ThemeIcon.vue';
import WebSearch from '@/components/WebSearch.vue';
import useDataStore from '@/stores/modules/data';
import useDesktopStore from '@/stores/modules/desktop';
import useGridStore from '@/stores/modules/grid';
import useThemeStore from '@/stores/modules/theme';
import useDockStore from '@/stores/modules/dock';
import { isChromeBookmarksAvailable } from '@/utils/browserBookmarks';

const data = useDataStore();
const desktop = useDesktopStore();
const grid = useGridStore();
const theme = useThemeStore();
const dock = useDockStore();

const minimal = computed(() => data.getSetting('minimal_mode', false) === true);
async function toggleMinimal() {
  try {
    await desktop.flush();
    await data.setSetting('minimal_mode', !minimal.value, '极简模式');
    desktop.setEditMode(false);
    closeDesktopContextMenu();
    window.scrollTo({ top: 0, behavior: 'instant' });
  } catch { message.error('无法保存极简模式，请重试'); }
}

const searchOpen = ref(false);
const libraryOpen = ref(false);
const libraryCount = computed(() => data.urls.filter(item => item.libraryOnly).length);
const settingsOpen = ref(false);
const settingsInitialTab = ref('appearance');
const settingsAutoPrepareImport = ref(false);
const dockBarRef = ref(null);
const dockExternalOver = ref(false);
const dockExternalIndex = ref(0);
const folderOpen = ref(false);
const activeFolderGroupId = ref(null);
const organizeGroupId = ref(null);
watch(() => desktop.activeId, () => {
  newFolderOpen.value = false;
  newFolderName.value = '';
  closeDesktopContextMenu();
});
const editorOpen = ref(false);
const editorBookmark = ref(null);
const editorTargetGroupId = ref(null);
const newFolderOpen = ref(false);
const newFolderName = ref('');
const mergeFolderOpen = ref(false);
const mergeFolderContext = ref(null);
const mergeFolderBusy = ref(false);
const mergeFolderInputRef = ref(null);
const desktopMenu = ref(null);
const desktopMenuRef = ref(null);

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
const modifierLabel = isMac ? '⌘' : 'Ctrl';

const isExtensionBuild = ['extension', 'extension-history'].includes(import.meta.env.MODE);
const isWebBuild = !isExtensionBuild;
const productPageHref = import.meta.env.BASE_URL + 'landing.html#start';
const brandLogo = import.meta.env.BASE_URL + 'ytab_logo.png';
const browserBookmarksAvailable = computed(() => isChromeBookmarksAvailable());
const displayFooter = computed(() => theme.footer.trim());

const headingCaption = computed(
  () => `${desktop.folderItems.length} 个文件夹 · ${desktop.bookmarkItems.length} 张卡片 · ${desktop.countPage(desktop.activePage)} 个书签`,
);

const stageStyle = computed(() => ({
  '--grid-short': `${grid.metrics.short}px`,
  '--grid-long': `${grid.metrics.long}px`,
  '--grid-child': `${grid.metrics.child}px`,
  '--grid-pad': `${grid.metrics.pad}px`,
  '--grid-inner': `${grid.metrics.inner}px`,
  '--grid-outer': `${grid.metrics.outer}px`,
}));

// 排序时 Sortable 和 Vue 都可能重新插入已有卡片。入场动画只随新节点播放一次。
function finishWidgetEntrance(event) {
  if (event.target.parentElement === event.currentTarget) {
    event.target.dataset.entered = '';
  }
}

watch(
  () => desktop.widgetItems.length,
  (length) => {
    if (length === 0 && desktop.editMode) desktop.setEditMode(false);
  },
);

function countForGroup(groupId) {
  return (data.urlsByGroup[Number(groupId)] || []).length;
}

function openEditor(bookmark = null, groupId = null) {
  editorBookmark.value = bookmark || null;
  editorTargetGroupId.value =
    groupId !== null && data.groupById.has(Number(groupId)) ? Number(groupId) : null;
  editorOpen.value = true;
}

function openSettings(tab = 'appearance', autoPrepareImport = false) {
  settingsInitialTab.value = tab;
  settingsAutoPrepareImport.value = autoPrepareImport;
  settingsOpen.value = true;
}

function openAddBookmark(event) {
  event?.preventDefault?.();
  newFolderOpen.value = false;
  desktop.setEditMode(false);
  closeDesktopContextMenu();
  openEditor(null, null);
}

function handleWidgetAdd(groupId) {
  openEditor(null, Number(groupId));
}

function handleOpenFolder(groupId) {
  activeFolderGroupId.value = Number(groupId);
  folderOpen.value = true;
}

function handleFolderAdd(groupId) {
  folderOpen.value = false;
  nextTick(() => openEditor(null, Number(groupId)));
}

function handleFolderEdit(bookmark) {
  folderOpen.value = false;
  nextTick(() => openEditor(bookmark));
}

function handleFolderChanged() {
  // FolderModal 已在删除后调用 desktop.syncWithData()，这里保留事件接线以便后续扩展。
}

function handleSearchEdit(bookmark) {
  nextTick(() => openEditor(bookmark));
}

async function handleBookmarkSaved({ bookmark, pageId, changedGroup }) {
  try {
    await desktop.syncWithData(pageId, bookmark.group_id == null ? bookmark.id : null);
    if (changedGroup && bookmark.group_id != null) await desktop.ensureFolder(bookmark.group_id);
  } catch (error) {
    console.error('同步桌面失败：', error);
    message.error('书签已保存，但桌面同步失败，请刷新后查看');
  }
  editorBookmark.value = null;
}

async function restoreGroup(group) {
  try {
    await desktop.ensureFolder(group.id);
    message.success(`已将「${group.name}」放回桌面`);
  } catch (error) {
    message.error(error?.message || '恢复文件夹失败');
  }
}

const selectedIds = ref(new Set());
const selectedBookmarks = computed(() => {
  const byId = new Map(data.looseBookmarks.map((bookmark) => [bookmark.id, bookmark]));
  return desktop.bookmarkItems.filter((item) => selectedIds.value.has(item.urlId))
    .map((item) => byId.get(item.urlId)).filter(Boolean);
});

watch(() => desktop.editMode, () => selectedIds.value.clear());
watch(() => desktop.bookmarkItems, (items) => {
  const visible = new Set(items.map((item) => item.urlId));
  for (const id of selectedIds.value) if (!visible.has(id)) selectedIds.value.delete(id);
});

function toggleSelection(id) {
  if (selectedIds.value.has(id)) selectedIds.value.delete(id);
  else selectedIds.value.add(id);
}

function toggleAll() {
  selectedIds.value = selectedBookmarks.value.length === desktop.bookmarkItems.length
    ? new Set() : new Set(desktop.bookmarkItems.map((item) => item.urlId));
}

// 整理模式的多选拖动：用指针位置自行判定落点，不参与 Sortable 的网格排序。
const groupDrag = ref(null);
const groupDragPreviewRef = ref(null);
const landingFlyers = ref([]);
const landingFolder = ref(null);
const groupAnimations = new Set();
let groupDragSession = 0;
let groupReturnTimer = null;
let landingFolderTimer = null;
let landingFolderToken = 0;
let isUnmounted = false;

const groupBusy = computed(() => Boolean(groupDrag.value));
const groupDragTitle = computed(() => {
  const drag = groupDrag.value;
  return drag ? `移动 ${drag.count} 个书签` : '';
});
const groupDragFolder = computed(() => {
  const drag = groupDrag.value;
  if (!drag || !drag.targetFolderId) return null;
  const folder = desktop.findItem(drag.targetFolderId);
  return folder?.type === 'folder' ? folder : null;
});
const groupDragSubtitle = computed(() => {
  const drag = groupDrag.value;
  if (!drag) return '';
  const folder = groupDragFolder.value;
  const name = folder ? data.groupById.get(Number(folder.groupId))?.name : '';
  if (name) return `松手放进「${name}」`;
  return '拖到文件夹上，松手即可放入';
});
const GROUP_DRAG_EDGE_GAP = 8;
const GROUP_DRAG_LIFT = 64;
const groupDragPreviewStyle = computed(() => {
  const drag = groupDrag.value;
  if (!drag) return {};
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 0;
  if (!viewportWidth || !viewportHeight) return { left: `${drag.x}px`, top: `${drag.y}px` };

  // 浮层以指针为中心；窄屏或靠近边缘时把它收进视口，悬停上提时按上提后的位置计算。
  const rect = groupDragPreviewRef.value?.getBoundingClientRect();
  const halfWidth = Math.min((rect?.width || 300) / 2, viewportWidth / 2);
  const halfHeight = Math.min((rect?.height || 64) / 2, viewportHeight / 2);
  const lifted = drag.phase === 'dragging' && Boolean(groupDragFolder.value);
  const minX = halfWidth + GROUP_DRAG_EDGE_GAP;
  const maxX = viewportWidth - halfWidth - GROUP_DRAG_EDGE_GAP;
  const minY = halfHeight + GROUP_DRAG_EDGE_GAP;
  const maxY = viewportHeight - halfHeight - GROUP_DRAG_EDGE_GAP;
  const centerX = maxX < minX
    ? viewportWidth / 2
    : Math.min(Math.max(drag.x, minX), maxX);
  const desiredCenterY = drag.y - (lifted ? GROUP_DRAG_LIFT : 0);
  const centerY = maxY < minY
    ? viewportHeight / 2
    : Math.min(Math.max(desiredCenterY, minY), maxY);
  return {
    left: `${centerX}px`,
    top: `${centerY + (lifted ? GROUP_DRAG_LIFT : 0)}px`,
  };
});

function folderGroupDropBookmarks(widgetId) {
  const drag = groupDrag.value;
  if (
    drag
    && (drag.phase === 'dragging' || drag.phase === 'landing')
    && drag.targetFolderId === widgetId
  ) {
    return drag.preview;
  }
  if (landingFolder.value?.widgetId === widgetId) return landingFolder.value.preview;
  return [];
}

function folderGroupDropCount(widgetId) {
  const drag = groupDrag.value;
  return drag && drag.phase === 'dragging' && drag.targetFolderId === widgetId ? drag.count : 0;
}

function folderReceivingCount(widgetId) {
  const drag = groupDrag.value;
  return drag && drag.phase === 'landing' && drag.targetFolderId === widgetId ? drag.count : 0;
}

function folderReceivedCount(widgetId) {
  return landingFolder.value?.widgetId === widgetId ? landingFolder.value.count : 0;
}

function deleteSelection() {
  const ids = selectedBookmarks.value.map((bookmark) => bookmark.id);
  if (!ids.length) return;
  Modal.confirm({
    title: '删除选中的 ' + ids.length + ' 个书签？',
    content: '删除后无法恢复。文件夹中的书签不会被删除。',
    okText: '删除',
    okType: 'danger',
    cancelText: '取消',
    async onOk() {
      try {
        await data.updateDesktopBookmarks(ids, 'delete');
        await desktop.syncWithData();
        selectedIds.value.clear();
        message.success('已删除 ' + ids.length + ' 个书签');
      } catch (error) {
        message.error(error.message || '删除失败');
      }
    },
  });
}

function handleToggleEdit() {
  if (!desktop.widgetItems.length) return;
  desktop.toggleEditMode();
}

async function createFolder() {
  const name = newFolderName.value.trim();
  if (!name) return;
  try {
    await desktop.addFolder(name);
    newFolderName.value = '';
    newFolderOpen.value = false;
    message.success(`已在桌面新建文件夹「${name}」`);
  } catch (error) {
    message.error(error?.message || '创建文件夹失败');
  }
}

let dragOriginId = null;
let dragLastOverFolder = null;
let dragLastOverBookmark = null;
let dragLastPoint = null;
let dragNextSibling = null;
let dragCancelled = false;
let dragCancelNotice = false;
// 指令只接收配置。绑定列表时 vue-draggable-plus 在原位松手也会逐个
// replaceChild，导致所有卡片重播入场动画。实际换位在 handleDragEnd 提交。
const stageDrag = {
  animation: 160,
  draggable: '[data-widget-id]',
  handle: '.widget-drag-handle, .tile-link',
  fallbackClass: 'ytab-drag-preview',
  delayOnTouchOnly: true,
  delay: 160,
  ghostClass: 'widget-ghost',
  chosenClass: 'widget-chosen',
  forceFallback: true,
  fallbackTolerance: 5,
  fallbackOnBody: true,
  invertSwap: true,
  invertedSwapThreshold: 0.32,
  onStart: handleDragStart,
  onMove: handleDragMove,
  onEnd: handleDragEnd,
};

function dragPoint(event) {
  const native = event?.originalEvent || event;
  if (Number.isFinite(native?.clientX) && Number.isFinite(native?.clientY)) {
    return { x: native.clientX, y: native.clientY };
  }
  const touch = native?.touches?.[0] || native?.changedTouches?.[0];
  return touch ? { x: touch.clientX, y: touch.clientY } : null;
}

/**
 * 用卡片的真实几何区域判断归属，而不是 elementFromPoint。
 * 正在拖动的卡片会跟着指针移动、悬浮时还会轻微放大，用命中元素会把“自己”当成目标。
 */
function widgetUnderPoint(point) {
  if (!point) return null;
  const candidates = document.querySelectorAll('[data-widget-type]');
  for (const widgetEl of candidates) {
    const id = widgetEl.dataset.widgetId;
    if (!id || id === dragOriginId) continue;
    const item = desktop.findItem(id);
    if (!item) continue;
    const rect = widgetEl.getBoundingClientRect();
    const isActive = desktop.dropTargetId === id;
    const inset = item.type === 'bookmark'
      ? Math.min(rect.width, rect.height) * (isActive ? 0.08 : 0.18)
      : isActive ? -4 : 4;
    if (
      point.x >= rect.left + inset
      && point.x <= rect.right - inset
      && point.y >= rect.top + inset
      && point.y <= rect.bottom - inset
    ) {
      return item;
    }
  }
  return null;
}

function refreshDropTarget(point) {
  if (!point || dragCancelled || !dragOriginId) {
    dockExternalOver.value = false;
    return null;
  }
  const dragged = desktop.findItem(dragOriginId);
  if (!dragged || dragged.type !== 'bookmark') {
    dragLastOverFolder = null;
    dragLastOverBookmark = null;
    dockExternalOver.value = false;
    desktop.setDropTarget(null);
    return null;
  }
  // 拖到 Dock 落点区域时进入 Dock 固定落点，桌面图标本身保持原位。
  if (dockBarRef.value?.containsPoint(point)) {
    dragLastOverFolder = null;
    dragLastOverBookmark = null;
    desktop.setDropTarget(null);
    dockExternalOver.value = true;
    dockExternalIndex.value = dockBarRef.value.computeDropIndex(point.x, point.y);
    return null;
  }
  dockExternalOver.value = false;
  const target = widgetUnderPoint(point);
  dragLastOverFolder = target?.type === 'folder' ? target.id : null;
  dragLastOverBookmark = target?.type === 'bookmark' ? target.id : null;
  desktop.setDropTarget(dragLastOverFolder || dragLastOverBookmark);
  return target;
}

function onDragPointerMove(event) {
  if (!dragOriginId) return;
  const point = dragPoint(event);
  if (!point) return;
  dragLastPoint = point;
  refreshDropTarget(point);
}

function onDragPointerUp(event) {
  if (!dragOriginId) return;
  const point = dragPoint(event);
  if (point) {
    dragLastPoint = point;
    refreshDropTarget(point);
  }
  removeDragListeners();
}

function cancelDragWithPointer() {
  dragCancelled = true;
  dragLastOverFolder = null;
  dragLastOverBookmark = null;
  dockExternalOver.value = false;
  desktop.setDropTarget(null);
}

function onDragPointerCancel() {
  cancelDragWithPointer();
  removeDragListeners();
}

function onDragWindowBlur() {
  // 窗口失焦时鼠标抬起事件可能收不到，不把最后一次悬停当成用户确认。
  cancelDragWithPointer();
}

function onDragKeydown(event) {
  if (event.key !== 'Escape' || !dragOriginId) return;
  event.preventDefault();
  event.stopPropagation();
  cancelDragWithPointer();
  dragCancelNotice = true;
}

function addDragListeners() {
  window.addEventListener('pointermove', onDragPointerMove, true);
  window.addEventListener('pointerup', onDragPointerUp, true);
  window.addEventListener('pointercancel', onDragPointerCancel, true);
  window.addEventListener('blur', onDragWindowBlur);
  window.addEventListener('keydown', onDragKeydown, true);
}

function removeDragListeners() {
  window.removeEventListener('pointermove', onDragPointerMove, true);
  window.removeEventListener('pointerup', onDragPointerUp, true);
  window.removeEventListener('pointercancel', onDragPointerCancel, true);
  window.removeEventListener('blur', onDragWindowBlur);
  window.removeEventListener('keydown', onDragKeydown, true);
}

function handleDragStart(event) {
  const originItem = event?.item;
  const bookmarkId = originItem?.dataset?.bookmarkId != null
    ? Number(originItem.dataset.bookmarkId)
    : null;
  if (
    desktop.editMode
    && bookmarkId !== null
    && selectedIds.value.size > 1
    && selectedIds.value.has(bookmarkId)
  ) {
    startGroupDrag(bookmarkId, event);
    return;
  }
  dragOriginId = event?.item?.dataset?.widgetId || null;
  dragLastOverFolder = null;
  dragLastOverBookmark = null;
  dockExternalOver.value = false;
  dragLastPoint = dragPoint(event);
  dragNextSibling = originItem.nextSibling;
  dragCancelled = false;
  dragCancelNotice = false;
  desktop.startDrag(dragOriginId);
  const preview = document.querySelector('body > .ytab-drag-preview');
  if (preview) {
    for (const [property, value] of Object.entries(stageStyle.value)) preview.style.setProperty(property, value);
  }
  closeDesktopContextMenu();
  if (dragOriginId) addDragListeners();
}

function handleDragMove(event, pointer) {
  if (groupDrag.value) return false;
  if (dragCancelled) return false;
  const point = dragPoint(pointer || event);
  if (point) {
    dragLastPoint = point;
    refreshDropTarget(point);
  }
  const item = desktop.findItem(dragOriginId);
  if (!item || item.type !== 'bookmark') return true;
  // 悬停在可收纳目标上时保持网格静止，避免排序预览把目标卡片挤走。
  if (dragLastOverFolder || dragLastOverBookmark || dockExternalOver.value) return false;
  return true;
}

async function handleDragEnd(event) {
  if (groupDrag.value) {
    if (groupDrag.value.phase === 'dragging') finishGroupDrag();
    return;
  }
  if (!dragOriginId) return;
  // 以松手那一刻的指针位置做最终判定；离开目标后应立即取消加入。
  if (!dragCancelled) {
    const point = dragPoint(event) || dragLastPoint;
    if (point) refreshDropTarget(point);
  }
  const dragged = desktop.findItem(dragOriginId);
  const folderId = dragLastOverFolder;
  const bookmarkTargetId = dragLastOverBookmark;
  const wasCancelled = dragCancelled;
  const overDock = !wasCancelled && dockExternalOver.value;
  const externalDropIndex = dockExternalIndex.value;
  // Sortable 预览换位时只挪动拖拽节点。先将它放回 Vue 原有的片段锚点前，
  // 再由 Vue 按最终顺序更新，原位松手不触碰任何子节点。
  const { item, from, oldDraggableIndex, newDraggableIndex } = event;
  if (item.nextSibling !== dragNextSibling && dragNextSibling?.parentNode === from) {
    from.insertBefore(item, dragNextSibling);
  }
  dragNextSibling = null;
  dragOriginId = null;
  dragLastOverFolder = null;
  dragLastOverBookmark = null;
  dockExternalOver.value = false;
  dockExternalIndex.value = 0;
  dragLastPoint = null;
  dragCancelled = false;
  removeDragListeners();
  desktop.endDrag();
  if (wasCancelled) {
    if (dragCancelNotice) {
      message.info({ content: '已取消移动，卡片保持原位', key: 'desktop-drag-cancelled' });
    }
    dragCancelNotice = false;
    return;
  }
  dragCancelNotice = false;
  if (overDock && dragged?.type === 'bookmark') {
    const result = dock.pinAt(dragged.urlId, externalDropIndex);
    const bookmark = data.urls.find((entry) => Number(entry.id) === Number(dragged.urlId));
    const name = bookmark?.name || '书签';
    if (result === 'added') {
      message.success(`已把「${name}」固定到 Dock，桌面图标保持原位`);
    } else if (result === 'moved') {
      message.success(`已调整「${name}」在 Dock 中的位置`);
    } else {
      message.info({ content: `「${name}」已在 Dock 当前位置`, key: 'dock-pin-unchanged' });
    }
    return;
  }
  if (dragged?.type === 'bookmark' && folderId) {
    try {
      const folder = desktop.findItem(folderId);
      await desktop.moveBookmarkToFolder(dragged.urlId, folder.groupId);
      const bookmarkName = data.urls.find((entry) => Number(entry.id) === Number(dragged.urlId))?.name || '书签';
      message.success(`已把「${bookmarkName}」放进「${data.groupById.get(Number(folder.groupId))?.name || '文件夹'}」`);
    } catch (error) {
      message.error(error?.message || '移动书签失败');
    }
    return;
  }
  if (dragged?.type === 'bookmark' && bookmarkTargetId) {
    const target = desktop.findItem(bookmarkTargetId);
    const sourceBookmark = data.urls.find((entry) => Number(entry.id) === Number(dragged.urlId));
    const targetBookmark = target?.type === 'bookmark'
      ? data.urls.find((entry) => Number(entry.id) === Number(target.urlId))
      : null;
    if (sourceBookmark && targetBookmark && Number(sourceBookmark.id) !== Number(targetBookmark.id)) {
      openMergeFolder([targetBookmark, sourceBookmark]);
      return;
    }
  }
  if (oldDraggableIndex === newDraggableIndex) return;
  const ordered = desktop.widgetItems.slice();
  if (ordered[oldDraggableIndex] !== dragged || !ordered[newDraggableIndex]) return;
  ordered.splice(oldDraggableIndex, 1);
  ordered.splice(newDraggableIndex, 0, dragged);
  try {
    await desktop.reorder(ordered);
  } catch (error) {
    console.error('保存桌面顺序失败：', error);
  }
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function findFolderElement(widgetId) {
  for (const element of document.querySelectorAll('[data-widget-type="folder"]')) {
    if (element.dataset.widgetId === widgetId) return element;
  }
  return null;
}

function clearGroupReturnTimer() {
  if (groupReturnTimer !== null) {
    window.clearTimeout(groupReturnTimer);
    groupReturnTimer = null;
  }
}

function clearLandingFolder() {
  if (landingFolderTimer !== null) {
    window.clearTimeout(landingFolderTimer);
    landingFolderTimer = null;
  }
  landingFolder.value = null;
}

function showFolderReceived(folder, drag) {
  clearLandingFolder();
  const token = (landingFolderToken += 1);
  landingFolder.value = {
    widgetId: folder.id,
    count: drag.count,
    preview: drag.preview,
  };
  landingFolderTimer = window.setTimeout(() => {
    landingFolderTimer = null;
    if (landingFolderToken === token) landingFolder.value = null;
  }, 760);
}

function startGroupDrag(urlId, event) {
  if (groupDrag.value) return;
  const bookmarks = selectedBookmarks.value.slice();
  if (bookmarks.length < 2) return;
  const ids = bookmarks.map((bookmark) => Number(bookmark.id));
  const idSet = new Set(ids);
  const originRects = new Map();
  document.querySelectorAll('.widget-stage [data-widget-type="bookmark"]').forEach((element) => {
    const id = Number(element.dataset.bookmarkId);
    if (!idSet.has(id)) return;
    // 取可见卡片的矩形：整理模式下选中的卡片会略微缩小，飞入动画从同一视觉位置接续。
    const rect = (element.querySelector('.tile-surface') || element).getBoundingClientRect();
    originRects.set(id, {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    });
  });
  const originId = Number(urlId);
  const originRect = originRects.get(originId) || { left: 0, top: 0, width: 84, height: 84 };
  const point = dragPoint(event) || {
    x: originRect.left + originRect.width / 2,
    y: originRect.top + originRect.height / 2,
  };
  clearLandingFolder();
  clearGroupReturnTimer();
  const session = (groupDragSession += 1);
  groupDrag.value = {
    session,
    ids,
    count: ids.length,
    bookmarks,
    preview: bookmarks.slice(0, 3),
    originId,
    originRects,
    originRect,
    phase: 'dragging',
    x: point.x,
    y: point.y,
    targetFolderId: null,
  };
  // Sortable 自带的单卡片浮层要隐藏，多选时改用组浮层。
  const sortablePreview = document.querySelector('body > .ytab-drag-preview');
  if (sortablePreview) sortablePreview.style.display = 'none';
  document.body.classList.add('is-group-dragging');
  closeDesktopContextMenu();
  addGroupDragListeners();
}

function refreshGroupDropTarget(point) {
  const drag = groupDrag.value;
  if (!drag || drag.phase !== 'dragging' || !point) return null;
  let folderId = null;
  if (!dockBarRef.value?.containsPoint(point)) {
    const target = widgetUnderPoint(point);
    if (target?.type === 'folder') folderId = target.id;
  }
  if (drag.targetFolderId !== folderId) drag.targetFolderId = folderId;
  return folderId;
}

function onGroupPointerMove(event) {
  const drag = groupDrag.value;
  if (!drag || drag.phase !== 'dragging') return;
  const point = dragPoint(event);
  if (!point) return;
  drag.x = point.x;
  drag.y = point.y;
  refreshGroupDropTarget(point);
}

function onGroupPointerUp(event) {
  const drag = groupDrag.value;
  if (!drag || drag.phase !== 'dragging') return;
  const point = dragPoint(event);
  if (point) {
    drag.x = point.x;
    drag.y = point.y;
    refreshGroupDropTarget(point);
  }
  finishGroupDrag();
}

function onGroupPointerCancel() {
  cancelGroupDrag();
}

function onGroupWindowBlur() {
  cancelGroupDrag();
}

function onGroupKeydown(event) {
  if (event.key !== 'Escape' || groupDrag.value?.phase !== 'dragging') return;
  event.preventDefault();
  event.stopPropagation();
  cancelGroupDrag(true);
}

function addGroupDragListeners() {
  window.addEventListener('pointermove', onGroupPointerMove, true);
  window.addEventListener('pointerup', onGroupPointerUp, true);
  window.addEventListener('pointercancel', onGroupPointerCancel, true);
  window.addEventListener('blur', onGroupWindowBlur);
  window.addEventListener('keydown', onGroupKeydown, true);
}

function removeGroupDragListeners() {
  window.removeEventListener('pointermove', onGroupPointerMove, true);
  window.removeEventListener('pointerup', onGroupPointerUp, true);
  window.removeEventListener('pointercancel', onGroupPointerCancel, true);
  window.removeEventListener('blur', onGroupWindowBlur);
  window.removeEventListener('keydown', onGroupKeydown, true);
}

function finishGroupReturn(session) {
  if (groupDrag.value?.session === session && groupDrag.value.phase === 'returning') {
    groupDrag.value = null;
  }
}

function returnGroupDrag() {
  const drag = groupDrag.value;
  if (!drag) return;
  drag.phase = 'returning';
  drag.targetFolderId = null;
  const rect = drag.originRects.get(drag.originId) || drag.originRect;
  if (rect) {
    drag.x = rect.left + rect.width / 2;
    drag.y = rect.top + rect.height / 2;
  }
  clearGroupReturnTimer();
  const session = drag.session;
  if (prefersReducedMotion()) {
    finishGroupReturn(session);
    return;
  }
  groupReturnTimer = window.setTimeout(() => {
    groupReturnTimer = null;
    finishGroupReturn(session);
  }, 300);
}

function cancelGroupDrag(notify = false) {
  const drag = groupDrag.value;
  if (!drag || drag.phase !== 'dragging') return;
  removeGroupDragListeners();
  document.body.classList.remove('is-group-dragging');
  if (notify) {
    message.info({ content: '已取消移动，书签保持原位', key: 'desktop-drag-cancelled' });
  }
  returnGroupDrag();
}

function finishGroupDrag() {
  const drag = groupDrag.value;
  if (!drag || drag.phase !== 'dragging') return;
  removeGroupDragListeners();
  document.body.classList.remove('is-group-dragging');
  const folder = drag.targetFolderId ? desktop.findItem(drag.targetFolderId) : null;
  if (folder?.type === 'folder') {
    completeGroupDrop(drag, folder);
  } else {
    returnGroupDrag();
  }
}

async function completeGroupDrop(drag, folder) {
  const folderElement = findFolderElement(folder.id);
  const surfaceElement = folderElement?.querySelector('.widget-surface') || folderElement;
  if (!surfaceElement) {
    returnGroupDrag();
    return;
  }
  const rect = surfaceElement.getBoundingClientRect();
  drag.phase = 'landing';
  drag.targetFolderId = folder.id;
  drag.x = rect.left + rect.width / 2;
  drag.y = rect.top + rect.height / 2;
  const session = drag.session;
  const total = Math.min(drag.bookmarks.length, 16);
  const radius = Math.min(rect.width, rect.height) * 0.18;
  const flyers = [];
  for (let index = 0; index < total; index += 1) {
    const bookmark = drag.bookmarks[index];
    const source = drag.originRects.get(Number(bookmark.id));
    if (!source) continue;
    const angle = index * 2.399963229728653 + 0.6;
    const distance = radius * Math.sqrt((index + 0.5) / total);
    const targetX = rect.left + rect.width / 2 + Math.cos(angle) * distance;
    const targetY = rect.top + rect.height / 2 + Math.sin(angle) * distance;
    const scale = Math.max(0.24, Math.min(0.42, 26 / Math.max(source.width, source.height, 1)));
    flyers.push({
      key: `${session}-${bookmark.id}`,
      bookmark,
      glyphSize: Math.max(24, Math.round(Math.min(source.width, source.height))),
      style: {
        left: `${source.left}px`,
        top: `${source.top}px`,
        width: `${source.width}px`,
        height: `${source.height}px`,
      },
      dx: targetX - (source.left + source.width / 2),
      dy: targetY - (source.top + source.height / 2),
      scale,
      rotate: ((index % 5) - 2) * 7,
    });
  }
  landingFlyers.value = flyers;
  await nextTick();
  if (groupDrag.value?.session !== session) return;
  if (!prefersReducedMotion()) {
    const flyerElements = Array.from(document.querySelectorAll('.group-drop-flyers .group-drop-flyer'));
    const animations = [];
    flyers.forEach((flyer, index) => {
      const element = flyerElements[index];
      if (!element) return;
      const animation = element.animate([
        { transform: 'translate3d(0, 0, 0) scale(1) rotate(0deg)', opacity: 1 },
        {
          transform: `translate3d(${flyer.dx}px, ${flyer.dy}px, 0) scale(${flyer.scale}) rotate(${flyer.rotate}deg)`,
          opacity: 1,
          offset: 0.72,
        },
        {
          transform: `translate3d(${flyer.dx}px, ${flyer.dy}px, 0) scale(${flyer.scale}) rotate(${flyer.rotate}deg)`,
          opacity: 0,
        },
      ], {
        duration: 420,
        delay: Math.min(index, 12) * 16,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'both',
      });
      animations.push(animation);
      groupAnimations.add(animation);
      animation.finished.then(
        () => groupAnimations.delete(animation),
        () => groupAnimations.delete(animation),
      );
    });
    if (animations.length) {
      await Promise.allSettled(animations.map((animation) => animation.finished));
    }
  }
  if (groupDrag.value?.session !== session) return;
  const ids = drag.ids.slice();
  try {
    await desktop.moveBookmarksToFolder(ids, folder.groupId);
    selectedIds.value.clear();
    landingFlyers.value = [];
    groupDrag.value = null;
    if (!isUnmounted) showFolderReceived(folder, drag);
    const name = data.groupById.get(Number(folder.groupId))?.name || '文件夹';
    message.success(`已将 ${ids.length} 个书签放进「${name}」`);
  } catch (error) {
    landingFlyers.value = [];
    groupDrag.value = null;
    message.error(error?.message || '移动书签失败');
  }
}

function openMergeFolder(bookmarks) {
  if (!bookmarks.length) return;
  const names = bookmarks.map((bookmark) => bookmark.name);
  newFolderOpen.value = false;
  newFolderName.value = names.length === 2 ? Array.from(names.join(' · ')).slice(0, 40).join('') : '新建文件夹';
  mergeFolderContext.value = {
    ids: bookmarks.map((bookmark) => Number(bookmark.id)),
    summary: names.slice(0, 3).join('、') + (names.length > 3 ? '…' : ''),
  };
  mergeFolderOpen.value = true;
  nextTick(() => mergeFolderInputRef.value?.focus?.());
}

function closeMergeFolder() {
  if (mergeFolderBusy.value) return;
  mergeFolderOpen.value = false;
  mergeFolderContext.value = null;
  newFolderName.value = '';
}

async function confirmMergeFolder() {
  const context = mergeFolderContext.value;
  const name = newFolderName.value.trim();
  if (!context || !name || mergeFolderBusy.value) return;
  mergeFolderBusy.value = true;
  try {
    const ids = new Set(context.ids);
    const position = desktop.items.findIndex((item) => item.urlId === context.ids[0]);
    const order = desktop.items.slice(0, position).filter((item) => !ids.has(item.urlId)).length;
    const created = await data.updateDesktopBookmarks(context.ids, 'group', name, desktop.activeGroupIds);
    const folder = await desktop.ensureFolder(created.id);
    await desktop.syncWithData();
    const orderedIds = desktop.items.map((item) => item.id).filter((id) => id !== folder.id);
    orderedIds.splice(order, 0, folder.id);
    await desktop.reorder(orderedIds);
    selectedIds.value.clear();
    mergeFolderBusy.value = false;
    closeMergeFolder();
    message.success('已将 ' + ids.size + ' 个书签放入「' + name + '」');
  } catch (error) {
    mergeFolderBusy.value = false;
    message.error(error?.message || '新建文件夹失败');
  }
}

function onDesktopMenuKeydown(event) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const items = Array.from(desktopMenuRef.value?.querySelectorAll('button[role="menuitem"]') || []);
  if (!items.length) return;
  const current = items.indexOf(document.activeElement);
  let next = 0;
  if (event.key === 'End') next = items.length - 1;
  else if (event.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % items.length;
  else if (event.key === 'ArrowUp') next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
  items[next]?.focus({ preventScroll: true });
}

function closeDesktopContextMenu() {
  desktopMenu.value = null;
}

function openDesktopContextMenu(event) {
  if (minimal.value) return;
  const target = event.target;
  if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"], [role="menu"], .ant-modal-root')) return;
  event.preventDefault();
  const x = event.clientX;
  const y = event.clientY;
  desktopMenu.value = { left: x, top: y };
  nextTick(() => {
    const menu = desktopMenuRef.value;
    if (!menu) return;
    // 弹出过渡带 scale，getBoundingClientRect 会量到动画中的临时尺寸；
    // 用布局尺寸才能把新增菜单项后的整张菜单稳妥地限制在视口内。
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const margin = 8;
    desktopMenu.value = {
      left: Math.max(margin, Math.min(x, window.innerWidth - width - margin)),
      top: Math.max(margin, Math.min(y, window.innerHeight - height - margin)),
    };
    menu.querySelector('button[role="menuitem"]')?.focus({ preventScroll: true });
  });
}

function onDocumentPointerDown(event) {
  if (!desktopMenu.value) return;
  if (desktopMenuRef.value?.contains(event.target)) return;
  closeDesktopContextMenu();
}

function onDocumentKeydown(event) {
  if (event.key === 'Escape' && desktopMenu.value) closeDesktopContextMenu();
}

function onDesktopMenuViewportChange() {
  if (desktopMenu.value) closeDesktopContextMenu();
}

async function handleDesktopMenuAction(action) {
  closeDesktopContextMenu();
  if (action === 'add') {
    openAddBookmark();
  } else if (action === 'folder') {
    newFolderOpen.value = true;
  } else if (action === 'edit') {
    handleToggleEdit();
  } else if (action === 'appearance') {
    openSettings();
  } else if (action === 'wallpaper') {
    const chosen = await theme.randomizeWallpaper();
    if (chosen) message.success(`已换上「${chosen.name}」`);
    else if (theme.wallpaperError) message.error(theme.wallpaperError);
  } else if (action === 'reset') {
    Modal.confirm({
      title: '恢复当前桌面的默认布局？',
      content: '卡片会重新按默认顺序排列，文件夹尺寸恢复自动适配。书签和文件夹本身不会被删除。',
      okText: '恢复布局',
      cancelText: '取消',
      onOk: async () => {
        await desktop.resetLayout();
        message.success('已恢复默认桌面布局');
      },
    });
  }
}

function onGlobalKeydown(event) {
  if (event.defaultPrevented || event.isComposing) return;
  const modifier = event.ctrlKey || event.metaKey;
  if (!modifier || event.altKey || event.key.toLowerCase() !== 'k') return;
  // 有弹窗时不叠加新的弹窗；搜索已打开时也不重复触发。
  if (libraryOpen.value || searchOpen.value || settingsOpen.value || folderOpen.value || editorOpen.value || document.querySelector('.ant-modal-wrap:not([style*="display: none"])')) return;
  event.preventDefault();
  searchOpen.value = true;
}

let libraryChannel;
async function refreshCapture() {
  if (editorOpen.value || desktop.dragItemId) return;
  await Promise.all([desktop.flush(), dock.flush()]);
  await data.load();
  await desktop.init(true);
}
onMounted(() => {
  if (window.BroadcastChannel) {
    libraryChannel = new BroadcastChannel('ytab-library');
    libraryChannel.onmessage = () => refreshCapture().catch(() => message.warning('新收藏已保存，请刷新查看'));
  }
  window.addEventListener('keydown', onGlobalKeydown);
  document.addEventListener('pointerdown', onDocumentPointerDown, true);
  document.addEventListener('keydown', onDocumentKeydown);
  window.addEventListener('resize', onDesktopMenuViewportChange);
  window.addEventListener('scroll', onDesktopMenuViewportChange, true);
});
onBeforeUnmount(() => {
  libraryChannel?.close();
  isUnmounted = true;
  removeDragListeners();
  removeGroupDragListeners();
  clearGroupReturnTimer();
  clearLandingFolder();
  for (const animation of groupAnimations) animation.cancel();
  groupAnimations.clear();
  document.body.classList.remove('is-group-dragging');
  // 已经松手落在文件夹上的批次继续完成移动，其余拖拽状态随页面卸载直接收起。
  if (groupDrag.value && groupDrag.value.phase !== 'landing') groupDrag.value = null;
  window.removeEventListener('keydown', onGlobalKeydown);
  document.removeEventListener('pointerdown', onDocumentPointerDown, true);
  document.removeEventListener('keydown', onDocumentKeydown);
  window.removeEventListener('resize', onDesktopMenuViewportChange);
  window.removeEventListener('scroll', onDesktopMenuViewportChange, true);
  desktop.endDrag();
});
</script>

<style scoped>
/* ---------- 页面基底 ---------- */
.home-page {
  --side-dock-space: 108px;
  --topbar-offset: max(12px, env(safe-area-inset-top));
  --topbar-height: 48px;
  --search-sticky-top: calc(var(--topbar-offset) + var(--topbar-height) + 10px);
  --photo-scrim: linear-gradient(to bottom, rgba(255, 255, 255, 0.78), rgba(255, 255, 255, 0.54) 320px, transparent 600px);
  position: relative;
  min-height: 100vh;
  /* 只裁剪横向溢出，让吸顶元素始终跟随窗口滚动。 */
  overflow-x: clip;
  color: var(--text);
  background-color: var(--bg);
  background-image:
    radial-gradient(1000px 480px at 8% -12%, rgba(var(--accent-rgb), 0.09), transparent 68%),
    radial-gradient(900px 500px at 100% 0%, rgba(175, 82, 222, 0.05), transparent 72%);
  transition: background-color 0.3s ease, color 0.3s ease;
}

:global(html.dark .home-page) {
  background-color: var(--bg);
  background-image:
    radial-gradient(1000px 480px at 8% -12%, rgba(var(--accent-rgb), 0.13), transparent 68%),
    radial-gradient(900px 500px at 100% 0%, rgba(175, 82, 222, 0.07), transparent 72%);
}

.home-page.has-photo {
  background-color: #dfe3ea;
  background-image: none;
}

:global(html.dark .home-page.has-photo) {
  background-color: #111113;
  background-image: none;
}

.wallpaper-layer {
  position: fixed;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
  background: var(--photo-scrim);
}

.wallpaper-layer::after {
  position: absolute;
  inset: 0;
  background: var(--photo-scrim);
  content: '';
}

:global(html.dark .home-page.has-photo) {
  --photo-scrim: rgba(22, 22, 23, 0.52);
}

.wallpaper-image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  user-select: none;
  -webkit-user-drag: none;
}

.home-page.settings-open {
  padding-right: 0;
}

/* 左右侧 Dock 为桌面内容让出边缘空间（容纳基础尺寸与悬停放大后的内伸图标）。 */
.home-page.has-dock-left {
  padding-left: var(--side-dock-space);
}

.home-page.has-dock-right:not(.settings-open) {
  padding-right: var(--side-dock-space);
}

@media (max-width: 840px) {
  .home-page.settings-open {
    padding-right: 0;
    min-height: 0;
  }

  /* 侧边 Dock 垂直居中，窄屏顶栏可使用完整宽度。 */
  .home-page {
    --side-dock-space: 88px;
  }

  .has-dock-left .topbar {
    margin-left: calc(-1 * var(--side-dock-space));
  }

  .has-dock-right:not(.settings-open) .topbar {
    margin-right: calc(-1 * var(--side-dock-space));
  }

  .settings-open .page-shell {
    height: calc(100dvh - var(--settings-height) - 20px);
    min-height: 0;
    overflow-y: auto;
  }

  .settings-open .hero {
    padding-top: 8px;
  }

  .settings-open :deep(:is(.hero-search, .section-heading, .selection-bar)) {
    display: none;
  }
}

.page-shell {
  position: relative;
  container: desktop-shell / inline-size;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1280px;
  min-height: 100vh;
  min-height: 100dvh;
  margin: 0 auto;
  padding: 0 clamp(24px, 5.5vw, 76px);
}

/* ---------- 顶栏 ---------- */
.topbar {
  position: sticky;
  top: var(--topbar-offset);
  z-index: 80;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  min-height: var(--topbar-height);
  margin-top: var(--topbar-offset);
  pointer-events: none;
}

.brand {
  position: absolute;
  left: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
}

.brand-mark {
  display: block;
  width: 36px;
  height: 36px;
  object-fit: contain;
  user-select: none;
  -webkit-user-drag: none;
}

.has-photo .page-footer {
  border: 1px solid var(--border);
  border-radius: var(--radius-panel);
  background: var(--panel-glass);
  box-shadow: var(--shadow-sm);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  corner-shape: var(--ui-corner-shape);
}

/* Interface chrome uses its own adaptive glass backing; wallpaper text effects stay on the hero. */
.home-page :deep(.glass-copy) {
  font-family: var(--font-desktop);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

.top-actions {
  position: absolute;
  top: 50%;
  right: 0;
  pointer-events: auto;
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-solid) 62%, transparent);
  box-shadow: var(--shadow-sm);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  transform: translateY(-50%);
}

.icon-button {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: var(--text-soft);
  background: transparent;
  font-size: 17px;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease, transform 0.16s ease;
}

.library-button { position: relative; }
.library-button > span:not(.anticon) {
  position: absolute; top: -5px; right: -2px; padding-inline: 4px;
  min-width: 17px; border-radius: 999px; font: 600 11px/17px system-ui;
  color: white; background: #075cbd; font-variant-numeric: tabular-nums;
}

.icon-button:hover {
  color: var(--text);
  background: var(--soft-fill-hover);
}

.icon-button:active {
  transform: scale(0.94);
}

.theme-button :deep(svg) {
  width: 18px;
  height: 18px;
}

/* ---------- 开场与标题 ---------- */
.desktop-main {
  flex: 1;
  width: 100%;
}

.hero {
  display: grid;
  justify-items: center;
  padding-top: clamp(20px, 5vh, 64px);
  margin-bottom: 24px;
}

.page-shell .hero-search {
  position: sticky;
  top: var(--search-sticky-top);
  z-index: 81;
  margin: 0 auto clamp(24px, 4vh, 42px);
}

.desktop-main :deep(:is(.desktop-grid, .top-sites, .desktop-nav, .section-heading) :focus) {
  scroll-margin-top: calc(var(--search-sticky-top) + 68px);
}

/* 宽屏时让搜索框和桌面内容贴近顶栏。 */
@container desktop-shell (min-width: 1030px) {
  .hero-search,
  .desktop-main {
    --search-sticky-top: calc(var(--topbar-offset) - 4px);
  }
}

.widget-section {
  width: 100%;
}

.desktop-main :deep(.section-heading) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 24px;
  margin-bottom: 26px;
}

.desktop-main :deep(.heading-main) {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 12px;
  min-width: 0;
}

.has-photo .desktop-main :deep(.heading-main) {
  padding: 8px 14px;
  border-radius: var(--radius-control);
  background: var(--panel-glass);
}

.desktop-main :deep(.heading-caption) {
  color: var(--text-soft);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.5;
  letter-spacing: 0.005em;
  font-variant-numeric: tabular-nums;
}

.desktop-main :deep(.heading-actions) {
  display: flex;
  align-items: center;
  flex: 0 0 auto;
  flex-wrap: wrap;
  max-width: 100%;
  gap: 8px;
}

.desktop-main :deep(.manage-button) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--text-soft);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  backdrop-filter: var(--glass-blur-light);
  -webkit-backdrop-filter: var(--glass-blur-light);
  font-size: 13px;
  font-weight: 540;
  cursor: pointer;
  transition: color 0.16s ease, background-color 0.16s ease, border-color 0.16s ease, transform 0.16s ease;
}

.desktop-main :deep(.manage-button:hover) {
  color: var(--text);
  background: var(--surface-hover);
  border-color: var(--border-strong);
}

.desktop-main :deep(.manage-button:active) {
  transform: scale(0.97);
}

.desktop-main :deep(.manage-button.is-active) {
  border-color: transparent;
  color: #fff;
  background: var(--accent);
}

:global(.folder-create-popover .ant-popover-inner) {
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-modal);
  background: var(--menu-glass);
  box-shadow: var(--shadow-md);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
}

:global(.folder-create-popover .ant-popover-arrow::before) {
  background: var(--modal-bg);
}

.folder-create {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
}

.folder-create .folder-create-input {
  width: 188px;
  border-radius: var(--radius-control);
}

.folder-create-submit {
  flex: 0 0 auto;
  align-self: stretch;
  padding: 0 14px;
  border: 0;
  border-radius: var(--radius-control);
  color: #fff;
  background: var(--accent);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.16s ease;
}

.folder-create-submit:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.folder-create-submit:not(:disabled):hover {
  background: color-mix(in srgb, var(--accent) 90%, #000);
}

/* ---------- 动态网格舞台 ---------- */
.selection-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin: -10px 0 24px;
  padding: 8px 12px;
  background: var(--surface-solid);
  border-radius: var(--radius-panel);
  box-shadow: var(--shadow-sm);
  font-size: 14px;
}

.selection-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 12px;
  min-width: 0;
  margin-right: auto;
}

.selection-summary > [role='status'] {
  color: var(--text);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.selection-drag-tip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding: 4px 9px 4px 7px;
  border-radius: var(--radius-chip);
  color: color-mix(in srgb, var(--accent) 72%, var(--text));
  background: rgba(var(--accent-rgb), 0.09);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.45;
  animation: selection-tip-in 0.24s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.selection-drag-tip > .anticon {
  flex: 0 0 auto;
  font-size: 14px;
}

.selection-bar button {
  min-height: 40px;
  padding-inline: 10px;
}

.selection-bar .delete-selection {
  color: var(--danger);
}

.selection-bar button:disabled {
  opacity: 0.45;
  cursor: default;
}

.widget-stage-wrap {
  position: relative;
}

.widget-stage-wrap.is-arranging :deep(.add-tile-item),
.widget-stage-wrap.is-arranging-group :deep(.add-tile-item) {
  /* 保留末行高度，避免拖动时滚动位置被浏览器向上夹紧。 */
  visibility: hidden;
}

.widget-stage-wrap.is-group-busy .widget-stage {
  pointer-events: none;
}

.desktop-main :deep(.desktop-grid) {
  position: relative;
  display: grid;
  grid-template-columns: repeat(auto-fill, var(--grid-short));
  grid-auto-rows: var(--grid-short);
  grid-auto-flow: row dense;
  column-gap: var(--grid-outer);
  row-gap: var(--grid-outer);
  align-items: start;
  justify-content: start;
  width: 100%;
  margin: 0;
  padding: 2px 0 10px;
  list-style: none;
}

.widget-stage > :deep([data-entered]) {
  animation-name: none;
}

.widget-stage :deep(.widget-ghost) {
  opacity: 0.32;
}

.widget-stage :deep(.widget-ghost .widget-surface),
.widget-stage :deep(.widget-ghost .tile-surface) {
  background: rgba(var(--accent-rgb), 0.1);
  box-shadow: inset 0 0 0 1.5px var(--accent);
  backdrop-filter: none;
}

.widget-stage :deep(.widget-ghost .slot) {
  visibility: hidden;
}

.widget-stage :deep(.widget-chosen) {
  z-index: 8;
  cursor: grabbing;
}

.widget-stage :deep(.widget-chosen .widget-surface),
.widget-stage :deep(.widget-chosen .tile-surface) {
  box-shadow: 0 16px 36px rgba(0, 0, 0, 0.18), 0 0 0 2px var(--accent);
}

/* ---------- 多选集体拖拽 ---------- */
:global(body.is-group-dragging) {
  cursor: grabbing;
  user-select: none;
  -webkit-user-select: none;
}

:global(body.is-group-dragging *) {
  cursor: grabbing !important;
}

.widget-stage.is-group-dragging :deep(.tile-item.is-group-source),
.widget-stage.is-group-dragging :deep(.tile-item.is-group-source.widget-ghost) {
  opacity: 1 !important;
}

.widget-stage.is-group-dragging :deep(.tile-item.is-group-source .tile-surface) {
  outline: 1.5px dashed rgba(var(--accent-rgb), 0.58) !important;
  outline-offset: -1.5px !important;
  background: rgba(var(--accent-rgb), 0.075) !important;
  box-shadow: inset 0 0 0 1px rgba(var(--accent-rgb), 0.06) !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  transform: scale(0.96) !important;
  transition:
    transform 0.2s cubic-bezier(0.22, 1, 0.36, 1),
    background-color 0.18s ease,
    box-shadow 0.18s ease,
    outline-color 0.18s ease;
}

.widget-stage.is-group-dragging :deep(.tile-item.is-group-source .tile-surface::after) {
  opacity: 0;
}

.widget-stage.is-group-dragging :deep(.tile-item.is-group-source .tile-link .bookmark-glyph) {
  opacity: 0;
}

.widget-stage.is-group-dragging :deep(.tile-item.is-group-source .tile-drag-handle),
.widget-stage.is-group-dragging :deep(.tile-item.is-group-source .tile-menu-button) {
  opacity: 0 !important;
  pointer-events: none !important;
}

.widget-stage.is-group-dragging :deep(.tile-item.is-group-source .tile-name) {
  opacity: 0.42;
}

.group-drag-preview {
  position: fixed;
  z-index: 1300;
  display: flex;
  align-items: center;
  gap: 9px;
  max-width: min(340px, calc(100vw - 24px));
  padding: 8px 10px 8px 8px;
  border: 1px solid rgba(var(--accent-rgb), 0.22);
  border-radius: 19px;
  color: var(--text);
  background: color-mix(in srgb, var(--surface-solid) 92%, transparent);
  box-shadow:
    0 18px 46px rgba(0, 0, 0, 0.2),
    0 3px 10px rgba(0, 0, 0, 0.07),
    inset 0 1px 0 rgba(255, 255, 255, 0.24);
  backdrop-filter: blur(22px) saturate(160%);
  -webkit-backdrop-filter: blur(22px) saturate(160%);
  font-family: var(--font-system);
  pointer-events: none;
  user-select: none;
  transform: translate(-50%, -50%) rotate(-1.2deg) scale(1);
  translate: 0 0;
  transform-origin: center;
  will-change: left, top, transform;
  corner-shape: var(--ui-corner-shape);
}

.group-drag-preview.is-dragging {
  animation: group-drag-lift 0.2s cubic-bezier(0.22, 1, 0.36, 1);
  transition:
    transform 0.18s cubic-bezier(0.22, 1, 0.36, 1),
    background-color 0.18s ease,
    border-color 0.18s ease,
    box-shadow 0.18s ease,
    color 0.18s ease,
    translate 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}

.group-drag-preview.is-over-folder {
  border-color: rgba(255, 255, 255, 0.14);
  color: #fff;
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--accent) 46%, #06152e),
    color-mix(in srgb, var(--accent) 28%, #04101f)
  );
  box-shadow:
    0 20px 50px rgba(var(--accent-rgb), 0.3),
    0 6px 18px rgba(3, 12, 28, 0.28),
    inset 0 1px 0 rgba(255, 255, 255, 0.22);
  transform: translate(-50%, -50%) rotate(0deg) scale(1.06);
  /* 悬停文件夹时上提浮层，露出文件夹里的“放入 N 个”提示，避免浮层盖住落点反馈 */
  translate: 0 -64px;
}

.group-drag-stack {
  display: flex;
  align-items: center;
  flex: 0 0 auto;
}

.group-drag-glyph {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  margin-left: -10px;
  overflow: hidden;
  border-radius: 10px;
  background: var(--surface-solid);
  box-shadow:
    0 3px 9px rgba(0, 0, 0, 0.18),
    0 0 0 2px color-mix(in srgb, var(--surface-solid) 92%, transparent);
  transform: rotate(calc((var(--glyph-index, 0) - 1) * 6deg));
  transform-origin: 50% 85%;
  transition: background-color 0.18s ease, box-shadow 0.18s ease;
  corner-shape: var(--ui-corner-shape);
}

.group-drag-glyph:first-child {
  margin-left: 0;
}

.group-drag-preview.is-over-folder .group-drag-glyph {
  background: #fff;
  box-shadow:
    0 3px 9px rgba(0, 0, 0, 0.22),
    0 0 0 2px rgba(255, 255, 255, 0.26);
}

.group-drag-copy {
  display: flex;
  flex: 0 1 auto;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  max-width: 196px;
}

.group-drag-copy strong {
  overflow: hidden;
  color: inherit;
  font-size: 13px;
  font-weight: 650;
  line-height: 1.3;
  letter-spacing: 0.005em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.group-drag-copy > span {
  overflow: hidden;
  color: var(--muted);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 0.18s ease;
}

.group-drag-preview.is-over-folder .group-drag-copy > span {
  color: rgba(255, 255, 255, 0.88);
}

.group-drag-count {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  min-width: 26px;
  height: 26px;
  margin-left: 1px;
  padding: 0 7px;
  border-radius: 999px;
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.12);
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  transition: color 0.18s ease, background-color 0.18s ease;
}

.group-drag-preview.is-over-folder .group-drag-count {
  color: color-mix(in srgb, var(--accent) 30%, #06152e);
  background: #fff;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.18);
  animation: group-drag-count-bump 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}

.group-drag-preview.is-landing {
  opacity: 0;
  transform: translate(-50%, -50%) scale(0.68) rotate(0deg);
  translate: 0 0;
  transition:
    left 0.2s cubic-bezier(0.3, 0.8, 0.2, 1),
    top 0.2s cubic-bezier(0.3, 0.8, 0.2, 1),
    transform 0.2s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.16s ease,
    translate 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}

.group-drag-preview.is-returning {
  opacity: 0;
  transform: translate(-50%, -50%) scale(0.82) rotate(0deg);
  translate: 0 0;
  transition:
    left 0.3s cubic-bezier(0.22, 1, 0.36, 1),
    top 0.3s cubic-bezier(0.22, 1, 0.36, 1),
    transform 0.3s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.2s ease 0.08s,
    translate 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}

.group-drop-flyers {
  position: fixed;
  inset: 0;
  z-index: 1290;
  pointer-events: none;
}

.group-drop-flyer {
  position: fixed;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: var(--radius-widget);
  background: var(--surface-solid);
  box-shadow:
    0 10px 24px rgba(0, 0, 0, 0.16),
    inset 0 0 0 1.5px rgba(var(--accent-rgb), 0.52);
  font-family: var(--font-system);
  will-change: transform, opacity;
  transform-origin: center;
  corner-shape: var(--ui-corner-shape);
}

.group-drop-flyer::after {
  position: absolute;
  right: 5px;
  bottom: 5px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 2px solid var(--surface-solid);
  border-radius: 50%;
  color: #fff;
  background: var(--accent);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
  content: '✓';
  font: 700 14px/1 var(--font-system);
}

.group-drop-flyer :deep(.bookmark-glyph) {
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.08));
}

@keyframes selection-tip-in {
  from {
    opacity: 0;
    transform: translateY(3px) scale(0.97);
  }
}

@keyframes group-drag-lift {
  0% {
    opacity: 0;
    transform: translate(-50%, -50%) scale(0.82) rotate(-2deg);
  }

  60% {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1.035) rotate(-1.2deg);
  }

  100% {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1) rotate(-1.2deg);
  }
}

@keyframes group-drag-count-bump {
  0% {
    transform: scale(0.8);
  }

  55% {
    transform: scale(1.16);
  }

  100% {
    transform: scale(1);
  }
}

/* ---------- 空桌面 ---------- */
.empty-desktop {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  max-width: 620px;
  margin: 0 auto;
  padding: 28px 16px;
  border-radius: var(--radius-panel);
  text-align: center;
  animation: empty-in 0.42s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.has-photo .empty-desktop {
  background: var(--modal-bg);
}

.empty-visual {
  position: relative;
  width: 122px;
  height: 104px;
  margin: -8px 0 10px;
  transform: scale(0.78);
}

.empty-visual::before {
  content: '';
  position: absolute;
  inset: -24px -28px;
  z-index: -1;
  border-radius: 50%;
  background: radial-gradient(closest-side, rgba(var(--accent-rgb), 0.16), transparent);
  filter: blur(6px);
  pointer-events: none;
}

.empty-tile {
  position: absolute;
  display: block;
  width: 46px;
  height: 46px;
  border-radius: var(--radius-control);
  background: linear-gradient(145deg, rgba(var(--accent-rgb), 0.13), rgba(var(--accent-rgb), 0.055));
  box-shadow:
    inset 0 0 0 1px rgba(var(--accent-rgb), 0.07),
    inset 0 1px 0 rgba(255, 255, 255, 0.22),
    0 2px 5px rgba(0, 0, 0, 0.035);
  corner-shape: var(--ui-corner-shape);
}

.et-1 { top: 0; left: 0; }
.et-2 { top: 4px; right: 0; opacity: 0.72; }
.et-3 { bottom: 0; left: 8px; opacity: 0.5; }

.empty-glyph {
  position: absolute;
  right: 0;
  bottom: 0;
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: var(--radius-control);
  color: #fff;
  background: linear-gradient(
    145deg,
    color-mix(in srgb, var(--accent) 82%, #fff) 0%,
    var(--accent) 48%,
    color-mix(in srgb, var(--accent) 86%, #000) 100%
  );
  box-shadow:
    0 10px 24px rgba(var(--accent-rgb), 0.28),
    inset 0 1px 0 rgba(255, 255, 255, 0.3),
    inset 0 -1px 0 rgba(0, 0, 0, 0.08);
  corner-shape: var(--ui-corner-shape);
  font-size: 23px;
}

.empty-desktop h2 {
  margin: 0;
  color: var(--text);
  font-size: clamp(22px, 2vw, 25px);
  font-weight: 680;
  line-height: 1.28;
  letter-spacing: -0.035em;
  text-wrap: balance;
}

.empty-copy {
  max-width: 360px;
  margin: 10px 0 0;
  color: var(--text-soft);
  font-size: 14px;
  line-height: 1.6;
  letter-spacing: -0.005em;
  text-wrap: balance;
  word-break: keep-all;
  overflow-wrap: anywhere;
}

.empty-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 26px;
}

.empty-actions .primary-button,
.empty-actions .secondary-button {
  height: 40px;
  padding: 0 20px;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.005em;
}

.empty-actions .primary-button {
  box-shadow: 0 2px 6px rgba(var(--accent-rgb), 0.16);
  transition: background-color 0.16s ease, box-shadow 0.2s ease, transform 0.16s ease;
}

.empty-actions .primary-button:hover {
  transform: translateY(-1px);
  box-shadow:
    0 8px 22px rgba(var(--accent-rgb), 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.18);
}

.empty-actions .primary-button:active,
.empty-actions .secondary-button:active {
  transform: scale(0.97);
}

@keyframes empty-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.985);
  }
}

.primary-button,
.secondary-button,
.quiet-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 36px;
  padding: 0 16px;
  border: 1px solid transparent;
  border-radius: 999px;
  font-size: 13.5px;
  font-weight: 550;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease, transform 0.16s ease;
}

.primary-button {
  color: #fff;
  background: var(--accent);
}

.primary-button:hover {
  background: color-mix(in srgb, var(--accent) 90%, #000);
}

.secondary-button {
  border-color: var(--border);
  color: var(--text);
  background: var(--surface-solid);
}

.secondary-button:hover {
  background: var(--surface-hover);
}

.quiet-button {
  color: var(--accent);
  background: transparent;
}

.quiet-button:hover {
  background: rgba(var(--accent-rgb), 0.09);
}

.primary-button:focus-visible,
.secondary-button:focus-visible,
.quiet-button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

/* ---------- 隐藏区 ---------- */
.hidden-tray {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 18px;
  margin-top: 24px;
  padding: 13px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  background: color-mix(in srgb, var(--surface) 70%, transparent);
  backdrop-filter: var(--glass-blur-light);
  -webkit-backdrop-filter: var(--glass-blur-light);
}

.hidden-tray-label {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--muted);
  font-size: 13px;
  white-space: nowrap;
}

.hidden-tray-label small {
  display: inline-grid;
  place-items: center;
  min-width: 19px;
  height: 19px;
  padding: 0 5px;
  border-radius: 99px;
  background: var(--soft-fill-hover);
  color: var(--muted);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.hidden-list {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.hidden-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px 0 6px;
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--text-soft);
  background: var(--surface);
  font-size: 13px;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}

.hidden-chip:hover {
  border-color: var(--border-strong);
  color: var(--text);
  background: var(--surface-hover);
}

.hidden-chip-plus {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.1);
  font-size: 10px;
}

.hidden-chip-name {
  overflow: hidden;
  max-width: 140px;
  font-weight: 520;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hidden-chip small {
  flex: 0 0 auto;
  color: var(--faint);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

/* ---------- 页脚 ---------- */
.page-footer {
  align-self: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  max-width: min(100%, 42rem);
  margin: 28px 0 max(24px, env(safe-area-inset-bottom));
  text-align: center;
}

/* 空桌面自带底部留白，书签网格则需要给卡片名称留出空间。 */
.desktop-main:has(.empty-desktop) + .page-footer {
  margin-top: 8px;
}

.has-dock-bottom .page-footer {
  /* 使用 Dock 实际图标尺寸，窄屏自动缩小时仍保持 16px 间距。 */
  margin-bottom: calc(var(--dock-bottom) + 2 * var(--dock-padding) + var(--dock-size) + 16px);
}

.has-photo .page-footer {
  padding: 8px clamp(8px, 2vw, 16px);
}

.footer-copy {
  margin: 0;
  overflow-wrap: anywhere;
  text-wrap: balance;
  color: var(--text-soft);
  font-size: 0.8125rem;
  font-weight: 500;
  line-height: 1.55;
  letter-spacing: 0.01em;
}

.photo-credit {
  color: var(--text-soft);
  font-size: 0.75rem;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.photo-credit a {
  color: inherit;
  text-underline-offset: 2px;
}

.footer-meta {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  color: var(--faint);
  font-size: 0.75rem;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}

.footer-product-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 32px;
  padding: 3px 10px;
  border: 1px solid rgba(var(--accent-rgb), 0.22);
  border-radius: 999px;
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
  font-weight: 600;
  text-decoration: none;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}

.footer-product-link :deep(.anticon) {
  font-size: 13px;
}

.footer-product-link:hover {
  border-color: rgba(var(--accent-rgb), 0.38);
  color: color-mix(in srgb, var(--accent) 82%, #000);
  background: rgba(var(--accent-rgb), 0.14);
}

.footer-product-link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.has-photo .footer-meta {
  color: var(--muted);
}

.has-photo .kbd {
  color: var(--text-soft);
}

.footer-shortcut {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.footer-shortcut > span {
  margin-left: 3px;
}

.kbd {
  display: inline-grid;
  place-items: center;
  min-width: 1.25rem;
  min-height: 1.25rem;
  padding: 0 5px;
  border: 1px solid var(--border);
  border-radius: 5px;
  color: var(--muted);
  background: var(--soft-fill);
  font-family: var(--font-system);
  font-size: 0.6875rem;
  font-weight: 600;
  line-height: 1;
}

.footer-sep {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.6;
}

/* ---------- 桌面右键菜单 ---------- */
.desktop-context-menu {
  position: fixed;
  z-index: 90;
  width: 236px;
  max-width: calc(100vw - 16px);
  max-height: calc(100vh - 16px);
  padding: 6px;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-menu);
  color: var(--text);
  background: var(--menu-glass);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.18), 0 2px 6px rgba(0, 0, 0, 0.08);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  corner-shape: var(--ui-corner-shape);
  transform-origin: top left;
}

.desktop-menu-caption {
  padding: 7px 10px 4px;
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 600;
}

.desktop-menu-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-menu-item);
  color: var(--text);
  background: transparent;
  font-size: 13.5px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.desktop-menu-item :deep(.anticon) {
  flex: 0 0 auto;
  width: 16px;
  color: var(--muted);
  font-size: 15px;
}

.desktop-menu-item:hover,
.desktop-menu-item:focus-visible {
  color: var(--text);
  background: var(--soft-fill-hover);
  outline: none;
}

.desktop-menu-item:hover :deep(.anticon),
.desktop-menu-item:focus-visible :deep(.anticon) {
  color: var(--text);
}

.desktop-menu-item.is-danger {
  color: var(--danger);
}

.desktop-menu-item.is-danger:hover,
.desktop-menu-item.is-danger:focus-visible {
  color: var(--danger);
  background: rgba(255, 59, 48, 0.1);
}

.desktop-menu-item.is-danger :deep(.anticon) {
  color: var(--danger);
}

.desktop-menu-divider {
  height: 1px;
  margin: 6px 8px;
  background: var(--border);
}

.desktop-menu-pop-enter-active,
.desktop-menu-pop-leave-active {
  transition: opacity 0.16s ease, transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.desktop-menu-pop-enter-from,
.desktop-menu-pop-leave-to {
  opacity: 0;
  transform: scale(0.96) translateY(-3px);
}

/* ---------- 响应式 ---------- */
@media (max-width: 820px) {
  .page-shell {
    padding-inline: clamp(18px, 5vw, 36px);
  }

  .hero {
    padding-top: 28px;
  }
}

@media (max-width: 640px) {
  .home-page {
    --topbar-height: 54px;
  }

  .topbar {
    gap: 8px;
  }

  .icon-button {
    width: 44px;
    height: 44px;
  }

  .desktop-main :deep(.manage-button) {
    height: 44px;
  }

  .desktop-main :deep(.section-heading) {
    align-items: flex-start;
    flex-direction: column;
    gap: 14px;
  }
}

@media (max-width: 520px) {
  .page-shell {
    padding-inline: 16px;
  }

  .desktop-main :deep(.heading-caption) {
    width: 100%;
  }

  .empty-desktop {
    padding: 16px 8px 24px;
  }

  .empty-actions {
    gap: 8px;
    margin-top: 22px;
  }

  .empty-actions .primary-button,
  .empty-actions .secondary-button {
    height: 44px;
    padding: 0 12px;
  }
}

/* 纵向空间不足时，优先收紧空桌面的装饰间距，保留操作按钮和页脚。 */
@media (max-height: 910px) {
  .empty-desktop {
    padding-block: 10px;
  }

  .empty-actions {
    margin-top: 16px;
  }
}

@media (max-height: 850px) {
  .page-shell:has(.empty-desktop) .hero,
  .has-dock-bottom .hero {
    padding-top: 10px;
  }

  .has-dock-bottom .hero-search {
    margin-bottom: 20px;
  }

  .has-dock-bottom .empty-visual {
    margin-block: -16px -2px;
    transform: scale(0.6);
  }
}

@media (max-height: 760px) {
  .has-dock-bottom .empty-visual {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .icon-button,
  .desktop-main :deep(.manage-button),
  .hidden-chip,
  .footer-product-link,
  .primary-button,
  .secondary-button,
  .quiet-button {
    transition: none;
  }

  .empty-desktop {
    animation: none;
  }

  .selection-drag-tip,
  .group-drag-preview,
  .group-drag-preview.is-over-folder .group-drag-count {
    animation: none;
  }

  .group-drag-preview,
  .group-drop-flyer {
    transition: none !important;
  }

  .group-drop-flyers {
    display: none;
  }

  .widget-stage.is-group-dragging :deep(.tile-item.is-group-source .tile-surface) {
    transition: none;
  }
}

.merge-folder-form {
  padding-top: 4px;
}

.merge-folder-preview {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 18px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  background: var(--soft-fill);
  corner-shape: var(--ui-corner-shape);
}

.merge-folder-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 42px;
  height: 42px;
  border-radius: var(--radius-control);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.12);
  font-size: 20px;
}

.merge-folder-copy {
  min-width: 0;
}

.merge-folder-copy strong {
  display: block;
  color: var(--text);
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.45;
}

.merge-folder-copy p {
  margin: 2px 0 0;
  overflow: hidden;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.merge-folder-copy p span {
  margin: 0 3px;
  color: var(--accent);
  font-weight: 600;
}

.merge-folder-label {
  display: block;
  margin: 0 0 6px 2px;
  color: var(--text-soft);
  font-size: 12px;
  font-weight: 550;
}

.merge-folder-tip {
  margin: 9px 2px 18px;
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.6;
}

.merge-folder-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.merge-folder-cancel,
.merge-folder-confirm {
  height: 36px;
  padding: 0 17px;
  border-radius: var(--radius-control);
  font-family: inherit;
  font-size: 13px;
  font-weight: 550;
  cursor: pointer;
  transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), filter 0.18s ease, background-color 0.18s ease;
}

.merge-folder-cancel {
  border: 1px solid var(--border);
  color: var(--text);
  background: var(--soft-fill);
}

.merge-folder-confirm {
  border: 0;
  color: #fff;
  background: var(--accent);
  box-shadow: 0 2px 8px rgba(var(--accent-rgb), 0.24);
}

.merge-folder-cancel:hover {
  background: var(--soft-fill-hover);
}

.merge-folder-confirm:hover {
  filter: brightness(1.06);
}

.merge-folder-cancel:active,
.merge-folder-confirm:active {
  transform: scale(0.97);
}

.merge-folder-confirm:disabled,
.merge-folder-cancel:disabled {
  cursor: default;
  filter: none;
  opacity: 0.48;
}

.home-page.is-minimal .page-shell { min-height: 100dvh; }
.home-page.is-minimal .topbar { justify-content: flex-end; }
.home-page.is-minimal .hero { margin-block: auto 24px; padding-top: 0; }
.home-page.is-minimal .hero-search {
  position: relative;
  top: auto;
  margin-bottom: auto;
  padding-bottom: clamp(36px, 16vh, 170px);
}
.home-page.is-minimal .page-footer { margin: 20px auto; }
@media (max-width: 520px) {
  .topbar { gap: 6px; }
  .minimal-toggle { width: 36px; }
}
</style>
