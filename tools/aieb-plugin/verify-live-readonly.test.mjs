import test from 'node:test';
import assert from 'node:assert/strict';
import { verify } from './verify-live-readonly.mjs';
test('one GET per service, no credentials or records in results', async () => {
  const calls = [];
  const result = await verify({
    AIEB_READONLY_URL: 'https://a.example/v1/readonly-smoke', AIEB_READONLY_TOKEN: 'secret-a',
    SECOM_READONLY_URL: 'https://s.example/v1/readonly-smoke', SECOM_READONLY_TOKEN: 'secret-s',
    BLUECLOUD_USERNAME: 'secret-user', BLUECLOUD_PIN: 'secret-pin'
  }, async (url, options) => {
    calls.push(options.method);
    const service = calls.length === 1 ? 'aieb' : 'secom';
    return { ok: true, status: 200, json: async () => service === 'aieb' && calls.length === 1 || calls.length === 2
      ? { service, schema: 1, ok: true } : { payload: { notes: [{ text: 'private' }] } } };
  });
  assert.deepEqual(calls, ['GET', 'GET', 'GET']);
  assert.ok(result.every(x => x.result === 'pass'));
  assert.doesNotMatch(JSON.stringify(result), /secret|private/);
});
test('missing or unsafe configuration never fetches', async () => {
  const result = await verify({ AIEB_READONLY_URL: 'http://evil.example/v1/readonly-smoke', AIEB_READONLY_TOKEN: 'secret' }, () => { throw Error('unexpected'); });
  assert.ok(result.every(x => x.result === 'unconfigured'));
});
test('invalid response and network errors are sanitized', async () => {
  const result = await verify({ AIEB_READONLY_URL: 'https://a.example/v1/readonly-smoke', AIEB_READONLY_TOKEN: 'secret' }, async () => ({ ok: true, status: 200, json: async () => ({ secret: 'private' }) }));
  assert.equal(result[0].result, 'fail');
  assert.doesNotMatch(JSON.stringify(result), /secret|private/);
});
