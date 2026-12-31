// One authenticated GET per configured service. Never print URLs, response bodies or credentials.
import { pathToFileURL } from 'node:url';
export async function verify(env = process.env, fetchImpl = fetch) {
  const results = [];
  const check = async (service, url, headers, valid) => {
    if (!url || !headers) { results.push({ service, result: 'unconfigured' }); return; }
    try {
      const r = await fetchImpl(url, { method: 'GET', headers, redirect: 'error', signal: AbortSignal.timeout(15000) });
      let matches = false;
      if (r.ok) { try { matches = valid(await r.json()); } catch {} }
      results.push({ service, http: r.status, schema: matches, result: r.ok && matches ? 'pass' : 'fail' });
    } catch { results.push({ service, result: 'network_error' }); }
  };
  const probe = (raw, token) => {
    if (!raw || !token) return null;
    try {
      const u = new URL(raw);
      const local = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
      if ((u.protocol !== 'https:' && !(local && u.protocol === 'http:')) || u.username || u.password || u.search || u.hash || u.pathname !== '/v1/readonly-smoke') return null;
      return [u.toString(), { Authorization: 'Bearer ' + token }];
    } catch { return null; }
  };
  for (const [service, raw, token] of [
    ['aieb', env.AIEB_READONLY_URL, env.AIEB_READONLY_TOKEN],
    ['secom', env.SECOM_READONLY_URL, env.SECOM_READONLY_TOKEN],
  ]) {
    const p = probe(raw, token);
    await check(service, p?.[0], p?.[1], x => x?.service === service && x.schema === 1 && x.ok === true);
  }
  let blue;
  if (env.BLUECLOUD_USERNAME && env.BLUECLOUD_PIN) {
    blue = new URL('https://cloud-account-storage.imdisablebutgodisable.workers.dev/api/get');
    blue.search = new URLSearchParams({ username: env.BLUECLOUD_USERNAME, pin: env.BLUECLOUD_PIN, appId: 'aieb_notes_v1' }).toString();
  }
  await check('bluecloud', blue?.toString(), blue ? {} : null, x => Array.isArray(x?.payload?.notes));
  return results;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const results = await verify();
  for (const result of results) console.log(JSON.stringify(result));
  if (results.some(r => r.result !== 'pass')) process.exitCode = 1;
}
