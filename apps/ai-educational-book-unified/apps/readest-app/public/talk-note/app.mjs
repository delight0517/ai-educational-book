import { mergeSegments, summaryText, toMarkdown, load, detectRange, aiPrompt, studyGuide, guidePrompt } from './core.mjs';

const KEY = 'aieb.talk-note.v1';
const DRAFT = 'aieb.talk-note.draft';
const $ = (id) => document.getElementById(id);
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => {
  try { localStorage.setItem(k, v); return true; }
  catch { $('msg').textContent = '이 브라우저에는 저장이 안 돼요. 글을 복사해 두세요.'; return false; }
};
const say = (t) => { $('msg').textContent = t; };
let notes = load(read(KEY));
const FIELDS = ['title', 'book', 'range', 'guide', 'text', 'summary'];
let rangeTyped = false; // 범위를 직접 고치면 자동으로 덮어쓰지 않는다

// 녹음 파일은 localStorage에 안 들어가서 IndexedDB에 둔다. 키: 'draft' 또는 노트 ts, 값: Blob 배열
let dbp = null;
function audioStore(mode, run) {
  dbp ??= new Promise((ok, no) => {
    const o = indexedDB.open('aieb-talk-note', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('audio');
    o.onsuccess = () => ok(o.result);
    o.onerror = () => no(o.error);
  });
  return dbp.then((db) => new Promise((ok, no) => {
    const tx = db.transaction('audio', mode);
    const req = run(tx.objectStore('audio'));
    tx.oncomplete = () => ok(req.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  }));
}
const getAudio = (k) => audioStore('readonly', (s) => s.get(k)).then((v) => v || []).catch(() => []);

function players(blobs, name) {
  return blobs.flatMap((blob, i) => {
    const url = URL.createObjectURL(blob);
    const player = Object.assign(document.createElement('audio'), { controls: true, src: url });
    const link = Object.assign(document.createElement('a'), {
      href: url,
      download: `${name}-${i + 1}.${blob.type.includes('mp4') ? 'm4a' : 'webm'}`,
      textContent: '녹음 파일 받기',
    });
    return [player, link];
  });
}
async function showDraftAudio() {
  $('audio').replaceChildren(...players(await getAudio('draft'), '토론 녹음'));
}

function saveDraft() {
  write(DRAFT, JSON.stringify({ ...Object.fromEntries(FIELDS.map((id) => [id, $(id).value])), rangeTyped }));
}
try {
  const d = JSON.parse(read(DRAFT)) || {};
  for (const id of FIELDS) $(id).value = d[id] || '';
  rangeTyped = Boolean(d.rangeTyped);
} catch { /* 깨진 임시 저장은 버린다 */ }
const showGuide = () => { $('guideBox').hidden = !$('guide').value; };
showGuide();
function fillRange() {
  if (!rangeTyped) $('range').value = detectRange($('text').value);
}
for (const id of FIELDS) {
  $(id).addEventListener('input', () => {
    if (id === 'range') rangeTyped = Boolean($('range').value.trim());
    if (id === 'text') fillRange();
    saveDraft();
  });
}

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const canRecord = Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
let rec = null; // 음성 인식
let recorder = null; // 녹음
let listening = false; // 사용자가 말하기를 켠 상태
let busy = false; // 마이크를 켜거나 끄는 중
let base = ''; // 이번 인식 구간 전까지의 글
let heard = []; // 이번 구간에서 들은 조각
let startedAt = 0;
let quickEnds = 0;
let lock = null;

function setUI() {
  $('rec').textContent = listening ? '말하기 끝내기' : '말하기 시작';
  $('rec').disabled = busy;
  $('text').readOnly = listening;
  $('keep').disabled = listening || !canRecord;
}
function showText() {
  $('text').value = [base, ...mergeSegments(heard)].filter(Boolean).join('\n');
  $('text').scrollTop = $('text').scrollHeight;
  fillRange();
  saveDraft();
}
async function keepAwake() {
  try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; }
}
async function startRecorder() {
  if (!canRecord || !$('keep').checked) return;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const chunks = [];
  const r = new MediaRecorder(stream);
  r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  r.done = new Promise((ok) => {
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      if (chunks.length) {
        const blob = new Blob(chunks, { type: r.mimeType || chunks[0].type });
        const before = await getAudio('draft');
        try { await audioStore('readwrite', (s) => s.put([...before, blob], 'draft')); await showDraftAudio(); }
        catch { $('audio').replaceChildren(...players([blob], '토론 녹음')); say('녹음을 저장할 수 없어요. 지금 녹음 파일을 받아 두세요.'); }
      }
      ok();
    };
  });
  r.start(1000);
  recorder = r;
}
async function finish(message) {
  listening = false;
  busy = true;
  setUI();
  $('interim').textContent = '';
  lock?.release().catch(() => {}); lock = null;
  if ($('text').value.trim()) { $('summary').value = summaryText($('text').value); saveDraft(); }
  say(message ?? ($('text').value.trim() ? '요약했어요. 확인하고 노트로 저장하세요.' : '받아 적은 글이 없어요.'));
  if (recorder) {
    const r = recorder; recorder = null;
    if (r.state !== 'inactive') r.stop();
    await r.done;
  }
  busy = false;
  setUI();
}
// 인식만 안 될 때, 녹음 중이면 녹음은 계속한다.
function recognitionFailed(message) {
  rec = null;
  $('interim').textContent = '';
  if (recorder) say(`${message} 녹음은 계속하고 있어요.`);
  else finish(message);
}
function startSession() {
  base = $('text').value.trim();
  heard = [];
  startedAt = Date.now();
  rec = new Recognition();
  rec.lang = 'ko-KR';
  rec.continuous = true;
  rec.interimResults = true;
  let fatal = '';
  rec.onresult = (e) => {
    const finals = [];
    let interim = '';
    for (const r of e.results) {
      if (r.isFinal) finals.push(r[0].transcript);
      else interim += r[0].transcript;
    }
    heard = interim ? [...finals, interim] : finals;
    $('interim').textContent = interim;
    showText();
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') fatal = '음성 인식이 꺼져 있어요. 아이폰은 설정에서 Siri 또는 받아쓰기를 켜고, Safari 마이크를 허용해 주세요.';
    else if (e.error === 'network') fatal = '음성 인식 연결이 끊겼어요.';
    else if (e.error === 'audio-capture') fatal = '음성 인식이 마이크를 쓰지 못해요.';
    else if (e.error === 'language-not-supported') fatal = '이 브라우저는 한국어 음성 인식을 지원하지 않아요.';
  };
  // 잠깐 조용하면 브라우저가 인식을 끝내므로, 켜 둔 동안에는 이어서 다시 시작한다.
  rec.onend = () => {
    quickEnds = Date.now() - startedAt < 1500 ? quickEnds + 1 : 0;
    if (!listening) return finish(fatal || undefined);
    if (fatal) return recognitionFailed(fatal);
    if (quickEnds >= 5) return recognitionFailed('음성 인식이 계속 끊겨요.');
    startSession();
  };
  try { rec.start(); }
  catch { recognitionFailed('음성 인식을 시작하지 못했어요.'); }
}
$('rec').onclick = async () => {
  if (listening) {
    listening = false; setUI();
    if (rec) rec.stop(); else finish();
    return;
  }
  busy = true; setUI();
  let micError = '';
  try { await startRecorder(); }
  catch { micError = '마이크를 켜지 못해 녹음은 안 돼요.'; }
  busy = false;
  if (!Recognition && !recorder) { setUI(); return say(micError || '녹음을 켜거나, 아래 칸에서 키보드의 마이크를 써 주세요.'); }
  listening = true; quickEnds = 0; rec = null;
  setUI();
  say(micError || (Recognition ? '듣고 있어요. 화면을 켜 둔 채로 말해 주세요.' : '녹음 중이에요. 이 브라우저는 받아쓰기를 지원하지 않아요.'));
  keepAwake();
  if (Recognition) startSession();
};
if (!canRecord) { $('keep').checked = false; $('keep').disabled = true; }
if (!Recognition) say('이 브라우저는 받아쓰기를 지원하지 않아요. 아래 칸을 누르고 키보드의 마이크로 말하면 돼요.');

const guideSay = (t) => { $('guideMsg').textContent = t; };
async function copyText(text, done) {
  try { await navigator.clipboard.writeText(text); guideSay(done); }
  catch { guideSay('복사가 막혀 있어요. 글을 직접 선택해서 복사해 주세요.'); }
}
$('make').onclick = () => {
  const book = $('book').value.trim();
  if (!book) return guideSay('책 이름을 먼저 적어 주세요.');
  if ($('guide').value.trim() && !confirm('지금 교재를 새로 만들까요? 고친 내용은 사라져요.')) return;
  $('guide').value = studyGuide({ book, range: $('range').value.trim() });
  showGuide(); saveDraft(); guideSay('교재를 만들었어요.');
};
$('copyGuide').onclick = () => copyText($('guide').value, '교재를 복사했어요. 모임 사람들에게 붙여 넣어 보내세요.');
$('aiGuide').onclick = () => copyText(
  guidePrompt({ book: $('book').value.trim(), range: $('range').value.trim() }),
  '요청글을 복사했어요. ChatGPT 같은 AI에 붙여 넣고, 받은 교재를 위 칸에 붙여 넣으세요.',
);

$('sum').onclick = () => {
  $('summary').value = summaryText($('text').value);
  saveDraft();
  say($('summary').value ? '요약했어요.' : '요약할 글이 아직 없어요.');
};
$('ai').onclick = async () => {
  const transcript = $('text').value.trim();
  if (!transcript) return say('보낼 글이 아직 없어요.');
  const prompt = aiPrompt({ title: $('title').value, book: $('book').value, range: $('range').value, transcript });
  try {
    await navigator.clipboard.writeText(prompt);
    say('복사했어요. ChatGPT 같은 AI에 붙여 넣고, 받은 답을 요약 칸에 붙여 넣으세요.');
  } catch { say('복사가 막혀 있어요. 받아 적은 글을 직접 복사해 주세요.'); }
};

function renderNotes() {
  $('notes').replaceChildren(...[...notes].reverse().map((n) => {
    const li = document.createElement('li');
    const d = document.createElement('details');
    const s = document.createElement('summary');
    s.textContent = [n.title, n.book, n.range].filter(Boolean).join(' · ');
    const body = document.createElement('pre');
    body.textContent = `${n.guide ? `${n.guide}\n\n` : ''}${n.summary}\n\n전체 글\n${n.transcript}`;
    const audio = document.createElement('div');
    d.addEventListener('toggle', async () => {
      if (d.open && !audio.hasChildNodes()) audio.replaceChildren(...players(await getAudio(n.ts), n.title));
    });
    const del = document.createElement('button');
    del.textContent = '지우기';
    del.onclick = () => {
      if (!confirm('이 노트와 녹음을 지울까요?')) return;
      const next = notes.filter((x) => x !== n);
      if (!write(KEY, JSON.stringify(next))) return;
      notes = next; renderNotes();
      audioStore('readwrite', (st) => st.delete(n.ts)).catch(() => {});
    };
    d.append(s, body, audio, del); li.append(d);
    return li;
  }));
  if (!notes.length) $('notes').textContent = '아직 없어요.';
}
$('saveNote').onclick = async () => {
  if (listening || busy) return say('말하기를 끝낸 뒤에 저장해 주세요.');
  const transcript = $('text').value.trim();
  const audio = await getAudio('draft');
  if (!transcript && !audio.length) return say('저장할 글이나 녹음이 아직 없어요.');
  const note = {
    title: $('title').value.trim() || `토론 ${new Date().toLocaleDateString('ko-KR')}`,
    book: $('book').value.trim(), range: $('range').value.trim(), guide: $('guide').value.trim(),
    ts: Date.now(), summary: $('summary').value.trim() || summaryText(transcript), transcript,
  };
  if (!write(KEY, JSON.stringify([...notes, note]))) return;
  notes.push(note);
  if (audio.length) {
    try {
      await audioStore('readwrite', (s) => s.put(audio, note.ts));
      await audioStore('readwrite', (s) => s.delete('draft'));
      $('audio').replaceChildren();
    } catch { say('글은 저장했지만 녹음은 저장하지 못했어요. 위에서 파일로 받아 두세요.'); renderNotes(); return; }
  }
  // 책 이름은 다음 토론에도 그대로 쓴다.
  $('title').value = $('text').value = $('summary').value = $('range').value = $('guide').value = '';
  showGuide();
  rangeTyped = false;
  saveDraft(); renderNotes(); say('노트로 저장했어요.');
};
$('copy').onclick = async () => {
  if (!notes.length) return say('저장한 노트가 아직 없어요.');
  try { await navigator.clipboard.writeText(toMarkdown(notes)); say('복사했어요.'); }
  catch { say('복사가 막혀 있어요. 파일로 저장을 눌러 주세요.'); }
};
$('file').onclick = () => {
  if (!notes.length) return say('저장한 노트가 아직 없어요.');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([toMarkdown(notes)], { type: 'text/markdown' }));
  a.download = 'aieb-토론-노트.md';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
renderNotes();
showDraftAudio();
