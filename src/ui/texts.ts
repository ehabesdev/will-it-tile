/** All the words on the screen. The keys of `page` are used by the data-t and data-label attributes in index.html. */
import type { GridName } from '../engine/grid.ts';

export type Lang = 'tr' | 'en';

const TR_CELLS: Record<GridName, string> = { omino: 'kareler', hex: 'altıgenler', iamond: 'üçgenler' };
const EN_CELLS: Record<GridName, string> = { omino: 'squares', hex: 'hexagons', iamond: 'triangles' };
const capital = (s: string): string => s[0].toLocaleUpperCase('tr') + s.slice(1);
const rings = (n: number): string => `${n}\u00a0${n === 1 ? 'ring' : 'rings'}`;
/** "A 7-tile" but "an 8-tile". */
const article = (n: number): string => (/^(8|1[18]$)/.test(`${n}`) ? 'An' : 'A');

const tr = {
  page: {
    title: 'Will It Tile?',
    description: 'Bir şekil çiz: kopyaları zemini hiç boşluk bırakmadan kaplar mı, hemen gör.',
    question: 'Bir şekil çiz. Kopyaları zemini boşluksuz kaplar mı?',
    language: 'Dil',
    tool: 'Çizim ve cevap',
    grid: 'Tahta neyden oluşsun?',
    omino: 'Kare', hex: 'Altıgen', iamond: 'Üçgen',
    board: 'Çizim tahtası. Ok tuşlarıyla gez, boşluk tuşuyla boya ya da sil.',
    edit: 'Çizim araçları',
    undo: 'Geri al', redo: 'Yinele', rotate: 'Döndür', flip: 'Ters çevir', clear: 'Temizle', random: 'Rastgele',
    why: 'Nereden belli?',
    bare: 'Kopyalar buraya dizilecek.',
    zoom: 'Zemini büyüt ya da küçült', out: 'Uzaklaştır', in: 'Yakınlaştır', fit: 'Sığdır',
    png: 'Resmi indir', svg: 'SVG', svgLong: 'Resmi SVG olarak indir', link: 'Bağlantıyı kopyala',
    examples: 'Hazır şekiller',
    covers: 'Zemini kaplayan hazır şekiller',
    fails: 'Kaplamayan hazır şekiller',
    about: 'Merak edenler için',

    coverHead: 'Zemini kaplamak ne demek?',
    cover1: 'Kopyaları yan yana dizersin. Döndürmek de ters çevirmek de serbest; yeter ki arada boşluk kalmasın ve kopyalar üst üste binmesin.',
    cover2: 'Sonsuz bir zemini çizmek gerekmez: yan yana konunca tekrar eden küçük bir desen bulmak yeter. Matematikçiler böyle bir şekil için “düzlemi döşer” der.',
    ringHead: 'Halka ne demek?',
    ring1: 'Şeklin çevresini, hiçbir kenarda ve köşede boşluk bırakmadan kendi kopyalarıyla sararsan bir halka olur. Onun çevresini de sararsan iki halka.',
    ring2: 'Zemini kaplamayan her şekil bir yerde takılır. O zamana kadar tamamlanan halka sayısına, Alman matematikçi Heinrich Heesch’ten ötürü Heesch sayısı denir.',
    recordHead: 'Rekor 6 halka',
    record1: 'Zemini kaplamayan şekillerin çoğu daha ilk iki halkada takılır. Bilinen en dayanıklısının çevresine 6 halka dizilebiliyor; onu 2020’de Bojan Bašić buldu. 7 halkaya ulaşıp yine de zemini kaplamayan bir şekil var mı? Kimse bilmiyor.',
    record2: 'Burada çizdiğin türden şekillerde çıta daha alçak. Craig S. Kaplan 19 kareye, 17 altıgene ve 24 üçgene kadar bütün şekilleri bilgisayarla sınadı: zemini kaplamayan 4 milyardan fazla şeklin en dayanıklısı 4 halkada kalıyor.',
    sureHead: 'Site nereden biliyor?',
    sure1: '“Evet” derken kanıt resmin kendisidir: tekrar eden deseni yan yana koydukça zemin dolar.',
    sure2: '“Hayır” demek daha zordur, çünkü hiçbir dizilişin işe yaramadığını göstermek gerekir. Site bunu tahmin etmez, bütün olasılıkları eler.',

    privacy: 'Bütün hesap senin tarayıcında yapılır; çizdiğin şekil hiçbir yere gönderilmez. En çok halkaya ulaşan hazır şekiller Craig S. Kaplan’ın listesinden.',
    source: 'Kaynak kodu',
  },
  hint: (g: GridName) => `${capital(TR_CELLS[g])}i boya ya da sil, cevap yenilenir.`,
  cursor: (row: number, column: number, painted: boolean) => `${row}. satır, ${column}. sütun, ${painted ? 'boyalı' : 'boş'}`,

  empty: (g: GridName) => ({ title: 'Önce bir şekil çiz.', reason: `Boyadığın ${TR_CELLS[g]} birleşip tek bir karo olur. Kopyaları zemini kaplar mı, cevabı burada okursun.` }),
  apart: (g: GridName, touching: boolean) => ({
    title: 'Parçalar ayrı.',
    reason: touching
      ? `Köşeden değmek yetmez, ${TR_CELLS[g]} kenar kenara durmalı. Köşedeki boşluğu da boyarsan cevap gelir.`
      : `Şekil tek parça olmalı. Aradaki ${TR_CELLS[g]}i de boyarsan cevap gelir.`,
  }),
  yes: {
    title: 'Evet, kaplar.',
    reason: (copies: number) => `Kopyalarını yan yana dizersen zemin ne kadar büyük olursa olsun boşluk kalmaz. ${copies === 1 ? 'Karoyu döndürmek bile gerekmez.' : `${copies}\u00a0karoluk bir desen her yöne tekrar eder.`}`,
  },
  no: {
    title: 'Hayır, kaplamaz.',
    open: (rings: number) => (rings
      ? `Çevresine kendi kopyalarından en çok ${rings}\u00a0tam halka dizilebiliyor. ${rings + 1}.\u00a0halkada hep bir yer açıkta kalıyor.`
      : 'Çevresine tek bir tam halka bile dizilemiyor. En iyi dizilişte bile bir yer açıkta kalıyor.'),
    loose: (rings: number) => (rings
      ? `Çevresine kendi kopyalarından en çok ${rings}\u00a0tam halka dizilebiliyor. ${rings + 1}.\u00a0halka ancak içinde boşluk bırakınca kapanıyor.`
      : 'Çevresine tek bir tam halka bile dizilemiyor. İlk halka ancak içinde boşluk bırakınca kapanıyor.'),
    hole: (n: number) => (n === 1
      ? 'İçinde bir delik var. O deliğe hiçbir kopya sığmaz, orası hep boş kalır.'
      : `İçinde ${n}\u00a0delik var. Bu deliklere hiçbir kopya sığmaz, oraları hep boş kalır.`),
  },
  working: {
    title: 'Hesaplanıyor',
    ring: (done: number) => (done ? `${done}\u00a0halka tamam, şimdi ${done + 1}.\u00a0halka deneniyor.` : 'Çevresine bir halka dizmenin yolu aranıyor.'),
    tiling: (done: number, copies: number) => `${done ? `${done}\u00a0halka tamam, şimdi ` : ''}${copies}\u00a0karoluk tekrar eden desenler deneniyor.`,
    /** More rings are known to be impossible, but a tiling has not been ruled out yet. */
    last: (done: number) => `${done ? `Çevresine en çok ${done}\u00a0tam halka dizilebiliyor.` : 'Çevresine tek bir tam halka bile dizilemiyor.'} Zemini yine de kaplayabilir mi, ona bakılıyor.`,
    stop: 'Durdur',
    elapsed: (s: number) => (s < 60 ? `${s} saniye geçti` : `${Math.floor(s / 60)} dk ${s % 60} sn geçti`),
  },
  open: {
    stopped: 'Yarım kaldı.',
    late: 'Karar verilemedi.',
    /** `minutes`: the time that ran out; 0 if the computation was stopped. */
    reason: (done: number, minutes: number) => `${minutes ? `${minutes}\u00a0dakikada sonuç çıkmadı. ` : ''}${done ? `Çevresine en az ${done}\u00a0halka diziliyor, ama zemini` : 'Zemini'} kaplayıp kaplamadığı belli değil.`,
    rare: (done: number) => `Çok ender bir şekil: ${done ? `çevresine en az ${done}\u00a0halka diziliyor, ama tekrar eden bir desen de` : 'tekrar eden bir desen'} bulunamadı.`,
    more: 'Daha uzun dene', again: 'Yeniden başlat',
  },
  error: { title: 'Bir şeyler ters gitti.', reason: 'Bu şekil hesaplanamadı. Sayfayı yenileyip yeniden deneyebilirsin.' },

  /** The steps above the floor. */
  steps: {
    label: 'Zeminde ne gösterilsin?',
    shape: 'Senin şeklin', pattern: (n: number) => `${n} karoluk desen`, floor: 'Bütün zemin',
    /** On phones. */
    brief: { shape: 'Şekil', pattern: 'Desen', floor: 'Zemin' },
    ring: (n: number) => `${n}. halka`,
    open: (n: number) => `${n}. halka olmuyor`, loose: (n: number) => `${n}. halka boşluklu`, trying: (n: number) => `${n}. halka deneniyor`, seeking: 'Desen aranıyor', last: 'Son kontrol sürüyor',
  },
  poses: { 'as-drawn': 'Çizdiğin gibi', half: 'Yarım tur dönmüş', turned: 'Döndürülmüş', flipped: 'Ters çevrilmiş' },
  /** The labels next to the red places in the picture. */
  tags: { open: 'burası açıkta kalıyor', loose: 'burada boşluk kalıyor', hole: 'bu delik hep boş kalır' },
  floor: (shown: string) => (shown ? `Zemindeki resim: ${shown}` : 'Zemin boş'),
  names: {
    duck: 'Ördek', castle: 'Kale', square9: 'Yılan', triangle12: 'Deve', arrow: 'Ok', heart: 'Kalp',
    hex6: 'Tırtıl', hex7: 'Kertenkele', triangle10: 'Dinozor', hex11: 'Denizatı',
  } as Record<string, string>,
  result: { pattern: (n: number) => `${n} karoluk desen`, rings: (n: number) => (n ? `${n} halka` : 'hiç halka yok') },
  copied: 'Kopyalandı',

  figures: {
    gap: 'Arada boşluk kaldı, olmaz.', overlap: 'Üst üste bindi, olmaz.', fits: 'Tam oturdu, olur.',
    slide: '2 karoluk desen döndürülmeden yan yana konuyor. İki yöne sürdürünce bütün zemin dolar. Karonun üstündeki nokta, kopyanın ne yana döndüğünü gösterir.',
    slideAlt: 'İki ördekten oluşan desen ve iki yöne kaydırılmış kopyaları',
    growing: (n: number) => (n ? `${n} halka` : 'Şekil'),
    record: 'Bir şekle basarsan yukarıda açılır.',
    recordYear: 'rekor, 2020', nobody: 'bilen yok', here: 'senin şeklin',
    pairsText: (left: number, right: number) => `Ok şeklini ele al: sapının solundaki iki kareyi doldurmanın ${left} yolu var, sağındakileri doldurmanın da ${right}. Resimde ${left * right} eşleşmenin hepsi duruyor ve her birinde kopyalar üst üste biniyor. Demek ki okun çevresine tek halka bile dizilemez.`,
    solver: 'Büyük şekillerde aynı elemeyi CaDiCaL adlı bir mantık çözücü yapar. Süre yetmezse site karar veremediğini açıkça söyler.',
    pairs: 'Her satırda sapın sol yanı, her sütunda sağ yanı aynı yoldan dolduruluyor. Kırmızı, kopyaların üst üste bindiği yer.',
    pairsAlt: (n: number) => `Ok için ${n} eşleşmenin tamamı; hepsinde kopyalar üst üste biniyor`,
  },
};

export type Texts = typeof tr;

const en: Texts = {
  page: {
    title: 'Will It Tile?',
    description: 'Draw a shape and see at once whether its copies cover a floor without gaps.',
    question: 'Draw a shape. Can its copies cover a floor with no gaps?',
    language: 'Language',
    tool: 'Drawing and answer',
    grid: 'What is the board made of?',
    omino: 'Square', hex: 'Hexagon', iamond: 'Triangle',
    board: 'Drawing board. Move with the arrow keys, paint or erase with the space bar.',
    edit: 'Drawing tools',
    undo: 'Undo', redo: 'Redo', rotate: 'Rotate', flip: 'Flip over', clear: 'Clear', random: 'Random',
    why: 'How do we know?',
    bare: 'Copies will be laid here.',
    zoom: 'Zoom the floor', out: 'Zoom out', in: 'Zoom in', fit: 'Fit',
    png: 'Save picture', svg: 'SVG', svgLong: 'Save the picture as SVG', link: 'Copy link',
    examples: 'Ready-made shapes',
    covers: 'Ready-made shapes that cover the floor',
    fails: 'Ready-made shapes that do not',
    about: 'For the curious',

    coverHead: 'What does covering a floor mean?',
    cover1: 'You lay the copies side by side. You may turn them and flip them over, as long as no gap is left and no copies overlap.',
    cover2: 'There is no need to draw an endless floor: it is enough to find a small pattern that repeats when laid side by side. Mathematicians say such a shape “tiles the plane”.',
    ringHead: 'What is a ring?',
    ring1: 'Surround the shape with its own copies, leaving no gap at any edge or corner, and you have one ring. Surround that as well and you have two.',
    ring2: 'Every shape that does not cover the floor gets stuck somewhere. The number of rings completed by then is called the Heesch number, after the German mathematician Heinrich Heesch.',
    recordHead: 'The record is 6 rings',
    record1: 'Most shapes that do not cover the floor get stuck within the first two rings. The toughest one known reaches 6; Bojan Bašić found it in 2020. Is there a shape that reaches 7 rings and still does not cover the floor? Nobody knows.',
    record2: 'For the kind of shapes you draw here the bar is lower. Craig S. Kaplan tested every shape of up to 19 squares, 17 hexagons and 24 triangles by computer: of more than 4 billion that do not cover the floor, the toughest stop at 4 rings.',
    sureHead: 'How does the site know?',
    sure1: 'When it says “yes”, the picture is the proof: keep laying the repeating pattern side by side and the floor fills up.',
    sure2: 'Saying “no” is harder, because it means that no arrangement at all works. The site does not guess, it rules out every possibility.',

    privacy: 'Everything is computed in your browser; the shape you draw is never sent anywhere. The ready-made shapes with the most rings come from Craig S. Kaplan’s list.',
    source: 'Source code',
  },
  hint: (g) => `Paint or erase ${EN_CELLS[g]} and the answer updates.`,
  cursor: (row, column, painted) => `Row ${row}, column ${column}, ${painted ? 'painted' : 'empty'}`,

  empty: (g) => ({ title: 'Draw a shape first.', reason: `The ${EN_CELLS[g]} you paint join into one tile. The answer will appear here.` }),
  apart: (g, touching) => ({
    title: 'Separate pieces.',
    reason: touching
      ? `Touching at a corner is not enough: the ${EN_CELLS[g]} have to share an edge. Fill the gap at the corner and the answer will appear.`
      : `The shape has to be one piece. Paint the ${EN_CELLS[g]} in between and the answer will appear.`,
  }),
  yes: {
    title: 'Yes, they can.',
    reason: (copies) => `Lay the copies side by side and no gap is left, however big the floor is. ${copies === 1 ? 'The tile does not even have to be turned.' : `${article(copies)} ${copies}-tile pattern repeats in every direction.`}`,
  },
  no: {
    title: 'No, they can’t.',
    open: (n) => (n
      ? `At most ${n}\u00a0full ${n === 1 ? 'ring' : 'rings'} of its own copies ${n === 1 ? 'fits' : 'fit'} around it. In ring\u00a0${n + 1} a spot always stays open.`
      : 'Not even one full ring of copies fits around it. Even the best arrangement leaves a spot open.'),
    loose: (n) => (n
      ? `At most ${n}\u00a0full ${n === 1 ? 'ring' : 'rings'} of its own copies ${n === 1 ? 'fits' : 'fit'} around it. Ring\u00a0${n + 1} only closes with a gap inside it.`
      : 'Not even one full ring of copies fits around it. The first ring only closes with a gap inside it.'),
    hole: (n) => (n === 1
      ? 'It has a hole in it. No copy fits into that hole, so it always stays empty.'
      : `It has ${n}\u00a0holes in it. No copy fits into them, so they always stay empty.`),
  },
  working: {
    title: 'Working it out',
    ring: (done) => (done ? `${rings(done)} done, now trying ring\u00a0${done + 1}.` : 'Looking for a way to lay one ring around it.'),
    tiling: (done, copies) => `${done ? `${rings(done)} done, now trying` : 'Trying'} repeating patterns of ${copies}\u00a0${copies === 1 ? 'tile' : 'tiles'}.`,
    last: (done) => `${done ? `At most ${done}\u00a0full ${done === 1 ? 'ring fits' : 'rings fit'} around it.` : 'Not even one full ring fits around it.'} Checking whether it could still cover the floor.`,
    stop: 'Stop',
    elapsed: (s) => (s < 60 ? `${s} ${s === 1 ? 'second' : 'seconds'} so far` : `${Math.floor(s / 60)} min ${s % 60} s so far`),
  },
  open: {
    stopped: 'Left unfinished.',
    late: 'No decision.',
    reason: (done, minutes) => `${minutes ? `No result in ${minutes}\u00a0minutes. ` : ''}${done ? `At least ${rings(done)} ${done === 1 ? 'fits' : 'fit'} around it, but whether` : 'Whether'} it covers the floor is still open.`,
    rare: (done) => `A very rare shape: ${done ? `at least ${rings(done)} ${done === 1 ? 'fits' : 'fit'} around it, yet ` : ''}no repeating pattern was found.`,
    more: 'Try longer', again: 'Start again',
  },
  error: { title: 'Something went wrong.', reason: 'This shape could not be worked out. Try reloading the page.' },

  steps: {
    label: 'What should the floor show?',
    shape: 'Your shape', pattern: (n) => `${n}-tile pattern`, floor: 'Whole floor',
    brief: { shape: 'Shape', pattern: 'Pattern', floor: 'Floor' },
    ring: (n) => `Ring ${n}`,
    open: (n) => `Ring ${n} won’t close`, loose: (n) => `Ring ${n} has gaps`, trying: (n) => `Trying ring ${n}`, seeking: 'Seeking a pattern', last: 'Final checks',
  },
  poses: { 'as-drawn': 'As you drew it', half: 'Turned halfway', turned: 'Turned', flipped: 'Flipped over' },
  tags: { open: 'this spot stays open', loose: 'a gap stays here', hole: 'this hole stays empty' },
  floor: (shown) => (shown ? `Picture on the floor: ${shown}` : 'The floor is empty'),
  names: {
    duck: 'Duck', castle: 'Castle', square9: 'Snake', triangle12: 'Camel', arrow: 'Arrow', heart: 'Heart',
    hex6: 'Caterpillar', hex7: 'Lizard', triangle10: 'Dinosaur', hex11: 'Seahorse',
  },
  result: { pattern: (n) => `${n}-tile pattern`, rings: (n) => (n ? rings(n) : 'no ring at all') },
  copied: 'Copied',

  figures: {
    gap: 'A gap is left: not allowed.', overlap: 'They overlap: not allowed.', fits: 'A perfect fit: allowed.',
    slide: 'The 2-tile pattern is laid side by side without turning. Keep going in both directions and the whole floor fills up. The dot on a tile shows which way the copy is facing.',
    slideAlt: 'A pattern of two ducks and its copies slid in two directions',
    growing: (n) => (n ? rings(n) : 'Shape'),
    record: 'Press a shape to open it at the top.',
    recordYear: 'record, 2020', nobody: 'none known', here: 'your shape',
    pairsText: (left, right) => `Take the arrow: there are ${left} ways to fill the two squares left of its stem and ${right} ways to fill the two on the right. The picture shows all ${left * right} pairs, and in every one of them copies overlap. So not even one ring fits around the arrow.`,
    solver: 'For larger shapes a logic solver called CaDiCaL does the same elimination. If time runs out, the site says plainly that it could not decide.',
    pairs: 'Each row fills the left side of the stem in the same way, each column the right side. Red marks where copies overlap.',
    pairsAlt: (n) => `All ${n} pairs for the arrow; copies overlap in every one`,
  },
};

export const TEXTS: Record<Lang, Texts> = { tr, en };
