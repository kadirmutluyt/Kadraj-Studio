# İşlemler ve bildirimler

`src/tasks/store.ts` React'ten bağımsız görev yöneticisidir. `runtime.ts` Tauri event/invoke bağlantısını; `TaskCenter.tsx` panel, aktif işlem ve bildirimleri yönetir. Python aşamaları `engine/progress.py` üzerinden, Rust köprüsünün doğruladığı `taskId` ile yayınlanır. Eski/gecikmiş veya başka göreve ait ilerleme kabul edilmez.

Görevler queued → running → completed/failed yolunu izler. `cancelled` tipi gelecekteki gerçek iptal desteğine ayrılmıştır; iptal düğmesi yoktur. Hem frontend hem Rust aynı anda tek iş kabul eder. Hata durumunda kilit bırakılır. Kaydetme penceresi açıkken de ikinci dışa aktarma engellenir.

## İlerleme ve sonuçlar

- FFmpeg `out_time_us` / video süresi kullanılır. İşlem sırasında yüzde en fazla 99'dur. Süre bilinmiyorsa gösterge belirsizdir.
- Yüzdeler belirtilen aşamaya aittir; aşama geçişinde genel ilerleme tahmini üretilmez.
- MP4 geçici dosyası ffprobe ile boyut, süre, H.264/AAC ve 1080×1920 açısından doğrulanır. SRT/ASS boşluk ve biçim işaretleri açısından kontrol edilir. Ardından hedefe taşınır ve nihai boyut alınır. Başarı ve %100 ancak doğrulanmış sonuçtan sonra gösterilir.
- Whisper model yükleme, ses analizi, tanıma, kelime zamanları ve gruplama ayrı aşamalardır. Tanıma ilerlemesi gerçek segment zamanına dayanır; ölçülemeyen aşamalar belirsizdir.
- Model önce yerelde aranır. Yoksa indirilir; ağırlıklar gerçek WhisperModel yüklemesiyle doğrulanır. Zaten mevcut model ayrı bildirilir. İndirme API'sinden güvenilir byte ölçümü alınmadığı için sahte yüzde/boyut gösterilmez. İnternet yalnızca model indirmesinde gerekir.
- Hatalar `{code, summary, detail}` biçimindedir. Kullanıcı özeti ve açılır teknik ayrıntı ayrı gösterilir. Başarısız eşleştirme önceki altyazıları değiştirmez. İnceleme uyarılı geçerli eşleştirme satır uyarılarıyla kullanılabilir; zorunlu onay yoktur.

## Yerel geçmiş ve dosyalar

Son 40 görev ve 40 bildirim `localStorage` içinde `kadraj.tasks.v1` anahtarında saklanır. Geri yüklemede alanlar ve boyutlar sınırlanır. İstek metni, video içeriği ve altyazılar geçmişe yazılmaz; sonuç özeti, yerel çıktı yolu ve hata ayrıntısı tutulur. Yarım kalmış görevler yeniden açılışta başarısız/kesilmiş görünür, otomatik başlatılmaz. Geçmiş kalıcı arşiv değildir; sınır dolunca eski kayıtlar çıkar.

Başarı/bilgi toast'ları altı saniyede kapanır; geçmişte kalır. Hata/uyarı kullanıcı kapatana kadar görünür, aynı anda en fazla üç bildirim gösterilir. Kapatma ve okundu işaretleme ayrıdır. Görev başına tek sonuç bildirimi oluşturulur. Depolama hatası ayrıca bildirilir.

`src-tauri/src/output.rs` yalnızca mevcut, mutlak yerel MP4/SRT/ASS yollarını kabul eder. Dosya açma/Explorer'da gösterme resmi `tauri-plugin-opener` API'sini kullanır; shell metni birleştirilmez. Ek React bildirim bağımlılığı yoktur.

## Bu değişiklikte doğrulananlar

- 27 Python testi, 16 TypeScript mantık testi geçti; React üretim derlemesi geçti.
- `cargo check --manifest-path src-tauri/Cargo.toml --tests` geçti. Rust testleri derleme açısından kontrol edildi; çalıştırılmadı.
- Gerçek yerel Tiny modeli yüklenip doğrulandı; otomatik Türkçe altyazı ve MP4/SRT/ASS smoke testi geçti.
- Gerçek yerel Base hizalaması 0.75×, 1×, 1.35× hız, isimler, duraklama, yanlış metin, eksik kelime ve sessizlik testlerinden geçti. Uyarılı sonuçlar uyarısız başarı sayılmadı.
- Gerçek FFmpeg ilerlemesi, çıktı doğrulaması ve render hatası test edildi. Yeni model indirme başarısı, ağ hatası ve bozuk model yolları kontrollü taklitlerle test edildi; yeni model ağdan tekrar indirilmedi.
- Windows panel etkileşimleri, native kaydetme/dosya açma/Explorer düğmeleri elle doğrulanmadı. Yeni EXE veya kurulum paketi üretilmedi.

Komutlar: `npm run test:ui`, `npm run build`, `.\.venv\Scripts\python.exe -m unittest discover -s tests -v`, `.\.venv\Scripts\python.exe scripts/smoke.py`, `.\.venv\Scripts\python.exe scripts/test-alignment-real.py`.
