import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
export async function testTimeline(send){
 const read=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 const settle=()=>read('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
 const mouse=(type,x,y,extra={})=>send('Input.dispatchMouseEvent',{type,x,y,...extra});
 const click=async(x,y)=>{await mouse('mousePressed',x,y,{button:'left',clickCount:1});await mouse('mouseReleased',x,y,{button:'left',clickCount:1});await settle();};
 const drag=async(x,y,delta,finish=true)=>{await mouse('mousePressed',x,y,{button:'left',clickCount:1});await mouse('mouseMoved',x+delta,y,{buttons:1,button:'left'});await settle();if(finish){await mouse('mouseReleased',x+delta,y,{button:'left',clickCount:1});await settle();}};
 await settle();let g=await read('window.geometry()');
 await click(g.left+g.scale*6,g.top+110);assert.ok(Math.abs((await read('window.ui.pos'))-6)<.05,'blank seek');
 const x=400,anchor=(g.scroll+x)/g.scale;
 await mouse('mouseWheel',g.left+x,g.top+40,{deltaY:-200,deltaX:0,modifiers:2});await settle();g=await read('window.geometry()');assert.ok(Math.abs((g.scroll+x)/g.scale-anchor)<.05,'pointer anchored zoom');
 await read("document.querySelector('.timeline-viewport').scrollLeft=0");await settle();g=await read('window.geometry()');
 await drag(g.clip.x+g.clip.width/2,g.clip.y+20,g.scale*2);let state=await read('window.ui');assert.equal(state.h.present.cues[0].start,4);assert.equal(state.h.past.length,1);assert.equal(state.draft,null);assert.ok(state.selected);
 g=await read('window.geometry()');await drag(g.clip.x+g.clip.width-3,g.clip.y+20,g.scale*8);state=await read('window.ui');assert.equal(state.h.present.cues[0].end,8,'resize collision bound');assert.equal(state.h.past.length,2);
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'z',code:'KeyZ',modifiers:2});await settle();assert.equal(await read('window.ui.h.present.cues[0].end'),6);
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'y',code:'KeyY',modifiers:2});await settle();assert.equal(await read('window.ui.h.present.cues[0].end'),8);
 g=await read('window.geometry()');await drag(g.clip.x+3,g.clip.y+20,-g.scale*10);assert.equal(await read('window.ui.h.present.cues[0].start'),0,'left resize video bound');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'z',code:'KeyZ',modifiers:2});await settle();
 g=await read('window.geometry()');await drag(g.clip.x+g.clip.width/2,g.clip.y+20,-g.scale,false);assert.ok(await read('window.ui.draft!==null'));
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await mouse('mouseReleased',g.clip.x+g.clip.width/2-g.scale,g.clip.y+20,{button:'left'});await settle();assert.equal(await read('window.ui.h.present.cues[0].start'),4);assert.equal(await read('window.ui.h.past.length'),2);assert.equal(await read('window.ui.draft'),null);
 await read('window.openExport()');await settle();assert.equal(await read("document.querySelector('dialog').open"),true);assert.equal(await read("document.querySelectorAll('dialog select').length"),1,'only supported fit is selectable');
 assert.ok((await read("document.querySelector('dialog').innerText")).includes('1080 × 1920'));assert.ok((await read("document.querySelector('dialog').innerText")).includes('CRF 20'));
 await read("const select=document.querySelector('dialog select');select.value='crop';select.dispatchEvent(new Event('change',{bubbles:true}))");await settle();assert.equal(await read('window.ui.fit'),'crop');
 const button=await read("(()=>{const r=document.querySelector('dialog .primary').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");await click(button.x,button.y);assert.equal(await read('window.ui.exports'),1);
 await send('Emulation.setDeviceMetricsOverride',{width:960,height:640,deviceScaleFactor:1,mobile:false});await settle();assert.equal(await read('document.documentElement.scrollHeight<=640'),true);
 await mkdir('test-output/timeline-ui',{recursive:true});
 const shot=await send('Page.captureScreenshot',{format:'png'});await writeFile('test-output/timeline-ui/timeline.png',Buffer.from(shot.data,'base64'));
 await send('Page.navigate',{url:'http://127.0.0.1:1438/'});
 for(let i=0;i<50;i++){if(await read("!!document.querySelector('.editor-export')"))break;await new Promise(r=>setTimeout(r,50));}
 await settle();assert.equal(await read("document.querySelectorAll('.editor-export').length"),1);
 assert.ok(await read("document.querySelector('.editor-export').getBoundingClientRect().right<=960"));
 assert.ok(await read("document.querySelector('.workspace').getBoundingClientRect().height>190"));
 assert.equal(await read('document.documentElement.scrollHeight<=640'),true);
 const editor=await send('Page.captureScreenshot',{format:'png'});await writeFile('test-output/timeline-ui/editor.png',Buffer.from(editor.data,'base64'));
 await read("window.runTests=()=>({status:'passed',checks:['seek','pointer anchored zoom','drag','both trim handles','bounds and collisions','undo redo','Escape rollback','supported export settings','export callback','960x640 editor layout']})");

}
