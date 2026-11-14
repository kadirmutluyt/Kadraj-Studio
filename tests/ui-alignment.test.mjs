import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canExportAlignment } from '../src/alignment.ts';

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
