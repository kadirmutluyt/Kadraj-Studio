# Metinle Eşleştir — kısmi konuşma desteği

## Neden değişti?

Eski yol metnin tamamını bütün ses üzerinde stable-ts ile zorlayıp sonra global %60 doğrulama ve %40 ek konuşma eşikleri uyguluyordu. Röportaj/maç konuşmaları veya tek eksik zaman bütün sonucu reddediyordu. Artık mevcut faster-whisper modelinin zamanlı kelimeleri üzerinde sıralı, bölgesel eşleştirme kullanılır. Yeni model, bulut veya bağımlılık yoktur; stable-ts kurulumu bu yol için gerekli değildir. Mevcut kurulu paketler kaldırılmaz.

## Eşleştirme kuralları

- Kaynak metin ve her kelimenin orijinal yazımı raporda/projede saklanır. Türkçe harf ve aksan sadeleştirmesi yalnız karşılaştırma anahtarındadır. `Ronaldo` + `'nun` gibi ASR parçaları tam kelime sınırlarıyla eşleşir; `da` → `idmanda` kabul edilmez.
- Kesin sıralı eşleşmeler bölgeyi belirler. Aralardaki en az 5 harfli yakın yazımlarda aynı ilk harf ve >=0.8 benzerlik aranır. Bu olasılık değil, metinsel benzerliktir.
- Bir bölge en az iki ardışık kaynak kelime, en az bir tam eşleşme, toplam en az 8 karakter ve bilgi taşıyan bir kelime gerektirir. Arada en fazla bir ASR kelimesi, en fazla 1.2 saniye boşluk bulunabilir. Tek başına ortak `bir`, `ve`, `gol` gibi sözler ilişkisiz metni başarılı yapmaz.
- Yalnız bu bölgelerdeki gerçek ASR başlangıç/bitişleri kullanılır. Eşleşmeyen veya geçersiz zamanlı kelimeler `null` kalır; eşit süreye dağıtılmaz. Atlanan kaynak kelimelerin iki yanı tek altyazı bloğuna birleştirilmez.
- Global oran artık ret eşiği değildir. Röportaj ve diğer konuşmalar atlanır. En az bir güvenilir bölge varsa `needs_review`; hiç yoksa `failed`. Orijinal metin raporda tamamen korunur.
- Sıralama, pozitif süre ve video sınırları denetlenir. En fazla 20 ms sınır düzeltmesi yapılabilir; 2.5 saniyeden uzun şüpheli tek kelime dışarıda bırakılır. 40 ms altı süre uyarı verir.

Bu yaklaşım sesin sözcük düzeyindeki zamanlarını ASR'den alır; tanınmayan özel ismi zorlayarak zamanlayamaz. Gürültü, tekrarlar ve çok kısa metinler güvenilir eşleşme sayısını düşürebilir. Otomatik kararlar doğruluk garantisi/kalibre güven skoru değildir. Metin dışı konuşmadaki tesadüfen aynı ifadeler de dinlenerek kontrol edilmelidir; konuşmacı kimliği tanınmaz.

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
