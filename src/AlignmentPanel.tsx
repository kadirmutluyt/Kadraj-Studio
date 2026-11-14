import type { AlignmentResult } from './alignment';

const seconds = (value: number | null) => value === null ? '—' : `${value.toFixed(2)} sn`;

export function AlignmentInput({ text, onChange, onLoad }: {
  text: string; onChange: (text: string) => void; onLoad: () => void;
}) {
  return <div className="alignment-input">
    <label htmlFor="voice-script">Orijinal seslendirme metni</label>
    <textarea id="voice-script" rows={9} maxLength={30000} value={text} onChange={e => onChange(e.target.value)} placeholder="Seslendirmede okuduğun metni buraya yapıştır. İsimler ve noktalama aynen korunur."/>
    <div className="hint">{text.length.toLocaleString('tr-TR')} / 30.000 karakter</div>
    <button onClick={onLoad}>TXT dosyasından yükle</button>
    <p className="hint">UTF-8 veya UTF-16 TXT. Aynı yerel model kullanılır. Metnin videoda okunan sözlerle aynı olması gerekir.</p>
  </div>;
}

export function AlignmentReport({ result, reviewed, onReview, onSeek, busy, changed }: {
  result: AlignmentResult; reviewed: boolean; onReview: (value: boolean) => void;
  onSeek: (time: number) => void; busy: boolean; changed: boolean;
}) {
  return <section className={`alignment-report ${result.status}`} aria-label="Eşleştirme raporu">
    <strong>{result.status === 'failed' ? 'Eşleştirme başarısız — uygulanmadı' : result.status === 'needs_review' ? 'Eşleştirme inceleme gerektiriyor' : 'Metin eşleştirildi'}</strong>
    <p>{result.summary.timed}/{result.summary.total} kelime zamanlandı · bağımsız tanıma doğrulaması %{Math.round(result.coverage * 100)}</p>
    <p className="hint">Bu oran bir doğruluk garantisi değildir. İsimler tanıma hatası nedeniyle uyarı alabilir; şüpheli bölümleri dinleyin.</p>
    {result.status === 'failed' && <p>Önceki altyazılar korunuyor. Metni veya modeli değiştirip yeniden deneyin; bu sonuç dışa aktarılamaz.</p>}
    {changed && <p className="error">Seslendirme metni değişti. Yeni metni yeniden eşleştirin.</p>}
    {result.issues.filter(i => i.wordIndex === null).map((issue,i) => <p key={i}>{issue.message}</p>)}
    <details open={result.status !== 'ok'}><summary>Kelime zamanları ve uyarılar</summary>
      <div className="alignment-words"><table><thead><tr><th>Kelime</th><th>Başlangıç / bitiş</th><th>Kontrol</th></tr></thead><tbody>
        {result.alignedWords.map(word => <tr key={word.index} className={word.issues.length ? 'suspect' : ''}>
          <td>{word.index + 1}. {word.text}</td><td><button disabled={word.start === null} onClick={() => word.start !== null && onSeek(word.start)}>{seconds(word.start)} → {seconds(word.end)}</button></td>
          <td>{result.issues.filter(i => i.wordIndex === word.index).map(i => i.message).join(' ') || 'Uyarı yok'}</td>
        </tr>)}
      </tbody></table></div>
    </details>
    {result.extraSpeech.length > 0 && <details><summary>Konuşmada farklı / ek algılanan kelimeler</summary><p>{result.extraSpeech.map((w,i) => <button className="heard-word" key={i} onClick={() => onSeek(w.start)}>{w.text.trim()} ({seconds(w.start)})</button>)}</p></details>}
    {result.status === 'needs_review' && <label className="review-check"><input type="checkbox" disabled={busy || changed} checked={reviewed} onChange={e => onReview(e.target.checked)}/> Şüpheli bölümleri dinledim; bu zamanlamalarla dışa aktarmayı onaylıyorum.</label>}
    <p className="hint">Rapor ilk hizalamaya aittir; altyazı metnini düzenlemek zamanlama uyarılarını ortadan kaldırmaz.</p>
  </section>;
}
