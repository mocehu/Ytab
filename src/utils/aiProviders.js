/**
 * 可从 Y-Tab 直接打开的 AI 平台入口。
 *
 * 各平台入口统一携带 q 参数，由聊天页把它作为待发送的提示词。
 * 参数由 URLSearchParams 编码，避免中文、换行和特殊字符破坏地址。
 */
export const AI_PROVIDERS = Object.freeze([
  { name: '豆包', url: 'https://www.doubao.com/chat/', promptParam: 'q' },
  { name: 'DeepSeek', url: 'https://chat.deepseek.com/', promptParam: 'q' },
  { name: '千问', url: 'https://www.qianwen.com/', promptParam: 'q' },
]);

export function buildAiPromptUrl(provider, prompt) {
  const baseUrl = String(provider?.url || '').trim();
  if (!baseUrl) return '';

  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    return '';
  }

  const question = String(prompt ?? '').trim();
  if (question) url.searchParams.set(provider.promptParam || 'q', question);
  return url.href;
}
