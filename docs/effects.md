# Effect Stack v1

Efektler sekmesinden Vignette veya Floating Dust ekleyin. Her örnek ayrı kimliğe ve parametrelere sahiptir; aynı efekt birden çok kez eklenebilir. Yukarı/aşağı düğmeleri işlem sırasını değiştirir. Onay kutusu devre dışı bırakır; Sil kaldırır. En fazla sekiz efekt desteklenir.

Vignette: yoğunluk, merkezde korunan eliptik yarıçap ve yumuşak geçiş genişliği. Floating Dust: parçacık sayısı, hız çarpanı, 1080p referansında çap ve opaklık. Parçacık konumları efekt kimliğinden deterministik üretilir; preset tekrar yüklendiğinde değişmez.

Canlı önizleme WebGL2 üzerinde aynı video öğesinin yalnızca güncel karesini işler; parametre değişiklikleri Python/FFmpeg veya yeni video dosyası üretmez. Düşük: 270×480/15 FPS/40 parçacık; Dengeli: 540×960/30 FPS/80 parçacık; Yüksek: 720×1280/60 FPS/120 parçacık (efekt başına). Nihai MP4 1080×1920 ve tam stack ile FFmpeg'de işlenir. SRT/ASS yalnızca altyazıdır. GPU kullanılamazsa açık uyarı ve efektsiz önizleme gösterilir; export efektleri korunur.

Önizleme ve export aynı vignette formülünü, SHA256/MT19937 parçacık dağılımını ve sıralamayı kullanır. GPU parçacık kenarları libass blur yaklaşımına yakındır; piksel piksel eşitlik yoktur. Önizleme altyazısı ayrı üst katmandadır. Zamanlama video mediaTime üzerinden hesaplanır; geri seek desteklenir. Duraklama/gizli sekmede sürekli çizim yapılmaz. Texture/FBO/buffer/programlar disable, unmount ve context loss sırasında bırakılır. Dosya değişiminde eski video decoder'ı serbest bırakılır. Başlangıç video proxy'si hâlâ FFmpeg ile bir kez üretilir; bu aşama canlı değildir. FFmpeg decoder/filter/encoder thread sayıları ikiyle sınırlandı. Uygulamaya ait eski proxy'lerden yalnızca son ikisi tutulur; açık dosyalar sonraki temizlikte denenir.

JSON dosyaları `{format:"kadraj-effect-stack",version:1,effects:[{id,type,enabled,order,parameters}]}` yapısını kullanır. Yüklemede sürüm, boyut, kimlikler, sıralar, türler ve sonlu sayısal sınırlar doğrulanır. Bilinmeyen efekt reddedilir, eski stack korunur. Kaydetme geçici dosya üzerinden atomik yapılır. Kullanıcı girdisi FFmpeg filtre metni veya shell komutu olarak çalıştırılmaz. Yeni efekt eklerken Python şeması/filtre üreticisi, TypeScript tanımı ve render testleri birlikte genişletilir.

Efekt önizlemeleri `.cache/effect-previews` içindedir; son dört kopya tutulur (WebView'in açık tuttuğu dosyaların silinmesi sonraki denemeye bırakılabilir). Render çalışma dosyaları başarı/hata sonunda temizlenir. Model, ücretli servis veya ek paket gerekmez.

Testler: `python -m unittest discover -s tests -v`, `npm run test:ui`, `npm run build`. Gerçek FFmpeg testleri tüm parametrelerin etkisini, parçacık hareketini, sıra değişimini, kapatmayı, önizleme/export benzerliğini, ses ve görünür altyazıyı kontrol eder. JSON roundtrip, geçersiz veri ve çoklu örnekler ayrıca test edilir. Native dosya diyalogları ve görsel arayüz elle doğrulanmadı; production EXE/MSI üretilmedi.

Uygulama dayanakları: [FFmpeg geq filtresi](https://ffmpeg.org/ffmpeg-filters.html#geq), [ASS çizim ve hareket etiketleri](https://aegisub.org/docs/latest/ass_tags/).

## Windows GPU doğrulaması

Windows Edge headless, RTX 4060 Ti / ANGLE D3D11 kullanıldı; **native Tauri WebView2 performansı ölçülmedi**. 4 sn iki efektli klibin eski tam render yolu 19.16 sn, ikinci profil çalışması yaklaşık 20 sn (232.8 MiB Python/FFmpeg süreç ağacı tepe working set, 225.5 CPU-saniye) sürdü. Yeni parametre→GPU tamamlanma ölçümü ortalama 4.56 ms; bu fiziksel ekran gecikmesi değildir. Bir saniyelik ısınmış oynatmada 30 kare/0 dropped frame ölçüldü.

Yedi FFmpeg karşılaştırmasında RGB ortalama mutlak hata 0.27–1.69/255; pad/crop, efekt sırası ve seek kapsandı. 20 aç/kapat sonunda izlenen GL nesneleri sıfır; paused durumda çizim sayısı artmadı. Context loss/restore ve WebGL yokluğu test edildi. Edge süreç ağacı working set ölçümü yaklaşık 936–937 MiB'den 1009–1012 MiB'ye çıktı; GC sonrası JS heap yaklaşık 1.2 MB. Tarayıcı/driver/cache ve test reference readback maliyetlerini içeren bu sonuç **toplam RAM azalması veya sızıntı yokluğu kanıtı değildir**. Eski worker ile tüm Edge süreç ağacı doğrudan karşılaştırılamaz. Native uzun süreli RAM ölçümü hâlâ gereklidir.

Tekrarlama: `python scripts/preview-fixtures.py`, ayrı terminalde `npm run dev -- --port 1438`, `node scripts/test-gpu-preview.mjs`. Eski commit ölçümü: `python scripts/measure-legacy-preview.py b902d3a`. Sonuçlar `test-output/gpu-preview` altındadır. Ek paket gerekmez. Production EXE/MSI üretilmez.
