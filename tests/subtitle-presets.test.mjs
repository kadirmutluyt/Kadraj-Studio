import {test} from 'node:test';import assert from 'node:assert/strict';
import {builtins,yellow} from '../src/subtitles/style.ts';
import {savePreset,deletePreset,validatePresets,presetData} from '../src/subtitles/presets.ts';
test('subtitle presets survive JSON persistence and preserve Turkish names',()=>{
 let p=savePreset([],'İlkay Gündoğan – Beyaz',{...yellow,color:'#FFFFFF'});const id=p[0].id;
 p=validatePresets(JSON.parse(JSON.stringify(presetData(p))));assert.equal(p[0].name,'İlkay Gündoğan – Beyaz');
 p=savePreset(p,'Vinícius Júnior',{...p[0].style,italic:true},id);assert.equal(p[0].id,id);assert.equal(p[0].style.italic,true);assert.deepEqual(deletePreset(p,id),[]);
});
test('all base presets are immutable and duplicate names are rejected',()=>{
 assert.equal(builtins.length,3);assert.equal(yellow.color,'#FFD700');assert.equal(yellow.backgroundOpacity,.15);
 assert.throws(()=>savePreset([],'Kadraj Yellow',yellow));assert.throws(()=>savePreset([],'changed',yellow,'kadraj-yellow'));assert.throws(()=>deletePreset([],'kadraj-yellow'));
 const p=savePreset([],'Özel',yellow);assert.throws(()=>savePreset(p,'Özel',yellow));
});
