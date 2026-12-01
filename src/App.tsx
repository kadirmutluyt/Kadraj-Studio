import {appendAsset,importBatch} from './editor/mediaUX';
import {editAtPlayhead,recognitionTarget,handleEditorShortcut} from './editor/shortcuts';
import {relinkAsset} from './editor/sequence';
import {LayerPlayer} from './editor/LayerPlayer';
import {layered,exportIssue,transformClip,identity} from './editor/layers';
import {previewPath} from './editor/previewSource';
import {type Transport} from './editor/SequencePlayer';
import {ClipInspector} from './editor/ClipInspector';
import {MediaLibrary} from './editor/MediaLibrary';
import {mediaCues,isMediaId} from './editor/mediaEditing';
import {emptySequence,legacySequence,addAsset,supportsLegacyPlayback,type Asset} from './editor/sequence';
import {SubtitleTimeline} from './editor/SubtitleTimeline';
import {ExportDialog,type ExportEncoder} from './editor/ExportDialog';
import {auditDocument} from './subtitles/timing';
import { type CSSProperties, useEffect, useMemo, useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { invoke, convertFileSrc, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { open, save, confirm } from '@tauri-apps/plugin-dialog';
import { initialPreset, type Cue, type Word, type Media, type Preset } from './types';
import { canExportAlignment, type AlignmentResult } from './alignment';
import { AlignmentInput, AlignmentNotice, CueWarning } from './AlignmentPanel';

import { tasks } from './tasks/runtime';
import type { Request } from './tasks/store';
import { TaskCenter, ActiveTask } from './tasks/TaskCenter';

import { EffectStack } from './effects/EffectStack';
import type { Effect } from './effects/model';
import { LiveEffects } from './effects/LiveEffects';
import type { LiveStatus } from './effects/live';
import { qualities, type PreviewQuality } from './effects/particles';

import { emptyDocument, hasWordTimes, fromRecognition, editText, regroupDocument, estimateTimes, splitCue, mergeCue, deleteCue, timeCue, changeHistory, undoHistory, redoHistory, type History, type SubtitleDocument, type Grouping } from './subtitles/document';
import { PresetPanel } from './subtitles/PresetPanel';
import { StylePanel } from './subtitles/StylePanel';
import { SubtitleCanvas } from './subtitles/SubtitleCanvas';
import { yellow, validStyle, type SubtitleStyle } from './subtitles/style';
import { layoutSubtitle } from './subtitles/layout';
import { useProject } from './subtitles/useProject';
import { validateProject, type Project } from './subtitles/project';

import { Splitter } from './editor/Splitter';

const time = (v: number) => `${Math.floor(v / 60).toString().padStart(2, '0')}:${(v % 60).toFixed(2).padStart(5, '0')}`;

export default function App() {
  const [exportEncoder,setExportEncoder]=useState<ExportEncoder>('cpu');
  const [tab, setTab] = useState<'media' | 'captions' | 'effects'>('media');
  const [effects, setEffects] = useState<Effect[]>([]);
  const [quality,setQuality]=useState<PreviewQuality>('balanced');
  const [gpuStatus,setGpuStatus]=useState<LiveStatus>('idle');
  const liveStatus=useCallback((status:LiveStatus,error?:unknown)=>{setGpuStatus(status);if(error)tasks.notify('warning',String(error),'gpu-preview-unavailable');},[]);
  const [leftWidth, setLeftWidth] = useState(270);
  const [rightWidth, setRightWidth] = useState(280);
  const [timelineHeight, setTimelineHeight] = useState(260);
  const [selectedId, setSelectedId] = useState<string>();
  const transport=useRef<Transport|null>(null);
  const [playing, setPlaying] = useState(false);
  const [previewVolume,setPreviewVolume]=useState(1);
  const [projectSource,setProjectSource]=useState<string>();
  const [media, setMedia] = useState<Media>();
  const [history,setHistory]=useState<History>({past:[],present:emptyDocument(),future:[]});
  const [timelineDraft,setTimelineDraft]=useState<SubtitleDocument|null>(null);
  const [timelineActive,setTimelineActive]=useState(false);
  const [exportOpen,setExportOpen]=useState(false);
  const doc=history.present,cues=(timelineDraft??doc).cues;
  const editDoc=useMemo(()=>doc.sequence?doc:{...doc,sequence:media?legacySequence(media.path,media.duration):emptySequence()},[doc,media]);
  const [transformDraft,setTransformDraft]=useState<{id:string;value:typeof identity}|null>(null);
  const sequence=editDoc.sequence!;
  const inspectorSequence=transformDraft?transformClip(sequence,transformDraft.id,transformDraft.value):timelineDraft?.sequence??sequence;
  const hasLayers=layered(sequence),PreviewPlayer=LayerPlayer;
  const [recentAssets,setRecentAssets]=useState<string[]>([]);
  const [audioInfo,setAudioInfo]=useState<Record<string,boolean>>({});
  const [revealClip,setRevealClip]=useState<string>();
  useEffect(()=>{if(!recentAssets.length)return;const t=setTimeout(()=>setRecentAssets([]),3000);return()=>clearTimeout(t);},[recentAssets]);
  const [assetErrors,setAssetErrors]=useState<Record<string,string>>({});
  const multi=!!doc.sequence&&!supportsLegacyPlayback(doc.sequence,projectSource);
  const duration=Math.max(media?.duration??0,...cues.map(c=>c.end),...sequence.clips.map(c=>c.timelineStart+c.duration),20)+(multi?10:0);
  useEffect(()=>{if(multi){video.current?.pause();setPlaying(false);}},[multi]);
  const timing=useMemo(()=>auditDocument(doc,multi?Math.max(0,...sequence.clips.map(c=>c.timelineStart+c.duration)):media?.duration),[doc,media?.duration,multi,sequence]);
  const [styleScope,setStyleScope]=useState<'all'|'selected'>('all');
  const [safeArea,setSafeArea]=useState(true);
  const baseStyle=useMemo(()=>({...yellow,...doc.defaultStyle}) as SubtitleStyle,[doc.defaultStyle]);
  const [splitAt,setSplitAt]=useState(1);
  const commit=(next:SubtitleDocument,key?:string)=>setHistory(h=>changeHistory(h,next,key));
  const undo=()=>setHistory(undoHistory),redo=()=>setHistory(redoHistory);
  const [preset, setPreset] = useState<Preset>(initialPreset);
  const [model, setModel] = useState('base');
  const [mode, setMode] = useState<'auto' | 'align'>('auto');
  const [script, setScript] = useState('');
  const [alignment, setAlignment] = useState<AlignmentResult>();
  const taskState = useSyncExternalStore(tasks.subscribe, tasks.getSnapshot);
  const [interactionBusy, setInteractionBusy] = useState(false);
  const interactionLock = useRef(false);
  const engineBusy = taskState.activeId !== null || interactionBusy;
  const busy = engineBusy || timelineActive;
  const [position, setPosition] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(()=>{if(video.current)video.current.volume=previewVolume;},[previewVolume,multi,media?.preview]);
  const canvas = useRef<HTMLDivElement>(null);
  const previewStage = useRef<HTMLDivElement>(null);
  const inspectorScroll = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const active = cues.find(c => position >= c.start && position < c.end);

  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === previewStage.current);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === previewStage.current) await document.exitFullscreen();
      else await previewStage.current?.requestFullscreen();
    } catch (error) { tasks.reportError(error); }
  }



  useEffect(() => {
    const element=video.current;
    return()=>{if(element){element.pause();element.removeAttribute('src');element.load();}};
  },[media?.preview]);

  useEffect(() => {
    if (!isTauri()) return;
    const subscription = listen<string>('close-blocked', e => tasks.notify('info', e.payload, `${tasks.getSnapshot().activeId}:close`));
    return () => { void subscription.then(stop => stop()).catch(error => tasks.reportError(error)); };
  }, []);

  function task<T>(request: Request): Promise<T | undefined> { return tasks.run<T>(request); }
  async function safely(action: () => Promise<void>) {
    if (interactionLock.current || tasks.getSnapshot().activeId) return;
    interactionLock.current = true; setInteractionBusy(true);
    try { await action(); } catch (error) { tasks.reportError(error); }
    finally { interactionLock.current = false; setInteractionBusy(false); }
  }
  async function addMedia(){
    const paths=await open({multiple:true,filters:[{name:'Video, görsel ve ses',extensions:['mp4','mov','mkv','mp3','wav','m4a','aac','flac','ogg','png','jpg','jpeg','webp']}]});if(!paths)return;
    const result=await task<{assets:(Omit<Asset,'id'>&{error?:string})[]}>({action:'catalog',paths:Array.isArray(paths)?paths:[paths]});if(!result)return;
    const batch=importBatch(sequence,result.assets);setAssetErrors(e=>{const next={...e,...batch.errors};for(const item of result.assets)if(!item.error)delete next[item.path];return next;});if(batch.added.length){commit({...editDoc,sequence:batch.sequence});setRecentAssets(batch.added);}if(batch.message)tasks.notify(batch.failed?'warning':batch.added.length?'success':'info',batch.message);
  }
  function quickAdd(id:string){const next=appendAsset(sequence,id),clip=next.clips.at(-1)!;commit({...editDoc,sequence:next});setSelectedId('media:'+clip.id);setRevealClip(clip.id);}

  async function relinkLibraryAsset(id:string){
    const asset=sequence.assets.find(a=>a.id===id);if(!asset)return;
    if(asset.path===projectSource&&!multi){await relinkVideo();return;}
    const path=await open({multiple:false});if(!path)return;
    const result=await task<{assets:(Omit<Asset,'id'>&{error?:string})[]}>({action:'catalog',paths:[path]});const replacement=result?.assets[0];if(!replacement)return;if(replacement.error)throw Error(replacement.error);
    const next=relinkAsset(sequence,id,{path:replacement.path,kind:replacement.kind,duration:replacement.duration,hasAudio:replacement.hasAudio});commit({...editDoc,sequence:next});setAssetErrors(e=>{const next={...e};delete next[asset.path];return next;});tasks.notify('success','Medya yeniden bağlandı; klip zamanları korundu.');
  }
  async function checkAssets(assets:Asset[]){
    if(!assets.length)return;
    const result=await task<{assets:{path:string;error?:string;hasAudio?:boolean}[]}>({action:'catalog',paths:assets.map(a=>a.path)});
    if(result)setAudioInfo(Object.fromEntries(result.assets.filter(a=>!a.error&&a.hasAudio!==undefined).map(a=>[a.path,a.hasAudio!])));
    if(result)setAssetErrors(Object.fromEntries(result.assets.filter(a=>a.error).map(a=>[a.path,a.error!])));
  }
  async function importVideo() {
    if ((cues.length||sequence.assets.length>0) && !await confirm('Yeni video mevcut altyazıları ve medya kurgusunu kaldırır. Devam edilsin mi?', { title: 'Video değiştir' })) return;
    const path = await open({ multiple: false, filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv'] }] });
    if (!path) return;
    const result = await task<Media>({ action: 'import', path });
    if (result) { setMedia(result); setProjectSource(result.path); setSelectedId(undefined); setPlaying(false); setHistory({past:[],present:emptyDocument(),future:[]}); setPosition(0); setAlignment(undefined); }
  }
  async function relinkVideo(){
    if(multi){tasks.notify('warning','Bu işlem yalnız tek video projesinde kullanılabilir.');return;}
    const path=await open({multiple:false,filters:[{name:'Kaynak video',extensions:['mp4','mov','mkv']}]});if(!path)return;
    const result=await task<Media>({action:'import',path});if(!result)return;
    if(cues.some(c=>c.end>result.duration+.05))throw Error('Yeni video altyazı zamanlarından kısa. Düzenlemeler korunarak işlem durduruldu.');
    setMedia(result);setProjectSource(result.path);if(doc.sequence)commit({...doc,sequence:legacySequence(result.path,result.duration)});setPosition(0);tasks.notify('info','Kaynak video bağlandı; altyazı düzenlemeleri korundu.');
  }
  const analysisTarget=multi?recognitionTarget(sequence,selectedId?.replace(/^media:/,'')):media?{path:media.path}:recognitionTarget(sequence,selectedId?.replace(/^media:/,''));
  async function recognize() {
    if (!analysisTarget) {tasks.notify('warning','Analiz için video veya ses klibi seçin.');return;}
    if (cues.length && !await confirm('Yeniden oluşturma mevcut metin düzenlemelerini değiştirir. Devam edilsin mi?')) return;
    if (mode === 'align') {
      const result = await task<AlignmentResult>({ action: 'align', ...analysisTarget, text: script, model, count: doc.grouping });
      if (result) {
        if(result.status==='failed'&&!cues.length)setAlignment(result);
        if (result.status !== 'failed'&&result.cues.length) {
          setAlignment(result);
          commit({...fromRecognition(result.cues,result.words,doc.grouping),defaultStyle:doc.defaultStyle,sequence:doc.sequence});
        }
      }
      return;
    }
    const result = await task<{ cues: Cue[]; words: Word[];status?:string;timingIssues?:{index:number;message:string}[] }>({ action: 'transcribe', ...analysisTarget, model, count: doc.grouping });
    if(result&&!result.cues.length)tasks.notify('warning','Bu aralıkta konuşma tanınamadı. Mevcut altyazılar korundu; modeli veya seçili klibi kontrol edin.');
    if (result&&result.cues.length) { commit({...fromRecognition(result.cues,result.words,doc.grouping),defaultStyle:doc.defaultStyle,sequence:doc.sequence,importWarnings:result.timingIssues?.map(i=>`Kelime ${i.index+1}: ${i.message}`)}); setAlignment(undefined); }
  }
  async function loadScript() {
    const path = await open({ multiple: false, filters: [{ name: 'Seslendirme metni', extensions: ['txt'] }] });
    if (!path) return;
    const result = await task<{ text: string }>({ action: 'read_text', path });
    if (result) { setScript(result.text); }
  }
  async function editSafely(action:()=>void){try{action();}catch(error){tasks.notify('warning',error instanceof Error?error.message:String(error));}}
  async function regroup(count:Grouping) {
    if(timing.issues.some(i=>!i.repaired)){tasks.notify('warning','Önce işaretli blokları düzeltin; düzenlemeler korundu.');return;}
    try {commit(regroupDocument(doc,count));setPreset(p=>({...p,wordsPerBlock:count}));}
    catch(error) {
      if(await confirm('Kelime sayısı değişen düzenlemeler var. Metni koruyup kelime zamanlarını altyazı aralığına yaklaşık olarak dağıtmak ister misiniz? Hayır: mevcut düzenlemeler ve gruplama aynen kalır.',{title:'Zamanlama seçimi'})) {
        commit(regroupDocument(estimateTimes(doc),count));setPreset(p=>({...p,wordsPerBlock:count}));tasks.notify('warning','Metin korundu; yeni kelime zamanları yaklaşık. Dinleyerek kontrol edin.');
      } else tasks.notify('info',String(error));
    }
  }
  async function exportFile(kind: 'mp4' | 'srt' | 'ass') {
    const issue=multi&&kind==='mp4'?exportIssue(sequence):undefined;if(issue){tasks.notify('warning',issue);return;}
    if (multi && kind!=='mp4' || !multi&&!media) return;
    if(multi&&(sequence.clips.length===0)){tasks.notify('error','Birleşik MP4 için toplam en az bir video/ses klibi gerekir.');return;}
    if (cues.length&&!canExportAlignment(alignment, script)) { tasks.notify('warning','Metni yeniden eşleştirin; geçerli bir altyazı sonucu bulunmuyor.'); return; }
    const invalid=timing.issues.filter(i=>!i.repaired);
    if(!timing.valid.length&&(kind!=='mp4'||cues.length>0)){tasks.notify('error','Dışa aktarılabilecek geçerli altyazı yok. İşaretli blokları düzeltin.');return;}
    if(invalid.length&&!await confirm(`${invalid.length} sorunlu blok dışarıda bırakılarak ${timing.valid.length} geçerli blok dışa aktarılsın mı? Sorunlu bloklar projede korunur.`,{title:'Altyazı zamanlarını kontrol edin'}))return;
    if(timing.issues.some(i=>i.repaired)){commit(timing.document);tasks.notify('info','20 ms altındaki zaman sınırları düzeltildi.');}
    const output = await save({ defaultPath: `kadraj.${kind}`, filters: [{ name: kind.toUpperCase(), extensions: [kind] }] });
    if (!output) return;
    const ctx=document.createElement('canvas').getContext('2d');
    if(document.fonts)await document.fonts.ready;
    const rendered=timing.valid.map(c=>({...c,layout:ctx?layoutSubtitle(ctx,c.text,validStyle({...baseStyle,...c.style})):undefined}));
    await task({ action: 'export', path: media?.path, ...(multi?{sequence}:{}), output, cues:rendered, settings: {...preset,subtitleStyle:baseStyle,encoder:exportEncoder}, kind, effects });
  }
  const liveSettings=useMemo(()=>({effects,quality,fit:preset.fit}),[effects,quality,preset.fit]);
  function changeEffects(next:Effect[]) { setEffects(next); }
  async function saveEffects() {
    const path=await save({defaultPath:'kadraj-effects.json',filters:[{name:'Effect preset',extensions:['json']}]});
    if(path)await task({action:'save_effects',path,effects});
  }
  async function loadEffects() {
    const path=await open({multiple:false,filters:[{name:'Effect preset',extensions:['json']}]});
    if(!path)return;
    const result=await task<{effects:Effect[]}>({action:'load_effects',path});
    if(result)changeEffects(result.effects);
  }
  function seekTime(value:number){const t=Math.max(0,Math.min(duration,value));if(transport.current){transport.current.seek(t);return;}if(video.current)video.current.currentTime=Math.min(media?.duration??t,t);setPosition(Math.min(media?.duration??t,t));}
  function selectCue(id:string|undefined){if(id===undefined){setSelectedId(undefined);return;}const cue=[...cues,...mediaCues(sequence)].find(c=>c.id===id);if(!cue)return;setSelectedId(id);setTab(isMediaId(id)?'media':'captions');inspectorScroll.current?.scrollTo({top:0});if(!isMediaId(id))seekTime(cue.start);}
  function timelineGesture(active:boolean){setTimelineActive(active);if(active){video.current?.pause();transport.current?.pause();}}
  const exportDisabled = busy || multi || !media || !cues.length || !canExportAlignment(alignment, script);

  const projectSnapshot=useMemo(()=>({format:'kadraj-project' as const,version:1 as const,document:doc,media:projectSource?{path:projectSource}:undefined,settings:preset as unknown as Record<string,unknown>,effects,script,alignment}),[doc,projectSource,preset,effects,script,alignment]);
  async function restoreProject(project:Project) {
    setAssetErrors({});setMedia(undefined);setPosition(0);setPlaying(false);setProjectSource(project.media?.path);
    setHistory({past:[],present:project.document,future:[]});setPreset(project.settings as unknown as Preset);setEffects(project.effects as Effect[]);setScript(project.script);setAlignment(project.alignment as AlignmentResult|undefined);setSelectedId(undefined);
    if(project.document.sequence)await checkAssets(project.document.sequence.assets);
    if(project.document.sequence&&!supportsLegacyPlayback(project.document.sequence,project.media?.path)){tasks.notify('warning','Çok kanallı kurgu yüklendi. MP4: 30 FPS, parçalı render.');return;}
    if(project.media){const result=await task<Media>({action:'import',path:project.media.path});if(result)setMedia(result);else tasks.notify('error','Proje düzenlemeleri yüklendi ancak kaynak video açılamadı. Kaynak yolu ve dosyayı kontrol edin.');}
  }
  const projectStore=useProject(projectSnapshot,restoreProject);
  async function saveProjectCopy(){await projectStore.flush();const path=await save({defaultPath:'kadraj.kadraj.json',filters:[{name:'Kadraj projesi',extensions:['json']}]});if(path){await invoke('write_local',{slot:'project',path,data:{...projectSnapshot,updatedAt:new Date().toISOString()}});tasks.notify('success','Proje dosyası kaydedildi.');}}
  async function openProject(){await projectStore.flush();const path=await open({multiple:false,filters:[{name:'Kadraj projesi',extensions:['json']}]});if(path){const result=await invoke<{data:unknown}>('read_local',{slot:'project',path});await restoreProject(validateProject(result.data));projectStore.enable();}}
  useEffect(()=>{const key=(event:KeyboardEvent)=>{if(busy||!(event.ctrlKey||event.metaKey)||event.altKey)return;const k=event.key.toLowerCase();if(k==='z'||k==='y'){event.preventDefault();if(k==='y'||event.shiftKey)redo();else undo();}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[busy]);
  useEffect(()=>{const handler=(e:KeyboardEvent)=>handleEditorShortcut(e,busy,()=>{if(playing)transport.current?.pause();else transport.current?.play();},key=>{const clip=sequence.clips.find(c=>'media:'+c.id===selectedId);try{transport.current?.pause();commit({...editDoc,sequence:editAtPlayhead(sequence,position,key,clip?.trackId)});}catch(error){tasks.notify('info',String(error));}});window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);},[busy,playing,sequence,position,selectedId,editDoc]);
  useEffect(()=>{if(!cues.some(c=>c.id===selectedId))setStyleScope('all');},[cues,selectedId]);
  const selectedClip=inspectorSequence.clips.find(c=>'media:'+c.id===selectedId);
  const selected = cues.find(c => c.id === selectedId);
  const selectedStyle=validStyle({...baseStyle,...(styleScope==='selected'?selected?.style:{})});
  function applyStyle(value:SubtitleStyle){if(styleScope==='selected'&&selected)commit({...doc,cues:cues.map(c=>c.id===selected.id?{...c,style:{...value}}:c)},'style:'+selected.id);else commit({...doc,defaultStyle:{...value},cues:cues.map(c=>({...c,style:undefined}))},'style:all');}

  return <main style={{ '--left-width': `${leftWidth}px`, '--right-width': `${rightWidth}px`, '--timeline-height': `${timelineHeight}px` } as CSSProperties}>
    <header><div className="brand">K<span>▧</span></div><div><h1>Kadraj Studio</h1><p className="project-name" title={projectSource}>{projectSource?projectSource.split(/[\\/]/).pop():"Yeni proje · Yerel video editörü"}</p></div><div className="project-actions"><small role="status">{projectStore.saveState}</small><button disabled={busy} onClick={()=>void safely(openProject)}>Proje aç</button><button disabled={busy} onClick={()=>void safely(saveProjectCopy)}>Farklı kaydet</button><button disabled={busy||!history.past.length} onClick={undo}>↶</button><button disabled={busy||!history.future.length} onClick={redo}>↷</button></div><span className="privacy">● Videolarınız cihazınızda kalır</span><button className="primary editor-export" disabled={busy||(!multi&&!media)||(multi&&!sequence.clips.length)||(cues.length>0&&!canExportAlignment(alignment,script))} onClick={()=>setExportOpen(true)}>Dışa Aktar</button></header>
    {!isTauri() && <aside className="error">Tarayıcı görünümü. Dosya ve motor işlemleri için <code>npm run tauri dev</code> kullanın.</aside>}
    {projectStore.failed&&isTauri()&&<aside className="error">Yerel proje yükleniyor veya kayıt okunamadı. Hata bildirimi varsa veriyi kontrol edin. <button onClick={()=>void safely(async()=>{if(await confirm('Mevcut düzenlemelerle yeni otomatik kayıt başlatılsın mı? Önceki dosya yedeklenir.'))projectStore.enable();})}>Bu düzenlemelerle kayda devam et</button></aside>}
    {projectStore.loading&&isTauri()&&<div className="project-loading" role="status">Yerel proje yükleniyor…</div>}
    <ActiveTask/>
    <div className="workspace">
      <section className="panel library"><nav className="library-tabs" aria-label="Araçlar">
        <button aria-pressed={tab === 'media'} onClick={() => setTab('media')}>Medya</button>
        <button aria-pressed={tab === 'captions'} onClick={() => setTab('captions')}>Altyazılar</button>
        <button aria-pressed={tab === 'effects'} onClick={() => setTab('effects')}>Efektler</button>

      </nav><div className="panel-scroll">
      {tab === 'effects' ? <EffectStack effects={effects} onChange={changeEffects} busy={busy || !isTauri()} onSave={() => void safely(saveEffects)} onLoad={() => void safely(loadEffects)}/> : tab === 'media' ? <><h2><span>Medya kütüphanesi</span></h2>        <details className="source-workflow"><summary>Tek video altyazı iş akışı</summary><button disabled={busy || !isTauri()} onClick={() => void safely(importVideo)}>Altyazı için tek video aç</button>
        <p className="hint">Yeni kaynak açar; mevcut kurgu değiştirilmeden önce onay sorulur.</p></details><MediaLibrary recent={recentAssets} onQuickAdd={id=>void editSafely(()=>quickAdd(id))} url={path=>convertFileSrc(path)} onRelink={id=>void safely(()=>relinkLibraryAsset(id))} sequence={sequence} errors={assetErrors} busy={busy||!isTauri()} onAdd={()=>void safely(addMedia)}/>{projectSource&&cues.length>0&&<button disabled={busy} onClick={()=>void safely(relinkVideo)}>Kaynak videoyu yeniden bağla</button>}
        {media && <div className="metadata"><strong title={media.path}>{media.path.split(/[\\/]/).pop()}</strong><p>{media.width} × {media.height} · {media.fps.toFixed(2)} FPS</p><p>{time(media.duration)}{!media.hasAudio && ' · Ses yok'}</p></div>}
</> : <><h2><span>Altyazı oluştur</span></h2>        <fieldset disabled={busy || !isTauri()}><label>Türkçe konuşma modeli<select value={model} onChange={e => setModel(e.target.value)}><option value="tiny">Tiny · hızlı deneme</option><option value="base">Base · dengeli</option><option value="small">Small · daha yüksek doğruluk</option></select></label>
          <button onClick={() => void task({ action: 'download', model })}>Seçilen modeli indir</button><p className="hint">Yalnızca ilk kurulumda internet gerekir. Tanıma CPU üzerinde, çevrimdışı çalışır.</p>
          <p className="hint">{analysisTarget?`Analiz kaynağı: ${analysisTarget.path.split(/[\\/]/).pop()} · ${'clip' in analysisTarget?'seçili klibin kaynak aralığı':'tam video'}`:'Timeline üzerinde analiz edilecek video veya ses klibini seçin. Tüm kanallar mikslenmez.'}</p>
          <label>Altyazı modu<select value={mode} onChange={e => setMode(e.target.value as 'auto' | 'align')}><option value="auto">Otomatik (Whisper)</option><option value="align">Metinle Eşleştir</option></select></label>
          {mode === 'align' && <AlignmentInput text={script} onChange={value => { setScript(value); }} onLoad={() => void safely(loadScript)}/>}
          <button disabled={!analysisTarget || (mode === 'align' && !script.trim())} onClick={() => void safely(recognize)}>{mode === 'align' ? 'Metni konuşmayla eşleştir' : 'Türkçe altyazı oluştur'}</button>
        </fieldset>
        {alignment && <AlignmentNotice result={alignment} changed={script !== alignment.sourceText}/>}
</>}
      </div></section>
      <Splitter label="Sol panel genişliği" value={leftWidth} min={210} max={420} onChange={setLeftWidth}/>
      <section className="panel preview"><h2><span>Önizleme</span><small>9:16</small></h2>
        <div ref={previewStage} className="preview-stage">
        <div ref={canvas} className="canvas">
          {(multi||media) ? <PreviewPlayer draft={transformDraft} editor={{selected:selectedId?.startsWith('media:')?selectedId.slice(6):undefined,disabled:busy,onSelect:id=>selectCue(id?'media:'+id:undefined),onStart:()=>{transport.current?.pause();setTimelineActive(true);},onDraft:(id,value)=>{setTransformDraft(value?{id,value}:null);if(!value)setTimelineActive(false);},onCommit:(id,value)=>commit({...editDoc,sequence:transformClip(sequence,id,value)})}} sequence={sequence} transport={transport} url={path=>convertFileSrc(previewPath(path,media))} onTime={setPosition} onPlaying={setPlaying} onError={message=>tasks.notify('error',message,'sequence-playback')} cues={cues} base={baseStyle} settings={liveSettings} previewVolume={previewVolume} previewVolumes={timelineDraft?.sequence?Object.fromEntries(timelineDraft.sequence.clips.map(c=>[c.id,c.volume])):undefined}/> : <div className="empty">▧<strong>Hikâyen burada başlıyor.</strong><p>Videonu ekle, Türkçe altyazını oluştur.</p></div>}
          {safeArea && <div className="safe-area" aria-hidden="true"/>}
        </div>
        {(media||multi) && <button className="preview-fullscreen" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? 'Tam ekrandan çık' : 'Altyazıyla tam ekran önizle'}>{fullscreen ? 'Tam ekrandan çık (Esc)' : '⛶ Tam ekran'}</button>}
        </div><div className="transport"><button disabled={!media&&!multi} aria-label={playing ? 'Duraklat' : 'Oynat'} onClick={() => { if(transport.current){if(playing)transport.current?.pause();else transport.current?.play();return;} if (video.current) { if (video.current.paused) void video.current.play().catch(error => tasks.reportError(error)); else video.current.pause(); } }}>{playing ? 'Ⅱ' : '▶'}</button><button disabled={!media&&!multi} aria-label="Durdur" onClick={()=>{if(transport.current)transport.current.pause();else video.current?.pause();seekTime(0);}}>■</button><input aria-label="Video konumu" type="range" min={0} max={multi?sequence.clips.reduce((n,c)=>Math.max(n,c.timelineStart+c.duration),0):media?.duration??0} step="0.01" value={position} disabled={!media&&!multi} onChange={e => { const value=Number(e.target.value); seekTime(value); }}/><label className="preview-volume">Ses<input disabled={!media&&!multi} aria-label="Ses düzeyi" type="range" min="0" max="1" step=".05" value={previewVolume} onChange={e=>setPreviewVolume(Number(e.target.value))}/></label></div><p className="hint">{time(position)} / {time(multi?sequence.clips.reduce((n,c)=>Math.max(n,c.timelineStart+c.duration),0):media?.duration??0)} · Önizleme yaklaşık; son çıktı libass ile işlenir.</p>
        {hasLayers&&<p className="hint">Katmanlı önizleme: üst kanal öndedir. MP4: katman sırası ve dönüşümler uygulanır. En fazla 2 eşzamanlı video / 4 görsel katman.</p>}<label className="preview-quality">Önizleme kalitesi<select value={quality} onChange={e=>setQuality(e.target.value as PreviewQuality)}>{Object.entries(qualities).map(([key,q])=><option key={key} value={key}>{q.label} · {q.width}×{q.height} · {q.fps} FPS</option>)}</select></label>

      </section>
      <Splitter label="Sağ panel genişliği" value={rightWidth} min={220} max={420} reverse onChange={setRightWidth}/>
      <section className="panel inspector"><h2><span>{selectedClip?"Klip özellikleri":selected?"Altyazı özellikleri":tab==='captions'?"Altyazı tasarımı":"Proje"}</span></h2><div className="panel-scroll" ref={inspectorScroll}>
        {selectedClip&&<ClipInspector sequence={inspectorSequence} clip={selectedClip} position={position} busy={busy} onChange={(sequence,key)=>commit({...doc,sequence},key)} onClear={()=>setSelectedId(undefined)} onError={message=>tasks.notify('warning',message)}/>}
        {!selectedClip&&(selected||tab==='captions')&&<>
        {selected ? <div className="selected-cue"><h3>Seçili altyazı</h3><p className="hint">{time(selected.start)} → {time(selected.end)}</p><textarea aria-label="Seçili altyazı metni" disabled={busy} value={selected.text} onChange={e => commit(editText(doc,selected.id,e.target.value),'text:'+selected.id)}/><CueWarning result={alignment} cue={selected}/>{timing.issues.filter(i=>i.cueId===selected.id).map((i,n)=><p className="hint" key={n}>⚠ {i.message}</p>)}{(!hasWordTimes(selected)||selected.words.some(w=>w.estimated))&&<p className="hint">{selected.words.some(w=>w.estimated)?"≈ Tahmini zamanlama — düzenleyebilir veya silebilirsiniz.":"⚠ Kelime zamanları eksik."}</p>}
        <div className="row"><input aria-label="Bölme kelimesi" type="number" min={1} max={Math.max(1,selected.words.length-1)} value={splitAt} onChange={e=>setSplitAt(Number(e.target.value))}/><button disabled={busy||selected.words.length<2} onClick={()=>void editSafely(()=>commit(splitCue(doc,selected.id,splitAt)))}>Böl</button><button disabled={busy||cues.at(-1)?.id===selected.id} onClick={()=>void editSafely(()=>commit(mergeCue(doc,selected.id)))}>Sonrakiyle birleştir</button><button disabled={busy} onClick={()=>{commit(deleteCue(doc,selected.id));setSelectedId(undefined);}}>Altyazıyı sil</button></div>
        <label>Başlangıç (sn)<input key={selected.id+'start'+selected.start} type="number" step="0.01" defaultValue={selected.start} disabled={busy} onBlur={e=>{const input=e.currentTarget;void editSafely(()=>{try{commit(timeCue(doc,selected.id,Number(input.value),selected.end,media?.duration??selected.end));}catch(error){input.value=String(selected.start);throw error;}});}}/></label><label>Bitiş (sn)<input key={selected.id+'end'+selected.end} type="number" step="0.01" defaultValue={selected.end} disabled={busy} onBlur={e=>{const input=e.currentTarget;void editSafely(()=>{try{commit(timeCue(doc,selected.id,selected.start,Number(input.value),media?.duration??selected.end));}catch(error){input.value=String(selected.end);throw error;}});}}/></label></div> : <p className="hint">Düzenlemek için alttaki listeden bir altyazı seçin.</p>}
        <h3>Altyazı stili</h3>{cues.some(c=>!hasWordTimes(c))&&<div className="hint">⚠ Bazı kelime zamanları belirsiz. Word Highlight çıktısı bu zamanlar tamamlanmadan engellenir.<button disabled={busy} onClick={()=>void safely(async()=>{if(await confirm('Metin korunarak belirsiz kelime zamanları yaklaşık dağıtılsın mı?'))commit(estimateTimes(doc));})}>Yaklaşık kelime zamanlarını onayla</button></div>}<PresetPanel style={selectedStyle} onApply={applyStyle} disabled={busy}/><StylePanel style={selectedStyle} onChange={applyStyle} disabled={busy} selected={!!selected} scope={styleScope} onScope={setStyleScope} safe={safeArea} onSafe={setSafeArea}/>
        <fieldset disabled={busy}><div className="preset">● {preset.name}</div>
          <label>Blok başına kelime<select value={doc.grouping} onChange={e => void safely(() => regroup(e.target.value==='auto'?'auto':Number(e.target.value) as Grouping))}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n} kelime</option>)}<option value="auto">Otomatik</option></select></label>

        </fieldset>
        <div className="export"><h3>Altyazı dosyaları</h3><div className="row"><button disabled={exportDisabled} onClick={() => void safely(() => exportFile('srt'))}>SRT kaydet</button><button disabled={exportDisabled} onClick={() => void safely(() => exportFile('ass'))}>ASS kaydet</button></div></div>
</>}
        {!selectedClip&&!selected&&tab!=='captions'&&<div className="inspector-empty"><strong>Projenin kontrolü sende</strong><p>Bir klip veya altyazı seçerek özelliklerini düzenle.</p><p>{sequence.assets.length} medya · {sequence.clips.length} klip · {cues.length} altyazı</p></div>}
        <details className="project-settings" open={!selectedClip&&!selected}><summary>Proje görüntü ayarları</summary><label>1080 × 1920 yerleşim<select value={preset.fit} onChange={e=>setPreset(p=>({...p,fit:e.target.value as Preset['fit']}))}><option value="pad">Tam görüntü · siyah dolgu</option><option value="crop">Doldur · merkezden kırp</option></select></label></details>
</div></section>
    </div>
    <Splitter label="Zaman alanı yüksekliği" value={timelineHeight} min={180} max={440} horizontal reverse onChange={setTimelineHeight}/>
    <section className="panel captions"><small className="hint">Space: Oynat/duraklat · W: Böl · Q: Solu kırp · E: Sağı kırp · Çakışan videolarda hedef kanaldan klip seçin</small>
      {!!doc.importWarnings?.length&&<details className="alignment-notice"><summary>⚠ {doc.importWarnings.length} kelime zamanlaması kontrol gerektiriyor</summary>{doc.importWarnings.slice(0,100).map((w,i)=><p key={i}>{w}</p>)}</details>}
      <SubtitleTimeline revealClip={revealClip} audioInfo={{...audioInfo,...(media?{[media.path]:media.hasAudio}:{})}} document={timelineDraft??editDoc} duration={duration} position={position} playing={playing} selected={selectedId} disabled={engineBusy} onSelect={selectCue} onSeek={seekTime} onGesture={timelineGesture} onPreview={setTimelineDraft} onCommit={next=>commit(next)} onError={message=>tasks.notify('warning',message)}/>
    </section>
    {exportOpen&&(media||multi)&&<ExportDialog encoder={exportEncoder} onEncoder={setExportEncoder} media={multi?{fps:30}:media!} sequenceClips={multi?sequence.clips.length:undefined} sequenceError={multi?exportIssue(sequence):undefined} fit={preset.fit} busy={busy} onFit={fit=>setPreset(p=>({...p,fit}))} onClose={()=>setExportOpen(false)} onExport={()=>{setExportOpen(false);void safely(()=>exportFile('mp4'));}}/>}
    <TaskCenter/>
  </main>;
}
