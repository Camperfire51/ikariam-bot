// Barbar köyü asker tablosu. Seviye seviye değil, köyün tipine göre aralık aralık tutulur: 1-9, 10-19, 20-29 (30-39 ve üstü şimdilik kapalı)
// (her aralıkta köyün kralı, savaş alanı ve birlik türleri değişir). Bir aralığın bütün seviyelerine aynı askerler gider;
// askerler aralığın son seviyesini rahat kesecek kadar seçilir. Panelden düzenlenir ve localStorage'da tutulur.
(() => {
  const IB = (window.IkaBot = window.IkaBot || {});

  const KEY = 'ikabot.barbar.tiers.v1';
  const OLD_KEY = 'ikabot.barbar.table.v1'; // eski seviye seviye tablo (sadece ilk geçişte okunur, silinmez)

  const HOPLITE = '303';
  const RAM = '307'; // Şahmerdan / Koçbaşı
  const CATAPULT = '306'; // Mancınık
  const MORTAR = '305'; // Havan topu
  const STEAM_GIANT = '308';
  const SWORDSMAN = '302';
  const CARABINEER = '304'; // Sülfür tüfekçi
  const COOK = '310';
  const DOCTOR = '311';

  const SPEARMAN = '315'; // Mızrakçı (sömürgeden kaynak şehre yollanır)

  IB.HOPLITE = HOPLITE;
  IB.CATAPULT = CATAPULT;
  IB.SPEARMAN = SPEARMAN;
  // Kuşatma birimleri barbar savaşında ölmez (39. seviyeye kadar barbarların uzak menzilli/topçu birimi yok);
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

  // ---------- Aralıklar ----------
  // Aralık başlangıçları sabittir. Şimdilik en fazla 20-29 (kullanıcı isteği: 30-39 ve üstü kapalı).
  IB.TIER_STARTS = [1, 10, 20];
  IB.tierEnd = (from) => (from === 1 ? 9 : from >= 50 ? 50 : from + 9);
  IB.tierStartOf = (level) => [...IB.TIER_STARTS].reverse().find((s) => level >= s) || 1;
  IB.tierLabel = (from) => (from === IB.tierEnd(from) ? `${from}` : `${from}-${IB.tierEnd(from)}`);

  // Köyde yağmalanabilecek kaynak (altın hariç), seviye 1-39 (Ikariam wiki, Barbarian Kings). Erken gönderimde köy henüz
  // kurulmadığı için kaynağı oyunda görünmez; ganimet gemisi bu tablodan otomatik hesaplanır (bkz. rotation.js shipPlan).
  const VILLAGE_LOOT = [
    500, 575, 725, 950, 1250, 1625, 1995, 2500, 3100, // 1-9
    3880, 4840, 5980, 7300, 8800, 10480, 12340, 14380, 16600, 19000, // 10-19
    21801, 25000, 28600, 32778, 37000, 41801, 47000, 52600, 58600, 65000, // 20-29
    72300, 80203, 89600, 99600, 110500, 122300, 135000, 148600, 163100, 178500, // 30-39
  ];
  IB.villageLoot = (level) => VILLAGE_LOOT[level - 1] || 0;

  // Varsayılan tablo: aralık başı, askerler, beklenen kayıp (birim başına).
  // 1-9: eski tablonun 9. seviyesi. 10-19 ve 20-29: kullanıcının verdiği düzen (ön saf buhar devi, yan saf kılıç ustası,
  // uzak menzil sülfür tüfekçi, hekim ve aşçı) + sur için havan topu (küçük savaş alanının topçu yeri 12; mancınık artık
  // kullanılmıyor). Kayıplar bilinmiyor (0); panelden girilir.
  const DEFAULT_TIERS = [
    { from: 1, units: { [HOPLITE]: 72 }, losses: {} },
    {
      from: 10,
      units: { [STEAM_GIANT]: 160, [SWORDSMAN]: 60, [CARABINEER]: 35, [MORTAR]: 12, [DOCTOR]: 12, [COOK]: 12 },
      losses: {},
    },
    {
      from: 20,
      units: { [STEAM_GIANT]: 400, [SWORDSMAN]: 60, [CARABINEER]: 70, [MORTAR]: 12, [DOCTOR]: 24, [COOK]: 24 },
      losses: {},
    },
  ];

  IB.defaultTable = () => JSON.parse(JSON.stringify(DEFAULT_TIERS));

  const int = (v) => Math.max(0, Math.floor(Number(v) || 0));

  const cleanUnits = (u) => {
    const units = {};
    for (const [id, n] of Object.entries(u || {})) if (int(n) > 0) units[String(id)] = int(n);
    return units;
  };

  // Bozuk/eksik satırlar temizlenir; geçersiz ya da tekrar eden aralık atılır. Kayıp sadece aralıkta olan birimler için tutulur.
  function normalize(rows) {
    const seen = new Set();
    const out = [];
    for (const r of Array.isArray(rows) ? rows : []) {
      const from = int(r && r.from);
      if (!IB.TIER_STARTS.includes(from) || seen.has(from)) continue;
      seen.add(from);
      const units = cleanUnits(r.units);
      const losses = {};
      for (const [id, n] of Object.entries(cleanUnits(r.losses))) if (units[id]) losses[id] = n;
      out.push({ from, units, losses });
    }
    return out.sort((a, b) => a.from - b.from);
  }

  // Tek seferlik geçiş: eski seviye seviye tablo varsa 1-9 aralığı onun 9. seviyesinden alınır (eski kayıp hoplit
  // sayısıydı); 10-19 ve 20-29 varsayılandır.
  try {
    if (localStorage.getItem(KEY) === null) {
      const old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null');
      const tiers = IB.defaultTable();
      if (Array.isArray(old)) {
        const r = old.find((x) => x && int(x.level) === 9);
        if (r && Object.keys(cleanUnits(r.units)).length) {
          const t = tiers[0];
          t.units = cleanUnits(r.units);
          t.losses = int(r.losses) && t.units[HOPLITE] ? { [HOPLITE]: int(r.losses) } : {};
        }
        localStorage.setItem(KEY, JSON.stringify(normalize(tiers)));
      }
    }
  } catch (e) {}

  // Tek seferlik (2026-12-05): kayıtlı aralık tablosunda 10-19 ve 20-29 askerleri yeni düzenle değiştirilir,
  // 30-39 ve üstü silinir (normalize zaten atar).
  const MIG2_KEY = 'ikabot.barbar.tiers.mig2';
  try {
    const raw = localStorage.getItem(KEY);
    if (raw && !localStorage.getItem(MIG2_KEY)) {
      const rows = normalize(JSON.parse(raw));
      for (const d of DEFAULT_TIERS.filter((x) => x.from !== 1)) {
        const r = rows.find((x) => x.from === d.from);
        if (r) Object.assign(r, { units: { ...d.units }, losses: { ...d.losses } });
        else rows.push(JSON.parse(JSON.stringify(d)));
      }
      localStorage.setItem(KEY, JSON.stringify(normalize(rows)));
    }
    localStorage.setItem(MIG2_KEY, '1');
  } catch (e) {}

  // Tek seferlik (2026-12-05): mancınık artık kullanılmıyor, yerine havan topu. Kayıtlı tabloda mancınık havan topuna
  // çevrilir; 10-19 ve 20-29 aralıklarında havan topu yoksa 12 eklenir. (Elle eklenen ganimet alanı artık yok.)
  const MIG3_KEY = 'ikabot.barbar.tiers.mig3';
  try {
    const raw = localStorage.getItem(KEY);
    if (raw && !localStorage.getItem(MIG3_KEY)) {
      const rows = normalize(JSON.parse(raw));
      for (const r of rows) {
        if (r.units[CATAPULT]) {
          r.units[MORTAR] = (r.units[MORTAR] || 0) + r.units[CATAPULT];
          delete r.units[CATAPULT];
          delete r.losses[CATAPULT];
        }
        if (r.from !== 1 && !r.units[MORTAR]) r.units[MORTAR] = 12;
      }
      localStorage.setItem(KEY, JSON.stringify(normalize(rows)));
    }
    localStorage.setItem(MIG3_KEY, '1');
  } catch (e) {}

  IB.getTable = () => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return normalize(JSON.parse(raw));
    } catch (e) {}
    return IB.defaultTable();
  };

  const tableListeners = new Set();
  IB.onTableChange = (fn) => tableListeners.add(fn);
  const emitTable = () => tableListeners.forEach((fn) => { try { fn(); } catch (e) {} });
  window.addEventListener('storage', (e) => { if (e.key === KEY) emitTable(); });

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

  // Kaldırılan "Ek seferler" bölümünün kaydı (köyde kalan mal artık hep şahmerdan taktiğiyle alınır).
  try {
    localStorage.removeItem('ikabot.barbar.follow.v1');
  } catch (e) {}

  const tierFor = (level) => IB.getTable().find((r) => level >= r.from && level <= IB.tierEnd(r.from));

  // Rotasyonun kullanabileceği en yüksek seviye: 1-9'dan başlayıp arada boşluk olmadan askeri tanımlı son aralığın sonu.
  IB.maxTableLevel = () => {
    const filled = new Set(IB.getTable().filter((r) => Object.keys(r.units).length).map((r) => r.from));
    let n = 0;
    for (const s of IB.TIER_STARTS) {
      if (!filled.has(s)) break;
      n = IB.tierEnd(s);
    }
    return n;
  };

  // expectedLosses: { birim: sayı } — o seviyede ölmesi beklenen askerler (asker havuzu bunları fazladan basar).
  // expectedLoot: köyün o seviyede yağmalanabilir kaynağı (wiki tablosu; erken gönderimde ganimet gemisi bundan hesaplanır).
  IB.planForLevel = (level) => {
    const row = tierFor(level);
    if (!row || !Object.keys(row.units).length) return null;
    return { level, tier: row.from, units: { ...row.units }, expectedLosses: { ...row.losses }, expectedLoot: IB.villageLoot(level) };
  };

  // ---------- Ölçülen kayıplar ----------
  // Her ana saldırının askerleri dönerken (savaştan sonra) sağ kalanlar oyundan okunur, ölenler burada saklanır
  // (bkz. rotation.js measureMainLoss). Tablodaki "kayıp" otomatik doldurulur: aralığın son LOSS_SAMPLES ölçümünde o
  // birimden ölenlerin en büyüğü (aralığa hep aynı askerler gider, üst seviyeler daha çok kayıp verir; eksik basmaktansa
  // biraz fazla). Hiç ölçülmemiş birimin (sonradan eklenen) elle girilmiş değeri korunur.
  const LOSS_KEY = 'ikabot.barbar.losses.v1';
  const LOSS_KEEP = 60;
  const LOSS_SAMPLES = 5;
  IB.LOSS_SAMPLES = LOSS_SAMPLES;
  IB.getLossLog = () => {
    try {
      const v = JSON.parse(localStorage.getItem(LOSS_KEY) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) {
      return [];
    }
  };

  // Aralığın ölçülmüş kaybı: { losses: { birim: sayı }, count: ölçüm sayısı } ya da hiç ölçüm yoksa null.
  IB.measuredLosses = (from) => {
    const samples = IB.getLossLog().filter((x) => x && x.tier === from).slice(-LOSS_SAMPLES);
    if (!samples.length) return null;
    const losses = {};
    for (const s of samples) for (const id of Object.keys(s.sent || {})) losses[id] = Math.max(losses[id] || 0, int((s.lost || {})[id]));
    return { losses, count: samples.length };
  };

  // Ölçümü tablonun o aralığına yazar. Dönüş: { from, before, after, count } ya da aralık tabloda yoksa null.
  IB.applyMeasuredLosses = (from) => {
    const m = IB.measuredLosses(from);
    const rows = IB.getTable();
    const row = rows.find((r) => r.from === from);
    if (!m || !row) return null;
    const before = { ...row.losses };
    const after = {};
    for (const [id, n] of Object.entries(row.units)) {
      const v = id in m.losses ? Math.min(m.losses[id], n) : before[id] || 0;
      if (v > 0) after[id] = v;
    }
    row.losses = after;
    IB.saveTable(rows);
    return { from, before, after, count: m.count };
  };

  // Bir saldırının ölçülen kaybını saklar ve tabloyu günceller.
  IB.recordLoss = ({ level, sent, lost }) => {
    const tier = IB.tierStartOf(level);
    const list = IB.getLossLog();
    list.push({ at: Date.now(), level, tier, sent: cleanUnits(sent), lost: cleanUnits(lost) });
    try {
      localStorage.setItem(LOSS_KEY, JSON.stringify(list.slice(-LOSS_KEEP)));
    } catch (e) {}
    return IB.applyMeasuredLosses(tier);
  };

  IB.describeUnits = (u) =>
    Object.entries(u)
      .map(([id, n]) => `${n} ${IB.UNIT_NAMES[id] || id}`)
      .join(' + ');
})();
