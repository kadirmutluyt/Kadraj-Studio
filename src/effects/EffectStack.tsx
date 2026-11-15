import { createEffect, definitions, moveEffect, type Effect } from './model';
import './effects.css';

export function EffectStack({effects,onChange,busy,onSave,onLoad}: {
  effects:Effect[];onChange:(effects:Effect[])=>void;busy:boolean;onSave:()=>void;onLoad:()=>void;
}) {
  return <fieldset className="effect-stack" disabled={busy}>
    <h2><span>Effect Stack</span><small>{effects.length}/8</small></h2>
    <p className="hint">Üstten alta uygulanır. Efektler tüm video boyunca, altyazının altında çalışır.</p>
    <div className="row"><button disabled={effects.length>=8} onClick={()=>onChange([...effects,createEffect('vignette',effects.length)])}>＋ Vignette</button><button disabled={effects.length>=8} onClick={()=>onChange([...effects,createEffect('floating_dust',effects.length)])}>＋ Dust</button></div>
    {effects.map((effect,index)=><article className="effect-card" key={effect.id}>
      <label className="effect-heading"><input type="checkbox" checked={effect.enabled} onChange={e=>onChange(effects.map(item=>item.id===effect.id?{...item,enabled:e.target.checked}:item))}/>{index+1}. {definitions[effect.type].name}</label>
      <div className="row"><button aria-label={`${index+1}. efekti yukarı taşı`} disabled={index===0} onClick={()=>onChange(moveEffect(effects,index,-1))}>↑</button><button aria-label={`${index+1}. efekti aşağı taşı`} disabled={index===effects.length-1} onClick={()=>onChange(moveEffect(effects,index,1))}>↓</button><button onClick={()=>onChange(effects.filter(e=>e.id!==effect.id).map((e,order)=>({...e,order})))}>Sil</button></div>
      {Object.entries(definitions[effect.type].parameters).map(([key,param])=><label key={key}>{param.label}<output>{effect.parameters[key]}</output><input type="range" min={param.min} max={param.max} step={param.step} value={effect.parameters[key]} onChange={e=>onChange(effects.map(item=>item.id===effect.id?{...item,parameters:{...item.parameters,[key]:Number(e.target.value)}}:item))}/></label>)}
    </article>)}
    <div className="row"><button onClick={onSave}>JSON kaydet</button><button onClick={onLoad}>JSON yükle</button></div>
    <p className="hint">Efekt değişiklikleri mevcut oynatıcıda canlı gösterilir. Önizleme kalitesi MP4 çıktısını etkilemez; düşük kalitede parçacık sayısı azaltılır. SRT/ASS yalnızca altyazıdır.</p>
  </fieldset>;
}
