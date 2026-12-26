<template>
  <a-modal
    v-model:open="visible"
    width="var(--settings-width)"
    :style="modalStyle"
    :class="{ 'is-dragging': Boolean(dragState) }"
    :mask="false"
    :footer="null"
    wrap-class-name="ytab-modal settings-modal"
    @cancel="handleClose"
  >
    <template #title>
      <div
        class="modal-heading settings-modal-drag-handle"
        @pointerdown="startModalDrag"
        @pointermove="moveModalDrag"
        @pointerup="endModalDrag"
        @pointercancel="endModalDrag"
      >
        <span class="modal-heading-icon"><SettingOutlined /></span>
        <span class="modal-heading-title">设置</span>
      </div>
    </template>

    <div class="settings-shell">
      <nav class="settings-nav" aria-label="设置分区">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          type="button"
          class="settings-nav-item"
          :class="{ 'is-active': activeTab === tab.key }"
          :aria-current="activeTab === tab.key ? 'page' : undefined"
          @click="activeTab = tab.key"
        >
          <span class="settings-nav-icon"><component :is="tab.icon" /></span>
          <span class="settings-nav-copy">
            <strong>{{ tab.label }}</strong>
            <small>{{ tab.hint }}</small>
          </span>
          <span class="settings-nav-arrow" aria-hidden="true">›</span>
        </button>
      </nav>

      <div class="settings-content">
        <!-- 外观与网格 -->
        <section v-show="activeTab === 'appearance'" class="settings-panel">
          <div class="panel-heading">
            <h3>外观与网格</h3>
            <button type="button" class="panel-reset-button" @click="handleResetAppearance">
              <ReloadOutlined /> 恢复默认外观
            </button>
          </div>

          <div class="pref-block">
            <div class="pref-label">
              <strong>颜色模式</strong>
            </div>
            <div class="mode-grid color-mode-grid">
              <button
                v-for="item in modeOptions"
                :key="item.value"
                type="button"
                class="mode-option"
                :class="{ 'is-active': theme.mode === item.value }"
                @click="theme.setMode(item.value)"
              >
                <span class="mode-swatch" :class="`mode-swatch-${item.value}`"><ThemeIcon :name="item.icon" /></span>
                <strong class="mode-copy">{{ item.label }}</strong>
                <CheckOutlined v-if="theme.mode === item.value" class="mode-check" />
              </button>
            </div>
          </div>

          <div class="pref-block">
            <div class="pref-label">
              <strong>强调色</strong>
              <span>手动选择颜色将关闭壁纸取色。</span>
            </div>
            <div class="switch-row">
              <div class="switch-copy">
                <strong>跟随壁纸取色</strong>
                <small v-if="theme.autoAccent && theme.accentFailed">无法读取壁纸颜色，暂用手动强调色。</small>
                <small v-else>切换壁纸时自动更新，纯色背景使用手动强调色。</small>
              </div>
              <a-switch aria-label="跟随壁纸取色" :checked="theme.autoAccent" @change="theme.setAutoAccent" />
            </div>
            <div class="accent-row">
              <button
                v-for="color in accentPresets"
                :key="color"
                type="button"
                class="accent-swatch"
                :class="{ 'is-active': theme.accent === color }"
                :style="{ '--swatch-color': color }"
                :title="color"
                :aria-label="`强调色 ${color}`"
                @click="theme.setAccent(color)"
              >
                <CheckOutlined v-if="theme.accent === color" />
              </button>
              <label class="accent-custom">
                <input
                  class="accent-color-input"
                  type="color"
                  :value="theme.accent"
                  aria-label="选择自定义强调色"
                  @input="onAccentInput"
                />
                <span><BgColorsOutlined /> 自定义</span>
              </label>
              <span class="accent-value">{{ theme.accent.toUpperCase() }}</span>
            </div>
          </div>

          <div class="appearance-fields">
            <div class="appearance-field">
              <label class="modal-field-label" for="settings-title">
                <span>桌面标题</span>
                <span class="modal-field-hint">留空隐藏桌面标题</span>
              </label>
              <a-input id="settings-title" v-model:value="titleProxy" :maxlength="40" allow-clear placeholder="不显示标题" />
            </div>
            <div class="appearance-field">
              <label class="modal-field-label" for="settings-footer">
                <span>页脚文字</span>
                <span class="modal-field-hint">可留空</span>
              </label>
              <a-input id="settings-footer" v-model:value="footerProxy" :maxlength="160" placeholder="显示在页面底部" />
            </div>
          </div>

          <div class="switch-row">
            <span class="switch-copy"><strong>显示图标标题</strong><small>整理时始终显示书签和文件夹名称</small></span>
            <a-switch :checked="theme.showLabels" aria-label="显示图标标题" @change="theme.setShowLabels" />
          </div>
          <div class="switch-row browser-sites-setting">
            <div class="switch-copy">
              <strong>显示浏览器常用网站</strong>
              <small v-if="!topSites.available">安装浏览器扩展后可用。普通网页无法读取浏览器推荐。</small>
              <small v-else>在搜索框下显示浏览器推荐的网站。开启时申请常用网站和本地图标权限，不读取完整历史记录。</small>
              <small v-if="topSites.error" role="status">{{ topSites.error }}</small>
              <button v-if="topSites.available && (topSites.prefs.hidden.length || topSites.prefs.pinned.length)"
                class="panel-reset-button" type="button" :disabled="topSites.busy" @click="clearSiteChoices">
                清除固定和隐藏记录
              </button>
            </div>
            <a-switch aria-label="显示浏览器常用网站" :checked="topSites.enabled" :loading="topSites.busy"
              :disabled="!topSites.available" @change="topSites.toggle" />
          </div>
          <div class="wallpaper-box">
            <div
              class="wallpaper-preview"
              :class="{
                'has-image': Boolean(theme.backgroundImage),
                'is-random': theme.wallpaperMode === 'random',
              }"
              :style="backgroundPreviewStyle"
              aria-hidden="true"
            >
              <PictureOutlined v-if="!theme.backgroundImage" />
              <span v-if="theme.wallpaperMode === 'random'" class="wallpaper-preview-tag">
                {{ theme.wallpaperLoading ? '正在获取…' : `远程摄影 · ${theme.wallpaper?.source || 'Bing / Picsum / Unsplash'}` }}
              </span>
            </div>
            <div class="wallpaper-copy">
              <div class="wallpaper-title-line">
                <strong>桌面壁纸</strong>
                <span>{{ theme.wallpaperName }}</span>
              </div>
              <div class="wallpaper-mode-switch" role="group" aria-label="壁纸类型">
                <button
                  v-for="option in wallpaperModeOptions"
                  :key="option.value"
                  type="button"
                  class="wallpaper-mode-button"
                  :class="{ 'is-active': theme.wallpaperMode === option.value }"
                  :aria-pressed="theme.wallpaperMode === option.value"
                  @click="theme.setWallpaperMode(option.value)"
                >
                  <component :is="option.icon" />
                  <span>{{ option.label }}</span>
                </button>
              </div>

              <div v-if="theme.wallpaperMode === 'solid'" class="wallpaper-mode-actions">
                <span class="wallpaper-solid-note">不加载图片，背景跟随浅色与深色模式。</span>
                <a-button size="small" @click="handleSurpriseWallpaper"><SyncOutlined /> 试试随机壁纸</a-button>
              </div>

              <div v-else-if="theme.wallpaperMode === 'local'" class="wallpaper-mode-actions">
                <a-upload
                  :show-upload-list="false"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                  :before-upload="beforeBackgroundUpload"
                >
                  <a-button size="small"><UploadOutlined /> {{ theme.localWallpaper ? '更换本地图片' : '选择本地图片' }}</a-button>
                </a-upload>
                <a-button v-if="theme.localWallpaper" size="small" type="text" @click="theme.setLocalWallpaper('')">
                  移除图片
                </a-button>
                <span>JPG / PNG / WebP / GIF / AVIF · 图片较大时自动压缩</span>
              </div>

              <div v-else class="wallpaper-mode-actions">
                <a-button size="small" type="primary" class="wallpaper-shuffle" :loading="theme.wallpaperLoading" @click="handleSurpriseWallpaper">
                  <SyncOutlined v-if="!theme.wallpaperLoading" /> 换一张
                </a-button>
                <span class="wallpaper-current">{{ theme.wallpaper?.credit || '正在连接远程摄影图库…' }}</span>
                <a-switch
                  size="small"
                  aria-label="每天自动更换随机壁纸"
                  :checked="theme.autoRandomWallpaper"
                  @change="theme.setAutoRandomWallpaper"
                />
                <span class="wallpaper-auto-label">每天自动换</span>
              </div>

              <div v-if="theme.wallpaperMode === 'random'" class="wallpaper-credit">
                <a v-if="theme.wallpaper?.creditUrl" :href="theme.wallpaper.creditUrl" target="_blank" rel="noopener noreferrer">
                  {{ theme.wallpaper.name }} · 查看摄影出处
                </a>
                <span v-else>{{ theme.wallpaper?.name || '正在加载远程壁纸' }}</span>
                <span v-if="theme.wallpaperError" class="wallpaper-error">{{ theme.wallpaperError }}，可点击“换一张”重试。</span>
              </div>
            </div>
          </div>

          <div class="pref-block macos-block">
            <div class="pref-label">
              <strong>图标外观</strong>
              <span>适用于桌面图标和 Dock 快捷栏。</span>
            </div>
            <div class="macos-tuning">
              <div class="macos-controls">
                <div class="token-row">
                  <div class="token-head">
                    <label for="ui-radius">圆角大小</label>
                    <span>{{ theme.radius }} px</span>
                  </div>
                  <div class="token-control">
                    <span>{{ UI_RADIUS_MIN }}</span>
                    <a-slider
                      id="ui-radius"
                      aria-label-for-handle="圆角大小"
                      :value="theme.radius"
                      :min="UI_RADIUS_MIN"
                      :max="UI_RADIUS_MAX"
                      :step="1"
                      @change="onRadiusChange"
                    />
                    <span>{{ UI_RADIUS_MAX }}</span>
                  </div>
                </div>

                <div class="token-row">
                  <div class="token-head">
                    <label for="ui-blur">毛玻璃模糊</label>
                    <span>{{ theme.blur }} px</span>
                  </div>
                  <div class="token-control">
                    <span>0</span>
                    <a-slider
                      id="ui-blur"
                      aria-label-for-handle="毛玻璃模糊"
                      :value="theme.blur"
                      :min="0"
                      :max="44"
                      :step="1"
                      @change="onBlurChange"
                    />
                    <span>44</span>
                  </div>
                </div>

                <div class="token-row">
                  <div class="token-head">
                    <label for="ui-glass">玻璃通透度</label>
                    <span>{{ 100 - theme.glassOpacity }}%</span>
                  </div>
                  <div class="token-control">
                    <span>0</span>
                    <a-slider
                      id="ui-glass"
                      aria-label-for-handle="玻璃材质透明度"
                      :value="100 - theme.glassOpacity"
                      :min="0"
                      :max="100"
                      :step="1"
                      @change="onGlassChange"
                    />
                    <span>100</span>
                  </div>
                </div>

                <label class="switch-row macos-switch">
                  <span class="switch-copy">
                    <strong>平滑圆角</strong>
                    <small v-if="!theme.supportsSmoothCorners">当前浏览器不支持平滑圆角。</small>
                  </span>
                  <a-switch
                    :checked="theme.smoothCorners && theme.supportsSmoothCorners"
                    :disabled="!theme.supportsSmoothCorners"
                    size="small"
                    @change="theme.setSmoothCorners"
                  />
                </label>

                <div class="token-row smoothness-row" :class="{ 'is-disabled': !theme.smoothCorners || !theme.supportsSmoothCorners }">
                  <div class="token-head">
                    <label for="ui-corner-smoothness">连续曲率</label>
                    <span>{{ theme.cornerSmoothness }}%</span>
                  </div>
                  <div class="token-control">
                    <span>柔和</span>
                    <a-slider
                      id="ui-corner-smoothness"
                      aria-label-for-handle="连续曲率强度"
                      :value="theme.cornerSmoothness"
                      :min="0"
                      :max="100"
                      :step="1"
                      :disabled="!theme.smoothCorners || !theme.supportsSmoothCorners"
                      @change="onSmoothnessChange"
                    />
                    <span>饱满</span>
                  </div>
                </div>
              </div>

            </div>
          </div>

          <div class="pref-block text-effect-block">
            <div class="pref-label">
              <strong>桌面文字效果</strong>
              <span>仅影响壁纸上的文字。</span>
            </div>
            <div class="mode-grid text-effect-grid" role="radiogroup" aria-label="桌面文字效果">
              <button
                v-for="option in textEffectOptions"
                :key="option.value"
                type="button"
                role="radio"
                class="mode-option text-effect-option"
                :class="{ 'is-active': theme.textEffect === option.value }"
                :aria-checked="theme.textEffect === option.value"
                @click="theme.setTextEffect(option.value)"
              >
                <span class="mode-swatch text-effect-swatch" :class="`text-effect-swatch-${option.value}`" aria-hidden="true">
                  <span class="text-effect-specimen">Aa</span>
                </span>
                <strong class="mode-copy">{{ option.label }}</strong>
                <CheckOutlined v-if="theme.textEffect === option.value" class="mode-check" />
              </button>
            </div>
          </div>

          <div class="pref-block">
            <div class="pref-label">
              <strong>桌面字体</strong>
              <span>适用于时钟、问候语和壁纸上的文字。</span>
            </div>
            <div class="mode-grid font-style-grid" role="radiogroup" aria-label="桌面字体样式">
              <button
                v-for="option in fontOptions"
                :key="option.value"
                type="button"
                role="radio"
                class="mode-option font-style-option"
                :class="{ 'is-active': theme.fontStyle === option.value }"
                :aria-checked="theme.fontStyle === option.value"
                :style="{ fontFamily: option.family }"
                @click="theme.setFontStyle(option.value)"
              >
                <span class="mode-swatch font-style-swatch">Aa</span>
                <strong class="mode-copy">{{ option.label }}</strong>
                <CheckOutlined v-if="theme.fontStyle === option.value" class="mode-check" />
              </button>
            </div>
          </div>

          <div class="pref-block clock-settings-block">
            <label class="switch-row">
              <span class="switch-copy">
                <strong>时钟显示秒数</strong>
              </span>
              <a-switch
                aria-label="时钟显示秒数"
                :checked="theme.clockShowSeconds"
                @change="theme.setClockShowSeconds"
              />
            </label>
          </div>

          <div class="pref-block dock-settings-block">
            <div class="pref-label dock-settings-head">
              <div class="dock-title-row">
                <strong>Dock 快捷栏</strong>
                <a-switch
                  size="small"
                  aria-label="启用 Dock 快捷栏"
                  :checked="dock.enabled"
                  @change="dock.setEnabled"
                />
              </div>
              <span>右键书签可固定到 Dock。右键 Dock 可切换位置或关闭。</span>
            </div>

            <template v-if="dock.enabled">
              <div class="pref-label dock-position-label">
                <strong>显示位置</strong>
              </div>
              <div class="mode-grid dock-position-grid" role="radiogroup" aria-label="Dock 显示位置">
                <button
                  v-for="option in dockPositionOptions"
                  :key="option.value"
                  type="button"
                  role="radio"
                  class="mode-option dock-position-option"
                  :class="{ 'is-active': dock.position === option.value }"
                  :aria-checked="dock.position === option.value"
                  :data-dock-position="option.value"
                  @click="dock.setPosition(option.value)"
                >
                  <strong class="mode-copy">{{ option.label }}</strong>
                  <CheckOutlined v-if="dock.position === option.value" class="mode-check" />
                </button>
              </div>

              <div class="dock-settings-options">
                <label class="switch-row">
                  <span class="switch-copy">
                    <strong>显示常用图标推荐</strong>
                    <small>按近期打开频率推荐未固定的书签。</small>
                  </span>
                  <a-switch
                    aria-label="显示常用图标推荐"
                    :checked="dock.suggestEnabled"
                    @change="dock.setSuggestEnabled"
                  />
                </label>

                <div v-if="dock.suggestEnabled" class="dock-suggest-count-row">
                  <div class="pref-label">
                    <strong>推荐数量</strong>
                    <span>设为 0 可暂时隐藏推荐。</span>
                  </div>
                  <div class="token-control">
                    <span>{{ DOCK_SUGGEST_COUNT_MIN }}</span>
                    <a-slider
                      id="dock-suggest-count"
                      aria-label-for-handle="Dock 常用推荐数量"
                      :value="dock.suggestCount"
                      :min="DOCK_SUGGEST_COUNT_MIN"
                      :max="DOCK_SUGGEST_COUNT_MAX"
                      :step="1"
                      @update:value="dock.setSuggestCount"
                      @change="dock.setSuggestCount"
                    />
                    <span>{{ dock.suggestCount }} / {{ DOCK_SUGGEST_COUNT_MAX }}</span>
                  </div>
                </div>

                <label class="switch-row">
                  <span class="switch-copy">
                    <strong>波浪放大动效</strong>
                  </span>
                  <a-switch
                    aria-label="波浪放大动效"
                    :checked="dock.magnifyEnabled"
                    @change="dock.setMagnifyEnabled"
                  />
                </label>
              </div>

              <div class="token-row dock-size-row">
                <div class="token-head">
                  <label for="dock-icon-size">图标基础大小</label>
                  <span>{{ dock.iconSize }} px</span>
                </div>
                <div class="token-control">
                  <span>{{ DOCK_ICON_SIZE_MIN }}</span>
                  <a-slider
                    id="dock-icon-size"
                    aria-label-for-handle="Dock 图标基础大小"
                    :value="dock.iconSize"
                    :min="DOCK_ICON_SIZE_MIN"
                    :max="DOCK_ICON_SIZE_MAX"
                    :step="1"
                    @update:value="dock.setIconSize"
                    @change="dock.setIconSize"
                  />
                  <span>{{ DOCK_ICON_SIZE_MAX }}</span>
                </div>
              </div>

              <div class="dock-manage-bar">
                <span class="dock-manage-summary">
                  已固定 {{ dock.pinnedItems.length }} 个图标
                  <template v-if="dock.suggestedItems.length"> · 当前推荐 {{ dock.suggestedItems.length }} 个</template>
                  <small>右键推荐图标可单独移除</small>
                </span>
                <div class="dock-manage-actions">
                  <a-button
                    size="small"
                    :disabled="!Object.keys(dock.usage).length"
                    @click="onClearDockUsage"
                  >
                    清空推荐记录
                  </a-button>
                </div>
              </div>
            </template>
          </div>

          <div class="grid-settings">
            <div class="pref-label grid-label">
              <strong>网格尺寸</strong>
              <button type="button" class="panel-reset-button" @click="handleResetGrid"><ReloadOutlined /> 重置网格</button>
            </div>

            <div class="grid-workbench">
              <div class="token-sliders">
                <div v-for="key in GRID_TOKEN_KEYS" :key="key" class="token-row">
                  <div class="token-head">
                    <label :for="`grid-token-${key}`">{{ GRID_TOKEN_SCHEMA[key].label }}</label>
                    <span>{{ grid.tokens[key] }} px</span>
                  </div>
                  <div class="token-control">
                    <span>{{ GRID_TOKEN_SCHEMA[key].min }}</span>
                    <a-slider
                      :id="`grid-token-${key}`"
                      :aria-label-for-handle="GRID_TOKEN_SCHEMA[key].label"
                      :value="grid.tokens[key]"
                      :min="GRID_TOKEN_SCHEMA[key].min"
                      :max="GRID_TOKEN_SCHEMA[key].max"
                      :step="GRID_TOKEN_SCHEMA[key].step"
                      @change="(value) => updateGridToken(key, value)"
                    />
                    <span>{{ GRID_TOKEN_SCHEMA[key].max }}</span>
                  </div>
                </div>
              </div>

              <div class="grid-preview-panel">
                <div class="preview-head"><span>实时预览</span><code>2×2 · 九宫格</code></div>
                <div class="preview-stage" :style="previewStageStyle">
                  <div class="preview-widget" :style="previewWidgetStyle" aria-hidden="true">
                    <span v-for="n in 9" :key="n" class="preview-cell"><i></i></span>
                  </div>
                </div>
                <div class="preview-dims">
                  <span>短边 <strong>{{ grid.metrics.short }}</strong> px</span>
                  <span>长边 <strong>{{ grid.metrics.long }}</strong> px</span>
                </div>
              </div>
            </div>

            <div class="size-legend">
              <div v-for="size in GRID_SIZES" :key="size" class="legend-item">
                <span class="legend-shape" :style="legendShapeStyle(size)"></span>
                <span class="legend-copy">
                  <strong>{{ getLayout(size).name }} <code>{{ size }}</code></strong>
                  <small>{{ getCapacity(size) }} 格</small>
                </span>
              </div>
            </div>
          </div>
        </section>

        <!-- 数据与备份 -->
        <section v-show="activeTab === 'data'" class="settings-panel">
          <div class="panel-heading">
            <h3>数据与备份</h3>
          </div>

          <div class="data-stats">
            <div class="data-stat"><span>文件夹</span><strong>{{ data.stats.groups }}</strong></div>
            <div class="data-stat"><span>书签</span><strong>{{ data.stats.bookmarks }}</strong></div>
            <div class="data-stat"><span>存储位置</span><strong class="data-stat-text">此浏览器</strong></div>
          </div>

          <div class="browser-import-card" :class="{ 'is-unavailable': !browserBookmarksAvailable }">
            <span class="browser-import-icon"><ChromeOutlined /></span>
            <div class="browser-import-copy">
              <div class="browser-import-title">
                <strong>从 Chrome 导入收藏夹</strong>
                <span class="browser-import-badge">本地 AI 自动分类</span>
              </div>
              <p v-if="browserBookmarksAvailable">先按站点和关键词归类，再由本地 AI 根据标题和原目录补充建议。分类无需联网，确认后才导入。</p>
              <p v-else>请在 Y-Tab 的 Chrome 扩展中导入收藏夹。</p>
            </div>
            <button type="button" class="panel-action-button browser-import-button" :disabled="!browserBookmarksAvailable || browserImporting" @click="prepareBrowserImport">
              <ChromeOutlined /> {{ browserImporting ? '正在读取…' : '读取收藏夹' }}
            </button>
          </div>

          <div v-if="browserImportPreview" class="browser-import-preview">
            <div class="browser-import-preview-heading">
              <div>
                <strong>新增 {{ browserImportPreview.count }} 条 · {{ browserImportPreview.desktops.length }} 个桌面</strong>
                <span>
                  <template v-if="browserImportPreview.aiCount">其中 {{ browserImportPreview.aiCount }} 条由本地 AI 建议 · </template>
                  跳过 {{ browserImportPreview.skipped }} 个重复网址 · 展开文件夹核对书签
                </span>
              </div>
              <button type="button" class="browser-import-close" aria-label="取消导入预览" @click="browserImportPreview = null">×</button>
            </div>
            <BookmarkPlanPreview :plan="browserImportPreview" />
            <div class="browser-import-preview-actions">
              <span>无法判断的书签归入「待整理」</span>
              <div>
                <button type="button" class="quiet-button" :disabled="browserImporting" @click="browserImportPreview = null">取消</button>
                <button type="button" class="panel-action-button primary" :disabled="browserImporting" @click="confirmBrowserImport">
                  <ImportOutlined /> {{ browserImporting ? '正在导入…' : '确认导入并分类' }}
                </button>
              </div>
            </div>
          </div>

          <div class="backup-grid">
            <div class="backup-card">
              <span class="backup-card-icon export"><ExportOutlined /></span>
              <div class="backup-card-copy">
                <strong>导出完整备份</strong>
                <p>生成包含全部文件夹、书签、自定义图标、桌面布局与设置的本地 JSON 文件。</p>
              </div>
              <button type="button" class="panel-action-button primary" :disabled="exporting" @click="handleExport">
                <ExportOutlined /> {{ exporting ? '正在生成…' : '导出备份' }}
              </button>
            </div>
            <div class="backup-card">
              <span class="backup-card-icon import"><ImportOutlined /></span>
              <div class="backup-card-copy">
                <strong>从备份恢复</strong>
                <p>读取此前导出的 Y-Tab 本地备份。请在下一步确认后再覆盖当前数据。</p>
              </div>
              <button type="button" class="panel-action-button" :disabled="importing" @click="chooseImportFile">
                <ImportOutlined /> 选择备份文件
              </button>
            </div>
          </div>
          <input ref="importInputRef" class="visually-hidden-input" type="file" accept=".json,application/json" tabindex="-1" @change="onImportFileChange" />

          <div v-if="pendingImport" class="confirm-banner import-confirm">
            <div>
              <strong>确认导入「{{ pendingImport.fileName }}」</strong>
              <p>文件包含 {{ pendingImport.groups }} 个文件夹和 {{ pendingImport.urls }} 个书签。导入将覆盖当前全部本地数据与设置，此操作无法撤销。</p>
            </div>
            <div class="confirm-actions">
              <a-button size="small" :disabled="importing" @click="pendingImport = null">取消</a-button>
              <a-button size="small" type="primary" :loading="importing" @click="confirmImport">覆盖并导入</a-button>
            </div>
          </div>

          <div class="danger-zone">
            <div>
              <strong><DeleteOutlined /> 清空所有本地数据</strong>
              <p>删除全部文件夹、书签、桌面布局和个性化设置，并恢复初始状态。此操作不可撤销。</p>
            </div>
            <button v-if="!showClearConfirm" type="button" class="panel-action-button danger" :disabled="clearing" @click="showClearConfirm = true">
              清空数据
            </button>
          </div>
          <div v-if="showClearConfirm" class="confirm-banner danger-confirm">
            <div>
              <strong>确定要清空这台设备上的全部 Y-Tab 数据吗？</strong>
              <p>建议先导出备份。确认后所有本地数据会立即删除并恢复初始桌面，无法撤销。</p>
            </div>
            <div class="confirm-actions">
              <a-button size="small" :disabled="clearing" @click="showClearConfirm = false">再想想</a-button>
              <a-button size="small" type="primary" danger :loading="clearing" @click="handleClearAll">确认清空</a-button>
            </div>
          </div>
        </section>

        <!-- 关于 -->
        <section v-show="activeTab === 'about'" class="settings-panel about-panel">
          <div class="about-hero">
            <div class="about-mark">Y</div>
            <div>
              <h3>{{ theme.title || 'Y-Tab' }} <small>v2.1.0</small></h3>
              <p>书签桌面与新标签页</p>
            </div>
          </div>

          <div class="about-feature-grid">
            <div class="about-feature">
              <span><DragOutlined /></span>
              <strong>整理书签</strong>
              <p>拖动书签可调整顺序或移入文件夹。</p>
            </div>
            <div class="about-feature">
              <span><FileProtectOutlined /></span>
              <strong>迁移数据</strong>
              <p>换设备前，在「数据与备份」中导出备份。</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  </a-modal>
</template>

<script setup>
import { computed, ref, toRaw, watch } from 'vue';
import { message } from 'ant-design-vue';
import {
  AppstoreOutlined,
  BgColorsOutlined,
  ChromeOutlined,
  CheckOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  DragOutlined,
  ExportOutlined,
  FileProtectOutlined,
  ImportOutlined,
  InfoCircleOutlined,
  PictureOutlined,
  ReloadOutlined,
  SettingOutlined,
  SyncOutlined,
  UploadOutlined,
} from '@ant-design/icons-vue';
import ThemeIcon from '@/components/ThemeIcon.vue';
import BookmarkPlanPreview from '@/components/BookmarkPlanPreview.vue';
import useDataStore from '@/stores/modules/data';
import useThemeStore, { UI_RADIUS_MAX, UI_RADIUS_MIN } from '@/stores/modules/theme';
import useGridStore from '@/stores/modules/grid';
import useDesktopStore from '@/stores/modules/desktop';
import useTopSites from '@/stores/modules/topSites';
import useDockStore, {
  DOCK_ICON_SIZE_MAX,
  DOCK_ICON_SIZE_MIN,
  DOCK_SUGGEST_COUNT_MAX,
  DOCK_SUGGEST_COUNT_MIN,
} from '@/stores/modules/dock';
import {
  GRID_SIZES,
  GRID_TOKEN_KEYS,
  GRID_TOKEN_SCHEMA,
  getCapacity,
  getLayout,
} from '@/utils/gridHelper';
import { optimizeWallpaperImage } from '@/utils/wallpaperImage';
import {
  isChromeBookmarksAvailable,
  readChromeBookmarks,
} from '@/utils/browserBookmarks';

const props = defineProps({
  open: { type: Boolean, default: false },
});
const emit = defineEmits(['update:open']);

const data = useDataStore();
const theme = useThemeStore();
const grid = useGridStore();
const desktop = useDesktopStore();
const topSites = useTopSites();
function clearSiteChoices() {
  try { topSites.clearChoices(); }
  catch { message.error('无法清除常用网站偏好'); }
}
const dock = useDockStore();

const visible = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value),
});

const modalOffset = ref({ x: 0, y: 0 });
const dragState = ref(null);
const modalStyle = computed(() => ({
  '--settings-drag-x': `${modalOffset.value.x}px`,
  '--settings-drag-y': `${modalOffset.value.y}px`,
}));

function resetModalPosition() {
  modalOffset.value = { x: 0, y: 0 };
  dragState.value = null;
}

function startModalDrag(event) {
  if (event.button !== 0) return;
  const modal = event.currentTarget?.closest('.ant-modal');
  if (!modal) return;
  const rect = modal.getBoundingClientRect();
  dragState.value = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    originX: modalOffset.value.x,
    originY: modalOffset.value.y,
    baseLeft: rect.left - modalOffset.value.x,
    baseTop: rect.top - modalOffset.value.y,
    width: rect.width,
    height: rect.height,
  };
  event.currentTarget.setPointerCapture?.(event.pointerId);
  event.preventDefault();
}

function moveModalDrag(event) {
  const state = dragState.value;
  if (!state || state.pointerId !== event.pointerId) return;
  const margin = 12;
  const minX = margin - state.baseLeft;
  const maxX = window.innerWidth - margin - (state.baseLeft + state.width);
  const minY = margin - state.baseTop;
  const maxY = window.innerHeight - margin - (state.baseTop + state.height);
  const nextX = state.originX + event.clientX - state.startX;
  const nextY = state.originY + event.clientY - state.startY;
  modalOffset.value = {
    x: Math.min(maxX, Math.max(minX, nextX)),
    y: Math.min(maxY, Math.max(minY, nextY)),
  };
}

function endModalDrag(event) {
  if (!dragState.value || dragState.value.pointerId !== event.pointerId) return;
  event.currentTarget.releasePointerCapture?.(event.pointerId);
  dragState.value = null;
}

const tabs = [
  { key: 'appearance', label: '外观与网格', hint: '主题、背景与尺寸', icon: BgColorsOutlined },
  { key: 'data', label: '数据与备份', hint: '本地数据与迁移', icon: DatabaseOutlined },
  { key: 'about', label: '关于 Y-Tab', hint: '版本与使用提示', icon: InfoCircleOutlined },
];
const activeTab = ref('appearance');

const modeOptions = [
  { value: 'light', label: '浅色', icon: 'sun' },
  { value: 'dark', label: '深色', icon: 'moon' },
  { value: 'system', label: '跟随系统', icon: 'system' },
];
const dockPositionOptions = [
  { value: 'bottom', label: '屏幕底部' },
  { value: 'left', label: '屏幕左侧' },
  { value: 'right', label: '屏幕右侧' },
];
const textEffectOptions = [
  { value: 'auto', label: '自动' },
  { value: 'outline', label: '轮廓' },
  { value: 'shadow', label: '阴影' },
];
const fontOptions = [
  { value: 'system', label: '系统无衬线', family: 'var(--font-system)' },
  { value: 'rounded', label: '圆体', family: 'var(--font-desktop)' },
  { value: 'editorial', label: '杂志衬线', family: 'Georgia, "Songti SC", serif' },
  { value: 'mono', label: '等宽', family: '"Cascadia Code", Consolas, monospace' },
];
const accentPresets = ['#0066cc', '#2563eb', '#7c3aed', '#0891b2', '#059669', '#d97706', '#e11d48'];
const wallpaperModeOptions = [
  { value: 'solid', label: '纯色', icon: BgColorsOutlined },
  { value: 'local', label: '本地图片', icon: PictureOutlined },
  { value: 'random', label: '随机壁纸', icon: AppstoreOutlined },
];

const titleProxy = computed({
  get: () => theme.title,
  set: (value) => theme.setTitle(value),
});
const footerProxy = computed({
  get: () => theme.footer,
  set: (value) => theme.setFooter(value),
});

function onRadiusChange(value) {
  theme.setRadius(Array.isArray(value) ? value[0] : value);
}

function onBlurChange(value) {
  theme.setBlur(Array.isArray(value) ? value[0] : value);
}

function onGlassChange(value) {
  theme.setGlassOpacity(100 - (Array.isArray(value) ? value[0] : value));
}

function onSmoothnessChange(value) {
  theme.setCornerSmoothness(Array.isArray(value) ? value[0] : value);
}

// ---------- 外观 ----------
let accentFrame = 0;
function onAccentInput(event) {
  const value = event.target.value;
  if (accentFrame) cancelAnimationFrame(accentFrame);
  accentFrame = requestAnimationFrame(() => theme.setAccent(value));
}

function handleResetAppearance() {
  theme.resetAppearance();
  message.success('已恢复默认外观');
}

async function handleSurpriseWallpaper() {
  const chosen = await theme.randomizeWallpaper();
  if (chosen) message.success(`已换上远程摄影壁纸：${chosen.name}`);
  else message.error(theme.wallpaperError || '获取壁纸失败，请稍后重试');
}

function beforeBackgroundUpload(file) {
  const looksLikeImage = file.type?.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name || '');
  if (!looksLikeImage) {
    message.error('请选择图片文件');
    return false;
  }
  // 返回 false 阻止 antd 自行上传；读取与压缩全部在浏览器本地完成。
  void (async () => {
    try {
      const optimized = await optimizeWallpaperImage(file);
      theme.setLocalWallpaper(optimized);
      message.success('已应用本地壁纸');
    } catch (error) {
      message.error(error?.message || '读取图片失败，请重试');
    }
  })();
  return false;
}

const backgroundPreviewStyle = computed(() => {
  if (!theme.backgroundImage) return {};
  return { backgroundImage: `url("${theme.backgroundImage.replace(/"/g, '%22')}")` };
});

// ---------- 网格 ----------
// Keep the complete preview inside the panel at every token extreme.
const PREVIEW_MAX_SIZE = 218;
const previewScale = computed(() => Math.min(1, PREVIEW_MAX_SIZE / grid.metrics.long));
const previewStageStyle = computed(() => {
  const side = Math.min(PREVIEW_MAX_SIZE, Math.ceil(grid.metrics.long * previewScale.value));
  return { width: `${side}px`, height: `${side}px` };
});
const previewWidgetStyle = computed(() => ({
  width: `${grid.metrics.long}px`,
  height: `${grid.metrics.long}px`,
  transform: `scale(${previewScale.value})`,
  transformOrigin: 'top left',
}));

function updateGridToken(key, value) {
  const numeric = Array.isArray(value) ? Number(value[0]) : Number(value);
  if (Number.isFinite(numeric)) grid.setToken(key, numeric);
}

function handleResetGrid() {
  grid.reset();
  message.success('网格尺寸已恢复默认');
}

function legendShapeStyle(size) {
  const layout = getLayout(size);
  return {
    width: `${12 + (layout.spanCols - 1) * 6}px`,
    height: `${12 + (layout.spanRows - 1) * 6}px`,
  };
}

// ---------- 数据与备份 ----------
const exporting = ref(false);
const importing = ref(false);
const clearing = ref(false);
const pendingImport = ref(null);
const showClearConfirm = ref(false);
const importInputRef = ref(null);
const browserBookmarksAvailable = computed(() => isChromeBookmarksAvailable());
const browserImporting = ref(false);
const browserImportPreview = ref(null);

function onClearDockUsage() {
  dock.clearUsage();
  message.success('已清空 Dock 推荐记录');
}

async function prepareBrowserImport() {
  if (browserImporting.value) return;
  if (!browserBookmarksAvailable.value) {
    message.error('请先加载 Y-Tab Chrome 扩展，再读取浏览器收藏夹');
    return;
  }
  browserImporting.value = true;
  try {
    const entries = await readChromeBookmarks();
    if (!entries.length) {
      message.info('Chrome 收藏夹中没有可导入的 http 或 https 网址');
      browserImportPreview.value = null;
      return;
    }
    const plan = desktop.previewImport(entries);
    browserImportPreview.value = plan.count ? plan : null;
    if (!plan.count) message.info('这些网址都已存在，没有需要新增的书签');
  } catch (error) {
    message.error(error?.message || '读取 Chrome 收藏夹失败');
  } finally {
    browserImporting.value = false;
  }
}

async function confirmBrowserImport() {
  const preview = browserImportPreview.value;
  if (!preview || browserImporting.value) return;
  browserImporting.value = true;
  try {
    const counts = await desktop.applyImport(toRaw(preview));
    dock.reloadFromData();
    browserImportPreview.value = null;
    const skipped = counts.skipped ? `，跳过 ${counts.skipped} 个重复网址` : '';
    message.success(`导入完成：${counts.bookmarks} 个书签，${counts.groups} 个新文件夹${skipped}`);
  } catch (error) {
    message.error(error?.message || '导入 Chrome 收藏夹失败');
  } finally {
    browserImporting.value = false;
  }
}

function makeStamp() {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
}

async function handleExport() {
  if (exporting.value) return;
  exporting.value = true;
  try {
    await Promise.all([theme.flush(), grid.flush(), desktop.flush(), dock.flush()]);
    const payload = await data.exportData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ytab-backup-${makeStamp()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    message.success('备份已导出到下载文件夹');
  } catch (error) {
    message.error(error?.message || '导出备份失败');
  } finally {
    exporting.value = false;
  }
}

function chooseImportFile() {
  if (importing.value) return;
  importInputRef.value?.click();
}

async function onImportFileChange(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (file.size > 30 * 1024 * 1024) {
    message.error('备份文件不能超过 30 MB');
    return;
  }
  try {
    const text = await file.text();
    const raw = JSON.parse(text);
    const payload = raw?.data && typeof raw.data === 'object' ? raw.data : raw;
    if (!Array.isArray(payload?.groups) || !Array.isArray(payload?.urls)) {
      throw new Error('这不是有效的 Y-Tab 备份文件：缺少文件夹或书签数据');
    }
    showClearConfirm.value = false;
    pendingImport.value = {
      raw,
      fileName: file.name,
      groups: payload.groups.length,
      urls: payload.urls.length,
    };
  } catch (error) {
    pendingImport.value = null;
    message.error(error instanceof SyntaxError ? '无法解析 JSON 文件，请检查文件是否完整' : error?.message || '读取备份失败');
  }
}

async function confirmImport() {
  if (!pendingImport.value || importing.value) return;
  importing.value = true;
  const fileInfo = pendingImport.value;
  try {
    dock.discardPendingWrites();
    // pendingImport 是深层响应式对象；IndexedDB 只能结构化克隆原始 JSON 数据。
    const counts = await data.importData(toRaw(fileInfo.raw));
    desktop.setEditMode(false);
    await theme.reloadFromData();
    grid.reloadFromData();
    await desktop.init(true);
    dock.reloadFromData();
    pendingImport.value = null;
    browserImportPreview.value = null;
    showClearConfirm.value = false;
    message.success(`导入完成：${counts.groups} 个文件夹、${counts.bookmarks} 个书签`);
  } catch (error) {
    message.error(error?.message || '导入失败，请检查备份文件');
  } finally {
    importing.value = false;
  }
}

async function handleClearAll() {
  if (clearing.value) return;
  clearing.value = true;
  try {
    dock.discardPendingWrites();
    await data.clearAll();
    await topSites.reset();
    try {
      localStorage.removeItem('theme');
      localStorage.removeItem('ytab_theme_mode');
      localStorage.removeItem('ytab_grid_tokens');
    } catch {
      // 忽略被禁用的本地存储。
    }
    desktop.setEditMode(false);
    await theme.reloadFromData();
    grid.reloadFromData();
    await desktop.init(true);
    dock.reloadFromData();
    pendingImport.value = null;
    browserImportPreview.value = null;
    showClearConfirm.value = false;
    if (topSites.error) message.warning(`已恢复初始桌面。${topSites.error}`);
    else message.success('已清空全部本地数据并恢复初始桌面');
  } catch (error) {
    message.error(error?.message || '清空数据失败');
  } finally {
    clearing.value = false;
  }
}

function handleClose() {
  visible.value = false;
}

watch(
  () => props.open,
  () => {
    // 每次重新打开都回到默认位置，不沿用上一次拖动后的偏移。
    resetModalPosition();
  },
  { flush: 'sync' },
);

watch(
  () => props.open,
  (open) => {
    if (open) {
      activeTab.value = 'appearance';
      pendingImport.value = null;
      browserImportPreview.value = null;
      showClearConfirm.value = false;
    } else {
      pendingImport.value = null;
      browserImportPreview.value = null;
      showClearConfirm.value = false;
      if (accentFrame) {
        cancelAnimationFrame(accentFrame);
        accentFrame = 0;
      }
      theme.flush();
      grid.flush();
    }
  },
);
</script>

<style scoped>
.settings-shell {
  display: flex;
  flex: 1;
  min-height: 0;
  height: auto;
  margin-top: 18px;
  border-top: 1px solid var(--border);
}

.settings-nav {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  flex: 0 0 204px;
  gap: 4px;
  padding: 18px 12px;
  border-right: 1px solid var(--border);
  background: var(--soft-fill);
}

.settings-nav-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 9px;
  border: 0;
  border-radius: var(--radius-control);
  color: var(--muted);
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: color 0.17s ease, background 0.17s ease, box-shadow 0.17s ease;
}

.settings-nav-item:hover {
  color: var(--text);
  background: var(--soft-fill);
}

.settings-nav-item.is-active {
  color: #fff;
  background: var(--accent);
}

.settings-nav-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-chip);
  background: var(--soft-fill);
  font-size: 15px;
  transition: background 0.17s ease;
}

.settings-nav-item.is-active .settings-nav-icon {
  color: var(--accent);
  background: #fff;
}

.settings-nav-item.is-active .settings-nav-copy small,
.settings-nav-item.is-active .settings-nav-arrow {
  color: rgba(255, 255, 255, 0.78);
}

.settings-nav-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
  gap: 1px;
}

.settings-nav-copy strong {
  font-size: 14px;
  font-weight: 650;
  line-height: 1.45;
}

.settings-nav-copy small {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.45;
}

.settings-nav-arrow {
  color: var(--faint);
  font-size: 16px;
  opacity: 0;
  transform: translateX(-3px);
  transition: opacity 0.17s ease, transform 0.17s ease;
}

.settings-nav-item.is-active .settings-nav-arrow {
  opacity: 1;
  transform: translateX(0);
}

.settings-modal-drag-handle {
  cursor: grab;
  user-select: none;
  touch-action: none;
}

.settings-modal-drag-handle:active {
  cursor: grabbing;
}

.settings-content {
  overscroll-behavior: contain;
  scroll-padding-block: 16px;
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  padding: 22px 26px 26px;
}

.settings-panel {
  animation: panel-in 0.22s ease both;
}

@keyframes panel-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.panel-heading h3 {
  margin: 0;
  color: var(--text);
  font-size: 17px;
  font-weight: 680;
  letter-spacing: -0.02em;
}

.panel-reset-button {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  gap: 5px;
  padding: 5px 9px;
  border: 0;
  border-radius: 8px;
  color: var(--muted);
  background: transparent;
  font-size: 11.5px;
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.16s ease, background 0.16s ease;
}

.panel-reset-button:hover {
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
}

/* ---------- 文件夹标题开关 ---------- */
.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  background: var(--soft-fill);
  cursor: pointer;
}

.switch-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.switch-copy strong {
  color: var(--text);
  font-size: 12.5px;
  font-weight: 600;
}

.switch-copy small {
  color: var(--muted);
  font-size: 11px;
  line-height: 1.5;
}
.browser-sites-setting { margin-top: 10px; cursor: default; }
.browser-sites-setting .panel-reset-button { align-self: flex-start; padding-left: 0; }
/* ---------- 外观 ---------- */
.pref-block {
  margin-bottom: 17px;
}

.pref-label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 8px;
}

.pref-label strong {
  color: var(--text);
  font-size: 15px;
  font-weight: 650;
}

.pref-label > span {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
}

.mode-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.mode-option {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  color: var(--text);
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.17s ease, background 0.17s ease, box-shadow 0.17s ease;
}

.mode-option:hover {
  border-color: var(--border-strong);
  background: var(--soft-fill);
}

.mode-option.is-active {
  border-color: transparent;
  color: #fff;
  background: var(--accent);
  box-shadow: none;
}

.mode-option.is-active .mode-check {
  color: rgba(255, 255, 255, 0.82);
}

.mode-swatch {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 31px;
  height: 31px;
  border-radius: var(--radius-chip);
  font-size: 16px;
}

.mode-swatch-light {
  color: #c27803;
  background: #fff4da;
  box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.06);
}

.mode-swatch-dark {
  color: #b7c4ff;
  background: #1c2947;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
}

.mode-swatch-system {
  color: #fff;
  background: #f3dfae;
  box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.08);
  background-clip: padding-box;
  border-right: 15.5px solid #182543;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
}

.mode-copy {
  min-width: 0;
  font-size: 14px;
  font-weight: 650;
  white-space: nowrap;
}

.mode-check {
  position: absolute;
  top: 6px;
  right: 6px;
  color: var(--accent);
  font-size: 10px;
}

/* ---------- 桌面文字效果 ---------- */
.text-effect-option {
  gap: 8px;
  padding: 8px 9px;
  overflow: hidden;
}

.text-effect-swatch {
  position: relative;
  isolation: isolate;
  width: 36px;
  height: 32px;
  overflow: hidden;
  color: #17345d;
  background: linear-gradient(135deg, #d3e9ff 0%, #edf1ff 44%, #ffd8df 100%);
  box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.06);
  font-family: var(--font-system);
  font-size: 13px;
  font-weight: 760;
  letter-spacing: -0.055em;
}

.text-effect-specimen {
  display: block;
  line-height: 1;
}

.text-effect-swatch .text-effect-specimen {
  color: var(--desktop-ink);
}

.text-effect-option .text-effect-swatch {
  background: var(--surface-solid);
}

.switch-row + .accent-row,
.switch-row + .wallpaper-box {
  margin-top: 12px;
}

.accent-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
}

.accent-swatch {
  display: inline-grid;
  place-items: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 2px solid var(--surface-solid);
  border-radius: 50%;
  color: #fff;
  background: var(--swatch-color);
  box-shadow: 0 0 0 1px var(--border);
  font-size: 11px;
  cursor: pointer;
  transition: transform 0.16s ease, box-shadow 0.16s ease;
}

.accent-swatch:hover {
  transform: scale(1.1);
}

.accent-swatch.is-active {
  box-shadow: none;
  transform: scale(1.1);
}

.accent-custom {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 28px;
  margin-left: 2px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 9px;
  color: var(--muted);
  background: transparent;
  font-size: 11px;
  cursor: pointer;
  transition: color 0.16s ease, border-color 0.16s ease;
}

.accent-custom:hover,
.accent-custom:focus-within {
  color: var(--accent);
  border-color: rgba(var(--accent-rgb), 0.4);
}

.accent-custom span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.accent-color-input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  opacity: 0;
  cursor: pointer;
}

.accent-value {
  margin-left: 4px;
  color: var(--faint);
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 10.5px;
  letter-spacing: 0.03em;
}

.appearance-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-bottom: 15px;
}

.appearance-field {
  min-width: 0;
}

.wallpaper-box {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  margin-bottom: 19px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-panel);
  background: var(--soft-fill);
}

.wallpaper-preview {
  position: relative;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 96px;
  height: 66px;
  overflow: hidden;
  border-radius: calc(var(--radius-panel) - 13px);
  color: rgba(255, 255, 255, 0.85);
  background-color: #dce8fa;
  background-size: cover;
  background-position: center;
  font-size: 20px;
  box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.08), 0 4px 12px rgba(30, 64, 120, 0.1);
}

.wallpaper-preview.has-image {
  color: transparent;
}

.wallpaper-preview-tag {
  position: absolute;
  right: 4px;
  bottom: 4px;
  padding: 2px 5px;
  border-radius: 999px;
  color: #fff;
  background: rgba(7, 14, 30, 0.58);
  font-size: 8.5px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: 0.02em;
  white-space: nowrap;
  backdrop-filter: blur(8px);
}

.wallpaper-copy {
  flex: 1;
  min-width: 0;
}

.wallpaper-title-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  min-height: 20px;
}

.wallpaper-title-line strong {
  color: var(--text);
  font-size: 13px;
  font-weight: 650;
}

.wallpaper-title-line > span {
  max-width: 100%;
  padding: 1px 8px;
  overflow: hidden;
  border-radius: 999px;
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.1);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.6;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wallpaper-mode-switch {
  display: inline-flex;
  margin-top: 9px;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: var(--radius-chip);
  background: var(--soft-fill);
}

.wallpaper-mode-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border: 0;
  border-radius: var(--radius-control);
  color: var(--muted);
  background: transparent;
  font: inherit;
  font-size: 11px;
  font-weight: 550;
  line-height: 1.4;
  cursor: pointer;
  transition: color 0.18s ease, background 0.18s ease, box-shadow 0.18s ease;
}

.wallpaper-mode-button:hover {
  color: var(--text);
  background: var(--soft-fill-hover);
}

.wallpaper-mode-button.is-active {
  color: #fff;
  background: var(--accent);
  box-shadow: none;
}

.wallpaper-mode-button :deep(svg) {
  font-size: 11px;
}

.wallpaper-mode-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 7px;
  margin-top: 9px;
}

.wallpaper-mode-actions > span {
  color: var(--faint);
  font-size: 10.5px;
  line-height: 1.5;
}

.wallpaper-mode-actions .wallpaper-shuffle {
  box-shadow: 0 5px 12px rgba(var(--accent-rgb), 0.22);
}

.wallpaper-mode-actions .wallpaper-current {
  color: var(--text-soft);
}

.wallpaper-mode-actions .wallpaper-auto-label {
  color: var(--muted);
}

.wallpaper-library {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 6px;
  margin-top: 9px;
}

.wallpaper-thumb {
  position: relative;
  aspect-ratio: 3 / 2;
  min-width: 0;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.42);
  border-radius: 7px;
  background-color: #c9d9ee;
  background-position: center;
  background-size: cover;
  box-shadow: 0 2px 6px rgba(24, 48, 86, 0.12);
  cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.18s ease;
}

.wallpaper-thumb:hover {
  transform: translateY(-2px);
  box-shadow: 0 5px 10px rgba(24, 48, 86, 0.2);
}

.wallpaper-thumb.is-selected {
  border-color: transparent;
  box-shadow: 0 5px 12px rgba(var(--accent-rgb), 0.28);
  transform: translateY(-2px);
}

.wallpaper-thumb.is-selected::after {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  border-radius: inherit;
  color: #fff;
  background: color-mix(in srgb, var(--accent) 78%, transparent);
  content: '✓';
  font-size: 16px;
  font-weight: 700;
}

.wallpaper-thumb:focus-visible,
.wallpaper-mode-button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.grid-settings {
  padding-top: 16px;
  border-top: 1px solid var(--border);
}

.grid-label {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.grid-workbench {
  display: flex;
  align-items: stretch;
  gap: 19px;
}

.token-sliders {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  padding-top: 2px;
}

.token-row {
  min-width: 0;
}

.token-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 1px;
  color: var(--text-soft);
  font-size: 14px;
}

.token-head label {
  font-weight: 600;
}

.token-head > span {
  color: var(--text);
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.token-control {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--faint);
  font-size: 9.5px;
  font-variant-numeric: tabular-nums;
}

.token-control :deep(.ant-slider) {
  flex: 1;
  margin: 5px 3px 8px;
}

.grid-preview-panel {
  flex: 0 0 259px;
  padding: 10px 10px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  background: var(--soft-fill);
  align-self: flex-start;
}

.preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 7px;
  color: var(--muted);
  font-size: 10px;
}

.preview-head code {
  color: var(--faint);
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 9.5px;
}

.preview-stage {
  position: relative;
  margin: 0 auto;
  border-radius: var(--radius-chip);
  background: rgba(var(--accent-rgb), 0.035);
}

.preview-widget {
  --preview-slot: calc((var(--grid-long) - 2 * var(--grid-pad) - 2 * var(--grid-inner)) / 3);
  display: grid;
  grid-template-columns: repeat(3, var(--preview-slot));
  grid-template-rows: repeat(3, var(--preview-slot));
  place-content: center;
  gap: var(--grid-inner);
  padding: var(--grid-pad);
  overflow: hidden;
  border: 1px solid var(--widget-border);
  border-radius: calc(var(--grid-pad) * 1.45);
  background: var(--widget-bg);
  box-shadow: var(--shadow-sm), inset 0 0 0 1px var(--widget-ring);
}

.preview-cell {
  display: grid;
  place-items: center;
  width: var(--preview-slot);
  height: var(--preview-slot);
  border-radius: 26%;
  background: rgba(var(--accent-rgb), 0.095);
  box-shadow: inset 0 0 0 1px rgba(var(--accent-rgb), 0.07);
}

.preview-cell i {
  display: block;
  width: 42%;
  height: 42%;
  border-radius: 32%;
  background: var(--accent);
  opacity: 0.78;
}

.preview-dims {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
  color: var(--muted);
  font-size: 10px;
}

.preview-dims strong {
  color: var(--text);
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-weight: 600;
}

.size-legend {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
  margin-top: 13px;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.legend-shape {
  display: block;
  flex: 0 0 auto;
  border: 1.5px solid rgba(var(--accent-rgb), 0.55);
  border-radius: 4px;
  background: rgba(var(--accent-rgb), 0.12);
}

.legend-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 1px;
}

.legend-copy strong {
  color: var(--text-soft);
  font-size: 10.5px;
  font-weight: 650;
  white-space: nowrap;
}

.legend-copy code {
  color: var(--faint);
  font-family: 'Cascadia Code', 'Consolas', 'SFMono-Regular', monospace;
  font-size: 9px;
  font-weight: 400;
}

.legend-copy small {
  color: var(--faint);
  font-size: 9px;
  white-space: nowrap;
}

/* ---------- 数据 ---------- */
.data-stats {
  display: grid;
  grid-template-columns: 1fr 1fr 1.55fr;
  gap: 8px;
  margin-bottom: 13px;
}

.data-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
}

.data-stat span {
  color: var(--muted);
  font-size: 10.5px;
}

.data-stat strong {
  color: var(--text);
  font-family: 'Bahnschrift', 'Segoe UI Variable', sans-serif;
  font-size: 23px;
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: -0.03em;
}

.data-stat strong.data-stat-text {
  padding-top: 6px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0;
}

.backup-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 13px;
}

.backup-card {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0 9px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  background: var(--soft-fill);
}

.backup-card-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-chip);
  font-size: 15px;
}

.backup-card-icon.export {
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.12);
}

.backup-card-icon.import {
  color: #7c3aed;
  background: rgba(124, 58, 237, 0.11);
}

.backup-card-copy strong {
  display: block;
  color: var(--text);
  font-size: 12px;
  font-weight: 650;
  line-height: 1.55;
}

.backup-card-copy p {
  margin: 2px 0 10px;
  color: var(--muted);
  font-size: 10.5px;
  line-height: 1.6;
}

.backup-card .panel-action-button {
  grid-column: 2;
  justify-self: start;
}

.panel-action-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border: 1px solid var(--border-strong);
  border-radius: 9px;
  color: var(--text-soft);
  background: var(--surface-solid);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
}

.panel-action-button:hover:not(:disabled) {
  border-color: rgba(var(--accent-rgb), 0.4);
  color: var(--accent);
  box-shadow: var(--shadow-sm);
}

.panel-action-button.primary {
  border-color: transparent;
  color: #fff;
  background: var(--accent);
  box-shadow: 0 6px 14px rgba(var(--accent-rgb), 0.22);
}

.panel-action-button.primary:hover:not(:disabled) {
  color: #fff;
  border-color: transparent;
  box-shadow: 0 8px 18px rgba(var(--accent-rgb), 0.28);
}

.panel-action-button.danger {
  border-color: color-mix(in srgb, var(--danger) 35%, transparent);
  color: var(--danger);
  background: transparent;
}

.panel-action-button.danger:hover:not(:disabled) {
  border-color: var(--danger);
  color: var(--danger);
  background: color-mix(in srgb, var(--danger) 8%, transparent);
}

.panel-action-button:disabled {
  opacity: 0.55;
  cursor: wait;
}

.visually-hidden-input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
}

.confirm-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 12px;
  padding: 11px 12px;
  border: 1px solid color-mix(in srgb, var(--warning) 30%, transparent);
  border-radius: var(--radius-control);
  background: color-mix(in srgb, var(--warning) 7%, transparent);
}

.confirm-banner.import-confirm {
  border-color: rgba(var(--accent-rgb), 0.28);
  background: rgba(var(--accent-rgb), 0.055);
}

.confirm-banner.danger-confirm {
  border-color: color-mix(in srgb, var(--danger) 30%, transparent);
  background: color-mix(in srgb, var(--danger) 6%, transparent);
}

.confirm-banner strong {
  display: block;
  color: var(--text);
  font-size: 11.5px;
  font-weight: 650;
  line-height: 1.55;
}

.confirm-banner p {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 10.5px;
  line-height: 1.6;
}

.confirm-actions {
  display: flex;
  align-items: center;
  flex: 0 0 auto;
  gap: 5px;
}

.danger-zone {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-top: 5px;
  padding: 12px;
  border: 1px dashed color-mix(in srgb, var(--danger) 30%, transparent);
  border-radius: var(--radius-control);
}

.danger-zone strong {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--text);
  font-size: 12px;
  font-weight: 650;
}

.danger-zone strong :deep(.anticon) {
  color: var(--danger);
}

.danger-zone p {
  margin: 3px 0 0;
  color: var(--muted);
  font-size: 10.5px;
  line-height: 1.6;
}

.danger-zone .panel-action-button {
  flex: 0 0 auto;
}

/* ---------- 关于 ---------- */
.about-hero {
  display: flex;
  align-items: center;
  gap: 17px;
  margin-bottom: 21px;
  padding: 17px;
  border: 1px solid var(--border);
  border-radius: var(--radius-panel);
  background: var(--soft-fill);
}

.about-mark {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 65px;
  height: 65px;
  border-radius: var(--radius-panel);
  color: #fff;
  font-family: 'Bahnschrift', 'Segoe UI Variable', sans-serif;
  font-size: 37px;
  font-weight: 800;
  letter-spacing: -0.04em;
  background: var(--accent);
  box-shadow: 0 13px 26px rgba(var(--accent-rgb), 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.35);
}

.about-hero h3 {
  margin: 3px 0 6px;
  color: var(--text);
  font-size: 22px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -0.03em;
}

.about-hero h3 small {
  display: inline-block;
  margin-left: 5px;
  padding: 2px 6px;
  border-radius: 6px;
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.1);
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0;
  vertical-align: middle;
}

.about-hero p {
  margin: 0;
  color: var(--text-soft);
  font-size: 12px;
  line-height: 1.75;
}

.about-feature-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 9px;
}

.about-feature {
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
}

.about-feature > span {
  display: grid;
  place-items: center;
  width: 29px;
  height: 29px;
  margin-bottom: 8px;
  border-radius: 9px;
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.09);
  font-size: 14px;
}

.about-feature strong {
  display: block;
  margin-bottom: 3px;
  color: var(--text);
  font-size: 12px;
  font-weight: 650;
}

.about-feature p {
  margin: 0;
  color: var(--muted);
  font-size: 10.5px;
  line-height: 1.7;
}

/* ---------- macOS 外观 ---------- */
.macos-tuning {
  display: flex;
  align-items: stretch;
  gap: 12px;
}

.macos-controls {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 9px;
  min-width: 0;
}

.macos-controls .token-row {
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  background: var(--soft-fill);
}

.macos-switch {
  padding: 9px 12px;
  border-radius: var(--radius-control);
}

.macos-switch .switch-copy small {
  font-size: 10px;
}

@container settings (max-width: 900px) {
  .settings-nav {
    flex-basis: 178px;
  }

  .grid-preview-panel {
    flex-basis: 234px;
  }

  .legend-item {
    gap: 5px;
  }

  .size-legend {
    gap: 4px;
  }

  .legend-copy small {
    font-size: 8.5px;
  }
}

@container settings (max-width: 760px) {
  .settings-shell {
    flex-direction: column;
    min-height: 0;
  }

  .settings-nav {
    flex: 0 0 auto;
    flex-direction: row;
    padding: 8px 10px;
    border-right: 0;
    border-bottom: 1px solid var(--border);
    overflow-x: auto;
  }

  .settings-nav-item {
    flex: 1 1 0;
    min-width: 0;
    min-height: 44px;
    padding: 6px 2px;
    text-align: center;
  }

  .settings-nav-copy small,
  .settings-nav-arrow {
    display: none;
  }

  .settings-nav-icon {
    display: none;
  }

  .settings-content {
    padding: 17px 17px 21px;
  }

  .grid-workbench {
    flex-direction: column;
  }

  .macos-tuning {
    flex-direction: column;
  }

  .grid-preview-panel {
    flex: 0 0 auto;
    width: 100%;
  }

  .backup-grid {
    grid-template-columns: 1fr;
  }

  .confirm-banner {
    align-items: flex-start;
    flex-direction: column;
  }
}

@container settings (max-width: 560px) {
  .settings-nav-copy strong {
    font-size: 13px;
  }

  .panel-heading {
    flex-wrap: wrap;
    gap: 6px;
  }

  .color-mode-grid,
  .dock-position-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .mode-option {
    gap: 4px;
    padding: 7px 4px;
  }

  .mode-option .mode-swatch {
    width: 28px;
    height: 28px;
    font-size: 14px;
  }

  .mode-option .mode-copy {
    font-size: 13px;
  }

  .appearance-fields {
    grid-template-columns: 1fr;
  }

  .wallpaper-box {
    align-items: stretch;
    flex-direction: column;
  }

  .wallpaper-preview {
    width: 100%;
    height: 96px;
  }

  .size-legend {
    grid-template-columns: 1fr 1fr;
    gap: 9px 6px;
  }

  .about-hero {
    flex-direction: column;
    gap: 11px;
  }

  .about-feature-grid {
    grid-template-columns: 1fr;
  }

  .data-stats {
    grid-template-columns: 1fr 1fr;
  }

  .data-stat:last-child {
    grid-column: 1 / -1;
  }

  .switch-row {
    align-items: flex-start;
  }

  .danger-zone {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>

<style>
.ytab-modal.settings-modal {
  pointer-events: none;
}

.ytab-modal.settings-modal .ant-modal {
  position: absolute;
  inset: 32px 32px auto auto;
  margin: 0;
  padding: 0;
  max-width: none;
  max-height: calc(100dvh - 64px);
  min-width: min(560px, calc(100dvw - 64px));
  min-height: min(420px, calc(100dvh - 64px));
  max-width: calc(100dvw - 64px);
  height: var(--settings-height);
  overflow: hidden;
  resize: both;
  transform: translate(var(--settings-drag-x, 0px), var(--settings-drag-y, 0px));
}

.ytab-modal.settings-modal .ant-modal.is-dragging {
  transition: none !important;
}

.ytab-modal.settings-modal .ant-modal-content {
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  height: 100%;
}

@media (max-width: 840px) {
  .ytab-modal.settings-modal .ant-modal {
    inset: 12px;
    max-width: calc(100dvw - 24px);
    max-height: calc(100dvh - 24px);
    min-width: 0;
    min-height: 0;
  }
}

.ytab-modal.settings-modal .ant-modal-body {
  container: settings / inline-size;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  padding: 0;
}

.ytab-modal.settings-modal .ant-modal-header {
  padding-bottom: 0;
}

.text-effect-grid {
  grid-template-columns: repeat(auto-fit, minmax(126px, 1fr)) !important;
}

.font-style-grid {
  grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
}

.font-style-swatch {
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.04em;
}

.text-effect-swatch-outline .text-effect-specimen {
  -webkit-text-stroke: 0.6px var(--desktop-halo);
  paint-order: stroke fill;
}

.text-effect-swatch-shadow .text-effect-specimen {
  text-shadow: 0 2px 4px var(--accent);
}

.wallpaper-credit {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  margin-top: 10px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}

.wallpaper-credit a {
  color: var(--accent);
  text-decoration: none;
}

.wallpaper-credit a:hover {
  text-decoration: underline;
}

.wallpaper-credit .wallpaper-error {
  color: var(--warning);
}

.smoothness-row.is-disabled {
  opacity: 0.42;
}

.clock-settings-block .switch-row {
  width: 100%;
}

.dock-settings-block {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.dock-settings-head {
  margin-bottom: 0;
}

.dock-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.dock-settings-options {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dock-position-label {
  margin: 10px 0 8px;
}

.dock-position-label strong {
  color: var(--text-soft);
  font-size: 13px;
  font-weight: 600;
}

.dock-position-grid {
  margin-bottom: 14px;
}

.dock-position-option {
  width: 100%;
  justify-content: space-between;
}

.dock-size-row {
  margin: 0;
}

.dock-suggest-count-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 9px 11px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  background: var(--soft-fill);
}

.dock-suggest-count-row .pref-label {
  gap: 2px;
}

.dock-suggest-count-row .token-control {
  gap: 8px;
}

.dock-suggest-count-row .token-control .ant-slider {
  flex: 1;
  margin: 5px 3px 8px;
}

.dock-manage-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 2px 2px 0;
}

.dock-manage-summary {
  display: flex;
  flex-direction: column;
  gap: 2px;
  color: var(--muted);
  font-size: 12px;
}

.dock-manage-summary small {
  color: var(--faint);
  font-size: 10.5px;
}

.browser-import-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 14px;
  padding: 15px 16px;
  margin: 0 0 14px;
  border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--border));
  border-radius: 16px;
  background: color-mix(in srgb, var(--accent) 7%, var(--panel-glass));
}

.browser-import-card.is-unavailable {
  border-color: var(--border);
  background: var(--soft-fill);
}

.browser-import-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 13px;
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  font-size: 21px;
}

.browser-import-copy {
  min-width: 0;
}

.browser-import-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.browser-import-title strong {
  color: var(--text);
  font-size: 14px;
}

.browser-import-badge {
  padding: 3px 7px;
  border-radius: 999px;
  color: var(--accent-ink, var(--text));
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: .04em;
}

.browser-import-copy p {
  margin: 5px 0 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.55;
}

.browser-import-button {
  white-space: nowrap;
}

.browser-import-preview {
  margin: -2px 0 14px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--panel-glass);
  box-shadow: 0 8px 24px color-mix(in srgb, #000 8%, transparent);
}

.browser-import-preview-heading,
.browser-import-preview-actions {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.browser-import-preview-heading strong,
.browser-import-preview-heading span {
  display: block;
}

.browser-import-preview-heading strong {
  color: var(--text);
  font-size: 13px;
}

.browser-import-preview-heading span,
.browser-import-preview-actions > span {
  margin-top: 4px;
  color: var(--muted);
  font-size: 11px;
}

.browser-import-close {
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 8px;
  color: var(--muted);
  background: transparent;
  cursor: pointer;
  font-size: 20px;
  line-height: 1;
}

.browser-import-close:hover {
  color: var(--text);
  background: var(--soft-fill);
}


.browser-import-preview-actions {
  align-items: center;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.browser-import-preview-actions > div {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

@container settings (max-width: 640px) {
  .browser-import-card {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .browser-import-button {
    grid-column: 1 / -1;
    justify-self: start;
  }

  .browser-import-preview-actions {
    align-items: stretch;
    flex-direction: column;
  }

  .browser-import-preview-actions > div {
    justify-content: flex-end;
  }
}

@container settings (max-width: 760px) {
  .font-style-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  }
}
</style>
