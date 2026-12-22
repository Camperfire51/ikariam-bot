# Ikariam Barbar Rotasyonu (Chrome eklentisi)

## Kurulum
Bot kodu GitHub Pages'te durur (https://camperfire51.github.io/ikariam-bot/). Chrome'a sadece küçük bir yükleyici kurulur (`loader` klasörü, `ikariam-yukleyici.zip` olarak gönderilir; zip depoda değil); her sayfa açılışında güncel sürüm oradan gelir. Herkes, geliştiricinin bilgisayarı dahil, aynı yükleyiciyi ve aynı sürümü kullanır. Eski yükleyici sürümleri (TEST olanı dahil) de çalışmaya devam eder.

1. Zip'i açıp çıkan klasörü bilgisayarda kalıcı bir yere koy. Klasörü silme/taşıma.
2. Chrome'da `chrome://extensions` adresini aç, sağ üstten **Geliştirici modu**nu aç.
3. Eski bot eklentisi ya da eski yükleyici yüklüyse **kaldır** (ayarlar ve kayıtlar silinmez, oyunun sayfasında durur).
4. **Paketlenmemiş öğe yükle** → o klasörü seç (içinde `manifest.json`, `loader.js`, `bridge.js`, `popup.html`, `popup.js` olmalı). Aynı Chrome'a iki yükleyiciyi birden kurma.
5. Oyun sekmesini yenile. Sol altta bot panelleri çıkar.
6. Ayarlar → Performans → Bellek Tasarrufu'nda `ikariam.gameforge.com` adresini "her zaman etkin tut" listesine ekle (sekme uyutulursa bot durur).

Güncelleme: yeni sürüm yayınlanınca açık oyun sekmesinin üstünde **"Bot güncellemesi var"** uyarısı çıkar (10 dakikada bir bakılır). **Yenile**'ye basmak ya da sayfayı yenilemek yeterli; çalışan botlar kaldığı yerden devam eder.

## Modüller (eklenti penceresi)
Chrome'un sağ üstündeki eklenti simgesine (yapboz → Ikariam Bot; sabitlemek için raptiye) tıklayınca modül listesi açılır: Barbar Rotasyonu, İnşaat Sırası, Araştırma Sırası, Deney Botu, Ticari Rota, Üzüm Kontrol. **Kaldır** ile modül oyundan tamamen kalkar (paneli görünmez, hiç çalışmaz); **Ekle** ile geri gelir. Ayarlar, sıralar ve kayıtlar silinmez; eklenince kaldığı yerden devam eder. Değişince açık oyun sekmeleri kendiliğinden yenilenir. Seçim o bilgisayardaki Chrome'a özeldir. (Bu pencere yükleyici 1.4.0 ve sonrasında var.)

Modüllerin dosyaları `modules.json`'da tanımlıdır; her dosya ya çekirdekte (`core`) ya da tek bir modülde olmalı (`release.js` kontrol eder).

## Bot menüsü
Sol altta **Ikariam Bot** çubuğu durur; bütün bot panelleri onun üstüne dizilir. Çubuğa tıklayınca bütün paneller birlikte gizlenir (ekranda sadece çubuk kalır), tekrar tıklayınca geri gelir. Botlar gizliyken de çalışır. Çubukta her botun durum noktası (kırmızı/yeşil/gri) görünür; üzerine gelince o botun canlı durum yazısı çıkar. Seçim sayfa yenilense de korunur. Çubuktaki **📋 Günlük** düğmesi bütün botların günlüklerini, canlı durumlarını, ayarlarını ve (deney düğmesi okunamadıysa) akademi ekranının ham hâlini tek metin olarak panoya kopyalar; sorun bildirirken bunu yapıştır. Oturum anahtarı eklenmez (`src/dock.js`).

**💾 Yedek** (yeni bilgisayara taşıma): bot kayıtları oyun sayfasının tarayıcısında, dünya başına durur. **Dosyaya indir** bütün `ikabot.*` kayıtlarını (ayarlar, sıralar, rotasyonlar, barbar tablosu/kayıpları/ganimetleri, günlükler) `ikabot-yedek-<dünya>-<tarih>.json` olarak indirir; kilitler, "şimdi kontrol et" istekleri ve oyuncunun son dokunuşu alınmaz. Yeni bilgisayarda aynı dünyada **Dosyadan yükle** onay sorar (başka dünyanın yedeğiyse ayrıca uyarır), o sayfadaki bot kayıtlarını silip yedektekileri yazar ve sayfayı yeniler. İki bilgisayar aynı hesapta aynı anda çalışmasın diye bütün botlar **Tümü duraklatıldı** hâlinde gelir; yedekte çalışan botlar Tümü listesine yazılır, Tümü tiki açılınca tam onlar devam eder (yedekte zaten kapalı olan kapalı kalır). Eklenti penceresinde kaldırılan modüller Chrome'a özeldir, taşınmaz. Yüklerken başka oyun sekmesi açık olmamalı (eski kayıtları geri yazabilir).

## Canlı durum
Her panelin başlığının hemen altında, panel kapalıyken de görünen bir satır var: botun o an ne yaptığı ("Şu an: Nokron kontrol ediliyor…") ya da bir sonraki işleme kalan süre (saniye saniye geri sayım, saatiyle). Şehir/rotasyon satırlarında da aynı geri sayım durur. Renkler: **kırmızı** olumsuz (durdu, hata, kaynak/asker eksik, bulunamadı…), **yeşil** olumlu (çalışıyor, iş yapılıyor, gönderildi), **gri** nötr (durdu, duraklatıldı, bekliyor). Renk durum yazısından seçilir (`src/live.js`).

## Değişiklik ve yayınlama
Her değişiklik bittiğinde doğrudan yayınlanır: `node release.js "ne değişti"` (ya da `YAYINLA.cmd`'ye çift tıkla). `version.json` yeni sürüm numarası ve `manifest.json`'daki dosya listesiyle yazılır, commit'lenip GitHub'a gönderilir. GitHub Pages birkaç dakika içinde yayına alır; herkesin açık oyun sekmesinde "Bot güncellemesi var → Yenile" çıkar. Ayrı bir test sürümü yoktur.

Notlar:
- **Oyun olmadan deneme:** `node test/sahte-oyun.js` çalıştırıp http://localhost:8765 adresini aç. Bütün bot panelleri sahte bir oyun sayfasında yüklenir; açma/kapama, ekleme/silme gibi tıklamalar ve JS hataları (konsolda `__errors`) yayınlamadan önce denenebilir. Oyundan veri gelmediği için botlar "okunamadı" hatası gösterir; bu normal.
- Yeni bir `src/*.js` dosyası eklenirse `manifest.json`'daki listeye ve `modules.json`'da çekirdeğe ya da bir modüle eklenir; yükleyici listeyi `version.json`'dan okur.
- `manifest.json` (kök klasör) eski yöntemle yerel eklenti olarak da yüklenebilir, ama yükleyiciyle aynı tarayıcıda kullanma.
- Depo herkese açıktır; içine şifre, oturum bilgisi ya da kişisel veri koyma. GitHub hesabında iki adımlı doğrulama açık olsun: buraya konan kod herkesin oyununda çalışır.

## Kullanım
Panelde her barbar rotasyonu için ayrı bir kart var. **+ Rotasyon ekle** ile istediğin kadar rotasyon açabilirsin. Her kartın başlığında **Başlat / Durdur** düğmesi var. Rotasyon sadece **Başlat**'a basılınca çalışır: önce kaynak şehir ve barbar sömürgesini seç, sonra Başlat'a bas (ayarlar oyundan okunup doğrulanır). **Durdur**'a basılınca o rotasyon bir sonraki işlemden itibaren hiçbir şey göndermez, asker havuzu onun için asker basmaz; o an yapılmakta olan tek işlem yarıda kesilmez. Kayıtlar silinmez, Başlat'la oyundan taze okuyarak devam eder. Yeni eklenen rotasyon durmuş hâlde gelir. Bu düğmenin geldiği güncellemeden önce çalışan (kaynak şehri ve sömürgesi seçili) rotasyonlar çalışmaya devam eder. Panelin **Açık** tiki bütün barbar botunu ayrıca kapatır; rotasyonların Başlat/Durdur hâli korunur. Çalışırken ayar değişince yeniden doğrulanıp yeni ayarla devam eder. Rotasyonlar aynı anda çalışır.

- Her rotasyonun kendi barbar sömürgesi ve adası olmalı. Aynı sömürge ya da aynı ada iki rotasyonda kullanılamaz.
- İki rotasyon aynı kaynak şehri kullanabilir; o zaman askerleri ve kışlayı paylaşırlar.
- Bot kendiliğinden durmaz. Sorun tek bir rotasyona aitse (saldırı başarısız, sömürge kayboldu vb.) o rotasyonun kartında hata görünür, günlüğe ve bildirime bir kez yazılır, birkaç dakika sonra tekrar denenir; diğerleri etkilenmez.
- Düşman hareketi varsa geçene kadar 3 dk'da bir bakılır, bu arada hiçbir şey gönderilmez. Bağlantı/oturum sorununda bütün rotasyonlar bekleyip tekrar dener.

Her kartta şu ayarlar var:
- **Kaynak şehir:** askerlerin çıkacağı ana şehir.
- **Barbar sömürgesi:** barbar köyü vurulacak adadaki geçici sömürge.
- **Hangi seviyeye kadar:** ayrı bir "max seviye" ayarı yok. Saldırı **sadece seviye tablosunda olan (askeri girilmiş) seviyelere** gider. Köyün seviyesi tabloda yoksa (tablonun sonunu geçtiyse ya da arada o seviye silinmiş/askersizse) saldırı gönderilmez; uyarı verilip beklenir. Tabloya o seviye eklenince rotasyon hemen kendiliğinden devam eder.
- Ayarlar Başlat'a basılınca (çalışırken değişince de) doğrulanır. Durmuş rotasyon çakışma kontrolünde sayılmaz. Araştırılmamış birim engel değil (oyunda satın alınabiliyor): günlüğe bilgi düşer, kışla basamıyorsa elle alırsın; şehirde yeterince olunca saldırı gider.

## Seviye tablosu
Barbar panelinin üstünde iki sekme var: **Rotasyonlar** (kartlar ve günlük) ve **Seviye tablosu**. Seçilen sekme hatırlanır; sekmeler ve tablo sekmesindeki örslü/örssüz anahtarı panel aşağı kaydırılınca da üstte kalır. Askerler **her seviye için ayrı** girilir; o seviyeye tam olarak satırdaki askerler gider. **1-19** eski seviye tablosundan, **20-29** oyunun kendi savaş raporlarından aynen alındı (askerler ve kayıplar; bkz. aşağı). Seviye sınırı yok: istenen kadar seviye eklenir. Yükseltme durumu gibi otomatik bir hesap yoktur.

- **+ Seviye ekle:** son seviyenin bir üstünü, son seviyenin askerleriyle ekler (iki kaybı da boş başlar); sınırsız. ✕ ile seviye silinir. Köyün yağmalanabilir kaynağı gömülü tabloda 39. seviyeye kadar var; daha yüksek bir seviye oyunda hiç görülmediyse erken gönderimin gemisi sadece askerlere göre hesaplanır, kalan kaynağı şahmerdan taktiği alır.
- Her seviyede **+ birim** ile istediğin kara birimini ekleyip sayısını yazarsın; birimin yanındaki ✕ onu çıkarır.
- **Kayıp:** her birimin yanında, o seviyede o birimden ölmesi beklenen sayı; asker havuzu bu kadar fazlasını basar ve yoldaki (henüz savaşmamış) askerlerden düşer. **Elle girilmez, sadece bot yazar:** bir seviyeye saldırı yapılıp askerler dönüş yolundayken hareket listesinden sağ kalanlar okunur, ölenler (gönderilen − dönen) günlüğe yazılır, saklanır (`ikabot.barbar.losses.v1`, son 200 ölçüm) ve **o seviyenin satırına yazılır**. Ölçülen kayıp **doğrudan** o seviyenin kaybı olur; aynı seviyeye her saldırıda son ölçümle değişir (ortalama ya da en büyük alınmaz). Kayıp ölçülünce asker havuzu hemen kontrol edilir ve ölecekleri önceden basar. Hiç ölçülmemiş birimin (sonradan eklenen) eski değeri korunur. Askerlerin hepsi ölürse dönen hareket olmaz, o saldırı ölçülemez.
- **Örslü / örssüz kayıp:** kayıplar iki ayrı sütunda tutulur: **örssüz** (turuncu, `losses`) ve **örslü** (mavi, `lossesForge`; Hephaistos'un Demirhanesi mucizesi etkinken yapılan savaşlar). Tablonun üstündeki anahtar hangisinin gösterileceğini seçer; bütün tablo o renge boyanır. Bu özellikten önceki bütün kayıtlar örssüzdür. Gri **kayıp —**: o seviye o durumda henüz denenmedi. Seviye başlığında "örslü · N ölçüm", "örssüz · rapordan" (savaş raporundan gelen eski değer) ya da "denenmedi" yazar. Asker havuzu, örs şu an etkinse (en az 1 saat daha) örslü kaybı, değilse örssüz kaybı kullanır (o durumda hiç değer yoksa diğerini).
- **Örs durumu nasıl okunur (canlıda doğrulanmadı):** 12 saatte bir bütün şehirler taranır; tapınağı olan ve adasının harikası Hephaistos'un Demirhanesi olan şehirler "örs şehri" sayılır (harika numarası 1 ya da adından; günlükte "Örs taraması" satırı her tapınaklı şehrin adasındaki harikanın adını/numarasını yazar). Örsün etkin olup olmadığı bu şehirlerin tapınak ekranındaki sayaçlardan okunur (`G.templeState`): ana saldırı gönderilince ve askerler dönüş yolundayken. Örs savaşın tamamında etkinse ölçüm örslü, hiç etkin değilse örssüz yazılır. **Örs savaşın ortasında bittiyse ya da saldırı yoldayken/savaşta basıldıysa ölçüm geçersizdir, hiçbir yere yazılmaz** (günlüğe "tabloya yazılmadı" satırı düşer). Varış zamanı tahmin olduğu için varışın 5 dk yakınında biten örs de geçersiz sayılır. Tapınak ekranı anlaşılamazsa kayıp yazılmaz, ekranın ham hâli `ikabot.barbar.forge.v1`'e kaydedilir: 📋 Günlük dökümünü gönder. Panelde anahtarın altında örsün son okunan durumu yazar.
- **Süre verisi ve örs planı (şimdilik sadece hesap, bot örs basmaz):** her ana saldırının zaman çizelgesi saklanır (`ikabot.barbar.times.v1`, son 300): gönderim, limandaki sıra, yükleme, yolculuk, tahmini varış, savaşın bitişi (askerlerin dönüş yoluna çıktığı an), eve dönüş, köyün yeniden kurulacağı an, o savaş örslü müydü. Bir seviyenin **tur süresi** = o seviyenin varışından aynı rotasyonda bir sonraki seviyenin varışına kadar geçen süre (savaş, dönüş, köyün toparlanması, şahmerdan taktiği hepsi içinde); seviye başlığında ⏱ ile gösterilir (üzerine gelince yükleme/yolculuk/savaş/toparlanma ayrıntısı). Tablo sekmesindeki **Örs planı** satırı bütün tablonun kesintisiz kaç sürdüğünü (ölçülmemiş seviyeler ölçülenlerin ortalamasıyla) ve tapınaklı örs şehri başına 1 gün örsün **en son seviyelerden geriye doğru** hangi seviyelere yettiğini yazar (örn. 4 örs şehri = 4 gün → son 4 günlük seviyeler). Örsü otomatik basma sonraki adım.
- **Ganimet gemisi otomatik**, tabloda yazılmaz: askerlerin yükü + köydeki kaynak (bkz. Akış). Erken gönderimde köy henüz kurulmadığı için yeni seviyenin kaynağı oyunda görünmez; o seviyenin **oyunda daha önce görülen gerçek kaynağı** kullanılır (`ikabot.barbar.loot.v1`, seviye başına son görülen değer; seviye başlığında 💰). Bot bunu kendisi öğrenir: erken gönderilen askerler köy kurulduktan sonra varınca (savaş sürerken, kaynak henüz alınmamışken) köy okunur ve o seviyenin kaynağı saklanır; köy ayaktayken yapılan her okumada da güncellenir. Değer değişince ya da gemiler eksik kaynağa göre gittiyse günlüğe yazılır. Seviye hiç görülmediyse (💰 ?) o ilk sefer gemi bota gömülü wiki tablosuna göre gider (seviye 1-39).
- **Köyde kalan mal** için tabloda ayar yok: her zaman şahmerdan taktiği uygulanır (bkz. Akış). Eski "Ek seferler" bölümü kaldırıldı.
- Arada eksik ya da askersiz seviye varsa tablo üstünde uyarı çıkar: köy o seviyedeyken saldırı gitmez. Asker havuzu da eksik seviyeden sonrası için asker basmaz.
- Değişiklik anında kaydedilir, tüm sekmeler aynı tabloyu kullanır; çalışan rotasyonlar bir sonraki turda yeni değerleri kullanır. **Varsayılana dön** aşağıdaki tabloyu geri yükler.
- **Geçiş (aralık tablosundan geri dönüş):** tablo artık `ikabot.barbar.levels.v1` anahtarında. İlk açılışta, kayıtlı eski seviye seviye tablo (`ikabot.barbar.table.v1`, kullanıcının kendi değerleri) varsa onun 1-19. seviyeleri, yoksa aşağıdaki varsayılan alınır; mancınıklar havan topuna çevrilir, eski tek sayılı kayıp hoplit kaybı olur. Bir süre kullanılan aralık tablosu (`ikabot.barbar.tiers.v1`: 10-19 buhar devi düzeni vb.) artık kullanılmaz, silinmez.

**Varsayılan tablo.** 1-19: buhar devi (2, 3, 6, 9, 33, 43, 54, 72, 72, 72, 90, 90, 90, 102, 115, 164, 167, 187, 194), 10. seviyeden itibaren + 12 havan topu; kayıp boş (raporlara göre bu seviyelerde buhar devi ölmüyor). 20-29: oyunun savaş raporlarından (2-6 Aralık 2026 saldırıları). Köyün seviyesi rapordaki barbar ordusundan çıkarıldı (her seviyede +25 piyade, +2 koçbaşı); gönderilen = kalan + ölen. Kayıtlı tabloya bu satırlar bir kez yazılır (`ikabot.barbar.levels.mig.reports`), 1-19'a dokunulmaz. Tabloya sadece doğruluğu bilinen kayıp yazılır: 7-15'te raporlara göre kayıp yok (boş = 0); 1-6, 16-19 (raporda farklı ordu gitmiş) ve 29 için veri yok, bot o seviyeye ilk saldırısında ölçüp yazar. Bundan sonra raporlardan okunmaz, kayıpları bot kendi saldırılarından ölçer.

| Seviye | Buhar devi | Kılıç ustası | Sülfür tüfekçi | Havan topu | Hekim | Aşçı | Kayıp (buhar devi) |
|---|---|---|---|---|---|---|---|
| 20 | 257 | 172 | 113 | 12 | 25 | 16 | 0 |
| 21 | 257 | 172 | 113 | 12 | 25 | 16 | 0 |
| 22 | 257 | 172 | 113 | 12 | 25 | 16 | 3 |
| 23 | 254 | 172 | 113 | 12 | 25 | 16 | 4 |
| 24 | 250 | 172 | 113 | 24 | 25 | 16 | 5 |
| 25 | 345 | 272 | 143 | 24 | 25 | 16 | 3 |
| 26 | 342 | 272 | 143 | 24 | 25 | 16 | 3 |
| 27 | 439 | 60 | 120 | 24 | 25 | 16 | 4 |
| 28 | 400 | 60 | 70 | 24 | 24 | 16 | 6 |
| 29 | 500 | 60 | 140 | 24 | 30 | 30 | boş (rapor savaş sürerken okundu, kesin değil; bot ilk saldırıda ölçer) |

Surları **havan topu** yıkar (mancınık oyunda artık kullanılmıyor; birim listesinde durur). Havan topu ve koçbaşı barbar savaşında ölmez sayılır (barbarın topçusu/uzak menzillisi yok); asker havuzunda kuşatma birimi sayılır. Şahmerdan taktiğinde tek giden şahmerdan da geri döner; asker havuzu onu yoldayken "dönecek" sayar, yenisini basmaz. **Bot kuşatma birimlerini (havan topu, şahmerdan/koçbaşı, mancınık) hiçbir zaman basmaz** (asker havuzu, taktik kaybı, hiçbir yol): eksik görünürlerse (savaşta ya da başka bir harekette oldukları için sayılmamış olabilirler) günlüğe bir kez uyarı yazılır, saldırı dönmelerini bekler; gerçekten eksikse elle basılır. Kayıpları da hiç yazılmaz (hep 0).

## Akış
- **Gönderim zamanı (otomatik, ayarı yok):** Askerler köy toparlandıktan rastgele 30-90 sn sonra varacak şekilde yola çıkar. Gönderim = köyün yeniden kurulacağı an − (limandaki sıra + yükleme + yolculuk). Hepsi oyundan okunur:
  - **Köyün kurulacağı an:** barbar köyü penceresindeki toparlanma sayacı.
  - **Yolculuk:** saldırı formunun hesapladığı süre. Form henüz hiç açılmadıysa 13 dk sayılır (yan ada en fazla ~13 dk); gönderimden 1 dk önce form açılınca oyunun verdiği süreyle yeniden hesaplanır.
  - **Limandaki sıra:** kaynak şehirde yüklenmekte olan kendi seferlerin kalan süresi.
  - **Yükleme:** askerlerin limanda yüklenme süresi. Her ana saldırıdan hemen sonra **oyundan ölçülür** (limanda yüklenen filonun bitişi) ve öğrenilir; sonraki turlar bu süre kadar erken yola çıkar. Ölçüm liman ekranındaki yükleme hızıyla oranlanır, liman yükseltilince hemen yansır. Henüz ölçüm yoksa liman ekranındaki hız kullanılır; o da okunamazsa o tur yükleme 0 sayılır (geç varılır, erken değil) ve gönderimden sonra ölçülür. Ölçüm günlüğe tahminle birlikte yazılır.
- **Rastgelelik:** İstekler arası 0,8-2 sn, varış payı 30-90 sn, asker havuzu kontrolü 15-25 dk, uzun beklemeler en fazla 1 dk kısa. Bir rotasyon zamanı bilinen bir iş yoksa en fazla 30 dk'da bir kontrol edilir.
- Gönderim zamanı gelince tablodaki askerlerin tam sayısı ve ganimet gemileriyle saldırır. Gemi sayısı otomatik: (asker yükü + köydeki kaynak) / gemi kapasitesi, yukarı yuvarlanır (örn. 200 asker yükü + 5000 kaynak, 500'lük gemi → 11 gemi). Askerlerin son gemisindeki boş yere de kaynak yüklenir, ezbere fazladan gemi gitmez. Köy ayaktayken gönderilirse kaynak o an oyundan (barbar köyü penceresi, arka planda) okunur. Erken gönderimde o seviyenin oyunda görülmüş gerçek kaynağı kullanılır (bkz. Seviye tablosu → Ganimet gemisi); hiç görülmediyse ilk sefer wiki tablosu. Yüksek seviyelerde gemi muhtemelen yetmez; kalan kaynağı şahmerdan taktiği alır. Bu kadar gemi boşta değilse: köy ayaktaysa (acele yok) dönüş yolundaki kendi gemilerinden en fazla **30 dk** içinde limana varacak olanlar beklenir (günlüğe bir kez yazılır, durum satırında hangi saate kadar beklendiği görünür), sonra boştaki gemilerin hepsiyle saldırır. Erken gönderimde (köy henüz kurulmadı, varış zamanı önemli) beklenmez. Sadece askerleri taşıyacak kadar gemi yoksa gemiler dönene kadar bekler (bot durmaz).
- **Köyde kalan kaynak:** Saldırı kazanılıp köy yıkıldıktan (barbar ordusu yok edildikten) sonra köyde kaynak kaldıysa, ana saldırının askerleri ve gemileri **eve dönene kadar beklenir**. Sonra kalan kaynak oyundan okunur ve **her zaman şahmerdan taktiği** uygulanır (miktar ne olursa olsun, başka yol yok):
  - **Şahmerdan taktiği:** önce **1 şahmerdan** köye yollanır; şahmerdan bu köyün toparlanma süresini uzatır (~4 saat) ve geri döner. Şahmerdan yola çıktıktan rastgele 60-90 sn sonra **30 hoplit + 12 havan topu**, köyde kalan kaynağın tamamını alacak kadar gemiyle gider (boşta o kadar yoksa hepsi). Gemi yetmediyse bu askerler dönünce köy yeniden okunur ve sadece bu son tur (30 hoplit + 12 havan topu) tekrarlanır; şahmerdan tekrar gitmez (bir köy seviyesi için şahmerdan yalnız 1 kez gönderilebilir). Birlik sayıları sabittir, ayarı yoktur. Şahmerdan sadece köy yeniden kurulmadan varabilecekse gider; şahmerdan için 30 hoplit + 12 havan topu da şehirde hazır olmalı. Şahmerdan gittikten sonra köy "buga girer": toparlanma sayacı değişmez, süresi geçince kaybolur ama köy kurulmaz. Bu yüzden tekrar turları sayaca göre iptal edilmez: köyde mal kaldıkça, bir önceki tur dönünce yenisi gönderilir (ne kadar tur gerekiyorsa). Mal bitince köy kurulana kadar beklenir.
  - Zaman yetmezse kalan kaynak bırakılır ve günlüğe yazılır. Kaynak bitene kadar gerektiği kadar sefer yapılır, biri dönmeden diğeri gitmez. Otomatik basım açıksa asker havuzu taktiğin askerlerini (1 şahmerdan, 30 hoplit, 12 havan topu) de hazır tutar.
  - **Taktikteki hoplit kaybı (otomatik):** her turda birkaç hoplit ölüyor; kayıp önceden tahmin edilmez. Önce savaş olur: askerler dönüş yoluna çıkınca hareket listesinden kaç tanesinin döndüğü okunur, kayıp = gönderilen − dönen. Otomatik basım açıksa **tam ölen kadar asker hemen kışlaya verilir** (askerlerin dönmesi beklenmez) ve günlüğe "Şahmerdan taktiği N. tur kaybı" yazılır. Her tur için bir kez basılır. Basılamazsa (kaynak, kuyruk) günlüğe yazılır; asker havuzu sadece sağ dönenleri saydığı için eksiği sonraki kontrolde tamamlar. Asker havuzu taktik için 30 hoplit hazır tutar.
- **Asker havuzu (önden basım):** Bot, sıradaki saldırı dahil önündeki 3 tur (tablonun son seviyesiyle sınırlı) için gereken askeri hep hazır tutar; ayarı yoktur. Her seviye için tablodaki sayıya, aradaki seviyelerde o birimden beklenen kayıplar eklenir. Pencere her saldırıda bir ileri kayar. Aynı kaynak şehri kullanan rotasyonların asker ihtiyaçları toplanır; şahmerdan/havan topu ölmediği için toplanmaz, rotasyonlar aynı kuşatma birimlerini sırayla kullanır.
- Bot kendi kaydına güvenmez; her kontrolde her şeyi oyundan okur: köyün seviyesi ve yıkık olup olmadığı, köye giden saldırımız var mı, şehirdeki askerler, kışla kuyruğu ve hareket listesindeki yağma seferlerinde dönecek askerler (henüz savaşmamış saldırıda o seviyenin beklenen kaybı düşülerek).
- Bu ihtiyaç; şehirdeki askerler, kışla kuyruğunda eğitimde olanlar ve yolda olup dönecekler ile karşılaştırılır. Kontrol 15-25 dakikada bir kendiliğinden yapılır (saldırı gönderilince ya da asker eksik kalınca hemen). Kışla en fazla 3 emir aldığı için eksik tur tur ayrı emirlerle basılır: 1. emir sıradaki saldırının eksiği, 2. emir bir sonraki turun ek ihtiyacı, 3. emir ondan sonrakinin. Böylece ilk tur büyük bir emrin bitmesini beklemez. Kaynak sadece bir kısmına yetiyorsa o kadarı basılır; sonraki turlar basılamazsa bot durmaz, bir sonraki kontrolde tekrar dener. Fazladan asker kalabilir; bu bilerek yapılıyor.
- Kışla kuyruğu oyundan okunduğu için aynı asker iki kez basılmaz. Kuyruk doluysa (en fazla 3 emir) ya da kaynak/vatandaş yetmiyorsa, yetecek kadarı basılır, kalanı sonra.
- Gönderim anında yine de eksik varsa durmaz; eğitimdeki askerleri bekler.
- **Sömürgedeki mızrakçılar:** "Sömürgedeki mızrakçıları kaynak şehre yolla" açıksa (varsayılan açık), rotasyon çalışırken 30-50 dk'da bir barbar sömürgesine bakılır. Orada ne kadar mızrakçı varsa hepsi o rotasyonun kaynak şehrine konuşlandırılır. Bu özellik başka hiçbir şey yapmaz: mızrakçı basmaz, bina kurmaz, başka asker yollamaz. Gemi yetmezse ya da oyun reddederse rotasyon durmaz; sebep günlüğe bir kez yazılır, sonra tekrar denenir.
- **Sömürgedeki ticaret limanları:** "Sömürgede odun yettikçe ticaret limanı kur/yükselt" açıksa (varsayılan açık), barbar sömürgesinde şehirdeki odun (malzeme) yettiği sürece ticaret limanı kurulur ve yükseltilir. İki liman eşit büyür (1-1): her seferinde seviyesi en düşük olan bir seviye yükseltilir, ikinci liman yoksa boş deniz arsasına önce o kurulur (2 adet 2. seviye liman, 1 adet 4. seviyeden kaynak olarak daha mantıklı). Yeni liman oyunun arsa ekranındaki kendi "kur" bağlantısıyla kurulur. Şehirde inşaat varsa bitişi beklenir; malzeme yetmiyorsa 20-40 dk sonra tekrar bakılır. Her emirden sonra şehir tekrar okunup inşaatın başladığı doğrulanır. Sorun çıkarsa saldırı akışı etkilenmez; sebep günlüğe bir kez yazılır.
- Tablonun son seviyesi vurulup askerler dönünce uyarı verip bekler. Sömürgeyi silme ve yeniden kurma elle yapılır; yeni sömürgeyi kartta seçince rotasyon onunla devam eder.

## İnşaat Sırası (ayrı bot)
Barbar panelinin üstündeki **İnşaat Sırası** paneli barbar botundan tamamen ayrıdır; **Açık** tiki açıkken sıradaki işleri yapar.

- Şehir seç → bina seç → hedef seviye yaz → **+ Sıraya ekle**. ↑ ↓ ile sırayı değiştir, ✕ ile sil (silinince o şehrin sıradaki işine hemen bakılır).
- Her şehrin kendi sırası vardır; şehirler birbirini beklemez.
- Bir şehirde sadece sıranın **ilk** işi yapılır: bina hedef seviyeye gelene kadar birer seviye yükseltilir, sonra iş silinip sıradakine geçilir.
- Şehirde inşaat varsa bitmesi beklenir. Malzeme yoksa beklenir (15-30 dk'da bir bakılır); sıradaki işe **atlanmaz**.
- Her yükseltme emrinden sonra şehir tekrar okunup inşaatın gerçekten başladığı doğrulanır.
- Sadece var olan binalar yükseltilir; boş arsaya yeni bina kurmaz.
- Hata olursa (oturum düştü, captcha vb.) durmaz; şehrin satırında görünür ve birkaç dakika sonra tekrar dener. Sayfa yenilenirse kaldığı yerden devam eder.

## Araştırma Sırası (ayrı bot)
İnşaat panelinin üstündeki **Araştırma Sırası** paneli mucit atölyesinde birim/gemi araştırması yapar; diğer botlardan tamamen ayrıdır, **Açık** tiki açıkken çalışır.

- Şehir seç → birim seç → araştırma seç (Zarar ya da Zırh) → hedef seviye yaz → **+ Sıraya ekle**. Listeler oyundan okunur: sadece o şehirde mucit atölyesi varsa birimler gelir; her birimin şu anki seviyesi, sonraki seviyenin adı ve oyunun engel mesajı (örn. "Bina kademesi yeterli değil!") görünür. Araştırması olmayan birimler (kargo gemisi) listelenmez.
- Her şehrin kendi sırası vardır. Sadece sıranın **ilk** işi yapılır: araştırma hedef seviyeye gelene kadar birer seviye yapılır, sonra iş silinip sıradakine geçilir. En yüksek seviyeye ulaşılmışsa iş silinir.
- Atölyede araştırma varsa bitmesi beklenir. Altın ya da kristal yetmiyorsa veya oyun engel gösteriyorsa beklenir (15-30 dk'da bir bakılır); sıradaki işe **atlanmaz**.
- Her emirden sonra atölye tekrar okunup araştırmanın gerçekten başladığı doğrulanır.
- Hata olursa (oturum düştü, captcha vb.) durmaz; şehrin satırında görünür ve birkaç dakika sonra tekrar dener. Sayfa yenilenirse kaldığı yerden devam eder.

## Deney Botu (ayrı bot)
Araştırma panelinin üstündeki **Deney Botu** paneli akademide kristalle deney yapar; diğer botlardan tamamen ayrıdır, **Açık** tiki açıkken çalışır.

- Tek ayar şehir seçimidir: listede deney yapılacak şehirleri tikle. Seçim istenen an değiştirilebilir.
- Bot açık olduğu sürece seçili her şehirde imkan oldukça deney yapılır. Akademinin bekleme süresi (her deneyden sonra yaklaşık 4 saat) sürüyorsa ya da kristal yetmiyorsa beklenir (20-30 dk'da bir bakılır; bekleme süresinin bitişi biliniyorsa tam o saatte), sonra tekrar dener. Şehirler birbirini beklemez.
- Deney kristali o şehrin deposundan harcanır; o şehirde optik varsa maliyet düşer. Bu yüzden optiği yüksek şehirleri seçmek daha ucuzdur.
- Ambrosialı deneye hiç dokunulmaz: ekranda ambrosia/premium geçen hiçbir düğme seçilmez. Bir deneyden sonra ambrosia azalmış görünürse bot hemen durur ve uyarır.
- Deney, oyunun akademi ekranındaki kendi deney düğmesi okunup gönderilerek yapılır; her deneyden sonra akademi tekrar okunup kristalin harcandığı doğrulanır.
- Deney yapmak için **Bilim → Deneyler** araştırması gerekir; yapılmamışsa bot "deney bölümü bulunamadı" yazıp bekler.
- Hata olursa (oturum düştü, captcha vb.) durmaz; şehrin satırında görünür ve birkaç dakika sonra tekrar dener. Sayfa yenilenirse kaldığı yerden devam eder.

## Ticari Rota (ayrı bot)
Deney panelinin üstündeki **Ticari Rota** paneli her gün belirli saatte kendi şehirlerin arasında hammadde gönderir; diğer botlardan tamamen ayrıdır, **Açık** tiki açıkken çalışır.

- Rota: kaynak şehir → hedef şehir, hammadde (odun, şarap, mermer, kristal, sülfür), miktar, saat. **+ Rota ekle** ile istediğin kadar rota eklenir, ✕ ile silinir. Değiştirmek için silip yeniden ekle.
- Her rota her gün o saatte (rastgele 5-60 sn sonra) bir kez gönderilir. Eklendiği an saati geçmişse ilk gönderim ertesi gün olur.
- Gönderim hep tam miktardır; yarım gönderim yapılmaz. Taşıma, oyunun taşıma ekranındaki kendi formu okunup gönderilerek yapılır; gemi sayısı miktar / gemi kapasitesi (ekrandan okunur), yukarı yuvarlanır. Ücretli taşıma seçeneklerine (ambrosia, premium) dokunulmaz.
- **Gönderim mümkün değilse** (kaynak şehirde o hammadde yetmiyor, boşta gemi yetmiyor, oyun reddetti…) bütün rotalar için ortak iki ayara bakılır:
  - **Tekrar dene** açıksa her **N dk**'da bir tekrar denenir. Ertesi günün aynı saatine kadar (bir tur dolana kadar) gönderilemezse o günkü istek geçersiz olur; günlüğe yazılır, bildirim gelir ve sıradaki günün isteği başlar. Bir günün isteği diğerine eklenmez.
  - **Tekrar dene** kapalıysa o günkü istek ilk denemede yapılamazsa geçersizdir. Bot saatinde çalışmıyorduysa (sayfa ya da bot kapalıydı) en fazla 15 dk geç gönderilir, daha geç kalındıysa o gün atlanır.
- Gönderimden sonra kaynak şehirdeki hammaddenin azaldığı oyunun yanıtından doğrulanır. Bağlantı/oturum hatasında bot durmaz, birkaç dakika sonra tekrar dener.
- Rotalar ve her rotanın son gönderildiği gün tarayıcıda saklanır; sayfa yenilense de aynı gün iki kez gönderilmez.

## Üzüm Kontrol (ayrı bot)
Ticari Rota panelinin üstündeki **Üzüm Kontrol** paneli seçili şehirlerin meyhane üzümünün bitmemesini sağlar; diğer botlardan tamamen ayrıdır, **Açık** tiki açıkken çalışır.

- **Üzüm buradan gider:** üzümün gönderileceği tek şehir (kaynak). Kaynak şehir kontrol listesinde görünmez. Altındaki listeden üzümü kontrol edilecek şehirler tiklenir; ikisi de istenen an değiştirilebilir.
- Her şehrin üzümü ve saatlik tüketimi oyundan okunur (meyhane tüketimi; şehir kendisi üzüm üretiyorsa üretimi düşülür). Tüketim yoksa gönderilmez.
- Şehirdeki üzüm, yolda o şehre giden üzümle birlikte **12 saatlik tüketime yetmiyorsa** kaynak şehirden **24 saatlik tüketim kadar** üzüm gönderilir. Miktar gemiler tam dolacak şekilde (gemi başına 500) yukarı yuvarlanır: saatte 730 harcayan şehre 24 × 730 = 17.520 → 36 gemi, 18.000 üzüm.
- Kaynak şehir kendi 12 saatlik üzümünü elinde tutar; sadece fazlası gönderilir. Üzüm ya da boşta gemi yetmezse yetenler kadar tam gemi gönderilir, kalanı sonraki kontrolde tamamlanır; hiç gönderilemiyorsa sebep şehrin satırında görünür ve 15-25 dk sonra tekrar bakılır.
- Yeterliyse şehrin satırında kaç saate yettiği görünür; 12 saatin altına ineceği ana kadar beklenir (en az 10 dk, en çok 1 saatte bir bakılır).
- Taşıma ticari rotayla aynı yoldan, oyunun kendi taşıma formuyla yapılır; ücretli seçeneklere dokunulmaz. Gönderimden sonra kaynaktaki üzümün azaldığı doğrulanır. Hata olursa bot durmaz, birkaç dakika sonra tekrar dener.
- **Tavernaları ayarla** (tik, varsayılan açık): seçili şehirlerin ve kaynak şehrin tavernasında optimum şarap. Her kontrolde belediyeden nüfus, en fazla nüfus, net memnuniyet ve şarap servisinin memnuniyete katkısı okunur:
  - **Belediyede büyümeye yer varsa** (nüfus < en fazla nüfus): şarap en yüksek seviyede (%100), en yüksek memnuniyet.
  - **Belediye doluysa:** vatandaş kaybettirmeyecek (net memnuniyet 0'ın altına düşmeyecek) en düşük seviye. Şarapsız memnuniyet = memnuniyet − şarabın katkısı; seviye başına katkı oyundan ölçülür (katkı / seviye; ölçülemezse 60). Örnek: memnuniyet +150, şarap katkısı 600 (10. seviye, seviye başı 60) → şarapsız −450 → 8. seviye (+30).
  - Nüfus ya da memnuniyet okunamazsa tavernaya dokunulmaz; şarabın katkısı okunamazsa seviye sadece artırılır, düşürülmez. Seviye oyunun taverna formuyla değiştirilir, değişince günlüğe eski/yeni seviye ve saatlik üzüm tüketimi yazılır; durum her şehrin satırının altında 🍷 ile görünür. Kaynak şehrin tavernasına 30-45 dk'da bir bakılır. Teşhis için son okunan belediye/taverna verisi `ikabot.uzum.tavernDump`'ta (📋 Günlük dökümüne girer).

## Botları ayrı ayrı açıp kapama
Her panelin başlığında kendi **Açık** tiki var (barbar, inşaat, araştırma, deney, ticari rota, üzüm kontrol). Bu tik botun ana aç/kapa düğmesidir (barbar botunda ayrıca her rotasyonun kendi Başlat/Durdur düğmesi var). Birinin tikini kaldırınca sadece o bot anında durur; diğerleri çalışmaya devam eder. Kapalı botun hiçbir isteği sunucuya gitmez, ayarları ve sırası silinmez; tik tekrar açılınca kaldığı yerden, oyundan taze okuyarak devam eder. Tikler tüm sekmelerde ortaktır ve sayfa yenilense de korunur. Eski sürümde durdurulmuş ve yapacak işi olan bot, güncellemeyle kapalı devralınır (kendiliğinden başlamaz).

## Şimdi kontrol et (🔄 Şimdi)
Her panelin başlığında, Açık tikinin yanında **🔄 Şimdi** düğmesi var. Bot bir sonraki kontrolünü ileri bir saate planladıysa (ör. araştırma botu "4 saat sonra bakacağım" diyorsa) bu düğme beklemeyi atlar: bot durumu hemen oyundan taze okur, yapılacak bir şey varsa yapar, sonra yeni bekleme süresini kendisi hesaplar. Hata yüzünden "5 dk sonra tekrar denenecek" bekleyen bot da hemen tekrar dener. Hiçbir ayar ya da kayıt değişmez. Çubuktaki **🔄 Şimdi** açık olan bütün botlara aynısını yapar. Bot kapalıyken ya da yapacak işi yokken düğme soluktur. Bot başka sekmede çalışıyorsa istek o sekmeye iletilir.
- Barbar: çalışan rotasyonlar ve asker havuzu hemen kontrol edilir. Zamanlı adımlar öne çekilmez (şahmerdandan 60-90 sn sonraki sefer, köyün kurulma zamanı vb. kendi saatinde yapılır).
- İnşaat, araştırma, deney, üzüm: bütün şehirler hemen kontrol edilir. Oyunda süresi dolmamış iş (süren inşaat, deney beklemesi) yine beklenir; bot sadece hemen bakar.
- Ticari rota: rotanın saati öne çekilmez (saati gelmemiş rota saatinde gider). Sadece saati gelip gönderilemediği için tekrar denemeyi ya da hata yüzünden beklemeyi bekleyen rotalar hemen denenir.

## Hatalar
Botlar kendiliğinden durmaz. Hata olunca (bağlantı, oturum düşmesi, captcha, oyunun reddetmesi, başarısız saldırı…) sebep durum satırında kırmızı görünür, günlüğe ve bildirime bir kez yazılır, sonra tekrar denenir: bağlantı hatasında 30 sn'den başlayıp en fazla 5 dk'ya kadar seyrekleşerek, diğer hatalarda 5 dk sonra. Düşman oyuncu hareketinde (saldırı, blokaj vb.) barbar botu hiçbir şey göndermeden 3 dk'da bir bakar; barbarların bize saldırısı engel değildir. Bildirimler (izin verildiyse masaüstü bildirimi) her zaman sessizdir; bot hiçbir zaman ses çıkarmaz (`IB.notify` in `src/api.js`).
