import type { Cue } from './types';
import { cueWarnings, type AlignmentResult } from './alignment';

const seconds = (value: number | null) => value === null ? '—' : `${value.toFixed(2)} sn`;

export function AlignmentInput({ text, onChange, onLoad }: {
  text: string; onChange: (text: string) => void; onLoad: () => void;
}) {
  return <div className="alignment-input">
    <label htmlFor="voice-script">Orijinal seslendirme metni</label>
    <textarea id="voice-script" rows={9} maxLength={30000} value={text} onChange={e => onChange(e.target.value)} placeholder="Seslendirmede okuduğun metni buraya yapıştır. İsimler ve noktalama aynen korunur."/>
    <div className="hint">{text.length.toLocaleString('tr-TR')} / 30.000 karakter</div>
    <button onClick={onLoad}>TXT dosyasından yükle</button>
    <p className="hint">UTF-8 veya UTF-16 TXT. Aynı yerel model kullanılır. Yalnız kendi seslendirmenizi yazabilirsiniz; aradaki diğer konuşmalar atlanır.</p>
  </div>;
}

export function AlignmentNotice({ result, changed }: { result: AlignmentResult; changed: boolean }) {
  if (result.status === 'ok' && !changed) return null;
  return <details className="alignment-notice"><summary>⚠ {changed ? 'Kaynak metin değişti' : result.status === 'failed' ? 'Eşleştirme uygulanmadı' : 'Şüpheli eşleşmeler var'}</summary>
    <p>{changed ? 'Yeni metni yeniden eşleştirin.' : result.status === 'failed' ? 'Önceki altyazılar korundu. Metni/modeli değiştirip yeniden deneyin.' : 'İsterseniz işaretli altyazıları düzenleyebilir veya doğrudan çıktı alabilirsiniz.'}</p>
    {result.issues.filter(i=>i.wordIndex===null).map((issue,i)=><p key={i}>{issue.message}</p>)}
    {result.alignedWords.some(w=>w.start===null)&&<p>Zamanlanmamış — bu kelimeler metinde korundu, çıktıya eklenmedi:</p>}
    {result.alignedWords.filter(w=>w.start===null).slice(0,100).map(w=><p key={w.index}>#{w.index+1} · <strong>{w.text}</strong> — {result.issues.filter(i=>i.wordIndex===w.index).map(i=>i.message).join(' ')}</p>)}
  </details>;
}
export function CueWarning({ result, cue }: { result: AlignmentResult | undefined; cue: Cue }) {
  const words = cueWarnings(result, cue);
  if (!words.length || !result) return null;
  return <details className="cue-warning"><summary aria-label="Bu altyazının eşleştirme uyarıları">⚠ Uyarı</summary>
    {words.map(word=><p key={word.index}><strong>{word.text}</strong> · {seconds(word.start)}–{seconds(word.end)}<br/>{result.issues.filter(i=>i.wordIndex===word.index).map(i=>i.message).join(' ')}</p>)}
  </details>;
}
