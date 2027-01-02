import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeSegments, sentences, summarize, summaryText, toMarkdown, load, detectRange, aiPrompt, studyGuide, guidePrompt } from './core.mjs';

test('같은 말이 길어지며 반복되면 한 번만 남긴다', () => {
  assert.deepEqual(mergeSegments(['안녕', '안녕 하세요', ' ', '반갑습니다']), ['안녕 하세요', '반갑습니다']);
});
test('마침표 없는 긴 말도 문장으로 나눈다', () => {
  const s = sentences('저는 이 책에서 자유라는 말이 제일 기억에 남았어요 왜냐하면 주인공이 끝까지 선택을 미루다가 마지막에야 결정하거든요 그게 좀 답답했습니다');
  assert.ok(s.length >= 3);
});
test('결론 문장과 질문을 뽑는다', () => {
  const r = summarize('오늘 날씨가 좋네요.\n자유는 선택의 책임이라고 봐요.\n선택을 안 하는 것도 자유일까요?\n점심 먹었어요.\n결론은 자유에는 책임이 따른다는 거예요.');
  assert.ok(r.points.some((p) => p.startsWith('결론은')));
  assert.deepEqual(r.questions, ['선택을 안 하는 것도 자유일까요?']);
  assert.ok(r.keywords.includes('자유'));
});
test('빈 글은 빈 요약', () => assert.equal(summaryText('  '), ''));
test('내보내기와 깨진 저장값', () => {
  assert.match(toMarkdown([{ title: '모임', ts: 0, summary: 's', transcript: 't' }]), /# 모임[\s\S]*## 요약\ns/);
  assert.deepEqual(load('{oops'), []);
});
test('쪽과 장 범위를 찾는다', () => {
  assert.equal(detectRange('오늘은 32쪽부터 45페이지까지 읽었고 3장이 좋았어요. p. 50도요'), '32–45쪽, 3장, 50쪽');
  assert.equal(detectRange('30에서 50페이지'), '30–50쪽');
  assert.equal(detectRange('사진 2장면, 2027년'), '');
});
test('책과 범위가 내보내기와 AI 요청에 들어간다', () => {
  const n = { title: 't', book: '데미안', range: '3장', ts: 0, summary: 's', transcript: 'x' };
  assert.match(toMarkdown([n]), /책: 데미안\n범위: 3장/);
  assert.match(aiPrompt(n), /책: 데미안\n범위: 3장/);
});
test('범위를 넣은 토론 교재를 만든다', () => {
  assert.match(studyGuide({ book: '데미안', range: '3장' }), /『데미안』 3장[\s\S]*토론 주제/);
  assert.match(guidePrompt({ book: '데미안', range: '3장' }), /범위: 3장[\s\S]*지어내지/);
});
