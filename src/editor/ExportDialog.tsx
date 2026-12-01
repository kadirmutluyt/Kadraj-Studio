import {useEffect,useRef} from 'react';
import type {Media,Preset} from '../types';
export type ExportEncoder='cpu'|'nvenc';
interface Props{media:Pick<Media,'fps'>;sequenceClips?:number;sequenceError?:string;fit:Preset['fit'];busy:boolean;encoder?:ExportEncoder;onEncoder?:(encoder:ExportEncoder)=>void;onFit:(fit:Preset['fit'])=>void;onClose:()=>void;onExport:()=>void}
export function ExportDialog({media,sequenceClips,sequenceError,fit,busy,encoder='cpu',onEncoder,onFit,onClose,onExport}:Props){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const dialog=ref.current!;dialog.showModal();return()=>dialog.close();},[]);
 return <dialog ref={ref} className="export-dialog" aria-labelledby="export-heading" onCancel={e=>{e.preventDefault();if(!busy)onClose();}}>
 <h2 id="export-heading">Video dışa aktar</h2><p className="hint">MP4 · H.264 video · AAC ses</p>
 <dl><dt>Çözünürlük</dt><dd>1080 × 1920 · Dikey</dd><dt>FPS</dt><dd>{sequenceClips!==undefined?'Sabit 30 FPS · Timeline':'Kaynağa göre'}{media.fps>0?` · ${media.fps.toFixed(2)} FPS`:''}</dd><dt>Kalite</dt><dd>{encoder==='nvenc'?'Yüksek · NVIDIA P6 / CQ 19':'Yüksek · CRF 20'}</dd></dl><p className="hint">Bu sürümde çözünürlük, FPS ve kalite motor tarafından belirlenir. Önizleme kalitesi çıktıyı değiştirmez.</p>
 {onEncoder&&<label>Video kodlayıcı<select value={encoder} disabled={busy} onChange={e=>onEncoder(e.target.value as ExportEncoder)}><option value="cpu">CPU · uyumlu (varsayılan)</option><option value="nvenc">NVIDIA NVENC · donanım kodlama</option></select></label>}
 {encoder==='nvenc'&&<p className="hint">Uyumlu NVIDIA GPU ve sürücü gerektirir. Kullanılamazsa CPU ile yeniden denenir ve bildirilir. CQ ve CRF aynı ölçek değildir; dosya boyutu daha büyük olabilir. Efekt ve altyazı işleme CPU’da kalır.</p>}
 {sequenceClips!==undefined&&<p role="status">{sequenceClips} toplam video/görsel/ses klibi. Aynı anda 2 video / 4 görsel katman.</p>}{sequenceError&&<p role="alert">{sequenceError}</p>}<label>Görüntü yerleşimi<select value={fit} disabled={busy} onChange={e=>onFit(e.target.value as Preset['fit'])}><option value="pad">Tam görüntü · siyah dolgu</option><option value="crop">Doldur · merkezden kırp</option></select></label>
 <p className="hint">{fit==='pad'?'Görüntünün tamamı korunur; kalan alan siyah doldurulur.':'Görüntü oranı korunur; sığmayan kenarlar merkezden kırpılır.'}</p>
 <div className="row"><button disabled={busy} onClick={onClose}>Vazgeç</button><button className="primary" disabled={busy||!!sequenceError||(sequenceClips!==undefined&&(sequenceClips<1))} onClick={onExport}>Konum seç ve dışa aktar</button></div>
 </dialog>;
}
