import {splitClip,volumeClip,deleteClip,type Sequence,type Clip} from './sequence';
export function ClipInspector({sequence,clip,position,busy,onChange,onClear,onError}:{sequence:Sequence;clip:Clip;position:number;busy:boolean;onChange:(s:Sequence,key?:string)=>void;onClear:()=>void;onError:(message:string)=>void}){
 return <fieldset disabled={busy}><h3>Seçili medya klibi</h3><p className="hint">{clip.timelineStart.toFixed(2)} → {(clip.timelineStart+clip.duration).toFixed(2)} sn · Kaynak {clip.sourceStart.toFixed(2)} → {clip.sourceEnd.toFixed(2)} sn</p>
 <button disabled={position<=clip.timelineStart||position>=clip.timelineStart+clip.duration} onClick={()=>{try{onChange(splitClip(sequence,clip.id,position));}catch(e){onError(String(e));}}}>İmleçte böl</button>
 <label>Ses seviyesi (kurgu ayarı)<input aria-label="Klip ses seviyesi" type="range" min={0} max={1} step={.05} value={clip.volume} onChange={e=>onChange(volumeClip(sequence,clip.id,Number(e.target.value)),'clip-volume:'+clip.id)}/>{Math.round(clip.volume*100)}%</label>
 <p className="hint">Ses seviyesi önizlemede uygulanır; birleşik MP4 çıktısı henüz desteklenmiyor.</p><button onClick={()=>{onChange(deleteClip(sequence,clip.id));onClear();}}>Klibi sil</button></fieldset>;
}
