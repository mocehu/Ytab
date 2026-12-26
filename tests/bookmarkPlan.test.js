import test from 'node:test';
import assert from 'node:assert/strict';
import { categorizeBrowserBookmark, readChromeBookmarks } from '../src/utils/browserBookmarks.js';
import { planBookmarkImport } from '../src/utils/bookmarkPlan.js';

const entry = (url, name = '收藏', sourcePath = '书签栏') => ({ url, name, sourcePath });
const repos = (n) => Array.from({ length: n }, (_, i) => entry(`https://github.com/test/repo-${i}`));

test('本地 AI 补全陌生站点和内容平台的中英文标题，使用的标题不同于训练样本', () => {
  for (const [name, desktop, folder] of [
    ['从零搭建响应式布局', '开发', '前端开发'],
    ['Cloud deployments and container monitoring', '开发', '部署与运维'],
    ['品牌视觉案例精选', '设计', '灵感与作品'],
    ['主题渐变调色盘', '设计', '字体与配色'],
    ['语言模型推理加速', 'AI', '模型与平台'],
    ['多轮对话提示词', 'AI', '对话助手'],
    ['Cloud sync & backup', '办公', '云盘与文件'],
    ['世界各地的航班预订', '生活', '出行与住宿'],
    ['World news coverage', '资讯', '新闻媒体'],
    ['信用卡自动还款', '金融', '银行与支付'],
    ['Online exam preparation', '学习', '课程与考试'],
    ['Music albums', '影音娱乐', '音乐与播客'],
    ['Group chat threads', '社交', '论坛与聊天'],
  ]) {
    const prediction = categorizeBrowserBookmark(entry('https://example.test/article', name));
    assert.deepEqual([prediction.desktop, prediction.folder, prediction.reason], [desktop, folder, '本地 AI'], name);
  }
  assert.equal(categorizeBrowserBookmark(entry('https://youtu.be/1', '响应式布局细节')).folder, '前端开发');
  assert.equal(categorizeBrowserBookmark(entry('https://example.test/', '资料', '书签栏 / 项目进度看板')).folder, '日程与协作');
});

test('规则优先，弱证据与冲突不强猜，网址参数不参与本地模型推断', () => {
  const title = '品牌视觉案例精选';
  for (const [url, name, folder] of [
    ['https://www.figma.com/', title, '设计工具'],
    ['https://github.com/x/y', title, '代码托管'],
    ['https://example.test/', 'Python ' + title, '后端与数据'],
  ]) {
    const result = categorizeBrowserBookmark(entry(url, name));
    assert.equal(result.folder, folder);
    assert.ok(!result.viaAI);
  }
  for (const name of ['收藏', '浏览器', 'https://example.test/cloud/sync?q=backup', 'stock photos prices', 'music playlists stock prices', '最新推荐']) {
    const result = categorizeBrowserBookmark(entry('https://example.test/cloud/sync?q=backup', name));
    assert.equal(result.desktop, '待整理', name);
  }
});

test('AI 分类预览只统计新增建议，不重复计数或修改原始收藏', () => {
  const rows = [
    entry('https://a.test/', '云端同步与文件备份'), entry('https://a.test', '重复'),
    entry('https://b.test/', '多轮对话提示词'), entry('https://figma.com/'), entry('https://c.test/'),
  ];
  const original = structuredClone(rows);
  const plan = planBookmarkImport(rows, [], [], [rows[2]]);
  assert.deepEqual([plan.count, plan.skipped, plan.aiCount], [3, 2, 1]);
  const inferred = plan.desktops.find(page => page.name === '办公').folders[0];
  assert.equal(inferred.name, '云盘与文件');
  assert.equal(inferred.entries[0].reason, '本地 AI');
  assert.equal(plan.desktops.at(-1).topic, '待整理');
  assert.deepEqual(rows, original);
});

test('优先识别用途明确的子站，避免目录和父域遮盖', () => {
  for (const [host, desktop, folder] of [
    ['www.figma.com', '设计', '设计工具'],
    ['v.qq.com', '影音娱乐', '视频与直播'],
    ['news.qq.com', '资讯', '新闻媒体'],
    ['mail.qq.com', '办公', '邮箱'],
    ['docs.qq.com', '办公', '文档与笔记'],
    ['music.youtube.com', '影音娱乐', '音乐与播客'],
    ['chat.openai.com', 'AI', '对话助手'],
  ]) {
    const result = categorizeBrowserBookmark(entry(`https://${host}/`, '学习教程', '书签栏 / 前端'));
    assert.deepEqual([result.desktop, result.folder], [desktop, folder], host);
  }
});

test('内容平台细分主题，低信息量词、URL 与英文子串不会抢占分类', () => {
  for (const [input, folder] of [
    [entry('https://bilibili.com/video/x', 'Python 视频教程'), '后端与数据'],
    [entry('https://github.com/x/y', 'GitHub - Vue 组件'), '前端开发'],
    [entry('https://example.org/', '前端笔记'), '前端开发'],
    [entry('https://example.org/', '资料', '书签栏 / 论文'), '论文与研究'],
  ]) assert.equal(categorizeBrowserBookmark(input).folder, folder);
  for (const title of ['Build a capital city', '文档', '新闻 购物']) {
    assert.equal(categorizeBrowserBookmark(entry('https://notgithub.com/api/ui', title)).desktop, '待整理');
  }
});

test('读取 Chrome 嵌套收藏，保留来源目录，过滤非网页地址', async (t) => {
  const original = globalThis.chrome;
  t.after(() => { globalThis.chrome = original; });
  globalThis.chrome = { bookmarks: { getTree(done) {
    done([{ title: '书签栏', children: [{ title: '独立项目', children: [
      { id: '1', url: 'https://example.org' }, { url: 'chrome://settings/' },
    ] }] }]);
  } } };
  const entries = await readChromeBookmarks();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].sourcePath, '书签栏 / 独立项目');
  assert.equal(entries[0].name, 'example.org');
  assert.equal(planBookmarkImport(entries, [], [], []).desktops[0].folders[0].name, '独立项目');
});

test('预览先去重，同批和本地重复都不占位置，不创建空桌面', () => {
  const items = [entry('https://figma.com'), entry('https://github.com'), entry('https://github.com/')];
  const plan = planBookmarkImport(items, [], [], [entry('https://figma.com/')]);
  assert.equal(plan.count, 1);
  assert.equal(plan.skipped, 2);
  assert.deepEqual(plan.desktops.map((page) => page.name), ['开发']);
  assert.equal(planBookmarkImport(items, [], [], items).desktops.length, 0);
});

test('按桌面复用同名文件夹，计入原有书签，隐藏文件夹不接收新增项', () => {
  const pages = [
    { id: 'main', name: '主桌面', items: [{ type: 'folder', groupId: 1 }], hiddenIds: [] },
    { id: 'dev', name: '工程', topic: '开发', items: [{ type: 'folder', groupId: 2 }], hiddenIds: [3] },
  ];
  const groups = [{ id: 1, name: '代码托管' }, { id: 2, name: '代码托管' }, { id: 3, name: '代码托管 · 2' }];
  const urls = Array.from({ length: 8 }, (_, i) => ({ group_id: 2, url: `https://example.org/${i}` }));
  const [page] = planBookmarkImport(repos(12), pages, groups, urls).desktops;
  assert.equal(page.id, 'dev');
  assert.equal(page.name, '工程');
  assert.equal(page.folders[0].id, 2);
  assert.deepEqual(page.folders.map((folder) => folder.entries.length), [1, 9, 2]);
  assert.equal(page.folders[1].name, '代码托管 · 3');
});

test('拆分已有收藏不按 URL 丢弃原书签，保留顺序和 ID', () => {
  const records = Array.from({ length: 20 }, (_, id) => ({ ...entry('https://github.com/'), id, group_id: 12 }));
  const [page] = planBookmarkImport(records, [], [], records, 12).desktops;
  assert.deepEqual(page.folders.map((folder) => folder.entries.length), [9, 9, 2]);
  assert.deepEqual(page.folders.flatMap((folder) => folder.entries.map((item) => item.id)), records.map((item) => item.id));
});

test('大主题先按原目录和主机细分，后续小批次仍能匹配已细分的文件夹', () => {
  const entries = repos(12).map((item, i) => ({ ...item, sourcePath: i < 6 ? '书签栏 / 项目甲' : '书签栏 / 项目乙' }));
  const [dev] = planBookmarkImport(entries, [], [], []).desktops;
  assert.deepEqual(dev.folders.map((folder) => folder.name), ['代码托管 · 项目甲', '代码托管 · 项目乙']);
  const page = { id: 'dev', name: '开发', items: [{ type: 'folder', groupId: 1 }], hiddenIds: [] };
  const group = { id: 1, name: dev.folders[0].name };
  const [again] = planBookmarkImport(entries.slice(0, 1), [page], [group], []).desktops;
  assert.equal(again.folders[0].id, 1);
  const sites = [...repos(6), ...repos(6).map((item) => entry(item.url.replace('github', 'gitlab')))];
  const [mixed] = planBookmarkImport(sites, [], [], []).desktops;
  assert.deepEqual(mixed.folders.map((folder) => folder.name), ['代码托管 · github.com', '代码托管 · gitlab.com']);
});

test('大批量导入不超限且每条只出现一次', () => {
  const plan = planBookmarkImport(repos(1000), [], [], []);
  const folders = plan.desktops[0].folders;
  assert.equal(folders.length, 112);
  assert(folders.every((folder) => folder.entries.length <= 9));
  assert.equal(new Set(folders.flatMap((folder) => folder.entries.map((item) => item.url))).size, 1000);
});
