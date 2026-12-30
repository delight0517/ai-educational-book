import { OAuthProvider, AuthorizationError, type OAuthHelpers, type OAuthProviderOptions, type OAuthResourceContext } from '@cloudflare/workers-oauth-provider';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';

interface Env {
  DB: D1Database;
  OAUTH_KV: KVNamespace;
  OAUTH_PROVIDER: OAuthHelpers;
  APP_ORIGINS?: string;
  PUBLIC_ORIGIN: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  SESSION_SECRET: string;
}
type Props = { userId: string };
const encoder = new TextEncoder();
const card = z.object({ front: z.string().trim().min(1).max(4000), back: z.string().trim().min(1).max(12000) });
const proposal = z.object({
  passage_id: z.string().uuid(), deck: z.string().trim().min(1).max(100), cards: z.array(card).min(1).max(100),
});
const json = (data: unknown, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]!));
function page(body: string, headers = new Headers()) {
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('Content-Security-Policy', "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response('<!doctype html><html lang="ko"><meta charset="utf-8"><title>AIEB 연결</title><body>' + body + '</body></html>', { headers });
}
function redirect(url: string, headers = new Headers()) {
  headers.set('Location', url);
  headers.set('Cache-Control', 'no-store');
  return new Response(null, { status: 302, headers });
}
function key(env: Env) {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
  return encoder.encode(env.SESSION_SECRET);
}
async function seal(env: Env, data: Record<string, unknown>, ttl: string) {
  return new SignJWT(data).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(ttl).sign(key(env));
}
async function readCookie(req: Request, env: Env, name: string) {
  const value = req.headers.get('Cookie')?.split(';').map(v => v.trim()).find(v => v.startsWith(name + '='))?.slice(name.length + 1);
  if (!value) return null;
  try { return (await jwtVerify(value, key(env), { algorithms: ['HS256'] })).payload; }
  catch { return null; }
}
function cookie(headers: Headers, name: string, value: string, age: number) {
  headers.append('Set-Cookie', name + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + age);
}
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hash(value: string) {
  return b64(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
}
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
function sameOrigin(req: Request, env: Env) {
  return req.headers.get('Origin') === env.PUBLIC_ORIGIN;
}
function safeReturn(value: string | null) {
  return value && (value === '/account' || value.startsWith('/authorize?')) && !/[\r\n]/.test(value) ? value : '/account';
}
async function login(req: Request, env: Env) {
  const url = new URL(req.url);
  const state = random(), verifier = random();
  const headers = new Headers();
  cookie(headers, '__Host-aieb-login', await seal(env, {
    kind: 'login', state, verifier, next: safeReturn(url.searchParams.get('next')),
  }, '10m'), 600);
  const google = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  google.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: env.PUBLIC_ORIGIN + '/google/callback',
    response_type: 'code', scope: 'openid email', state,
    code_challenge: await hash(verifier), code_challenge_method: 'S256',
  }).toString();
  return redirect(google.toString(), headers);
}
async function callback(req: Request, env: Env) {
  const url = new URL(req.url);
  const saved = await readCookie(req, env, '__Host-aieb-login');
  const headers = new Headers();
  cookie(headers, '__Host-aieb-login', '', 0);
  const code = url.searchParams.get('code');
  if (!saved || saved.kind !== 'login' || !code || !url.searchParams.get('state') ||
      saved.state !== url.searchParams.get('state') || typeof saved.verifier !== 'string') return json({ error: 'Invalid login state' }, 400);
  const token = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', body: new URLSearchParams({
      code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: env.PUBLIC_ORIGIN + '/google/callback', grant_type: 'authorization_code',
      code_verifier: saved.verifier,
    }),
  });
  if (!token.ok) return json({ error: 'Google token exchange failed' }, 502);
  const credentials = await token.json<{ access_token?: string }>();
  if (!credentials.access_token) return json({ error: 'Missing Google token' }, 502);
  const profile = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: 'Bearer ' + credentials.access_token },
  });
  if (!profile.ok) return json({ error: 'Google identity verification failed' }, 502);
  const identity = await profile.json<{ sub?: string }>();
  if (!identity.sub || typeof identity.sub !== 'string') return json({ error: 'Missing Google identity' }, 502);
  cookie(headers, '__Host-aieb-session', await seal(env, { kind: 'session', userId: 'google:' + identity.sub }, '8h'), 28800);
  return redirect(safeReturn(typeof saved.next === 'string' ? saved.next : null), headers);
}
async function insertProposal(env: Env, userId: string, input: unknown) {
  const p = proposal.parse(input);
  const id = crypto.randomUUID();
  const result = await env.DB.prepare(
    'INSERT INTO proposals(id,user_id,passage_id,deck,cards,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM passages WHERE user_id=? AND id=?)'
  ).bind(id, userId, p.passage_id, p.deck, JSON.stringify(p.cards), Date.now(), userId, p.passage_id).run();
  if (!result.meta.changes) throw new Error('Passage not found');
  return { id, status: 'proposed' };
}
const toolResult = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] });
const mcpHandler = {
  async fetch(req: Request, env: Env, context: ExecutionContext) {
    const ctx = context as OAuthResourceContext<Props>;
    if (!ctx.props?.userId || !ctx.auth.scope.includes('cards')) return json({ error: 'Insufficient scope' }, 403);
    const userId = ctx.props.userId;
    const server = new McpServer({ name: 'AIEB study cards', version: '1.0.0' });
    server.registerTool('aieb_list_passages', {
      description: 'List passages explicitly shared by the signed-in user.',
      inputSchema: { limit: z.number().int().min(1).max(100).default(30) },
      annotations: { readOnlyHint: true },
    }, async ({ limit }) => {
      const rows = await env.DB.prepare('SELECT id,title,created_at FROM passages WHERE user_id=? ORDER BY created_at DESC LIMIT ?').bind(userId, limit).all();
      return toolResult(rows.results);
    });
    server.registerTool('aieb_read_passage', {
      description: 'Read an explicitly shared passage.',
      inputSchema: { id: z.string().uuid() }, annotations: { readOnlyHint: true },
    }, async ({ id }) => {
      const row = await env.DB.prepare('SELECT id,title,body FROM passages WHERE user_id=? AND id=?').bind(userId, id).first();
      if (!row) throw new Error('Passage not found');
      return toolResult(row);
    });
    server.registerTool('aieb_propose_cards', {
      description: 'Propose cards for user review in AIEB.',
      inputSchema: proposal.shape,
    }, async input => toolResult(await insertProposal(env, userId, input)));
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    return transport.handleRequest(req);
  },
};

async function accountUser(req: Request, env: Env) {
  const session = await readCookie(req, env, '__Host-aieb-session');
  return session?.kind === 'session' && typeof session.userId === 'string' ? session.userId : null;
}
async function appUser(req: Request, env: Env) {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get('Authorization') || '');
  if (!match) return null;
  const row = await env.DB.prepare('SELECT user_id FROM app_tokens WHERE token_hash=?').bind(await hash(match[1]!)).first<{ user_id: string }>();
  return row?.user_id || null;
}
async function appApi(req: Request, env: Env, path: string) {
  const origin = req.headers.get('Origin');
  const allowed = (env.APP_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (origin && !allowed.includes(origin)) return json({ error: 'Origin not allowed' }, 403);
  const cors = (response: Response) => {
    if (origin) {
      response.headers.set('Access-Control-Allow-Origin', origin);
      response.headers.set('Vary', 'Origin');
      response.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      response.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }
    return response;
  };
  if (req.method === 'OPTIONS') return cors(new Response(null, { status: 204 }));
  const userId = await appUser(req, env);
  if (!userId) return cors(json({ error: 'Unauthorized' }, 401));
  try {
    if (path === '/api/passages' && req.method === 'POST') {
      const p = z.object({ title: z.string().trim().min(1).max(300), body: z.string().trim().min(1).max(20000) }).parse(await req.json());
      const id = crypto.randomUUID();
      await env.DB.prepare('INSERT INTO passages(id,user_id,title,body,created_at) VALUES(?,?,?,?,?)').bind(id, userId, p.title, p.body, Date.now()).run();
      return cors(json({ id }, 201));
    }
    if (path === '/api/proposals' && req.method === 'GET') {
      const rows = await env.DB.prepare("SELECT p.id,p.deck,p.cards,s.title,s.body FROM proposals p JOIN passages s ON s.id=p.passage_id AND s.user_id=p.user_id WHERE p.user_id=? AND p.status='proposed' ORDER BY p.created_at DESC LIMIT 100").bind(userId).all<{ id: string; deck: string; cards: string; title: string; body: string }>();
      return cors(json(rows.results.map(r => ({ id: r.id, deck: r.deck, cards: JSON.parse(r.cards), aieb_passages: { title: r.title, body: r.body } }))));
    }
    const match = /^\/api\/proposals\/([0-9a-f-]{36})$/.exec(path);
    if (match && req.method === 'POST') {
      const { status } = z.object({ status: z.enum(['approved', 'rejected']) }).parse(await req.json());
      const result = await env.DB.prepare("UPDATE proposals SET status=? WHERE user_id=? AND id=? AND status='proposed'").bind(status, userId, match[1]).run();
      return cors(result.meta.changes ? json({ status }) : json({ error: 'Proposal not found' }, 404));
    }
    return cors(json({ error: 'Not found' }, 404));
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) return cors(json({ error: 'Invalid input' }, 400));
    throw error;
  }
}

const defaultHandler = {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url);
    if (url.origin !== env.PUBLIC_ORIGIN) return json({ error: 'Unexpected origin' }, 400);
    const path = url.pathname;
    if (path.startsWith('/api/')) return appApi(req, env, path);
    if (path === '/login' && req.method === 'GET') return login(req, env);
    if (path === '/google/callback' && req.method === 'GET') return callback(req, env);
    if (path === '/authorize') {
      const userId = await accountUser(req, env);
      if (!userId) return redirect('/login?next=' + encodeURIComponent(path + url.search));
      const oauth = env.OAUTH_PROVIDER;
      try {
        if (req.method === 'GET') {
          const request = await oauth.parseAuthRequest(req);
          const details = await oauth.describeConsent(request);
          const consent = await oauth.beginConsent(request);
          const scope = details.scope.length ? details.scope : ['cards'];
          return page('<h1>AIEB 연결 승인</h1><p>앱 이름은 클라이언트가 제공한 정보입니다.</p><p>' + escapeHtml(details.clientName) +
            ' · ' + escapeHtml(details.clientDomain || details.redirectHost) + '</p><p>토큰 전달 위치 ' + escapeHtml(details.redirectUri) +
            (details.redirectIsLoopback ? ' (이 기기의 앱으로 전달됩니다)' : '') +
            '</p><p>공유 본문 읽기 및 카드 제안 권한</p><p>' + escapeHtml(scope.join(', ')) +
            '</p><form method="post"><input type="hidden" name="handle" value="' + escapeHtml(consent.handle) +
            '"><button name="decision" value="approve">승인</button> <button name="decision" value="deny">거절</button></form>', consent.headers);
        }
        if (req.method === 'POST' && sameOrigin(req, env)) {
          const form = await req.formData();
          const handle = String(form.get('handle') || '');
          if (form.get('decision') !== 'approve') {
            const denied = await oauth.denyConsent(req, handle);
            return new Response(null, { status: 302, headers: denied.headers });
          }
          const approved = await oauth.approveConsent(req, handle, { scope: ['cards'] });
          const { redirectTo } = await oauth.completeAuthorization({
            request: approved.request, userId, metadata: {}, scope: approved.request.scope, props: { userId },
          });
          return redirect(redirectTo, approved.headers);
        }
      } catch (error) {
        if (error instanceof AuthorizationError) {
          if (error.redirectTo) return redirect(error.redirectTo);
          return json({ error: 'Invalid or expired authorization request' }, 400);
        }
        throw error;
      }
      return json({ error: 'Method not allowed' }, 405);
    }
    if (path === '/account' || path === '/account/token' || path === '/account/logout') {
      const userId = await accountUser(req, env);
      if (!userId) return redirect('/login?next=%2Faccount');
      if (path === '/account' && req.method === 'GET') return page(
        '<h1>AIEB 계정 연결</h1><p>이 계정의 AIEB 앱 연결 키를 만듭니다. 새 키를 만들면 기존 앱 키는 해제됩니다.</p>' +
        '<form method="post" action="/account/token"><button>앱 연결 키 만들기</button></form>' +
        '<form method="post" action="/account/logout"><button>로그아웃</button></form>');
      if (req.method !== 'POST' || !sameOrigin(req, env)) return json({ error: 'Forbidden' }, 403);
      if (path === '/account/logout') {
        const headers = new Headers();
        cookie(headers, '__Host-aieb-session', '', 0);
        return redirect('/', headers);
      }
      if (path === '/account/token') {
        const token = random();
        await env.DB.batch([
          env.DB.prepare('DELETE FROM app_tokens WHERE user_id=?').bind(userId),
          env.DB.prepare('INSERT INTO app_tokens(token_hash,user_id,created_at) VALUES(?,?,?)').bind(await hash(token), userId, Date.now()),
        ]);
        return page('<h1>앱 연결 키</h1><p>아래 키를 AIEB의 Cloudflare 연결란에 붙여넣으세요. 이 화면에서만 표시됩니다.</p><p><code>' +
          escapeHtml(token) + '</code></p><p>다른 사람에게 공유하지 마세요.</p><a href="/account">계정으로 돌아가기</a>');
      }
    }
    if (path === '/' && req.method === 'GET') return page('<h1>AIEB 카드 연결</h1><a href="/account">계정 연결</a>');
    return json({ error: 'Not found' }, 404);
  },
};

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext) {
    if (!env.PUBLIC_ORIGIN || !/^https:\/\/[^/]+$/.test(env.PUBLIC_ORIGIN)) return json({ error: 'Configure PUBLIC_ORIGIN' }, 503);
    const options: OAuthProviderOptions<Env> = {
      apiRoute: '/mcp', apiHandler: mcpHandler, defaultHandler,
      authorizeEndpoint: '/authorize', tokenEndpoint: '/oauth/token',
      clientRegistrationEndpoint: '/oauth/register',
      scopesSupported: ['cards'], requiredScopes: ['cards'],
      resourceMetadata: {
        resource: env.PUBLIC_ORIGIN + '/mcp', authorization_servers: [env.PUBLIC_ORIGIN],
        bearer_methods_supported: ['header'], resource_name: 'AIEB study cards',
      },
    };
    return new OAuthProvider(options).fetch(req, env, ctx);
  },
};
