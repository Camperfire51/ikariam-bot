// Oyun verisini okuyan ve oyun içi işlemleri yapan fonksiyonlar.
// İşlemler mümkün olduğunca oyunun kendi formları okunup doldurularak gönderilir.
(() => {
  const IB = (window.IkaBot = window.IkaBot || {});
  const { GameError } = IB;
  // Her bot kendi örneğini kullanır: istekleri o botun adıyla etiketlenir ve sadece o bot duraklatılınca durur.
  // bot = null: hiç duraklatılmayan örnek (panellerin şehir/bina listesini okuması için).
  function makeGame(bot) {
    const G = {};
    const request = (params, opts) => IB.request(params, { ...opts, bot });
    const requestFullPage = (params) => IB.requestFullPage(params, { bot });

    G.avatarId = () => {
      try {
        return Number(ikariam.model.avatarId);
      } catch (e) {
        return null;
      }
    };

    // ---------- Okuma ----------

    // Verilen nesnelerin içindeki gelecekteki zaman damgaları (saniye, en fazla 30 gün sonrası): oyunun sayaçları.
    const futureStamps = (...objs) => {
      const now = Date.now() / 1000;
      const stamps = [];
      const scan = (o, depth = 0) => {
        if (!o || depth > 5) return;
        if (typeof o === 'number' || (typeof o === 'string' && /^\d{10}$/.test(o))) {
          const n = Number(o);
          if (n > now && n < now + 30 * 86400) stamps.push(n);
        } else if (typeof o === 'object') Object.values(o).forEach((v) => scan(v, depth + 1));
      };
      objs.forEach((o) => scan(o));
      return stamps;
    };

    // Askeri danışman: şehir listesi, gemiler ve tüm filo/ordu hareketleri tek istekte gelir.
    // Oyun zaman zaman hareket listesi olmadan cevap verebiliyor: bir kez farklı biçimde (POST) tekrar sorulur.
    // İkisi de olmazsa hata 'http' türündedir; bot hemen durmaz, giderek seyrekleşen aralıklarla tekrar dener
    // (bu sürede hiçbir işlem yapılmaz). Hatada oyunun ne döndürdüğü de yazılır.
    G.snapshot = async (cityId) => {
      const attempts = [
        () =>
          request({
            view: 'militaryAdvisor',
            oldView: 'updateGlobalData',
            cityId,
            backgroundView: 'city',
            currentCityId: cityId,
            templateView: 'militaryAdvisor',
          }),
        () =>
          request(
            { view: 'militaryAdvisor', oldView: 'city', oldBackgroundView: 'city', backgroundView: 'city', currentCityId: cityId, templateView: 'militaryAdvisor' },
            { post: true }
          ),
      ];
      let r = null;
      let movements;
      const seen = [];
      for (const attempt of attempts) {
        r = await attempt();
        movements = (r.viewScript.viewScriptParams || {}).militaryAndFleetMovements;
        if (Array.isArray(movements)) break;
        const view = r.cmd('changeView');
        seen.push(
          `görünüm: ${(view && view[0]) || 'yok'}, komutlar: ${r.data.map((c) => c && c[0]).join('/')}` +
            (r.errors.length ? `, oyun: ${r.errors.join(' / ')}` : '') +
            `, liste: ${movements === undefined ? 'yok' : typeof movements}`
        );
      }
      if (!Array.isArray(movements)) {
        console.warn('[IkaBot] Askeri danışman yanıtı:', r && r.data);
        throw new GameError('Askeri hareketler okunamadı (' + seen.join(' | ') + ').', 'http');
      }
      const cities = r.ownCities;
      if (!cities || cities.length === 0) throw new GameError('Şehir listesi okunamadı.', 'session');
      return {
        cities,
        selectedCityId: r.selectedCityId,
        freeTransporters: Number(r.header.freeTransporters),
        maxTransporters: Number(r.header.maxTransporters),
        gold: Number(r.header.gold),
        movements,
      };
    };

    // Şehrin bina yerleşimi ve ada bilgisi.
    G.city = async (cityId) => {
      const r = await request({ view: 'townHall', cityId, backgroundView: 'city', currentCityId: cityId });
      const bg = r.background;
      if (!bg || String(bg.id) !== String(cityId)) throw new GameError(`Şehir ${cityId} okunamadı.`, 'session');
      // Oyun inşaattaki binayı sınıfına eklenen "constructionSite" ile bildirir; bitiş zamanı o yerin
      // "completed" alanındadır (saniye). Oyunun kendi "isBusy" alanı inşaat değildir: asker eğiten kışla
      // da isBusy=true gelir. Bu yüzden ona bakılmaz, yoksa kışla eğitim yaptıkça "inşaat var" sanılır.
      const positions = (bg.position || []).map((p, i) => ({
        index: i,
        building: (p && p.building) || '',
        name: (p && p.name) || '',
        level: p && p.level !== undefined && p.level !== null ? Number(p.level) : null,
        isBusy: !!(p && /constructionSite/.test(p.building || '')),
        completed: (p && Number(p.completed)) || 0,
        canUpgrade: p ? p.canUpgrade : undefined,
      }));
      const endUpgradeTime = Number(bg.endUpgradeTime) || 0;
      return {
        wine: wineOf(r, cityId),
        townHall: townHallOf(r),
        id: Number(bg.id),
        name: bg.name,
        isCapital: !!bg.isCapital,
        ownerId: Number(bg.ownerId),
        islandId: Number(bg.islandId),
        islandName: bg.islandName,
        x: Number(bg.islandXCoord),
        y: Number(bg.islandYCoord),
        underConstruction: bg.underConstruction,
        endUpgradeTime,
        positions,
        busy: positions.some((p) => p.isBusy) || endUpgradeTime > Date.now() / 1000,
        // Şehirdeki inşaatın bitiş zamanı (saniye); bilinmiyorsa 0.
        constructionEnd: Math.max(0, endUpgradeTime, ...positions.map((p) => p.completed)),
      };
    };

    // Şehrin üzümü, başlık verisinden (istek o şehri aktif yaptığı için başlık o şehrindir; değilse null):
    // amount = şehirdeki üzüm, spendPerHour = meyhanenin saatlik tüketimi (oyunun "wineSpendings"i),
    // producePerHour = şehir üzüm üretiyorsa saatlik üretim (oyunun "tradegoodProduction"ı saniye başınadır).
    function wineOf(r, cityId) {
      const h = r.header;
      if (!h || !h.currentResources) return null;
      if (r.selectedCityId && Number(r.selectedCityId) !== Number(cityId)) return null;
      return {
        amount: Number(h.currentResources['1']) || 0,
        spendPerHour: Number(h.wineSpendings) || 0,
        producePerHour: Number(h.producedTradegood) === 1 ? (Number(h.tradegoodProduction) || 0) * 3600 : 0,
      };
    }

    // Belediye ekranının (view=townHall) şablon verisinden nüfus ve memnuniyet. Oyun değerleri js_TownHall… kimlikli
    // alanlarla gönderir; adlar tam bilinmediği için desenle aranır. Okunamayan değer null (bot o durumda tavernaya
    // dokunmaz). occupied = şehirdeki nüfus (konut alanının dolu kısmı), max = en fazla nüfus, satisfaction = net
    // memnuniyet (eksiye düşerse vatandaş gider), serveBonus = şarap servisinin memnuniyete katkısı.
    // Canlıda doğrulanmadı: hangi alanların bulunduğu ikabot.uzum.tavernDump'a yazılır.
    function townHallOf(r) {
      const t = r.template || {};
      const keys = Object.keys(t);
      const text = (k) => {
        const v = t[k];
        const s = v && typeof v === 'object' ? (v.text !== undefined ? v.text : v.value) : v;
        return s === undefined || s === null ? null : IB.stripTags(String(s));
      };
      const num = (k) => {
        const s = k ? text(k) : null;
        if (s === null || !/\d/.test(s)) return null;
        // "1.234" binlik ayraçlı tam sayı, "12,5" / "3.25" ondalık (ayraçtan sonra 1-2 hane).
        const c = s.replace(/[−–]/g, '-').replace(/[^\d.,+-]/g, '');
        const neg = /^-/.test(c);
        const dec = c.match(/[.,](\d{1,2})$/);
        const whole = IB.parseGameInt((dec ? c.slice(0, dec.index) : c).replace(/^[+-]/, ''));
        const abs = whole + (dec ? Number(dec[1]) / Math.pow(10, dec[1].length) : 0);
        return neg ? -abs : abs;
      };
      const find = (...res) => {
        for (const re of res) {
          const k = keys.find((x) => re.test(x));
          if (k) return k;
        }
        return null;
      };
      const k = {
        occupied: find(/OccupiedSpace/i, /TownHallPopulation(?!Growth)/i),
        max: find(/MaxInhabitants/i, /MaxPopulation/i, /HousingSpace/i),
        satisfaction: find(/HappinessLargeValue/i, /^js_TownHallHappiness(?!.*(Boni|Bonus|Malus)).*Value$/i),
        serveBonus: find(/WineBoniServeBonusValue/i, /Serve(d)?BonusValue/i, /Wine.*Serve.*Value/i),
      };
      const h = r.header || {};
      let occupied = num(k.occupied);
      if (occupied === null && h.currentResources && h.currentResources.population !== undefined)
        occupied = Math.floor(Number(h.currentResources.population)) || null;
      return {
        occupied,
        max: num(k.max),
        satisfaction: num(k.satisfaction),
        serveBonus: num(k.serveBonus),
        keys: k,
        // Teşhis için: belediye alanlarının adları ve değerleri (kısaltılmış).
        raw: keys
          .filter((x) => /TownHall/i.test(x))
          .map((x) => `${x}=${String(text(x)).slice(0, 30)}`)
          .join(', ')
          .slice(0, 3000),
      };
    }

    // Taverna ekranı (view=tavern): şarap servis formu. Form oyunun kendisinden okunur (function alanında "wine"
    // geçen ya da "amount" alanı olan form). Seçenekler (select) sırayla seviyelerdir: 0. seçenek şarap yok, son
    // seçenek tavernanın en yüksek seviyesi (%100). Dönüş: { fields, field, options: [{ value, text }], current
    // (seçili seçeneğin sırası), wine, dump }. Form bulunamazsa 'noform' hatası; dump'ta ekranın formları yazar.
    // Canlıda doğrulanmadı.
    G.tavern = async (cityId, position) => {
      const r = await request({ view: 'tavern', cityId, position, backgroundView: 'city', currentCityId: cityId, templateView: 'tavern' });
      const doc = IB.parseHtml(r.html);
      const forms = [...doc.querySelectorAll('form')];
      const parsed = IB.readForms(r.html);
      const describe = () =>
        forms
          .map((f, i) => {
            const sels = [...f.querySelectorAll('select')].map(
              (s) => `select ${s.name}: ${[...s.options].map((o) => `${o.value}${o.selected ? '*' : ''}=${IB.stripTags(o.textContent)}`).join(' | ')}`
            );
            return `form ${i} ${JSON.stringify(parsed[i].fields)} ${sels.join(' ; ')}`;
          })
          .join('\n')
          .slice(0, 6000) || `form yok; metin: ${IB.stripTags(r.html).slice(0, 600)}`;
      if (Number(r.background.id) !== Number(cityId)) throw new GameError('Taverna ekranı başka şehirden açıldı; dokunulmadı.', 'noform');
      let idx = forms.findIndex((f, i) => /wine/i.test(parsed[i].fields.function || ''));
      if (idx < 0) idx = forms.findIndex((f) => f.querySelector('[name="amount"]'));
      if (idx < 0) {
        const e = new GameError('Taverna ekranında şarap formu bulunamadı' + formFailReason(r), 'noform');
        e.dump = describe();
        throw e;
      }
      const f = forms[idx];
      const sel = f.querySelector('select[name="amount"]') || f.querySelector('select');
      if (!sel || sel.options.length < 1) {
        const e = new GameError('Taverna formunda şarap seviyesi listesi bulunamadı.', 'noform');
        e.dump = describe();
        throw e;
      }
      const options = [...sel.options].map((o) => ({ value: o.value, text: IB.stripTags(o.textContent) }));
      const current = Math.max(0, [...sel.options].findIndex((o) => o.selected));
      return { fields: parsed[idx].fields, field: sel.name, options, current, wine: wineOf(r, cityId), dump: describe() };
    };

    // Tavernanın şarap seviyesini değiştirir (oyunun formu, sadece seviye alanı değişir). index = seçeneğin sırası.
    G.setTavern = async (cityId, tav, index) => {
      const opt = tav.options[index];
      if (!opt) throw new GameError(`Taverna seviyesi ${index} listede yok.`, 'game');
      const fields = { ...tav.fields, [tav.field]: opt.value };
      Object.assign(fields, { backgroundView: 'city', currentCityId: cityId, templateView: 'tavern' });
      const r = await request(fields, { post: true });
      return { errors: r.errors, successes: r.successes, wine: wineOf(r, cityId) };
    };

    // Bu şehre yolda olan (henüz varmamış) kendi nakliyatlarımızdaki toplam üzüm. Hareketin "resources"
    // listesinde üzüm "resource_icon wine" sınıfıyla gelir.
    G.incomingWine = (movements, cityId) => {
      let sum = 0;
      for (const m of movements || []) {
        if (!m.isOwnArmyOrFleet || !m.event || m.event.isFleetReturning) continue;
        if (m.event.missionIconClass !== 'transport' && Number(m.event.mission) !== 1) continue;
        if (!m.target || Number(m.target.cityId) !== Number(cityId)) continue;
        for (const res of m.resources || []) if (/\bwine\b/.test(res.cssClass || '')) sum += IB.parseGameInt(res.amount);
      }
      return sum;
    };

    G.buildingKey = (p) => (p.building || '').split(/\s+/)[0];

    // Geliştirilen binalar "barracks constructionSite" gibi ek sınıfla gelir; bu yüzden kelime olarak aranır.
    G.findBuilding = (city, name) => city.positions.find((p) => p.building.split(/\s+/).includes(name));

    G.buildingNames = (city) => city.positions.map((p) => p.building).filter(Boolean).join(', ') || 'hiç bina okunamadı';

    // Ada görünümü (barbar köyü durumu ve adadaki şehirler).
    G.island = async (islandId) => {
      const r = await requestFullPage({ view: 'island', islandId });
      const d = r.data[1] && r.data[1][1];
      if (!d || String(d.id) !== String(islandId)) throw new GameError(`Ada ${islandId} okunamadı.`, 'session');
      return {
        id: Number(d.id),
        name: d.name,
        x: Number(d.xCoord),
        y: Number(d.yCoord),
        barbarians: d.barbarians || {},
        // Adanın harikası (mucizesi): oyunun numarası ve adı. Örs = Hephaistos'un Demirhanesi (bkz. G.isForgeIsland).
        wonder: Number(d.wonder) || 0,
        wonderName: IB.stripTags(d.wonderName || ''),
        wonderLevel: Number(d.wonderLevel) || 0,
        cities: (d.cities || []).map((c, i) => ({
          position: i,
          type: c.type,
          id: Number(c.id),
          name: c.name,
          ownerId: Number(c.ownerId),
          ownerName: c.ownerName,
        })),
      };
    };

    // Örs (Hephaistos'un Demirhanesi) adası mı: oyunda harika numarası 1; numara farklı gelirse adından tanınır.
    // Canlıda doğrulanmadı: barbar günlüğündeki "Örs taraması" satırı adaların harika adını/numarasını yazar.
    G.isForgeIsland = (isl) => isl.wonder === 1 || /heph|hef[ae]?i?st|demirhane|örs|forge|schmiede/i.test(isl.wonderName || '');
    // Poseidon mucizesi adası mı: adından tanınır; ad okunamazsa oyunun harika numarası 7 sayılır (tahmin, canlıda
    // doğrulanmadı; "Mucize taraması" günlük satırı adaların harika adını/numarasını yazar).
    G.isPoseidonIsland = (isl) => (isl.wonderName ? /poseid|posid|ποσειδ/i.test(isl.wonderName) : isl.wonder === 7);

    // Tapınak ekranı (view=temple): mucizenin sayaçları. Mucize etkinken etkinliğin bitişi, sonra tekrar basılabileceği
    // an sayaç olarak gelir (oyunun countdown alanları, unix sn). Hangi sayacın hangisi olduğu alan adından anlaşılır;
    // anlaşılmazsa (tek, adı bilinmeyen sayaç) active: null döner ve ham alanlar raw'a yazılır.
    // Döner: { active: true|false|null, until: etkinliğin bitişi | null, ends: bütün sayaç bitişleri, raw }.
    // Canlıda doğrulanmadı.
    G.templeState = async (cityId, position) => {
      const r = await request({ view: 'temple', cityId, position, backgroundView: 'city', currentCityId: cityId, templateView: 'temple' });
      const t = r.template || {};
      const now = IB.now();
      const timers = [];
      for (const [key, v] of Object.entries(t)) {
        const cd = v && typeof v === 'object' && v.countdown;
        if (cd && Number(cd.enddate)) timers.push({ key, end: Number(cd.enddate), text: v.text ? IB.stripTags(String(v.text)) : '' });
      }
      const btn = t.js_WonderViewButton || {};
      const html = IB.stripTags(r.html || '').replace(/\s+/g, ' ').trim();
      if (!html && !timers.length && !Object.keys(t).length) throw new GameError(`Şehir ${cityId} tapınak ekranı okunamadı.`, 'session');
      const raw =
        `sayaçlar: ${timers.map((x) => `${x.key}=${new Date(x.end * 1000).toLocaleString('tr-TR')}`).join(', ') || 'yok'}; ` +
        `düğme: ${btn.buttonState || '?'}; alanlar: ${Object.keys(t).join(',')}; metin: ${html.slice(0, 400)}`;
      const ends = timers.map((x) => x.end);
      const ACTIVE = /activ|aktiv|effect|running|duration|remain/i;
      const COOL = /cool|reload|recharg|wait|avail|ready|next|reactiv/i;
      const act = timers.filter((x) => ACTIVE.test(x.key) && !COOL.test(x.key));
      const future = timers.filter((x) => x.end > now).sort((a, b) => a.end - b.end);
      let active = null;
      let until = null;
      if (act.length) {
        until = Math.max(...act.map((x) => x.end));
        active = until > now;
      } else if (!future.length) active = false; // sayaç yok: mucize etkin değil (basılabilir ya da hiç yok)
      else if (future.every((x) => COOL.test(x.key))) active = false; // sadece tekrar basma bekleme süresi
      else if (future.length >= 2) {
        // İki sayaç: kısa olan etkinliğin bitişi, uzun olan tekrar basılabileceği an.
        active = true;
        until = future[0].end;
      }
      // Basılabilir mi: oyunun düğmesi "enabled" ise evet (buttonState yoksa null: bilinmiyor).
      const ready = btn.buttonState ? String(btn.buttonState) === 'enabled' : null;
      // Basma isteği: ekrandaki bağlantı/form içinde function=activateWonder aranır (bulunamazsa G.activateWonder
      // oyunun bilinen isteğini kullanır).
      let actReq = null;
      const doc = IB.parseHtml(r.html || '');
      for (const el of doc.querySelectorAll('[onclick*="activateWonder"], [href*="activateWonder"]')) {
        const src = ((el.getAttribute('onclick') || '') + ' ' + (el.getAttribute('href') || '')).replace(/&amp;/g, '&');
        const m = src.match(/\??([^'"\s]*function=activateWonder[^'"\s]*)/);
        if (m) {
          actReq = Object.fromEntries(new URLSearchParams(m[1].replace(/^[^?]*\?/, '')));
          break;
        }
      }
      if (!actReq) {
        const f = IB.readForms(r.html || '').find((x) => /activateWonder/i.test(x.fields.function || ''));
        if (f) actReq = { ...f.fields };
      }
      return { active, until: active ? until : null, ends, raw, ready, act: actReq };
    };

    // Mucizeyi basar (tapınak ekranındaki "etkinleştir" isteği). act: G.templeState'in bulduğu istek; yoksa oyunun bilinen
    // isteği (action=CityScreen, function=activateWonder). Ambrosia/premium alanı varsa 0 zorlanır (asla ambrosia harcanmaz).
    // Döner: { errors, successes }. Canlıda doğrulanmadı.
    G.activateWonder = async (cityId, position, act) => {
      const fields = { action: 'CityScreen', function: 'activateWonder', ...(act || {}) };
      delete fields.actionRequest;
      delete fields.ajax;
      for (const k of Object.keys(fields)) if (/ambros|premium/i.test(k)) fields[k] = '0';
      Object.assign(fields, { cityId, position, backgroundView: 'city', currentCityId: cityId, templateView: 'temple' });
      const r = await request(fields, { post: true });
      return { errors: r.errors, successes: r.successes };
    };

    // Barbar köyünün seviyesi, içindeki kaynaklar ve toparlanma bitiş zamanı.
    G.barbarianVillage = async (islandId) => {
      const r = await request({
        view: 'barbarianVillage',
        destinationIslandId: islandId,
        oldBackgroundView: 'city',
        cityWorldviewScale: '1',
        islandId,
        backgroundView: 'island',
        currentIslandId: islandId,
      });
      const t = r.template;
      const text = (k) => (t[k] ? t[k].text : undefined);
      if (text('js_islandBarbarianLevel') === undefined) throw new GameError('Barbar köyü bilgisi okunamadı.', 'session');
      const resources = [
        IB.parseGameInt(text('js_islandBarbarianResourceresource')),
        IB.parseGameInt(text('js_islandBarbarianResourcetradegood1')),
        IB.parseGameInt(text('js_islandBarbarianResourcetradegood2')),
        IB.parseGameInt(text('js_islandBarbarianResourcetradegood3')),
        IB.parseGameInt(text('js_islandBarbarianResourcetradegood4')),
      ];
      const cd = t.barbarianCityCooldownTimer && t.barbarianCityCooldownTimer.countdown;
      return {
        level: Math.ceil(Number(text('js_islandBarbarianLevel'))),
        resources,
        resourceTotal: resources.reduce((a, b) => a + b, 0),
        cooldownEnd: cd && cd.enddate ? Number(cd.enddate) : null,
      };
    };

    // Şehirdeki birimler. Araştırılmamış birimler null döner.
    G.units = async (cityId) => {
      const r = await request({
        view: 'cityMilitary',
        activeTab: 'tabUnits',
        cityId,
        backgroundView: 'city',
        currentCityId: cityId,
        currentTab: 'multiTab1',
      });
      const html = r.html.split('<div class="fleet')[0];
      const ids = [...html.matchAll(/<div class="army (.*?)">\s*<div class="tooltip">(.*?)<\/div>/g)];
      const amounts = [...html.matchAll(/<td>(.*?)\s*<\/td>/g)].map((m) => m[1].trim());
      if (ids.length === 0) throw new GameError('Birim listesi okunamadı.', 'session');
      const units = {};
      ids.forEach((m, i) => {
        const id = m[1].replace(/^s/, '');
        const raw = amounts[i];
        units[id] = { name: m[2], amount: raw === '-' ? null : IB.parseGameInt(raw) };
      });
      return units;
    };

    const unitInfoCache = {};
    G.unitInfo = async (unitId, cityId) => {
      if (unitInfoCache[unitId]) return unitInfoCache[unitId];
      const r = await request({
        view: 'unitdescription',
        unitId,
        helpId: 9,
        subHelpId: 0,
        backgroundView: 'city',
        currentCityId: cityId,
        templateView: 'unitdescription',
      });
      const w = r.html.match(/<li class="weight fifthpos"[^>]*>[\s\S]*?(\d+)<\/li>/);
      const sp = r.html.match(/<span class="textLabel">[\s\S]*?<\/span>\s*(\d+)\s*<br\/>/);
      if (!w) throw new GameError(`Birim ${unitId} ağırlığı okunamadı.`, 'session');
      unitInfoCache[unitId] = { weight: Number(w[1]), speed: sp ? Number(sp[1]) : null };
      return unitInfoCache[unitId];
    };

    // Var olan binayı bir seviye yükseltir (oyunun "yükselt" düğmesinin gönderdiği istek:
    // bina ekranındaki #js_buildingUpgradeButton, action=UpgradeExistingBuilding; eski CityScreen/upgradeBuilding
    // artık oyun tarafından sessizce yok sayılıyor).
    G.upgradeBuilding = async ({ cityId, position, level, building }) => {
      const r = await request(
        {
          action: 'UpgradeExistingBuilding',
          cityId,
          position,
          level,
          backgroundView: 'city',
          currentCityId: cityId,
          templateView: building,
        },
        { post: true }
      );
      return r.errors;
    };

    // Boş arsada kurulabilecek binalar: oyunun arsa ekranı (view=buildingGround) okunur. Her binanın "kur" bağlantısı
    // (onclick/href içinde function=build) ve bağlı olduğu <li> sınıfı (örn. "building port") döner.
    // raw: tanınmazsa günlüğe yazmak için ekranın kısa metni.
    G.buildingGround = async (cityId, position) => {
      const r = await request({ view: 'buildingGround', cityId, position, backgroundView: 'city', currentCityId: cityId });
      const html = r.html || '';
      const doc = IB.parseHtml(html);
      const out = [];
      for (const el of doc.querySelectorAll('[onclick*="function=build"], [href*="function=build"]')) {
        const src = (el.getAttribute('onclick') || '') + ' ' + (el.getAttribute('href') || '');
        const m = src.replace(/&amp;/g, '&').match(/\??([^'"\s]*function=build[^'"\s]*)/);
        if (!m) continue;
        const params = Object.fromEntries(new URLSearchParams(m[1].replace(/^[^?]*\?/, '')));
        delete params.actionRequest;
        delete params.ajax;
        const li = el.closest('li') || el;
        out.push({ classes: `${li.className || ''} ${el.className || ''}`.split(/\s+/).filter(Boolean), params });
      }
      return { options: out, raw: IB.stripTags(html).replace(/\s+/g, ' ').slice(0, 400), errors: r.errors };
    };

    // Boş arsaya bina kurar (arsa ekranındaki bağlantının gönderdiği istek). Oyunun hataları döner.
    G.constructBuilding = async ({ cityId, position, params }) => {
      const r = await request(
        { ...params, cityId, position, backgroundView: 'city', currentCityId: cityId, templateView: 'buildingGround' },
        { post: true }
      );
      return r.errors;
    };

    // ---------- Hareket filtreleri ----------

    // Barbarların bize saldırısı: kaynak bir oyuncu şehri değil, barbar köyüdür. Oyun bunu da düşman hareketi
    // olarak işaretler; adı/görev metni "barbar" içerir ya da kaynağı rotasyonların vurduğu barbar adasındadır.
    G.isBarbarianMovement = (m, barbarianIslandIds = []) => {
      const o = m.origin || {};
      const text = [o.name, o.avatarName, o.playerName, m.event && m.event.missionText, m.event && m.event.missionIconClass]
        .filter(Boolean)
        .map((s) => IB.stripTags(String(s)))
        .join(' ');
      if (/barbar/i.test(text)) return true;
      return o.islandId != null && barbarianIslandIds.some((id) => Number(id) === Number(o.islandId));
    };

    // Barbar saldırıları hariç düşman hareketleri.
    G.hostileMovements = (movements, barbarianIslandIds = []) =>
      movements.filter((m) => m.isHostile && !G.isBarbarianMovement(m, barbarianIslandIds));
    G.barbarianAttacks = (movements, barbarianIslandIds = []) =>
      movements.filter((m) => m.isHostile && G.isBarbarianMovement(m, barbarianIslandIds));

    // Hedef adaya giden ya da oradan dönen kendi hareketlerimiz.
    G.ownMovementsForIsland = (movements, islandId) =>
      movements.filter(
        (m) =>
          m.isOwnArmyOrFleet &&
          ((m.target && Number(m.target.islandId) === Number(islandId)) ||
            (m.origin && Number(m.origin.islandId) === Number(islandId)))
      );

    // Bu şehirden çıkmış yağma hareketlerindeki askerler (gidiyor, savaşıyor ya da dönüyor; hepsi şehre döner).
    // Sömürgeye konuşlandırma gibi geri dönmeyen hareketler sayılmaz.
    // Seviye tablosunda her kara birimi seçilebildiği için hepsi tanınır; bilinmeyen sınıf sayılmaz
    // (o zaman dönecek asker eksik sayılır, en kötü fazladan asker basılır).
    const ARMY_CSS = {
      slinger: '301', swordsman: '302', phalanx: '303', marksman: '304', mortar: '305', catapult: '306', ram: '307',
      steamgiant: '308', bombardier: '309', cook: '310', medic: '311', gyrocopter: '312', archer: '313', spearman: '315',
    };
    // Hareket başına: { units: {birim: sayı}, returning: dönüş yolunda mı (savaş olmuş, sayılar sağ kalanlar) }.
    G.plunderMovementsFrom = (movements, cityId) => {
      const out = [];
      for (const m of movements) {
        if (!m.isOwnArmyOrFleet || !m.origin || Number(m.origin.cityId) !== Number(cityId)) continue;
        if (!m.event || (m.event.missionIconClass !== 'plunder' && Number(m.event.mission) !== 13)) continue;
        const units = {};
        for (const u of (m.army && m.army.units) || []) {
          const id = ARMY_CSS[u.cssClass];
          if (id) units[id] = (units[id] || 0) + IB.parseGameInt(u.amount);
        }
        out.push({ units, returning: !!m.event.isFleetReturning, eventTime: Number(m.eventTime) });
      }
      return out;
    };
    G.plunderArmyFrom = (movements, cityId) => {
      const out = {};
      for (const p of G.plunderMovementsFrom(movements, cityId))
        for (const [id, n] of Object.entries(p.units)) out[id] = (out[id] || 0) + n;
      return out;
    };

    // Limanın toplam yükleme hızı (kaynak/dakika), oyunun liman ekranından: tüm limanlar ve bonuslar dahil.
    G.loadingSpeed = async (cityId) => {
      const city = await G.city(cityId);
      const port = G.findBuilding(city, 'port');
      if (!port) return null;
      const r = await request({ view: 'port', cityId, position: port.index, backgroundView: 'city', currentCityId: cityId });
      const t = r.template || {};
      const val = (v) => (typeof v === 'string' ? v : v && v.text);
      let perMin = IB.parseGameInt(val(t.js_loadingSpeedSumValue));
      if (!perMin) for (let i = 0; i < 4; i++) perMin += IB.parseGameInt(val(t['js_loadingSpeedPort' + i]));
      return perMin || null;
    };

    // Kaynak şehrin limanında şu an yüklenen/sırada bekleyen kendi seferlerimiz: yeni sefer bunların bitmesini bekler.
    // Saniye cinsinden kalan süre ve sefer sayısı döner.
    G.portQueue = (movements, cityId, now) => {
      let end = now;
      let count = 0;
      for (const m of movements) {
        if (!m.isOwnArmyOrFleet || !m.origin || Number(m.origin.cityId) !== Number(cityId) || !m.event) continue;
        if (Number(m.event.missionState) !== 1 || m.event.isFleetReturning) continue;
        end = Math.max(end, Number(m.eventTime));
        count++;
      }
      return { wait: Math.max(0, end - now), count };
    };

    // ---------- İşlemler ----------

    G.changeCity = async (cityId, fromCityId) => {
      const r = await request(
        {
          action: 'header',
          function: 'changeCurrentCity',
          oldView: 'city',
          cityId,
          backgroundView: 'city',
          currentCityId: fromCityId || cityId,
        },
        { post: true }
      );
      if (r.selectedCityId !== null && r.selectedCityId !== Number(cityId)) {
        throw new GameError(`Aktif şehir ${cityId} yapılamadı.`, 'game');
      }
      return r;
    };

    // Yağma formunu açar; formdaki alanları ve oyunun hesapladığı yolculuk süresini döndürür.
    G.plunderForm = async (islandId) => {
      const r = await request({
        view: 'plunder',
        destinationIslandId: islandId,
        islandId,
        barbarianVillage: 1,
        backgroundView: 'island',
        currentIslandId: islandId,
      });
      const form = IB.readForms(r.html).find(
        (f) => f.fields.action === 'transportOperations' && f.fields.function === 'attackBarbarianVillage'
      );
      if (!form) throw new GameError('Barbar saldırı formu açılmadı' + formFailReason(r), 'noform');
      return { fields: form.fields, ...missionInfo(r.html) };
    };

    // Oyun formu göstermiyor (sömürgede/adada savaş, liman bloklu vb.): oyunun yazdığı sebep.
    function formFailReason(r) {
      const doc = IB.parseHtml(r.html);
      doc.querySelectorAll('script, style').forEach((el) => el.remove());
      const reason = [...r.errors, IB.stripTags(doc.body ? doc.body.textContent : '')].filter(Boolean).join(' / ').slice(0, 300);
      return reason ? ': ' + reason : '.';
    }

    // Sefer formlarındaki missionController: boştaki gemi, gemi kapasitesi, yolculuk süresi.
    function missionInfo(html) {
      const mc = html.match(
        /new missionController\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([^,]+?)\s*,\s*([^,]+?)\s*,\s*([^,]+?)\s*,\s*(true|false)\s*\)/
      );
      return {
        freeTransporters: mc ? Number(mc[1]) : null,
        shipCapacity: mc ? Number(mc[2]) : null,
        journeyTime: mc ? Number(mc[3]) : null,
        isForeignIsland: mc ? mc[7] === 'true' : null,
      };
    }

    // Formdaki asker alanlarını sıfırlayıp verilen birimlerle doldurur.
    function fillArmy(form, units, what) {
      const fields = { ...form.fields };
      for (const k of Object.keys(fields)) {
        if (/^cargo_army_\d+$/.test(k)) fields[k] = '0';
      }
      for (const [id, n] of Object.entries(units)) {
        const key = 'cargo_army_' + id;
        if (!(key in fields)) throw new GameError(`${what} formunda ${IB.UNIT_NAMES[id] || id} yok (şehirde bu birim olmayabilir).`, 'game');
        fields[key] = String(n);
      }
      return fields;
    }

    G.sendBarbarianAttack = async ({ islandId, form, units, lootShips }) => {
      const fields = fillArmy(form, units, 'Saldırı');
      fields.transporter = String(lootShips);
      Object.assign(fields, { backgroundView: 'island', currentIslandId: islandId, templateView: 'plunder' });
      const r = await request(fields, { post: true });
      if (r.errors.length) throw new GameError('Saldırı gönderilemedi: ' + r.errors.join(' / '), 'game');
      return { messages: r.successes };
    };

    // Ordu konuşlandırma formu (fromCityId'deki askerleri kendi şehrimiz toCityId'ye yollamak için).
    // İstek fromCityId'yi aktif şehir yapar; form başka bir şehirden açılmışsa kullanılmaz.
    G.deployForm = async (fromCityId, toCityId) => {
      const r = await request({
        view: 'deployment',
        deploymentType: 'army',
        destinationCityId: toCityId,
        backgroundView: 'city',
        currentCityId: fromCityId,
        templateView: 'deployment',
      });
      const form = IB.readForms(r.html).find(
        (f) => f.fields.action === 'transportOperations' && f.fields.function === 'deployArmy'
      );
      if (!form) throw new GameError('Konuşlandırma formu açılmadı' + formFailReason(r), 'noform');
      if (Number(r.background.id) !== Number(fromCityId) || Number(form.fields.destinationCityId) !== Number(toCityId))
        throw new GameError('Konuşlandırma formu yanlış şehirden açıldı; gönderilmedi.', 'noform');
      return { fields: form.fields, ...missionInfo(r.html) };
    };

    G.deployArmy = async ({ fromCityId, form, units }) => {
      const fields = fillArmy(form, units, 'Konuşlandırma');
      Object.assign(fields, { backgroundView: 'city', currentCityId: fromCityId, templateView: 'deployment' });
      const r = await request(fields, { post: true });
      if (r.errors.length) throw new GameError('Askerler gönderilemedi: ' + r.errors.join(' / '), 'game');
      return { messages: r.successes };
    };

    // ---------- Kaynak taşıma (ticari rota) ----------
    // Hammadde -> taşıma formundaki alan ve headerData.currentResources anahtarı.
    G.CARGO = {
      resource: { field: 'cargo_resource', key: 'resource' },
      1: { field: 'cargo_tradegood1', key: '1' },
      2: { field: 'cargo_tradegood2', key: '2' },
      3: { field: 'cargo_tradegood3', key: '3' },
      4: { field: 'cargo_tradegood4', key: '4' },
    };

    // Bir ticaret gemisinin taşıdığı miktar: taşıma ekranının betiğinden okunur (okunamazsa null).
    function shipCapacity(html) {
      const pats = [
        /ship_capacity\s*[=:]\s*["']?(\d+)/,
        /singleTransporterCapacity\D{0,5}(\d+)/,
        /transporterCapacity\D{0,5}(\d+)/,
      ];
      for (const p of pats) {
        const m = html.match(p);
        if (m && Number(m[1]) > 0) return Number(m[1]);
      }
      const mi = missionInfo(html);
      return mi.shipCapacity > 0 ? mi.shipCapacity : null;
    }

    // Taşıma formu (fromCityId'deki kaynağı kendi şehrimiz toCityId'ye yollamak için). İstek fromCityId'yi aktif
    // şehir yapar; dönen başlıktaki kaynaklar ve boştaki gemiler o şehrindir. Form başka şehirden açıldıysa kullanılmaz.
    G.transportForm = async (fromCityId, toCityId) => {
      const r = await request({
        view: 'transport',
        destinationCityId: toCityId,
        backgroundView: 'city',
        currentCityId: fromCityId,
        templateView: 'transport',
      });
      const form = IB.readForms(r.html).find(
        (f) => f.fields.action === 'transportOperations' && f.fields.function === 'loadTransportersWithFreight'
      );
      if (!form) throw new GameError('Taşıma formu açılmadı' + formFailReason(r), 'noform');
      const dest = form.fields.destinationCityId;
      if (Number(r.background.id) !== Number(fromCityId) || (dest !== undefined && Number(dest) !== Number(toCityId)))
        throw new GameError('Taşıma formu yanlış şehirden açıldı; gönderilmedi.', 'noform');
      const h = r.header;
      return {
        fields: form.fields,
        resources: h.currentResources || {},
        freeTransporters: Number(h.freeTransporters),
        shipCapacity: shipCapacity(r.html),
        wine: wineOf(r, fromCityId), // kaynak şehrin üzüm durumu (üzüm botu kaynağın kendi payını ayırır)
      };
    };

    // Formu verilen hammadde ve miktarla doldurup gönderir. Ücretli seçenekler (premium/jet tahrik/ambrosia) hiçbir
    // koşulda kullanılmaz. Dönüş: oyunun mesajları ve gönderimden sonra kaynak şehirdeki o hammaddenin miktarı.
    G.sendTransport = async ({ fromCityId, toCityId, form, res, amount, ships }) => {
      const cargo = G.CARGO[res];
      if (!cargo) throw new GameError('Bilinmeyen hammadde: ' + res, 'game');
      const fields = { ...form.fields };
      for (const k of Object.keys(fields)) {
        if (/^cargo_(resource|tradegood\d)$/.test(k)) fields[k] = '0';
        if (/premium|jet|ambros|price/i.test(k)) fields[k] = '0';
      }
      if (!(cargo.field in fields)) throw new GameError(`Taşıma formunda ${cargo.field} alanı yok.`, 'game');
      fields[cargo.field] = String(amount);
      fields.transporters = String(ships);
      if ('max_capacity' in fields && 'capacity' in fields) fields.capacity = fields.max_capacity; // gemiler tam yüklü
      if (!('destinationCityId' in fields)) fields.destinationCityId = String(toCityId);
      Object.assign(fields, { backgroundView: 'city', currentCityId: fromCityId, templateView: 'transport' });
      const r = await request(fields, { post: true });
      const cur = r.header.currentResources;
      const after = cur && cur[cargo.key] !== undefined ? Number(cur[cargo.key]) : null;
      const sameCity = Number(r.background.id) === Number(fromCityId);
      return { errors: r.errors, successes: r.successes, after: sameCity ? after : null };
    };

    G.barracksView = async (cityId, position) =>
      request({ view: 'barracks', cityId, position, backgroundView: 'city', currentCityId: cityId });

    // "5dk", "1dk 22s", "1s 18dk 51s" gibi oyun sürelerini saniyeye çevirir.
    // "s" bir "dk"dan önce geliyorsa saat, sonra geliyorsa saniyedir.
    IB.parseDuration = (text) => {
      const tokens = [...String(text || '').matchAll(/(\d+)\s*(g|sa|dk|s)\b/g)].map((m) => [Number(m[1]), m[2]]);
      const dkIndex = tokens.findIndex((t) => t[1] === 'dk');
      let sec = 0;
      tokens.forEach(([n, u], i) => {
        if (u === 'g') sec += n * 86400;
        else if (u === 'sa') sec += n * 3600;
        else if (u === 'dk') sec += n * 60;
        else sec += dkIndex >= 0 && i < dkIndex ? n * 3600 : n;
      });
      return sec;
    };

    // Maliyet satırındaki sınıf adı -> headerData.currentResources anahtarı.
    const COST_KEYS = { citizens: 'citizens', wood: 'resource', wine: '1', marble: '2', glass: '3', sulfur: '4' };

    // Kışla durumu: eğitim formu, birim başına süre ve maliyet, eğitim kuyruğu, şehrin kaynakları.
    // Formdaki birim alanlarının sırası, şablondaki js_barracksCosts1..N sırasıyla aynıdır.
    G.barracksInfo = async (cityId, position) => {
      const r = await G.barracksView(cityId, position);
      const form = IB.readForms(r.html).find((f) => f.fields.action === 'BuildUnits');
      const fields = form ? { ...form.fields } : null;
      const unitIds = fields ? Object.keys(fields).filter((k) => /^\d+$/.test(k)) : [];
      // Basılamayan birimin (araştırma/kışla seviyesi eksik) alanı formda pasif gelir; oyun böyle bir
      // birim içeren emri hata vermeden tümüyle yok sayar.
      const formDoc = IB.parseHtml(r.html);
      const disabled = new Set(
        [...formDoc.querySelectorAll('input[disabled]')].map((el) => el.name).filter((n) => /^\d+$/.test(n))
      );
      const trainable = unitIds.filter((id) => !disabled.has(id));
      const unitTimes = {};
      const unitCosts = {};
      unitIds.forEach((id, i) => {
        const cost = r.template['js_barracksCosts' + (i + 1)];
        if (!cost) return;
        const doc = IB.parseHtml(cost.text);
        const time = doc.querySelector('li.time');
        if (time) unitTimes[id] = IB.parseDuration(time.textContent);
        unitCosts[id] = {};
        for (const li of doc.querySelectorAll('li')) {
          const key = COST_KEYS[li.className];
          const num = li.textContent.match(/([\d.,]+)\s*$/);
          if (key && num) unitCosts[id][key] = IB.parseGameInt(num[1]);
        }
      });

      // Eğitim kuyruğu: her blok bir eğitim emri; oyun en fazla 3 emir kabul ediyor.
      const doc = IB.parseHtml(r.html);
      const queue = [...doc.querySelectorAll('#unitConstructionList .unitConstructionBlock')].map((b) => {
        const counter = b.querySelector('[id^="counter"]');
        const units = {};
        for (const w of b.querySelectorAll('.army_wrapper')) {
          const a = w.querySelector('.army');
          const m = a && a.className.match(/\bs(\d+)\b/);
          const n = w.querySelector('.unitcounttextlabel');
          if (m && n) units[m[1]] = (units[m[1]] || 0) + IB.parseGameInt(n.textContent);
        }
        return { endsIn: counter ? IB.parseDuration(counter.textContent) : null, units };
      });

      return { fields, trainable, unitTimes, unitCosts, queue, resources: r.header.currentResources || {} };
    };

    // Elimizdeki kaynakla bu emrin ne kadarı karşılanabilir: tüm birimler aynı oranda küçültülür.
    G.affordable = (info, units) => {
      let factor = 1;
      for (const key of Object.values(COST_KEYS)) {
        let need = 0;
        for (const [id, n] of Object.entries(units)) need += n * ((info.unitCosts[id] || {})[key] || 0);
        if (need > 0) factor = Math.min(factor, Number(info.resources[key] || 0) / need);
      }
      const out = {};
      for (const [id, n] of Object.entries(units)) {
        const k = Math.floor(n * Math.max(0, factor));
        if (k > 0) out[id] = k;
      }
      return out;
    };

    // Bu emir verildikten sonra şehirde kalacak kaynaklar (sıradaki emrin hesabı için).
    G.resourcesAfter = (info, units) => {
      const left = { ...info.resources };
      for (const key of Object.values(COST_KEYS)) {
        let used = 0;
        for (const [id, n] of Object.entries(units)) used += n * ((info.unitCosts[id] || {})[key] || 0);
        if (used) left[key] = Math.max(0, Number(left[key] || 0) - used);
      }
      return left;
    };

    G.trainUnits = async ({ cityId, position, units, info }) => {
      info = info || (await G.barracksInfo(cityId, position));
      if (!info.fields) throw new GameError('Kışla eğitim formu bulunamadı.', 'game');
      const fields = { ...info.fields };
      for (const [id, n] of Object.entries(units)) {
        if (!(id in fields)) throw new GameError(`${IB.UNIT_NAMES[id] || id} bu kışlada eğitilemiyor.`, 'game');
        fields[id] = String(n);
      }
      Object.assign(fields, { backgroundView: 'city', currentCityId: cityId, templateView: 'barracks' });
      const res = await request(fields, { post: true });
      if (res.errors.length) return { ok: false, errors: res.errors };
      return { ok: true, messages: res.feedback.map((f) => IB.stripTags(f && f.text)).filter(Boolean) };
    };

    // ---------- Mucit atölyesi ----------
    // Atölye ekranının şablon verisi: completeData[birimId][offensive|defensive] = { upgradeTypeName, errorText,
    // currentLevel: { upgradeLevel }, nextLevel: { upgradeLevel, upgradeName, goldCosts, crystalCosts } | yok }.
    // Birimler ve gemiler ayrı sekmelerde gelir. Aynı anda sadece bir araştırma yürür (inProgress).
    G.workshop = async (cityId, position, tab = 'tabUnits') => {
      const r = await request({
        view: 'workshop',
        activeTab: tab,
        cityId,
        position,
        backgroundView: 'city',
        currentCityId: cityId,
      });
      const t = r.template;
      if (!t || !t.completeData) throw new GameError('Mucit atölyesi okunamadı.', 'game');
      const names = t.unitDetails || {};
      const units = Object.entries(t.completeData).map(([id, v]) => {
        const up = (k) => {
          const u = v && v[k];
          if (!u) return null;
          const next = u.nextLevel || null;
          return {
            type: k,
            typeName: u.upgradeTypeDesc || u.upgradeTypeName || k,
            level: Number((u.currentLevel && u.currentLevel.upgradeLevel) || 0),
            next: next && {
              level: Number(next.upgradeLevel),
              name: next.upgradeName || '',
              gold: IB.parseGameInt(next.goldCosts),
              crystal: IB.parseGameInt(next.crystalCosts),
              duration: next.duration || '',
            },
            error: u.errorText ? IB.stripTags(u.errorText) : null,
          };
        };
        return { id: Number(id), name: (names[id] && names[id].unitName) || id, offensive: up('offensive'), defensive: up('defensive') };
      });
      // Yürüyen araştırmanın bitişi (saniye): oyunun sayaç verisinde ya da inProgress içinde gelecekteki zaman damgası.
      const stamps = t.inProgress ? futureStamps(t.inProgress, r.cmd('ingameCounterData')) : [];
      const h = r.header;
      return {
        inProgress: t.inProgress || null,
        progressEnd: stamps.length ? Math.max(...stamps) : null,
        units,
        gold: Number(h.gold) || 0,
        crystal: Number((h.currentResources || {})['3']) || 0,
      };
    };

    // Birimler (3xx) birim sekmesinde, gemiler (2xx) gemi sekmesinde.
    G.workshopTab = (unitId) => (Number(unitId) < 300 ? 'tabShips' : 'tabUnits');

    G.startWorkshopUpgrade = async ({ cityId, position, unitId, upgradeType }) => {
      const r = await request(
        {
          action: 'StartWorkshopUpgrade',
          cityId,
          position,
          unitId,
          upgradeType,
          backgroundView: 'city',
          currentCityId: cityId,
          templateView: 'workshop',
        },
        { post: true }
      );
      return r.errors;
    };

    // ---------- Akademi deneyi ----------
    // Deney isteğinin biçimi sabit yazılmaz: akademi ekranındaki oyunun kendi deney formu/bağlantısı okunup aynen
    // gönderilir. Ekranda iki deney kutusu (.experiment) vardır; ikincisi ambrosialıdır, sadece ilki okunur.
    // Kutunun metni değil, düğmenin kendisi ve gönderdiği parametreler kontrol edilir: kristalli kutuda da
    // "Athena'nın Bilgeliği (Premium/Ambrosia)" gibi bir yazı durabildiği için kutu metnine bakmak deneyi gizliyordu.
    // Ambrosia ya da premium geçen düğme/parametre hiç seçilmez; deneyden sonra ambrosia azalırsa bot ayrıca durur.
    const PREMIUM = /ambros|premium/i;
    // Bunlar akademi ekranında duran ama deney olmayan işlemler.
    const NOT_EXPERIMENT = /^(UpgradeExistingBuilding|DowngradeBuilding|DemolishBuilding|IslandScreen|CityScreen)$/i;

    const queryParams = (url) => {
      const q = String(url || '').replace(/&amp;/g, '&').split('?')[1];
      if (!q) return null;
      const params = Object.fromEntries(new URLSearchParams(q.split('#')[0]));
      delete params.actionRequest;
      delete params.ajax;
      return params;
    };
    const isDisabled = (el) =>
      !!(el.disabled || el.closest('[disabled], .disabled, .inactive, .notAvailable') || /disabled|inactive/i.test(el.className || ''));

    // Elemanın kendi etiketi ve metni (formda bütün form değil, sadece düğmesi bakılır).
    const ownHtml = (el) => (el.tagName === 'FORM' ? el.outerHTML.split('>')[0] : el.outerHTML);
    // onclick içindeki istek adresi: ajaxHandlerCall('?action=...') ya da başka bir çağrıdaki '?view=...'/'index.php?...'.
    const onclickUrl = (el) => {
      const s = el.getAttribute('onclick') || '';
      const m = s.match(/['"]((?:index\.php)?\?[^'"]*(?:action|view)=[^'"]*)['"]/);
      return m ? m[1] : null;
    };

    // Kutunun içindeki işlemler: formlar, href'li bağlantılar ve onclick'inde istek adresi olan düğmeler.
    // needName: sadece parametresinde "experiment" geçen işlemler kabul edilir (kutu yoksa).
    // nameOrText: parametresinde "experiment" ya da düğme metninde "deney/experiment" geçenler kabul edilir (kutunun çevresi).
    // skip: bu elemanların içindeki işlemler atlanır (ambrosialı kutu).
    function experimentActions(root, { needName = false, nameOrText = false, skip = () => false } = {}) {
      const out = [];
      const add = (params, el, kind) => {
        if (skip(el)) return;
        if (!params || PREMIUM.test(JSON.stringify(params)) || PREMIUM.test(ownHtml(el))) return;
        if (!params.action && !params.view) return;
        if (params.action && NOT_EXPERIMENT.test(params.action)) return;
        if (needName && !/xperiment/i.test(JSON.stringify(params))) return;
        if (nameOrText && !/xperiment/i.test(JSON.stringify(params)) && !/deney|xperiment/i.test(el.textContent + ' ' + (el.value || ''))) return;
        out.push({ kind, params, disabled: isDisabled(el) });
      };
      const forms = root.matches && root.matches('form') ? [root] : [...root.querySelectorAll('form')];
      for (const f of forms) {
        const params = {};
        for (const el of f.querySelectorAll('input, select, textarea')) {
          if (!el.name || el.name === 'actionRequest') continue;
          if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) continue;
          if (el.type === 'submit' || el.type === 'button') continue;
          params[el.name] = el.value;
        }
        const submit = f.querySelector('[type=submit], button, .button');
        add({ ...queryParams(f.getAttribute('action')), ...params }, submit || f, 'form');
      }
      for (const a of root.querySelectorAll('a[href*="action="], a[href*="view="]')) add(queryParams(a.getAttribute('href')), a, 'link');
      for (const b of root.querySelectorAll('[onclick]')) {
        if (b.matches('a[href*="action="], a[href*="view="]')) continue;
        const url = onclickUrl(b);
        if (url) add(queryParams(url), b, 'button');
      }
      return out;
    }

    // Deney bulunamadığında günlüğe yazılan döküm: kutular, içlerindeki düğme/bağlantı/formlar ve parametreleri
    // (oturum anahtarı hariç). Gerçek deney ekranı hiç görülmediği için sorun çıkarsa buradan düzeltilir.
    function describeExperiment(doc, boxes) {
      // Kutunun içi boş olabildiği için (düğme yanında durabiliyor) iki üst kapsayıcısı dökülür.
      const around = boxes.length && boxes[0].parentElement ? boxes[0].parentElement.parentElement || boxes[0].parentElement : null;
      const roots = around ? [around] : boxes.length ? boxes : [doc.body];
      const parts = [`${boxes.length} deney kutusu`];
      roots.forEach((root, i) => {
        const items = [...root.querySelectorAll('form, a, button, input[type=submit], input[type=button], [onclick]')].slice(0, 12).map((el) => {
          const url =
            el.tagName === 'FORM'
              ? [el.getAttribute('action'), ...[...el.querySelectorAll('input[name]')].map((x) => `${x.name}=${x.value}`)].join(' ')
              : el.getAttribute('href') || onclickUrl(el) || (el.getAttribute('onclick') || '').slice(0, 80);
          const clean = String(url || '').replace(/actionRequest=[^&\s'"]*/g, 'actionRequest=…');
          return `${el.tagName.toLowerCase()}.${(el.className || '').toString().trim().replace(/\s+/g, '.')}${isDisabled(el) ? ' [kapalı]' : ''} "${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)}" ${clean}`;
        });
        const name = root === doc.body ? 'sayfa' : `${root.tagName.toLowerCase()}#${root.id || ''}.${(root.className || '').toString().trim().replace(/\s+/g, '.')}`;
        parts.push(`#${i + 1} ${name}: ${items.join(' | ') || 'düğme yok'}`);
      });
      return parts.join('\n').slice(0, 2500);
    }

    // ---------- Fonksiyon çağıran deney düğmeleri ----------
    // Akademideki düğmeler onclick="conductExperiment(0)" / "(1)" biçiminde: biri kristalli, biri ambrosialı.
    // Hangisinin kristalli olduğu düğmenin kendi bölümünden anlaşılır: iki düğmeyi ayıran en büyük kapsayıcıda
    // ambrosia/premium geçmeyen tek bölüm kristallidir. Belirsizse hiçbiri seçilmez.
    const CALL_RE = /^\s*(?:return\s+)?([A-Za-z_$][\w$]*)\s*\(([^()]*)\)/;
    function parseArgs(text) {
      try {
        return JSON.parse(`[${text.replace(/'/g, '"')}]`);
      } catch (e) {
        return null;
      }
    }
    function crystalCall(doc, boxes) {
      let area = boxes[0];
      while (area.parentElement && !boxes.every((b) => area.contains(b))) area = area.parentElement;
      for (let i = 0; i < 2 && area.parentElement && area.parentElement !== doc.body; i++) area = area.parentElement;
      const cands = [...area.querySelectorAll('[onclick]')]
        .map((el) => {
          const m = (el.getAttribute('onclick') || '').match(CALL_RE);
          return m && /xperiment|deney/i.test(m[1] + ' ' + (el.value || '') + ' ' + el.textContent) ? { el, name: m[1], args: parseArgs(m[2]) } : null;
        })
        .filter((c) => c && c.args);
      if (!cands.length) return null;
      // Her düğmenin bölümü: diğer düğmeleri içermeyen en büyük atası.
      const section = (c) => {
        let s = c.el;
        while (s.parentElement && s.parentElement !== area && !cands.some((o) => o !== c && s.parentElement.contains(o.el))) s = s.parentElement;
        return s;
      };
      const crystal = cands.filter((c) => !PREMIUM.test(section(c).outerHTML) && !PREMIUM.test(c.el.outerHTML));
      const list = cands.map((c) => `${c.name}(${c.args.join(',')})${PREMIUM.test(section(c).outerHTML) ? ' [ambrosia]' : ''}`).join(' · ');
      if (crystal.length !== 1) return { name: cands[0].name, args: null, note: `Fonksiyonlu düğmeler: ${list} — kristalli olan ayırt edilemedi, basılmadı.` };
      const c = crystal[0];
      return { name: c.name, args: c.args, disabled: isDisabled(c.el), note: `Fonksiyonlu düğmeler: ${list} — kristalli: ${c.name}(${c.args.join(',')})` };
    }

    // Oyunun fonksiyonunun kaynağı: akademi yanıtındaki betikler (HTML'deki <script>'ler ve yanıttaki diğer metinler),
    // yoksa sayfada tanımlı aynı adlı fonksiyon.
    function functionSources(name, r) {
      const out = [];
      const def = new RegExp(`function\\s+${name}\\s*\\(|${name}\\s*[:=]\\s*function`);
      const addText = (s) => {
        if (typeof s !== 'string' || !s.includes(name) || !def.test(s)) return;
        if (/<script/i.test(s)) for (const sc of IB.parseHtml(s).querySelectorAll('script')) addText(sc.textContent);
        else out.push(s);
      };
      const walk = (v, depth) => {
        if (depth > 6 || v == null) return;
        if (typeof v === 'string') addText(v);
        else if (typeof v === 'object') for (const x of Object.values(v)) walk(x, depth + 1);
      };
      walk(r.data, 0);
      if (!out.length && typeof window[name] === 'function') out.push(`function ${name}${String(window[name]).replace(/^[^(]*/, '')}`);
      return [...new Set(out)];
    }

    // Oyunun fonksiyonunu kum havuzunda çalıştırıp göndereceği istek adreslerini yakalar. Fonksiyonun gördüğü her
    // dış nesne (ikariam, $, document, ajaxHandlerCall…) sahtedir: hiçbir şey gönderilmez, ekranda bir şey açılmaz.
    // Fonksiyona verilen geri çağrılar (ör. onay penceresinin "evet"i) çalıştırılır ki içlerindeki istek de yakalansın.
    const SANDBOX_REAL = new Set(['undefined', 'NaN', 'Infinity', 'Math', 'JSON', 'String', 'Number', 'Boolean', 'Array', 'Object',
      'Date', 'RegExp', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent', 'escape',
      'unescape', 'eval', 'arguments', '__sb', '__src', '__args', '__reset']);
    function captureRequests(src, name, args) {
      const urls = [];
      const called = new Set();
      const note = (v) => {
        if (typeof v === 'string' && /(?:^|[?&])(action|view)=/.test(v)) urls.push(v);
        else if (v && typeof v === 'object' && typeof v.action === 'string') urls.push('?' + new URLSearchParams(Object.entries(v).map(([k, x]) => [k, String(x)])));
        else if (v && typeof v === 'object' && v.data && typeof v.data === 'object') note({ ...v.data, ...(typeof v.url === 'string' ? Object.fromEntries(new URLSearchParams(v.url.split('?')[1] || '')) : {}) });
      };
      const fakes = new WeakSet(); // sahte nesneler geri çağrı sayılmaz (yoksa birbirini sonsuza kadar çağırır)
      let steps = 0; // kaçak döngülere karşı üst sınır
      const fake = () => {
        const p = new Proxy(function () {}, {
          get: (t, p) => (p === Symbol.toPrimitive ? () => '' : p === 'length' ? 0 : p === 'then' ? undefined : fake()),
          set: (t, p, v) => (note(v), true),
          apply: (t, self, a) => {
            if (++steps > 5000) throw new Error('kum havuzu sınırı');
            for (const x of a) {
              note(x);
              if (typeof x === 'function' && !fakes.has(x) && !called.has(x)) {
                called.add(x);
                try {
                  x.call(fake(), fake());
                } catch (e) {}
              }
            }
            return fake();
          },
          construct: () => fake(),
        });
        fakes.add(p);
        return p;
      };
      const sb = new Proxy({}, {
        has: (t, p) => typeof p === 'string' && p !== name && !SANDBOX_REAL.has(p),
        get: (t, p) => (p === Symbol.unscopables ? undefined : fake()),
        set: (t, p, v) => (note(v), true),
      });
      // eslint-disable-next-line no-new-func
      const run = new Function('__sb', '__src', '__args', '__reset',
        `with (__sb) { eval(__src); __reset(); return typeof ${name} === 'function' ? (${name}.apply(null, __args), 1) : 0; }`);
      let ok = 0;
      try {
        ok = run(sb, src, args, () => (urls.length = 0));
      } catch (e) {}
      return ok ? urls : null;
    }

    // Fonksiyonlu düğmenin isteği: { params } ya da bulunamadıysa null. info: tanı dökümü için kısa açıklama.
    function resolveCall(call, r) {
      const srcs = functionSources(call.name, r);
      const info = [`${call.name} kaynağı: ${srcs.length ? srcs.map((s) => s.length + ' karakter').join(', ') : 'bulunamadı'}`];
      for (const src of srcs) {
        const urls = captureRequests(src, call.name, call.args);
        if (!urls) continue;
        info.push(`yakalanan istekler: ${urls.map((u) => u.replace(/actionRequest=[^&]*/g, 'actionRequest=…')).join(' | ') || 'yok'}`);
        for (const u of urls) {
          const params = queryParams(u.includes('?') ? u : '?' + u);
          if (!params || !params.action || NOT_EXPERIMENT.test(params.action) || PREMIUM.test(JSON.stringify(params))) continue;
          return { params, info: info.join('; '), sources: srcs };
        }
      }
      return { params: null, info: info.join('; '), sources: srcs };
    }

    // Akademinin gerçek deney ekranı (s75, 2026-11 dökümünden): kutular #accelResearchForm formunun içinde.
    // Form: action=CityScreen, function=buyResearch, useAthenasScroll, payWithAmbrosia, cityId, position.
    // Düğmeler: conductExperiment(0) = "Deney yap" (kristal), conductExperiment(1) = "Athena'nın parşömenini kullan"
    // (indirimli; parşömen harcar, yoksa ambrosiayla satın aldırabilir). Bot sadece düz kristalli deneyi yapar:
    // useAthenasScroll=0 ve payWithAmbrosia=0 her zaman zorla yazılır.
    function experimentForm(doc) {
      const form =
        doc.querySelector('form#accelResearchForm') ||
        [...doc.querySelectorAll('form')].find((f) => f.querySelector('input[name="function"][value="buyResearch"]'));
      if (!form) return null;
      const params = {};
      for (const el of form.querySelectorAll('input[name]')) {
        if (el.name === 'actionRequest' || el.type === 'button' || el.type === 'submit') continue;
        params[el.name] = el.value;
      }
      if (params.function !== 'buyResearch') return null;
      params.useAthenasScroll = '0';
      params.payWithAmbrosia = '0';
      const btn = form.querySelector('[onclick*="conductExperiment(0)"]');
      const box = (btn && btn.closest('.experiment')) || form.querySelector('.experiment');
      const costEl = box && box.querySelector('.cost-info span:not(.striked-cost):not(:first-child)');
      return {
        found: true,
        call: null,
        // Düğme yoksa ya da kapalıysa: bekleme süresi ya da kristal eksik (oyunun yazısı gösterilir).
        action: btn && !isDisabled(btn) ? { kind: 'form', params, disabled: false } : null,
        debug: null,
        cost: costEl ? IB.parseGameInt(costEl.textContent) : null,
        text: IB.stripTags(((box && box.innerHTML) || form.textContent || '').replace(/</g, ' <')).replace(/\s+/g, ' ').trim().slice(0, 300),
      };
    }

    function readExperiment(html) {
      const doc = IB.parseHtml(html);
      const known = experimentForm(doc);
      if (known) return known;
      const boxes = [...doc.querySelectorAll('.experiment')];
      const pick = (actions) =>
        actions.find((a) => !a.disabled && a.params.action) ||
        actions.find((a) => !a.disabled && /xperiment/i.test(JSON.stringify(a.params))) ||
        null;
      let actions = boxes.length ? experimentActions(boxes[0]) : experimentActions(doc.body, { needName: true });
      let action = pick(actions);
      // Kutunun içinde düğme yoksa (sadece "Masraf" yazıyorsa) düğme yanındadır: üst kapsayıcılarda aranır.
      // Orada sadece deneyle ilgili olduğu belli olan düğmeler alınır; ambrosialı kutunun içi atlanır.
      if (boxes.length && !action) {
        const others = boxes.slice(1);
        const skip = (el) => others.some((b) => b.contains(el));
        for (let up = boxes[0].parentElement, i = 0; up && up !== doc.body && i < 3 && !action; up = up.parentElement, i++) {
          const found = experimentActions(up, { nameOrText: true, skip });
          if (found.length) actions = found;
          action = pick(found);
        }
      }
      const normal = boxes.slice(0, 1);
      // Düğme bir adres değil de oyunun bir fonksiyonunu çağırıyorsa (ör. onclick="conductExperiment(0)"):
      // kristalli düğmenin çağrısı bulunur, isteği G.academy oyunun kendi fonksiyonundan çıkarır (bkz. resolveCall).
      const call = action || !boxes.length ? null : crystalCall(doc, boxes);
      return {
        found: normal.length > 0 || actions.length > 0,
        call,
        debug: action ? null : describeExperiment(doc, boxes) + (call && call.note ? `\n${call.note}` : ''),
        // Gerçek işlem (action=...) önce; sadece pencere açan bağlantı ancak adında "experiment" geçiyorsa.
        action,
        text: IB.stripTags(((normal[0] && normal[0].innerHTML) || '').replace(/</g, ' <')).slice(0, 300),
      };
    }

    // Akademi ekranı: şehirdeki kristal, ambrosia ve kristalle yapılan deneyin durumu.
    // cooldownEnd: ekrandaki en yakın sayaç (saniye); deney yapılamıyorken bekleme süresi tahmini olarak kullanılır.
    G.academy = async (cityId, position) => {
      const r = await request({ view: 'academy', cityId, position, backgroundView: 'city', currentCityId: cityId, templateView: 'academy' });
      if (!r.html) throw new GameError(`Akademi ekranı açılmadı (şehir ${cityId}).`, 'game');
      const t = r.template || {};
      const timers = Object.entries(t).filter(([k]) => /xperiment|cooldown/i.test(k)).map(([, v]) => v);
      const stamps = futureStamps(r.cmd('ingameCounterData'), timers);
      const h = r.header;
      const exp = readExperiment(r.html);
      if (!exp.action && exp.call && exp.call.args) {
        if (exp.call.disabled) {
          // Kristalli düğme kapalı: bekleme süresi ya da kristal eksik; düğme doğru okundu, döküm gerekmez.
          exp.debug = null;
        } else {
          const res = resolveCall(exp.call, r);
          exp.callInfo = res.info;
          exp.callSources = res.sources;
          if (res.params) {
            exp.action = { kind: 'call', params: res.params, disabled: false };
            exp.debug = null;
          } else exp.debug += `\n${res.info}`;
        }
      }
      if (exp.debug) {
        const keys = Object.keys(t).filter((k) => /xperiment/i.test(k));
        if (keys.length) exp.debug += `\nŞablon: ${keys.map((k) => `${k}=${IB.stripTags(JSON.stringify(t[k])).slice(0, 80)}`).join(' | ')}`.slice(0, 800);
      }
      return {
        ...exp,
        cooldownEnd: stamps.length ? Math.min(...stamps) : null,
        crystal: Number((h.currentResources || {})['3']) || 0,
        ambrosia: Number(h.ambrosia),
        // Ham ekran (deney düğmesi okunamazsa tanı dökümüne konur; bkz. deney.js).
        raw: { html: r.html, template: t },
      };
    };

    // Deney düğmesinin isteğini gönderir. Düğme önce bir onay penceresi açıyorsa (sadece view'li bağlantı),
    // o pencere okunup içindeki kristalli deney işlemi gönderilir.
    G.doExperiment = async (cityId, action) => {
      let params = action.params;
      if (!params.action) {
        const v = await request({ ...params, cityId: params.cityId || cityId, backgroundView: 'city', currentCityId: cityId });
        const next = v.html ? readExperiment(v.html).action : null;
        if (!next || !next.params.action) return { errors: ['Deney onay penceresinde kristalli deney düğmesi bulunamadı.'], successes: [] };
        params = next.params;
      }
      // Son güvenlik: kristalli deney formunda parşömen ve ambrosia hiçbir koşulda kullanılmaz.
      if (params.function === 'buyResearch') params = { ...params, useAthenasScroll: '0', payWithAmbrosia: '0' };
      const r = await request(
        { ...params, cityId: params.cityId || cityId, backgroundView: 'city', currentCityId: cityId, templateView: 'academy' },
        { post: true }
      );
      return { errors: r.errors, successes: r.successes };
    };

    return G;
  }

  IB.makeGame = makeGame;
  IB.game = makeGame('barbar');
  IB.uiGame = makeGame(null);
})();
