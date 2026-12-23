// Barbar köyü asker tablosu: her seviye için ayrı satır (seviye, gidecek askerler, birim başına beklenen kayıp:
// örssüz "losses" ve örslü "lossesForge" ayrı). Ayrıca her ana saldırının süreleri (örs planı için, bkz. IB.forgePlan).
// Panelden düzenlenir ve localStorage'da tutulur; tüm sekmeler aynı tabloyu kullanır. Her seviyeye tam olarak o satırdaki
// askerler gider. Kayıplar bot tarafından doldurulur: bir seviyeye saldırı yapılıp askerler dönerken kaç tanesinin
// öldüğü oyundan ölçülür ve o seviyenin satırına yazılır (bkz. IB.recordLoss).
// 1-19 eski seviye tablosundan, 20-29 oyunun savaş raporlarından; seviye sınırı yok, istenen kadar seviye eklenir.
(() => {
  const IB = (window.IkaBot = window.IkaBot || {});

  const KEY = 'ikabot.barbar.levels.v1';
  const OLD_KEY = 'ikabot.barbar.table.v1'; // eski seviye seviye tablo (yeni tablo ilk kurulurken okunur, silinmez)

  const HOPLITE = '303';
  const RAM = '307'; // Şahmerdan / Koçbaşı
  const CATAPULT = '306'; // Mancınık (artık kullanılmıyor; listede kalır)
  const MORTAR = '305'; // Havan topu

  const SPEARMAN = '315'; // Mızrakçı (sömürgeden kaynak şehre yollanır)

  IB.HOPLITE = HOPLITE;
  IB.CATAPULT = CATAPULT;
  IB.SPEARMAN = SPEARMAN;
  // Kuşatma birimleri barbar savaşında ölmez (barbarların uzak menzilli/topçu birimi yok);
  // aynı şehri kullanan rotasyonlar bunları sırayla kullanır (toplanmaz).
  // Bot bunları HİÇ basmaz (kullanıcı isteği, 2026-12-12: yanlışlıkla havan topu/şahmerdan basmıştı): eksik görünürse sadece
  // uyarır, elle basılır. Kayıpları da yazılmaz (hep 0).
  IB.SIEGE_UNITS = new Set([RAM, CATAPULT, MORTAR]);
  IB.withoutSiege = (u) => Object.fromEntries(Object.entries(u || {}).filter(([id]) => !IB.SIEGE_UNITS.has(String(id))));

  // Tabloda seçilebilecek kara birimleri (oyundaki birim numaraları).
  IB.LAND_UNITS = [
    ['303', 'Hoplit'],
    ['302', 'Kılıç ustası'],
    ['315', 'Mızrakçı'],
    ['301', 'Taşçı'],
    ['313', 'Okçu'],
    ['304', 'Sülfür tüfekçi'],
    ['308', 'Buhar devi'],
    ['307', 'Koçbaşı'],
    ['306', 'Mancınık'],
    ['305', 'Havan topu'],
    ['312', 'Girokopter'],
    ['309', 'Balon bombacısı'],
    ['310', 'Aşçı'],
    ['311', 'Hekim'],
  ];
  IB.UNIT_NAMES = Object.fromEntries(IB.LAND_UNITS);

  // Köyde yağmalanabilecek kaynak (altın hariç), seviye 1-39 (Ikariam wiki, Barbarian Kings). Erken gönderimde köy henüz
  // kurulmadığı için kaynağı oyunda görünmez; ganimet gemisi bu tablodan otomatik hesaplanır (bkz. rotation.js shipPlan).
  const VILLAGE_LOOT = [
    500, 575, 725, 950, 1250, 1625, 1995, 2500, 3100, // 1-9
    3880, 4840, 5980, 7300, 8800, 10480, 12340, 14380, 16600, 19000, // 10-19
    21801, 25000, 28600, 32778, 37000, 41801, 47000, 52600, 58600, 65000, // 20-29
    72300, 80203, 89600, 99600, 110500, 122300, 135000, 148600, 163100, 178500, // 30-39
  ];
  IB.villageLoot = (level) => VILLAGE_LOOT[level - 1] || 0;

  // Oyunda görülen gerçek köy kaynağı, seviye seviye (kullanıcı isteği: gemi ezbere değil, gerçek kaynağa göre gitsin).
  // Köy ayaktayken (kurulmuş, henüz yağmalanmamış) okunan toplam kaynak saklanır; her görüşte son değer yazılır.
  // Erken gönderimde köy henüz kurulmadığı için kaynağı görünmez: o seviyenin öğrenilmiş değeri kullanılır, seviye hiç
  // görülmediyse wiki tablosu (bkz. IB.expectedLoot). Anahtar ikabot.barbar.loot.v1: { seviye: { loot, at, count } }.
  const LOOT_KEY = 'ikabot.barbar.loot.v1';
  const readLoot = () => {
    try {
      const v = JSON.parse(localStorage.getItem(LOOT_KEY) || '{}');
      return v && typeof v === 'object' ? v : {};
    } catch (e) {
      return {};
    }
  };
  IB.learnedLoot = (level) => {
    const x = readLoot()[level];
    return x && Number(x.loot) > 0 ? x : null;
  };
  // Döner: önceki öğrenilmiş değer (yoksa null).
  IB.recordVillageLoot = (level, loot) => {
    level = Math.floor(Number(level) || 0);
    loot = Math.floor(Number(loot) || 0);
    if (!level || loot <= 0) return null;
    const all = readLoot();
    const before = all[level] ? all[level].loot : null;
    all[level] = { loot, at: Date.now(), count: ((all[level] && all[level].count) || 0) + 1 };
    try {
      localStorage.setItem(LOOT_KEY, JSON.stringify(all));
    } catch (e) {}
    return before;
  };
  // Köy kurulmadan önce o seviyenin beklenen kaynağı: { loot, src: 'oyunda görüldü' | 'tablodan' }.
  IB.expectedLoot = (level) => {
    const x = IB.learnedLoot(level);
    return x ? { loot: x.loot, src: 'oyunda görüldü' } : { loot: IB.villageLoot(level), src: 'tablodan; bu seviye henüz oyunda görülmedi' };
  };

  // Varsayılan tablo, 1-19: kullanıcının seviye tablosu (seviye, buhar devi, havan topu). 10. seviyeden itibaren sur için
  // 12 havan topu (eskiden mancınıktı). Oyunun savaş raporlarına göre bu seviyelerde buhar devi neredeyse hiç ölmüyor;
  // kayıp boş başlar, saldırı yapılınca oyundan ölçülen değer yazılır.
  const STEAM_GIANT = '308';
  const SWORDSMAN = '302';
  const CARABINEER = '304'; // Sülfür tüfekçi
  const DOCTOR = '311';
  const COOK = '310';
  const DEFAULT_ROWS = [
    [1, 2, 0], [2, 3, 0], [3, 6, 0], [4, 9, 0], [5, 33, 0], [6, 43, 0], [7, 54, 0], [8, 72, 0], [9, 72, 0],
    [10, 72, 12], [11, 90, 12], [12, 90, 12], [13, 90, 12], [14, 102, 12], [15, 115, 12],
    [16, 164, 12], [17, 167, 12], [18, 187, 12], [19, 194, 12],
  ];
  const INITIAL_MAX = 19; // eski seviye tablosundan alınan son seviye

  // 20-29: oyunun kendi savaş raporlarından (2026-12-02 … 12-06, kullanıcının elle yaptığı saldırılar) aynen alındı.
  // Köyün seviyesi rapordaki barbar ordusundan çıkarıldı (her seviyede +25 piyade, +2 koçbaşı; 20. seviyede baltacı
  // başlıyor). Gönderilen = rapordaki kalan + ölen. Kayıp = raporda ölen. 29. seviyenin raporu savaş sürerken
  // okunduğu için kaybı kesin değil: boş bırakılır, bot o seviyeye ilk saldırısında ölçüp yazar (kullanıcı isteği:
  // sadece doğruluğu bilinen kayıp yazılır, gerisi beklenir).
  // [seviye, buhar devi, kılıç ustası, sülfür tüfekçi, havan topu, hekim, aşçı, ölen buhar devi]
  const REPORT_ROWS = [
    [20, 257, 172, 113, 12, 25, 16, 0],
    [21, 257, 172, 113, 12, 25, 16, 0],
    [22, 257, 172, 113, 12, 25, 16, 3],
    [23, 254, 172, 113, 12, 25, 16, 4],
    [24, 250, 172, 113, 24, 25, 16, 5],
    [25, 345, 272, 143, 24, 25, 16, 3],
    [26, 342, 272, 143, 24, 25, 16, 3],
    [27, 439, 60, 120, 24, 25, 16, 4],
    [28, 400, 60, 70, 24, 24, 16, 6],
    [29, 500, 60, 140, 24, 30, 30, 0],
  ];
  // Savaş raporundan gelen seviyeler: kaybı (0 da olsa) biliniyor, örssüz (kullanıcının elle yaptığı saldırılar).
  IB.REPORT_LEVELS = new Set(REPORT_ROWS.map((r) => r[0]));
  const reportRows = () =>
    REPORT_ROWS.map(([level, sg, sw, ca, mo, doc, cook, lost]) => ({
      level,
      units: { [STEAM_GIANT]: sg, [SWORDSMAN]: sw, [CARABINEER]: ca, [MORTAR]: mo, [DOCTOR]: doc, [COOK]: cook },
      losses: lost ? { [STEAM_GIANT]: lost } : {},
    }));

  IB.defaultTable = () => [
    ...DEFAULT_ROWS.map(([level, giants, mortars]) => {
      const units = { [STEAM_GIANT]: giants };
      if (mortars) units[MORTAR] = mortars;
      return { level, units, losses: {} };
    }),
    ...reportRows(),
  ];

  const int = (v) => Math.max(0, Math.floor(Number(v) || 0));

  const cleanUnits = (u) => {
    const units = {};
    for (const [id, n] of Object.entries(u || {})) if (int(n) > 0) units[String(id)] = int(n);
    return units;
  };

  // Bozuk/eksik satırlar temizlenir; aynı seviyeden ikincisi atılır (seviye sınırı yok, kullanıcı isteği). Kayıp sadece satırda
  // olan birimler için tutulur. Sonuç seviyeye göre sıralıdır.
  function normalize(rows) {
    const seen = new Set();
    const out = [];
    for (const r of Array.isArray(rows) ? rows : []) {
      const level = int(r && r.level);
      if (!level || seen.has(level)) continue;
      seen.add(level);
      const units = cleanUnits(r.units);
      const only = (l) => {
        const o = {};
        for (const [id, n] of Object.entries(cleanUnits(l))) if (units[id] && !IB.SIEGE_UNITS.has(id)) o[id] = Math.min(n, units[id]);
        return o;
      };
      out.push({ level, units, losses: only(r.losses), lossesForge: only(r.lossesForge) });
    }
    return out.sort((a, b) => a.level - b.level);
  }

  // İlk kurulum (2026-12-06, aralık tablosundan seviye seviye tabloya dönüş): eski seviye seviye tablo kayıtlıysa
  // (kullanıcının kendi değerleri) onun 1-19. seviyeleri, yoksa varsayılan tablo alınır. Mancınık havan topuna çevrilir,
  // eski tek sayılı kayıp hoplit kaybı olur. Aralık tablosu (ikabot.barbar.tiers.v1) artık kullanılmaz, silinmez.
  try {
    if (localStorage.getItem(KEY) === null) {
      let rows = IB.defaultTable();
      const old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null');
      if (Array.isArray(old)) {
        const conv = old
          .filter((r) => r && int(r.level) >= 1 && int(r.level) <= INITIAL_MAX)
          .map((r) => {
            const units = cleanUnits(r.units);
            if (units[CATAPULT]) {
              units[MORTAR] = (units[MORTAR] || 0) + units[CATAPULT];
              delete units[CATAPULT];
            }
            const losses =
              r.losses && typeof r.losses === 'object'
                ? cleanUnits(r.losses)
                : int(r.losses) && units[HOPLITE]
                  ? { [HOPLITE]: int(r.losses) }
                  : {};
            return { level: int(r.level), units, losses };
          })
          .filter((r) => Object.keys(r.units).length);
        // Eski tabloda eksik seviye varsa varsayılandan tamamlanır.
        if (conv.length) rows = normalize([...conv, ...rows]);
      }
      localStorage.setItem(KEY, JSON.stringify(normalize(rows)));
    }
  } catch (e) {}

  // Tek seferlik (2026-12-06): 29. seviyenin kaybı (3 buhar devi) savaş sürerken okunmuştu, kesin değil: bot o seviyeyi
  // henüz ölçmediyse boşaltılır; ilk saldırıda ölçülüp yazılır.
  const MIG_L29_KEY = 'ikabot.barbar.levels.mig.l29';
  try {
    const raw = localStorage.getItem(KEY);
    if (raw && !localStorage.getItem(MIG_L29_KEY)) {
      const log = JSON.parse(localStorage.getItem('ikabot.barbar.losses.v1') || '[]');
      const measured = Array.isArray(log) && log.some((x) => x && Number(x.level) === 29);
      const rows = normalize(JSON.parse(raw));
      const r = rows.find((x) => x.level === 29);
      if (!measured && r && JSON.stringify(r.losses) === JSON.stringify({ [STEAM_GIANT]: 3 })) {
        r.losses = {};
        localStorage.setItem(KEY, JSON.stringify(rows));
      }
    }
    localStorage.setItem(MIG_L29_KEY, '1');
  } catch (e) {}

  // Tek seferlik (2026-12-06): kayıtlı tabloya 20-29. seviyeler savaş raporlarındaki gibi yazılır (kullanıcı isteği:
  // raporlardan aynen). Tabloda bu seviyeler zaten varsa üzerine yazılır; 1-19'a dokunulmaz.
  const MIG_REPORTS_KEY = 'ikabot.barbar.levels.mig.reports';
  try {
    const raw = localStorage.getItem(KEY);
    if (raw && !localStorage.getItem(MIG_REPORTS_KEY)) {
      const levels = new Set(REPORT_ROWS.map((r) => r[0]));
      const rows = normalize(JSON.parse(raw)).filter((r) => !levels.has(r.level));
      localStorage.setItem(KEY, JSON.stringify(normalize([...rows, ...reportRows()])));
    }
    localStorage.setItem(MIG_REPORTS_KEY, '1');
  } catch (e) {}

  // Kaldırılan "Ek seferler" bölümünün kaydı (köyde kalan mal artık hep şahmerdan taktiğiyle alınır).
  try {
    localStorage.removeItem('ikabot.barbar.follow.v1');
  } catch (e) {}

  IB.getTable = () => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return normalize(JSON.parse(raw));
    } catch (e) {}
    return normalize(IB.defaultTable());
  };

  const LOSS_KEY = 'ikabot.barbar.losses.v1';

  const tableListeners = new Set();
  IB.onTableChange = (fn) => tableListeners.add(fn);
  const emitTable = () => tableListeners.forEach((fn) => { try { fn(); } catch (e) {} });
  window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === LOSS_KEY) emitTable(); });

  IB.saveTable = (rows) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(normalize(rows)));
    } catch (e) {}
    emitTable();
  };

  IB.resetTable = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(IB.defaultTable()));
    } catch (e) {}
    emitTable();
  };

  // Tablodaki askeri tanımlı en yüksek seviye (hiç yoksa 0). Rotasyon sadece tabloda askeri tanımlı seviyelere saldırır
  // (kullanıcı isteği); arada eksik seviye varsa köy o seviyedeyken bekler (bkz. IB.missingLevels, rotation.js).
  IB.maxTableLevel = () => IB.getTable().reduce((m, r) => (Object.keys(r.units).length ? Math.max(m, r.level) : m), 0);
  // 1..son seviye arasında tabloda olmayan (ya da askersiz) seviyeler.
  IB.missingLevels = () => {
    const max = IB.maxTableLevel();
    const out = [];
    for (let L = 1; L <= max; L++) if (!IB.planForLevel(L)) out.push(L);
    return out;
  };

  // expectedLosses: { birim: sayı } — o seviyede ölmesi beklenen askerler (asker havuzu bunları fazladan basar).
  // expectedLoot: köyün o seviyede yağmalanabilir kaynağı (wiki tablosu; erken gönderimde ganimet gemisi bundan hesaplanır).
  // forge: örs (Hephaistos mucizesi) etkinken: o seviyenin örslü kaybı kullanılır (hiç ölçülmediyse örssüz kayıp).
  // Örs yokken örssüz kayıp (hiç ölçülmediyse örslü). Kayıplar iki ayrı sütunda tutulur (losses / lossesForge).
  IB.planForLevel = (level, forge = false) => {
    const row = IB.getTable().find((r) => r.level === level);
    if (!row || !Object.keys(row.units).length) return null;
    const [first, second] = forge ? [row.lossesForge, row.losses] : [row.losses, row.lossesForge];
    const losses = IB.measuredLosses(level, forge) || Object.keys(first).length ? first : second; // (ölçüm || dolu) ? first : second
    return { level, units: { ...row.units }, expectedLosses: { ...losses }, expectedLoot: IB.expectedLoot(level).loot, lootSrc: IB.expectedLoot(level).src };
  };

  // ---------- Ölçülen kayıplar ----------
  // Her ana saldırının askerleri dönerken (savaştan sonra) sağ kalanlar oyundan okunur, ölenler burada saklanır
  // (bkz. rotation.js measureMainLoss). O seviyenin satırındaki "kayıp" otomatik doldurulur: bot o seviyeye her
  // saldırdığında ölçülen kayıp doğrudan o seviyenin kaybı olur (kullanıcı isteği: ortalama/en büyük yok, son ölçüm).
  // Kayıp elle girilmez (kullanıcı isteği). Örslü (Hephaistos mucizesi etkin) ve örssüz savaşlar ayrı ayrı yazılır
  // (forge: true/false; bu özellikten önceki bütün kayıtlar örssüzdür, alanı yoktur). Örs savaşın ortasında başlayıp
  // bittiyse ölçüm geçersizdir, hiçbir yere yazılmaz (bkz. rotation.js forgeVerdict).
  // Hiç ölçülmemiş birimin (sonradan eklenen) eski değeri korunur.
  const LOSS_KEEP = 200;
  const isForgeSample = (x) => x.forge === true;
  IB.getLossLog = () => {
    try {
      const v = JSON.parse(localStorage.getItem(LOSS_KEY) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) {
      return [];
    }
  };

  // Seviyenin ölçülmüş kaybı (son ölçüm): { losses: { birim: sayı }, count: o seviyenin ölçüm sayısı, at } ya da
  // hiç ölçüm yoksa null.
  IB.measuredLosses = (level, forge = false) => {
    const samples = IB.getLossLog().filter((x) => x && Number(x.level) === level && isForgeSample(x) === !!forge);
    const s = samples[samples.length - 1];
    if (!s) return null;
    const losses = {};
    for (const id of Object.keys(s.sent || {})) losses[id] = IB.SIEGE_UNITS.has(id) ? 0 : int((s.lost || {})[id]);
    return { losses, count: samples.length, at: s.at };
  };

  // Ölçümü tablonun o seviyesine yazar. Dönüş: { level, before, after, count } ya da seviye tabloda yoksa null.
  IB.applyMeasuredLosses = (level, forge = false) => {
    const m = IB.measuredLosses(level, forge);
    const rows = IB.getTable();
    const row = rows.find((r) => r.level === level);
    if (!m || !row) return null;
    const field = forge ? 'lossesForge' : 'losses';
    const before = { ...row[field] };
    const after = {};
    for (const [id, n] of Object.entries(row.units)) {
      const v = id in m.losses ? Math.min(m.losses[id], n) : before[id] || 0;
      if (v > 0) after[id] = v;
    }
    row[field] = after;
    IB.saveTable(rows);
    return { level, before, after, count: m.count, forge: !!forge };
  };

  // Bir saldırının ölçülen kaybını saklar ve tablonun o seviyesini (örslü ya da örssüz sütun) günceller.
  IB.recordLoss = ({ level, sent, lost, forge }) => {
    const list = IB.getLossLog();
    list.push({ at: Date.now(), level, sent: cleanUnits(sent), lost: IB.withoutSiege(cleanUnits(lost)), forge: !!forge });
    try {
      localStorage.setItem(LOSS_KEY, JSON.stringify(list.slice(-LOSS_KEEP)));
    } catch (e) {}
    return IB.applyMeasuredLosses(level, forge);
  };

  // ---------- Saldırı süreleri (örs planı için veri) ----------
  // Her ana saldırı için zaman çizelgesi saklanır (bkz. rotation.js): gönderim, limanda yükleme, yolculuk, varış,
  // savaşın bitişi (askerler dönüş yoluna çıktığı an), eve dönüş, köyün yeniden kurulacağı an ve bir sonraki seviyenin
  // varışı. Bir seviyenin "tur süresi" = o seviyenin varışından aynı rotasyonda bir sonraki seviyenin varışına kadar
  // geçen süre (savaş, dönüş, köyün toparlanması, şahmerdan taktiği, bekleme hepsi içinde). Örs planı bununla hesaplanır
  // (bkz. IB.forgePlan) ve mucizeler rotasyonun son turlarına göre basılır (bkz. rotation.js Manager.wonderTick).
  const TIME_KEY = 'ikabot.barbar.times.v1';
  const TIME_KEEP = 300;
  const CYCLE_MAX = 3 * 86400; // bundan uzun ara (rotasyon durmuş, sömürge yeniden kurulmuş) tur süresi sayılmaz
  IB.getTimeLog = () => {
    try {
      const v = JSON.parse(localStorage.getItem(TIME_KEY) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) {
      return [];
    }
  };
  const saveTimes = (list) => {
    try {
      localStorage.setItem(TIME_KEY, JSON.stringify(list.slice(-TIME_KEEP)));
    } catch (e) {}
  };

  // Yeni ana saldırı (gönderim anında). rec: { rot, level, sentAt, loadSec, journey, arriveAt, forgeAtSend }.
  // Aynı rotasyonun bir önceki seviyesinin kaydına bu varış "sonraki varış" olarak yazılır (tur süresi). Döner: kayıt id'si.
  IB.recordAttackTime = (rec) => {
    const list = IB.getTimeLog();
    const id = `${rec.rot}:${rec.sentAt}`;
    const prev = [...list].reverse().find((x) => x.rot === rec.rot);
    if (prev && prev.level === rec.level - 1 && prev.arriveAt && rec.arriveAt) {
      const cycle = rec.arriveAt - prev.arriveAt;
      if (cycle > 0 && cycle < CYCLE_MAX) Object.assign(prev, { nextArriveAt: rec.arriveAt, cycleSec: Math.round(cycle) });
    }
    list.push({ id, ...rec });
    saveTimes(list);
    return id;
  };
  IB.patchAttackTime = (id, patch) => {
    const list = IB.getTimeLog();
    const x = list.find((r) => r.id === id);
    if (!x) return;
    Object.assign(x, patch);
    saveTimes(list);
  };

  // Seviyenin ölçülen süreleri (son 3 ölçümün ortalaması, sn): cycle = tur süresi, battle = savaş, load = yükleme,
  // journey = yolculuk, rebuild = savaşın bitişinden köyün yeniden kurulmasına. Ölçüm yoksa null.
  IB.levelTimes = (level) => {
    const xs = IB.getTimeLog().filter((x) => x && x.level === level);
    if (!xs.length) return null;
    const avg = (k) => {
      const v = xs.map((x) => x[k]).filter((n) => Number.isFinite(n) && n > 0).slice(-3);
      return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
    };
    return {
      count: xs.length,
      cycle: avg('cycleSec'),
      battle: avg('battleSec'),
      load: avg('loadSec'),
      journey: avg('journey'),
      rebuild: avg('rebuildSec'),
    };
  };

  // Örs planı (sadece hesap): bütün rotasyonu kesintisiz yapmak kaç sürüyor ve elimizdeki örs süresi (tapınaklı örs
  // şehri başına 1 gün, kullanıcının verdiği değer) tablonun EN SON seviyelerinden geriye doğru kaç seviyeye yetiyor.
  // Tur süresi ölçülmemiş seviye, ölçülen seviyelerin ortalamasıyla tahmin edilir. Döner: { total, forgeSec, from,
  // to, measured, levels } ya da hiç ölçüm yoksa { total: null, ... }.
  IB.FORGE_SEC_PER_CITY = 86400;
  IB.forgePlan = (forgeCities) => {
    const to = IB.maxTableLevel();
    const levels = [];
    for (let L = 1; L <= to; L++) if (IB.planForLevel(L)) levels.push(L);
    const cycles = {};
    for (const L of levels) {
      const t = IB.levelTimes(L);
      if (t && t.cycle) cycles[L] = t.cycle;
    }
    const known = Object.values(cycles);
    const forgeSec = (forgeCities || 0) * IB.FORGE_SEC_PER_CITY;
    if (!known.length) return { total: null, forgeSec, from: null, to, measured: 0, levels: levels.length };
    const fallback = known.reduce((a, b) => a + b, 0) / known.length;
    const est = (L) => cycles[L] || fallback;
    const total = levels.reduce((a, L) => a + est(L), 0);
    let from = null;
    let acc = 0;
    for (let i = levels.length - 1; i >= 0 && acc < forgeSec; i--) {
      acc += est(levels[i]);
      from = levels[i];
    }
    return { total, forgeSec, from: forgeSec ? from : null, to, measured: known.length, levels: levels.length };
  };

  IB.describeUnits = (u) =>
    Object.entries(u)
      .map(([id, n]) => `${n} ${IB.UNIT_NAMES[id] || id}`)
      .join(' + ');
})();
