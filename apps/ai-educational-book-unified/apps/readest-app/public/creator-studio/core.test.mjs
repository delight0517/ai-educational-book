import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject,sampleProjects,propose,review,context,markdown,validateProject,imagePrompt} from './core.mjs';
test('examples validate',()=>{for(const p of sampleProjects())assert.ok(validateProject(p));});
test('three planning templates include wide shots and scripts',()=>{for(const k of ['local','food','game']){let p={...blankProject('부산 골목'),...propose(blankProject('부산 골목'),k)};assert.equal(p.scenes.length,4);assert.ok(p.scenes.some(s=>s.shot==='와이드'));assert.ok(p.scenes.every(s=>s.script&&s.english));assert.ok(markdown(p).includes('영어 자막'));}});
test('compact context limits scenes and excludes binary data',()=>{let p=sampleProjects()[0];p.assetIds=['private-image'];assert.ok(!context(p,1).includes('private-image'));assert.ok(!context(p,1).includes('샷 2'));});
test('review and prompt identify missing production elements',()=>{let p=blankProject('한 끼');assert.ok(review(p).includes('공간을 보여주는 와이드'));assert.ok(imagePrompt(p).includes('한 끼'));assert.equal(Boolean(validateProject({id:'x'})),false);});
