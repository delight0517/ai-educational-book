import test from 'node:test';
import assert from 'node:assert/strict';
import { createReadonlyServer } from './readonly-server.mjs';
test('read-only snapshot endpoint authenticates and rejects writes', async () => {
  const token = 'x'.repeat(32);
  const server = createReadonlyServer({ token, read: async () => '{"documents":[]}' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/v1/readonly-smoke';
  try {
    assert.equal((await fetch(url)).status, 401);
    const headers = { Authorization: 'Bearer ' + token };
    const response = await fetch(url, { headers });
    assert.deepEqual(await response.json(), { service: 'aieb', schema: 1, ok: true });
    assert.equal((await fetch(url, { method: 'POST', headers })).status, 405);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
