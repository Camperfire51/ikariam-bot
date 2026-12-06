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
Chrome'un sağ üstündeki eklenti simgesine (yapboz → Ikariam Bot; sabitlemek için raptiye) tıklayınca modül listesi açılır: Barbar Rotasyonu, İnşaat Sırası, Araştırma Sırası, Deney Botu, Ticari Rota. **Kaldır** ile modül oyundan tamamen kalkar (paneli görünmez, hiç çalışmaz); **Ekle** ile geri gelir. Ayarlar, sıralar ve kayıtlar silinmez; eklenince kaldığı yerden devam eder. Değişince açık oyun sekmeleri kendiliğinden yenilenir. Seçim o bilgisayardaki Chrome'a özeldir. (Bu pencere yükleyici 1.4.0 ve sonrasında var.)

Modüllerin dosyaları `modules.json`'da tanımlıdır; her dosya ya çekirdekte (`core`) ya da tek bir modülde olmalı (`release.js` kontrol eder).

## Bot menüsü
Sol altta **Ikariam Bot** çubuğu durur; bütün bot panelleri onun üstüne dizilir. Çubuğa tıklayınca bütün paneller birlikte gizlenir (ekranda sadece çubuk kalır), tekrar tıklayınca geri gelir. Botlar gizliyken de çalışır. Çubukta her botun durum noktası (kırmızı/yeşil/gri) görünür; üzerine gelince o botun canlı durum yazısı çıkar. Seçim sayfa yenilense de korunur. Çubuktaki **📋 Günlük** düğmesi bütün botların günlüklerini, canlı durumlarını, ayarlarını ve (deney düğmesi okunamadıysa) akademi ekranının ham hâlini tek metin olarak panoya kopyalar; sorun bildirirken bunu yapıştır. Oturum anahtarı eklenmez (`src/dock.js`).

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
- **Hangi seviyeye kadar:** ayrı bir "max seviye" ayarı yok. Rotasyon, seviye tablosunda 1-9'dan başlayıp arada boşluk olmadan askeri tanımlı son aralığın sonuna kadar vurur (şu an en fazla 29), sonra uyarı verip bekler (ara ara bakar). Tabloya sonraki aralık eklenince rotasyon kendiliğinden oradan devam eder.
- Ayarlar Başlat'a basılınca (çalışırken değişince de) doğrulanır. Durmuş rotasyon çakışma kontrolünde sayılmaz. Araştırılmamış birim engel değil (oyunda satın alınabiliyor): günlüğe bilgi düşer, kışla basamıyorsa elle alırsın; şehirde yeterince olunca saldırı gider.

## Seviye tablosu
Paneldeki **Seviye tablosu** düğmesi tabloyu açar. Askerler seviye seviye değil, **köy tipine göre aralık aralık** girilir: 1-9, 10-19, 20-29. Her aralıkta köyün kralı, savaş alanı ve barbar birlikleri değişir (wiki: 1-9 mini alan, sadece sopalılar; 10-19 küçük alan, sur 1-8, koçbaşı; 20-29 küçük alan, sur 10-18, baltacılar). **30-39 ve üstü şimdilik kapalı**: aralık eklenemez, rotasyonlar en fazla 29. seviyeye kadar vurur. Aralığın **bütün seviyelerine aynı askerler** gider; askerler aralığın son seviyesini rahat kesecek kadar yazılır (bol asker = az kayıp). Yükseltme durumu gibi otomatik bir hesap yoktur.

- **+ Aralık ekle:** silinmiş bir aralığı (en fazla 20-29'a kadar) son aralığın askerleriyle geri ekler. ✕ ile aralık silinir.
- Her aralıkta **+ birim** ile istediğin kara birimini ekleyip sayısını yazarsın; birimin yanındaki ✕ onu çıkarır.
- **Kayıp:** her birimin yanında, o birimden saldırı başına ölmesi beklenen sayı; asker havuzu bu kadar fazlasını basar ve yoldaki (henüz savaşmamış) askerlerden düşer. **Bot bunu kendisi doldurur:** her ana saldırının askerleri dönüş yolundayken hareket listesinden sağ kalanlar okunur, ölenler (gönderilen − dönen) günlüğe yazılır ve saklanır (`ikabot.barbar.losses.v1`, son 60 ölçüm). Aralığın kaybı, o aralıktaki son 5 ölçümde her birimden ölenlerin en büyüğü olur (aralığa hep aynı askerler gider, üst seviyeler daha çok kayıp verir; eksik basmaktansa biraz fazla). Kayıp ölçülünce asker havuzu hemen kontrol edilir ve ölecekleri önceden basar. Elle de değiştirilebilir, sonraki ölçüm üzerine yazar; hiç ölçülmemiş birimin (sonradan eklenen) elle girilen değeri korunur. Aralık başlığında kaç ölçüm olduğu görünür. Askerlerin hepsi ölürse dönen hareket olmaz, o saldırı ölçülemez.
- **Ganimet gemisi otomatik**, tabloda yazılmaz: askerlerin yükü + köydeki kaynak (bkz. Akış). Erken gönderimde köy henüz kurulmadığı için yeni seviyenin kaynağı oyunda görünmez; o seviyenin kaynağı bota gömülü tablodan alınır (Ikariam wiki, seviye 1-39; örn. 20. seviye 21.801, 29. seviye 65.000).
- **Köyde kalan mal** için tabloda ayar yok: her zaman şahmerdan taktiği uygulanır (bkz. Akış). Eski "Ek seferler" bölümü kaldırıldı.
- Rotasyonlar 1-9 aralığından başlayıp boşluksuz tanımlı son aralığın sonuna kadar kullanabilir; arada eksik ya da askersiz aralık varsa tablo üstünde uyarı çıkar.
- Değişiklik anında kaydedilir, tüm sekmeler aynı tabloyu kullanır; çalışan rotasyonlar bir sonraki turda yeni değerleri kullanır. **Varsayılana dön** aşağıdaki tabloyu geri yükler.
- **Eski tablodan geçiş:** eski seviye seviye tablo varsa 1-9 aralığı onun 9. seviyesinden alınır (eski kayıp hoplit sayısıdır); Kayıtlı aralık tablosunda 10-19 ve 20-29 askerleri bir kez aşağıdaki düzenle değiştirildi, 30-39 silindi. Mancınık artık kullanılmıyor: kayıtlı tablodaki mancınıklar bir kez havan topuna çevrildi, 10-19 ve 20-29'da havan topu yoksa 12 eklendi. (Mancınık birim listesinde durur.)

**Varsayılan tablo** (10-19 ve 20-29 kullanıcının verdiği düzen; kayıplar başta bilinmiyor, saldırılar döndükçe bot ölçüp kendisi yazar):

| Aralık | Askerler | Kayıp |
|---|---|---|
| 1-9 | 72 hoplit | – |
| 10-19 | 160 buhar devi, 60 kılıç ustası, 35 sülfür tüfekçi, 12 havan topu, 12 hekim, 12 aşçı | – |
| 20-29 | 400 buhar devi, 60 kılıç ustası, 70 sülfür tüfekçi, 12 havan topu, 24 hekim, 24 aşçı | – |

Düzenin mantığı: ön saf tamamen **buhar devi** (kılıç ustası ön safa geçmesin), **kılıç ustası** yan safı tutar, **sülfür tüfekçinin** 3 atımlık cephanesi biter, yedektekiler cephaneyi paylaşıp yerine girer. Surları **havan topu** yıkar (küçük savaş alanının topçu yeri 12). Havan topu ve koçbaşı barbar savaşında ölmez sayılır (barbarın topçusu/uzak menzillisi yok); asker havuzunda kuşatma birimi sayılır. Şahmerdan taktiğinde tek giden şahmerdan da geri döner; asker havuzu onu yoldayken "dönecek" sayar, yenisini basmaz.

## Akış
- **Gönderim zamanı (otomatik, ayarı yok):** Askerler köy toparlandıktan rastgele 30-90 sn sonra varacak şekilde yola çıkar. Gönderim = köyün yeniden kurulacağı an − (limandaki sıra + yükleme + yolculuk). Hepsi oyundan okunur:
  - **Köyün kurulacağı an:** barbar köyü penceresindeki toparlanma sayacı.
  - **Yolculuk:** saldırı formunun hesapladığı süre. Form henüz hiç açılmadıysa 13 dk sayılır (yan ada en fazla ~13 dk); gönderimden 1 dk önce form açılınca oyunun verdiği süreyle yeniden hesaplanır.
  - **Limandaki sıra:** kaynak şehirde yüklenmekte olan kendi seferlerin kalan süresi.
  - **Yükleme:** askerlerin limanda yüklenme süresi. Her ana saldırıdan hemen sonra **oyundan ölçülür** (limanda yüklenen filonun bitişi) ve öğrenilir; sonraki turlar bu süre kadar erken yola çıkar. Ölçüm liman ekranındaki yükleme hızıyla oranlanır, liman yükseltilince hemen yansır. Henüz ölçüm yoksa liman ekranındaki hız kullanılır; o da okunamazsa o tur yükleme 0 sayılır (geç varılır, erken değil) ve gönderimden sonra ölçülür. Ölçüm günlüğe tahminle birlikte yazılır.
- **Rastgelelik:** İstekler arası 0,8-2 sn, varış payı 30-90 sn, asker havuzu kontrolü 15-25 dk, uzun beklemeler en fazla 1 dk kısa. Bir rotasyon zamanı bilinen bir iş yoksa en fazla 30 dk'da bir kontrol edilir.
- Gönderim zamanı gelince tablodaki askerlerin tam sayısı ve ganimet gemileriyle saldırır. Gemi sayısı otomatik: (asker yükü + köydeki kaynak) / gemi kapasitesi, yukarı yuvarlanır (örn. 200 asker yükü + 5000 kaynak, 500'lük gemi → 11 gemi). Köy ayaktayken gönderilirse kaynak oyundan (barbar köyü penceresi, arka planda) okunur. Erken gönderimde köy henüz kurulmadığı için kaynak görünmez; o seviyenin kaynağı bota gömülü tablodan alınır (Ikariam wiki). Yüksek seviyelerde gemi muhtemelen yetmez; kalan kaynağı şahmerdan taktiği alır. Bu kadar gemi boşta değilse beklemez, boştaki gemilerin hepsiyle saldırır; sadece askerleri taşıyacak kadar gemi yoksa gemiler dönene kadar bekler (bot durmaz).
- **Köyde kalan kaynak:** Saldırı kazanılıp köy yıkıldıktan (barbar ordusu yok edildikten) sonra köyde kaynak kaldıysa, ana saldırının askerleri ve gemileri **eve dönene kadar beklenir**. Sonra kalan kaynak oyundan okunur ve **her zaman şahmerdan taktiği** uygulanır (miktar ne olursa olsun, başka yol yok):
  - **Şahmerdan taktiği:** önce **1 şahmerdan** köye yollanır; şahmerdan bu köyün toparlanma süresini uzatır (~4 saat) ve geri döner. Şahmerdan yola çıktıktan rastgele 60-90 sn sonra **30 hoplit + 12 havan topu**, köyde kalan kaynağın tamamını alacak kadar gemiyle gider (boşta o kadar yoksa hepsi). Gemi yetmediyse bu askerler dönünce köy yeniden okunur ve sadece bu son tur (30 hoplit + 12 havan topu) tekrarlanır; şahmerdan tekrar gitmez (bir köy seviyesi için şahmerdan yalnız 1 kez gönderilebilir). Birlik sayıları sabittir, ayarı yoktur. Şahmerdan sadece köy yeniden kurulmadan varabilecekse gider; şahmerdan için 30 hoplit + 12 havan topu da şehirde hazır olmalı. Tekrar turları köy yeniden kurulmadan varıp sıradaki saldırıdan önce dönebilecekse gider. Şahmerdandan sonraki ilk turda köyün toparlanma bitişinin önceki ve yeni hâli günlüğe yazılır (uzamadıysa uyarı).
  - Zaman yetmezse kalan kaynak bırakılır ve günlüğe yazılır. Kaynak bitene kadar gerektiği kadar sefer yapılır, biri dönmeden diğeri gitmez. Otomatik basım açıksa asker havuzu taktiğin askerlerini (1 şahmerdan, 30 hoplit, 12 havan topu) de hazır tutar.
  - **Taktikteki hoplit kaybı (sabit 3):** her turda birkaç hoplit ölüyor; şimdilik tur başına **3 hoplit** kabul edilir (sonra güncellenebilir). Otomatik basım açıksa her tur (30 hoplit + 12 havan topu) gönderilir gönderilmez **3 hoplit hemen kışlaya verilir**; basılamazsa (kaynak, kuyruk) günlüğe yazılır ve asker havuzu sonraki kontrolde tamamlar. Asker havuzu taktik için 30 hoplit hazır tutar ve yoldaki (henüz savaşmamış) taktik askerlerinden 3'ünü "dönecek" saymaz, böylece aynı kayıp iki kez basılmaz. Gerçek kayıp yine dönüş yolunda hareket listesinden okunup günlüğe yazılır (30 − dönen; değeri sonra güncellemek için).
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

## Botları ayrı ayrı açıp kapama
Her panelin başlığında kendi **Açık** tiki var (barbar, inşaat, araştırma, deney, ticari rota). Bu tik botun ana aç/kapa düğmesidir (barbar botunda ayrıca her rotasyonun kendi Başlat/Durdur düğmesi var). Birinin tikini kaldırınca sadece o bot anında durur; diğerleri çalışmaya devam eder. Kapalı botun hiçbir isteği sunucuya gitmez, ayarları ve sırası silinmez; tik tekrar açılınca kaldığı yerden, oyundan taze okuyarak devam eder. Tikler tüm sekmelerde ortaktır ve sayfa yenilense de korunur. Eski sürümde durdurulmuş ve yapacak işi olan bot, güncellemeyle kapalı devralınır (kendiliğinden başlamaz).

## Hatalar
Botlar kendiliğinden durmaz. Hata olunca (bağlantı, oturum düşmesi, captcha, oyunun reddetmesi, başarısız saldırı…) sebep durum satırında kırmızı görünür, günlüğe ve bildirime bir kez yazılır, sonra tekrar denenir: bağlantı hatasında 30 sn'den başlayıp en fazla 5 dk'ya kadar seyrekleşerek, diğer hatalarda 5 dk sonra. Düşman oyuncu hareketinde (saldırı, blokaj vb.) barbar botu hiçbir şey göndermeden 3 dk'da bir bakar; barbarların bize saldırısı engel değildir.
