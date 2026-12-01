# Kadraj Studio

Windows 10/11 için yerel Türkçe altyazı ve video düzenleyicisi. React + TypeScript + Vite, Tauri 2 + Rust, Python/faster-whisper ve FFmpeg/libass kullanır. Ücretli API, bulut hesabı veya video yükleme servisi gerektirmez. Modeller ilk kurulumda indirilebilir; ses/video işleme yereldir.

## Dallar ve mevcut kapsam

- `codex/multitrack-foundation`: güncel geliştirme dalı; çoklu medya düzenleme ve ortak zaman ekseninde gerçek zamanlı önizleme dahil.
- `main`: mevcut temel dal; tek video/altyazı editörü geliştirmelerini içerir (`5558d0f`). Çok kanallı geliştirmeler bu dala birleştirilmemiştir. GitHub yedeği `main` ve `codex/multitrack-foundation` dallarında tutulur.

**Birleşik çok klipli MP4 export:** sabit toplam klip sınırı olmadan, aynı anda 2 video ve toplam 4 görsel katman, 1080×1920 ve sabit 30 FPS. Trim/split, boşluklar, klip ses seviyeleri, ortak timeline altyazıları ve efekt stack'i mevcut export penceresine bağlıdır. Üst işlem çubuğundan iptal edilebilir; eski çıktı yalnız doğrulanmış başarıda değiştirilir. Tek video eski export yolunu kullanır. Çoklu modda SRT/ASS ve otomatik altyazı üretimi henüz etkin değildir.

Dağıtılabilir sidecar/installer paketi hazır değildir. Önceden üretilmiş EXE güncel kaynakla aynı olmayabilir; geliştirme için aşağıdaki Tauri dev komutunu kullanın. Son geliştirmeler için production EXE/MSI oluşturulmadı.

## Çalışan özellikler

- **Medya ve editör:** MP4/MOV/MKV içe aktarma, süre/çözünürlük/FPS; video ve ses kütüphanesi, Windows dosya seçici, eksik dosya uyarıları. Sabit ve boyutlandırılabilir paneller, bağımsız kaydırma, sürekli görünür önizleme.
- **Altyazı:** faster-whisper ile Türkçe kelime zamanları; TXT/yapıştırılmış orijinal metinle bölgesel eşleştirme ve stable-ts hedefli hizalama. Güvenilir, tahmini (`≈`) ve zamanlanmamış kelimeler ayrı tutulur; belirsiz sonuçlar dinlenerek incelenmelidir. Konuşmacı kimliği tanıma veya kusursuz doğruluk garantisi yoktur.
- **Altyazı düzenleme:** 1–5 kelime ve Otomatik gruplama, düzenlenmiş metni koruma, belirsiz zamanlarda kullanıcı seçimi, bölme/birleştirme, zaman düzenleme ve Ctrl+Z / Ctrl+Y.
- **Stiller:** Windows fontları, boyut/kalın/italik, renk/opaklık, outline, gölge, arka plan ve iç boşluk, satır/harf aralığı, konum/hizalama; seçili veya tüm altyazılara uygulama. Kadraj Yellow (`#FFD700`, %15 siyah arka plan), Clean White, Bold Sports ve kalıcı özel preset'ler.
- **Animasyonlar:** Pop, Fade, Slide Up, Word Highlight; canlı önizleme ve desteklenen tek video MP4 çıktısında uygulanır. Canvas/libass font çizimi birebir aynı değildir. SRT stil/animasyon taşımaz.
- **Efektler:** sıralanabilir Vignette ve Floating Dust stack'i, parametreler, aç/kapat/sil, JSON preset kaydet/yükle. WebGL2 canlı önizleme; Düşük/Dengeli/Yüksek kalite gerçekten çözünürlük/FPS/parçacık yükünü sınırlar. Efektler altyazının altında kalır; her ayar değişiminde FFmpeg çalıştırılmaz.
- **Timeline:** video, ses ve altyazı kanalları; sürükle-bırak, taşıma, kenarlardan trim, playhead'de split, seçim/Delete/Escape, snapping, Ctrl+tekerlek zoom, yatay kaydırma, oynatma takibi ve undo/redo.
- **Çoklu klip önizleme:** ortak playhead, ardışık videolar, kaynak ofsetleri, boşlukta boş görüntü, eşzamanlı ses klipleri ve klip ses seviyeleri. Aynı anda 2 video, toplam 4 görsel katman ve en fazla 16 ses klibi desteklenir. Kesintisiz klip geçişi veya örnek hassasiyetinde ses miksajı vaat edilmez.
- **Oynatma kontrolleri:** tek video ve çoklu klipte yerel HTML video kontrolleri gizlidir. Özel oynat/duraklat, durdur, seek, süre ve önizleme ses sürgüsü kullanılır. Trim/undo/redo sırasında hazır kaynak önizlemesi korunur; tam ekran altyazı katmanını içerir.
- **Kayıt ve bildirim:** yerel otomatik proje kaydı, yedek/kurtarma, Farklı kaydet/Proje aç, eski tek video projeleri; medya dosyaları projeye gömülmez. Üst işlem ilerlemesi ve süreli başarı/hata bildirimleri korunur.

## Katmanlı görüntü önizlemesi

PNG/JPG/JPEG/WebP dosyaları medya kütüphanesine topluca alınabilir. Varsayılan görsel klip süresi 5 saniyedir; timeline kenarlarından değiştirilebilir. Üst kanal önde çizilir; PNG şeffaflığı korunur. Sağ panelde X/Y (1080×1920 referansı), ölçek ve opaklık düzenlenir; proje kaydı ve undo/redo bu değerleri korur.

Bu aşamada aynı anda en fazla **2 video, toplam 4 görsel katman (videolar dahil) ve 16 ses** önizlenir. Görsel içe aktarmada 32 megapiksel sınırı vardır. Sınır aşımında içerik atlanmaz, oynatma açık hatayla durur. Önizlemede görünür katmana tıklayarak seçim, sürükleyerek taşıma ve dört köşeden oranı koruyarak ölçekleme desteklenir. Merkez hizalama mıknatısı Alt ile kapatılır. Escape seçimi/aktif hareketi iptal eder; her tamamlanan hareket tek undo kaydıdır. Mevcut proje modelinde kanal kilitleme ayarı bulunmaz.

**Katmanlı MP4 export:** PNG/WebP alfa, kanal sırası, X/Y, ölçek ve opaklık FFmpeg kompozisyonuna uygulanır. Sesler mikslenir; efektler ve ASS altyazıları nihai kompozisyona uygulanır. Normal tek/ardışık video eski hızlı yolu korur. Katmanlı yolda kare olmayan pikseller, döndürme metadatası ve ölçek sonrası 32 megapikseli aşan katmanlar açık hata verir. Canvas/libass çizimi ve raster yuvarlaması nedeniyle piksel eşitliği beklenmez; gerçek kare karşılaştırmaları konum, görünürlük ve katman sırasını denetler.

## Windows kurulumu

Node.js 22.12+ (veya uyumlu LTS), Python **3.11 x64**, Rust stable MSVC, Visual Studio Build Tools **Desktop development with C++**, Windows SDK ve WebView2 Runtime gerekir. PATH'teki FFmpeg/ffprobe; libass, libx264 ve AAC desteklemelidir. [Tauri Windows önkoşulları](https://v2.tauri.app/start/prerequisites/).

PowerShell'de klonladığınız proje klasöründe:

```powershell
git switch codex/multitrack-foundation
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --cache-dir .cache/pip -r requirements-lock.txt
# Metinle Eşleştir için ek bağımlılıklar:
.\.venv\Scripts\python.exe -m pip install --cache-dir .cache/pip -r requirements-alignment-lock.txt
npm ci --cache .cache/npm --no-audit --no-fund
ffmpeg -version
ffprobe -version
npm run tauri dev
```

Aktivasyon gerekmez. Python/npm/Rust sürümleri ilgili requirements lock dosyaları, `package-lock.json` ve `src-tauri/Cargo.lock` ile kaydedilir. Gerektiğinde `KADRAJ_PYTHON`, `KADRAJ_FFMPEG`, `KADRAJ_FFPROBE` ortam değişkenlerine çalıştırılabilir dosyaların tam yollarını verin.

`npm run dev` tarayıcı arayüzünü açar; yerel dosya/motor işlemleri Tauri gerektirir. `npm run build` yalnızca React derlemesidir, EXE/MSI üretmez. Model indirmesi uygulamadaki açık indirme işlemiyle yapılır; modeller `.cache/models` altında tutulur. Sonraki tanıma yerel model kullanır.

## Kullanım ve export sınırları

1. Tek video altyazı çalışması için videoyu içe aktarın. Kaynak değişmez; `.cache/previews` altında uyumlu önizleme hazırlanır. Ek video/sesleri Medya kütüphanesine alıp timeline'a sürükleyebilirsiniz.
2. Tek video modunda modeli indirin, Otomatik veya Metinle Eşleştir'i çalıştırın. Tahmini zamanları kontrol edin; zamanlanmamış kelimeler raporda/projede korunur.
3. Altyazı metnini, gruplamayı, zamanları, stil/animasyonları düzenleyin. Efektleri ayrı stack'te ayarlayın. Kullanıcı preset'leri ve proje `projects/` altında yerel saklanır; video yollarının erişilebilir kalması gerekir.
4. Desteklenen tek video akışında sağ üstteki **Dışa Aktar**: MP4, H.264/AAC, 1080×1920, kaynağa göre FPS. Varsayılan CPU kodlayıcı libx264 fast / CRF 20 kullanır. İsteğe bağlı **NVIDIA NVENC** seçeneği uyumlu GPU, sürücü ve FFmpeg gerektirir; P6 / CQ 19 kullanır. CQ ve CRF eşdeğer ölçekler değildir; NVENC çıktısı daha büyük olabilir. NVIDIA kodlayıcı hatasında CPU ile yeniden denenir ve sonuç bildirimi bunu açıklar. Efektler, altyazılar ve kayıpsız ara parçalar CPU’da kalır. Siyah dolgu tüm görüntüyü korur; merkezden kırp kenarları keser. Önizleme kalite ayarı export kalitesini değiştirmez. SRT/ASS düğmeleri altyazı araçlarındadır.
5. Trim/split veya çoklu medya kurgusunu proje olarak kaydedebilirsiniz; **büyük kurgular parçalı MP4 export kullanır**. Eşzamanlı 2 video / toplam 4 görsel katman sınırı uygulanır.

## Testler

```powershell
npm run test:ui
npm run build
.\.venv\Scripts\python.exe -W error::ResourceWarning -m unittest discover -s tests -v
cargo test --manifest-path src-tauri/Cargo.toml
```

Node testleri metin/zaman koruması, proje/preset geri yükleme, timeline/clip işlemleri, history ve bildirimleri; Python testleri hizalama regresyonları ve gerçek FFmpeg render'ını; Rust testleri dosya/kayıt köprüsünü kapsar. Birim testleri model indirmez. Model kullanan smoke testlerinin komutları [metin eşleştirme belgesindedir](docs/text-alignment.md).

Kurulu Edge ile etkileşim ve medya oynatma testleri için ayrı terminalde `npm run dev -- --port 1438`, ardından:

```powershell
node scripts/test-gpu-preview.mjs timeline-ui
node scripts/test-gpu-preview.mjs sequence-player
```

Gerçek Tauri/WebView2 trim ve native kontrol regresyonu için Vite 1438 açıkken ayrı terminalde:

```powershell
$env:WEBVIEW2_USER_DATA_FOLDER = Join-Path (Get-Location) '.cache/trim-controls-webview'
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9229'
npm run tauri -- dev --no-watch --config tests/tauri-trim.json
# Başka terminalde kendi test videonuzla:
node scripts/test-trim-native.mjs 'C:\Videolar\test.mp4' controls-check
```

Bu test gerçek import, kaynak/önizleme referansları, sağ/sol trim, split, seek, undo/redo, oynatma ve tam ekranı kontrol eder; ayrı test arayüzü kullanır. Tüm uygulama etkileşimlerinin veya bütün WebView2 codec'lerinin doğrulandığı anlamına gelmez. Kullanıcı videoları ve test çıktıları Git'e dahil edilmez.

## Mimari ve yerel veriler

`src/editor/`: track/clip modeli, timeline ve ortak oynatma. `src/subtitles/`: düzenleme belgesi, stiller, animasyon önizlemesi, preset/proje kaydı. `src/effects/`: efekt stack'i ve WebGL2. `src/tasks/`: merkezi işlem takibi. `src-tauri/`: asenkron yerel komutlar, dosya izinleri ve atomik kayıt. `engine/`: Python ASR/hizalama ve FFmpeg/ASS render.

Komutlar shell metni birleştirilmeden argüman dizileriyle çalıştırılır. Uzun işler UI thread'inden ayrıdır; aynı anda tek motor görevi çalışır. Kaynak video üzerine yazılmaz. Medya decoder ve önizleme kaynakları kullanım sonunda temizlenir. `.env`, anahtarlar, kişisel medya, modeller, projeler, önbellekler, bağımlılıklar ve build/test çıktıları `.gitignore` ile dışlanır. GitHub yedeği kişisel proje/video yedeği değildir.

Ayrıntılar: [mimari](docs/architecture.md), [altyazı editörü](docs/subtitle-editor.md), [efektler](docs/effects.md), [timeline/export](docs/timeline-export.md), [açık kaynak değerlendirmesi](docs/multitrack-evaluation.json), [oynatma doğrulaması](docs/playback-validation.json). Eski doğrulama belgeleri kendi commit/aşamasının sınırlarını anlatır; güncel özellik kapsamı bu README'dedir.

### Büyük proje export yolu
16 veya daha az klip eski doğrudan yolu kullanır. Daha büyük projeler en fazla 30 saniyelik, kaynak yoğunluğuna göre küçülen ve 30 FPS kare sınırına oturan parçalara ayrılır. Kayıpsız H.264/PCM ara MKV dosyaları diskte tutulur; son geçişte efektler ve altyazılar ortak saatle bir kez uygulanır, AAC yalnız son çıktıda kodlanır. İptal/hata geçicileri temizler; başarılı çıktı doğrulanmadan eski dosya değiştirilmez. Ek disk alanı ve ikinci kodlama geçişi gerekir. Aynı çıktı karesinde 32’den fazla kaynak gerektiren aşırı yoğun kurgu açık hata verir; bu toplam proje klip sınırı değildir. Eşzamanlı 2 video / toplam 4 görsel sınırı korunur. Büyük kurgu testleri: `python -m unittest tests.test_segment_export -v` (Windows işlem ağacı RAM/CPU örneklemesi dahil).

CPU/NVENC ölçümleri, kalite ve kaynak kullanımı: [export doğrulama raporu](docs/export-encoder-validation.json). Yerel kıyaslama aracı `scripts/benchmark-encoders.py`, tamamlanmış kayıtları koruyarak devam eder. Gerçek NVENC regresyonları için PowerShell’de `$env:KADRAJ_TEST_NVENC='1'` ayarlayıp `.venv\Scripts\python.exe -m unittest tests.test_encoding -v` çalıştırın. Bu test seçeneği uygulamanın CPU varsayılanını değiştirmez.

### Editör arayüzü ve önizleme ölçümü
Sağ panel seçime göre medya veya altyazı ayarlarını gösterir; seçim yokken proje bilgisi görünür. Medya kütüphanesinde arama, tür filtresi, görünür kartlara küçük resim ve eksik dosyayı yeniden bağlama vardır. Küçük resimler tek decoder kuyruğuyla üretilir; en fazla 96 küçük görüntü bellekte tutulur. Timeline waveform/thumbnail şeritleri henüz eklenmemiştir. Ölçüm yöntemi, önce/sonra değerleri ve sınırlamalar `docs/editor-performance-validation.json` içindedir. Gerçek decoder seek gecikmesi ölçülmedi; rapordaki seek değeri iki ekran karesi bekleme süresidir.

### Seçili klipten altyazı ve klavye
Medya kütüphanesinden timeline'a alınan video veya ses klibi seçilerek Otomatik/Metinle Eşleştir kullanılabilir. Birden fazla kaynak varsa hedef klip seçilmelidir; tüm timeline sesi mikslenmez. Kaynak trim aralığı yerelde geçici, kayıpsız sese dönüştürülür; sonuçlar klibin ortak timeline başlangıcına taşınır. Sessiz kaynaklar açık hata verir; başarısız/boş tanımada önceki altyazılar korunur. Başarılı yeni tanımada mevcut altyazıların değiştirilmesi için onay sorulur.
Space oynat/duraklat; W böl; Q playhead'in solunu, E sağını kırp (ripple yok). Üst üste videolarda hedef kanaldan bir klip seçilmelidir. Metin alanları, modal pencereler ve basılı tutulan tuş tekrarı kısayolları çalıştırmaz.
Medya kartlarındaki + ilgili kanalın sonuna ekler; yeni klip görünür alana getirilir. Toplu içe aktarma tek özet bildirimi ve üç saniyelik kart vurgusu üretir. Timeline cetveli dikey kaydırmada sabittir. Ses akışı doğrulanmış videolarda yeşil çizgi 0–%100 ses seviyesini ayarlar; sürükleme tek undo kaydı oluşturur. Eski projelerde ses bilgisi açılışta kontrol edilene kadar çizgi gösterilmez. 4–5 medyada hissedilen yavaşlık sonraki performans araştırması için açık konudur; yeni proxy/cache/GPU motoru eklenmedi.
