/* 🔥 일부러 불편하게 (2026-12-27): 게임이 아닌 앱에 붙이는 모듈. 동의(2판)한 사람만.
   붙이기: <script src="freeze.js"></script><script src="detox-friction.js" data-api="https://<BlueCloud 서버>"></script>
   (같은 주소면 data-api 없이). 얼림 상태는 freeze.js 의 judge() 가 자동으로 판단한다 (Detox 소식이 끊기거나 어긴 기록).
   막지 않고 늦춘다: 전화·메시지·긴급·결제·내 기록은 건드리지 않는다. 읽기 실패·오프라인이면 아무것도 하지 않는다. */
(function (root) {
  'use strict';
  const DAY = 864e5;
  // 첫날 20초, 다음 날 40초, 그 뒤 60초
  const waitSeconds = (since, now) => Math.min(60, 20 * (1 + Math.max(0, Math.floor((now - since) / DAY))));
  if (typeof module === 'object' && module.exports) { module.exports = { waitSeconds }; return; }
  const Z = root.DetoxFreeze;
  if (!Z) return;
  // 장면 3컷의 이야기. 3D 장면은 만든 이가 참고 그림을 확인한 뒤 root.DetoxScene(이름, 자리) 로 끼운다.
  const SCENES = {
    broke: ['raid', '고블린들이 당신의 시간을 갉아먹고 있어요. 새끼 용들의 마을이 습격당했어요.'],
    quiet: ['frost', '등불지기가 사라진 마을이 얼어붙었어요. 새끼 용들이 얼음 창 너머에서 기다려요.'],
  };
  const el = (tag, css, text) => { const n = document.createElement(tag); n.style.cssText = css; if (text) n.textContent = text; return n; };
  async function run() {
    const c = await Z.read();
    const v = Z.judge(c.state, c.detox, c.now);
    if (!v.frozen || (c.state.consentV || 1) < 2) return;
    document.documentElement.style.filter = 'grayscale(.85)';
    const box = el('div', 'position:fixed;inset:0;z-index:9600;background:rgba(30,12,8,.95);color:#fff;font:700 16px/1.6 system-ui;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center');
    box.setAttribute('role', 'dialog');
    let left = waitSeconds(v.since, c.now);
    const count = el('div', 'font-size:40px', String(left));
    const go = el('button', 'font:800 16px system-ui;padding:12px 24px;border-radius:12px;border:0', '잠깐만요');
    go.disabled = true;
    const help = el('button', 'font:700 14px system-ui;padding:10px;background:none;border:0;color:#ffd9b0;text-decoration:underline', '풀기·기기 교체·그만두기');
    const [scene, story] = SCENES[v.why] || SCENES.broke;
    const stage = el('div', 'font-size:34px', v.why === 'quiet' ? '🧊🏚️🐲🐲🐲' : '🔥👺🐲🐲🐲');
    box.append(stage, el('div', '', story), count, go, help);
    if (typeof root.DetoxScene === 'function') { stage.textContent = ''; root.DetoxScene(scene, stage); }
    document.body.append(box);
    // 화면을 보고 있는 시간만 센다
    const t = setInterval(() => {
      if (document.hidden) return;
      left -= 1; count.textContent = String(Math.max(0, left));
      if (left <= 0) { clearInterval(t); go.disabled = false; go.textContent = '계속하기'; }
    }, 1000);
    go.onclick = () => box.remove();
    help.onclick = () => { clearInterval(t); box.remove(); document.documentElement.style.filter = ''; Z.settings(); };
  }
  if (document.body) run().catch(() => {}); else document.addEventListener('DOMContentLoaded', () => run().catch(() => {}));
})(typeof window === 'object' ? window : globalThis);
