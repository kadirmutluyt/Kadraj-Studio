import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alignmentMessage, canExportAlignment } from '../src/alignment.ts';

test('automatic mode has no new export requirement', () => {
  assert.equal(canExportAlignment(undefined, false, ''), true);
});
test('failed alignment cannot be approved or bypassed', () => {
  assert.equal(canExportAlignment({status:'failed',sourceText:'Gol!'}, true, 'Gol!'), false);
});
test('suspect result requires explicit review', () => {
  const result = {status:'needs_review',sourceText:'Arda Güler!'};
  assert.equal(canExportAlignment(result, false, result.sourceText), false);
  assert.equal(canExportAlignment(result, true, result.sourceText), true);
});
test('changed source invalidates even an approved result', () => {
  for (const status of ['ok','needs_review']) {
    assert.equal(canExportAlignment({status,sourceText:'Gol!'}, true, 'Gol oldu!'), false);
  }
});

test('failed alignment exposes its reason in the main status', () => {
  const result = {status:'failed',summary:{timed:3,total:4},issues:[{severity:'error',message:'Kelime süresi sıfır.'},{severity:'error',message:'Kelime süresi sıfır.'}]};
  const message = alignmentMessage(result);
  assert.match(message, /Altyazı oluşturulamadı/);
  assert.match(message, /3\/4/);
  assert.equal(message.split('Kelime süresi sıfır.').length,2);
});
test('reviewable alignment explicitly reports created cue count', () => {
  assert.match(alignmentMessage({status:'needs_review',cues:[{},{}]}), /2 altyazı bloğu oluşturuldu/);
});
