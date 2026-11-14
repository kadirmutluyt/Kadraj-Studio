import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alignmentMessage, canExportAlignment, cueWarnings } from '../src/alignment.ts';

test('automatic mode has no new export requirement', () => {
  assert.equal(canExportAlignment(undefined, ''), true);
});
test('failed alignment cannot be approved or bypassed', () => {
  assert.equal(canExportAlignment({status:'failed',sourceText:'Gol!'}, 'Gol!'), false);
});
test('suspect result can export directly without approval', () => {
  const result = {status:'needs_review',sourceText:'Arda Güler!'};
  assert.equal(canExportAlignment(result, result.sourceText), true);
  assert.equal(canExportAlignment(result, result.sourceText), true);
});
test('changed source invalidates even an approved result', () => {
  for (const status of ['ok','needs_review']) {
    assert.equal(canExportAlignment({status,sourceText:'Gol!'}, 'Gol oldu!'), false);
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

test('warnings stay attached to timed cues after editing text or regrouping', () => {
  const result = {status:'needs_review',alignedWords:[
    {index:0,text:'Arda',start:0,end:.5,issues:[]},
    {index:1,text:'Güler',start:.5,end:1,issues:['low_probability']},
    {index:2,text:'gol',start:1,end:1.5,issues:['unconfirmed_word']} ]};
  assert.deepEqual(cueWarnings(result,{start:0,end:1,text:'Düzenlenmiş metin'}).map(w=>w.index),[1]);
  assert.deepEqual(cueWarnings(result,{start:0,end:1.5}).map(w=>w.index),[1,2]);
  assert.deepEqual(cueWarnings({...result,status:'failed'},{start:0,end:2}),[]);
});
