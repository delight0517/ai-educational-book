import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { saveDiscussion, listDiscussions } from '../lib.mjs';

test('토론 노트를 책·범위와 함께 저장하고 읽는다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aieb-'));
  const r = saveDiscussion(dir, { book: '데미안', range: '3장', summary: '요약' });
  assert.match(fs.readFileSync(r.file, 'utf8'), /책: 데미안\n범위: 3장/);
  assert.equal(listDiscussions(dir, { book: '데미' }).count, 1);
  assert.throws(() => saveDiscussion(dir, { book: 'x' }));
});
