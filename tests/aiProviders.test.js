import test from 'node:test';
import assert from 'node:assert/strict';

import { AI_PROVIDERS, buildAiPromptUrl } from '../src/utils/aiProviders.js';

test('AI 平台入口会把完整问题编码到 q 参数', () => {
  const prompt = '请用三句话总结：A&B = 1\n第二行';
  const url = new URL(buildAiPromptUrl(AI_PROVIDERS[0], prompt));

  assert.equal(url.hostname, 'www.doubao.com');
  assert.equal(url.pathname, '/chat/');
  assert.equal(url.searchParams.get('q'), prompt);
});

test('空提示词不会生成空的预填参数，非法入口返回空字符串', () => {
  assert.equal(buildAiPromptUrl(AI_PROVIDERS[1], '   '), 'https://chat.deepseek.com/');
  assert.equal(buildAiPromptUrl({ url: 'not a url' }, '问题'), '');
  assert.equal(buildAiPromptUrl(null, '问题'), '');
});
