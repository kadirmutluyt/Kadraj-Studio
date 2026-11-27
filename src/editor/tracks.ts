import {validateSequence,moveClip,type Sequence,type MediaKind} from './sequence.ts';
import {preparePlayback} from './playback.ts';

export function insertTrack(s:Sequence,kind:MediaKind,index=s.tracks.length,id:string=crypto.randomUUID(),automatic=false):Sequence {
 const tracks=[...s.tracks];
 tracks.splice(Math.max(0,Math.min(index,tracks.length)),0,{id,kind,name:`${kind==='video'?'Video':'Ses'} ${1+s.tracks.filter(t=>t.kind===kind).length}`,automatic});
 return validateSequence({...s,tracks});
}
export function reorderTrack(s:Sequence,id:string,delta:number):Sequence {
 const index=s.tracks.findIndex(t=>t.id===id),next=index+delta;
 if(index<0||next<0||next>=s.tracks.length)return s;
 const tracks=[...s.tracks];[tracks[index],tracks[next]]=[tracks[next],tracks[index]];
 return validateSequence({...s,tracks});
}
export function cleanAutomaticTracks(s:Sequence):Sequence {
 return validateSequence({...s,tracks:s.tracks.filter(t=>!t.automatic||t.kind==='subtitle'||s.clips.some(c=>c.trackId===t.id))});
}
/** Channel editing is available before compositing; reject unsupported video overlap. */
export function transferClip(s:Sequence,id:string,trackId:string,time:number):Sequence {
 const next=moveClip(s,id,Math.max(0,time),trackId);
 preparePlayback(next);
 return cleanAutomaticTracks(next);
}
