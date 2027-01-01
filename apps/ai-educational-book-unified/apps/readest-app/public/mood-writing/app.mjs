import { CARDS } from './cards.mjs';
import { recommend, fermentation, load, toMarkdown } from './core.mjs';

const KEY = 'aieb.mood-writing.v1';
const DRAFT = 'aieb.mood-writing.draft';
const $ = (id) => document.getElementById(id);
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const state = load(read(KEY));
let mood = null;
let card = null;

function store(key, value) {
  try { localStorage.setItem(key, value); return true; }
  catch { $('msg').textContent = '이 브라우저에는 저장이 안 돼요. 쓴 글은 복사해 두세요.'; return false; }
}
function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function renderCards() {
  $('cards').replaceChildren(...(mood ? recommend(CARDS, state.logs, mood) : []).map((c) => {
    const b = el('button', '', 'card');
    b.append(el('b', `${c.pct}%`), el('span', c.action), el('small', c.trials ? `${c.when} · ${c.trials}번 해 봄` : c.when));
    b.setAttribute('aria-pressed', String(card?.id === c.id));
    b.onclick = () => { card = c; $('prompt').textContent = c.prompt; $('write').hidden = false; renderCards(); $('text').focus(); };
    return b;
  }));
}
function renderHistory() {
  const items = state.logs.filter((l) => l.type === 'result' && l.text).slice(-10).reverse();
  $('history').replaceChildren(...(items.length ? items.map((l) => el('li', l.text)) : [el('li', '아직 없어요.')]));
}

$('moods').replaceChildren(...[...new Set(CARDS.map((c) => c.mood))].map((m) => {
  const b = el('button', m);
  b.setAttribute('aria-pressed', 'false');
  b.onclick = () => {
    mood = m; card = null; $('write').hidden = true; $('msg').textContent = '';
    for (const x of $('moods').children) x.setAttribute('aria-pressed', String(x === b));
    renderCards();
  };
  return b;
}));

$('text').value = read(DRAFT) ?? '';
$('text').oninput = () => store(DRAFT, $('text').value);

function finish(ok) {
  if (!card) return;
  state.logs.push({ type: 'result', id: card.id, ok, ts: Date.now(), text: $('text').value.trim() });
  if (!store(KEY, JSON.stringify(state))) return;
  $('text').value = ''; store(DRAFT, '');
  $('msg').textContent = ok ? '저장했어요. 이 방법의 승률이 올라가요.' : '저장했어요. 다음엔 다른 방법이 위로 올 수 있어요.';
  $('write').hidden = true; card = null;
  renderCards(); renderHistory();
}
$('ok').onclick = () => finish(true);
$('no').onclick = () => finish(false);

$('spark').onclick = () => {
  const now = Date.now();
  const found = fermentation(state.logs, now);
  state.logs.push({ type: 'breakthrough', ts: now });
  store(KEY, JSON.stringify(state));
  $('recipe').replaceChildren(...(found.length ? found.slice(0, 5).map((f) => {
    const c = CARDS.find((x) => x.id === f.id);
    return el('li', `${Math.max(0, Math.round(f.hours))}시간 전 · ${c?.action}`);
  }) : [el('li', '지난 72시간에 도움 됐다고 남긴 게 아직 없어요.')]));
  renderCards();
};
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(toMarkdown(CARDS, state.logs)); $('msg').textContent = '복사했어요.'; }
  catch { $('msg').textContent = '복사가 막혀 있어요. 파일로 저장을 눌러 주세요.'; }
};
$('save').onclick = () => {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([toMarkdown(CARDS, state.logs)], { type: 'text/markdown' }));
  a.download = 'aieb-기분-글쓰기.md';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
renderHistory();
