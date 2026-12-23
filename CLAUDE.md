# CLAUDE.md

Ikariam için Chrome eklentisi olarak çalışan bot (barbar rotasyonu, inşaat sırası, araştırma sırası, deney botu,
ticari rota, üzüm kontrol).
Kullanıcı Türkçe konuşur; arayüz metinleri, günlükler, kod yorumları ve commit mesajları Türkçedir.
Özellikler ve davranışların ayrıntılı tarifi **README.md**'de; bir davranışı değiştirince README'yi de güncelle.

## Mimari
- Bot kodu GitHub Pages'ten sunulur (https://camperfire51.github.io/ikariam-bot/, bu depo, herkese açık).
- Kullanıcılar sadece `loader/` klasöründeki küçük yükleyici eklentiyi kurar (`ikariam-yukleyici.zip` olarak dağıtılır,
  zip depoda değil). `loader/loader.js` her sayfa açılışında `version.json`'ı okur ve listelenen `src/*.js` dosyalarını
  sırayla sayfaya (MAIN world) ekler. `loader/bridge.js` + `popup.js`: eklenti penceresinden modül açıp kapama.
- Tüm dosyalar `window.IkaBot` (kısaca `IB`) nesnesine bağlanan IIFE'lerdir; derleme/bundle/npm yok, saf JS.
- Çekirdek (`modules.json` → `core`):
  - `src/api.js` — sunucuyla konuşma: istek kuyruğu, actionRequest token'ı, tek sekme kilidi, bot başına duraklatma.
  - `src/game.js` — oyun verisini okuma ve işlemler; mümkün olduğunca oyunun kendi formları okunup gönderilir.
  - `src/table.js` — barbar seviye tablosu (localStorage). `src/live.js` — panellerin canlı durum satırı/renkleri.
  - `src/dock.js` — sol alttaki bot çubuğu, 📋 Günlük kopyalama. `src/update.js` — "Bot güncellemesi var" uyarısı.
- Modüller: barbar (`rotation.js`, `ui.js`), inşaat (`build.js`, `build-ui.js`), araştırma (`research.js`,
  `research-ui.js`), deney (`deney.js`, `deney-ui.js`), ticaret (`ticaret.js`, `ticaret-ui.js`), üzüm (`uzum.js`, `uzum-ui.js`). Botlar birbirinden bağımsızdır, sadece istek katmanını paylaşır.
- Yeni bot eklerken: `IB.BOTS` (`src/api.js`, Açık tiki) ve `src/dock.js`'teki `BOTS` listesine de ekle.
- Kalıcı durum oyun sayfasının localStorage'ında, `ikabot.*` anahtarlarıyla tutulur.
- Kök `manifest.json` eski yöntemle yerel eklenti olarak da yüklenebilir; dosya listesinin asıl kaynağı odur.

## Yeni dosya eklerken
`manifest.json` → `content_scripts[0].js` listesine (yükleme sırasına dikkat) ve `modules.json`'da ya `core`'a ya da
tam olarak bir modüle ekle. `release.js` ikisinin tutarlı olduğunu kontrol eder.

## Yayınlama (önemli)
- Test kanalı / staging **yok** ve istenmiyor (kullanıcı açıkça reddetti). Değişiklikler doğrudan herkese gider.
- Bot koduna (`src/`, `manifest.json`, `modules.json`) dokunan her değişiklik bitince, sormadan yayınla:
  `node release.js "ne değişti (Türkçe, kullanıcının anlayacağı dille)"`
  Bu `version.json`'ı yeni sürüm numarası ve dosya listesiyle yazar, `git add -A`, commit (`Sürüm YYYY.MM.DD-HHMM: ...`)
  ve push yapar. Sonra kullanıcıya açık oyun sekmelerinde "Bot güncellemesi var → Yenile" çıkacağını söyle
  (10 dk'da bir bakılır; sayfayı yenilemek de yeter).
- Sadece belge/araç değişikliği (README, CLAUDE.md vb.) için `release.js` gerekmez; normal commit + push yeterli.
- `loader/` değişirse kullanıcılar yükleyiciyi yeniden kurmalı; `loader/manifest.json` sürümünü artır ve yeni zip gerekir.
- Depo herkese açık ve buradaki kod herkesin oyununda çalışır: şifre, oturum bilgisi, kişisel veri koyma.

## Hata ayıklama
- **Sahte oyun sayfası (`test/sahte-oyun.js`):** `node test/sahte-oyun.js` → http://localhost:8765 (bu makinede
  `.claude/launch.json`'da "sahte-oyun" olarak tanımlı; tarayıcı panelinde `preview_start`). manifest'teki bütün
  `src/*.js` dosyalarını sahte `ikariam.model` ile yükler; oyun istekleri boş yanıt alır. Panellerin kurulması,
  tıklamalar ve yükleme hataları (`window.__errors`) böyle denenir. Oyun verisi yoktur: botların oyunla konuşan
  kısmı burada denenemez. UI'a ya da yükleme sırasına dokunan her değişiklikten sonra burada açıp `__errors`'a bak.
- Oyunun gerçek davranışı için test ortamı yok. Kullanıcıdan bot çubuğundaki **📋 Günlük** dökümünü iste (bütün botların
günlükleri, canlı durumları, ayarları; gerekiyorsa akademi ekranının ham HTML'i). Botlar her kontrolde durumu
oyundan taze okur, kendi kaydına güvenmez; bu ilkeyi koru.

## Açık notlar
- **Barbar rotasyonlarında Başlat/Durdur** (`cfg.enabled`, `Rotation.running`, `Manager.start/stop` in `src/rotation.js`):
  rotasyon sadece Başlat'a basılınca çalışır; yeni rotasyon durmuş gelir. `enabled` alanı olmayan eski kayıtta ayarı seçili
  rotasyon çalışıyor sayılır (`cfgOf`, kullanıcı isteği: güncellemede çalışanlar durmasın). Diğer botlarda Başlat/Durdur yok,
  sadece Açık tiki.
- **Ana saldırı kayıpları otomatik ölçülüyor, canlıda henüz doğrulanmadı** (`measureMainLoss` in `src/rotation.js`,
  `IB.recordLoss`/`IB.applyMeasuredLosses` in `src/table.js`, anahtar `ikabot.barbar.losses.v1`): dönüş yolundaki
  ordu (`isFleetReturning`, bu adadan, sadece gönderilen birimler) okunur, kayıp = gönderilen − dönen. Son ölçüm doğrudan o seviyenin
  kaybı olur, ortalama/en büyük yok (kullanıcı isteği; kullanıcı artık elle saldırmıyor, bot her seviyeyi kendisi ölçsün).
  Sadece doğruluğu bilinen kayıp elle/koddan yazılır, gerisi botun ölçümünü bekler (29. seviye bu yüzden boş). Günlükte
  "Seviye N kaybı (oyundan ölçüldü)" satırı çıkmıyorsa Günlük dökümünü iste.
- **Barbar asker tablosu seviye seviye** (`src/table.js`, anahtar `ikabot.barbar.levels.v1`): kullanıcı isteğiyle aralık
  tablosundan (`ikabot.barbar.tiers.v1`, artık kullanılmıyor) geri dönüldü. 1-29 dolu: 20-29 oyunun savaş raporlarından (`REPORT_ROWS`, kullanıcı isteği). 1-19 eski seviye tablosu
  (`ikabot.barbar.table.v1`) ya da varsayılan: buhar devi + 10. seviyeden itibaren 12 havan topu. Seviye sınırı yok (kullanıcı isteği, `IB.MAX_LEVEL` kaldırıldı); saldırı sadece tabloda askeri tanımlı seviyeye gider,
  köy tabloda olmayan seviyedeyse bekler (`waitingTable`, tablo değişince `IB.onTableChange` ile hemen tekrar bakılır;
  `IB.missingLevels` aradaki eksikler). `IB.villageLoot` 39. seviyeye kadar, üstü 0.
  Köy ayaktayken gemi yetmezse dönüş yolundaki kendi filolarından en fazla 30 dk (`SHIP_WAIT_MAX`, `st.shipWait`) içinde
  dönecekler beklenir (kullanıcı isteği); erken gönderimde beklenmez.
  Mancınık oyunda artık kullanılmıyor (havan topu); listede kalsın, silme. **Kuşatma birimleri (`IB.SIEGE_UNITS`: havan topu,
  şahmerdan, mancınık) bot tarafından HİÇ basılmaz ve kayıpları yazılmaz** (kullanıcı isteği, 2026-12-12: asker havuzu yanlışlıkla
  basmıştı; sebebi kesin bilinmiyor, muhtemelen savaştaki/başka hareketteki birimlerin sayılmaması). Eksikse sadece uyarı. Ganimet gemisi elle girilmez, tam (asker yükü + kaynak) / 500
  yukarı yuvarlanır. Erken gönderimde o seviyenin oyunda görülmüş gerçek kaynağı (`IB.expectedLoot`/`IB.recordVillageLoot`,
  `ikabot.barbar.loot.v1`; `observeLoot`/`learnLoot` in `src/rotation.js`: köy kurulup askerler varınca okunur) kullanılır;
  hiç görülmediyse wiki tablosu (`IB.villageLoot`). Kullanıcı isteği (2026-12-13): ezbere değil gerçek kaynağa göre, erken
  gönderim kalsın, öğrensin. Canlıda doğrulanmadı (savaş sürerken köy penceresinde kaynağın göründüğü varsayılıyor). Kayıp birim başına (`losses: {birim: sayı}`).
- **Örslü/örssüz kayıp ve örs durumu canlıda henüz doğrulanmadı** (`forgeVerdict`/`measureMainLoss`/`noteAttackTimes`/
  `Manager.forgeNow`/`forgeCities` in `src/rotation.js`, `G.templeState`/`G.isForgeIsland` in `src/game.js`, anahtar
  `ikabot.barbar.forge.v1`). Kayıplar iki sütunda: `losses` örssüz (eski kayıtların hepsi, kullanıcı isteği), `lossesForge`
  örslü; kayıp günlüğünde `forge: true`. Kayıp elle girilemez (kullanıcı isteği). Örs savaşın ortasında başlayıp bittiyse ölçüm
  hiçbir yere yazılmaz. Örs şehri: tapınaklı ve adasının harikası 1 numara (Hephaistos) ya da adı uyan; tapınak ekranındaki
  countdown alanlarının hangisinin etkinlik, hangisinin bekleme olduğu alan adından/iki sayaçta kısa olandan tahmin ediliyor;
  anlaşılamazsa `active: null` ve ham ekran `forge.v1.dump`'a. Sorun çıkarsa Günlük dökümünü iste.
  Süre verisi (`IB.recordAttackTime`/`IB.levelTimes`/`IB.forgePlan` in `src/table.js`, anahtar `ikabot.barbar.times.v1`):
  veri ve tablo için plan hesabı (`IB.forgePlan`).
- **Örs + Poseidon otomatik basma canlıda henüz doğrulanmadı** (`Manager.wonderTick`/`wonderPlan`/`fireWonder`/`rotationEnds`/
  `cycleModel`, `Rotation.expectedEnd` in `src/rotation.js`; `G.activateWonder`, `G.isPoseidonIsland`, `templeState().ready/act`
  in `src/game.js`; tikler `ikabot.barbar.wonderAuto.v1`, varsayılan açık). Kullanıcı isteği: mucize barbar botuyla paralel
  hesaplansın, rotasyonun EN SON turlarına yetsin: son seviyenin savaşının tahmini bitişi E − mucize süresi anında basılır
  (örn. 24 sa rotasyon, 20 sa örs → 4. saatte). Birden fazla rotasyonda en önce biten; birden fazla tapınaklı şehirde
  art arda. Süre sabit (kullanıcı: örs her basışta 1 gün, Poseidon 4 saat; `WONDERS[].dur`), ölçülmez. Bekleme süresi
  oyundan: tapınak sayaçları (`readyAt` in `wonderPlan`), basınca bekleme uzunluğu `forge.v1` → `cd`'ye. Açıklama
  rotasyonun kalanının örslü/örssüz kısmını yazar (kullanıcı isteği).
  Tahminler: basma isteği action=CityScreen&function=activateWonder (ekranda bağlantı/form bulunursa o),
  basılabilirlik `js_WonderViewButton.buttonState === 'enabled'`, Poseidon harika numarası 7 (ad okunamazsa). Sorun çıkarsa
  Günlük dökümündeki `ikabot.barbar.forge.v1` (`actDump`, `pdump`, `plans`) iste.
- **Barbar şahmerdan taktiği canlıda henüz doğrulanmadı** (`followUp`/`startTactic`/`tacticAfterRam`/`tacticRound` in
  `src/rotation.js`). Ana saldırı dönünce köyde kaynak kaldıysa **her zaman** (miktar ne olursa olsun; eski "Ek
  seferler" seçeneği kullanıcı isteğiyle kaldırıldı, geri getirme): 1 şahmerdan (köyün süresini uzatır, geri döner; tekrar basılmaz),
  60-90 sn sonra 30 hoplit + 12 havan topu (sayılar sabit, değiştirilemez, kullanıcı isteği), gemi yetmezse son tur tekrarlanır.
  Canlıda taktik çalışıyor, hoplitlerden bazıları ölüyor. Kayıp tahmin edilmez (kullanıcı isteği; eski sabit 3 hoplit
  kaldırıldı): önce savaş olur, dönüş yolunda ölçülür (`measureTacticLoss`, `ikabot.barbar.tacticLoss.v1`) ve tam ölen kadar
  hemen basılır (`trainTacticReplacement(lost)`, tur başına bir kez). Asker havuzu yoldaki taktik askerinin hepsini dönecek sayar. `isFleetReturning` ile dönüş
  tespiti canlıda doğrulanmadı; günlükte "taktik N. tur kaybı" satırı çıkmıyorsa Günlük dökümünü iste.
  Canlıda görüldü (2026-12-08): şahmerdandan sonra toparlanma sayacı uzamıyor, süresi geçince kayboluyor ama köy kurulmuyor
  ("bug"). Bu yüzden `tacticRound` sayaca/sıradaki saldırıya bakmadan, köyde mal kaldıkça tur gönderir (kullanıcı isteği; eski
  `tripFits`/`gaveUp` kaldırıldı). Sorun çıkarsa Günlük dökümünü iste.
- **Sömürgede liman kurma canlıda henüz doğrulanmadı** (`buildPorts` in `src/rotation.js`, `G.buildingGround`/
  `G.constructBuilding` in `src/game.js`). Yükseltme inşaat botuyla aynı istek (`G.upgradeBuilding`). Yeni liman:
  view=buildingGround ekranında `function=build` içeren bağlantı aranır, `<li>` sınıfında `port` olanın parametreleri
  POST edilir. Boş deniz arsası: bina sınıfında `buildingGround` + `sea` ya da yer 1/2. Liman seçeneği bulunamazsa
  günlüğe arsa ekranının metni yazılır.
- **Deney botu canlıda henüz doğrulanmadı.** Deney isteği, bir arkadaşın Günlük dökümündeki gerçek HTML'den kuruldu:
  akademide `form#accelResearchForm` (action=CityScreen, function=buyResearch, useAthenasScroll, payWithAmbrosia,
  cityId, position), içinde iki `.experiment` kutusu; `conductExperiment(0)` = "Deney yap" (kristal),
  `conductExperiment(1)` = Athena'nın parşömeni (ambrosia ile satın alınabilir — asla seçilmez). Maliyet `.cost-info`
  içinde, bekleme ~4 saat. Bot (`experimentForm` in `src/game.js`, `G.doExperiment`) formu useAthenasScroll=0 ve
  payWithAmbrosia=0 zorlanarak POST eder. Kullanıcının kendi hesabında Deneyler araştırması yok. Doğrulanmamış:
  bekleme süresinde ekranın nasıl göründüğü ve POST yanıtı. Sorun çıkarsa Günlük dökümünü ve `ikabot.deney.log`'u iste.
- **Ticari rota botu canlıda henüz doğrulanmadı.** Taşıma isteği oyunun formundan kuruluyor (`G.transportForm`/
  `G.sendTransport` in `src/game.js`): view=transport, form action=transportOperations,
  function=loadTransportersWithFreight; cargo_resource / cargo_tradegood1..4, transporters = ceil(miktar / gemi kapasitesi),
  premium/jet/ambrosia/price alanları 0 zorlanır. Gemi kapasitesi `ship_capacity` vb. betik değişkeninden okunuyor
  (okunamazsa 500 sayılır ve günlüğe form alan adları yazılır). Sorun çıkarsa Günlük dökümünü ve `ikabot.ticaret.log`'u iste.
- **Üzüm kontrol botu canlıda henüz doğrulanmadı** (`src/uzum.js`, anahtar `ikabot.uzum.v1`: `{sourceId, sourceName, cities}`).
  Şehrin üzümü `G.city`'nin döndürdüğü `wine`'dan (`wineOf` in `src/game.js`: başlıktaki `currentResources['1']`,
  `wineSpendings` saatlik, `producedTradegood === 1` ise `tradegoodProduction × 3600` düşülür). Yoldaki üzüm
  `G.incomingWine(snapshot.movements, hedef)` (kendi, dönmeyen nakliyat, `resources` içinde `wine` sınıfı). Kural (kullanıcı
  isteği): stok + yoldaki < 12 saatlik tüketim → 24 saatlik tüketim, 500'lük gemilere yukarı yuvarlanarak gönderilir; kaynak
  kendi 12 saatini tutar. Tek kaynak şehir seçimi benim tasarım kararım. Doğrulanmamış: `wineSpendings`'in gerçek tüketim
  (şarap presi indirimi dahil) olduğu, hareket listesindeki üzüm sınıfı. Sorun çıkarsa Günlük dökümünü ve `ikabot.uzum.log`'u iste.
- **Taverna optimum şarap canlıda henüz doğrulanmadı** (`tavernCheck` in `src/uzum.js`, `townHallOf`/`G.tavern`/`G.setTavern`
  in `src/game.js`; ayar `tavern` in `ikabot.uzum.v1`, teşhis `ikabot.uzum.tavernDump`). Kural (kullanıcı isteği): belediyede
  yer varsa (nüfus < en fazla) en yüksek seviye; doluysa net memnuniyeti >= 0 tutan en düşük seviye. Belediye değerleri
  `G.city`'nin zaten açtığı townHall şablonundan, `js_TownHall…` alan adları desenle aranarak okunuyor (tahmin:
  OccupiedSpace, MaxInhabitants, HappinessLargeValue, WineBoniServeBonusValue). Taverna formu: function'da "wine" geçen
  (tahmin assignWinePerTick) ya da `amount` alanlı form, select'in seçenek sırası = seviye. Seviye başına katkı
  katkı/seviye'den ölçülür (yoksa 60, doğrusal varsayım). Güvenlik: okunamayan değerde dokunmaz, katkı okunamazsa düşürmez.
  Sorun çıkarsa Günlük dökümündeki `ikabot.uzum.tavernDump`'ı iste.
