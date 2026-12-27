import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_VERSION,
  checkForUpdate,
  compareVersions,
  normalizeVersion,
} from '../src/utils/updateCheck.js';

test('normalizes and compares release versions', () => {
  assert.equal(normalizeVersion('v2.1'), '2.1.0');
  assert.equal(normalizeVersion('2.1.0-beta.2'), '2.1.0-beta.2');
  assert.equal(normalizeVersion('nope'), '');
  assert.equal(compareVersions('2.2.0', APP_VERSION) > 0, true);
  assert.equal(compareVersions('2.1.0', APP_VERSION), 0);
  assert.equal(compareVersions('2.1.0-beta.1', APP_VERSION) < 0, true);
});

test('checks the official version payload without trusting arbitrary links', async () => {
  const result = await checkForUpdate({
    fetchImpl: async (url, options) => {
      assert.match(url, /version\.json\?t=/);
      assert.equal(options.cache, 'no-store');
      return { ok: true, async json() { return { version: '2.2.0', download: 'https://bad.example/' }; } };
    },
  });
  assert.deepEqual(result, {
    currentVersion: APP_VERSION,
    latestVersion: '2.2.0',
    updateAvailable: true,
  });
});
