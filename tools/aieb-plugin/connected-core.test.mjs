import test from 'node:test';
import assert from 'node:assert/strict';
import { createConnections, connectionTools } from './connected-core.mjs';

test('unconfigured services report disconnected without fetching', async () => {
  const call = createConnections({ env: {}, fetchImpl: () => { throw Error('unexpected'); } });
  const result = await call('aieb_connections_status');
  assert.equal(result.secom.connected, false);
  assert.equal(result.bluecloud.connected, false);
});
test('Secom uses a separate bearer token and read-only schedule', async () => {
  const requests = [];
  const call = createConnections({
    env: { AIEB_SECOM_MCP_URL: 'https://example.com/mcp', AIEB_SECOM_MCP_TOKEN: 'sck_' + 'a'.repeat(30) },
    fetchImpl: async (url, opts) => {
      requests.push([url, opts]);
      return { ok: true, json: async () => ({ result: { structuredContent: { events: [] } } }) };
    },
  });
  assert.deepEqual(await call('aieb_secom_schedule', { days: 7 }), { events: [] });
  const payload = JSON.parse(requests[0][1].body);
  assert.equal(payload.params.name, 'list_schedule');
  assert.equal(payload.params.arguments.days, 7);
  assert.ok(requests[0][1].headers.Authorization.startsWith('Bearer sck_'));
  await assert.rejects(call('aieb_secom_schedule', { days: 999 }));
});
test('rejects untrusted URL forms before sending credentials', async () => {
  for (const url of ['http://example.com/mcp', 'https://example.com/mcp/secret', 'https://u:p@example.com/mcp', 'https://example.com/mcp?token=secret']) {
    const call = createConnections({ env: { AIEB_SECOM_MCP_URL: url, AIEB_SECOM_MCP_TOKEN: 'sck_' + 'a'.repeat(30) },
      fetchImpl: () => { throw Error('must not fetch'); } });
    await assert.rejects(call('aieb_secom_schedule'), /주소/);
  }
});
test('BlueCloud requires explicit note access and never returns session', async () => {
  let fetched = false;
  const env = { AIEB_BLUECLOUD_SESSION_FILE: '/test' };
  const call = createConnections({ env, read: async () => JSON.stringify({ username: 'user', pin: '1234' }),
    fetchImpl: async url => {
      fetched = true;
      assert.equal(url.hostname, 'cloud-account-storage.imdisablebutgodisable.workers.dev');
      assert.equal(url.searchParams.get('appId'), 'aieb_notes_v1');
      return { ok: true, json: async () => ({ payload: { notes: [{ text: 'hello' }] } }) };
    } });
  await assert.rejects(call('aieb_bluecloud_notes'));
  assert.equal(fetched, false);
  env.AIEB_ALLOW_BLUECLOUD_NOTES = '1';
  const result = await call('aieb_bluecloud_notes');
  assert.deepEqual(result, { total: 1, notes: [{ text: 'hello' }] });
  assert.ok(!JSON.stringify(result).includes('1234'));
});
test('network error cannot leak URL or PIN', async () => {
  const call = createConnections({ env: { AIEB_BLUECLOUD_SESSION_FILE: '/test', AIEB_ALLOW_BLUECLOUD_NOTES: '1' },
    read: async () => JSON.stringify({ username: 'user', pin: '1234' }),
    fetchImpl: async () => { throw Error('https://example.com/?pin=1234'); } });
  await assert.rejects(call('aieb_bluecloud_notes'), e => !e.message.includes('1234'));
  assert.ok(connectionTools.every(t => t.annotations.readOnlyHint));
});
