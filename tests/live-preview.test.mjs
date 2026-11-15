import {test} from 'node:test';
import assert from 'node:assert/strict';
import {particles,particleAt,qualities} from '../src/effects/particles.ts';
test('particle seed is stable across toggles, seek and presets; bounded to 120',async()=>{
  const a=await particles('Ronaldo Türkçe'),b=await particles('Ronaldo Türkçe');
  assert.deepEqual(a,b);assert.equal(a.length,120);
  assert.notDeepEqual(a,await particles('another'));
  const point=particleAt(a[0],30,2,10,.8);
  assert.deepEqual(point,particleAt(a[0],30,2,10,.8));
  assert.notDeepEqual(point,particleAt(a[0],31,2,10,.8));
  assert.ok(point.alpha>=0&&point.alpha<=1);
});
test('quality levels really bound resolution, frame rate and particle workload',()=>{
  assert.deepEqual([qualities.low.width,qualities.balanced.width,qualities.high.width],[270,540,720]);
  for(const q of Object.values(qualities)){assert.equal(q.width/q.height,9/16);assert.ok(q.particles<=120&&q.fps<=60);}
  assert.ok(qualities.low.width*qualities.low.height<qualities.balanced.width*qualities.balanced.height);
  assert.ok(qualities.low.particles<qualities.balanced.particles&&qualities.balanced.particles<qualities.high.particles);
});
