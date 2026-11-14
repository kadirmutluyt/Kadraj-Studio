# Metinle Eşleştir

## Seçilen yaklaşım

stable-ts 2.19.1'in `stable_whisper.alignment.align()` fonksiyonu doğrudan mevcut faster-whisper `WhisperModel` nesnesini kullanır. Bu gerçek akustik forced alignment işlemidir; metni video süresine eşit dağıtma veya yalnızca Whisper çıktısındaki sözcükleri değiştirme değildir. Tiny/Base/Small için mevcut CTranslate2 modelleri yeniden kullanılır, ayrı model indirilmez.

stable-ts açık kaynak (MIT), faster-whisper ile uyumlu ve uzun metni pencereler halinde hizalayabildiği için seçildi. WhisperX ayrı hizalama modeli ve daha geniş bağımlılık zinciri, yalnızca ASR metni üzerinde edit-distance ise bilinmeyen özel isimlerde tahmini zamanlar gerektirecekti. stable-ts de hatasız değildir; aşağıdaki kontroller zorunludur.

Kaynaklar: [stable-ts](https://github.com/jianfch/stable-ts), [alignment API kaynak kodu](https://github.com/jianfch/stable-ts/blob/main/stable_whisper/alignment.py), [faster-whisper entegrasyonu](https://github.com/jianfch/stable-ts/blob/main/stable_whisper/whisper_word_level/faster_whisper.py).

## Kurulum / kullanım

```powershell
.\.venv\Scripts\python.exe -m pip install --cache-dir .cache/pip -r requirements-alignment.txt
.\.venv\Scripts\python.exe -m pip check
npm run tauri build -- --no-bundle
```

`requirements-alignment-lock.txt` test edilmiş tam bağımlılık çözümünü sabitler. Eski `requirements-lock.txt` değiştirilmedi. stable-ts bağımlılık olarak torch, torchaudio ve openai-whisper getirir; bu nedenle paket indirmesi model indirmesi olmamasına rağmen ek disk alanı kullanır. Kod yalnızca yeni modda stable-ts import eder. Otomatik mod eski motoru çağırmaya devam eder.

1. Videoyu içe aktarın; yerel Base veya Small modelini seçin.
2. **Metinle Eşleştir** modunda okuduğunuz metni yapıştırın veya **TXT dosyasından yükle** düğmesini kullanın.
3. **Metni konuşmayla eşleştir** düğmesine basın.
4. Altyazı satırındaki uyarıları açın; zaman düğmesine tıklayıp şüpheli yerleri dinleyin. Metinler mevcut altyazı editöründen düzenlenebilir.
5. Uyarılı geçerli sonuç doğrudan MP4/SRT/ASS olarak kaydedilebilir; inceleme kutusu yoktur. Başarısız sonuç dışa aktarılamaz; önceki altyazılar değiştirilmez. Metni değiştirirseniz yeniden eşleştirin.

TXT: UTF-8 (BOM isteğe bağlı) veya BOM içeren UTF-16. Belirsiz kodlamalar tahmin edilmez; Türkçe harfler sessizce değiştirilemez. En fazla 120 KB dosya, 30.000 karakter / 3.000 boşlukla ayrılmış kelime ve 30 dakika video kabul edilir. Boşluk/satır düzeni altyazı blokları için tek boşluğa dönüşür; harfler, özel isimler ve noktalama kaynak metinden aynen alınır. ASS'nin özel kontrol işaretleri mevcut güvenli dışa aktarma kurallarına tabidir.

## Modül sınırı ve çevrimdışı davranış

- `engine/alignment.py`: metin doğrulama/TXT okuma, forced alignment ve sonuç incelemesi.
- Worker işlemleri: `read_text` ve `align`; mevcut `transcribe`, `group`, `export` davranışları değişmedi.
- `src/AlignmentPanel.tsx`: metin girişi ve kelime raporu.
- `src/alignment.ts`: sonuç tipleri ve dışa aktarma koruması.
- Model `local_files_only=True` ile açılır; yeni işlemde `HF_HUB_OFFLINE=1` kullanılır.
- Ses yerel PyAV ile 16 kHz çözülür. stable-ts için `vad=False` seçilerek uzaktan Silero modeli yükleme yolu kullanılmaz. Bağımsız ASR kontrolü faster-whisper paketinin mevcut yerel ONNX VAD'ını kullanır.
- stable-ts konsol çıktıları stderr'e yönlendirilir; JSON ilerleme protokolü korunur. Normal otomatik tanıma fonksiyonuna monkey-patch uygulanmaz.

## Başarı ve uyarılar

Kaynak kelimeler ile stable-ts token parçaları karakter aralıklarıyla eşlenir. Kütüphane metni eksiltmiş/değiştirmişse sonuç başarısızdır. Kaynak metin asla ASR çıktısıyla değiştirilmez. `repair_words` bu modda kullanılmaz: eksik zamanlar interpolasyonla doldurulmaz.

Sıfır/geçersiz süreli kelimeler için en fazla beş kısa yerel akustik yeniden hizalama yapılır (`align_words`, en fazla 15 sn). Yeni sonuç yalnızca metni aynen koruyup geçersiz zaman sayısını azaltırsa kabul edilir. Zamanlar eşit bölünmez. Çözülemeyen kelimeler yine hata olarak raporlanır.

Bağımsız ASR karşılaştırması `Ronaldo` + `'nun` gibi ayrı model tokenlarını kaynak metindeki `Ronaldo’nun` ile eşleyebilir. Karakter karşılaştırmasının her iki ucunda tam kelime sınırı aranır; `da` kelimesi `idmanda` içindeki alt diziyle doğrulanmaz. Tekrarlanan kelimelerde zaman uyumu kontrolü devam eder.

Şu durumlar hata: eksik/sıfır/geçersiz/çakışan/video dışı zaman, metnin hizalamada kaybolması, bağımsız tanımayla zamansal olarak doğrulanan kelime oranının %60'ın altında olması veya tanımada eşleşmeyen konuşmanın %40'ı aşması. Hatalı sonuç bütün kaynak kelimeleri raporlar, fakat uygulanabilir `cues` ve `words` boş döner.

Şu durumlar inceleme uyarısı: 40 ms altı kelime, `max(1.8 sn, medyan kelime süresi × 4)` üstü süre, akustik olasılığın 0.2 altında/eksik olması, bağımsız tanımanın doğrulayamadığı kelimeler ve ek/farklı konuşma. Karşılaştırma Türkçe İ/I kurallarını ve noktalama temizliğini yalnızca karşılaştırma anahtarında uygular; metin çıktısını değiştirmez. Tekrarlanan kelimeler sırayla eşlenir, zaman farkı da kontrol edilir.

Bağımsız ASR de yanılabilir. Özellikle futbolcu isimleri, çok gürültülü tribün sesi, müzik, okumadaki tekrarlar veya konuşmayla farklılaşan metin uyarı/hata üretebilir. Görünen doğrulama oranı **kalibre edilmiş güven skoru değildir**. Atlanmış kelime ile ASR hatasını otomatik olarak kesin ayırdığımız iddia edilmez. Uyarı gösterimi zamanları düzeltmez; kullanıcı ilgili bölümü dinleyerek kararı verir. Düşük oranlı tamamen farklı metin engellenir; çok kısa metinlerde kontrol daha katı olabilir.

## Oluşturmama sorununun düzeltmesi

Kullanıcının 87 kelimelik gerçek örneğinde eski karşılaştırma ayrı ASR eklerini eksik kelime sayıyor, ayrıca tek sıfır süreli kelime tüm sonucu engelliyordu. Yerel önizleme sesinde hata yeniden üretildi. Kelime sınırı karşılaştırması ve kısa akustik yeniden hizalama sonrasında 87/87 kelime, 57 bağımsız doğrulama ve kullanılabilir altyazı blokları elde edildi (`needs_review`); kaynak yazım aynen korundu. SRT/ASS ve 1080×1920 sesli MP4 export ayrıca test edildi. Kullanıcı metni/video örneği Git'e eklenmez.

Durum ve hatalar İşlemler panelinde gösterilir. Eşleştirme uyarıları altyazı editöründe ve ilgili satırlarda bulunur; ayrı alt rapor kaldırılmıştır. Son motor denemesinin özeti `.cache/diagnostics/last-alignment.json` altında tutulur: model, kelime sayıları, durum ve hata kodları. Metin/video içeriği kaydedilmez; her deneme önceki kaydı değiştirir. 23 Python testi, 6 arayüz mantık testi ve gerçek ses/hız/yanlış metin/sessizlik regresyonları geçmiştir.

## Tekrarlanabilir testler

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
npm run test:ui
npm run build
# Kurulu Microsoft Tolga sesi, PowerShell 7 ve indirilmiş Base modeli gerekir:
pwsh -NoProfile -File scripts/make-alignment-samples.ps1
.\.venv\Scripts\python.exe scripts/test-alignment-real.py
# Eski otomatik mod regresyonu (indirilmiş Tiny):
.\.venv\Scripts\python.exe scripts/smoke.py
```

14 Kasım 2026 testinde 18 Python testi ve 4 dışa aktarma koruma testi geçti. Gerçek ses testi 23 kelimelik Türkçe metinde 0.75×, 1×, 1.35× hızları kullandı; Arda Güler, İlkay Gündoğan, Fenerbahçe ve Beşiktaş yazımları korundu. Tüm kelime merkezleri bilinen cümle aralıklarına ±350 ms toleransla düştü. Kaynak ses cümleleri arasına 0.8 sn sessizlik eklendi; atempo hız değişimlerine göre referans aralıkları ölçeklendi. Üç sonuç da `needs_review` döndü (doğrulama sırasıyla %73.91, %82.61, %73.91); bunlar uyarısız başarı diye raporlanmadı.

Farklı metin ve sessiz ses `failed`, seslendirmede bulunmayan ek kelime `needs_review` olarak yakalandı. Her hızda SRT/ASS, normal hızda MP4 üretildi. Rapor: `test-output/alignment/report.json`. Bu sentetik ses/cümle sınırı testidir; elle etiketlenmiş gerçek maç videosunda kelime sınırı doğruluk ölçümü değildir.
