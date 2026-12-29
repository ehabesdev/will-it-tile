<div align="center">

# Will It Tile?

### Bir şekil çiz. Kopyaları zemini boşluksuz kaplar mı?

[![Site](https://github.com/ehabesdev/will-it-tile/actions/workflows/site.yml/badge.svg)](https://github.com/ehabesdev/will-it-tile/actions/workflows/site.yml)
[![Sürüm](https://img.shields.io/github/v/release/ehabesdev/will-it-tile?color=2144a2&label=s%C3%BCr%C3%BCm)](https://github.com/ehabesdev/will-it-tile/releases/latest)
[![Lisans: MIT](https://img.shields.io/badge/lisans-MIT-27928f)](LICENSE)
[![Görüntülenme](https://hits.sh/github.com/ehabesdev/will-it-tile.svg?label=g%C3%B6r%C3%BCnt%C3%BClenme&color=6c4577)](https://hits.sh/github.com/ehabesdev/will-it-tile/)

**[Siteyi aç](https://ehabesdev.github.io/will-it-tile/)** · [İndir](https://github.com/ehabesdev/will-it-tile/releases/latest) · [English](README.md)

<a href="https://ehabesdev.github.io/will-it-tile/"><img src="docs/demo.tr.gif" width="900" alt="Bir şekil altıgen altıgen çiziliyor. Cevap evet iken yedinci altıgenle hayıra dönüyor. Sonra şeklin çevresine kopyalarından halkalar diziliyor ve dördüncü halkada bir yer açıkta kalıyor."></a>

</div>

Birkaç kare, altıgen ya da üçgen boya. Site, şeklinin kopyalarının sonsuz bir zemini kaplayıp kaplamadığını söyler ve
nedenini çizer. Kopyaları döndürmek de ters çevirmek de serbesttir. (*Will it tile?*, "zemini kaplar mı?" demek.)

## İki cevap, iki resim

| Evet, kaplar | Hayır, kaplamaz |
| :---: | :---: |
| <img src="docs/yes.gif" width="390" alt="Ördek biçimli iki karo bir desen oluşturuyor; desen tekrar ederek bütün zemini kaplıyor."> | <img src="docs/no.tr.gif" width="390" alt="Denizatı biçimli karonun çevresine dört halka diziliyor, beşinci halkada açık yerler kalıyor."> |
| Küçük bir desen her yöne tekrar eder.<br>Yan yana koydukça zemin dolar. | Kopyalar şeklin çevresine halka halka dizilir.<br>Bu şekilde beşinci halka kapanmıyor. |

Tamamlanan halka sayısına şeklin **Heesch sayısı** denir. Bilinen en büyüğü 6. Acaba 7 halkaya ulaşıp yine de zemini
kaplamayan bir şekil var mı? Kimse bilmiyor.

## Birini dene

Bir şekle tıkla, sitede açılsın. Sonra bir hücre ekle ya da sil; tek bir hücre cevabı değiştirebilir.

<table>
<tr>
<td align="center"><a href="https://ehabesdev.github.io/will-it-tile/#s=l.v.e.e.v"><img src="docs/shapes/castle.png" width="112" alt="Kale"><br>Kale</a><br><sub>2 karoluk desen</sub></td>
<td align="center"><a href="https://ehabesdev.github.io/will-it-tile/#s=1.7.4.6.2.2"><img src="docs/shapes/snake.png" width="112" alt="Yılan"><br>Yılan</a><br><sub>8 karoluk desen</sub></td>
<td align="center"><a href="https://ehabesdev.github.io/will-it-tile/#t=r1.v.c"><img src="docs/shapes/camel.png" width="112" alt="Deve"><br>Deve</a><br><sub>12 karoluk desen</sub></td>
<td align="center"><a href="https://ehabesdev.github.io/will-it-tile/#s=m1.v3.v3.u1.s.8"><img src="docs/shapes/heart.png" width="112" alt="Kalp"><br>Kalp</a><br><sub>1 halka</sub></td>
<td align="center"><a href="https://ehabesdev.github.io/will-it-tile/#h=s.i.1"><img src="docs/shapes/caterpillar.png" width="112" alt="Tırtıl"><br>Tırtıl</a><br><sub>2 halka</sub></td>
<td align="center"><a href="https://ehabesdev.github.io/will-it-tile/#t=07.s1.m"><img src="docs/shapes/dinosaur.png" width="112" alt="Dinozor"><br>Dinozor</a><br><sub>3 halka</sub></td>
</tr>
</table>

## Neler sunuyor

- **Gizli kalır.** Bütün hesap tarayıcında yapılır. Çizdiğin şekil hiçbir yere gönderilmez.
- **İnternetsiz çalışır.** Site tek bir HTML dosyasıdır. [İndirip](https://github.com/ehabesdev/will-it-tile/releases/latest) çift tıklaman yeter.
- **Paylaşması kolaydır.** Resmi PNG ya da SVG olarak indir ya da çizimini açan bağlantıyı kopyala.
- **Herkese uyar.** Türkçe ve İngilizce, telefon ve bilgisayar, açık ve koyu görünüm, fare, dokunma ya da klavye.

## Nasıl karar veriyor

```mermaid
flowchart TB
    shape(["Senin şeklin"]) --> pattern{{"Birkaç kopyadan tekrar eden bir desen oluyor mu?"}}
    pattern -- "evet" --> tiles(["EVET<br>kanıtı desenin kendisi"])
    pattern -- "bulunamadı" --> ring{{"Bir tam halka daha diziliyor mu?"}}
    ring -- "evet, daha büyük<br>desenlere geç" --> pattern
    ring -- "hayır" --> finite(["HAYIR<br>tam halkalar sayılır"])
```

İki arama sırayla ilerler. Tekrar eden bir desen bulunursa cevap *evet*tir. Zemini kaplayan bir şeklin çevresine istenen
sayıda halka dizilebilir; bu yüzden tamamlanamayan ilk halka *hayır* demektir.

Bir halkanın tamamlanamadığını göstermek için motor, soruyu bir mantık problemine çevirir;
[CaDiCaL](https://github.com/arminbiere/cadical) adlı çözücü de bütün dizilişleri eler.

## "Hayır" cevabına güvenebilir miyim?

*Evet* cevabı kendini kanıtlar: desen ekranda durur. *Hayır* ise hiçbir dizilişin işe yaramadığını söyler; bu yüzden sınandı.
Aşağıdaki boyutlarda deliksiz bütün şekiller hesaplandı ve Craig S. Kaplan'ın yayımladığı sonuçlarla karşılaştırıldı:

| Boyut | Hesaplanan şekil | Kaplan'ın listelerinde | Uyuşmayan |
| --- | ---: | ---: | ---: |
| 10 kareye, 8 altıgene ve 12 üçgene kadar | 13.217 | 3.943 | **0** |
| 11 kare, 9 altıgen, 13 üçgen | 31.384 | 355 | **0** |

Ayrıca biten her desen ve her halka, cevap ekrana gelmeden önce ayrı bir geometri denetiminden bir kez daha geçer. Geriye
yalnızca CaDiCaL'e duyulan güven kalır.

<details>
<summary>Karşılaştırmanın ayrıntıları</summary>
<br>

İlk satırın listelerinde zemini kaplamayan bütün şekiller var. İkinci satır için Kaplan yalnızca en dayanıklılarını, bir de
makalesinde toplamları yayımladı.

O toplamlardan biri tutmuyor. 13 üçgenlik şekillerden 4.380 tanesinin çevresine burada tek bir tam halka bile dizilemiyor;
makalede bu sayı 4.360. Makalenin o satırındaki sayılar 6.270 ediyor, oysa aynı satırda toplam 6.290 yazıyor. Buradaki
sayıların toplamı da 6.290.

Karşılaştırmayı yinelemek için:

```sh
node scripts/fetch-kaplan.ts     # listeleri data/ klasörüne indirir
npm run verify                   # ilk satır
npm run verify -- --wide         # ikinci satır
npm run verify -- --wide 2       # aynısı, bilgisayarı yormadan: aynı anda iki iş
```

</details>

## Mimari

TypeScript ile, hazır bir arayüz kütüphanesi kullanılmadan yazıldı. Çalışırken tek bir dış bağımlılığı var (çözücü); derleme
her şeyi tek dosyaya toplar.

```mermaid
flowchart TB
    subgraph page["Sayfa (src/ui)"]
        direction LR
        board["Çizim tahtası"] --> state["Durum ve sözler"] --> floor["Zemin resmi"]
    end
    subgraph worker["Web Worker (src/worker.ts)"]
        direction LR
        solver["CaDiCaL<br>(WebAssembly)"] <--> engine["Motor (src/engine)<br>desenler ve halkalar"] --> check["Geometri denetimi"]
    end
    page -- "hücreler" --> worker
    worker -- "cevap" --> page
```

| Klasör | Ne yapar |
| --- | --- |
| `src/engine/` | Izgaralar, desen arama, halka arama ve denetimler. Sayfadan haberi yoktur. |
| `src/ui/` | Çizim tahtası, zemin resmi, iki dildeki sözler |
| `src/worker.ts` | Sayfa donmasın diye motoru arka planda çalıştırır |
| `scripts/` | Derleme, hazır şekillerin kayıtlı sonuçları, büyük karşılaştırma |
| `test/` | Motorun, kayıtlı sonuçların ve sayfa mantığının testleri |

Her gönderimde [GitHub Actions](.github/workflows/site.yml) tipleri denetler, testleri çalıştırır ve siteyi derler. Site ancak
hepsi başarılı olursa yayımlanır.

## Geliştirmek

[Node.js](https://nodejs.org) 22.18 ya da üstü gerekir.

```sh
git clone https://github.com/ehabesdev/will-it-tile.git
cd will-it-tile
npm install
npm test             # hızlı testler
npm run build        # dist/index.html dosyasını üretir; tarayıcıda aç
```

Motoru ya da hazır şekilleri değiştirirsen kayıtlı sonuçları `npm run known` ile yenile.

## Sınırları

- Hesap iki dakikada bitmezse durur. İstersen yirmi dakikaya kadar süren yeni bir deneme başlatabilirsin.
- En çok 24 karoluk desenler ve 6 halka denenir. Bu yetmezse site karar veremediğini söyler.

## Kaynaklar

- Craig S. Kaplan, *Heesch Numbers of Unmarked Polyforms* ([makale](https://arxiv.org/abs/2105.09438),
  [veriler](https://cs.uwaterloo.ca/~csk/heesch/)): soruyu mantık çözücüyle çözme fikri, karşılaştırma listeleri ve çok halkalı
  hazır şekiller
- [CaDiCaL](https://github.com/arminbiere/cadical) ve [cadical-wasm](https://github.com/dgreensp/cadical-wasm) (MIT)
- Yazı tipi: [Proza Libre](https://github.com/jasperdewaard/Proza-Libre) (OFL)

## Lisans

[MIT](LICENSE) © 2026 ehabesdev
