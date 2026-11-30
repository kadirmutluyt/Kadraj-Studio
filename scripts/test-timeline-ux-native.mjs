import assert from 'node:assert/strict';
const pages=await(await fetch('http://127.0.0.1:9232/json')).json(),page=pages.find(p=>p.url.includes('timeline-ui'));if(!page)throw Error('Start native timeline UX harness on 9232');
const ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const pending=new Map();ws.onmessage=e=>{const v=JSON.parse(e.data);if(pending.has(v.id)){pending.get(v.id)(v);pending.delete(v.id);}};
const send=(method,params)=>new Promise(r=>{const n=++id;pending.set(n,r);ws.send(JSON.stringify({id:n,method,params}));});
const read=async expression=>{const v=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(v.result.exceptionDetails)throw Error(JSON.stringify(v));return v.result.result.value;};
const settle=()=>new Promise(r=>setTimeout(r,120));const mouse=(type,x,y)=>send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
try{
 await read('window.enableMedia()');await settle();await read("document.querySelector('.media-quick-add').click()");await settle();let state=await read('window.ui');assert.equal(state.h.present.sequence.clips.length,1);assert.equal(state.h.past.length,1);
 const r=await read("(()=>{const r=document.querySelector('.clip-volume-line').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");await mouse('mousePressed',r.x,r.y);await mouse('mouseMoved',r.x,r.y+20);await settle();state=await read('window.ui');assert.equal(state.h.past.length,1);assert.ok(state.draft.sequence.clips[0].volume<.6);await mouse('mouseReleased',r.x,r.y+20);await settle();state=await read('window.ui');assert.equal(state.h.past.length,2);assert.ok(state.h.present.sequence.clips[0].volume<.6);assert.equal(state.draft,null);
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'z',code:'KeyZ',modifiers:2});await settle();assert.equal((await read('window.ui')).h.present.sequence.clips[0].volume,1);await send('Input.dispatchKeyEvent',{type:'keyDown',key:'y',code:'KeyY',modifiers:2});await settle();await read('window.reopen()');await settle();assert.ok((await read('window.ui')).h.present.sequence.clips[0].volume<.6);
 await read("document.querySelectorAll('.media-quick-add')[1].click()");await settle();assert.equal(await read("document.querySelectorAll('.clip-volume-line').length"),1);
 for(let i=0;i<8;i++){await read("document.querySelector('.timeline-toolbar button').click()");await settle();}
 const ruler=await read("document.querySelector('.timeline-ruler').getBoundingClientRect().top");await read("document.querySelector('.timeline-viewport').scrollTop=500");await settle();assert.ok(Math.abs((await read("document.querySelector('.timeline-ruler').getBoundingClientRect().top"))-ruler)<1);
 console.log('Native quick add, volume draft/single commit, undo/redo/reopen, silent video guard and sticky ruler passed');
}finally{ws.close();}
