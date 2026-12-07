// Barbar köyü asker tablosu: her seviye için ayrı satır (seviye, gidecek askerler, birim başına beklenen kayıp).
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
  IB.SIEGE_UNITS = new Set([RAM, CATAPULT, MORTAR]);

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
      const losses = {};
      for (const [id, n] of Object.entries(cleanUnits(r.losses))) if (units[id]) losses[id] = Math.min(n, units[id]);
      out.push({ level, units, losses });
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
    return IB.defaultTable();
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
  IB.planForLevel = (level) => {
    const row = IB.getTable().find((r) => r.level === level);
    if (!row || !Object.keys(row.units).length) return null;
    return { level, units: { ...row.units }, expectedLosses: { ...row.losses }, expectedLoot: IB.villageLoot(level) };
  };

  // ---------- Ölçülen kayıplar ----------
  // Her ana saldırının askerleri dönerken (savaştan sonra) sağ kalanlar oyundan okunur, ölenler burada saklanır
  // (bkz. rotation.js measureMainLoss). O seviyenin satırındaki "kayıp" otomatik doldurulur: bot o seviyeye her
  // saldırdığında ölçülen kayıp doğrudan o seviyenin kaybı olur (kullanıcı isteği: ortalama/en büyük yok, son ölçüm).
  // Hiç ölçülmemiş birimin (sonradan eklenen) elle girilmiş değeri korunur.
  const LOSS_KEEP = 100;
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
  IB.measuredLosses = (level) => {
    const samples = IB.getLossLog().filter((x) => x && Number(x.level) === level);
    const s = samples[samples.length - 1];
    if (!s) return null;
    const losses = {};
    for (const id of Object.keys(s.sent || {})) losses[id] = int((s.lost || {})[id]);
    return { losses, count: samples.length, at: s.at };
  };

  // Ölçümü tablonun o seviyesine yazar. Dönüş: { level, before, after, count } ya da seviye tabloda yoksa null.
  IB.applyMeasuredLosses = (level) => {
    const m = IB.measuredLosses(level);
    const rows = IB.getTable();
    const row = rows.find((r) => r.level === level);
    if (!m || !row) return null;
    const before = { ...row.losses };
    const after = {};
    for (const [id, n] of Object.entries(row.units)) {
      const v = id in m.losses ? Math.min(m.losses[id], n) : before[id] || 0;
      if (v > 0) after[id] = v;
    }
    row.losses = after;
    IB.saveTable(rows);
    return { level, before, after, count: m.count };
  };

  // Bir saldırının ölçülen kaybını saklar ve tablonun o seviyesini günceller.
  IB.recordLoss = ({ level, sent, lost }) => {
    const list = IB.getLossLog();
    list.push({ at: Date.now(), level, sent: cleanUnits(sent), lost: cleanUnits(lost) });
    try {
      localStorage.setItem(LOSS_KEY, JSON.stringify(list.slice(-LOSS_KEEP)));
    } catch (e) {}
    return IB.applyMeasuredLosses(level);
  };

  IB.describeUnits = (u) =>
    Object.entries(u)
      .map(([id, n]) => `${n} ${IB.UNIT_NAMES[id] || id}`)
      .join(' + ');
})();
