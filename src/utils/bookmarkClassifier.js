// 随包提供的标注标题样本。每个文件夹对应一类，不采集用户的书签作为训练数据。
// 中文以相邻双字、英文以完整单词为特征，允许没见过的标题组合命中同一主题。
const samples = {
  代码托管: ['合并分支与提交记录', '拉取请求和版本发布', 'git branch merge commits', 'pull request repository releases'],
  前端开发: ['响应式布局与组件库', '浏览器渲染和页面性能优化', '网页布局与样式组件', 'responsive layout grid components', 'web browser rendering styles'],
  后端与数据: ['服务端架构与缓存策略', '索引优化与查询性能', '分布式存储和事务处理', 'database query indexing performance', 'server backend caching transactions'],
  部署与运维: ['容器集群配置与监控', '持续集成和自动发布流水线', '云端镜像与负载均衡', 'container orchestration cluster monitoring', 'cloud deployment pipelines hosting'],
  开发工具: ['编辑器插件与调试断点', '终端命令和脚本调试', 'editor extensions debugging tools', 'terminal commands debugger plugins'],
  技术社区: ['开发者交流与技术问答', '开发者论坛与工程实践', 'developer community engineering discussion', 'coding questions developer forum'],
  对话助手: ['智能问答与聊天机器人', '多轮对话与智能助手', '对话机器人与提示词', 'chat assistant prompts', 'chatbot conversation assistant'],
  模型与平台: ['神经网络与向量检索', '模型推理与参数微调', '语言模型量化和推理加速', 'neural networks model inference', 'language model embeddings fine tuning'],
  生成与创作: ['提示词生成图像', '扩散模型绘图工作流', '智能生成海报与动画', 'diffusion image generation workflow', 'generative art image prompts'],
  设计工具: ['交互原型与界面绘制', '矢量绘图与画板工具', '界面组件与交互稿', 'wireframe prototype editor', 'interface prototyping vector tools'],
  灵感与作品: ['创意案例与品牌视觉', '海报作品与品牌案例', '视觉创意画廊', 'creative portfolio showcase', 'branding inspiration gallery'],
  图片与素材: ['高清图库与免版权照片', '矢量素材与高清图片下载', '免费插图和背景图集', 'free stock photos', 'royalty free illustrations images'],
  字体与配色: ['渐变色卡与调色盘', '字形排版与字库下载', '色彩搭配与色值转换', 'color palette generator', 'typography fonts typeface collection'],
  课程与考试: ['公开课与在线课堂', '真题解析与备考题库', '在线课堂与练习题', 'online courses lectures', 'exam preparation practice questions'],
  论文与研究: ['学术期刊与引用检索', '学术搜索和参考文献管理', '研究报告与期刊摘要', 'academic research citations', 'journal papers scholarly articles'],
  知识与阅读: ['在线书架与图书推荐', '书单推荐和书评', '知识库与百科全书', 'books library reviews', 'reading list encyclopedia'],
  语言与翻译: ['英语听力与口语练习', '双语例句和在线词典', '词汇记忆与发音练习', 'dictionary pronunciation vocabulary', 'language translation grammar'],
  文档与笔记: ['在线协同文档编辑', '思维导图与知识管理', '随手记录与双向链接', 'shared documents spreadsheets', 'notes writing markdown editor'],
  日程与协作: ['团队任务与进度看板', '项目计划和排期管理', '日程安排与团队协同', 'team task board planning', 'project calendar scheduling'],
  邮箱: ['收件箱和未读邮件', '新建邮件与通讯录', 'email inbox messages', 'webmail compose mail'],
  云盘与文件: ['文件传输与云端备份', '文件共享与同步空间', '云存储与共享链接', 'cloud storage sync', 'file sharing transfer backup'],
  新闻媒体: ['时事热点与全球报道', '国际时事要闻速递', 'breaking news headlines', 'world events coverage'],
  科技商业: ['商业观察与行业动态', '初创企业与创投快讯', '数码产品评测', 'technology startup stories', 'business trends product reviews'],
  视频与直播: ['在线直播间与精彩回放', '短片频道与热门播放', 'live streaming channels', 'video clips broadcast'],
  电影与剧集: ['院线新片与影评', '热门剧集与追剧片单', '影视剧集与观影评分', 'movie ratings cinema', 'tv series episodes films'],
  音乐与播客: ['歌单推荐与专辑排行', '电台节目与有声播客', '在线听歌与歌词搜索', 'music playlists albums', 'podcast episodes radio'],
  游戏: ['主机游戏与玩家社区', '通关攻略与角色装备', 'gaming walkthrough guides', 'game reviews console players'],
  社交平台: ['好友动态与关注列表', '个人主页与粉丝动态', 'social network friends', 'profile followers feed'],
  论坛与聊天: ['小组讨论与热门帖子', '群聊消息与讨论区', '聊天频道与群组', 'forum threads discussion', 'group chat messages'],
  购物: ['限时折扣与优惠券', '商品比价与购物车', '商城好物与促销折扣', 'shopping cart coupons', 'discount deals store prices'],
  出行与住宿: ['航班查询与机票预订', '酒店预订与民宿比价', '出行路线与景点攻略', 'hotel booking flights', 'travel routes accommodation'],
  餐饮与服务: ['家常菜谱与美食做法', '餐厅推荐与外卖点餐', '菜谱食材与烘焙', 'restaurant delivery menu', 'cooking recipes ingredients'],
  银行与支付: ['转账汇款与账户余额', '信用卡账单与还款', 'online banking payments', 'credit card bills transfer'],
  行情与投资: ['基金净值与收益排行', '证券市场与大盘走势', '指数行情与基金定投', 'stock market prices', 'investment funds portfolio'],
};

function tokenize(text) {
  const tokens = new Set();
  const normalized = text.slice(0, 512).normalize('NFKC').toLowerCase();
  for (const word of normalized.match(/[a-z0-9]+|\p{Script=Han}+/gu) || []) {
    if (/^[a-z0-9]/.test(word)) {
      if (/^[a-z][a-z0-9]+$/.test(word)) tokens.add(word);
      continue;
    }
    const chars = Array.from(word);
    for (let i = 1; i < chars.length; i++) tokens.add(chars[i - 1] + chars[i]);
  }
  return tokens;
}

// 监督式最近质心分类器。首次需要时才从样本拟合 TF-IDF 权重，按特征倒排，
// 之后预测只访问与输入有重叠的类别。模型和推断都不依赖网络或浏览器 API。
function train() {
  const index = new Map();
  const documents = Object.values(samples).flat().length;
  for (const [folder, examples] of Object.entries(samples)) {
    for (const example of examples) {
      for (const token of tokenize(example)) {
        if (!index.has(token)) index.set(token, { count: 0, weights: new Map() });
        const term = index.get(token);
        term.count++;
        term.weights.set(folder, (term.weights.get(folder) || 0) + 1);
      }
    }
  }
  const norms = new Map();
  for (const term of index.values()) {
    term.idf = Math.log((1 + documents) / (1 + term.count));
    for (const [folder, count] of term.weights) {
      const weight = count * term.idf;
      term.weights.set(folder, weight);
      norms.set(folder, (norms.get(folder) || 0) + weight ** 2);
    }
  }
  for (const term of index.values()) {
    for (const [folder, weight] of term.weights) {
      term.weights.set(folder, weight / Math.sqrt(norms.get(folder)));
    }
  }
  return index;
}

let model;
export function predictBookmarkFolder(title, directory = '') {
  model ??= train();
  const scores = new Map();
  const words = tokenize(title);
  let norm = 0;
  for (const token of new Set([...words, ...tokenize(directory)])) {
    const term = model.get(token);
    if (!term) continue;
    const weight = term.idf * (words.has(token) ? 1 : 0.5);
    norm += weight ** 2;
    for (const [folder, value] of term.weights) {
      const score = scores.get(folder) || { folder, hits: [], dot: 0 };
      score.hits.push(token);
      score.dot += value * weight;
      scores.set(folder, score);
    }
  }
  const [best, next] = [...scores.values()].sort((a, b) => b.dot - a.dot);
  // 单一特征、余弦相似度低或两个主题接近时放弃预测，交回原有兜底逻辑。
  if (!best || best.hits.length < 2) return null;
  if (best.dot / Math.sqrt(norm) < 0.21 || (next && best.dot < 1.5 * next.dot)) return null;
  // “浏览器”这种三字短语会产生两个重叠特征，仍只有一个线索。
  if (best.hits.length === 2 && best.hits.every(token => /^\p{Script=Han}/u.test(token))) {
    const [a, b] = best.hits;
    if (a.endsWith(Array.from(b)[0]) || b.endsWith(Array.from(a)[0])) return null;
  }
  return best.folder;
}
