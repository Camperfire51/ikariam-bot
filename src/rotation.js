// Barbar saldırı botu: aynı anda birden fazla rotasyon.
// Her rotasyon bir barbar sömürgesinin adasındaki köyü seviye tablosunun son seviyesine kadar vurur, sonra uyarı verip bekler
// (sömürge silme/kurma elle yapılır). Tek bir zamanlayıcı, zamanı gelen rotasyonları sırayla çalıştırır;
// böylece istekler çakışmaz ve her gönderimden önce asker/gemi durumu taze okunur.
// Her rotasyonun kartında Başlat/Durdur düğmesi var: Başlat'a basılmamış rotasyon hiçbir şey göndermez, asker basmaz.
// Paneldeki Açık tiki bütün barbar botunu ayrıca kapatır (rotasyonların Başlat/Durdur durumu korunur).
// Hiçbir hata botu durdurmaz; sorun günlüğe/bildirime bir kez yazılır ve birkaç dakika sonra tekrar denenir.
(() => {
  const IB = window.IkaBot;
  const G = IB.game;
  const { GameError } = IB;

  const KEY = 'ikabot.barbar.v2';
  const OLD_KEY = 'ikabot.barbar.v1';
  const LOG_KEY = 'ikabot.barbar.log';
  const LOCK_KEY = 'ikabot.barbar.lock';
  const FORGE_KEY = 'ikabot.barbar.forge.v1';
  const FORGE_SCAN_MS = 12 * 3600000; // örslü adada tapınaklı şehirlerin taranma aralığı
  const FORGE_STATE_SEC = 1800; // çalışan rotasyon varken örs durumu en az bu aralıkla tazelenir (panel için)
  // ---------- Mucize planı (örs + Poseidon otomatik basma, bkz. Manager.wonderTick) ----------
  // Kullanıcı isteği: mucize rotasyonun EN SON turlarına yetecek şekilde basılır. Rotasyonun son seviyesinin savaşının
  // bitişi (E) ölçülen tur sürelerinden tahmin edilir; mucizenin süresi (D, basılabilir şehirlerinki toplanır) kadar önce
  // (E − D) basılır. Örn. rotasyon 24 sa, örs 20 sa: ilk 4 saat basılmaz, 4. saatte basılır, son 20 saati kapsar.
  const WONDER_AUTO_KEY = 'ikabot.barbar.wonderAuto.v1'; // { forge: bool, poseidon: bool }, varsayılan açık
  const WONDER_MIN_LEFT = 3600; // rotasyonun son savaşına bundan az kaldıysa basılmaz (mucize boşa gider)
  const WONDER_RECHECK_SEC = 1800;
  const WONDERS = [
    { key: 'forge', name: 'Örs', icon: '⚒', dur: 86400, stateKey: 'state', scanKey: 'cities', match: (isl) => G.isForgeIsland(isl) },
    { key: 'poseidon', name: 'Poseidon', icon: '🔱', dur: 4 * 3600, stateKey: 'pstate', scanKey: 'poseidon', match: (isl) => G.isPoseidonIsland(isl) },
  ];
  const fmtWhen = (sec) =>
    new Date(sec * 1000).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const fmtHours = (sec) => {
    const m = Math.round(Math.max(0, sec) / 60);
    return m >= 60 ? Math.floor(m / 60) + 'sa' + (m % 60 ? ' ' + (m % 60) + 'dk' : '') : m + 'dk';
  };
  const STOCK_CHECK_MS = [900000, 1500000]; // asker havuzunun düzenli kontrol aralığı: rastgele 15-25 dk
  const SPEAR_CHECK_MS = [1800000, 3000000]; // sömürgedeki mızrakçılara bakma aralığı: rastgele 30-50 dk
  // Bir rotasyonun iki kontrolü arasındaki en uzun bekleme. Zamanı bilinen işler (gönderim anı, dönen gemiler)
  // tam vaktinde yapılır; bu sınır sadece arada boşuna bakılmasını önler.
  const MAX_WAIT_SEC = 1800;
  const AHEAD_ROUNDS = 3; // asker havuzu: sıradaki saldırı dahil bu kadar turun askeri, tur başına bir kışla emriyle basılır
  const QUEUE_MAX = 3; // kışla kuyruğu en fazla 3 emir alır
  const MAX_PORTS = 2; // bir şehirde en fazla 2 ticaret limanı olur
  // Köy ayaktayken (acele yok) gemi yetmezse, bu süre içinde dönecek kendi gemilerimiz beklenir (kullanıcı isteği).
  const SHIP_WAIT_MAX = 30 * 60;
  const FOLLOW_MARGIN = 180; // köydeki kaynağa giden seferler köy yeniden kurulmadan en az bu kadar önce varmalı
  // Şahmerdan taktiği (bkz. followUp): sayılar SABİT, ayar değil, değiştirilmez (kullanıcı isteği):
  // 1 şahmerdan köye gider (köyün toparlanma süresini uzatır) ve geri döner; 30 hoplit + 12 havan topu kalan malı alır.
  const TACTIC_RAM = Object.freeze({ '307': 1 }); // 1 Şahmerdan: köyün toparlanma süresini uzatır, geri döner
  const TACTIC_UNITS = Object.freeze({ [IB.HOPLITE]: 30, '305': 12 }); // 30 Hoplit + 12 Havan topu: kalan kaynağı alır
  // Taktiğin 30 hoplitinden her turda birkaçı ölüyor. Önceden tahmin edilmez (kullanıcı isteği): önce savaş olur, askerler
  // dönüş yoluna çıkınca hareket listesinden kaç tanesinin öldüğü okunur ve tam o kadar asker hemen kışlaya verilir
  // (bkz. measureTacticLoss, trainTacticReplacement). Ölçüm günlüğe yazılır ve saklanır.
  const TACTIC_LOSS_KEY = 'ikabot.barbar.tacticLoss.v1';
  const TACTIC_LOSS_KEEP = 5;
  const readTacticLosses = () => {
    try {
      const v = JSON.parse(localStorage.getItem(TACTIC_LOSS_KEY) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) {
      return [];
    }
  };
  // Hareket taktiğin ordusu mu: sadece hoplit + havan topu, 12 havan topu, en fazla 30 hoplit.
  const isTacticArmy = (units) => {
    const ids = Object.keys(units);
    return (
      ids.length > 0 &&
      ids.every((id) => id in TACTIC_UNITS) &&
      units['305'] === TACTIC_UNITS['305'] &&
      (units[IB.HOPLITE] || 0) <= TACTIC_UNITS[IB.HOPLITE]
    );
  };
  // Yan adaya yolculuk süresi oyunun saldırı formundan okunur; form henüz hiç açılmadıysa bu değer kullanılır
  // (barbar sömürgesi yan adada, yolculuk en fazla ~13 dk).
  const JOURNEY_DEFAULT = 13 * 60;

  // ---------- Örs (Hephaistos'un Demirhanesi mucizesi) ----------
  // Ana saldırının kaybı örslü ve örssüz ayrı yazılır (bkz. IB.recordLoss). F0: gönderimden hemen sonra okunan örs
  // durumu, F1: askerler dönüş yolundayken okunan (bkz. Manager.forgeNow). arriveAt: tahmini varış (savaşın başı),
  // battleEnd: askerlerin dönüş yoluna çıktığı an (eve varış − yolculuk). Örs savaşın tamamında etkinse örslü, hiç
  // etkin değilse örssüz; savaşın ortasında bittiyse ya da basıldıysa ölçüm geçersizdir, hiçbir yere yazılmaz
  // (kullanıcı isteği). Varış tahmin olduğu için varışın ±5 dk'sında biten örs de geçersiz sayılır.
  // Döner: { forge: true|false } ya da { invalid: sebep }.
  const FORGE_MARGIN = 300;
  // acts: botun bastığı mucizeler ({ kind, at, until }): saldırı yoldayken bot örsü bastıysa ve örs savaştan önce
  // başlayıp savaşın sonuna kadar sürdüyse savaş örslüdür.
  function forgeVerdict(F0, F1, arriveAt, battleEnd, acts) {
    if (!F1 || F1.error) return { invalid: 'örs durumu okunamadı' + (F1 && F1.error ? ` (${F1.error})` : '') };
    if (F1.cities === 0 && (!F0 || F0.cities === 0)) return { forge: false }; // örslü adada tapınaklı şehir yok
    if (!F0 || F0.error) {
      // Gönderimde okunmamış (bu özellikten önce gönderilmiş saldırı): şimdi örs etkin değilse ve hiç sayaç yoksa
      // (yakın zamanda basılmamış) örssüzdür.
      if (F1.active === false && !F1.ends.some((e) => e > F1.at)) return { forge: false };
      return { invalid: 'gönderim anındaki örs durumu bilinmiyor' };
    }
    if (F0.active === null || F1.active === null) return { invalid: 'örs durumu tapınak ekranından anlaşılamadı' };
    const near = (a, b) => Math.abs(a - b) <= 5;
    const fresh = F1.ends.some((e) => e > F0.at && !F0.ends.some((x) => near(x, e)));
    if (F0.active && F0.until >= battleEnd + 60) return { forge: true };
    if (F0.active && F0.until > arriveAt - FORGE_MARGIN) return { invalid: `örs savaşın ortasında bitti (${fmtTime(F0.until)})` };
    if (!F0.active) {
      const a = (acts || []).find(
        (x) => x.kind === 'forge' && x.at >= F0.at - 5 && x.at <= arriveAt - FORGE_MARGIN && x.until >= battleEnd + 60
      );
      if (a) return { forge: true };
    }
    if (F1.active || fresh) return { invalid: 'örs, saldırı yoldayken ya da savaş sırasında basıldı' };
    return { forge: false };
  }

  const CFG_DEFAULTS = {
    originId: null,
    originName: null,
    colonyId: null,
    colonyName: null,
    targetIslandId: null,
    targetIslandName: null,
    autoTrain: true,
    sendSpearmen: true, // sömürgede basılan mızrakçıların hepsi kaynak şehre yollanır
    buildPorts: true, // sömürgede odun yettikçe ticaret limanları kurulur/yükseltilir (dengeli, 1-1)
    enabled: false, // kartta Başlat'a basılınca true, Durdur'a basılınca false
  };

  // Kayıttaki ayarlar. Başlat/Durdur gelmeden önceki kayıtta 'enabled' yok: o zaman kaynak şehri ve sömürgesi
  // seçili rotasyon çalışıyordu; güncellemeden sonra da çalışmaya devam eder.
  const cfgOf = (c) => {
    const cfg = { ...CFG_DEFAULTS, ...(c || {}) };
    if (!c || !('enabled' in c)) cfg.enabled = !!(cfg.originId && cfg.colonyId);
    return cfg;
  };

  const ST_DEFAULTS = {
    status: 'Bekliyor',
    nextAt: null, // ms
    lastAttack: null,
    lastLooted: null,
    nextLevel: null, // sadece bilgi amaçlı; kararlar her seferinde oyundan okunan seviyeyle verilir
    notified: {},
    error: null, // son hata (giderilene kadar); aynı hata günlüğe bir kez yazılır
    journey: null,
    shipCapacity: null,
    // Oyunda ölçülen yükleme (bkz. learnLoading): { originId, perMin: ağırlık / gerçek süre (dk başına),
    // factor: gerçek süre / liman ekranından hesaplanan, weight, sec, at }. Her ana saldırıdan sonra yeniden ölçülür.
    loadLearned: null,
    followUpGaveUp: null, // bu toparlanmada kalan kaynaktan vazgeçildi (şahmerdan varamaz / zaten gönderildi)
    tactic: null, // şahmerdan taktiği: { level, stage: 'ram'|'plunder', ramSentAt, ramArrive, plunderAt, cdBefore, count, ... }
    ramLevel: null, // şahmerdanın gönderildiği son köy seviyesi: bir seviye için şahmerdan yalnız 1 kez gider
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const fmtTime = (sec) => new Date(sec * 1000).toLocaleTimeString('tr-TR');
  const fmtDur = (sec) => {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return (h ? h + 'sa ' : '') + (h || m ? m + 'dk ' : '') + s + 'sn';
  };
  IB.fmtTime = fmtTime;
  IB.fmtDur = fmtDur;

  // ---------- Günlük ve bildirim ----------

  const listeners = new Set();
  IB.onChange = (fn) => listeners.add(fn);
  const emit = () => listeners.forEach((fn) => { try { fn(); } catch (e) {} });

  IB.getLog = () => {
    try {
      return JSON.parse(localStorage.getItem(LOG_KEY)) || [];
    } catch (e) {
      return [];
    }
  };

  IB.log = (msg, level = 'info') => {
    const entries = IB.getLog();
    entries.push({ t: Date.now(), level, msg });
    while (entries.length > 400) entries.shift();
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify(entries));
    } catch (e) {}
    console.log('[IkaBot]', msg);
    emit();
  };

  // ---------- Tek sekme kilidi (iki sekme aynı anda saldırı göndermesin) ----------

  const lock = IB.tabLock(LOCK_KEY);

  // ---------- Tek bir rotasyon ----------

  class Rotation {
    constructor(data, mgr) {
      this.id = data.id;
      this.cfg = cfgOf(data.cfg);
      this.st = { ...ST_DEFAULTS, ...(data.st || {}) };
      this.mgr = mgr;
    }

    toJSON() {
      return { id: this.id, cfg: this.cfg, st: this.st };
    }

    get label() {
      const island = this.cfg.targetIslandName ? ' ' + this.cfg.targetIslandName.split(' [')[0] : '';
      return `R${this.id}${island}`;
    }

    get others() {
      return this.mgr.rotations.filter((r) => r !== this);
    }

    log(msg, level) {
      IB.log(`[${this.label}] ${msg}`, level);
    }

    save() {
      this.mgr.save();
    }

    setStatus(text) {
      if (this.st.status !== text) {
        this.st.status = text;
        this.save();
      }
    }

    // Kaynak şehir ve sömürge seçilmiş mi.
    get configured() {
      return !!(this.cfg.originId && this.cfg.colonyId);
    }

    // Çalışıyor: ayarı seçili ve Başlat'a basılmış (Durdur'a basılmamış). Açık tiki ayrıca bakılır (IB.isPaused).
    get running() {
      return this.configured && !!this.cfg.enabled;
    }

    // Kullanıcının kartta değiştirebildiği ayarlar; değişince ayarlar yeniden doğrulanır.
    cfgKey() {
      const c = this.cfg;
      return [Number(c.originId), Number(c.colonyId), !!c.autoTrain, !!c.sendSpearmen].join('|');
    }

    // Ayarlar bu sekmede doğrulandı mı (sayfa açılınca her rotasyon bir kez, oyundan taze okunarak doğrulanır).
    get ready() {
      return this.running && this._prepared === this.cfgKey();
    }

    // Ayarları doğrular ve rotasyonu çalışmaya hazırlar. Geçersizse hata atar; döngü sonra tekrar dener.
    async activate() {
      this.setStatus('Ayarlar doğrulanıyor…');
      const key = this.cfgKey();
      const cfg = await this.prepare(this.cfg);
      // Doğrulama sürerken kartta ayar değişti ya da Durdur'a basıldı: bu sonuç eskidir (kullanıcının yeni seçimini
      // ezmesin). Yeni ayar bir sonraki turda doğrulanır.
      if (this.cfgKey() !== key || !this.running) return;
      // Kaynak şehir ya da sömürge değiştiyse eski saldırı/eğitim kayıtları bu kuruluma ait değildir.
      const setupKey = `${cfg.originId}:${cfg.colonyId}`;
      this.cfg = cfg;
      if (this.st.setupKey !== setupKey) this.st = { ...clone(ST_DEFAULTS), setupKey, error: this.st.error };
      // Kaldırılan sömürge kurulumu özelliğinden kalmış olabilecek alanlar.
      delete this.st.phase;
      delete this.st.pending;
      delete this.st.setup;
      delete this.cfg.colonyAuto;
      delete this.cfg.autoSetup;
      // Kaldırılan yükseltmeli/yükseltmesiz ve koçbaşı→mancınık ayarlarından kalmış olabilecek alanlar.
      delete this.cfg.troopMode;
      delete this.cfg.resolvedTroopMode;
      delete this.cfg.catapult;
      delete this.cfg.sendSwordsmen;
      delete this.st.followUp; // kaldırılan ek sefer özelliğinin kaydı
      delete this.cfg.maxLevel; // kaldırılan "Max barbar seviyesi" ayarı: sınır artık seviye tablosunun son seviyesi
      this.st.notified = {};
      this.st.nextAt = 0;
      this._prepared = this.cfgKey();
      this.save();
      this.log(
        `Etkin: ${cfg.originName} → ${cfg.colonyName}, hedef: ${cfg.targetIslandName}, seviye tablosunun sonuna (${IB.maxTableLevel()}) kadar; askerler seviye tablosundaki gibi gider.`
      );
    }

    // Hata: rotasyon durmaz. Durum satırına yazılır, aynı hata günlüğe ve bildirime bir kez düşer, sonra tekrar denenir.
    fail(e, waitSec) {
      const msg = (e && e.message) || String(e);
      if (this.st.error !== msg) {
        this.st.error = msg;
        const serious = e instanceof GameError && (e.kind === 'safety' || e.kind === 'global');
        this.log(`Hata: ${msg} — ${Math.ceil(waitSec / 60)} dk sonra tekrar denenecek (bot durmuyor).`, serious ? 'error' : 'warn');
        IB.notify(`Barbar botu: sorun var, tekrar deneniyor (${this.label})`, msg);
      }
      this.st.status = `Hata: ${msg} — tekrar denenecek.`;
      this.save();
    }

    recovered() {
      if (!this.st.error) return;
      this.st.error = null;
      this.log('Sorun giderildi, devam ediliyor.');
      this.save();
    }

    // Ayarları doğrular (bkz. activate).
    async prepare(input) {
      const originId = Number(input.originId);
      const colonyId = Number(input.colonyId);
      if (!originId || !colonyId) throw new GameError('Kaynak şehir ve barbar sömürgesi seçilmeli.', 'config');
      if (originId === colonyId) throw new GameError('Kaynak şehir ile barbar sömürgesi aynı olamaz.', 'config');
      const tableMax = IB.maxTableLevel();
      if (!tableMax) throw new GameError('Seviye tablosunda askeri tanımlı seviye yok; önce tabloyu düzenle.', 'config');

      // Çakışma sadece doğrulanmış (çalışan) rotasyonlarla aranır; önce doğrulanan rotasyon çalışır,
      // çakışan ikincisi hata gösterip ayarı düzeltilene kadar tekrar dener.
      const active = this.others.filter((o) => o.ready);
      for (const o of active) {
        if (!o.cfg.colonyId) continue;
        if (Number(o.cfg.colonyId) === colonyId) throw new GameError(`Bu sömürge zaten R${o.id} rotasyonunda kullanılıyor.`, 'config');
        if (Number(o.cfg.colonyId) === originId) throw new GameError(`Kaynak şehir, R${o.id} rotasyonunun barbar sömürgesi.`, 'config');
        if (Number(o.cfg.originId) === colonyId) throw new GameError(`Bu şehir R${o.id} rotasyonunun kaynak şehri; sömürge olarak seçilemez.`, 'config');
      }

      const snap = await G.snapshot(originId);
      const origin = await G.city(originId);
      const colony = await G.city(colonyId);
      if (colony.isCapital) throw new GameError('Başkent barbar sömürgesi olarak seçilemez.', 'config');
      if (origin.islandId === colony.islandId)
        throw new GameError('Kaynak şehir barbar adasında olamaz; aksi halde sömürge silinince barbar seviyesi sıfırlanmaz.', 'config');
      if (!G.findBuilding(origin, 'barracks') && input.autoTrain)
        throw new GameError(`Kaynak şehirde (${origin.name}) kışla bulunamadı; otomatik asker basımı yapılamaz. Okunan binalar: ${G.buildingNames(origin)}`, 'config');
      for (const o of active) {
        if (o.cfg.colonyId && Number(o.cfg.targetIslandId) === colony.islandId)
          throw new GameError(`Bu ada zaten R${o.id} rotasyonunun hedefi.`, 'config');
      }

      const island = await G.island(colony.islandId);
      const me = G.avatarId();
      const mineOnIsland = island.cities.filter((c) => c.type === 'city' && c.ownerId === me);
      if (mineOnIsland.length !== 1 || mineOnIsland[0].id !== colonyId)
        throw new GameError('Barbar adasında yalnızca seçilen sömürge bulunmalı.', 'config');

      // Araştırılmamış birim engel değil (oyunda satın alınabiliyor): sadece bilgi verilir. Kışla basamazsa
      // asker havuzu bunu bir kez yazar; birimler elle alınınca rotasyon devam eder.
      const units = await G.units(originId);
      const unresearched = new Set();
      for (let lv = 1; lv <= tableMax; lv++) {
        const p = IB.planForLevel(lv);
        if (!p) continue;
        for (const id of Object.keys(p.units)) if (!units[id] || units[id].amount === null) unresearched.add(id);
      }
      for (const id of Object.keys({ ...TACTIC_RAM, ...TACTIC_UNITS }))
        if (!units[id] || units[id].amount === null) unresearched.add(id);
      if (unresearched.size)
        this.log(
          `Bilgi: ${[...unresearched].map((id) => IB.UNIT_NAMES[id] || id).join(', ')} araştırılmamış görünüyor; kışla basamayabilir, gerekirse elle satın al. Şehirde yeterince olunca saldırı gider.`
        );

      return {
        ...this.cfg,
        originId,
        originName: origin.name,
        colonyId,
        colonyName: colony.name,
        targetIslandId: colony.islandId,
        targetIslandName: `${colony.islandName} [${colony.x}:${colony.y}]`,
        autoTrain: !!input.autoTrain,
        sendSpearmen: !!input.sendSpearmen,
      };
    }

    // Örs şu an etkinse (ve en az 1 saat daha sürecekse) o seviyenin örslü kaybı kullanılır (asker havuzu için).
    plan(level) {
      return IB.planForLevel(level, this.mgr.forgeOn());
    }

    // Mucize planı için: bu rotasyonun son seviyesinin (tablonun son seviyesi) ana savaşının tahmini bitişi (sn).
    // Son gönderilen saldırının varışından başlayıp her seviyenin ölçülen tur süresi eklenir (gecikmiş tahmin şimdiye
    // çekilir). Döner: sn, ya da null (rotasyon bitti / seviye bilinmiyor / tur süresi hiç ölçülmedi).
    expectedEnd(cyc) {
      const limit = IB.maxTableLevel();
      const now = IB.now();
      const next = this.st.nextLevel;
      if (!limit || !next) return null;
      const la = this.st.lastAttack;
      let L;
      let T;
      if (la && la.arriveAt && la.level <= next && la.level >= next - 1 && la.level <= limit && now - la.arriveAt < 86400) {
        L = la.level;
        T = la.arriveAt;
        if (L === limit) {
          const end = la.battleEnd || T + cyc.battle(L);
          return end > now ? end : null;
        }
      } else {
        if (next > limit) return null;
        L = next;
        T = now + (this.st.journey || JOURNEY_DEFAULT);
      }
      for (; L < limit; L++) {
        const c = cyc.cycle(L);
        if (!c) return null;
        T = Math.max(T + c, now);
      }
      return T + cyc.battle(limit);
    }

    // Ana saldırının gemisi. Köy ayaktaysa kaynak oyundan (köy penceresi, arka planda) okunur ve gereken gemi
    // hesaplanır: askerler + köydeki yağmanın tamamı, askerlerin son gemisindeki boş yere de yağma yüklenir,
    // toplam yukarı yuvarlanır (örn. 500'lük gemide 200 asker yükü + 5000 kaynak = 5200 → 11 gemi).
    // Erken gönderimde köy yıkık, yeni seviyenin kaynağı oyunda görünmez: o seviyenin oyunda daha önce görülen gerçek
    // kaynağı kullanılır (IB.expectedLoot; hiç görülmediyse wiki tablosu) ve aynı hesapla gemi bulunur (askerler + kaynak).
    // Gerçek kaynak, köy kurulup askerler varınca okunup öğrenilir (bkz. observeLoot).
    // Kalan kaynağı şahmerdan taktiği köyden gerçek değeri okuyarak alır (bkz. followUp).
    // troopsOnShips: false ise (aynı ada) askerler gemiye binmez.
    shipPlan(plan, destroyed, bv, weight, cap, troopsOnShips) {
      const troopShips = troopsOnShips ? Math.ceil(weight / cap) : 0;
      const loot = destroyed ? plan.expectedLoot || 0 : bv.resourceTotal;
      const carried = troopsOnShips ? weight : 0;
      const need = Math.max(troopShips, Math.ceil((carried + loot) / cap));
      return {
        troopShips,
        need,
        loot,
        desc: `${troopShips} taşıma + ${need - troopShips} ganimet, köyde ${loot} kaynak (${destroyed ? `köy henüz kurulmadı; ${plan.lootSrc || 'tablodan'}` : 'oyundan, şu an'})`,
      };
    }

    // Limanın toplam yükleme hızı (kaynak/dakika); 10 dk önbellekli, kaynak şehre bağlı.
    async loadSpeed() {
      const { cfg } = this;
      if (!this._speedAt || this._speedOrigin !== cfg.originId || Date.now() - this._speedAt > 10 * 60000) {
        this._speed = await G.loadingSpeed(cfg.originId);
        this._speedAt = Date.now();
        this._speedOrigin = cfg.originId;
      }
      return this._speed;
    }

    async unitsWeight(units) {
      let weight = 0;
      for (const [id, n] of Object.entries(units)) weight += n * (await G.unitInfo(id, this.cfg.originId)).weight;
      return weight;
    }

    // Yolculuk: en son açılan saldırı formunda oyunun verdiği süre; form hiç açılmadıysa ~13 dk.
    journeyGuess() {
      return this.st.journey || JOURNEY_DEFAULT;
    }

    // Askerlerin limanda yüklenme süresi (sn). Öncelik oyunda ölçülen değerdedir (bkz. learnLoading):
    //  - ölçüm + liman hızı: liman ekranından hesaplanan süre, ölçülen gerçek/hesap oranıyla düzeltilir
    //    (liman yükseltilince hemen yansır, hesaptaki sistematik fark da düzelir);
    //  - sadece ölçüm: ölçülen hız (ağırlık / gerçek süre);
    //  - sadece liman hızı: liman ekranındaki toplam yükleme hızı;
    //  - hiçbiri yoksa bilinmiyor: 0 sayılır (geç varılır, erken değil); o tur gönderilince oyundan ölçülüp öğrenilir.
    async loadingFor(weight) {
      const speed = await this.loadSpeed(); // kaynak/dakika, liman ekranından
      const L = this.st.loadLearned && Number(this.st.loadLearned.originId) === Number(this.cfg.originId) ? this.st.loadLearned : null;
      const base = speed ? (weight / speed) * 60 : null;
      if (!weight) return { sec: 0, speed, src: 'yük yok' };
      if (L && L.factor && base !== null)
        return { sec: Math.ceil(base * L.factor), speed, src: `oyunda ölçülen; liman hesabı ×${L.factor.toFixed(2)}` };
      if (L && L.perMin) return { sec: Math.ceil((weight / L.perMin) * 60), speed, src: `oyunda ölçülen; dk başına ${Math.round(L.perMin)} yük` };
      if (base !== null) return { sec: Math.ceil(base), speed, src: `liman ekranından; ${weight} yük / dk başına ${speed}` };
      return { sec: 0, speed, src: 'bilinmiyor; bu gönderimden sonra oyundan ölçülecek' };
    }

    // ---------- Köyün güncel durumu (oyundan) ----------
    // Seviye, yıkık mı, köye giden saldırımız var mı: hepsi oyundan okunur, kayda bakılmaz.
    // next: bir sonraki saldırının vuracağı seviye. Köye giden/savaşan bir saldırımız varsa o seviye
    // vurulmuş sayılır; sıradaki onun bir üstüdür.
    async readVillage(movements) {
      const { cfg } = this;
      const bv = await G.barbarianVillage(cfg.targetIslandId);
      const island = await G.island(cfg.targetIslandId);
      const b = island.barbarians;
      const destroyed = Number(b.destroyed) === 1;
      // Köy yıkıkken ekrandaki seviye son yağmalanan seviyedir; köy bir üst seviyede yeniden kurulur.
      const level = destroyed ? bv.level + 1 : bv.level;
      const outgoing = G.ownMovementsForIsland(movements, cfg.targetIslandId).filter(
        (m) => m.event && !m.event.isFleetReturning && (m.event.missionIconClass === 'plunder' || Number(m.event.mission) === 13)
      );
      const attacking = !destroyed && outgoing.length > 0;
      return { bv, b, destroyed, level, attacking, next: attacking ? level + 1 : level };
    }

    // ---------- Saldırı ----------
    // Bir sonraki tura kadar beklenecek saniyeyi döndürür.

    async tick(snap, ids) {
      // Sömürgedeki limanlar saldırı akışından bağımsızdır; sorun çıkarsa saldırıyı engellemez.
      let portNext = null;
      if (ids.has(Number(this.cfg.colonyId))) {
        try {
          portNext = await this.buildPorts();
        } catch (e) {
          if (!(e instanceof GameError) || (e.kind !== 'game' && e.kind !== 'noform')) throw e;
          this.portSay(`Sömürgede liman işi yapılamadı: ${e.message} 30 dk sonra tekrar denenecek.`, 'warn');
          this._portAt = Date.now() + 1800000;
        }
      }
      const wait = await this.attackTick(snap, ids);
      return portNext ? Math.min(wait, Math.max(10, (portNext - Date.now()) / 1000)) : wait;
    }

    async attackTick(snap, ids) {
      const { cfg, st } = this;
      const now = IB.now();
      if (!ids.has(Number(cfg.colonyId)))
        throw new GameError('Barbar sömürgesi şehir listesinde yok (silinmiş olabilir). Yeni sömürge kurduysan kartta onu seç.', 'safety');

      // Sömürgede mızrakçı varsa kaynak şehre yolla; yollandıysa sonraki tur taze hareket listesiyle başlasın.
      if ((await this.sendSpearmen()).sent) return 15;

      // Şahmerdan taktiği: şahmerdan yolda, ~1 dk sonra arkasından 30 hoplit + 12 havan topu gidecek
      // (şahmerdanın hareketi bitmeden; aşağıdaki "adada hareketimiz var" beklemesinden önce).
      if (st.tactic && st.tactic.stage === 'ram') {
        const wait = await this.tacticAfterRam(snap);
        if (wait) return wait;
      }
      // Taktiğin askerleri dönüş yolundaysa kaybı oyundan ölç (asker havuzu bir sonraki turun kaybını önceden basar).
      await this.measureTacticLoss(snap);
      // Ana saldırının askerleri dönüş yolundaysa kaybı ölç; seviye tablosundaki kayıp otomatik güncellenir.
      await this.measureMainLoss(snap);

      // Sömürgeye giden/sömürgeden çıkan yağma dışı seferler (kaynak taşıma, mızrakçı konuşlandırma)
      // köyü ilgilendirmez; saldırıyı bekletmez.
      const touchesColony = (m) => [m.origin, m.target].some((c) => c && Number(c.cityId) === Number(cfg.colonyId));
      const isPlunder = (m) => m.event && (m.event.missionIconClass === 'plunder' || Number(m.event.mission) === 13);
      const own = G.ownMovementsForIsland(snap.movements, cfg.targetIslandId).filter((m) => isPlunder(m) || !touchesColony(m));
      if (own.length) {
        await this.observeLoot(snap);
        const next = Math.min(...own.map((m) => Number(m.eventTime)));
        this.setStatus(`Barbar adasında ${own.length} hareketimiz var; ${fmtTime(next)} bekleniyor.`);
        return next - now + 5;
      }

      const { bv, b, destroyed, level } = await this.readVillage(snap.movements);
      // Köy ayakta ve savaş yok: kaynağı o seviyenin tam kaynağıdır, öğren (sonraki erken gönderimler için).
      if (!destroyed && Number(b.underAttack) !== 1 && bv.resourceTotal > 0) this.learnLoot(bv.level, bv.resourceTotal);

      // Son saldırının sonucunu değerlendir. Kayıt sadece bu güvenlik kontrolü için tutulur ve yalnızca
      // yakın zamanda bu sekmeden gönderilmiş, oyundaki köy seviyesiyle uyumlu bir saldırıysa dikkate alınır.
      const la = st.lastAttack;
      if (la && !la.evaluated && (now - la.sentAt > 2 * (la.journey || 3600) + 1800 || la.level < bv.level - 1)) {
        la.evaluated = true; // eski ya da oyunla uyuşmayan kayıt: yok say
        this.save();
      }
      if (la && !la.evaluated) {
        if (destroyed || bv.level > la.level) {
          la.evaluated = true;
          st.lastLooted = { level: la.level, at: now };
          // Süre verisi: köyün yeniden kurulacağı an (savaşın bitişinden itibaren toparlanma süresi).
          if (la.timeId && destroyed && bv.cooldownEnd)
            IB.patchAttackTime(la.timeId, {
              cooldownEnd: bv.cooldownEnd,
              rebuildSec: la.battleEnd ? Math.max(0, Math.round(bv.cooldownEnd - la.battleEnd)) : null,
            });
          this.log(
            `Seviye ${la.level} yağmalandı.` +
              (bv.resourceTotal > 0 ? ` Köyde ${bv.resourceTotal} kaynak kaldı; askerler dönünce şahmerdan taktiğiyle alınacak.` : '')
          );
          this.save();
        } else if (now - la.sentAt < (la.journey || 600)) {
          throw new GameError('Saldırı gönderildi ama hareket listesinde görünmüyor; tekrar bakılacak.', 'safety');
        } else {
          // Bir kez bildirilir; sonra rotasyon oyundan taze okuyarak devam eder (gerekirse aynı seviyeyi tekrar vurur).
          la.evaluated = true;
          this.save();
          throw new GameError(`Seviye ${la.level} saldırısı başarısız görünüyor (köy yıkılmadı). Seviye tablosundaki askerleri kontrol et; bot tekrar deneyecek.`, 'safety');
        }
      }

      const limit = IB.maxTableLevel(); // seviye tablosunda tanımlı son seviye

      // Köy yıkık (barbar ordusu yok edilmiş) ama içinde kaynak kalmış: şahmerdan taktiğiyle al (son seviyede de).
      if (destroyed && bv.resourceTotal > 0 && Number(b.underAttack) !== 1) {
        const wait = await this.followUp(snap, bv, level, limit);
        if (wait) return wait;
      }

      // Seviye tablosunun son seviyesi aşıldıysa uyar ve bekle (rotasyon durmaz, ara ara tekrar bakar).
      if (level > limit) {
        // Sömürgede mızrakçı kalmadığından emin ol (kontrol aralığı beklenmez).
        const spear = await this.sendSpearmen(true);
        if (spear.sent) return 15;
        if (spear.left) {
          this.setStatus(`Tablonun son seviyesi ${limit} tamamlandı; sömürgedeki ${spear.left} mızrakçı yollanamadı, tekrar denenecek.`);
          return 120;
        }
        const msg =
          `Seviye tablosunun son seviyesi ${limit} tamamlandı (köy bir sonraki kurulumda seviye ${level} olacak). ` +
          'Sömürgeyi elle sil/yeniden kurup kartta yeni sömürgeyi seç ya da tabloya sonraki seviyeyi ekle; o zamana kadar ara ara bakılıyor.';
        if (st.notified.maxDone !== limit) {
          st.notified.maxDone = limit; // tablo genişleyip yeni son seviye bitince yine bildirilir
          this.save();
          this.log(msg, 'warn');
          IB.notify(`Barbar rotasyonu tablonun son seviyesinde (${this.label})`, msg);
        }
        this.waitingTable = true;
        this.setStatus(msg);
        return MAX_WAIT_SEC;
      }

      // Köyün seviyesi tabloda yok (ya da askersiz): saldırı gitmez, tabloya eklenene kadar beklenir (kullanıcı isteği:
      // sadece tabloda olan seviyelere gönderilir). Tablo değişince hemen tekrar bakılır (bkz. IB.onTableChange aşağıda).
      if (!this.plan(level)) {
        const msg = `Köy seviye ${level} ama bu seviye seviye tablosunda yok (ya da askeri girilmemiş); saldırı gönderilmiyor. Tabloya seviye ${level} eklenince devam eder.`;
        if (st.notified.missingLevel !== level) {
          st.notified.missingLevel = level;
          this.save();
          this.log(msg, 'warn');
          IB.notify(`Barbar rotasyonu: seviye ${level} tabloda yok (${this.label})`, msg);
        }
        this.waitingTable = true;
        this.setStatus(msg);
        return MAX_WAIT_SEC;
      }

      const units = await G.units(cfg.originId);
      const plan = this.plan(level);
      if (st.nextLevel !== level) {
        st.nextLevel = level;
        this.save();
      }

      if (Number(b.underAttack) === 1) {
        this.setStatus('Barbar köyünde savaş sürüyor; bekleniyor.');
        return 120;
      }

      const weight = await this.unitsWeight(plan.units);

      // Erken gönderim (otomatik, ayarı yok): askerler köy toparlandıktan hemen sonra (rastgele 30-90 sn) varacak
      // şekilde yola çıkar. Gönderimden varışa geçen süre = limandaki sıra + bizim yüklememiz + yolculuk (bkz. sendTiming).
      let sendAt = now;
      let timing = null;
      if (destroyed) {
        if (!bv.cooldownEnd) {
          this.setStatus('Köyün toparlanma sayacı yok (süresi geçti ya da okunamadı); köyün kurulması bekleniyor, ara ara bakılıyor.');
          return 120;
        }
        timing = await this.sendTiming(snap, weight, bv.cooldownEnd);
        sendAt = bv.cooldownEnd - timing.lead;
      }

      // Asker kontrolü (gerekirse eğitim) gönderim zamanından önce yapılır.
      const missing = {};
      for (const [id, n] of Object.entries(plan.units)) {
        const u = units[id];
        // Araştırılmamış birim oyunda "-" görünür: şehirde 0 sayılır (satın alınabilir).
        const have = (u && u.amount) || 0;
        if (have < n) missing[id] = n - have;
      }
      if (Object.keys(missing).length) return this.handleMissingUnits(missing, level);
      if (st.notified.missingUnits) {
        st.notified.missingUnits = false;
        this.save();
      }

      const capacity = st.shipCapacity || 500;
      const est = this.shipPlan(plan, destroyed, bv, weight, capacity, true);

      if (sendAt - now > 90) {
        this.setStatus(
          `Seviye ${level}: ${IB.describeUnits(plan.units)}, ~${est.need} gemi (${est.desc}). Gönderim ${fmtTime(sendAt)} (${fmtDur(sendAt - now)} sonra).` +
            (timing ? `\n${timing.desc}` : '')
        );
        return sendAt - now - 60;
      }

      // Gönderim zamanı: kaynak şehri aktif yap, oyunun saldırı formunu oku.
      await G.changeCity(cfg.originId, snap.selectedCityId);
      let form;
      try {
        form = await G.plunderForm(cfg.targetIslandId);
      } catch (e) {
        if (!(e instanceof GameError) || e.kind !== 'noform') throw e;
        // Geçici durum (savaş, blokaj vb.): bot durmaz, birkaç dakika sonra tekrar dener.
        if (!st.notified.noForm) {
          st.notified.noForm = true;
          this.save();
          this.log(e.message + ' Bot durmuyor, tekrar denenecek.', 'warn');
          IB.notify(`Saldırı şu an gönderilemiyor (${this.label})`, e.message);
        }
        this.setStatus(`Seviye ${level}: saldırı formu açılmadı, ${fmtTime(IB.now() + 180)} tekrar denenecek.\n${e.message}`);
        return 180;
      }
      if (st.notified.noForm) {
        st.notified.noForm = false;
        this.log('Saldırı formu yeniden açıldı, devam ediliyor.');
        this.save();
      }
      if (form.shipCapacity) st.shipCapacity = form.shipCapacity;
      if (form.journeyTime) st.journey = form.journeyTime;
      const ships = this.shipPlan(plan, destroyed, bv, weight, form.shipCapacity || capacity, form.isForeignIsland !== false);
      const troopShips = ships.troopShips;
      const free = form.freeTransporters !== null ? form.freeTransporters : snap.freeTransporters;
      // Formdaki yolculuk süresi tahminden farklıysa gönderim zamanını oyunun verdiği süreyle yeniden hesapla.
      if (timing && form.journeyTime && form.journeyTime !== timing.journey) {
        timing = await this.sendTiming(snap, weight, bv.cooldownEnd);
        sendAt = bv.cooldownEnd - timing.lead;
      }

      if (now < sendAt - 5) {
        this.setStatus(`Seviye ${level} gönderimine ${fmtDur(sendAt - now)} kaldı.`);
        return sendAt - now;
      }

      // Gemi yetmiyorsa: köy ayaktaysa (acele yok) en fazla 30 dk içinde dönecek kendi gemilerimiz beklenir, sonra
      // boştaki gemilerin hepsiyle gidilir; köyde kalan kaynağı şahmerdan taktiği alır (bkz. followUp). Erken gönderimde
      // (köy yıkık, varış zamanı önemli) beklenmez. Sadece askerleri taşıyacak kadar gemi yoksa gemiler dönene kadar
      // beklenir (bot durmaz).
      if (free < troopShips) {
        const returning = snap.movements.filter((m) => m.isOwnArmyOrFleet).map((m) => Number(m.eventTime));
        const next = returning.length ? Math.min(...returning) : now + 300;
        this.setStatus(`Seviye ${level}: askerler için gemi bekleniyor: ${troopShips} gerekli, ${free} boşta.`);
        return next - now + 5;
      }
      delete st.notified.fewShips; // eski sürümden kalan alan
      const short = free < ships.need;
      if (short && !destroyed) {
        if (!st.shipWait || st.shipWait.level !== level) st.shipWait = { level, since: now };
        const until = st.shipWait.since + SHIP_WAIT_MAX;
        // Dönüş yolundaki kendi filolarımız (saldırı, taşıma…) bekleme süresi içinde limana varacaksa beklenir.
        const back = snap.movements.filter(
          (m) =>
            m.isOwnArmyOrFleet && m.event && m.event.isFleetReturning && m.fleet &&
            Number(m.eventTime) > now && Number(m.eventTime) <= until && IB.parseGameInt(m.fleet.amount) > 0
        );
        const coming = back.reduce((n, m) => n + IB.parseGameInt(m.fleet.amount), 0);
        if (coming > 0) {
          if (!st.shipWait.logged) {
            st.shipWait.logged = true;
            this.log(
              `Seviye ${level}: gemi yetmiyor (${ships.need} gerekli, ${free} boşta); dönmekte olan ${coming} gemi bekleniyor ` +
                `(en geç ${fmtTime(until)}), sonra boştaki gemilerin hepsiyle gidilecek.`
            );
          }
          this.save();
          const next = Math.min(...back.map((m) => Number(m.eventTime)));
          this.setStatus(
            `Seviye ${level}: gemi yetmiyor (${ships.need} gerekli, ${free} boşta); dönmekte olan ${coming} gemi bekleniyor, ` +
              `ilki ${fmtTime(next)} limanda. En geç ${fmtTime(until)} gönderilecek.`
          );
          return Math.max(5, next - now + 10);
        }
      }
      const total = Math.min(ships.need, free);
      const lootShips = total - troopShips;

      const sent = { ...plan.units };
      // Yükleme ölçümü için: gönderimden hemen önce limandaki sıranın bitişi ve tahmin edilen yükleme.
      const queueEnd = IB.now() + G.portQueue(snap.movements, cfg.originId, IB.now()).wait;
      const loadEst = timing ? { sec: timing.loading, src: timing.src } : await this.loadingFor(weight);
      await G.sendBarbarianAttack({
        islandId: cfg.targetIslandId,
        form,
        units: sent,
        lootShips,
      });
      const desc =
        `Seviye ${level}: ${IB.describeUnits(sent)}, ${troopShips} taşıma + ${lootShips} ganimet gemisi (${ships.desc})` +
        (short ? `; gemi yetmedi (${ships.need} gerekli, ${free} boşta), kalan kaynak şahmerdan taktiğiyle alınacak` : '') +
        `, yolculuk ${fmtDur(form.journeyTime || 0)}`;
      delete st.shipWait;
      const sentRec = (st.lastAttack = {
        level,
        sentAt: now,
        journey: form.journeyTime,
        evaluated: false,
        units: sent,
        expectedLosses: plan.expectedLosses,
        rebuildAt: destroyed ? bv.cooldownEnd : null, // köyün kurulacağı an: o andan sonra gerçek kaynak okunur
        lootUsed: ships.loot,
        lootSeen: !destroyed, // köy ayaktaydı: kaynak zaten oyundan okundu
      });
      this.save();
      this.log('Saldırı gönderildi → ' + desc);
      this.needStockCheck = true;
      const learned = troopShips > 0 ? await this.learnLoading(weight, queueEnd, loadEst) : null;
      await this.noteAttackTimes(sentRec, learned !== null ? learned : loadEst.sec, Math.max(queueEnd, now));
      return 60;
    }

    // ---------- Köyde kalan kaynak: şahmerdan taktiği ----------
    // Ana saldırının gemisi yetmediyse köyde kaynak kalır. Köy yıkıkken (barbar ordusu yok edilmiş) kalan kaynak her
    // zaman şahmerdan taktiğiyle alınır (başka yol yok, kullanıcı isteği): önce 1 şahmerdan yollanır (köyün toparlanma
    // süresini uzatır, sonra geri döner), yola çıkmasından 60-90 sn sonra 30 hoplit + 12 havan topu kalan kaynağın
    // tamamını alacak kadar gemiyle gider. Gemi yetmediyse dönünce sadece bu son tur tekrarlanır. Birlik sayıları
    // sabittir (ayar değil). Her şey her seferde oyundan okunur (köy penceresi arka planda), kayıt kullanılmaz. Biri
    // dönmeden diğeri gitmez (barbar adasında hareketimiz varken tick bekler): ana saldırı eve döndükten sonra başlar.
    // Döner: beklenecek saniye; null ise sefer yok, ana akış sürer.
    async followUp(snap, bv, nextLevel, limit) {
      const { cfg, st } = this;
      const key = `${bv.level}:${bv.cooldownEnd}`;
      // Taktik başka bir köy seviyesine aitse (köy yeniden kuruldu) kaydı bırak.
      if (st.tactic && st.tactic.level !== bv.level) {
        st.tactic = null;
        this.save();
      }
      // Şahmerdan gittiyse köy "buga girer": toparlanma süresi geçse de (sayaç kaybolur) köy kurulmaz. Bu yüzden
      // taktik sürerken sayaca bakılmaz; köyde mal kaldıkça tur gönderilir (kullanıcı isteği).
      if (st.tactic) return this.tacticRound(snap, bv, nextLevel, limit);
      if (!bv.cooldownEnd) return null;
      if (st.followUpGaveUp === key) return null;
      return this.startTactic(snap, bv, G.portQueue(snap.movements, cfg.originId, IB.now()));
    }

    // Bu toparlanmada kalan kaynaktan vazgeçme: günlüğe bir kez yazılır, ana akış sürer (null döner).
    followSkip(bv, msg) {
      const { st } = this;
      const key = `${bv.level}:${bv.cooldownEnd}`;
      if (st.notified.followUp !== key + msg) {
        st.notified.followUp = key + msg;
        this.save();
        this.log(`Seviye ${bv.level} köyünde ${bv.resourceTotal} kaynak kaldı; ${msg}`, 'warn');
      }
      return null;
    }

    missingAtHome(home, units) {
      const missing = {};
      for (const [id, c] of Object.entries(units)) {
        const have = (home[id] && home[id].amount) || 0; // araştırılmamışsa 0 (satın alınabilir)
        if (have < c) missing[id] = c - have;
      }
      return Object.keys(missing).length ? missing : null;
    }

    nextReturn(snap) {
      const returning = snap.movements.filter((m) => m.isOwnArmyOrFleet).map((m) => Number(m.eventTime));
      return returning.length ? Math.min(...returning) : IB.now() + 300;
    }

    // Şahmerdan taktiği, 1. adım: ana saldırı döndü, köyde kaynak kaldı. 1 şahmerdan yollanır.
    // Şahmerdan köy yeniden kurulmadan varmalı; 30 hoplit + 12 havan topu da şehirde hazır olmalı.
    async startTactic(snap, bv, queue) {
      const { cfg, st } = this;
      const now = IB.now();
      const left = bv.resourceTotal;
      const key = `${bv.level}:${bv.cooldownEnd}`;
      const ramWeight = await this.unitsWeight(TACTIC_RAM);
      const loading = (await this.loadingFor(ramWeight)).sec;
      const ramFits = (journey) => now + queue.wait + loading + journey <= bv.cooldownEnd - FOLLOW_MARGIN;
      const giveUp = () => {
        st.followUpGaveUp = key; // bu toparlanmada zaman bir daha yetmez: tekrar hesaplanmaz
        return this.followSkip(bv, 'şahmerdan köy yeniden kurulmadan varamaz; alınmayacak.');
      };
      // Bir köy seviyesi için şahmerdan yalnız 1 kez gönderilebilir.
      if (st.ramLevel === bv.level) {
        st.followUpGaveUp = key;
        return this.followSkip(bv, `bu seviye için şahmerdan zaten gönderildi (seviye başına 1 kez); tekrar gönderilmez.`);
      }
      if (!ramFits(this.journeyGuess())) return giveUp();

      const missing = this.missingAtHome(await G.units(cfg.originId), { ...TACTIC_RAM, ...TACTIC_UNITS });
      if (missing) {
        this.setStatus(
          `Seviye ${bv.level} köyünde ${left} kaynak kaldı; şahmerdan taktiği için şehirde ${IB.describeUnits(missing)} eksik, bekleniyor (şahmerdan ${fmtTime(bv.cooldownEnd - FOLLOW_MARGIN - (st.journey || 0))} öncesi yola çıkmalı).`
        );
        if (cfg.autoTrain) this.needStockCheck = true;
        return 300;
      }

      await G.changeCity(cfg.originId, snap.selectedCityId);
      let form;
      try {
        form = await G.plunderForm(cfg.targetIslandId);
      } catch (e) {
        if (!(e instanceof GameError) || e.kind !== 'noform') throw e;
        this.setStatus(`Seviye ${bv.level} köyünde ${left} kaynak kaldı; şahmerdan için saldırı formu açılmadı, tekrar denenecek.\n${e.message}`);
        return 120;
      }
      if (form.shipCapacity) st.shipCapacity = form.shipCapacity;
      if (form.journeyTime) st.journey = form.journeyTime;
      if (form.journeyTime && !ramFits(form.journeyTime)) return giveUp();
      const cap = form.shipCapacity || st.shipCapacity || 500;
      const troopShips = form.isForeignIsland !== false ? Math.ceil(ramWeight / cap) : 0;
      const free = form.freeTransporters !== null ? form.freeTransporters : snap.freeTransporters;
      if (free < troopShips) {
        this.setStatus(`Seviye ${bv.level} köyünde ${left} kaynak kaldı; şahmerdan için gemi bekleniyor (${troopShips} gerekli, ${free} boşta).`);
        return Math.min(300, this.nextReturn(snap) - now + 5);
      }

      await G.sendBarbarianAttack({ islandId: cfg.targetIslandId, form, units: { ...TACTIC_RAM }, lootShips: 0 });
      const departAt = now + queue.wait + loading;
      const journey = form.journeyTime || st.journey || 0;
      st.ramLevel = bv.level;
      st.tactic = {
        level: bv.level,
        stage: 'ram', // ram: şahmerdan gitti, arkasından ilk sefer bekleniyor; plunder: son tur (tekrarlanabilir)
        ramSentAt: now,
        ramArrive: departAt + journey,
        plunderAt: departAt + IB.rand(60, 90),
        cdBefore: bv.cooldownEnd,
        count: 0,
      };
      this.save();
      this.log(
        `Şahmerdan taktiği: seviye ${bv.level} köyünde ${left} kaynak kaldı → ` +
          `1 Şahmerdan yollandı (${troopShips} gemi, varış ~${fmtTime(departAt + journey)}). ` +
          `${fmtTime(st.tactic.plunderAt)} civarı ${IB.describeUnits(TACTIC_UNITS)} kalan kaynak için gidecek.`
      );
      this.needStockCheck = true;
      return st.tactic.plunderAt - now;
    }

    // Şahmerdan taktiği, 2. adım: şahmerdan yola çıktıktan ~1 dk sonra 30 hoplit + 12 havan topu gider.
    // tick, barbar adasındaki hareketleri beklemeden önce bunu çağırır (şahmerdan yoldayken). Döner: bekleme ya da null.
    async tacticAfterRam(snap) {
      const { cfg, st } = this;
      const t = st.tactic;
      const now = IB.now();
      if (now < t.plunderAt - 5) {
        this.setStatus(`Şahmerdan yolda (varış ~${fmtTime(t.ramArrive)}); ${IB.describeUnits(TACTIC_UNITS)} ${fmtTime(t.plunderAt)} gönderilecek.`);
        return t.plunderAt - now;
      }
      const bv = await G.barbarianVillage(cfg.targetIslandId);
      const late = now > t.plunderAt + 900;
      if (late || bv.level !== t.level || !bv.resourceTotal) {
        t.stage = 'plunder';
        this.save();
        if (late)
          this.log('Şahmerdandan sonraki sefer zamanında gönderilemedi (bot o sırada çalışmıyordu); hareketler bitince köy yeniden okunup gönderilecek.', 'warn');
        return null;
      }
      return this.sendTacticPlunder(snap, bv, null);
    }

    // Şahmerdan taktiği, tekrar turları: önceki sefer döndü, köyde hâlâ kaynak var. Şahmerdan tekrar gitmez;
    // sadece 30 hoplit + 12 havan topu, köy yeniden kurulmadan varabilir ve sıradaki saldırıdan önce dönebilirse.
    async tacticRound(snap, bv, nextLevel, limit) {
      const { cfg, st } = this;
      const t = st.tactic;
      if (t.stage !== 'plunder') {
        t.stage = 'plunder';
        this.save();
      }
      // Şahmerdandan sonra köy buga girer: toparlanma süresi dolsa da köy kurulmaz (oyunda görüldü, 2026-12-08: sayaç
      // değişmedi, süresi geçince kayboldu, köy yıkık kaldı). Bu yüzden tekrar turları sayaca göre iptal edilmez:
      // köyde mal kaldıkça, bir önceki tur dönünce yenisi gönderilir (kullanıcı isteği: ne kadar tur gerekiyorsa).
      if (!t.cdLogged) {
        t.cdLogged = true;
        this.save();
        this.log(
          `Şahmerdan sonrası köyün toparlanma sayacı: önce ${fmtTime(t.cdBefore)}, şimdi ${bv.cooldownEnd ? fmtTime(bv.cooldownEnd) : 'yok (süresi geçti)'}. ` +
            'Köy buga girdiği için sayaca bakılmıyor; köyde mal kaldıkça tur gönderilecek.'
        );
      }
      if (t.gaveUp) {
        delete t.gaveUp; // eski sürüm sayaç yüzünden vazgeçmişti
        this.save();
      }
      return this.sendTacticPlunder(snap, bv, null);
    }

    // Köyün gerçek kaynağını öğren (bkz. IB.recordVillageLoot). Değer değiştiyse günlüğe yazılır.
    learnLoot(level, loot) {
      const known = IB.learnedLoot(level);
      if (known && known.loot === loot) {
        IB.recordVillageLoot(level, loot);
        return;
      }
      const before = IB.recordVillageLoot(level, loot);
      this.log(
        `Seviye ${level} köyünün gerçek kaynağı oyundan okundu: ${loot}` +
          (before !== null ? ` (önce öğrenilen: ${before}).` : ` (tablodaki: ${IB.villageLoot(level)}).`) +
          ' Bu seviyeye sonraki erken gönderimlerde gemi bu değere göre hesaplanır.'
      );
    }

    // Erken gönderimden sonra: köy kurulup askerler varınca (savaş sürerken kaynak henüz alınmamıştır) köy okunur ve o
    // seviyenin gerçek kaynağı öğrenilir. Saldırı başına bir kez (en fazla 3 deneme); savaş çoktan kazanılmışsa (köy yıkık)
    // o seferlik kaçırılır.
    async observeLoot(snap) {
      const la = this.st.lastAttack;
      if (!la || la.lootSeen || la.evaluated || !la.rebuildAt || IB.now() < la.rebuildAt + 5) return;
      la.lootTries = (la.lootTries || 0) + 1;
      if (la.lootTries > 3) {
        la.lootSeen = true;
        this.save();
        return;
      }
      let v;
      try {
        v = await this.readVillage(snap.movements);
      } catch (e) {
        if (!(e instanceof GameError) || e.kind === 'paused') throw e;
        this.save();
        return;
      }
      if (v.bv.level < la.level) {
        this.save(); // köy henüz kurulmamış: sonraki uyanışta tekrar bakılır
        return;
      }
      la.lootSeen = true;
      this.save();
      if (v.destroyed || v.bv.level !== la.level || !(v.bv.resourceTotal > 0)) return; // savaş bitmiş: bu sefer kaçtı
      if (v.bv.resourceTotal !== la.lootUsed)
        this.log(`Seviye ${la.level}: gemiler ${la.lootUsed} kaynağa göre gitti, köyde gerçekte ${v.bv.resourceTotal} var.`, v.bv.resourceTotal > la.lootUsed ? 'warn' : 'info');
      this.learnLoot(la.level, v.bv.resourceTotal);
    }

    // Ana saldırının askerleri dönüş yolundaysa (savaş olmuş, hareket listesi sağ kalanları gösterir) kaybı ölç, sakla ve
    // seviye tablosunda o seviyenin "kayıp" değerini otomatik güncelle (bkz. IB.recordLoss); asker havuzu ölecekleri
    // buna göre önceden basar. Her saldırı için bir kez. Askerlerin hepsi öldüyse dönen hareket olmaz, ölçülemez.
    // Dönen ordu bu rotasyonun adasından, bu kaynak şehirden olmalı ve sadece gönderilen birimlerden oluşmalı
    // (taktiğin ordusu ya da tek dönen şahmerdan karışmasın).
    async measureMainLoss(snap) {
      const { cfg, st } = this;
      const la = st.lastAttack;
      if (!la || la.lossMeasured || !la.units || !Object.keys(la.units).length) return;
      const sent = la.units;
      const mine = G.plunderMovementsFrom(G.ownMovementsForIsland(snap.movements, cfg.targetIslandId), cfg.originId);
      const back = mine.find((p) => {
        const ids = Object.keys(p.units);
        return (
          p.returning &&
          !isTacticArmy(p.units) &&
          ids.length > 0 &&
          ids.every((id) => sent[id] && p.units[id] <= sent[id]) &&
          ids.some((id) => !IB.SIEGE_UNITS.has(id))
        );
      });
      if (!back) return;
      // Kuşatma birimleri (havan topu, şahmerdan, mancınık) ölmez: dönüşte görünmeseler de kayıp sayılmaz.
      const lost = {};
      for (const [id, n] of Object.entries(sent)) {
        const d = n - (back.units[id] || 0);
        if (d > 0 && !IB.SIEGE_UNITS.has(id)) lost[id] = d;
      }
      // Örs: savaşın tamamında etkin miydi? Durum okunamazsa (bağlantı vb.) askerler yoldayken birkaç kez daha denenir.
      const F1 = await this.mgr.forgeNow(0);
      if (F1.error && (la.forgeTries || 0) < 3) {
        la.forgeTries = (la.forgeTries || 0) + 1;
        this.save();
        return;
      }
      const journey = la.journey || st.journey || JOURNEY_DEFAULT;
      const battleEnd = back.eventTime - journey;
      const arriveAt = la.arriveAt || battleEnd;
      const v = forgeVerdict(la.forge0, F1, arriveAt, battleEnd, this.mgr.forgeInfo().acts);
      la.lossMeasured = true;
      la.lost = lost;
      la.battleEnd = battleEnd;
      this.save();
      if (la.timeId)
        IB.patchAttackTime(la.timeId, {
          battleEnd,
          battleSec: la.arriveAt ? Math.max(0, Math.round(battleEnd - la.arriveAt)) : null,
          homeAt: back.eventTime,
          forge: v.invalid ? null : v.forge,
          lost,
        });
      const fmt = (u) => (Object.keys(u).length ? IB.describeUnits(u) : 'yok');
      if (v.invalid) {
        this.log(
          `Seviye ${la.level} kaybı ölçüldü (${fmt(lost)}, dönen: ${IB.describeUnits(back.units)}) ama tabloya yazılmadı: ${v.invalid}. ` +
            'Örslü/örssüz olduğu kesin olmayan savaş geçersiz sayılır.',
          'warn'
        );
        return;
      }
      const kind = v.forge ? 'örslü' : 'örssüz';
      const res = IB.recordLoss({ level: la.level, sent, lost, forge: v.forge });
      this.log(
        `Seviye ${la.level} kaybı (oyundan ölçüldü, ${kind}): ${fmt(lost)} (dönen: ${IB.describeUnits(back.units)}).` +
          (res
            ? ` Seviye tablosunda ${res.level}. seviyenin ${kind} kaybı olarak yazıldı: ${fmt(res.after)}` +
              (JSON.stringify(res.before) !== JSON.stringify(res.after) ? ` (önce: ${fmt(res.before)}).` : '.')
            : '')
      );
      if (cfg.autoTrain) this.needStockCheck = true;
    }

    // Ana saldırı gönderildikten hemen sonra: tahmini varış, örsün o anki durumu ve süre kaydı (örs planı için veri,
    // bkz. IB.recordAttackTime). Hata saldırıyı etkilemez; örs okunamazsa o saldırının kaybı geçersiz sayılabilir.
    // loadSec: limanda yükleme (oyunda ölçülen ya da tahmin), departFrom: yüklemenin başladığı an (limandaki sıranın sonu).
    async noteAttackTimes(la, loadSec, departFrom) {
      const journey = la.journey || this.st.journey || JOURNEY_DEFAULT;
      la.loadSec = Math.round(loadSec || 0);
      la.arriveAt = Math.round(departFrom + la.loadSec + journey);
      la.forge0 = await this.mgr.forgeNow(0);
      la.timeId = IB.recordAttackTime({
        rot: this.id,
        level: la.level,
        sentAt: la.sentAt,
        loadSec: la.loadSec,
        queueSec: Math.max(0, Math.round(departFrom - la.sentAt)),
        journey,
        arriveAt: la.arriveAt,
        forgeAtSend: la.forge0.error ? null : la.forge0.active,
      });
      this.save();
    }

    // Taktiğin son turunun askerleri dönüş yolundaysa (savaş olmuş, hareket listesi sağ kalanları gösterir) kaybı
    // ölç, kaydet ve ölen kadar asker hemen kışlaya ver (askerler dönmeden yenileri basılsın). Her tur için bir kez.
    async measureTacticLoss(snap) {
      const { cfg, st } = this;
      const t = st.tactic;
      if (!t || !t.count || t.lossMeasured === t.count) return;
      const back = G.plunderMovementsFrom(snap.movements, cfg.originId).find((p) => p.returning && isTacticArmy(p.units));
      if (!back) return;
      const lost = {};
      for (const [id, n] of Object.entries(TACTIC_UNITS)) {
        const d = n - (back.units[id] || 0);
        if (d > 0 && !IB.SIEGE_UNITS.has(id)) lost[id] = d;
      }
      t.lossMeasured = t.count;
      this.save();
      const list = readTacticLosses();
      list.push({ at: IB.now(), level: t.level, lost });
      try {
        localStorage.setItem(TACTIC_LOSS_KEY, JSON.stringify(list.slice(-TACTIC_LOSS_KEEP)));
      } catch (e) {}
      this.log(
        `Şahmerdan taktiği ${t.count}. tur kaybı: ${Object.keys(lost).length ? IB.describeUnits(lost) : 'yok'}` +
          ` (dönen: ${IB.describeUnits(back.units)}).` +
          (Object.keys(lost).length ? (cfg.autoTrain ? ' Ölenler kadar asker basılıyor.' : ' Otomatik basım kapalı; basılmıyor.') : '')
      );
      if (Object.keys(lost).length) await this.trainTacticReplacement(lost);
      if (cfg.autoTrain) this.needStockCheck = true;
    }

    // Taktik turunda ölen askerler (oyundan ölçülen) hemen kışlaya verilir (otomatik basım açıksa). Basılamazsa
    // (kaynak, kuyruk vb.) sadece günlüğe yazılır; asker havuzu dönen askerleri saydığı için eksiği sonra tamamlar.
    async trainTacticReplacement(lost) {
      const { cfg } = this;
      lost = IB.withoutSiege(lost); // kuşatma birimi asla basılmaz
      if (!cfg.autoTrain || !Object.keys(lost).length) return;
      const what = IB.describeUnits(lost);
      try {
        const city = await G.city(cfg.originId);
        const barracks = G.findBuilding(city, 'barracks');
        if (!barracks || barracks.building.includes('constructionSite')) {
          this.log(`Taktik kaybı için ${what} basılamadı: kışla yok ya da geliştiriliyor; asker havuzu sonra tamamlar.`, 'warn');
          return;
        }
        const info = await G.barracksInfo(cfg.originId, barracks.index);
        if (info.queue.length >= QUEUE_MAX) {
          this.log(`Taktik kaybı için ${what} basılamadı: kışla kuyruğu dolu; asker havuzu sonra tamamlar.`, 'warn');
          return;
        }
        const order = G.affordable(info, { ...lost });
        if (!Object.keys(order).length) {
          this.log(`Taktik kaybı için ${what} basılamadı: şehirde kaynak/vatandaş yetmiyor; asker havuzu sonra tamamlar.`, 'warn');
          return;
        }
        const res = await G.trainUnits({ cityId: cfg.originId, position: barracks.index, units: order, info });
        if (!res.ok) {
          this.log(`Taktik kaybı için ${what} basılamadı: ${res.errors.join(' / ')}; asker havuzu sonra tamamlar.`, 'warn');
          return;
        }
        this.log(`Taktik kaybı için ${IB.describeUnits(order)} kışlaya verildi.`);
      } catch (e) {
        if (!(e instanceof GameError)) throw e;
        this.log(`Taktik kaybı için ${what} basılamadı: ${e.message}; asker havuzu sonra tamamlar.`, 'warn');
      }
    }

    // 30 hoplit + 12 havan topu, köyde kalan kaynağın tamamını alacak kadar gemiyle (boşta o kadar yoksa hepsi).
    // check: formdaki yolculuk süresiyle yeniden kontrol (false/null dönerse gönderilmez); ilk turda yok.
    async sendTacticPlunder(snap, bv, check) {
      const { cfg, st } = this;
      const t = st.tactic;
      const now = IB.now();
      const left = bv.resourceTotal;
      const missing = this.missingAtHome(await G.units(cfg.originId), TACTIC_UNITS);
      if (missing) {
        this.setStatus(`Şahmerdan taktiği: köyde ${left} kaynak kaldı; şehirde ${IB.describeUnits(missing)} eksik, bekleniyor.`);
        if (cfg.autoTrain) this.needStockCheck = true;
        return t.stage === 'ram' ? 60 : 300;
      }
      await G.changeCity(cfg.originId, snap.selectedCityId);
      let form;
      try {
        form = await G.plunderForm(cfg.targetIslandId);
      } catch (e) {
        if (!(e instanceof GameError) || e.kind !== 'noform') throw e;
        this.setStatus(`Şahmerdan taktiği: köyde ${left} kaynak kaldı; saldırı formu açılmadı, tekrar denenecek.\n${e.message}`);
        return t.stage === 'ram' ? 60 : 180;
      }
      if (form.shipCapacity) st.shipCapacity = form.shipCapacity;
      if (form.journeyTime) st.journey = form.journeyTime;
      if (check && form.journeyTime && !check(form.journeyTime)) return null;
      const weight = await this.unitsWeight(TACTIC_UNITS);
      const cap = form.shipCapacity || st.shipCapacity || 500;
      const foreign = form.isForeignIsland !== false;
      const troopShips = foreign ? Math.ceil(weight / cap) : 0;
      const need = Math.max(troopShips, Math.ceil(((foreign ? weight : 0) + left) / cap));
      const free = form.freeTransporters !== null ? form.freeTransporters : snap.freeTransporters;
      if (free < Math.max(1, troopShips)) {
        this.setStatus(`Şahmerdan taktiği: köyde ${left} kaynak kaldı; gemi bekleniyor (${Math.max(1, troopShips)} gerekli, ${free} boşta).`);
        return Math.min(t.stage === 'ram' ? 60 : 300, this.nextReturn(snap) - now + 5);
      }
      const total = Math.min(need, free);
      const lootShips = total - troopShips;
      await G.sendBarbarianAttack({ islandId: cfg.targetIslandId, form, units: { ...TACTIC_UNITS }, lootShips });
      t.stage = 'plunder';
      t.count = (t.count || 0) + 1;
      t.lastAt = now;
      this.save();
      this.log(
        `Şahmerdan taktiği ${t.count}. tur → seviye ${bv.level} köyünde kalan ${left} kaynak için ${IB.describeUnits(TACTIC_UNITS)}, ${troopShips} taşıma + ${lootShips} ganimet gemisi` +
          (total < need ? `; gemi yetmedi (${need} gerekli, ${free} boşta), dönünce bu tur tekrarlanacak` : '') +
          `, yolculuk ${fmtDur(form.journeyTime || 0)}.`
      );
      this.needStockCheck = true;
      return 60;
    }

    // Gönderim zamanlaması. Hepsi oyundan okunur, ayarı yoktur:
    //  - toparlanma bitişi: köyün bir üst seviyede yeniden kurulacağı an (barbar köyü penceresi)
    //  - yolculuk: saldırı formunun hesapladığı süre (form hiç açılmadıysa ~13 dk)
    //  - yükleme: askerlerin limanda yüklenme süresi; oyunda ölçülen değer öncelikli (bkz. loadingFor)
    //  - liman sırası: kaynak şehrin limanında yüklenmekte olan kendi seferlerimizin kalan süresi
    // Gönderim = toparlanma bitişi − (sıra + yükleme + yolculuk) + rastgele 30-90 sn: varış köy kurulduktan hemen sonra.
    async sendTiming(snap, weight, cooldownEnd) {
      const { cfg, st } = this;
      const now = IB.now();
      const load = await this.loadingFor(weight);
      const loading = load.sec;
      const queue = G.portQueue(snap.movements, cfg.originId, now);
      const journey = this.journeyGuess();
      // Aynı toparlanma için rastgele pay bir kez seçilir; her kontrolde değişmez.
      if (!this._margin || this._margin.key !== cooldownEnd) this._margin = { key: cooldownEnd, sec: IB.rand(30, 90) };
      const margin = this._margin.sec;
      const lead = queue.wait + loading + Math.max(0, journey - margin);
      const desc =
        `Zamanlama: köy ${fmtTime(cooldownEnd)} kurulacak; yolculuk ${fmtDur(journey)}${st.journey ? '' : ' (tahmin, form henüz açılmadı)'}, ` +
        `yükleme ${fmtDur(loading)} (${load.src})` +
        (queue.count ? `, limanda sıradaki ${queue.count} sefer ${fmtDur(queue.wait)}` : '') +
        `, varış toparlanmadan ${fmtDur(journey + loading + queue.wait - lead)} sonra.`;
      return { lead, loading, wait: queue.wait, journey, speed: load.speed, src: load.src, weight, desc };
    }

    // ---------- Sömürgedeki ticaret limanları ----------
    // Sömürgede, şehirdeki odun (malzeme) yettiği sürece ticaret limanı kurulur ve yükseltilir. İki liman dengeli
    // büyür (1-1; örn. 2 adet 2. seviye, 1 adet 4. seviyeden iyidir): her seferinde seviyesi en düşük olan bir seviye
    // yükseltilir; ikinci liman yoksa boş deniz arsasına önce o kurulur. Şehirde inşaat varsa bitişi beklenir;
    // malzeme yetmiyorsa 20-40 dk sonra tekrar bakılır. Her emirden sonra şehir tekrar okunup inşaatın başladığı
    // doğrulanır. Döner: bir sonraki liman kontrolünün zamanı (ms) ya da null (kapalı).
    portSay(msg, level = 'info') {
      if (this._portMsg === msg) return;
      this._portMsg = msg;
      this.log(msg, level);
    }

    async buildPorts() {
      const { cfg } = this;
      if (!cfg.buildPorts) return null;
      if (this._portColony !== cfg.colonyId) {
        this._portColony = cfg.colonyId;
        this._portAt = 0;
        this._portMsg = null;
      }
      if (Date.now() < (this._portAt || 0)) return this._portAt;
      const later = (sec) => (this._portAt = Date.now() + sec * 1000);
      const untilDone = (c) => {
        const left = c.constructionEnd - Date.now() / 1000;
        return (left > 0 ? left : 300) + IB.rand(15, 45);
      };
      const cityId = Number(cfg.colonyId);
      const city = await G.city(cityId);
      if (city.busy) return later(untilDone(city));

      const ports = city.positions.filter((p) => G.buildingKey(p) === 'port').slice(0, MAX_PORTS);
      const slots =
        ports.length < MAX_PORTS
          ? city.positions.filter((p) => /buildingGround/.test(p.building) && (/sea/.test(p.building) || ((p.index === 1 || p.index === 2) && !/land/.test(p.building))))
          : [];
      const lowest = ports.reduce((a, p) => (!a || p.level < a.level ? p : a), null);
      const wait = () => later(IB.rand(1200, 2400));
      let label;
      let index;
      if (slots.length && (!lowest || lowest.level > 0)) {
        // Yeni liman: arsa ekranında liman seçeneği olan ilk boş deniz arsası.
        let opt = null;
        let raw = '';
        for (const s of slots) {
          const g = await G.buildingGround(cityId, s.index);
          opt = g.options.find((o) => o.classes.includes('port'));
          raw = raw || g.raw;
          if (opt) {
            index = s.index;
            break;
          }
        }
        if (!opt) {
          this.portSay(
            `Sömürgede (${cfg.colonyName}) boş arsada ticaret limanı kurulamıyor (odun yetmiyor olabilir); 20-40 dk sonra tekrar bakılacak. Arsa ekranı: ${raw}`,
            'warn'
          );
          return wait();
        }
        label = `yeni ticaret limanı (yer ${index})`;
        const errors = await G.constructBuilding({ cityId, position: index, params: opt.params });
        if (errors.length) {
          this.portSay(`Sömürgede ${label} kurulamadı: ${errors.join(' / ')}. 20-40 dk sonra tekrar denenecek.`, 'warn');
          return wait();
        }
      } else if (lowest) {
        index = lowest.index;
        label = `ticaret limanı (yer ${index}) seviye ${lowest.level} → ${lowest.level + 1}`;
        if (lowest.canUpgrade === false) {
          this.portSay(`Sömürgede ${label}: odun/malzeme yetmiyor, 20-40 dk sonra tekrar bakılacak.`);
          return wait();
        }
        const errors = await G.upgradeBuilding({ cityId, position: index, level: lowest.level, building: 'port' });
        if (errors.length) {
          this.portSay(`Sömürgede ${label} yapılamadı: ${errors.join(' / ')}. 20-40 dk sonra tekrar denenecek.`, 'warn');
          return wait();
        }
      } else {
        this.portSay(`Sömürgede (${cfg.colonyName}) liman yok ve boş deniz arsası bulunamadı; liman kurulamıyor. Okunan binalar: ${G.buildingNames(city)}`, 'warn');
        return later(IB.rand(3600, 5400));
      }

      // Oyun hata vermeden reddedebilir: şehri tekrar okuyup inşaatın başladığını doğrula.
      const after = await G.city(cityId);
      const ap = after.positions[index];
      if (ap && ap.isBusy) {
        this._portMsg = null;
        this.log(`Sömürgede ${label} inşaatı başladı.`);
        return later(untilDone(after));
      }
      this.portSay(`Sömürgede ${label}: oyun kabul etmedi (büyük ihtimalle odun yetmiyor), 20-40 dk sonra tekrar bakılacak.`);
      return wait();
    }

    // ---------- Sömürgedeki mızrakçılar ----------
    // Sömürgede ne kadar mızrakçı basılmışsa hepsi kaynak şehre konuşlandırılır. Başka hiçbir şey yapılmaz.
    // 30-50 dk'da bir bakılır. Gemi yetmezse ya da oyun reddederse rotasyon durmaz, sonra tekrar denenir.
    // force: kontrol aralığını beklemeden bak (durmadan önce). Döner: { sent, left } — left: sömürgede kalan mızrakçı.
    async sendSpearmen(force = false) {
      const { cfg, st } = this;
      const none = { sent: false, left: 0 };
      if (!cfg.sendSpearmen) return none;
      if (!force && Date.now() - (this._spearAt || 0) < (this._spearGap || 0)) return none;
      this._spearAt = Date.now();
      this._spearGap = IB.rand(...SPEAR_CHECK_MS);

      const amount = (u) => (u[IB.SPEARMAN] && u[IB.SPEARMAN].amount) || 0;
      const n = amount(await G.units(cfg.colonyId));
      if (!n) return none;
      const warnOnce = (msg) => {
        if (st.notified.spearmen === msg) return;
        st.notified.spearmen = msg;
        this.save();
        this.log(msg + ' Tekrar denenecek.', 'warn');
      };
      try {
        const form = await G.deployForm(cfg.colonyId, cfg.originId);
        await G.deployArmy({ fromCityId: cfg.colonyId, form, units: { [IB.SPEARMAN]: n } });
      } catch (e) {
        if (!(e instanceof GameError) || (e.kind !== 'game' && e.kind !== 'noform')) throw e;
        warnOnce(`${cfg.colonyName} sömürgesindeki ${n} mızrakçı ${cfg.originName} şehrine yollanamadı: ${e.message}`);
        return { sent: false, left: n };
      }
      // Oyun hata vermeden reddedebilir: sömürgeyi tekrar okuyup askerlerin çıktığını doğrula.
      const left = amount(await G.units(cfg.colonyId));
      if (left >= n) {
        warnOnce(`${cfg.colonyName} sömürgesindeki ${n} mızrakçı için konuşlandırma gönderildi ama askerler sömürgede duruyor; oyun kabul etmemiş.`);
        return { sent: false, left };
      }
      st.notified.spearmen = null;
      this.save();
      this.log(`${cfg.colonyName} sömürgesindeki ${n - left} mızrakçı ${cfg.originName} şehrine yollandı.`);
      return { sent: true, left };
    }

    // Gönderimden hemen sonra askerlerin yükleme süresini oyundan ölçer ve öğrenir: limandaki sıranın yeni bitişi
    // (hareket listesinde yüklenen filonun bitişi) − gönderimden hemen önceki bitişi = bizim yüklememiz.
    // Sonraki gönderimlerin zamanı bu ölçümle hesaplanır (bkz. loadingFor). Ölçüm her ana saldırıda tazelenir.
    // queueEnd: gönderimden hemen önce limandaki sıranın bitişi (unix sn); est: gönderimdeki tahmin (loadingFor).
    async learnLoading(weight, queueEnd, est) {
      const { cfg, st } = this;
      if (!weight) return null;
      try {
        const snap = await G.snapshot(cfg.originId);
        const now = IB.now();
        const q = G.portQueue(snap.movements, cfg.originId, now);
        const sec = Math.round(now + q.wait - Math.max(queueEnd, now - 10));
        if (!q.count || sec < 5) {
          this.log(`Yükleme süresi ölçülemedi (limanda yüklenen filo görünmüyor); tahmin ${fmtDur(est.sec)} (${est.src}) kullanılmaya devam edecek.`, 'warn');
          return null;
        }
        const speed = await this.loadSpeed();
        const base = speed ? (weight / speed) * 60 : null;
        const first = !st.loadLearned || Number(st.loadLearned.originId) !== Number(cfg.originId);
        st.loadLearned = { originId: cfg.originId, perMin: (weight / sec) * 60, factor: base ? sec / base : null, weight, sec, at: now };
        this.save();
        const off = Math.abs(sec - est.sec) > 60;
        this.log(
          `Limanda yükleme oyunda ölçüldü: ${weight} yük ${fmtDur(sec)} (tahmin ${fmtDur(est.sec)}: ${est.src}). ` +
            (first ? 'Öğrenildi' : 'Ölçüm tazelendi') +
            '; sonraki gönderimler köy kurulmadan bu kadar erken de yola çıkar.',
          off && !first ? 'warn' : 'info'
        );
        return sec;
      } catch (e) {
        return null;
      }
    }

    // ---------- Asker ihtiyacı ----------
    // Sıradaki saldırı (from) ve ondan sonraki 2 tur (tablonun son seviyesiyle sınırlı) için gereken stok, tur tur.
    // tiers[k]: from..from+k seviyelerinin hepsine yetecek stok. Seviye L için: tablodaki sayı +
    // from..L-1 seviyelerinde o birimden beklenen toplam kayıp.
    // Kışla kuyruğu 3 emir aldığı için her tur ayrı emirde basılır; ilk turun askeri büyük bir emri beklemez.
    // from oyundan okunur (bkz. readVillage); yoldaki askerler ensureStock'ta hareket listesinden sayılır.
    stockPlan(from) {
      const limit = IB.maxTableLevel();
      const to = from ? Math.min(limit, from + AHEAD_ROUNDS - 1) : null;
      const tiers = [];
      if (from && from <= limit) {
        const need = {};
        const lost = {};
        for (let L = from; L <= to; L++) {
          const p = this.plan(L);
          if (!p) break; // tabloda olmayan seviyeye saldırılmaz; ondan sonrası için de stok tutulmaz
          for (const [id, n] of Object.entries(p.units)) need[id] = Math.max(need[id] || 0, n + (lost[id] || 0));
          for (const [id, n] of Object.entries(p.expectedLosses || {})) lost[id] = (lost[id] || 0) + n;
          tiers.push({ ...need });
        }
      }
      return { tiers, from, to: tiers.length ? from + tiers.length - 1 : to, limit };
    }

    // Gönderim zamanı geldi ama asker eksik: basımı asker havuzu yapar (bkz. Manager.ensureStock),
    // burada sadece durum gösterilir ve beklenir.
    async handleMissingUnits(missing, level) {
      const { cfg, st } = this;
      const desc = IB.describeUnits(missing);
      if (!cfg.autoTrain) {
        this.setStatus(`Seviye ${level} için eksik asker: ${desc}. Otomatik basım kapalı; askerler tamamlanınca devam edilecek.`);
        if (!st.notified.missingUnits) {
          st.notified.missingUnits = true;
          this.save();
          IB.notify(`Eksik asker (${this.label})`, `Seviye ${level} için: ${desc}`);
        }
        return 900;
      }
      this.needStockCheck = true;
      const siege = Object.keys(missing).filter((id) => IB.SIEGE_UNITS.has(id));
      if (siege.length) {
        const sd = IB.describeUnits(Object.fromEntries(siege.map((id) => [id, missing[id]])));
        this.setStatus(
          `Seviye ${level} için eksik: ${desc}. ${sd} kuşatma birimi; bot bunları basmaz (ölmezler). Savaştan ya da hareketten dönmeleri bekleniyor; gerçekten eksikse elle bas.`
        );
        return 300;
      }
      const pool = this.mgr.stockInfo[cfg.originId];
      const q = pool && pool.queueEndsIn ? ` Eğitim kuyruğu ${fmtDur(pool.queueEndsIn)} sonra bitiyor.` : '';
      const why = pool && pool.problem ? ` Basım yapılamadı: ${pool.problem}` : '';
      const wait = pool && pool.queueEndsIn ? 'eğitimdekiler bekleniyor' : 'basım bekleniyor';
      this.setStatus(`Seviye ${level} için eksik asker: ${desc}; ${wait}.${q}${why}`);
      const nextBatch = pool && pool.nextBatchIn ? pool.nextBatchIn + 10 : 900;
      return Math.min(MAX_WAIT_SEC, nextBatch);
    }
  }

  // ---------- Rotasyon yöneticisi ve ortak zamanlayıcı ----------

  const Manager = (IB.manager = {
    rotations: [],
    passive: false, // bot başka sekmede çalışıyor; bu sekme sadece izler, kayda yazmaz
    stockInfo: {}, // kaynak şehir -> son asker havuzu hesabı (panel ve durum metinleri için)
    _stockAt: {},
    _stockGap: {},
    _stockMsg: {},
    _siegeMsg: {}, // kuşatma birimi eksik uyarısı (aynısı tekrar yazılmaz)
    _wake: null,
    _looping: false,

    // Kayıttaki güncel durumu mevcut nesnelerin üzerine yükler (panel kartları aynı nesneleri tutar).
    reload() {
      let data = null;
      try {
        data = JSON.parse(localStorage.getItem(KEY));
      } catch (e) {}
      if (!data) return;
      this.rotations = (data.rotations || []).map((d) => {
        const r = this.get(d.id) || new Rotation(d, this);
        r.cfg = cfgOf(d.cfg);
        r.st = { ...ST_DEFAULTS, ...(d.st || {}) };
        return r;
      });
      emit();
    },

    load() {
      let data = null;
      try {
        data = JSON.parse(localStorage.getItem(KEY));
      } catch (e) {}
      if (!data) {
        // Tek rotasyonlu eski sürümün ayarlarını ilk rotasyon olarak taşı.
        try {
          const old = JSON.parse(localStorage.getItem(OLD_KEY));
          if (old && old.cfg) {
            const st = { ...old.st };
            delete st.phase;
            delete st.trainOrder;
            st.setupKey = `${old.cfg.originId}:${old.cfg.colonyId}`;
            data = { rotations: [{ id: 1, cfg: old.cfg, st: { ...st, nextAt: 0 } }] };
          }
        } catch (e) {}
      }
      data = data || { rotations: [] };
      this.migrate(data);
      this.rotations = (data.rotations || []).map((r) => new Rotation(r, this)).sort((a, b) => a.id - b.id);
      if (!this.rotations.length) this.add();
    },

    // Eski sürümde her rotasyon ayrıca Başlat/Durdur ile çalışıyordu; artık Açık tiki ve kartın ayarı yeter.
    // Kendiliğinden (hata yüzünden) durmuş rotasyonlar çalışıyor sayılır: artık durmadan tekrar denerler.
    // Elle durdurulmuş olanlar güncellemeyle kendiliğinden saldırmasın diye: hiçbiri çalışmıyorduysa barbar botu
    // kapalı devralınır; bazıları çalışıyorduysa elle durdurulanların sömürge seçimi boşaltılır (seçince çalışır).
    migrate(data) {
      const rots = data.rotations || [];
      if (!rots.some((r) => r.st && 'running' in r.st)) return;
      const wanted = (r) => r.st && (r.st.running || r.st.stopReason);
      const running = rots.some(wanted);
      IB.migrateRunning('barbar', running, rots.some((r) => r.cfg && r.cfg.originId && r.cfg.colonyId));
      for (const r of rots) {
        if (!r.st) continue;
        if (running && !wanted(r) && r.cfg && r.cfg.colonyId) {
          r.cfg.colonyId = null;
          IB.log(`[R${r.id}] Güncelleme: bu rotasyon elle durdurulmuştu; çalışması için kartta barbar sömürgesini yeniden seç.`, 'warn');
        }
        delete r.st.running;
        delete r.st.stopReason;
      }
      try {
        localStorage.setItem(KEY, JSON.stringify(data));
      } catch (e) {}
    },

    save() {
      try {
        localStorage.setItem(KEY, JSON.stringify({ rotations: this.rotations.map((r) => r.toJSON()) }));
      } catch (e) {}
      emit();
    },

    get(id) {
      return this.rotations.find((r) => r.id === Number(id));
    },

    add() {
      const last = this.rotations[this.rotations.length - 1];
      const cfg = last
        ? { ...CFG_DEFAULTS, autoTrain: last.cfg.autoTrain, sendSpearmen: last.cfg.sendSpearmen, buildPorts: last.cfg.buildPorts, originId: last.cfg.originId }
        : clone(CFG_DEFAULTS);
      // Silinen rotasyonların numaraları yeniden kullanılır: en küçük boş numara verilir.
      let id = 1;
      while (this.get(id)) id++;
      const r = new Rotation({ id, cfg, st: clone(ST_DEFAULTS) }, this);
      this.rotations.push(r);
      this.rotations.sort((a, b) => a.id - b.id);
      this.save();
      return r;
    },

    // Kartın Başlat düğmesi: ayarlar oyundan taze okunarak yeniden doğrulanır, sonra rotasyon çalışır.
    start(id) {
      const r = this.get(id);
      if (!r || this.passive || !r.configured || r.cfg.enabled) return;
      r.cfg.enabled = true;
      r._prepared = null;
      r.st.error = null;
      r.st.nextAt = 0;
      r.st.status = 'Başlatıldı; ayarlar doğrulanıyor…';
      r.log('Başlatıldı.');
      this.save();
      this.wake();
    },

    // Kartın Durdur düğmesi: rotasyon bir sonraki işlemden itibaren hiçbir şey göndermez, asker basmaz.
    // O an yapılmakta olan tek işlem (ör. gönderim) yarıda kesilmez. Kayıtlar korunur; Başlat'la devam eder.
    stop(id) {
      const r = this.get(id);
      if (!r || this.passive || !r.cfg.enabled) return;
      r.cfg.enabled = false;
      r.st.status = 'Durduruldu';
      r.log("Durduruldu; Başlat'a basılana kadar hiçbir şey göndermez.");
      this.save();
      this.wake();
    },

    remove(id) {
      const r = this.get(id);
      if (!r) return;
      this.rotations = this.rotations.filter((x) => x !== r);
      IB.log(`[${r.label}] Rotasyon silindi.`);
      this.save();
    },

    // Kartta ayar değişti: zamanlayıcıyı uyandır (yeni ayar hemen doğrulanır).
    wake() {
      if (this._wake) this._wake();
    },

    sleep(ms) {
      return new Promise((resolve) => {
        const t = setTimeout(resolve, ms);
        this._wake = () => { clearTimeout(t); this._wake = null; resolve(); };
      });
    },

    // Tüm rotasyonları ilgilendiren güvenlik kontrolleri; sorun varsa hepsi durur.
    globalChecks(snap) {
      const desc = (list) =>
        list
          .map((m) => `${(m.origin && m.origin.name) || '?'} → ${(m.target && m.target.name) || '?'} (${IB.stripTags(m.event && m.event.missionText)})`)
          .join('; ');
      // Barbarların bize saldırısı botu durdurmaz; sadece bir kez kayda geçer.
      const barbarianIslands = this.rotations.map((r) => r.cfg.targetIslandId).filter(Boolean);
      const barb = G.barbarianAttacks(snap.movements, barbarianIslands);
      const barbKey = desc(barb);
      if (barb.length && barbKey !== this._barbLogged) IB.log('Barbar saldırısı var, bot devam ediyor: ' + barbKey, 'warn');
      this._barbLogged = barbKey;
      const hostile = G.hostileMovements(snap.movements, barbarianIslands);
      if (hostile.length) throw new GameError('Düşman hareketi tespit edildi: ' + desc(hostile), 'global');
      this._cityIds = snap.cities.map((c) => c.id);
      return new Set(this._cityIds);
    },

    // ---------- Mucizeler: örs (Hephaistos'un Demirhanesi) ve Poseidon ----------
    // Tapınağı olan şehirler 12 saatte bir (ya da şehir listesi değişince) taranır: her şehrin binaları ve adasının harikası
    // okunur. Örs adasındakiler scan.cities, Poseidon adasındakiler scan.poseidon. Mucizenin durumu bu şehirlerin tapınak
    // ekranından okunur (bkz. G.templeState) ve panel/sekmeler için saklanır (ikabot.barbar.forge.v1: state = örs,
    // pstate = Poseidon, dur = şehir başına ölçülen mucize süresi, acts = botun bastıkları, plans = panel metni).
    // Mucizeler rotasyonların son turlarına yetecek anda otomatik basılır (bkz. wonderTick).
    forgeInfo() {
      try {
        return JSON.parse(localStorage.getItem(FORGE_KEY)) || {};
      } catch (e) {
        return {};
      }
    },
    saveForge(info) {
      try {
        localStorage.setItem(FORGE_KEY, JSON.stringify(info));
      } catch (e) {}
    },

    async templeCities(cityIds) {
      const info = this.forgeInfo();
      const key = [...cityIds].sort((a, b) => a - b).join(',');
      const s = info.scan;
      if (s && s.key === key && Array.isArray(s.poseidon) && Date.now() - s.at < FORGE_SCAN_MS) return s;
      const scan = { key, at: Date.now(), cities: [], poseidon: [] };
      const temples = [];
      const islands = {};
      for (const id of cityIds) {
        const c = await G.city(id);
        const t = G.findBuilding(c, 'temple');
        if (!t || (/constructionSite/.test(t.building) && !t.level)) continue; // tapınak yok ya da ilk kez kuruluyor
        if (!islands[c.islandId]) islands[c.islandId] = await G.island(c.islandId);
        const isl = islands[c.islandId];
        const kinds = WONDERS.filter((W) => W.match(isl));
        temples.push(`${c.name} (${isl.wonderName || 'harika adı yok'} #${isl.wonder}${kinds.map((W) => ', ' + W.name.toLowerCase()).join('')})`);
        for (const W of kinds)
          scan[W.scanKey].push({ id: c.id, name: c.name, position: t.index, islandId: c.islandId, wonderLevel: isl.wonderLevel });
      }
      const fresh = this.forgeInfo();
      fresh.scan = scan;
      this.saveForge(fresh);
      const names = (list) => (list.length ? ` (${list.map((c) => c.name).join(', ')})` : '');
      const msg =
        `Mucize taraması: tapınaklı şehirler: ${temples.join(', ') || 'yok'}. ` +
        `Örs adasında tapınaklı şehir: ${scan.cities.length}${names(scan.cities)}; Poseidon adasında: ${scan.poseidon.length}${names(scan.poseidon)}.`;
      if (msg !== info.scanMsg) {
        IB.log(msg);
        const f2 = this.forgeInfo();
        f2.scanMsg = msg;
        this.saveForge(f2);
      }
      return scan;
    },

    // Bir mucizenin şu anki durumu (maxAge sn'den eskiyse oyundan taze okunur). Döner: { at, cities: mucize adasında
    // tapınaklı şehir sayısı, active: true|false|null (anlaşılamadı), until: etkinliğin bitişi, ends: bütün sayaç
    // bitişleri, per: şehir şehir { id, name, position, ready, active, until, ends, act } } ya da okunamadıysa
    // { at, error }. Hata atmaz (duraklatma hariç): saldırı akışını engellemez.
    async wonderNow(kind = 'forge', maxAge = 60) {
      const W = WONDERS.find((w) => w.key === kind);
      const info = this.forgeInfo();
      const old = info[W.stateKey];
      // Okunamadıysa (hata) en erken 5 dk sonra tekrar denenir; maxAge 0 ise hep taze okunur.
      if (old && IB.now() - old.at < (old.error ? Math.min(maxAge, 300) : maxAge)) return old;
      let state;
      try {
        const ids = this._cityIds || [];
        if (!ids.length) throw new GameError('şehir listesi henüz okunmadı', 'session');
        const cities = (await this.templeCities(ids))[W.scanKey] || [];
        let active = false;
        let until = null;
        const ends = [];
        const unknown = [];
        const per = [];
        for (const c of cities) {
          const t = await G.templeState(c.id, c.position);
          ends.push(...t.ends);
          per.push({
            id: c.id, name: c.name, position: c.position, ready: t.ready, active: t.active, until: t.until, ends: t.ends,
            act: t.act, raw: t.raw.slice(0, 600),
          });
          if (t.active === null) unknown.push(`${c.name}: ${t.raw}`);
          else if (t.active) {
            active = true;
            until = Math.max(until || 0, t.until || 0) || null;
          }
        }
        state = { at: IB.now(), cities: cities.length, active: active ? true : unknown.length ? null : false, until, ends, per };
        if (unknown.length) {
          const dump = unknown.join(' || ').slice(0, 4000);
          const dk = kind === 'forge' ? 'dump' : 'pdump';
          const f = this.forgeInfo();
          if (f[dk] !== dump) {
            f[dk] = dump;
            this.saveForge(f);
            IB.log(
              `${W.name} durumu tapınak ekranından anlaşılamadı` +
                (kind === 'forge' ? '; bu sırada ölçülen kayıplar tabloya yazılmaz ve örs otomatik basılmaz.' : '; otomatik basılmaz.') +
                ` Bot çubuğundaki 📋 Günlük dökümünü gönder. ${dump.slice(0, 600)}`,
              'warn'
            );
          }
        }
      } catch (e) {
        if (e instanceof GameError && e.kind === 'paused') throw e;
        if (!(e instanceof GameError)) console.error(e);
        state = { at: IB.now(), error: (e && e.message) || String(e) };
      }
      const f = this.forgeInfo();
      f[W.stateKey] = state;
      this.saveForge(f);
      return state;
    },

    forgeNow(maxAge = 60) {
      return this.wonderNow('forge', maxAge);
    },

    // Otomatik basma açık mı (mucize başına, paneldeki tik; varsayılan açık).
    wonderAuto(kind) {
      try {
        const v = JSON.parse(localStorage.getItem(WONDER_AUTO_KEY) || '{}') || {};
        return v[kind] !== false;
      } catch (e) {
        return true;
      }
    },
    setWonderAuto(kind, on) {
      let v = {};
      try {
        v = JSON.parse(localStorage.getItem(WONDER_AUTO_KEY) || '{}') || {};
      } catch (e) {}
      v[kind] = !!on;
      try {
        localStorage.setItem(WONDER_AUTO_KEY, JSON.stringify(v));
      } catch (e) {}
      const W = WONDERS.find((w) => w.key === kind);
      IB.log(`${W.icon} ${W.name} otomatik basma ${on ? 'açıldı' : 'kapatıldı'}.`);
      this._wonderAt = 0;
      this.wake();
      emit();
    },

    // Tur süreleri (seviye başına ölçülen; ölçülmeyen seviye ölçülenlerin ortalaması) ve savaş süreleri.
    cycleModel() {
      const limit = IB.maxTableLevel();
      const cycles = {};
      const battles = {};
      for (let L = 1; L <= limit; L++) {
        const t = IB.levelTimes(L);
        if (t && t.cycle) cycles[L] = t.cycle;
        if (t && t.battle) battles[L] = t.battle;
      }
      const avg = (o) => {
        const v = Object.values(o);
        return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
      };
      const ac = avg(cycles);
      const ab = avg(battles);
      return {
        measured: Object.keys(cycles).length,
        cycle: (L) => cycles[L] || ac,
        battle: (L) => battles[L] || ab || 1800,
      };
    },

    // Çalışan rotasyonların son savaşlarının tahmini bitişleri.
    rotationEnds() {
      const cyc = this.cycleModel();
      const running = this.rotations.filter((r) => r.ready);
      const ends = [];
      for (const r of running) {
        const end = r.expectedEnd(cyc);
        if (end) ends.push({ label: r.label, end });
      }
      return { ends, running: running.length, measured: cyc.measured };
    },

    // Bir mucizenin planı (istek yapmaz). Döner: { msg, next: sonraki bakış (sn), fire: basılacak şehir, start, E }.
    // Mucizenin süresi sabit (örs 1 gün, Poseidon 4 saat; kullanıcının verdiği değer). Her şehrin bekleme süresi (tekrar
    // basılabileceği an) oyundan, tapınak ekranındaki sayaçtan okunur. En yakın biten rotasyonun son savaşı E ise n şehir
    // art arda basılır: ilk basma E − n × süre; her şehir kendi sırası gelmeden önce beklemesini bitirmiş olmalı.
    // Açıklamada rotasyonun kalanının ne kadarının mucizeli (örslü), ne kadarının mucizesiz geçeceği yazar.
    wonderPlan(W, state, re) {
      const now = IB.now();
      const D = W.dur;
      if (!state) return { msg: 'durum henüz okunmadı.', next: now + 300 };
      if (state.error) return { msg: `durum okunamadı: ${state.error}`, next: now + 600 };
      const per = state.per || [];
      if (!per.length) return { msg: 'mucize adasında tapınaklı şehrin yok.', next: now + WONDER_RECHECK_SEC };
      if (state.active === null) return { msg: 'tapınak ekranından anlaşılamadı; basılmıyor (📋 Günlük dökümünü gönder).', next: now + WONDER_RECHECK_SEC };
      const info = this.forgeInfo();
      const on = W.key === 'forge' ? 'örslü' : `${W.name}'lu`;
      const off = W.key === 'forge' ? 'örssüz' : `${W.name}'suz`;
      // Şehrin tekrar basılabileceği an: düğme açıksa şimdi; değilse oyunun sayaçlarından en geç biteni (etkinken iki sayaç
      // olur: kısa olan etkinliğin, uzun olan beklemenin bitişi). Sayaç yoksa ve düğme kapalıysa bilinmiyor (null).
      const readyAt = (c) => {
        const fut = (c.ends || []).filter((e) => e > now);
        if (c.ready === true) return now;
        if (fut.length && !(c.active && fut.length < 2 && c.until && Math.max(...fut) <= c.until)) return Math.max(...fut);
        if (c.ready === null && !c.active && !fut.length) return now;
        // Etkinken sadece etkinliğin sayacı göründüyse: botun bastığı an + oyundan ölçülen bekleme süresi.
        const cd = info.cd && info.cd[c.id];
        const last = [...(info.acts || [])].reverse().find((a) => a.cityId === c.id && a.kind === W.key);
        if (cd && last && last.at + cd > now) return last.at + cd;
        return null;
      };
      const cdNote = (c) => {
        const r = readyAt(c);
        const cd = info.cd && info.cd[c.id];
        return `${c.name}: ${r === null ? 'bekleme okunamadı' : r <= now ? 'basılabilir' : `bekleme ${fmtWhen(r)} bitiyor`}` +
          (cd ? `, bekleme süresi ${fmtHours(cd)} (oyundan)` : '');
      };
      const cds = per.map(cdNote).join('; ');
      const fut = re.ends.filter((x) => x.end - now >= WONDER_MIN_LEFT).sort((a, b) => a.end - b.end);
      const E = fut[0] || null;
      const activeNow = state.active && state.until > now;
      if (activeNow) {
        let msg = `ETKİN, bitiş ${fmtWhen(state.until)}.`;
        if (E) {
          const left = E.end - now;
          const covered = Math.min(left, state.until - now);
          msg += ` ${E.label} son savaşına ${fmtHours(left)} kaldı: ${fmtHours(covered)} ${on}, ${fmtHours(left - covered)} ${off}.`;
        }
        return { msg: `${msg} ${cds}.`, next: state.until + 30, active: true, E };
      }
      const block = (this._wonderBlock || {})[W.key];
      if (block && block.until > now) return { msg: block.msg, next: block.until };
      if (!E)
        return {
          msg: (!re.running
            ? 'çalışan rotasyon yok; basılmıyor.'
            : re.measured === 0
              ? 'seviyelerin tur süreleri henüz ölçülmedi; rotasyonun bitişi hesaplanamıyor, basılmıyor.'
              : 'rotasyonların son savaşına 1 saatten az kaldı ya da rotasyon bitti; basılmıyor.') + ` ${cds}.`,
          next: now + WONDER_RECHECK_SEC,
        };
      const cand = per.map((c) => ({ c, r: readyAt(c) })).filter((x) => x.r !== null).sort((a, b) => a.r - b.r);
      // En çok şehirle yapılabilen zincir: i. şehir (0'dan) s0 + i × D anında basılır, o ana kadar beklemesi bitmiş olmalı.
      // Son şehrin sırası son savaştan en az 1 saat önce başlamalı (yoksa boşa gider).
      let plan = null;
      for (let n = cand.length; n >= 1 && !plan; n--) {
        const s0 = Math.max(E.end - n * D, now);
        const ok = cand.slice(0, n).every((x, i) => x.r <= s0 + i * D + 60) && s0 + (n - 1) * D <= E.end - WONDER_MIN_LEFT;
        if (ok) plan = { n, s0 };
      }
      if (!plan) {
        const nx = cand.length ? cand[0].r : null;
        return {
          msg: `${E.label} son savaşı ~${fmtWhen(E.end)}; ${W.name} o zamana kadar basılamıyor (bekleme). Rotasyonun kalanı ${fmtHours(E.end - now)} ${off} geçecek. ${cds}.`,
          next: nx && nx > now ? nx + 30 : now + WONDER_RECHECK_SEC,
          E,
        };
      }
      const left = E.end - now;
      const covered = Math.min(E.end - plan.s0, plan.n * D);
      const base =
        `${E.label} son savaşı ~${fmtWhen(E.end)} (kalan ${fmtHours(left)}): ` +
        `ilk ${fmtHours(plan.s0 - now)} ${off}, son ${fmtHours(covered)} ${on} (${plan.n} × ${fmtHours(D)})`;
      const first = cand[0];
      if (now >= plan.s0 && first.r <= now + 60) return { msg: `${base} → şimdi basılıyor. ${cds}.`, fire: first.c, start: plan.s0, E };
      return { msg: `${base} → ${fmtWhen(plan.s0)} basılacak (${fmtHours(plan.s0 - now)} sonra). ${cds}.`, next: plan.s0, start: plan.s0, E };
    },

    // Mucizeyi basar ve sonucu oyundan taze okuyarak doğrular; bekleme süresi oyunun sayacından okunup saklanır.
    async fireWonder(W, p) {
      const c = p.fire;
      const at = IB.now();
      const blockFor = (sec, msg) => {
        this._wonderBlock = this._wonderBlock || {};
        this._wonderBlock[W.key] = { until: IB.now() + sec, msg };
        return { msg, next: IB.now() + sec, E: p.E };
      };
      let res;
      try {
        res = await G.activateWonder(c.id, c.position, c.act);
      } catch (e) {
        if (e instanceof GameError && e.kind === 'paused') throw e;
        IB.log(`${W.icon} ${W.name} basılamadı (${c.name}): ${(e && e.message) || e}. 15 dk sonra tekrar denenecek.`, 'warn');
        return blockFor(900, `basılamadı: ${(e && e.message) || e}; 15 dk sonra tekrar denenecek.`);
      }
      if (res.errors.length) {
        IB.log(`${W.icon} ${W.name} basılamadı (${c.name}), oyunun cevabı: ${res.errors.join(' / ')}. 1 saat sonra tekrar denenecek.`, 'warn');
        return blockFor(3600, `oyun basmayı kabul etmedi: ${res.errors.join(' / ')}; 1 saat sonra tekrar denenecek.`);
      }
      const st = await this.wonderNow(W.key, 0);
      const me = (st.per || []).find((x) => x.id === c.id);
      const until = me && me.active && me.until ? me.until : st.active && st.until ? st.until : null;
      if (!until || until <= at) {
        const f = this.forgeInfo();
        f.actDump = `${W.name} ${c.name}: istek ${JSON.stringify(c.act || 'bilinen istek')}; cevap: ${(res.successes || []).join(' / ') || '-'}; ekran: ${(me && me.raw) || st.error || '?'}`.slice(0, 3000);
        this.saveForge(f);
        IB.log(
          `${W.icon} ${W.name} basma isteği gönderildi (${c.name}) ama mucize etkin görünmüyor. 6 saat tekrar denenmeyecek; ` +
            'bot çubuğundaki 📋 Günlük dökümünü gönder.',
          'warn'
        );
        return blockFor(6 * 3600, 'basıldı ama etkin görünmüyor; 6 saat beklenecek (📋 Günlük dökümünü gönder).');
      }
      // Bekleme süresi (tekrar basılabileceği an − basma anı) oyunun sayaçlarından okunur ve saklanır.
      const cdEnd = Math.max(0, ...((me && me.ends) || []).filter((e) => e > until + 60));
      const f = this.forgeInfo();
      if (cdEnd) {
        f.cd = f.cd || {};
        f.cd[c.id] = Math.round(cdEnd - at);
      }
      f.acts = [...(f.acts || []), { kind: W.key, cityId: c.id, at: Math.round(at), until }].slice(-20);
      this.saveForge(f);
      const msg =
        `${W.icon} ${W.name} basıldı (${c.name}): bitiş ${fmtWhen(until)} (${fmtHours(until - at)})` +
        (cdEnd ? `, tekrar basılabilir ${fmtWhen(cdEnd)} (bekleme ${fmtHours(cdEnd - at)}, oyundan). ` : '. ') +
        `${p.E.label} rotasyonunun son savaşı ~${fmtWhen(p.E.end)}.`;
      IB.log(msg);
      IB.notify(`${W.name} basıldı`, msg);
      return { msg: `ETKİN, bitiş ${fmtWhen(until)}.`, next: until + 30, E: p.E, fired: true };
    },

    // Barbar döngüsünde her turda çağrılır; zamanı gelmediyse hemen döner. Her mucize için plan çıkarılır, basma anı
    // geldiyse tapınak ekranı taze okunup plan doğrulanır ve basılır. Plan metni panel için saklanır.
    async wonderTick() {
      if (Date.now() < (this._wonderAt || 0)) return;
      const now = IB.now();
      const re = this.rotationEnds();
      const plans = {};
      let next = now + WONDER_RECHECK_SEC;
      for (const W of WONDERS) {
        const cached = this.forgeInfo()[W.stateKey];
        // Okunan sayaçlardan biri bittiyse (mucize bitti / bekleme bitti) durum eskidir: taze oku.
        const stale = cached && !cached.error && (cached.ends || []).some((e) => e <= now && e > cached.at);
        let state = await this.wonderNow(W.key, stale ? 0 : FORGE_STATE_SEC);
        let p = this.wonderPlan(W, state, re);
        const auto = this.wonderAuto(W.key);
        if (p.fire && auto) {
          state = await this.wonderNow(W.key, 0);
          p = this.wonderPlan(W, state, re);
          if (p.fire) p = await this.fireWonder(W, p);
          if (p.fired) p = this.wonderPlan(W, this.forgeInfo()[W.stateKey], re); // örslü/örssüz dökümüyle
        } else if (p.fire) {
          p = { ...p, msg: p.msg.replace('şimdi basılıyor', 'basma zamanı geldi ama otomatik basma kapalı'), next: now + WONDER_RECHECK_SEC };
        } else if (!auto) p = { ...p, msg: p.msg + ' (Otomatik basma kapalı.)' };
        plans[W.key] = { at: IB.now(), msg: p.msg, start: p.start || null, end: p.E ? p.E.end : null };
        if (p.next) next = Math.min(next, p.next);
        // Plan (basma anı) belirgin değişince günlüğe bir kez yazılır.
        this._wonderLogged = this._wonderLogged || {};
        if (auto && p.start && IB.now() < p.start) {
          const lk = Math.round(p.start / 1800);
          if (this._wonderLogged[W.key] !== lk) {
            this._wonderLogged[W.key] = lk;
            IB.log(`${W.icon} ${W.name} planı: ${p.msg}`);
          }
        }
      }
      const f = this.forgeInfo();
      f.plans = plans;
      this.saveForge(f);
      emit();
      this._wonderAt = Math.max(Date.now() + 60000, next * 1000);
    },

    // Örs şu an etkin ve en az 1 saat daha sürecek mi (son okunan duruma göre; istek yapmaz).
    forgeOn() {
      const s = this.forgeInfo().state;
      return !!(s && s.active && s.until && s.until > IB.now() + 3600);
    },

    // ---------- Asker havuzu ----------
    // Aynı kaynak şehri kullanan tüm çalışan rotasyonların önümüzdeki turları için gereken askerleri toplar;
    // şehirdeki + kışla kuyruğundaki + yolda olup dönecek askerlerle karşılaştırır, eksiği tur başına ayrı emirle
    // (kışla en fazla 3 emir alır) sırayla basar: önce sıradaki saldırının, sonra ondan sonraki 2 turun eksiği.
    // Kuyruk oyundan okunduğu için daha önce verilen emirler tekrar basılmaz.
    // Bu kaynak şehrin bir sonraki kontrolüne kadar beklenecek süre (her kontrolden sonra yeniden rastgele seçilir).
    stockGap(originId) {
      if (!this._stockGap[originId]) this._stockGap[originId] = IB.rand(...STOCK_CHECK_MS);
      return this._stockGap[originId];
    },

    stockOrigins() {
      return [...new Set(this.rotations.filter((r) => r.ready && r.cfg.autoTrain).map((r) => Number(r.cfg.originId)))];
    },

    // Düzenli veri kontrolü: zamanı gelen her kaynak şehrin asker havuzunu kontrol eder.
    async checkStocks() {
      for (const originId of this.stockOrigins()) {
        if (IB.isPaused('barbar')) return;
        if (Date.now() - (this._stockAt[originId] || 0) < this.stockGap(originId)) continue;
        try {
          await this.ensureStock(originId);
        } catch (e) {
          if (e instanceof GameError && e.kind === 'paused') return;
          if (!(e instanceof GameError)) console.error(e);
          IB.log(`[Asker havuzu] Kontrol yapılamadı, sonra tekrar denenecek: ${e.message || e}`, 'warn');
        }
      }
    },

    async ensureStock(originId) {
      originId = Number(originId);
      const rots = this.rotations.filter((r) => r.ready && Number(r.cfg.originId) === originId && r.cfg.autoTrain);
      if (!rots.length) return;
      this._stockAt[originId] = Date.now();
      this._stockGap[originId] = IB.rand(...STOCK_CHECK_MS);

      // tiers[k]: tüm rotasyonların ilk k+1 turu için gereken stok. Turu daha az kalan rotasyon (son seviyeye
      // yaklaşmış) son turunun ihtiyacıyla devam eder.
      const tiers = Array.from({ length: AHEAD_ROUNDS }, () => ({}));
      const ranges = [];
      // Asker ihtiyaçları toplanır. Kuşatma birimleri (şahmerdan/mancınık/havan topu) hiç ölmez; rotasyonlar aynı
      // birimleri sırayla kullanır, bu yüzden toplanmaz, en büyük ihtiyaç alınır.
      const merge = (into, from) => {
        for (const [id, n] of Object.entries(from)) into[id] = IB.SIEGE_UNITS.has(id) ? Math.max(into[id] || 0, n) : (into[id] || 0) + n;
      };
      // Her şey oyundan okunur: köylerin seviyesi, yoldaki askerler, şehirdekiler ve kışla kuyruğu.
      // Yoldaki askerler hareket listesinden sayılır (rotasyon yeniden başlatılsa ya da sömürge değişse de görünür).
      const snap = await G.snapshot(originId);
      const returning = G.plunderArmyFrom(snap.movements, originId);
      for (const r of rots) {
        const v = await r.readVillage(snap.movements);
        // Köye giden saldırı henüz savaşmadı: o seviyenin beklenen kayıpları dönecek askerden düşülür.
        if (v.attacking) {
          const cur = r.plan(v.level);
          if (cur)
            for (const [id, n] of Object.entries(cur.expectedLosses || {}))
              if (returning[id]) returning[id] = Math.max(0, returning[id] - n);
        }
        // Şahmerdan taktiğinin şahmerdanı geri döner: yoldayken "dönecek" sayılır, yenisi basılmaz.
        const p = r.stockPlan(v.next);
        if (!p.tiers.length) continue;
        tiers.forEach((t, k) => merge(t, p.tiers[Math.min(k, p.tiers.length - 1)]));
        ranges.push(`R${r.id} sv ${p.from}${p.to > p.from ? '-' + p.to : ''}`);
      }
      // Taktiğin yoldaki (henüz savaşmamış) askerlerinin hepsi "dönecek" sayılır: kayıp tahmin edilmez, savaştan sonra
      // dönüş yolunda sadece sağ kalanlar görünür ve ölenler o an basılır (bkz. measureTacticLoss).
      // Şahmerdan taktiğinin askerleri (1 şahmerdan, 30 hoplit, 12 havan topu) de şehirde hazır olmalı; taktik sıradaki
      // saldırıdan önce döndüğü için toplanmaz. Ölenler savaştan sonra ölçülüp basılır (measureTacticLoss).
      if (ranges.length) {
        for (const [id, n] of Object.entries({ ...TACTIC_RAM, ...TACTIC_UNITS })) for (const t of tiers) t[id] = Math.max(t[id] || 0, n);
      }
      const need = tiers[tiers.length - 1];
      if (!Object.keys(need).length) return;

      const city = await G.city(originId);
      const barracks = G.findBuilding(city, 'barracks');
      const blocked = !barracks
        ? `Kışla bulunamadı (okunan binalar: ${G.buildingNames(city)}); basım yapılamıyor.`
        : barracks.building.includes('constructionSite')
        ? 'Kışla geliştiriliyor; bitince asker basılacak.'
        : null;
      if (blocked) {
        if (this._stockMsg[originId] !== blocked) IB.log(`[Asker havuzu ${city.name}] ${blocked}`, 'warn');
        this._stockMsg[originId] = blocked;
        return;
      }
      const info = await G.barracksInfo(originId, barracks.index);
      const home = await G.units(originId);
      const queued = {};
      for (const b of info.queue) for (const [id, n] of Object.entries(b.units)) queued[id] = (queued[id] || 0) + n;

      const deficit = {};
      const siegeShort = {}; // kuşatma birimi (havan topu, şahmerdan, mancınık): bot HİÇ basmaz, sadece uyarır
      const have = {};
      const parts = [];
      for (const [id, n] of Object.entries(need)) {
        const h = (home[id] && home[id].amount) || 0;
        have[id] = h + (queued[id] || 0) + (returning[id] || 0);
        if (have[id] < n) (IB.SIEGE_UNITS.has(id) ? siegeShort : deficit)[id] = n - have[id];
        parts.push(`${IB.UNIT_NAMES[id] || id}: gereken ${n}, elde ${have[id]} (şehirde ${h}, eğitimde ${queued[id] || 0}, dönecek ${returning[id] || 0})`);
      }
      // Kuşatma birimleri barbar savaşında ölmez; eksik görünmeleri (savaşta ya da başka bir harekette oldukları için
      // sayılmamaları) basım sebebi değildir. Gerçekten eksikse elle basılır.
      const siegeKey = JSON.stringify(siegeShort);
      if (Object.keys(siegeShort).length && this._siegeMsg[originId] !== siegeKey)
        IB.log(
          `[Asker havuzu ${city.name}] ${IB.describeUnits(siegeShort)} eksik görünüyor; kuşatma birimleri ölmediği için bot bunları basmaz ` +
            `(şu an savaşta ya da başka bir harekette olabilirler). Gerçekten eksikse elle bas. ${parts.join('; ')}.`,
          'warn'
        );
      this._siegeMsg[originId] = siegeKey;
      parts.unshift(`Hedef: ${ranges.join(', ')}`);
      const ends = info.queue.map((b) => b.endsIn).filter((x) => x !== null);
      this.stockInfo[originId] = {
        need,
        have,
        deficit,
        ranges,
        checkedAt: Date.now(),
        queueEndsIn: ends.length ? Math.max(...ends) : null,
        nextBatchIn: ends.length ? Math.min(...ends) : null,
      };

      const prefix = `[Asker havuzu ${city.name}] `;
      const say = (msg, level = 'info') => {
        // Basım yapılamadıysa sebebi rotasyonun durum metninde de görünsün.
        if (level === 'warn') this.stockInfo[originId].problem = msg;
        // Aynı mesajı her kontrolde tekrar yazma.
        if (this._stockMsg[originId] === msg) return;
        this._stockMsg[originId] = msg;
        IB.log(prefix + msg, level);
      };

      if (!Object.keys(deficit).length) {
        say(`Önümüzdeki turlar için asker yeterli. ${parts.join('; ')}.`);
        return;
      }
      if (info.queue.length >= QUEUE_MAX) {
        say(`Eksik ${IB.describeUnits(deficit)} var ama kışla kuyruğu dolu (en fazla ${QUEUE_MAX} emir); sıra açılınca basılacak. ${parts.join('; ')}.`, 'warn');
        return;
      }
      // Kışlada basılamayan birimler (formda pasif) emre konmaz: oyun böyle bir emri tümüyle yok sayıyor.
      const blockedUnits = {};
      for (const id of Object.keys(deficit)) {
        if (!info.fields || info.trainable.includes(id)) continue;
        blockedUnits[id] = deficit[id];
        delete deficit[id];
      }
      const blockedNote = Object.keys(blockedUnits).length
        ? ` ${IB.describeUnits(blockedUnits)} bu kışlada basılamıyor (araştırma ya da kışla seviyesi eksik olabilir); elle basılmalı.`
        : '';
      if (!Object.keys(deficit).length) {
        say(`Eksik asker basılamıyor.${blockedNote} ${parts.join('; ')}.`, 'warn');
        return;
      }

      const total = (q) => q.reduce((s, b) => s + Object.values(b.units).reduce((a, n) => a + n, 0), 0);
      // Emri verir; oyun hata vermeden yok sayabildiği için kuyruğu yeniden okuyup emrin girdiğini doğrular.
      const train = async (units, before) => {
        units = IB.withoutSiege(units); // son güvenlik: kuşatma birimi asla emre girmez
        if (!Object.keys(units).length) return { ok: false, why: 'kuşatma birimi basılmaz', info: before };
        let res;
        try {
          res = await G.trainUnits({ cityId: originId, position: barracks.index, units, info: before });
        } catch (e) {
          if (e instanceof GameError && e.kind === 'game') res = { ok: false, errors: [e.message] };
          else throw e;
        }
        if (!res.ok) return { ok: false, why: res.errors.join(' / '), info: before };
        const after = await G.barracksInfo(originId, barracks.index);
        if (after.queue.length > before.queue.length || total(after.queue) > total(before.queue)) return { ok: true, info: after };
        const msg = (res.messages || []).join(' / ');
        return { ok: false, why: `kışla kuyruğunda görünmüyor, oyun kabul etmemiş${msg ? ' (' + msg + ')' : ''}`, info: after };
      };

      // Tur tur basım: her tur kendi emrinde, sadece önceki turların üstüne o turun ek ihtiyacı kadar.
      // Böylece sıradaki saldırının askeri küçük bir emirle hemen eğitime girer, ileriki turlarınki arkasından.
      // Bir tur basılamazsa (kaynak, kuyruk, oyun reddi) sonrakiler denenmez; bir sonraki kontrolde tekrar bakılır.
      let cur = info;
      const ordered = {};
      const done = [];
      const failed = [];
      for (let k = 0; k < tiers.length; k++) {
        const want = {};
        for (const [id, n] of Object.entries(tiers[k])) {
          if (blockedUnits[id] || IB.SIEGE_UNITS.has(id)) continue; // kuşatma birimi asla basılmaz
          const d = n - (have[id] || 0) - (ordered[id] || 0);
          if (d > 0) want[id] = d;
        }
        if (!Object.keys(want).length) continue;
        const label = `${k + 1}. tur`;
        if (cur.queue.length >= QUEUE_MAX) {
          failed.push(`${label} ${IB.describeUnits(want)}: kışla kuyruğu dolu`);
          break;
        }
        const order = G.affordable(cur, want);
        if (!Object.keys(order).length) {
          failed.push(`${label} ${IB.describeUnits(want)}: şehirde kaynak/vatandaş yetmiyor`);
          break;
        }
        let r = await train(order, cur);
        cur = r.info;
        const got = {};
        if (r.ok) Object.assign(got, order);
        else if (Object.keys(order).length > 1) {
          // Karışık emir reddedildi: birimleri tek tek dene ki biri diğerlerini engellemesin.
          for (const id of Object.keys(order)) {
            if (cur.queue.length >= QUEUE_MAX) {
              failed.push(`${label} ${IB.describeUnits({ [id]: order[id] })}: kışla kuyruğu doldu`);
              continue;
            }
            r = await train({ [id]: order[id] }, cur);
            cur = r.info;
            if (r.ok) got[id] = order[id];
            else failed.push(`${label} ${IB.describeUnits({ [id]: order[id] })}: ${r.why}`);
          }
        } else failed.push(`${label} ${IB.describeUnits(order)}: ${r.why}`);
        for (const [id, n] of Object.entries(got)) ordered[id] = (ordered[id] || 0) + n;
        if (Object.keys(got).length) {
          const short = IB.describeUnits(got) !== IB.describeUnits(want) ? ` (gereken ${IB.describeUnits(want)}, kaynak bu kadarına yetti)` : '';
          done.push(`${label} ${IB.describeUnits(got)}${short}`);
        }
        if (IB.describeUnits(got) !== IB.describeUnits(want)) break;
      }

      if (done.length) {
        this._stockMsg[originId] = null;
        IB.log(`${prefix}Önden basım: ${done.join(' / ')} eğitime verildi.${blockedNote} ${parts.join('; ')}.`);
      }
      if (failed.length) say(`Basılamadı: ${failed.join(' / ')}. Tekrar denenecek, bot devam ediyor.${blockedNote} ${parts.join('; ')}.`, 'warn');
    },

    // Döngü hiç bitmez: tik kapalıyken bekler, açıkken ayarlanmış rotasyonları çalıştırır. Hiçbir hata botu
    // durdurmaz: sorunlu rotasyon hatayı gösterip birkaç dakika sonra tekrar dener, diğerleri etkilenmez.
    async loop() {
      if (this._looping) return;
      this._looping = true;
      let httpFailures = 0;
      const heartbeat = setInterval(() => {
        if (!this.passive) lock.refresh();
      }, 30000);
      try {
        for (;;) {
          try {
            if (!(await lock.acquire())) {
              // Başka sekme çalışıyor: kayda yazma (onun güncel verisini ezer), sadece izle.
              if (!this.passive) {
                this.passive = true;
                this.reload();
              }
              await this.sleep(60000);
              continue;
            }
            if (this.passive) {
              // Çalışan sekme kapandı, görev bu sekmeye geçti: önce onun bıraktığı güncel durumu yükle.
              this.passive = false;
              this.reload();
              IB.log('Bot bu sekmede devam ediyor (önceki sekme kapandı).');
            }

            // Kapalı: hiçbir şey yapma, açılana kadar bekle. Zamanı geçen işler açılınca hemen yapılır.
            if (IB.isPaused('barbar')) {
              await this.sleep(60000);
              continue;
            }

            const due = this.rotations.filter((r) => r.running && (r.st.nextAt || 0) <= Date.now());
            for (const r of due) {
              if (IB.isPaused('barbar')) break;
              if (!this.rotations.includes(r) || !r.running) continue; // bu arada silindi, durduruldu ya da ayarı boşaltıldı
              let waitSec = 60;
              try {
                this.current = r.id; // panelde "şu an" satırı için
                emit();
                // Yeni ya da değişmiş ayar (ve sayfa açılışı): önce oyundan taze okunarak doğrulanır.
                if (!r.ready) await r.activate();
                // Doğrulama sürerken ayar değişti ya da durduruldu: bu turda bir şey yapılmaz (yeni ayar hemen doğrulanır).
                if (!r.ready) continue;
                // Önceki rotasyon işlem yapmış olabilir: her rotasyon taze durumla çalışır.
                const snap = await G.snapshot(r.cfg.originId);
                const ids = this.globalChecks(snap);
                waitSec = await r.tick(snap, ids);
                // Saldırı gönderildi ya da asker eksik: bu kaynak şehrin havuzunu beklemeden kontrol et.
                if (r.needStockCheck) {
                  r.needStockCheck = false;
                  this._stockAt[Number(r.cfg.originId)] = 0;
                }
                httpFailures = 0;
                r.recovered();
              } catch (e) {
                // Tik kapatılınca iş yarıda kesildi: kayıt değiştirilmez, açılınca bu rotasyon oyundan taze okunarak yeniden çalışır.
                if (e instanceof GameError && e.kind === 'paused') break;
                if (!(e instanceof GameError)) console.error(e);
                if (e instanceof GameError && e.kind === 'http') httpFailures++;
                // Düşman hareketi: o geçene kadar 3 dk'da bir bakılır, bu arada hiçbir şey gönderilmez.
                waitSec = e instanceof GameError && e.kind === 'global' ? 180 : IB.retryWait(e, httpFailures);
                r.fail(e, waitSec);
                // Bağlantı/oturum sorunu bütün rotasyonları etkiler: hepsi aynı süre bekleyip tekrar dener.
                if (e instanceof GameError && (e.kind === 'http' || e.kind === 'session')) {
                  for (const o of this.rotations) if (o.running) o.st.nextAt = Math.max(o.st.nextAt || 0, Date.now() + waitSec * 1000);
                  this.save();
                  break;
                }
              }
              if (!this.rotations.includes(r)) continue;
              waitSec = Math.min(MAX_WAIT_SEC, Math.max(10, Number(waitSec) || 60));
              // Uzun beklemeler rastgele en fazla 1 dk kısaltılır (asla uzatılmaz; gönderim anı kaçmasın).
              if (waitSec > 90) waitSec -= Math.random() * Math.min(60, waitSec * 0.15);
              r.st.nextAt = Date.now() + waitSec * 1000;
              this.save();
            }

            this.current = 'stock';
            emit();
            await this.checkStocks();
            // Mucizeler (örs, Poseidon): durum yarım saatte bir tazelenir, basma anı gelince otomatik basılır.
            const wonderOn = this.rotations.some((r) => r.ready) && !IB.isPaused('barbar');
            if (wonderOn) {
              this.current = 'wonder';
              emit();
              try {
                await this.wonderTick();
              } catch (e) {
                if (!(e instanceof GameError && e.kind === 'paused')) {
                  console.error(e);
                  const m = (e && e.message) || String(e);
                  if (this._wonderErr !== m) IB.log(`Mucize planı hatası: ${m}. 10 dk sonra tekrar denenecek.`, 'warn');
                  this._wonderErr = m;
                  this._wonderAt = Date.now() + 600000;
                }
              }
            }
            this.current = null;
            emit();

            const nexts = this.rotations.filter((r) => r.running).map((r) => r.st.nextAt || 0);
            if (wonderOn && this._wonderAt) nexts.push(this._wonderAt);
            for (const o of this.stockOrigins()) nexts.push((this._stockAt[o] || 0) + this.stockGap(o));
            const waitMs = nexts.length ? Math.min(MAX_WAIT_SEC * 1000, Math.max(1000, Math.min(...nexts) - Date.now())) : 60000;
            await this.sleep(waitMs);
          } catch (e) {
            // Beklenmeyen hata döngüyü bitirmesin: günlüğe yaz, biraz bekle, devam et.
            console.error(e);
            this.current = null;
            IB.log(`Beklenmeyen hata: ${(e && e.message) || e}. 1 dk sonra devam edilecek.`, 'warn');
            await IB.sleep(60000);
          }
        }
      } finally {
        clearInterval(heartbeat);
        this._looping = false;
        this.current = null;
        lock.release();
      }
    },
  });

  Manager.load();
  // Seviye tablosu değişince, tablo yüzünden bekleyen (seviyesi tabloda olmayan ya da son seviyeyi bitirmiş) rotasyonlar
  // hemen tekrar bakar.
  IB.onTableChange(() => {
    if (Manager.passive) return;
    let any = false;
    for (const r of Manager.rotations) {
      if (!r.waitingTable) continue;
      r.waitingTable = false;
      r.st.nextAt = 0;
      any = true;
    }
    if (any) Manager.wake();
  });
  // Duraklatma açılıp kapanınca bekleyen döngüyü uyandır (devam ettirilince beklemeden sürsün).
  IB.onPauseChange((bot) => {
    if (bot === 'barbar' && Manager._wake) Manager._wake();
  });
  // 🔄 Şimdi (bkz. IB.refreshNow): çalışan rotasyonlar ve asker havuzu planlanan bekleme beklenmeden oyundan taze
  // okunur. Zamanlı adımlar öne çekilmez (ör. şahmerdandan 60-90 sn sonraki sefer, köyün kurulması); onlar kendi
  // saatlerini kayıttan bilir, bot sadece hemen bakar ve kalan süreyi yeniden hesaplar.
  IB.onRefresh((bot) => {
    if (bot !== 'barbar' || Manager.passive || !Manager._looping || IB.isPaused('barbar')) return;
    if (!Manager.rotations.some((r) => r.running)) return;
    for (const r of Manager.rotations) if (r.running) r.st.nextAt = 0;
    Manager._stockAt = {};
    Manager._wonderAt = 0;
    IB.log('Şimdi kontrol et istendi: çalışan rotasyonlar ve asker havuzu beklemeden oyundan okunuyor.');
    Manager.save();
    Manager.wake();
  });
  window.addEventListener('beforeunload', () => lock.release());
  // Başka sekme kayda yazdıysa ve bu sekme çalışan sekme değilse, güncel durumu göster.
  window.addEventListener('storage', (e) => {
    if (e.key === KEY && (Manager.passive || !Manager._looping)) Manager.reload();
  });
  // Sayfa açılınca döngü başlar; bir sebeple biterse bekçi yeniden başlatır (diğer botlar gibi).
  if (IB.inGame()) {
    setTimeout(() => Manager.loop(), 5000);
    setInterval(() => { if (!Manager._looping) Manager.loop(); }, 120000);
  }
})();
