import { normalizeUrl, suggestBookmarkName } from './link.js';
import { predictBookmarkFolder } from './bookmarkClassifier.js';

/**
 * Chrome 收藏夹读取与本地分类。优先使用明确的站点和标题规则，
 * 未命中时让随包的文本分类器根据标题和原目录补充建议。
 *
 * 这里故意不调用远程模型或第三方服务。分类只使用网址、标题和原收藏夹路径，
 * 这样导入过程可以离线完成，也不会把用户的收藏夹内容发到网络上。
 */
// 每行定义桌面、文件夹、主机名和关键词。综合门户只匹配用途明确的子站。
export const CATEGORY_RULES = [
  ['开发', '代码托管', 'github.com gitlab.com gitee.com bitbucket.org', 'github gitlab gitee 代码仓库 开源项目 源码'],
  ['开发', '前端开发', 'developer.mozilla.org developer.chrome.com vuejs.org react.dev vite.dev tailwindcss.com codepen.io', '前端 vue react javascript typescript html css webpack 小程序'],
  ['开发', '后端与数据', 'python.org spring.io mysql.com postgresql.org redis.io rust-lang.org', '后端 数据库 mysql redis python java golang springboot sql'],
  ['开发', '部署与运维', 'vercel.com docker.com kubernetes.io netlify.com cloudflare.com aliyun.com cloud.tencent.com', '运维 部署 云服务器 devops docker linux nginx'],
  ['开发', '开发工具', 'npmjs.com pypi.org postman.com jetbrains.com code.visualstudio.com', '开发工具 接口调试 api npm vscode 编译器'],
  ['开发', '技术社区', 'stackoverflow.com csdn.net juejin.cn v2ex.com segmentfault.com cnblogs.com', '编程 程序员 算法 技术博客'],
  ['AI', '对话助手', 'chatgpt.com chat.openai.com claude.ai gemini.google.com doubao.com kimi.com kimi.moonshot.cn deepseek.com perplexity.ai', 'chatgpt deepseek claude ai助手'],
  ['AI', '模型与平台', 'openai.com huggingface.co modelscope.cn anthropic.com ollama.com aistudio.google.com', '机器学习 深度学习 llm huggingface 模型训练 大模型 人工智能'],
  ['AI', '生成与创作', 'midjourney.com runwayml.com suno.com civitai.com', 'ai绘画 文生图 文生视频 midjourney stable diffusion'],
  ['设计', '设计工具', 'figma.com canva.com sketch.com adobe.com mastergo.com', '设计工具 原型设计 figma sketch'],
  ['设计', '灵感与作品', 'dribbble.com behance.net pinterest.com zcool.com.cn', '设计 灵感 作品集 ui ux'],
  ['设计', '图片与素材', 'unsplash.com pixabay.com freepik.com pexels.com', '素材 图片 壁纸 摄影 插画'],
  ['设计', '字体与配色', 'coolors.co fonts.google.com iconfont.cn flaticon.com', '配色 色板 字体 图标 iconfont'],
  ['学习', '课程与考试', 'coursera.org edx.org udemy.com mooc.cn icourse163.org khanacademy.org', '学习 教程 课程 教育 培训 考试 考研 网课'],
  ['学习', '论文与研究', 'scholar.google.com arxiv.org cnki.net pubmed.ncbi.nlm.nih.gov', '论文 科研 期刊 文献 学术'],
  ['学习', '知识与阅读', 'wikipedia.org zhihu.com baike.baidu.com weread.qq.com book.douban.com', '百科 知识 阅读 读书 电子书'],
  ['学习', '语言与翻译', 'translate.google.com deepl.com fanyi.baidu.com youdao.com', '翻译 单词 词典 英语 日语'],
  ['办公', '文档与笔记', 'notion.so notion.site docs.google.com docs.qq.com office.com wps.cn yuque.com', '笔记 在线文档 表格 幻灯片 办公 excel word ppt'],
  ['办公', '日程与协作', 'trello.com slack.com feishu.cn larksuite.com todoist.com calendar.google.com teams.microsoft.com zoom.us', '日历 待办 会议 协作 项目管理'],
  ['办公', '邮箱', 'mail.qq.com mail.163.com mail.google.com outlook.live.com outlook.office.com', '邮箱 邮件 gmail email'],
  ['办公', '云盘与文件', 'drive.google.com pan.baidu.com aliyundrive.com alipan.com dropbox.com onedrive.live.com', '网盘 云盘 文件传输 文件共享'],
  ['资讯', '新闻媒体', 'thepaper.cn news.qq.com news.163.com news.google.com reuters.com bbc.com', '新闻 资讯 日报 周刊 热点 媒体'],
  ['资讯', '科技商业', '36kr.com ifanr.com huxiu.com ithome.com techcrunch.com', '科技新闻 创业资讯 数码资讯'],
  ['影音娱乐', '视频与直播', 'youtube.com youtu.be bilibili.com b23.tv v.qq.com twitch.tv douyu.com huya.com douyin.com', '视频 直播 up主'],
  ['影音娱乐', '电影与剧集', 'netflix.com movie.douban.com iqiyi.com youku.com imdb.com', '电影 电视剧 影视 动漫 番剧'],
  ['影音娱乐', '音乐与播客', 'spotify.com music.163.com y.qq.com music.youtube.com music.apple.com', '音乐 播客 歌曲 歌单'],
  ['影音娱乐', '游戏', 'steampowered.com steamcommunity.com epicgames.com', '游戏 steam 电竞'],
  ['社交', '社交平台', 'weibo.com twitter.com x.com facebook.com instagram.com xiaohongshu.com', '社交 微博 朋友圈'],
  ['社交', '论坛与聊天', 'reddit.com discord.com t.me telegram.org tieba.baidu.com douban.com', '社区 论坛 群组 聊天'],
  ['生活', '购物', 'taobao.com tmall.com jd.com pinduoduo.com amazon.com amazon.cn 1688.com', '购物 优惠 商品 商城 电商'],
  ['生活', '出行与住宿', 'ctrip.com 12306.cn booking.com airbnb.com maps.google.com amap.com', '旅行 旅游 酒店 机票 火车票 地图'],
  ['生活', '餐饮与服务', 'meituan.com dianping.com', '美食 外卖 餐厅 生活服务'],
  ['金融', '银行与支付', 'alipay.com bankofchina.com icbc.com.cn cmbchina.com', '银行 支付 保险'],
  ['金融', '行情与投资', 'eastmoney.com finance.yahoo.com tradingview.com finance.qq.com xueqiu.com', '金融 股票 基金 投资 理财 证券'],
];

const broadTerms = new Set(['学习', '教程', '课程', '培训', '笔记', '设计', '视频', '社区', 'github', 'gitlab', 'gitee']);
const domains = new Map();
const desktopByFolder = new Map();
const topics = CATEGORY_RULES.map(([desktop, folder, hosts, keywords]) => {
  desktopByFolder.set(folder, desktop);
  for (const host of hosts.split(' ')) domains.set(host, { desktop, folder });
  const patterns = keywords.split(' ').map((term) => ({
    broad: broadTerms.has(term),
    regex: /[a-z]/.test(term)
      ? new RegExp(`(?:^|[^a-z0-9])${term}(?![a-z0-9])`, 'i')
      : new RegExp(term),
  }));
  return { desktop, folder, patterns };
});

/** Chrome 扩展页可用，普通网页或 PWA 页面不可用。 */
export function isChromeBookmarksAvailable() {
  return Boolean(globalThis.chrome?.bookmarks?.getTree || (globalThis.chrome?.runtime?.id && globalThis.chrome?.permissions?.request));
}

function flattenBookmarkTree(nodes, parentPath = '', output = []) {
  for (const node of nodes || []) {
    const title = String(node?.title || '').trim();
    const path = title ? (parentPath ? `${parentPath} / ${title}` : title) : parentPath;
    if (typeof node?.url === 'string') {
      const url = normalizeUrl(node.url);
      output.push({
        browserId: String(node.id ?? ''),
        url: node.url,
        name: title || suggestBookmarkName(url) || '无标题',
        sourcePath: parentPath,
      });
    }
    if (Array.isArray(node?.children)) flattenBookmarkTree(node.children, path, output);
  }
  return output;
}

/** 读取 Chrome 的全部收藏夹节点，并把嵌套文件夹展开为带来源路径的书签列表。 */
export async function readChromeBookmarks({ includeInvalid = false } = {}) {
  if (!globalThis.chrome?.bookmarks?.getTree && isChromeBookmarksAvailable()) {
    const granted = await globalThis.chrome.permissions.request({ permissions: ['bookmarks'] });
    if (!granted) throw new Error('未授权读取收藏夹。可重试或选择导出的 HTML 文件');
  }
  if (!isChromeBookmarksAvailable()) {
    return Promise.reject(new Error('当前页面没有 Chrome 收藏夹权限，请先加载 Y-Tab 扩展。'));
  }
  return new Promise((resolve, reject) => {
    globalThis.chrome.bookmarks.getTree((tree) => {
      const runtimeError = globalThis.chrome.runtime?.lastError;
      if (runtimeError) {
        reject(new Error(runtimeError.message || '读取 Chrome 收藏夹失败'));
        return;
      }
      const entries = flattenBookmarkTree(tree);
      resolve(includeInvalid ? entries : entries.filter(entry => normalizeUrl(entry.url)));
    });
  });
}

// 内容平台可以承载多个主题，例如同为 B 站视频的编程课、电影和音乐。
const contentHosts = new Set([
  'github.com', 'gitlab.com', 'gitee.com', 'stackoverflow.com', 'csdn.net', 'juejin.cn',
  'segmentfault.com', 'cnblogs.com', 'zhihu.com', 'bilibili.com', 'youtube.com', 'youtu.be',
]);
const genericFolders = /^(书签栏|收藏夹栏|其他书签|其它书签|移动设备书签|收藏夹|bookmarks bar|other bookmarks|mobile bookmarks|favorites bar|其他|待整理)$/i;

export function sourceFolder(entry) {
  const leaf = String(entry.sourcePath || '').split(' / ').at(-1).trim();
  return genericFolders.test(leaf) ? '' : leaf;
}

function matchTopic(title, leaf, parents) {
  let best = null;
  let high = 0;
  for (const { desktop, folder, patterns } of topics) {
    let score = 0;
    let reason = '';
    for (const { regex, broad } of patterns) {
      if (regex.test(title)) { score += broad ? 3 : 6; reason = '标题'; }
      if (regex.test(leaf)) { score += broad ? 2 : 4; reason ||= '原目录'; }
      else if (regex.test(parents)) { score += 1; reason ||= '上级目录'; }
    }
    if (score > high) {
      best = { desktop, folder, reason };
      high = score;
    } else if (score === high) best = null;
  }
  return high >= 3 ? best : null;
}

/** 优先匹配最具体的子站。模型只看标题和原目录，不从网址路径或参数猜测用途。 */
export function categorizeBrowserBookmark(entry) {
  let host = '';
  try {
    host = new URL(entry.url).hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  } catch { /* 单独调用时仍可按标题归类。 */ }
  let site;
  for (let suffix = host; suffix; suffix = suffix.split('.').slice(1).join('.')) {
    if (!domains.has(suffix)) continue;
    site = { ...domains.get(suffix), reason: suffix };
    if (!contentHosts.has(suffix)) return site;
    break;
  }

  const path = String(entry.sourcePath || '').split(' / ').map((part) => part.trim()).filter(Boolean);
  const leaf = path.pop() || '';
  // 无标题的书签有时以完整 URL 或主机名作标题，避免把路径和参数当作正文。
  const rawTitle = String(entry.name || '').trim().toLowerCase();
  const title = rawTitle === host ? '' : rawTitle.replace(/https?:\/\/\S+/g, '');
  let topic = matchTopic(title, leaf, path.join(' '));
  if (!topic) {
    const folder = predictBookmarkFolder(title, sourceFolder(entry));
    const desktop = desktopByFolder.get(folder);
    if (desktop) topic = { desktop, folder, reason: '本地 AI', viaAI: true };
  }
  // 技术站点仍归开发桌面，能识别前后端、部署等主题时再细分文件夹。
  if (site?.desktop === '开发' && topic?.desktop !== '开发') return site;
  if (topic || site) return topic || site;
  return { desktop: '待整理', folder: sourceFolder(entry), host, reason: '需核对' };
}
