import { readFile } from 'node:fs/promises';

const BLUECLOUD = 'https://cloud-account-storage.imdisablebutgodisable.workers.dev';
const string = { type: 'string' };
const object = properties => ({ type: 'object', properties, additionalProperties: false });

export const connectionTools = [
  { name: 'aieb_connections_status', description: '세콤과 블루클라우드의 연결 상태를 확인합니다. 계정 비밀은 반환하지 않습니다.',
    inputSchema: object({}), annotations: { readOnlyHint: true } },
  { name: 'aieb_secom_schedule', description: '연결된 세콤의 지원 일정과 마감일을 읽습니다.',
    inputSchema: object({ days: { type: 'integer', minimum: 1, maximum: 365 } }), annotations: { readOnlyHint: true } },
  { name: 'aieb_secom_applications', description: '연결된 세콤의 지원 기록 요약을 읽습니다.',
    inputSchema: object({ query: string, limit: { type: 'integer', minimum: 1, maximum: 100 } }), annotations: { readOnlyHint: true } },
  { name: 'aieb_bluecloud_notes', description: '동의한 경우 로그인된 AIEB 블루클라우드 독서 노트를 읽습니다.',
    inputSchema: object({ limit: { type: 'integer', minimum: 1, maximum: 100 } }), annotations: { readOnlyHint: true } },
];

function safeEndpoint(raw) {
  let url;
  try { url = new URL(raw); } catch { throw Error('세콤 MCP 주소를 설정하세요.'); }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
      url.username || url.password || url.search || url.hash || url.pathname !== '/mcp')
    throw Error('세콤 주소는 HTTPS /mcp 또는 로컬 /mcp여야 합니다.');
  return url.toString();
}

export function createConnections({ env = process.env, fetchImpl = fetch, read = readFile } = {}) {
  let sequence = 0;
  async function secom(method, params = {}) {
    if (!env.AIEB_SECOM_MCP_URL || !env.AIEB_SECOM_MCP_TOKEN) throw Error('세콤 MCP 연결 설정이 없습니다.');
    const url = safeEndpoint(env.AIEB_SECOM_MCP_URL);
    const token = env.AIEB_SECOM_MCP_TOKEN;
    if (!/^sck_[A-Za-z0-9_-]{20,}$/.test(token)) throw Error('세콤 MCP 전용 토큰 형식이 올바르지 않습니다.');
    let response;
    try {
      response = await fetchImpl(url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++sequence, method, params }),
      });
    } catch { throw Error('세콤 서버에 연결하지 못했습니다.'); }
    if (!response.ok) throw Error('세콤 인증 또는 서버 오류 (' + response.status + ')');
    let json;
    try { json = await response.json(); } catch { throw Error('세콤 응답 형식이 올바르지 않습니다.'); }
    if (json.error || json.result?.isError) throw Error('세콤 도구 요청이 거절되었습니다.');
    return json.result;
  }
  async function secomTool(name, args) {
    const result = await secom('tools/call', { name, arguments: args });
    if (result?.structuredContent) return result.structuredContent;
    try { return JSON.parse(result.content.find(c => c.type === 'text').text); }
    catch { throw Error('세콤 도구 응답을 읽지 못했습니다.'); }
  }
  async function bluecloud() {
    if (!env.AIEB_BLUECLOUD_SESSION_FILE) throw Error('블루클라우드 세션 파일 경로가 설정되지 않았습니다.');
    let session;
    try { session = JSON.parse(await read(env.AIEB_BLUECLOUD_SESSION_FILE, 'utf8')); }
    catch { throw Error('AIEB 세션 파일을 읽지 못했습니다.'); }
    if (typeof session.username !== 'string' || !session.username.trim() ||
        typeof session.pin !== 'string' || !session.pin.trim()) throw Error('AIEB 블루클라우드 로그인이 필요합니다.');
    const url = new URL('/api/get', BLUECLOUD);
    url.search = new URLSearchParams({ username: session.username, pin: session.pin, appId: 'aieb_notes_v1' }).toString();
    let res;
    try { res = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(15000) }); }
    catch { throw Error('블루클라우드 연결 실패.'); }
    if (!res.ok) throw Error('블루클라우드 인증 또는 서버 오류 (' + res.status + ')');
    let data;
    try { data = await res.json(); } catch { throw Error('블루클라우드 응답 형식 오류.'); }
    if (!data.payload || !Array.isArray(data.payload.notes)) throw Error('블루클라우드 노트 저장소를 확인하지 못했습니다.');
    return data.payload.notes;
  }
  return async function call(name, args = {}) {
    if (name === 'aieb_connections_status') {
      const check = async fn => { try { await fn(); return { connected: true }; }
        catch (e) { return { connected: false, reason: e.message }; } };
      const [secomStatus, bluecloudStatus] = await Promise.all([
        check(() => secom('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'aieb-bridge', version: '1' } })),
        check(bluecloud),
      ]);
      return { secom: secomStatus, bluecloud: bluecloudStatus };
    }
    if (name === 'aieb_secom_schedule') {
      const days = args.days ?? 30;
      if (!Number.isInteger(days) || days < 1 || days > 365) throw Error('days는 1~365 정수여야 합니다.');
      return secomTool('list_schedule', { days, includeOverdue: true, includeClosed: false });
    }
    if (name === 'aieb_secom_applications') {
      const limit = args.limit ?? 30;
      if (!Number.isInteger(limit) || limit < 1 || limit > 100 ||
          (args.query !== undefined && (typeof args.query !== 'string' || args.query.length > 200)))
        throw Error('검색 조건이 올바르지 않습니다.');
      return secomTool('list_applications', { limit, ...(args.query ? { query: args.query } : {}) });
    }
    if (name === 'aieb_bluecloud_notes') {
      if (env.AIEB_ALLOW_BLUECLOUD_NOTES !== '1') throw Error('노트 읽기 허용 설정이 필요합니다.');
      const limit = args.limit ?? 20;
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw Error('limit은 1~100 정수여야 합니다.');
      const notes = await bluecloud();
      return { total: notes.length, notes: notes.slice(0, limit) };
    }
    throw Error('알 수 없는 연결 도구입니다.');
  };
}
