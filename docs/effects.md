# Effect Stack v1

Efektler sekmesinden Vignette veya Floating Dust ekleyin. Her örnek ayrı kimliğe ve parametrelere sahiptir; aynı efekt birden çok kez eklenebilir. Yukarı/aşağı düğmeleri işlem sırasını değiştirir. Onay kutusu devre dışı bırakır; Sil kaldırır. En fazla sekiz efekt desteklenir.

Vignette: yoğunluk, merkezde korunan eliptik yarıçap ve yumuşak geçiş genişliği. Floating Dust: parçacık sayısı, hız çarpanı, 1080p referansında çap ve opaklık. Parçacık konumları efekt kimliğinden deterministik üretilir; preset tekrar yüklendiğinde değişmez.

**Önizlemeyi güncelle** tüm videonun 540×960 efektli kopyasını yerelde hazırlar. Bu canlı GPU önizlemesi değildir; uzun videoda işlem sürebilir. Ayarlar veya dolgu/kırpma politikası değişirse eski efektli önizleme kullanılmaz, kaynak önizlemeye dönülür ve güncelleme uyarısı gösterilir. MP4 dışa aktarma her zaman güncel stack'i 1080×1920 olarak işler. SRT/ASS yalnızca altyazı içerir. Mevcut altyazılı video dışa aktarma için altyazı gerekliliği korunur.

Önizleme ve export aynı `engine.media.video_filters` / `engine.effects.filters` yolunu kullanır: dolgu/kırpma → sıralı etkin efektler → altyazı. Önizlemedeki altyazı mevcut React katmanında; export altyazısı son libass filtresindedir. Çözünürlük ve sıkıştırma farkları nedeniyle önizleme piksel piksel aynı değildir.

JSON dosyaları `{format:"kadraj-effect-stack",version:1,effects:[{id,type,enabled,order,parameters}]}` yapısını kullanır. Yüklemede sürüm, boyut, kimlikler, sıralar, türler ve sonlu sayısal sınırlar doğrulanır. Bilinmeyen efekt reddedilir, eski stack korunur. Kaydetme geçici dosya üzerinden atomik yapılır. Kullanıcı girdisi FFmpeg filtre metni veya shell komutu olarak çalıştırılmaz. Yeni efekt eklerken Python şeması/filtre üreticisi, TypeScript tanımı ve render testleri birlikte genişletilir.

Efekt önizlemeleri `.cache/effect-previews` içindedir; son dört kopya tutulur (WebView'in açık tuttuğu dosyaların silinmesi sonraki denemeye bırakılabilir). Render çalışma dosyaları başarı/hata sonunda temizlenir. Model, ücretli servis veya ek paket gerekmez.

Testler: `python -m unittest discover -s tests -v`, `npm run test:ui`, `npm run build`. Gerçek FFmpeg testleri tüm parametrelerin etkisini, parçacık hareketini, sıra değişimini, kapatmayı, önizleme/export benzerliğini, ses ve görünür altyazıyı kontrol eder. JSON roundtrip, geçersiz veri ve çoklu örnekler ayrıca test edilir. Native dosya diyalogları ve görsel arayüz elle doğrulanmadı; production EXE/MSI üretilmedi.

Uygulama dayanakları: [FFmpeg geq filtresi](https://ffmpeg.org/ffmpeg-filters.html#geq), [ASS çizim ve hareket etiketleri](https://aegisub.org/docs/latest/ass_tags/).
