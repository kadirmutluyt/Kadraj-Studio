import { useEffect, useRef, useState } from 'react';
import { convertFileSrc, invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { open, save, confirm } from '@tauri-apps/plugin-dialog';
import { initialPreset, type Cue, type Word, type Media, type Preset } from './types';
import { alignmentMessage, canExportAlignment, type AlignmentResult } from './alignment';
import { AlignmentInput, AlignmentReport } from './AlignmentPanel';

const time = (v: number) => `${Math.floor(v / 60).toString().padStart(2, '0')}:${(v % 60).toFixed(2).padStart(5, '0')}`;

export default function App() {
  const [media, setMedia] = useState<Media>();
  const [cues, setCues] = useState<Cue[]>([]);
  const [words, setWords] = useState<Word[]>([]);
  const [preset, setPreset] = useState<Preset>(initialPreset);
  const [model, setModel] = useState('base');
  const [mode, setMode] = useState<'auto' | 'align'>('auto');
  const [script, setScript] = useState('');
  const [alignment, setAlignment] = useState<AlignmentResult>();
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('Bir video seçerek başlayın.');
  const [error, setError] = useState('');
  const [position, setPosition] = useState(0);
  const [width, setWidth] = useState(300);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const report = useRef<HTMLDivElement>(null);
  const active = cues.find(c => position >= c.start && position < c.end);

  useEffect(() => {
    const observer = new ResizeObserver(entries => setWidth(entries[0].contentRect.width));
    if (canvas.current) observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    const subscription = listen<string>('close-blocked', e => setMessage(e.payload));
    return () => { void subscription.then(stop => stop()); };
  }, []);

  async function task<T>(request: Record<string, unknown>): Promise<T | undefined> {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setProgress(0); setMessage('İşlem başlatılıyor…');
    let unlisten: (() => void) | undefined;
    try {
      if (!isTauri()) throw new Error('Bu işlem masaüstü uygulamasını gerektirir. npm run tauri dev ile başlatın.');
      unlisten = await listen<{ progress: number; message: string }>('engine-progress', e => { setProgress(e.payload.progress); setMessage(e.payload.message); });
      const result = await invoke<T>('engine', { request });
      setProgress(1); setMessage('İşlem tamamlandı.');
      return result;
    } catch (e) { setError(String(e)); setMessage('İşlem tamamlanamadı.'); }
    finally { unlisten?.(); lock.current = false; setBusy(false); }
  }

  async function safely(action: () => Promise<void>) { try { await action(); } catch(e) { setError(String(e)); } }
  async function importVideo() {
    if (cues.length && !await confirm('Yeni video mevcut altyazıları kaldırır. Devam edilsin mi?', { title: 'Video değiştir' })) return;
    const path = await open({ multiple: false, filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv'] }] });
    if (!path) return;
    const result = await task<Media>({ action: 'import', path });
    if (result) { setMedia(result); setCues([]); setWords([]); setPosition(0); setAlignment(undefined); setReviewed(false); }
  }
  async function recognize() {
    if (!media) return;
    if (cues.length && !await confirm('Yeniden oluşturma mevcut metin düzenlemelerini değiştirir. Devam edilsin mi?')) return;
    if (mode === 'align') {
      const result = await task<AlignmentResult>({ action: 'align', path: media.path, text: script, model, count: preset.wordsPerBlock });
      if (result) {
        setAlignment(result); setReviewed(false);
        setMessage(alignmentMessage(result));
        if (result.status === 'failed') setError(alignmentMessage(result));
        else {
          setCues(result.cues); setWords(result.words);
        }
      }
      return;
    }
    const result = await task<{ cues: Cue[]; words: Word[] }>({ action: 'transcribe', path: media.path, model, count: preset.wordsPerBlock });
    if (result) { setCues(result.cues); setWords(result.words); setAlignment(undefined); setReviewed(false); if (!result.cues.length) setMessage('Konuşma bulunamadı.'); }
  }
  async function loadScript() {
    const path = await open({ multiple: false, filters: [{ name: 'Seslendirme metni', extensions: ['txt'] }] });
    if (!path) return;
    const result = await task<{ text: string }>({ action: 'read_text', path });
    if (result) { setScript(result.text); setReviewed(false); }
  }
  async function regroup(count: 2 | 3) {
    if (words.length && !await confirm('Yeniden gruplama metin düzenlemelerini ilk tanıma sonucuna döndürür. Devam edilsin mi?')) return;
    if (words.length) {
      const result = await task<{ cues: Cue[] }>({ action: 'group', words, count });
      if (!result) return;
      setCues(result.cues);
    }
    setPreset(p => ({ ...p, wordsPerBlock: count }));
  }
  async function exportFile(kind: 'mp4' | 'srt' | 'ass') {
    if (!media) return;
    if (!canExportAlignment(alignment, reviewed, script)) { setError('Eşleştirme raporunu inceleyin veya metni yeniden eşleştirin.'); return; }
    const output = await save({ defaultPath: `kadraj.${kind}`, filters: [{ name: kind.toUpperCase(), extensions: [kind] }] });
    if (!output) return;
    const result = await task<{ path: string }>({ action: 'export', path: media.path, output, cues, settings: preset, kind });
    if (result) setMessage(`Kaydedildi: ${result.path}`);
  }
  function seek(cue: Cue) { if (video.current) { video.current.currentTime = cue.start; setPosition(cue.start); } }
  const scale = width / 1080;
  const exportDisabled = busy || !cues.length || !canExportAlignment(alignment, reviewed, script);

  return <main>
    <header><div className="brand">K<span>▧</span></div><div><h1>Kadraj Studio</h1><p>YEREL ALTYAZI ATÖLYESİ</p></div><span className="privacy">● Videolarınız cihazınızda kalır</span></header>
    {!isTauri() && <aside className="error">Tarayıcı görünümü. Dosya ve motor işlemleri için <code>npm run tauri dev</code> kullanın.</aside>}
    <div className="job-status">
      <div role="status" aria-live="polite"><span>{busy ? '◌ ' : '● '}{message}</span>{busy && <progress value={progress || undefined} max="1"/>}</div>
      {error && <aside className="error" role="alert">{error}</aside>}
      {alignment && !busy && <button className="report-link" onClick={() => report.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Eşleştirme raporunu göster</button>}
    </div>
    <div className="workspace">
      <section className="panel settings"><h2>01 <span>Video ve altyazı</span></h2>
        <button disabled={busy || !isTauri()} className="primary" onClick={() => void safely(importVideo)}>＋ Video içe aktar</button>
        <p className="hint">MP4, MOV veya MKV</p>
        {media && <div className="metadata"><strong title={media.path}>{media.path.split(/[\\/]/).pop()}</strong><p>{media.width} × {media.height} · {media.fps.toFixed(2)} FPS</p><p>{time(media.duration)}{!media.hasAudio && ' · Ses yok'}</p></div>}
        <fieldset disabled={busy || !isTauri()}><label>Türkçe konuşma modeli<select value={model} onChange={e => setModel(e.target.value)}><option value="tiny">Tiny · hızlı deneme</option><option value="base">Base · dengeli</option><option value="small">Small · daha yüksek doğruluk</option></select></label>
          <button onClick={() => void task({ action: 'download', model })}>Seçilen modeli indir</button><p className="hint">Yalnızca ilk kurulumda internet gerekir. Tanıma CPU üzerinde, çevrimdışı çalışır.</p>
          <label>Altyazı modu<select value={mode} onChange={e => setMode(e.target.value as 'auto' | 'align')}><option value="auto">Otomatik (Whisper)</option><option value="align">Metinle Eşleştir</option></select></label>
          {mode === 'align' && <AlignmentInput text={script} onChange={value => { setScript(value); setReviewed(false); }} onLoad={() => void safely(loadScript)}/>}
          <button disabled={!media?.hasAudio || (mode === 'align' && !script.trim())} onClick={() => void safely(recognize)}>{mode === 'align' ? 'Metni konuşmayla eşleştir' : 'Türkçe altyazı oluştur'}</button>
        </fieldset>
        <h2>02 <span>Altyazı tasarımı</span></h2>
        <fieldset disabled={busy}><div className="preset">● {preset.name}</div>
          <label>Blok başına kelime<select value={preset.wordsPerBlock} onChange={e => void safely(() => regroup(Number(e.target.value) as 2 | 3))}><option value={2}>2 kelime</option><option value={3}>3 kelime</option></select></label>
          <label>Yazı boyutu <output>{preset.fontSize} px</output><input type="range" min="24" max="120" value={preset.fontSize} onChange={e => setPreset(p => ({ ...p, fontSize: +e.target.value }))}/></label>
          <label>Siyah arka plan <output>%{Math.round(preset.backgroundOpacity * 100)}</output><input type="range" min="0" max="1" step="0.01" value={preset.backgroundOpacity} onChange={e => setPreset(p => ({ ...p, backgroundOpacity: +e.target.value }))}/></label>
          <label>Alt boşluk <output>{preset.marginBottom} px</output><input type="range" min="100" max="800" value={preset.marginBottom} onChange={e => setPreset(p => ({ ...p, marginBottom: +e.target.value }))}/></label>
          <label>1080 × 1920 görüntü politikası<select value={preset.fit} onChange={e => setPreset(p => ({ ...p, fit: e.target.value as Preset['fit'] }))}><option value="pad">Tam görüntü · siyah dolgu</option><option value="crop">Doldur · merkezden kırp</option></select></label>
        </fieldset>
      </section>
      <section className="panel preview"><h2>03 <span>Dikey önizleme</span><small>9:16</small></h2>
        <div ref={canvas} className="canvas">
          {media ? <video ref={video} key={media.preview} src={convertFileSrc(media.preview)} style={{ objectFit: preset.fit === 'pad' ? 'contain' : 'cover' }} controls onTimeUpdate={e => setPosition(e.currentTarget.currentTime)} onSeeked={e => setPosition(e.currentTarget.currentTime)} onError={() => setError('Önizleme oynatılamadı. Videoyu yeniden içe aktarın.')}/> : <div className="empty">▧<strong>Hikâyen burada başlıyor.</strong><p>Videonu ekle, Türkçe altyazını oluştur.</p></div>}
          {active && <div className="caption" style={{ bottom: preset.marginBottom * scale, fontSize: preset.fontSize * scale, color: preset.color, backgroundColor: `rgba(0,0,0,${preset.backgroundOpacity})`, WebkitTextStroke: `${2 * scale}px black`, padding: `${8*scale}px` }}>{active.text}</div>}
        </div><p className="hint">{time(position)} / {time(media?.duration ?? 0)} · Önizleme yaklaşık; son çıktı libass ile işlenir.</p>
      </section>
      <section className="panel captions"><h2>04 <span>Altyazı listesi</span><small>{cues.length} blok</small></h2>
        <div className="cue-list">{!cues.length && <p className="hint">Oluşturduğun altyazılar burada görünür. Zamana tıklayarak videoda o bölüme gidebilirsin.</p>}{cues.map((cue,i) => <article key={cue.id} className={active?.id === cue.id ? 'cue active' : 'cue'}><button className="timestamp" onClick={() => seek(cue)}>{String(i+1).padStart(2,'0')}　{time(cue.start)} → {time(cue.end)}</button><textarea aria-label={`Altyazı ${i+1}`} disabled={busy} value={cue.text} onChange={e => setCues(all => all.map(c => c.id === cue.id ? { ...c, text: e.target.value } : c))}/></article>)}</div>
        <div className="export"><h3>Dışa aktar</h3><p className="hint">MP4 · H.264 + AAC · 1080 × 1920</p><button className="primary" disabled={exportDisabled} onClick={() => void safely(() => exportFile('mp4'))}>Altyazılı videoyu kaydet</button><div className="row"><button disabled={exportDisabled} onClick={() => void safely(() => exportFile('srt'))}>SRT kaydet</button><button disabled={exportDisabled} onClick={() => void safely(() => exportFile('ass'))}>ASS kaydet</button></div></div>
      </section>
    </div>
    <div ref={report} className="report-target">{alignment && <AlignmentReport result={alignment} reviewed={reviewed} onReview={setReviewed} onSeek={value => { if (video.current) { video.current.currentTime = value; setPosition(value); } }} busy={busy} changed={script !== alignment.sourceText}/>}</div>
  </main>;
}
