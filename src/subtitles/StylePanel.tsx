import {useState} from 'react';
import {tasks} from '../tasks/runtime';
import {numericFields,type SubtitleStyle} from './style';
import './subtitles.css';
export function StylePanel({style,onChange,disabled,selected,scope,onScope,safe,onSafe}:{style:SubtitleStyle;onChange:(style:SubtitleStyle)=>void;disabled:boolean;selected:boolean;scope:'all'|'selected';onScope:(scope:'all'|'selected')=>void;safe:boolean;onSafe:(value:boolean)=>void}) {
  const [fonts,setFonts]=useState(['Arial','Segoe UI','Times New Roman']);
  const update=(key:string,value:unknown)=>onChange({...style,[key]:value});
  return <fieldset disabled={disabled} className="subtitle-style">
    <label>Uygulama alanı<select value={scope} onChange={e=>onScope(e.target.value as 'all'|'selected')}><option value="all">Tüm altyazılar</option><option value="selected" disabled={!selected}>Yalnızca seçili altyazı</option></select></label>
    <label>Font ailesi<select value={style.fontFamily} onChange={e=>update('fontFamily',e.target.value)}>{[...new Set([style.fontFamily,...fonts])].map(f=><option key={f}>{f}</option>)}</select></label>
    <button onClick={()=>void tasks.run<{fonts:string[]}>({action:'fonts'}).then(r=>{if(r)setFonts(r.fonts);})}>Windows fontlarını yükle</button>
    <div className="row"><label><input type="checkbox" checked={style.bold} onChange={e=>update('bold',e.target.checked)}/> Kalın</label><label><input type="checkbox" checked={style.italic} onChange={e=>update('italic',e.target.checked)}/> İtalik</label></div>
    {Object.entries(numericFields).filter(([k])=>!k.startsWith('animation')).map(([key,[label,min,max,step]])=><label key={key}>{label}<output>{style[key as keyof SubtitleStyle]}</output><input type="range" min={min} max={max} step={step} value={style[key as keyof SubtitleStyle] as number} onChange={e=>update(key,Number(e.target.value))}/></label>)}
    {([['color','Yazı rengi'],['outlineColor','Outline rengi'],['shadowColor','Gölge rengi'],['backgroundColor','Arka plan rengi'],['highlightColor','Vurgulama rengi']] as const).map(([key,label])=><label key={key}>{label}<div className="row"><input aria-label={label} type="color" value={style[key]} onChange={e=>update(key,e.target.value)}/><input aria-label={label+' HEX'} key={style[key]} defaultValue={style[key]} maxLength={7} onBlur={e=>{if(/^#[0-9a-f]{6}$/i.test(e.target.value))update(key,e.target.value);else{e.target.value=style[key];tasks.notify('warning','Renk #RRGGBB biçiminde olmalı.');}}}/></div></label>)}
    <label>Yatay hizalama<select value={style.align} onChange={e=>update('align',e.target.value)}><option value="left">Sol</option><option value="center">Orta</option><option value="right">Sağ</option></select></label>
    <label>Dikey hizalama<select value={style.vertical} onChange={e=>update('vertical',e.target.value)}><option value="top">Üst</option><option value="middle">Orta</option><option value="bottom">Alt</option></select></label>
    <label><input type="checkbox" checked={safe} onChange={e=>onSafe(e.target.checked)}/> Güvenli alan kılavuzu (çıktıya eklenmez)</label>
    <label>Animasyon<select value={style.animation} onChange={e=>update('animation',e.target.value)}><option value="none">Yok</option><option value="pop">Pop</option><option value="fade">Fade</option><option value="slide">Slide Up</option><option value="highlight">Word Highlight</option></select></label>
    {Object.entries(numericFields).filter(([k])=>k.startsWith('animation')).map(([key,[label,min,max,step]])=><label key={key}>{label}<output>{style[key as keyof SubtitleStyle]}</output><input disabled={style.animation==='none'||style.animation==='highlight'||(key==='animationIntensity'&&style.animation==='fade')} type="range" min={min} max={max} step={step} value={style[key as keyof SubtitleStyle] as number} onChange={e=>update(key,Number(e.target.value))}/></label>)}
    <p className="hint">Word Highlight kelime zamanlarını kullanır. Önizleme Canvas, çıktı libass: font kenarlarında küçük farklar olabilir.</p>
  </fieldset>;
}
