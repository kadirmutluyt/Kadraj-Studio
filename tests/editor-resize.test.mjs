import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resizeValue } from '../src/editor/resize.ts';

test('left panel grows toward the preview and respects both size limits', () => {
  assert.equal(resizeValue(270, 60, 210, 420), 330);
  assert.equal(resizeValue(270, -1000, 210, 420), 210);
  assert.equal(resizeValue(270, 1000, 210, 420), 420);
});
test('right panel and timeline grow when their divider moves left or up', () => {
  assert.equal(resizeValue(280, -40, 220, 420, true), 320);
  assert.equal(resizeValue(220, -50, 120, 400, true), 270);
  assert.equal(resizeValue(220, 1000, 120, 400, true), 120);
  assert.equal(resizeValue(220, -1000, 120, 400, true), 400);
});
test('keyboard-sized adjustments remain reversible inside bounds', () => {
  for (const reverse of [false, true]) {
    const next = resizeValue(280, 10, 210, 420, reverse);
    assert.equal(resizeValue(next, -10, 210, 420, reverse), 280);
  }
});
