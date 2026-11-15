# Metinle Eşleştir — kısmi konuşma desteği

## Neden değişti?

Eski yol metnin tamamını bütün ses üzerinde stable-ts ile zorlayıp sonra global %60 doğrulama ve %40 ek konuşma eşikleri uyguluyordu. Röportaj/maç konuşmaları veya tek eksik zaman bütün sonucu reddediyordu. Mevcut faster-whisper modelinin zamanlı kelimeleri önce sıralı bölge/çapa bulmak için kullanılır. ASR’nin atladığı kelimeler artık nihai sınır değildir: kısa bölgeler orijinal metinle stable-ts üzerinden hedefli forced alignment işlemine girer. Aynı model kullanılır; yeni model veya bulut yoktur. Projenin mevcut `requirements-alignment.txt` dosyasındaki stable-ts 2.19.1 gerekir; bu geliştirmede paket kurulmadı.

## Eşleştirme kuralları

- Kaynak metin ve her kelimenin orijinal yazımı raporda/projede saklanır. Türkçe harf ve aksan sadeleştirmesi yalnız karşılaştırma anahtarındadır. `Ronaldo` + `'nun` gibi ASR parçaları tam kelime sınırlarıyla eşleşir; `da` → `idmanda` kabul edilmez.
- Kesin sıralı eşleşmeler bölgeyi belirler. Aralardaki en az 5 harfli yakın yazımlarda aynı ilk harf ve >=0.8 benzerlik aranır. Bu olasılık değil, metinsel benzerliktir.
- Bir bölge en az iki ardışık kaynak kelime, en az bir tam eşleşme, toplam en az 8 karakter ve bilgi taşıyan bir kelime gerektirir. Arada en fazla bir ASR kelimesi, en fazla 1.2 saniye boşluk bulunabilir. Tek başına ortak `bir`, `ve`, `gol` gibi sözler ilişkisiz metni başarılı yapmaz.
- Güvenilir ASR çapalarının zamanları korunur. Eksik kelimeler için aşağıdaki akustik kurtarma uygulanır. Güvenilir biçimde kurtarılamayan zamanlar `null` kalır; eşit süreye dağıtılmaz. Atlanan kaynak kelimelerin iki yanı tek altyazı bloğuna birleştirilmez.
- Global oran artık ret eşiği değildir. Röportaj ve diğer konuşmalar atlanır. En az bir güvenilir bölge varsa `needs_review`; hiç yoksa `failed`. Orijinal metin raporda tamamen korunur.
- Sıralama, pozitif süre ve video sınırları denetlenir. En fazla 20 ms sınır düzeltmesi yapılabilir; 2.5 saniyeden uzun şüpheli tek kelime dışarıda bırakılır. 40 ms altı süre uyarı verir.

Bu yaklaşım sesin sözcük düzeyindeki zamanlarını ASR'den alır; tanınmayan özel ismi zorlayarak zamanlayamaz. Gürültü, tekrarlar ve çok kısa metinler güvenilir eşleşme sayısını düşürebilir. Otomatik kararlar doğruluk garantisi/kalibre güven skoru değildir. Metin dışı konuşmadaki tesadüfen aynı ifadeler de dinlenerek kontrol edilmelidir; konuşmacı kimliği tanınmaz.

## Orijinal metinle hedefli forced alignment

`engine/forced_recovery.py` en az iki güvenilir çevre kelimesinin belirlediği, en fazla 12 saniyelik bölgelerde `stable_whisper.alignment.align_words` çağırır. Girdisi ASR metni değil, kaynak metnin tam ilgili parçasıdır. En fazla altı ardışık belirsiz kelime ve 64 bölge denenir. Uzun boşluklar veya yoğun metin dışı konuşma içeren aralıklar zorlanmaz. Sınırdaki kelimeler için sınırlı ses bağlamı eklenir.

Seçim gerekçesi: [stable-ts align_words](https://github.com/jianfch/stable-ts/blob/main/stable_whisper/alignment.py) mevcut CPU/int8 faster-whisper modelini ve Türkçe tokenizer'ını kullanabiliyor. [WhisperX Türkçe hizalaması](https://github.com/m-bain/whisperX/blob/main/whisperx/alignment.py) ayrı wav2vec2 modeli gerektiriyor. Mevcut uyumluluk ve ek model/bellek maliyeti nedeniyle stable-ts seçildi; farklı motorlar arasında genel doğruluk üstünlüğü iddia edilmiyor.

Aday, hafif farklı ses sınırlarıyla iki kez hizalanır. Kaynak karakter/token bütünlüğü, pozitif süre (40 ms–1.8 sn), komşu zamanları tüketmeme, çapalarla zaman uyumu, iki denemede <=120 ms fark ve her ikisinde >=0.35 model olasılığı aranır. Ses enerjisi ve paketli yerel VAD ile aday aralıkta konuşma kontrol edilir. Bu eşikler kalibre edilmiş doğruluk garantisi değildir. Aynı modelle iki deneme bağımsız bir doğrulayıcı sayılmaz; hata olasılığı sıfır değildir.

Kabul edilen kelime `forced_recovered` inceleme uyarısı alır. Mevcut güvenilir kelimelerin başlangıç/bitişleri değiştirilmez. Başarısız adaylar `forced_uncertain` olarak gösterilir. Model/kütüphane hatasında da mevcut geçerli altyazılar korunur. Hiç aday yoksa Torch/stable-ts yüklenmez. Gerektiğinde yalnız küçük ses kopyaları ve aynı Whisper nesnesi kullanılır; ikinci Whisper modeli veya bütün video kareleri tutulmaz. Torch iş parçacığı sayısı bu tek işlem worker'ında 2 ile sınırlandırılır.

## Güncel gerçek test sonuçları

- Yerel gerçek futbol videosu: 77 kaynak kelimede ASR tabanlı 47 → hedefli kurtarmayla 50 zamanlı kelime; geri kalanlar incelemede. Elle etiketlenmiş kelime doğruluğu ölçümü değildir.
- Türkçe futbol metni/Tolga sesinde 23 kelime: 0.75× hızda 18 → 20, 1× hızda 21 → 23, 1.35× hızda 19 → 23.
- Aynı gerçek TTS sesini değiştirmeden ASR çıktısından beş kelime çıkarılan deneyde bölge elemesiyle 11'e düşen zamanlı kelime sayısı 21'e yükseldi. Kaynak yazım ve güvenilir çapaların zamanları korundu.
- Metne eklenen fakat söylenmeyen `muhteşem` zamanlanmadı. Ortadaki konuşmanın metinden çıkarılması, yanlış metin ve sessizlik testleri geçti; SRT/ASS/MP4 export denendi.
- Eksik-ASR testinin yalnız kurtarma aşaması: 2.006 saniye duvar zamanı, 3.984 saniye CPU zamanı. Windows worker çalışma belleği 243.8 → 462.5 MiB; işlem tepe belleği 462.5 MiB. Başlangıç/bitiş örnekleri toplam uygulama/WebView belleği değildir. Torch yüklemesi dahil ek maliyet vardır; worker iş sonunda kapanır.

Tekrarlama: `.venv\Scripts\python.exe scripts/test-forced-recovery-real.py` (önce aşağıdaki gerçek ses fixture'ları). Sonuç `test-output/alignment/forced-recovery-report.json`. 48 Python ve 34 Node testi, React build ve gerçek ses entegrasyonu doğrulandı. Production EXE/MSI oluşturulmadı.

## Kullanım ve bildirimler

Yalnız kendi seslendirme metninizi yapıştırın veya UTF-8/UTF-16 TXT yükleyin. Eşleşen bloklar editöre gelir. Tek bir özet uyarı görünür; zamanlanamayan kelimeler mevcut küçük eşleştirme ayrıntısında, ilgili zamanlı kelime uyarıları blok yanında listelenir. Başarısız deneme mevcut altyazıları değiştirmez. Uyarılı geçerli sonuçlar doğrudan dışa aktarılabilir.

Zaman denetimi ciddi bozuk blokları projede düzenlenebilir tutar. Export'ta bu bloklar sessizce atılmaz: kullanıcı açıkça yalnız geçerli blokları seçebilir. Seçmezse export durur. Doğrudan backend çağrısı geçersiz blokları numarasıyla reddeder. Otomatik tanıma da artık eksik kelime zamanlarını tahmin ederek doldurmaz. Editörde zaten bulunan **yaklaşık zamanları onayla** işlemi kullanıcı seçimine bağlı kalır ve yaklaşık işaretini korur.

Tüm işlem yereldir; mevcut Tiny/Base/Small modelleri `local_files_only=True` ile açılır, offline modu etkinleştirilir. faster-whisper'ın paketli VAD modeli kullanılır. 30 dakika video, 30.000 karakter/3.000 kelime sınırları korunur.

## Doğrulama

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
npm run test:ui
npm run build
# Mevcut Microsoft Tolga ve indirilmiş Base modeliyle:
pwsh -NoProfile -File scripts/make-alignment-samples.ps1
.\.venv\Scripts\python.exe scripts/test-alignment-real.py
```

Sentetik gerçek ses testi 0.75×/1×/1.35× hız, cümleler arası sessizlik, ortadaki konuşmanın metne dahil edilmemesi, tamamen farklı metin ve sessizliği içerir. Sözcük merkezleri bilinen cümle sınırlarında ±350 ms ile denetlenir; bu elle etiketlenmiş maç kaydında kelime doğruluk ölçümü değildir. Gerçek yerel projede ayrıca 77 kelimenin 47'si, 20 blok ve 32 metin dışı ASR kelimesi ile `needs_review` sonucu alındı. Kaynak dosyalar değiştirilmedi; özel içerik Git'e eklenmedi.
