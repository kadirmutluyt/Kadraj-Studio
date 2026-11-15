# Kadraj Studio

Windows için ücretsiz, yerel Türkçe altyazı MVP'si. React + TypeScript + Vite, Tauri 2, Python/faster-whisper ve FFmpeg/libass kullanır. Ücretli API, hesap veya video yükleme servisi yoktur.

## Şu anki durum

**Otomatik altyazı ve metinle eşleştirme motorları uçtan uca test edildi; Windows release EXE derlemesi geçti.** Kullanıcı Rust/MSVC/SDK kurulumunu tamamlayıp önceki uygulamayı çalıştırdı. Önceki derleme `src-tauri/target/release/kadraj-studio.exe` konumunda. İşlem takibi güncellemesi için yeni EXE üretilmedi; kaynak kodu kullanmak için `npm run tauri dev` çalıştırın. Bu EXE geliştirme klasöründeki Python/FFmpeg bağımlılıklarını kullanır; tek başına taşınabilir paket değildir.

- MP4/MOV/MKV okuma, süre/çözünürlük/FPS, H.264 önizleme üretimi: gerçek FFmpeg testleri geçti.
- Kelime zamanlarını onarma, 2/3 kelimelik bloklar, noktalama/duraklama sınırları: test edildi.
- Türkçe ASR: tiny modeliyle yerel sentetik Türkçe videoda, `HF_HUB_OFFLINE=1` ile test edildi.
- Düzenlenmiş metinle SRT/ASS ve 1080×1920 H.264/AAC MP4: gerçek render testi geçti. Çıktı karesi görsel olarak kontrol edildi.
- **Metinle Eşleştir:** yapıştırma/TXT, faster-whisper ile konuşma bölgelerini bulma ve stable-ts ile orijinal metne dayalı hedefli forced alignment; aradaki konuşmaları atlama ve uyarı raporu. [Kurulum, kullanım ve test ayrıntıları](docs/text-alignment.md).
- React düzenleyici: TypeScript/Vite üretim derlemesi ve dışa aktarma koruma testleri geçti. Yeni modun native dosya pencereleri/etkileşimleri otomatik UI testinde doğrulanamadı: computer-use uygulama erişimi otomatik onay denetimince reddedildi.
- Dağıtılabilir kurulum paketi/sidecar henüz yok. Efektler, AI asistanı ve çok kanallı timeline kapsam dışı.

## Windows önkoşulları

1. Node.js 22.12+ veya güncel LTS. Bu ortamda Node 24.18.0 kullanıldı.
2. Python **3.11 x64**. Sistem varsayılanı 3.14 olsa bile aşağıdaki komutta `py -3.11` kullanın.
3. PATH üzerinde `ffmpeg` ve `ffprobe`. FFmpeg derlemesi `libass`, `libx264`, AAC desteklemeli.
4. Tauri masaüstü için Rust stable **MSVC** toolchain, Visual Studio Build Tools içindeki **Desktop development with C++** iş yükü, MSVC x64/x86 araçları ve Windows 10/11 SDK; ayrıca WebView2 Runtime.

Rust/MSVC/WebView2 sistem kurulumları bu proje tarafından otomatik yapılmaz. [Tauri resmi Windows önkoşulları](https://v2.tauri.app/start/prerequisites/) ve [Rust kurulumu](https://www.rust-lang.org/tools/install) üzerinden tamamlayın, sonra yeni terminal açın.

## Kurulum

PowerShell'de proje klasörüne geçin:

```powershell
cd C:\Users\kadir\Desktop\Kadraj-Studio
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --cache-dir .cache/pip -r requirements-lock.txt
# Metinle Eşleştir modunu da kullanmak için:
.\.venv\Scripts\python.exe -m pip install --cache-dir .cache/pip -r requirements-alignment.txt
npm ci --cache .cache/npm --no-audit --no-fund
ffmpeg -version
ffprobe -version
ffmpeg -filters | Select-String 'ass|subtitles'
npm run tauri info
```

Aktivasyon gerekmez; komutlar doğrudan `.venv` Python'unu kullanır. `requirements.txt` otomatik motor bağımlılığını; `requirements-lock.txt` bu modun test edilen Windows/Python 3.11 paketlerini sabitler. Metin eşleştirme ek bağımlılıkları `requirements-alignment-lock.txt`, npm sürümleri `package-lock.json`, Rust sürümleri `src-tauri/Cargo.lock` ile kilitlidir.

```powershell
npm run tauri dev
# Release EXE:
npm run tauri build -- --no-bundle
```

`npm run dev` yalnızca tarayıcı görünümünü açar; yerel dosya/motor işlemleri Tauri gerektirir ve tarayıcıda devre dışıdır. `npm run build` sadece React üretim derlemesidir. Sidecar paketlemesi tamamlanana kadar `bundle.active=false`; taşınabilir kurulum paketi vaadi yoktur.

## Kullanım

1. Videoyu içe aktarın. Orijinal dosya değiştirilmez; oynatma için `.cache/previews` altında uyumlu MP4 hazırlanır. Büyük videolarda bu aşama zaman/disk alanı gerektirir.
2. Model seçip **Seçilen modeli indir** düğmesine basın. Tiny hızlı deneme, Base varsayılan, Small daha ağır seçenektir. İlk indirme yalnızca model dosyalarını alır; video göndermez. Önbellek `.cache/models` altındadır.
3. **Otomatik (Whisper)** modunda **Türkçe altyazı oluştur** düğmesine basın. Alternatif olarak **Metinle Eşleştir** modunu seçip seslendirme metnini yapıştırın/TXT yükleyin ve **Metni konuşmayla eşleştir** düğmesine basın. CPU/int8, Türkçe dil ve kelime zamanları kullanılır; model bulunamazsa otomatik indirme yerine hata gösterilir. Yeni modda hatalı sonuç uygulanmaz, uyarılı sonuçlar altyazı satırlarında gösterilir ve zorunlu onay olmadan dışa aktarılabilir.
4. Listedeki metinleri düzenleyin; zaman düğmesi videoyu ilgili noktaya taşır. 2/3 kelime yeniden gruplaması ilk ASR kelimelerinden çalışır, metin düzenlemelerini kaldıracağı için onay ister.
5. Kadraj Yellow boyutunu, siyah arka plan opaklığını ve alt boşluğunu ayarlayın. Varsayılan sarı `#FFD700`, Arial Bold, 56 px, %15 siyah kutu, 2 px siyah outline, 300 px alt boşluktur. Tek kaynak preset `presets/kadraj-yellow.json`.
6. MP4, SRT veya ASS kaydedin. MP4 **1080×1920**, H.264/yuv420p ve varsa AAC ses içerir. Varsayılan **siyah dolgu** oranı korur; **merkezden kırp** kenarları keserek alanı doldurur. Futbol topu/oyuncu takibi yapılmaz. Sessiz kaynaklara yapay ses eklenmez.

CSS önizlemesi libass ile piksel düzeyinde aynı değildir; son çıktı ASS/libass kullanır. SRT tasarım taşımaz. Metinler/zamanlar dışa aktarılırken doğrulanır; boş metin veya çakışan zamanlar reddedilir. ASS override karakterleri metin olarak güvenli biçimde yazılır.

## Testler

```powershell
.\.venv\Scripts\python.exe -W error::ResourceWarning -m unittest discover -s tests -v
npm run build
npm run test:ui
```

27 Python testi ve 16 TypeScript mantık testi. Merkezi görev durumları, bildirim tekilleştirme, sınırlı geçmiş, model doğrulama, başarısız işlemler ve gerçek FFmpeg ilerlemesi de kapsanır. Zaman onarımı, gruplama, ASS güvenliği, isim/noktalama korunması, geçersiz/eksik zamanlar, farklı hızlar, yanlış metin, TXT kodlaması ve gerçek FFmpeg dışa aktarmayı kapsar. Birim testleri model indirmez. Yeni modun gerçek Türkçe ses/hız/sessizlik test komutları [metin eşleştirme belgesinde](docs/text-alignment.md).

Gerçek konuşma tanıma smoke testi:

```powershell
# PowerShell 7 + zaten kurulu Microsoft Tolga sesi gerekir.
pwsh -NoProfile -File scripts/make-sample.ps1
# Alternatif: kendi kısa Türkçe videonuzu test-output/sample-tr.mp4 olarak koyun.
# İlk sefer yalnızca model indirmeye izin verir:
.\.venv\Scripts\python.exe scripts/smoke.py --download
# Sonraki çalıştırmalarda tamamen çevrimdışı:
.\.venv\Scripts\python.exe scripts/smoke.py
```

Smoke testi futbol sözcükleri bekler; alternatif örnek aynı konudan olmalıdır. Sonuçlar `test-output/smoke-result.json`, `subtitled.mp4`, `subtitled.srt`, `subtitled.ass` dosyalarına yazılır. Kullanıcının stadyum gürültülü gerçek maç kaydıyla doğruluk değerlendirmesi henüz yapılmadı; sentetik ses testi bunu temsil etmez. Tiny modelin sözcük hataları olabilir.

## Mimari ve güvenlik

```text
src/                 React player, preset controls, subtitle editor
src-tauri/           async native process bridge, dialogs, scoped assets
engine/subtitles.py  timing repair, grouping, validation, ASS/SRT
engine/transcribe.py offline faster-whisper and explicit model download
engine/media.py      ffprobe, preview, atomic FFmpeg export
engine/worker.py     stdin JSON → stdout JSON-lines protocol
presets/             shared JSON settings
tests/               unit and real FFmpeg integration tests
scripts/             reproducible local sample / smoke test
```

Python komutları `spawn_blocking` üzerinden UI thread dışında çalışır. Rust ve Python shell komut birleştirmez; argüman dizisi kullanır. İlerleme stdout JSON satırlarıyla, hata ayrıntıları stderr üzerinden taşınır. UI/native köprü aynı anda tek işe izin verir. İşlem sırasında normal pencere kapatma engellenir; bu MVP'de iptal yoktur. Zorla süreç sonlandırma temiz kapanış garantisi vermez.

Render geçici dosyaları hedef klasörde kontrollü geçici dizinde tutulur; başarıda atomik taşıma, hatada temizlik yapılır. Kaynak videonun üzerine yazılmaz. Önizlemeler modelden ayrı `.cache/previews` altında tutulur; uygulama kapalıyken bu klasörü temizleyebilirsiniz. `.cache/models` silinirse model yeniden indirilmelidir. Geliştirme sırasında üretilen medya, bağımlılıklar ve önbellek Git'e alınmaz.

Gerekirse `KADRAJ_PYTHON`, `KADRAJ_FFMPEG`, `KADRAJ_FFPROBE` ortam değişkenleriyle çalıştırılabilir dosyaların tam yollarını verin. Model indirme Hugging Face kullanır; tanıma `local_files_only=True` ile çalışır. Dağıtım stratejisi ve gelecekteki modül sınırları: [docs/architecture.md](docs/architecture.md).

## Sonraki doğrulama kapısı

Native release derlemesi geçti. Yeni EXE'de iki mod arasında geçiş, TXT seçimi, altyazı satırından seek, satır uyarıları, başarısız sonuçta önceki altyazıların korunması ve MP4/SRT/ASS kaydetme akışları Windows üzerinde elle doğrulanmalı. Otomatik motor testleri bu UI kontrolünün yerine geçmez.

## Sürüm kaynakları

14 Kasım 2026 tarihinde npm/PyPI üzerinden doğrulanan doğrudan sürümler: React 19.3.1, Vite 8.3.8, Tauri CLI 2.12.4, faster-whisper 1.2.1. FFmpeg 8.1.2 kullanıldı. [Vite Node gereksinimleri](https://vite.dev/guide/), [faster-whisper resmi paket bilgisi](https://pypi.org/project/faster-whisper/), [Tauri dialog API](https://v2.tauri.app/plugin/dialog/).

## İşlem takibi

İşlemler paneli aşama, gerçek ilerleme, hata ayrıntısı ve çıktı konumu/boyutunu gösterir. Son 40 görev ve bildirim yerel saklanır. Aynı anda tek işlem çalışır; doğrulanmamış çıktıya başarı verilmez. Model indirmesinde güvenilir byte ilerlemesi yoksa belirsiz gösterge kullanılır. [Mimari ve doğrulama ayrıntıları](docs/tasks.md).
