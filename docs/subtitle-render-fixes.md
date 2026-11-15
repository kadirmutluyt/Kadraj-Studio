# Altyazı render düzeltmesi — 2026-11-15

## Boşluk probleminin kökü

Önizleme Canvas/CSS font boyutunu EM biriminde ölçerken, ASS `\\fs` değeri libass tarafından fontun Windows ascent+descent yüksekliğine göre ölçekleniyordu. Kelime başlangıçları Canvas ölçüsündeydi, fakat MP4'te harfler daha küçük kalıyordu. Bu yüzden animasyon kapalıyken de kelime araları büyüyordu. Global kare ortalaması testi bu sorunu tek başına yeterince yakalamıyordu.

Windows GDI `GetFontData` ile seçilen fontun `head.unitsPerEm`, `OS/2.usWinAscent` ve `usWinDescent` değerleri okunuyor. ASS boyutu `CSS boyutu × (ascent+descent)/EM` olarak çevriliyor. Canvas'ın ölçtüğü alphabetic baseline da payload'a eklenerek dikey konum eşleniyor. Font metrikleri sınırlı önbellekte tutulur; her karede veya her kelimede yeniden okunmaz. Kaynak: [libass font ölçümü](https://github.com/libass/libass/blob/master/libass/ass_font.c).

Normal/çoklu/Unicode boşluklar her iki yerleşim yolunda tek kelime ayırıcı olarak kullanılır. Kaynak metin ve SRT içeriği değiştirilmez. Literal `{` ve `}` ASS escape'leriyle korunur. Kullanıcının ters bölüsünden sonra sıfır genişlikli WORD JOINER eklenerek `\\N` gibi metinlerin komuta dönüşmesi engellenir; önceki tam genişlikli noktalama dönüşümü kaldırıldı. [libass karakter ayrıştırıcısı](https://github.com/libass/libass/blob/master/libass/ass_parse.c).

Word Highlight kelime zamanları sayı/sonluluk/pozitif süre/sıra/blok sınırı açısından ayrıca doğrulanır; geçersiz zamana 1 ms hareket uydurulmaz. Sorunlu blok ve kelime numarası hata mesajında verilir.

## Ölçülen sonuçlar

- Headless Windows Edge Canvas ile gerçek H.264/libass MP4 arasında 20 kare karşılaştırması geçti: dört animasyon, animasyonsuz metin, italik/çok satır/font değişimi, çoklu/Unicode boşluk ve literal ASS karakterleri.
- 270×480 test görüntüsünde kelime aralığı farkı normal/Word Highlight/literal örneklerinde 1 piksel, harf aralığı 2 px örneğinde en fazla 2 piksel. Test artık yalnız tüm kare MAE değil, kelimelerin mürekkep sınırları arasındaki boşlukları da ölçer.
- Genel sınır farkı standart örneklerde 1, italik Times New Roman örneğinde 3 piksel; en yüksek RGB MAE 0.947/255. Rasterizasyon hâlâ birebir aynı değildir; 1080p'de farklar orantılı büyüyebilir. Tüm Windows fontları ve native WebView2 arayüz etkileşimleri elle test edilmiş değildir.
- Aynı 3 sn/30FPS performans örneğinde son kod: altyazısız 1.670 sn, düz altyazı 1.778 sn, Vignette'li 3.190 sn. Düz altyazı için önceki ölçüm 1.724 sn; bu küçük tek-koşum farkından regresyon sonucu çıkarılmaz. Ek FFmpeg render veya hardware encoder eklenmedi.
- React build, 34 Node ve 42 Python regresyon testi; ayrıca gerçek ses hız/kısmi metin/yanlış metin/sessizlik ve SRT/ASS/MP4 entegrasyonu doğrulandı.

Tekrarlama: `python -m unittest discover -s tests -q`, `npm run test:ui`, `npm run build`; Vite 1438 üzerinde çalışırken `node scripts/test-gpu-preview.mjs subtitle-render`. Windows GDI, kurulu fontlar ve FFmpeg/libass gerekir. Sonuçlar `test-output/subtitle-render/latest-report.json`; kullanıcı içeriği Git'e eklenmez.
