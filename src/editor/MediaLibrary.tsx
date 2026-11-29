import type {Sequence} from './sequence';
export function MediaLibrary({sequence,busy,errors,onAdd}:{sequence:Sequence;busy:boolean;errors:Record<string,string>;onAdd:()=>void}){
 return <div className="media-library"><button disabled={busy} onClick={onAdd}>＋ Video / görsel / ses dosyaları ekle</button><p className="hint">Dosyayı Video veya Ses kanalına sürükleyin. Üst kanallar önde görünür; MP4 çıktısı katmanları birleştirir.</p>
 {sequence.assets.map(a=><div key={a.id} className="media-asset" draggable={!busy&&!errors[a.path]} onDragStart={e=>{e.dataTransfer.setData('application/x-kadraj-asset',a.id);e.dataTransfer.effectAllowed='copy';}} title={a.path}>
 <strong>{a.path.split(/[\\/]/).pop()}</strong><small>{a.kind==='video'?'Video':a.kind==='image'?'Görsel':'Ses'} · {a.duration.toFixed(2)} sn</small>{errors[a.path]&&<span role="status">⚠ Dosya kullanılamıyor: {errors[a.path]}</span>}
 </div>)}</div>;
}
