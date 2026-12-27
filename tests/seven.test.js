import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesSearchText, searchTextVariants } from '../src/utils/pinyin.js';
import { readEngines, searchUrl } from '../src/utils/searchEngines.js';
import { searchLibrary } from '../src/utils/library.js';

test('中文标题支持完整拼音、首字母和多音字的本地检索', () => {
  assert.deepEqual(searchTextVariants('中文收藏'), ['中文收藏', 'zhongwenshoucang', 'zwsc']);
  assert.equal(matchesSearchText('中文收藏', 'zhongwen'), true);
  assert.equal(matchesSearchText('中文收藏', 'zwsc'), true);
  assert.equal(matchesSearchText('重庆旅行', 'chongqing'), true);
  assert.equal(matchesSearchText('重庆旅行', 'cqlx'), true);
  assert.equal(matchesSearchText('中文收藏', '不存在'), false);
});

test('书签搜索把中文名称、原目录和分类都交给拼音匹配', () => {
  const rows = [{
    id: 1,
    name: '中文收藏',
    url: 'https://example.test/docs',
    category: '开发工具',
    sources: [{ path: '工作 / 文档' }],
  }];
  const groups = new Map();
  assert.equal(searchLibrary(rows, 'zwsc', groups).length, 1);
  assert.equal(searchLibrary(rows, 'gongju', groups).length, 1);
  assert.equal(searchLibrary(rows, 'wendang', groups).length, 1);
});

test('自定义搜索引擎模板编码查询并拒绝动态主机、凭证和无占位符', () => {
  assert.equal(searchUrl('https://search.example/s?q=%s', 'a b&c'), 'https://search.example/s?q=a%20b%26c');
  assert.equal(searchUrl('https://search.example/{query}#x', '中文'), 'https://search.example/%E4%B8%AD%E6%96%87#x');
  for (const template of [
    'https://search.example/',
    'javascript:alert(1)%s',
    'https://%s.example/search',
    'https://user:pass@search.example/?q=%s',
    'ftp://search.example/?q=%s',
  ]) assert.equal(searchUrl(template, 'test'), '');
});

test('自定义搜索引擎读取时去重并丢弃损坏记录', () => {
  const value = JSON.stringify([
    { id: 'custom-one', label: '一个', template: 'https://one.example/?q=%s' },
    { id: 'custom-one', label: '重复', template: 'https://two.example/?q=%s' },
    { id: 'custom-bad', label: '', template: 'https://bad.example/?q=%s' },
    { id: 'custom-two', label: '两个', template: 'https://two.example/?q={query}' },
  ]);
  assert.deepEqual(readEngines(value), [
    { id: 'custom-one', label: '一个', template: 'https://one.example/?q=%s' },
    { id: 'custom-two', label: '两个', template: 'https://two.example/?q={query}' },
  ]);
  assert.deepEqual(readEngines('not-json'), []);
});
