import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEffect,moveEffect} from '../src/effects/model.ts';
test('multiple instances have independent ids and parameters',()=>{
  const a=createEffect('vignette',0),b=createEffect('vignette',1);
  assert.notEqual(a.id,b.id);a.parameters.intensity=0;assert.equal(b.parameters.intensity,.55);
});
test('reordering preserves parameters and identity and normalizes order',()=>{
  const a=createEffect('vignette',0),b=createEffect('floating_dust',1);
  const changed=moveEffect([a,b],1,-1);
  assert.deepEqual(changed.map(e=>e.id),[b.id,a.id]);
  assert.deepEqual(changed.map(e=>e.order),[0,1]);assert.equal(changed[0].parameters,b.parameters);
  assert.equal(moveEffect(changed,0,-1),changed);
});
