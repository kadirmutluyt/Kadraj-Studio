# Export performans incelemesi — 2026-11-15

Karşılaştırılan altyazı öncesi commit: `59f5962`; düzeltme öncesi: `fc5f9ef`.
Encoder, çözünürlük, CRF ve preset değişmedi: 1080×1920, libx264 fast CRF20, iki encoder thread, AAC192k. Tek FFmpeg render, ardından ffprobe doğrulaması var. Son altyazı güncellemesi yalnızca ASS üretim yolunu değiştirmiş.

## Gerçek ölçümler

Aynı 3 saniye/30FPS testsrc2 kaynağı, aynı encoder; süreler hazırlık ve doğrulamayı içerir. Tek ölçüm, ortam yükü sabit değil; küçük farklar hızlanma/gerileme kanıtı değildir. İlk eski-commit denemeleri eşzamanlıydı; tabloda düzeltme öncesi/sonrası yeniden, sırayla ölçülen değerler yer alır.

| Senaryo | Önce saniye | Sonra saniye | FFmpeg önce FPS/speed | Sonra FPS/speed |
|---|---:|---:|---|---|
| Altyazısız/efektsiz | 1.587 | 2.325 | 59.10 / 1.93x | 54.67 / 1.78x |
| Düz altyazı, efekt yok | 1.724 | 2.226 | 57.76 / 1.88x | 55.61 / 1.81x |
| Düz altyazı + Vignette | 230.990 | 3.079 | 0.39 / 0.0127x | 51.68 / 1.67x |

Yerel kayıtlı projenin gerçek 29.071 saniyelik, 720×1280/30FPS kaynak videosu da tüm animasyonlar ve efektler kapalı olarak aynı süreçte sırayla render edildi: altyazı öncesi commit **28.509 sn**, yeni kod **28.494 sn**, yeni FFmpeg **30.87 FPS / 1.03x**. Kaynak ve proje değiştirilmedi. Kullanıcının bildirdiği efektsiz genel gerileme bu örnekte yeniden üretilemedi; çözülmüş olduğu iddia edilmez.

## Kanıtlanan darboğaz ve düzeltme

Vignette `geq` filtresi sabit uzamsal sqrt/pow/smoothstep hesabını her pikselde, üç kanalda, her karede tekrarlıyordu. Altyazı güncellemesinden önce de vardı. Aynı gain alanı bir kez üretilen geçici PGM maske ile RGB multiply uygulanıyor. Maske geçici export klasöründe temizlenir; ek video render/süreç yok. Efekt sırası ve preset şeması değişmez. [FFmpeg blend/framesync belgesi](https://ffmpeg.org/ffmpeg-filters.html#blend_002c-tblend).

Kapalı veya sıfır yoğunluklu efektler grafiğe girmez. Animasyon `none` hareket/transform üretmez. Tam şeffaf altyazı katmanları çıkarılır; çizilecek satır yoksa ASS filtresi eklenmez. FFmpeg progress bloklarından gerçek fps/speed okunup merkezi durum mesajına aktarılır. İlerleme doğrulama/kaydetme tamamlanana kadar en fazla %99'dur.

36 Python, 31 Node testi ve React build geçti. Gerçek eski geq/yeni maske RGB karşılaştırması ortalama kanal hatası <1/255; kare sayısı korunur. Mevcut efekt sırası, dust hareketi, altyazının üst katmanda kalması, animasyon/SRT/ASS render testleri geçer. Donanım encoder veya yeni bağımlılık kullanılmadı; EXE/MSI oluşturulmadı.

Tekrarlama: `.venv\Scripts\python.exe scripts/benchmark-export.py before` ardından `after`; eski altyazı için `old`. JSON sonuçları/FFmpeg argümanları `test-output/export-performance` içinde. `scripts/benchmark-project-export.py` yerel kayıtlı projeyi kaynak dosyaya dokunmadan test-output'a render eder; animasyon/efektleri yalnız test isteğinde kapatır.
