// Üzüm kontrol botu. Diğer botlardan tamamen ayrı çalışır; sadece api.js/game.js'teki istek katmanını paylaşır.
// Mantık: seçili her şehrin üzümü düzenli okunur. Şehirdeki üzüm (yoldaki üzümle birlikte) 12 saatlik tüketime
// yetmiyorsa kaynak şehirden 24 saatlik tüketim kadar üzüm gönderilir; miktar gemiler tam dolacak şekilde (500'lük)
// yukarı yuvarlanır. Kaynak şehir kendi 12 saatlik üzümünü elinde tutar, ondan fazlasını vermez.
// Başlat/Durdur yok: paneldeki Açık tiki açık olduğu sürece bot çalışır; hata olsa da durmaz, tekrar dener.
// Taverna (kullanıcı isteği, "Tavernaları ayarla" tiki, varsayılan açık): seçili şehirlerde ve kaynak şehirde belediyede
// büyümeye yer varsa şarap en yüksek seviyede (%100, en yüksek memnuniyet); belediye doluysa vatandaş kaybettirmeyecek
// (net memnuniyet >= 0) en düşük seviyede verilir. Bkz. tavernCheck. Canlıda doğrulanmadı.
(() => {
  const IB = window.IkaBot;
  const G = IB.makeGame('uzum');
  const { GameError } = IB;

  const KEY = 'ikabot.uzum.v1';
  const LOG_KEY = 'ikabot.uzum.log';
  const LOCK_KEY = 'ikabot.uzum.lock';
  const LOW_HOURS = 12; // bundan az saate yetiyorsa gönderilir
  const SEND_HOURS = 24; // bu kadar saatlik tüketim gönderilir
  const DEFAULT_CAPACITY = 500;
  const TAVERN_DUMP_KEY = 'ikabot.uzum.tavernDump';
  const SERVE_PER_LEVEL = 60; // şarap seviyesi başına memnuniyet (oyundan ölçülemezse varsayılan)
  const TAVERN_REREAD_MS = 6 * 3600 * 1000; // taverna ekranı en geç bu kadar sürede bir yeniden okunur

  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => { try { fn(); } catch (e) {} });

  const getLog = () => {
    try {
      return JSON.parse(localStorage.getItem(LOG_KEY)) || [];
    } catch (e) {
      return [];
    }
  };
  const log = (msg, level = 'info') => {
    const entries = getLog();
    entries.push({ t: Date.now(), level, msg });
    while (entries.length > 300) entries.shift();
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify(entries));
    } catch (e) {}
    console.log('[Üzüm]', msg);
    emit();
  };

  // Tek sekme kilidi: iki sekme aynı anda üzüm göndermesin.
  const lock = IB.tabLock(LOCK_KEY);

  const fmtClock = (ms) => new Date(ms).toLocaleTimeString('tr-TR');
  const fmtNum = (n) => Number(Math.floor(n)).toLocaleString('tr-TR');
  const fmtHours = (h) => (h >= 48 ? `${Math.floor(h / 24)} gün ${Math.floor(h % 24)} saat` : h >= 1 ? `${Math.floor(h)} saat ${Math.floor((h % 1) * 60)} dk` : `${Math.floor(h * 60)} dk`);
  const ownCityIds = () => {
    try {
      const r = ikariam.model.relatedCityData || {};
      return Object.keys(r).filter((k) => k.startsWith('city_') && r[k].relationship === 'ownCity').map((k) => Number(r[k].id));
    } catch (e) {
      return [];
    }
  };

  const U = (IB.uzum = {
    sourceId: null, // üzümün gönderildiği şehir
    sourceName: '',
    cities: [], // { cityId, cityName } — üzümü kontrol edilen şehirler
    tavern: true, // tavernaların şarap seviyesi ayarlansın mı
    tavernStatus: {}, // cityId -> taverna durum metni
    tav: {}, // cityId -> { current, count, serveBonus, perLevel, at } — son okunan taverna (bellekte)
    srcTavernAt: 0, // kaynak şehrin tavernasına bir sonraki bakış (ms)
    passive: false,
    status: 'Başlıyor…',
    cityStatus: {}, // cityId -> metin
    nextAt: {}, // cityId -> ms
    _err: {}, // cityId -> son hata (aynı hata günlüğe bir kez yazılır)
    _looping: false,
    _wake: null,

    onChange: (fn) => listeners.add(fn),
    getLog,
    log,

    load() {
      let d = null;
      try {
        d = JSON.parse(localStorage.getItem(KEY));
      } catch (e) {}
      this.cities = d && Array.isArray(d.cities) ? d.cities : [];
      this.sourceId = d && d.sourceId ? Number(d.sourceId) : null;
      this.sourceName = (d && d.sourceName) || '';
      this.tavern = !(d && d.tavern === false);
      emit();
    },
    save() {
      if (this.passive) return;
      try {
        localStorage.setItem(KEY, JSON.stringify({ sourceId: this.sourceId, sourceName: this.sourceName, cities: this.cities, tavern: this.tavern }));
      } catch (e) {}
      emit();
    },

    has(cityId) {
      return this.cities.some((c) => c.cityId === cityId);
    },
    // Şehri kontrol listesine ekler ya da çıkarır; çalışırken de yapılabilir. Kaynak şehir listeye alınmaz.
    setCity(cityId, cityName, on) {
      if (this.passive || on === this.has(cityId)) return;
      if (on && cityId === this.sourceId) return;
      if (on) {
        this.cities.push({ cityId, cityName });
        this.nextAt[cityId] = 0;
      } else {
        this.cities = this.cities.filter((c) => c.cityId !== cityId);
        delete this.cityStatus[cityId];
        delete this.tavernStatus[cityId];
        delete this._err[cityId];
      }
      this.save();
      this.wake();
    },
    // Taverna ayarını açar/kapar. Kapatınca tavernalara dokunulmaz (o anki seviyeleri kalır).
    setTavern(on) {
      if (this.passive || on === this.tavern) return;
      this.tavern = on;
      this.tavernStatus = {};
      this.srcTavernAt = 0;
      for (const c of this.cities) this.nextAt[c.cityId] = 0;
      log(on ? 'Taverna ayarı açıldı: belediyede yer varsa şarap %100, doluysa vatandaş kaybettirmeyecek en az şarap.' : 'Taverna ayarı kapatıldı; tavernalara dokunulmayacak.');
      this.save();
      this.wake();
    },
    // Üzümün gönderileceği şehri seçer (boş = seçilmedi). Kaynak şehir kontrol listesinden çıkarılır.
    setSource(cityId, cityName) {
      if (this.passive) return;
      this.sourceId = cityId || null;
      this.sourceName = cityId ? cityName : '';
      this.srcTavernAt = 0;
      if (cityId && this.has(cityId)) {
        this.cities = this.cities.filter((c) => c.cityId !== cityId);
        delete this.cityStatus[cityId];
        delete this._err[cityId];
      }
      for (const c of this.cities) this.nextAt[c.cityId] = 0;
      log(cityId ? `Üzüm artık ${cityName} şehrinden gönderilecek.` : 'Kaynak şehir seçimi kaldırıldı; üzüm gönderilmeyecek.');
      this.save();
      this.wake();
    },

    wake() {
      if (this._wake) this._wake();
    },
    sleep(ms) {
      return new Promise((resolve) => {
        const t = setTimeout(done, ms);
        function done() {
          clearTimeout(t);
          U._wake = null;
          resolve();
        }
        this._wake = done;
      });
    },

    setCityStatus(cityId, text) {
      this.cityStatus[cityId] = text;
      emit();
    },
    warnOnce(cityId, text) {
      if (this.cityStatus[cityId] !== text) log(text, 'warn');
      this.setCityStatus(cityId, text);
    },

    // Hata: bot durmaz. Şehrin durum satırına yazılır, aynı hata günlüğe ve bildirime bir kez düşer, sonra tekrar denenir.
    fail(cityId, e, waitSec) {
      const msg = (e && e.message) || String(e);
      if (this._err[cityId] !== msg) {
        this._err[cityId] = msg;
        log(`Hata: ${msg} — ${Math.ceil(waitSec / 60)} dk sonra tekrar denenecek (bot durmuyor).`, 'warn');
        if (IB.notify) IB.notify('Üzüm botu: sorun var, tekrar deneniyor', msg);
      }
      this.setCityStatus(cityId, `Hata: ${msg} — tekrar denenecek.`);
    },
    recovered(cityId) {
      if (!this._err[cityId]) return;
      delete this._err[cityId];
      log('Sorun giderildi, devam ediliyor.');
    },

    // ---------- Taverna ----------
    // Optimum şarap (kullanıcı isteği): belediyede büyümeye yer varsa (nüfus < en fazla nüfus) en yüksek seviye;
    // doluysa net memnuniyeti 0'ın altına düşürmeyecek en düşük seviye. Şarapsız memnuniyet = memnuniyet − şarap
    // servisinin katkısı; seviye başına katkı oyundan ölçülür (katkı / seviye), ölçülemezse 60. Şarap servisinin katkısı
    // belediyeden okunamadıysa seviye sadece artırılır, hiç düşürülmez (yanlış hesapla vatandaş kaybetmemek için).
    // Nüfus/memnuniyet okunamazsa tavernaya dokunulmaz. Yeni üzüm durumunu (seviye değiştiyse) döndürür, yoksa null.
    setTavernStatus(cityId, text) {
      this.tavernStatus[cityId] = text;
      emit();
    },
    tavernDump(label, th, tavDump, note) {
      const out = [
        `${new Date().toLocaleString('tr-TR')} — ${label}${note ? ' — ' + note : ''}`,
        th ? `belediye: nüfus ${th.occupied}, en fazla ${th.max}, memnuniyet ${th.satisfaction}, şarap katkısı ${th.serveBonus}; alanlar ${JSON.stringify(th.keys)}` : '',
        th ? `belediye ham: ${th.raw || '(TownHall alanı yok)'}` : '',
        tavDump ? `taverna:\n${tavDump}` : '',
      ];
      try {
        localStorage.setItem(TAVERN_DUMP_KEY, out.filter(Boolean).join('\n').slice(0, 15000));
      } catch (e) {}
    },
    async tavernCheck(cityId, label, city) {
      if (!this.tavern) {
        delete this.tavernStatus[cityId];
        return null;
      }
      const pos = G.findBuilding(city, 'tavern');
      if (!pos) {
        this.setTavernStatus(cityId, `🍷 ${label}: taverna yok.`);
        return null;
      }
      const th = city.townHall || {};
      const has = (v) => v !== null && v !== undefined;
      const say = (text, warn) => {
        if (warn && this.tavernStatus[cityId] !== text) log(text, 'warn');
        this.setTavernStatus(cityId, text);
      };
      if (!has(th.occupied) || !(th.max > 0)) {
        this.tavernDump(label, th, null, 'nüfus okunamadı');
        say(`🍷 ${label}: belediyeden nüfus okunamadı; taverna değiştirilmedi (Günlük dökümünü gönder).`, true);
        return null;
      }
      const room = th.occupied < th.max;
      if (!room && !has(th.satisfaction)) {
        this.tavernDump(label, th, null, 'memnuniyet okunamadı');
        say(`🍷 ${label}: belediyeden memnuniyet okunamadı; taverna değiştirilmedi (Günlük dökümünü gönder).`, true);
        return null;
      }

      // Tavernanın şu anki seviyesi: son okunan değer hâlâ geçerliyse (şarap katkısı değişmediyse) ekran açılmaz.
      const c = this.tav[cityId];
      let tav = null;
      const readTavern = async () => {
        try {
          tav = await G.tavern(cityId, pos.index);
        } catch (e) {
          if (e instanceof GameError && e.kind === 'noform') {
            this.tavernDump(label, th, e.dump, e.message);
            say(`🍷 ${label}: ${e.message.replace(/\.$/, '')}; taverna değiştirilmedi (Günlük dökümünü gönder).`, true);
            return false;
          }
          throw e;
        }
        this.tavernDump(label, th, tav.dump);
        return true;
      };
      const fresh = c && c.count && Date.now() - c.at < TAVERN_REREAD_MS && c.serveBonus === th.serveBonus;
      if (!fresh && !(await readTavern())) return null;
      let cur = tav ? tav.current : c.current;
      const count = tav ? tav.options.length : c.count;
      const top = count - 1;
      const perLevel = th.serveBonus > 0 && cur > 0 ? th.serveBonus / cur : (c && c.perLevel) || SERVE_PER_LEVEL;
      this.tav[cityId] = { current: cur, count, serveBonus: th.serveBonus, perLevel, at: tav ? Date.now() : c.at };

      const n = (x) => Number(x).toLocaleString('tr-TR', { maximumFractionDigits: 2 });
      const sat = has(th.satisfaction) ? (th.satisfaction > 0 ? '+' : '') + n(th.satisfaction) : '?';
      const people = `nüfus ${n(th.occupied)}/${n(th.max)}`;
      let target;
      let why;
      if (room) {
        target = top;
        why = `belediyede yer var (${people}), en yüksek memnuniyet`;
      } else {
        const serve = has(th.serveBonus) ? th.serveBonus : perLevel * cur;
        const base = th.satisfaction - serve; // şarapsız memnuniyet
        target = Math.min(top, Math.max(0, Math.ceil(-base / perLevel - 1e-9)));
        why = `belediye dolu (${people}, memnuniyet ${sat}), vatandaş kaybettirmeyecek en az şarap`;
        if (target < cur && !has(th.serveBonus)) {
          target = cur;
          why = `belediye dolu (${people}, memnuniyet ${sat}); şarabın memnuniyete katkısı belediyede görünmediği için seviye düşürülmedi`;
        }
      }
      const same = () => this.setTavernStatus(cityId, `🍷 ${label}: taverna seviye ${cur}/${top} — ${why}.`);
      if (target === cur) return same(), null;

      // Değiştirmeden önce form taze okunur (seviye elle değiştirilmiş olabilir).
      if (!tav) {
        if (!(await readTavern())) return null;
        cur = tav.current;
        this.tav[cityId].current = cur;
        if (target === cur) return same(), null;
      }
      const before = tav.wine;
      const res = await G.setTavern(cityId, tav, target);
      if (res.errors.length) {
        say(`🍷 ${label}: taverna seviyesi değiştirilemedi, oyun reddetti (${res.errors.join(' / ')}).`, true);
        return null;
      }
      const w = res.wine;
      const wineText = before && w ? ` Saatte ${n(before.spendPerHour)} → ${n(w.spendPerHour)} üzüm.` : '';
      log(`${label}: taverna seviye ${cur} → ${target}/${top} (${why}).${wineText}`);
      // Yeni katkı belediyeden okunana kadar taverna bir sonraki bakışta yeniden açılır (değişiklik doğrulanır).
      this.tav[cityId] = { current: target, count, serveBonus: undefined, perLevel, at: Date.now() };
      this.setTavernStatus(cityId, `🍷 ${label}: taverna seviye ${cur} → ${target}/${top} yapıldı — ${why}.`);
      return w || null;
    },

    // Bir şehrin üzümüne bakar, gerekiyorsa üzüm gönderir. Kaç saniye sonra tekrar bakılacağını döndürür.
    async processCity(cityId) {
      const c = this.cities.find((x) => x.cityId === cityId);
      if (!c) return null;
      const label = c.cityName;
      if (!this.sourceId) {
        this.setCityStatus(cityId, `${label}: üzümün gönderileceği şehir seçilmedi (panelden seç).`);
        return 600;
      }
      const owned = ownCityIds();
      if (owned.length && !owned.includes(this.sourceId)) {
        this.warnOnce(cityId, `${label}: kaynak şehir (${this.sourceName}) artık senin şehrin değil; panelden başka kaynak seç.`);
        return 1800;
      }

      // Şehrin kendi üzümü ve saatlik tüketimi (meyhane tüketimi − şehrin kendi üzüm üretimi).
      const city = await G.city(cityId);
      let w = city.wine;
      // Taverna seviyesi önce ayarlanır; değiştiyse üzüm hesabı yeni tüketimle yapılır.
      const after = await this.tavernCheck(cityId, label, city);
      if (after && w) w = { ...w, spendPerHour: after.spendPerHour, amount: after.amount };
      if (!w) throw new GameError(`${label}: üzüm bilgisi okunamadı.`, 'session');
      const perHour = w.spendPerHour - w.producePerHour;
      if (perHour <= 0) {
        this.setCityStatus(
          cityId,
          `${label}: üzüm harcamıyor (meyhane kapalı ya da şehrin kendi üretimi yetiyor); ${fmtNum(w.amount)} üzüm var.`
        );
        return IB.rand(3000, 3600);
      }
      const low = LOW_HOURS * perHour;
      const stockText = `${fmtNum(w.amount)} üzüm, saatte ${fmtNum(perHour)} harcıyor`;
      if (w.amount >= low) {
        const hours = w.amount / perHour;
        this.setCityStatus(cityId, `${label}: ${stockText} → ${fmtHours(hours)} yeter.`);
        // 12 saatin altına ineceği ana kadar beklenir (en az 10 dk, en çok 1 saat).
        return Math.min(3600, Math.max(600, ((w.amount - low) / perHour) * 3600)) + IB.rand(10, 60);
      }

      // Yolda gelen üzüm de sayılır; iki kez gönderilmesin.
      const snap = await G.snapshot(this.sourceId);
      const incoming = G.incomingWine(snap.movements, cityId);
      if (w.amount + incoming >= low) {
        this.setCityStatus(
          cityId,
          `${label}: ${stockText}; yolda ${fmtNum(incoming)} üzüm var, gelince ${fmtHours((w.amount + incoming) / perHour)} yeter.`
        );
        return IB.rand(900, 1200);
      }

      // Gönderilecek miktar: 24 saatlik tüketim, gemiler tam dolacak şekilde yukarı yuvarlanır.
      let form;
      try {
        form = await G.transportForm(this.sourceId, cityId);
      } catch (e) {
        if (e instanceof GameError && e.kind === 'noform') {
          this.warnOnce(cityId, `${label}: ${this.sourceName} şehrinden taşıma ekranı açılamadı (${e.message.replace(/\.$/, '')}), bekliyor.`);
          return IB.rand(1200, 1800);
        }
        throw e;
      }
      let cap = form.shipCapacity;
      if (!cap) {
        cap = DEFAULT_CAPACITY;
        if (!this._capWarned) {
          this._capWarned = true;
          log(`Gemi kapasitesi taşıma ekranından okunamadı; gemi başına ${DEFAULT_CAPACITY} sayıldı. Form alanları: ${Object.keys(form.fields).join(', ')}`, 'warn');
        }
      }
      const wantShips = Math.ceil((SEND_HOURS * perHour) / cap);

      // Kaynak şehir kendi 12 saatlik üzümünü tutar; sadece fazlası gönderilir.
      const have = Math.floor(Number(form.resources['1']) || 0);
      const sw = form.wine;
      const srcPerHour = sw ? Math.max(0, sw.spendPerHour - sw.producePerHour) : 0;
      const reserve = Math.ceil(LOW_HOURS * srcPerHour);
      const byWine = Math.floor(Math.max(0, have - reserve) / cap);
      const free = Number.isFinite(form.freeTransporters) ? form.freeTransporters : wantShips;
      const ships = Math.min(wantShips, byWine, free);
      if (ships < 1) {
        const why =
          byWine < 1
            ? `${this.sourceName} şehrinde gönderilecek üzüm yok (${fmtNum(have)} var, kendi 12 saati için ${fmtNum(reserve)} ayrıldı)`
            : `${this.sourceName} şehrinde boşta gemi yok`;
        this.warnOnce(cityId, `${label}: üzüm azaldı (${stockText}) ama ${why}; bekliyor.`);
        return IB.rand(900, 1500);
      }
      const amount = ships * cap;

      this.setCityStatus(cityId, `${this.sourceName} → ${label}: ${fmtNum(amount)} üzüm gönderiliyor (${ships} gemi)…`);
      const res = await G.sendTransport({ fromCityId: this.sourceId, toCityId: cityId, form, res: '1', amount, ships });
      if (res.errors.length) {
        this.warnOnce(cityId, `${label}: üzüm gönderilemedi, oyun reddetti (${res.errors.join(' / ')}); bekliyor.`);
        return IB.rand(1200, 1800);
      }
      // Oyun hata vermeden reddedebilir: kaynak şehirdeki üzümün azaldığı doğrulanır.
      // Doğrulanamasa da (yanıtta kaynak yok) oyun hata vermediği için gönderilmiş sayılır.
      const dropped = res.after !== null ? have - res.after : null;
      if (dropped !== null && dropped < amount * 0.9 && !res.successes.length) {
        this.warnOnce(cityId, `${label}: oyun üzüm gönderimini kabul etmedi (${this.sourceName} şehrinde üzüm azalmadı); bekliyor.`);
        return IB.rand(1200, 1800);
      }
      const short = ships < wantShips ? ` (${wantShips} gemi gerekiyordu; ${byWine < wantShips ? 'kaynakta üzüm' : 'boşta gemi'} yetmedi, kalanı sonra gönderilecek)` : '';
      const note = dropped === null ? ' (yanıtta kaynak görünmedi, doğrulanamadı)' : '';
      log(`${this.sourceName} → ${label}: ${fmtNum(amount)} üzüm gönderildi, ${ships} gemi. Şehirde ${stockText}${incoming ? `, yolda ${fmtNum(incoming)}` : ''}${short}${note}.`);
      this.setCityStatus(cityId, `${label}: ${fmtNum(amount)} üzüm gönderildi (${fmtClock(Date.now())}, ${ships} gemi)${short}.`);
      return IB.rand(600, 900);
    },

    // Döngü hiç bitmez: tik kapalıyken bekler, açıkken seçili şehirleri işler. Hiçbir hata botu durdurmaz.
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
              // Başka sekme çalışıyor: bu sekme sadece izler.
              if (!this.passive) {
                this.passive = true;
                this.status = 'Başka sekmede çalışıyor';
                emit();
              }
              await this.sleep(60000);
              this.load();
              continue;
            }
            if (this.passive) {
              this.passive = false;
              this.load();
              log('Üzüm botu bu sekmede devam ediyor (önceki sekme kapandı).');
            }
            // Kapalı (Açık tiki kaldırılmış): açılana kadar bekle; seçimler ve kayıtlar olduğu gibi kalır.
            if (IB.isPaused('uzum')) {
              this.status = 'Kapalı';
              emit();
              await this.sleep(60000);
              continue;
            }
            this.status = !this.sourceId
              ? 'Üzümün gönderileceği şehir seçilmedi.'
              : this.cities.length
                ? `Çalışıyor (üzüm ${this.sourceName} şehrinden gider)`
                : 'Şehir seçilmedi; listeden şehir tikleyince başlar.';

            for (const { cityId } of [...this.cities]) {
              if (IB.isPaused('uzum')) break;
              if ((this.nextAt[cityId] || 0) > Date.now()) continue;
              let waitSec;
              try {
                this.current = cityId; // panelde "şu an" satırı için
                emit();
                waitSec = await this.processCity(cityId);
                httpFailures = 0;
                this.recovered(cityId);
              } catch (e) {
                // Tik kapatılınca iş yarıda kesildi: bu şehir açılınca oyundan taze okunarak yeniden işlenir.
                if (e instanceof GameError && e.kind === 'paused') break;
                if (!(e instanceof GameError)) console.error(e);
                if (e instanceof GameError && e.kind === 'http') httpFailures++;
                waitSec = IB.retryWait(e, httpFailures);
                this.fail(cityId, e, waitSec);
                // Bağlantı/oturum sorunu bütün şehirleri etkiler: hepsi aynı süre bekleyip tekrar dener.
                if (e instanceof GameError && (e.kind === 'http' || e.kind === 'session')) {
                  for (const x of this.cities) this.nextAt[x.cityId] = Date.now() + waitSec * 1000;
                  break;
                }
              }
              if (waitSec === null) continue;
              waitSec = Math.min(21600, Math.max(2, Number(waitSec) || 60));
              this.nextAt[cityId] = Date.now() + waitSec * 1000;
            }
            // Kaynak şehrin tavernası (üzümü kontrol edilmez, sadece taverna ayarı).
            if (this.tavern && this.sourceId && !IB.isPaused('uzum') && this.srcTavernAt <= Date.now()) {
              const id = this.sourceId;
              try {
                this.current = id;
                emit();
                const city = await G.city(id);
                await this.tavernCheck(id, this.sourceName, city);
                this.srcTavernAt = Date.now() + IB.rand(1800, 2700) * 1000;
                if (this._srcErr) {
                  this._srcErr = null;
                  log(`${this.sourceName} tavernası: sorun giderildi.`);
                }
              } catch (e) {
                if (!(e instanceof GameError && e.kind === 'paused')) {
                  if (!(e instanceof GameError)) console.error(e);
                  const msg = (e && e.message) || String(e);
                  if (this._srcErr !== msg) log(`${this.sourceName} tavernası: hata: ${msg} — 10 dk sonra tekrar denenecek.`, 'warn');
                  this._srcErr = msg;
                  this.setTavernStatus(id, `🍷 ${this.sourceName}: hata: ${msg} — tekrar denenecek.`);
                  this.srcTavernAt = Date.now() + 600000;
                }
              }
            }
            this.current = null;
            emit();

            const nexts = this.cities.map((x) => this.nextAt[x.cityId] || 0);
            if (this.tavern && this.sourceId) nexts.push(this.srcTavernAt);
            const waitMs = nexts.length ? Math.min(...nexts) - Date.now() : 60000;
            await this.sleep(Math.min(60000, Math.max(1000, waitMs)));
          } catch (e) {
            // Beklenmeyen hata döngüyü bitirmesin: günlüğe yaz, biraz bekle, devam et.
            console.error(e);
            this.current = null;
            log(`Beklenmeyen hata: ${(e && e.message) || e}. 1 dk sonra devam edilecek.`, 'warn');
            await IB.sleep(60000);
          }
        }
      } finally {
        clearInterval(heartbeat);
        this._looping = false;
        this.current = null;
        this.passive = false;
        lock.release();
        emit();
      }
    },
  });

  U.load();
  IB.onPauseChange((bot) => { if (bot === 'uzum') U.wake(); });
  // 🔄 Şimdi (bkz. IB.refreshNow): bütün şehirler planlanan bekleme süresi beklenmeden oyundan taze okunur. Bir işin
  // zamanı öne çekilmez; oyunda süresi dolmamış iş yine beklenir, sadece hemen bakılır.
  IB.onRefresh((bot) => {
    if (bot !== 'uzum' || U.passive || !U._looping || IB.isPaused('uzum')) return;
    const ids = U.cities.map((c) => c.cityId);
    if (!ids.length) return;
    for (const id of ids) U.nextAt[id] = 0;
    U.srcTavernAt = 0;
    for (const id of Object.keys(U.tav)) U.tav[id].at = 0; // taverna ekranları da taze okunsun
    log('Şimdi kontrol et istendi: bütün şehirler beklemeden oyundan okunuyor.');
    U.wake();
  });
  window.addEventListener('beforeunload', () => lock.release());
  window.addEventListener('storage', (e) => {
    if (e.key === KEY && (U.passive || !U._looping)) U.load();
  });
  // Sayfa açılınca döngü başlar; bir sebeple biterse bekçi yeniden başlatır.
  if (IB.inGame()) {
    setTimeout(() => U.loop(), 9000);
    setInterval(() => { if (!U._looping) U.loop(); }, 120000);
  }
})();
