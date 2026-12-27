/* ❄️ 얼림 약속 (2026-12-27): 동의한 사람만. Detox 약속을 깨면 연결된 게임·전시관이 잠깐 언다.
   기록·작품·산 것은 지우거나 빼앗지 않는다. 읽기 실패·오프라인이면 얼리지 않는다.
   공통 상태: /api/cloud-state/detox-freeze (다른 앱도 이것을 읽고 judge() 와 같은 규칙을 쓴다). */
(function (root) {
  'use strict';
  const DAY = 864e5, QUIET = 3 * DAY, KEY = 'detox.freeze.v1';
  // state {consentAt, brokeAt, meltedAt, clearedAt, releaseAt} / detox = detox-game-stats 또는 null
  function judge(state, detox, now) {
    const s = state || {};
    if (!s.consentAt || (s.releaseAt && now >= s.releaseAt)) return { frozen: false };
    const from = Math.max(s.consentAt, s.meltedAt || 0, s.clearedAt || 0);
    const seen = detox && Date.parse(detox.updatedAt) || 0;
    let brokeAt = (s.brokeAt || 0) > from ? s.brokeAt : 0;
    if (seen > from && detox.broken) brokeAt = Math.max(brokeAt, seen);
    if (brokeAt) {
      // 하루 뒤에 '지킴' 기록이 오면 녹는다
      if (seen >= brokeAt + DAY && !detox.broken) return { frozen: false };
      return { frozen: true, why: 'broke', since: brokeAt };
    }
    // Detox 앱이 동의 뒤에 한 번이라도 소식을 보낸 적이 있을 때만 '끊김'으로 본다
    if (seen > from && now - seen > QUIET) return { frozen: true, why: 'quiet', since: seen };
    return { frozen: false };
  }
  if (typeof module === 'object' && module.exports) { module.exports = { judge, DAY, QUIET }; return; }

  const BASE = (document.querySelector('script[data-api]') || { getAttribute: () => '' }).getAttribute('data-api') || '';
  const token = () => localStorage.getItem('bluecloud_token') || sessionStorage.getItem('bluecloud_token') || '';
  const api = async (path, opts) => {
    const r = await fetch(BASE + '/api/cloud-state/' + path, Object.assign({ cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Cloud-App': 'detox-game', Authorization: 'Bearer ' + token() } }, opts));
    if (!r.ok) throw new Error('cloud ' + r.status);
    return r.json();
  };
  const local = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const keep = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {} };
  async function read() {
    let state = local(), detox = null, rev = 0;
    if (token()) {
      try {
        const r = await api('detox-freeze'); const cloud = r.state || {}; rev = cloud._rev || 0;
        if ((cloud.changedAt || 0) >= (state.changedAt || 0)) { state = cloud; keep(state); }
      } catch (_) {}
      try { detox = (await api('detox-game-stats')).state || null; } catch (_) {}
    }
    return { state, detox, rev, now: Date.now() };
  }
  async function write(patch) {
    const cur = await read();
    const next = Object.assign({}, cur.state, patch, { changedAt: Date.now() });
    delete next._rev;
    keep(next);
    if (token()) { try { await api('detox-freeze', { method: 'PUT', body: JSON.stringify(Object.assign({}, next, { _rev: cur.rev })) }); } catch (_) {} }
    return next;
  }

  const h = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    for (const k in attrs || {}) { if (k === 'on') n.addEventListener('click', attrs[k]); else n.setAttribute(k, attrs[k]); }
    for (const c of kids) if (c != null) n.append(c);
    return n;
  };
  const CSS = 'position:fixed;inset:0;z-index:9500;overflow:auto;background:rgba(190,225,250,.97);color:#10243f;font:700 15px/1.6 system-ui;padding:calc(24px + env(safe-area-inset-top)) 18px 30px';
  const BTN = 'display:block;width:100%;max-width:440px;margin:10px auto 0;font:800 15px system-ui;border:2px solid #10243f;border-radius:12px;padding:12px;background:#fff;color:#10243f;cursor:pointer';
  const btn = (label, fn) => h('button', { style: BTN, on: fn }, label);
  const p = (t) => h('p', { style: 'max-width:440px;margin:10px auto' }, t);
  let box = null;
  const close = () => { if (box) box.remove(); box = null; };
  function screen(title, ...kids) {
    close();
    box = h('div', { style: CSS, role: 'dialog', 'aria-label': title }, h('h2', { style: 'max-width:440px;margin:0 auto' }, title), ...kids);
    for (const t of ['keydown', 'keyup', 'pointerdown', 'touchstart']) box.addEventListener(t, (e) => e.stopPropagation());
    document.body.append(box);
  }
  const WHAT = ['다른 앱(붙인 곳): 막지 않고, 열 때 20~60초 기다리고 색이 흐려져요. 전화·메시지·결제·내 기록은 안 건드려요', '새끼 용 마을: 약속이 끊기면 마을에 불이 나요. 하루 안에 작은 일 3개를 못 하면 용 한 마리가 죽고 다시 살아나지 않아요', '얼어요: 게임 목록·광장·게임 화면', '게임처럼 잠기지 않는 것: 돈 관리, 건강, 항구, 로그인', '지우거나 빼앗지 않아요: 기록, 작품, 산 것',
    '녹이는 법: 하루를 지키면 녹아요', '그만두기: 언제든 요청, 하루 뒤에 풀려요', '기기를 바꿨거나 지운 게 아니면 바로 풀 수 있어요',
    'Detox 앱이 소식을 보내기 시작하면 자동으로, 그 전에는 "약속을 깼어요"를 눌렀을 때 얼어요'];
  async function settings() {
    const cur = await read(), s = cur.state, now = cur.now, v = judge(s, cur.detox, now);
    if (v.frozen) return frozen(cur);
    const on = s.consentAt && !(s.releaseAt && now >= s.releaseAt);
    if (!on) {
      const check = h('input', { type: 'checkbox', id: 'fzOk' });
      return screen('❄️ 얼림 약속', ...WHAT.map(p), h('label', { style: 'display:block;max-width:440px;margin:10px auto' }, check, ' 무엇이 어는지 읽었고 동의해요'),
        btn('약속 걸기', async () => { if (!check.checked) return; await write({ consentV: 3, consentAt: Date.now(), brokeAt: 0, releaseAt: 0, meltedAt: 0, clearedAt: 0 }); settings(); }), btn('닫기', close));
    }
    screen('❄️ 얼림 약속: 걸려 있어요', ...WHAT.map(p),
      s.releaseAt ? p('풀리는 때: ' + new Date(s.releaseAt).toLocaleString('ko-KR')) : null,
      btn('약속을 깼어요', async () => { await write({ brokeAt: Date.now() }); settings(); }),
      s.releaseAt ? btn('풀기 요청 취소', async () => { await write({ releaseAt: 0 }); settings(); })
        : btn('약속 그만두기 (하루 뒤)', async () => { await write({ releaseAt: Date.now() + DAY }); settings(); }),
      btn('닫기', close));
  }
  function frozen(cur) {
    const s = cur.state, v = judge(s, cur.detox, cur.now), ready = cur.now >= v.since + DAY;
    screen('🔥 새끼 용 마을에 불이 났어요',
      p('🔥🏚️🐲🐲🐲 빼앗긴 시간 때문에 마을이 불타고, 놀던 것들은 얼었어요. 하루 안에 작은 일 3개를 하면 아이들을 모두 구해요.'),
      p(v.why === 'quiet' ? 'Detox 소식이 3일 넘게 없었어요.' : '약속이 한 번 끊겼어요. 모은 것은 얼음 속에 그대로 있어요.'),
      p('하루를 지키면 녹아요.'),
      ready ? btn('🔥 하루 지켰어요, 녹이기', async () => { await write({ meltedAt: Date.now() }); close(); }) : p('녹이기 단추는 ' + new Date(v.since + DAY).toLocaleString('ko-KR') + ' 부터 눌러져요.'),
      btn('지운 게 아니에요 (기기 교체·오프라인)', async () => { await write({ clearedAt: Date.now() }); close(); }),
      s.releaseAt ? p('약속이 풀리는 때: ' + new Date(s.releaseAt).toLocaleString('ko-KR')) : btn('약속 그만두기 (하루 뒤)', async () => { await write({ releaseAt: Date.now() + DAY }); settings(); }),
      btn('⚓ 항구로 가기', () => { location.href = '/games/list.html?harbor=1'; }));
  }
  root.DetoxFreeze = { judge, settings, read };
  // 들어올 때만 확인한다 (하던 판은 끊지 않는다). 항구로 온 길은 막지 않는다.
  async function check() {
    if (new URLSearchParams(location.search).has('harbor') || !local().consentAt && !token()) return;
    const cur = await read();
    if (judge(cur.state, cur.detox, cur.now).frozen) frozen(cur);
  }
  if (document.body) check(); else document.addEventListener('DOMContentLoaded', check);
})(typeof window === 'object' ? window : globalThis);
