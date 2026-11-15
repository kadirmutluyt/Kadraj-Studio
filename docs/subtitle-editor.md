# Altyazı düzenleme ve proje kaydı

## Veri modeli

`src/subtitles/document.ts` kaynak ASR çıktısından bağımsız bir düzenleme belgesi tutar. Her altyazının metni, kimlikli kelimeleri, kelime başlangıç/bitişleri ve isteğe bağlı stil alanı vardır. Genel stil ayrı `defaultStyle` alanındadır. Gruplama artık eski Whisper metnini kullanmaz; düzenlenmiş kelimelerden 1–5 kelime veya Otomatik bloklar üretir. Otomatik mod duraklama/noktalama, yaklaşık 28 karakter ve 1.8 saniye sınırlarını dikkate alır. Stil değişimi sınırında blok bölünür; farklı stiller sessizce birleştirilmez.

Metin düzeltmesinde kelime sayısı aynıysa mevcut zamanlar korunur. Sayı değişirse zamanlar belirsiz işaretlenir; yeni zamanların tahmini olduğu gizlenmez. Gruplamada kullanıcı mevcut düzenlemeyi korumayı veya ilgili altyazı aralığına yaklaşık zaman dağıtımını seçer. Bölme için kelime sınırı seçilir; birleştirme sonraki blokla yapılır. Farklı stilli bloklar için önce ortak stil seçilmelidir. Zaman alanları çakışmaya izin vermez.

Ctrl+Z / Ctrl+Y ve üst düğmeler altyazı belgesini geri/ileri alır. Art arda yazı/stil değişiklikleri 700 ms içinde gruplanır; son 60 adım bellekte tutulur. Geri alma geçmişi uygulama oturumuna aittir; kaydedilen son belge yeniden açılır.

## Otomatik kayıt

`projects/project.json` yerel otomatik kayıt dosyasıdır. 400 ms duraklama sonrası Rust üzerinden geçici dosya + sync + atomik rename kullanılır. Önceki sağlam kopya `project.json.bak` altında tutulur. JSON bozuksa yedek denenir ve uyarı gösterilir. Hızlı değişiklikler bekleyen eski yazma işleri oluşturmaz; son belge birleştirilerek yazılır. Kayıt hatası üstte ve merkezi bildirimde görünür.

WebView localStorage içinde ek kurtarma kopyası bulunur; açılışta zaman damgası daha yeni olan geçerli kopya kullanılır. Normal pencere kapanışı diske kaydın bitmesini bekler. Fiziksel disk/işletim sistemi arızalarına karşı mutlak veri kaybı garantisi verilmez. Kaynak video değiştirilmez/kopyalanmaz. Proje dosyası video yolu, metin, zamanlar, stiller, efektler ve hizalama raporunu içerir; yerel tutulur.

**Farklı kaydet** `.kadraj.json` kopyası oluşturur, **Proje aç** bu kopyayı yükler. Kaynak bulunamazsa düzenlemeler korunur; Medya bölümündeki **Kaynak videoyu yeniden bağla** ile yeterli uzunlukta dosya seçilebilir. Bozuk proje geçerli düzenlemelerle kullanıcı onayı olmadan üzerine yazılmaz. `projects/` Git dışında tutulur.

## Stil ve animasyonlar

Sağ panelde font ailesi/Windows font listesi, boyut, kalın/italik, HEX ve renk seçici, yazı opaklığı, outline, gölge X/Y ve yoğunluğu, arka plan, X/Y iç boşluk, satır/harf aralığı, hizalama ve X/Y konumu bulunur. Alan seçimi tüm altyazılara veya seçili bloğa uygular. Güvenli alan kılavuzu yalnızca önizlemededir.

Pop, Fade ve Slide Up süre/hız ile; Pop ve Slide Up yoğunlukla ayarlanır. Word Highlight mevcut kelime zamanlarını ve vurgu rengini kullanır. Zamanlar eksikse export açık hata verir; kullanıcı metni koruyarak yaklaşık zamanlamayı onaylayabilir. Etkisiz animasyon kontrolleri pasiftir.

Önizleme tek, çözünürlüğü sınırlı Canvas2D katmanında çalışır; değişikliklerde FFmpeg çalıştırılmaz. Video frame callback ile seek/oynatma takip edilir; gizli/duraklatılmış durumda sürekli iş yapılmaz. Altyazı video efektlerinin üstündedir. Export tarayıcının ölçtüğü satır/kelime konumlarını doğrular, ASS çizim arka planı, ayrı gölge/metin katmanları ve libass animasyon etiketleri kullanır. SRT düz metin/zaman formatıdır; stil/animasyon içermez.

Canvas ve libass font rasterizasyonu aynı değildir. ASS/CSS font ölçeği ve baseline farkı düzeltildi; güncel 20 gerçek render karşılaştırmasında standart örneklerde 1, italik Times New Roman örneğinde 3 piksel sınır farkı ölçüldü (270×480). Kelime aralığı farkı 1–2 piksel; 1080p'de orantılı büyüyebilir. Tüm Windows fontları için piksel eşitliği iddiası yoktur. [Kök neden ve ölçümler](subtitle-render-fixes.md). Font bulunamazsa veya metrik okunamazsa export sessiz başka font seçmek yerine hata verir. Doğrudan Python export çağrıları tarayıcı yerleşimi verilmezse GDI ölçülerini kullanır; tarayıcı baseline hizalaması yalnız arayüz payload'ında bulunur.


## Preset'ler

Kadraj Yellow (#FFD700, %15 siyah arka plan), Clean White ve Bold Sports değiştirilemez temel preset'lerdir. Seçili stil özel bir adla kaydedilebilir; özel preset güncellenebilir veya silinebilir. Dosya `projects/subtitle-presets.json`; video efekt JSON preset'lerinden bağımsızdır. Tekrarlanan adlar ve geçersiz parametreler reddedilir. Okunamayan preset dosyası boş listeyle otomatik üzerine yazılmaz.

## Doğrulama

- Python testleri gerçek MP4 render, animasyon kare değişimleri, Türkçe/özel isimler, ASS/SRT ve eski altyazı/efekt regresyonlarını kapsar.
- Node testleri düzenlenmiş metnin gruplamada korunması, belirsiz zaman kararı, bölme/birleştirme, history, proje roundtrip, otomatik kayıt kuyruğu ve preset CRUD/geri yüklemeyi kapsar.
- Rust `project::tests` Windows'ta gerçek atomik dosya yazma/okuma, yedek ve bozuk kayıttan kurtarmayı çalıştırır.
- Edge headless testinde gerçek tarayıcı yerleşimi FFmpeg export'a gönderilir; 20 önizleme/render karesi kıyaslanır. Native Tauri arayüzünün tüm etkileşimleri elle sınanmadı.

Komutlar: `npm run test:ui`, `npm run build`, `.\.venv\Scripts\python.exe -m unittest discover -s tests -q`, `cargo test --manifest-path src-tauri/Cargo.toml project::tests`. Görsel test için Vite'ı `npm run dev -- --port 1438` ile açıp `node scripts/test-gpu-preview.mjs subtitle-render` çalıştırın (önce Python stil testleri fixture üretir). Production EXE/MSI üretilmez; Rust testi yalnızca geliştirme test binary'sidir.

Dayanaklar: [Windows font listeleme](https://learn.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-enumfontfamiliesexw), [ASS animasyon ve çizim etiketleri](https://aegisub.org/docs/latest/ass_tags/).
