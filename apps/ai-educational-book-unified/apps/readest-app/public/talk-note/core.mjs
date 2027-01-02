// 브라우저 없이 테스트할 수 있는 부분: 받아쓰기 조각 합치기, 핵심 문장 뽑기, 내보내기.

// 일부 휴대폰 브라우저는 같은 말을 점점 길게 다시 보내므로, 앞 조각을 포함하면 바꿔 끼운다.
export function mergeSegments(segments) {
  const out = [];
  for (const raw of segments) {
    const s = String(raw).trim();
    if (!s) continue;
    const last = out[out.length - 1];
    if (last && s.startsWith(last)) out[out.length - 1] = s;
    else out.push(s);
  }
  return out;
}

const ENDINGS = /(니다|어요|아요|여요|네요|군요|지요|죠|거든요|데요|까요|예요|에요|해요|세요)\s+/g;

export function sentences(text) {
  return String(text)
    .split(/(?<=[.?!。？！])\s+|\n+/)
    .flatMap((part) => (part.length > 60 ? part.replace(ENDINGS, '$1\n').split('\n') : [part]))
    .flatMap((part) => (part.length > 120 ? part.match(/.{1,100}(\s|$)|\S+\s*/g) : [part]))
    .map((s) => s.trim())
    .filter(Boolean);
}

const PARTICLES = /(으로써|으로서|에서는|에는|에도|에게서|이라는|라는|까지|부터|에서|에게|으로|이나|처럼|보다|하고|은|는|이|가|을|를|에|의|도|로|와|과|만)$/;
const STOP = new Set(['그리고', '그러면', '그런데', '근데', '그래서', '약간', '그냥', '진짜', '이제', '뭔가', '저는', '제가', '나는', '내가', '이거', '그거', '저거', '있는', '없는', '하는', '되는', '같아요', '같은', '때문', '생각', '정말', '되게', '어떤', '이런', '그런', '저런']);

function words(s) {
  return (s.toLowerCase().match(/[가-힣a-z0-9]+/g) || [])
    .map((w) => (w.length > 2 ? w.replace(PARTICLES, '') : w))
    .filter((w) => w.length > 1 && !STOP.has(w));
}

const CUE = /(결론|정리하|요약|핵심|중요|결국|따라서|제 생각|다음 모임|다음 시간|다음에는|하기로)/;
const QUESTION = /([?？]\s*$|(까요|ㄹ까|을까|일까|나요|는가)\s*[.]?$)/;

export function summarize(text) {
  const list = sentences(text);
  const freq = new Map();
  for (const s of list) for (const w of new Set(words(s))) freq.set(w, (freq.get(w) || 0) + 1);
  const scored = list.map((s, i) => {
    const w = words(s);
    const base = w.reduce((n, x) => n + freq.get(x) - 1, 0) / Math.sqrt(w.length || 1);
    return { s, i, score: base + (CUE.test(s) ? 3 : 0) + (w.length < 3 ? -2 : 0) };
  });
  const count = Math.min(7, Math.max(1, Math.ceil(list.length / 4)));
  const points = [...scored].sort((a, b) => b.score - a.score || a.i - b.i).slice(0, count)
    .sort((a, b) => a.i - b.i).map((x) => x.s);
  const questions = list.filter((s) => QUESTION.test(s)).slice(0, 5);
  const keywords = [...freq].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w]) => w);
  return { points, questions, keywords };
}

export function summaryText(text) {
  const { points, questions, keywords } = summarize(text);
  if (!points.length) return '';
  const out = ['핵심 문장', ...points.map((p) => `- ${p}`)];
  if (questions.length) out.push('', '나온 질문', ...questions.map((q) => `- ${q}`));
  if (keywords.length) out.push('', `자주 나온 말: ${keywords.join(', ')}`);
  return out.join('\n');
}

// 말하거나 적은 글에서 쪽·장 범위를 찾는다. 예: "32쪽부터 45쪽", "3장"
export function detectRange(text) {
  const found = [];
  const re = /(\d{1,4})\s*(?:쪽|페이지)?\s*(?:부터|에서|~|-|–)\s*(\d{1,4})\s*(쪽|페이지|장|챕터)|(\d{1,4})\s*(쪽|페이지|장(?![가-힣])|장(?=[은는이을를에의과도부까])|챕터)|\bp{1,2}\.\s*(\d{1,4})/g;
  for (const m of String(text).matchAll(re)) {
    const unit = (u) => (u === '페이지' ? '쪽' : u === '챕터' ? '장' : u);
    const v = m[1] ? `${m[1]}–${m[2]}${unit(m[3])}` : m[4] ? `${m[4]}${unit(m[5])}` : `${m[6]}쪽`;
    if (!found.includes(v)) found.push(v);
  }
  return found.join(', ');
}

// AI 없이도 바로 쓰는 토론 교재. 책 내용은 지어내지 않고 질문 틀만 채운다.
export function studyGuide({ book, range }) {
  const b = book ? `『${book}』` : '이 책';
  const r = range || '이번에 읽은 부분';
  return [
    `토론 교재 · ${b} ${r}`, '',
    '1. 열기 (5분)', `- ${r}을(를) 한 문장으로 말하면?`, '',
    '2. 내용 짚기 (10분)', '- 가장 기억에 남는 문장이나 장면은? (쪽수도 함께)', '- 이해가 안 되거나 걸렸던 부분은?', '',
    '3. 토론 주제 (30분)',
    '- 등장인물이나 글쓴이의 가장 중요한 선택·주장은 무엇이고, 나라면 어떻게 했을까?',
    '- 동의하기 어려운 대목이 있다면? 그 이유는?',
    '- 반대편에 서서 말해 본다면 어떤 말이 가능할까?',
    `- ${b}의 앞부분과 비교해 달라진 생각이나 인물이 있나?`,
    '- 지금 우리 생활에서 비슷한 일을 겪은 적은?', '',
    '4. 마무리 (10분)', '- 오늘 생각이 바뀐 점 하나', '- 이번 주에 해 볼 것 하나', '- 다음에 읽을 범위',
  ].join('\n');
}

export function guidePrompt({ book, range }) {
  return [
    '독서 토론 교재를 한국어로 만들어 줘.',
    `책: ${book || '(안 적음)'}`, `범위: ${range || '(안 적음)'}`,
    '구성: 범위 핵심 정리 / 핵심 개념이나 인물 / 토론 주제 5개(주제마다 찬반이나 다른 관점 한 줄) / 나에게 적용하는 질문 / 진행 순서(약 60분)',
    '이 책의 해당 범위 내용을 확실히 알지 못하면 지어내지 말고, 본문을 붙여 달라고 먼저 말해 줘.',
  ].join('\n');
}

// ChatGPT 같은 AI에 붙여 넣어 제대로 된 요약을 받을 때 쓰는 글.
export function aiPrompt({ title, book, range, transcript }) {
  return [
    '아래는 독서 토론을 받아 적은 글이야. 잘못 받아 적은 말은 문맥으로 바로잡고, 없는 내용은 만들지 말고 한국어 노트로 정리해 줘.',
    '형식: 핵심 요약 3~5줄 / 나온 의견 / 남은 질문 / 다음에 할 일',
    '', `책: ${book || '(안 적음)'}`, `범위: ${range || '(안 적음)'}`, `제목: ${title || '(안 적음)'}`, '', transcript,
  ].join('\n');
}

export function toMarkdown(notes) {
  return notes.map((n) => [
    `# ${n.title}`, '', new Date(n.ts).toLocaleString('ko-KR'),
    ...(n.book ? [`책: ${n.book}`] : []), ...(n.range ? [`범위: ${n.range}`] : []), '',
    '## 요약', n.summary, '', ...(n.guide ? ['## 토론 교재', n.guide, ''] : []), '## 받아 적은 전체 글', n.transcript, '',
  ].join('\n')).join('\n');
}

export function load(raw) {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((n) => n && typeof n.transcript === 'string') : [];
  } catch { return []; }
}
