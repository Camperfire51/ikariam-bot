// Barbar köyü asker tablosu. Seviye seviye değil, köyün tipine göre aralık aralık tutulur: 1-9, 10-19, 20-29, 30-39 …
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
  // Aralık başlangıçları sabittir; 50. seviye (son) tek başına bir aralıktır.
  IB.TIER_STARTS = [1, 10, 20, 30, 40, 50];
  IB.tierEnd = (from) => (from === 1 ? 9 : from >= 50 ? 50 : from + 9);
  IB.tierStartOf = (level) => [...IB.TIER_STARTS].reverse().find((s) => level >= s) || 1;
  IB.tierLabel = (from) => (from === IB.tierEnd(from) ? `${from}` : `${from}-${IB.tierEnd(from)}`);

  // Köyde yağmalanabilecek kaynak (altın hariç), seviye 1-39 (Ikariam wiki, Barbarian Kings). Ganimet gemisi aralığın
  // son seviyesi için girilir; aralığın alt seviyelerinde bu orana göre küçültülür.
  const VILLAGE_LOOT = [
    500, 575, 725, 950, 1250, 1625, 1995, 2500, 3100, // 1-9
    3880, 4840, 5980, 7300, 8800, 10480, 12340, 14380, 16600, 19000, // 10-19
    21801, 25000, 28600, 32778, 37000, 41801, 47000, 52600, 58600, 65000, // 20-29
    72300, 80203, 89600, 99600, 110500, 122300, 135000, 148600, 163100, 178500, // 30-39
  ];
  const lootAt = (level) => VILLAGE_LOOT[level - 1] || 0;
  function lootShipsFor(row, level) {
    const end = lootAt(IB.tierEnd(row.from));
    const here = lootAt(level);
    if (!end || !here || level >= IB.tierEnd(row.from)) return row.lootShips;
    return Math.max(1, Math.ceil((row.lootShips * here) / end));
  }

  // Varsayılan tablo: aralık başı, askerler, beklenen kayıp (birim başına), ganimet gemisi (aralığın son seviyesi için).
  // 1-9 ve 10-19: eski tablonun 9. ve 19. seviyesi. 20-29 ve 30-39: wiki verisinden hesap (bkz. README, Seviye tablosu):
  //  - Ön saf tamamen buhar devi (küçük savaş alanı 5 yuva x 10 = 50, orta 7 x 10 = 70) + ölenlerin yerine yedek.
  //  - Kılıç ustası yan safları doldurur; 30-39'da karşının yan safı (bıçakçı, 39'da 300) x 2 = 600.
  //  - Sülfür tüfekçinin 3 atımlık cephanesi var; yedektekiler cepheneyi paylaşır. Alan dolu (35 / 49) x tahmini tur / 3.
  //  - Sur 10-28: havan topu (alanı doldurur: 12 / 18). Hekim ve aşçı 32'şer.
  const DEFAULT_TIERS = [
    { from: 1, units: { [HOPLITE]: 72 }, losses: {}, lootShips: 7 },
    { from: 10, units: { [HOPLITE]: 194, [CATAPULT]: 12 }, losses: { [HOPLITE]: 48 }, lootShips: 38 },
    {
      from: 20,
      units: { [STEAM_GIANT]: 70, [SWORDSMAN]: 60, [CARABINEER]: 70, [MORTAR]: 12, [DOCTOR]: 32, [COOK]: 32 },
      losses: { [STEAM_GIANT]: 10 },
      lootShips: 130,
    },
    {
      from: 30,
      units: { [STEAM_GIANT]: 100, [SWORDSMAN]: 600, [CARABINEER]: 147, [MORTAR]: 18, [DOCTOR]: 32, [COOK]: 32 },
      losses: { [STEAM_GIANT]: 20, [SWORDSMAN]: 60 },
      lootShips: 357,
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
      out.push({ from, units, losses, lootShips: int(r.lootShips) });
    }
    return out.sort((a, b) => a.from - b.from);
  }

  // Tek seferlik geçiş: eski seviye seviye tablo varsa 1-9 aralığı onun 9. seviyesinden, 10-19 aralığı 19. seviyesinden
  // alınır (eski kayıp hoplit sayısıydı). 20-29 ve 30-39 varsayılandır.
  try {
    if (localStorage.getItem(KEY) === null) {
      const old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null');
      const tiers = IB.defaultTable();
      if (Array.isArray(old)) {
        for (const [from, level] of [[1, 9], [10, 19]]) {
          const r = old.find((x) => x && int(x.level) === level);
          if (!r || !Object.keys(cleanUnits(r.units)).length) continue;
          const t = tiers.find((x) => x.from === from);
          t.units = cleanUnits(r.units);
          t.losses = int(r.losses) && t.units[HOPLITE] ? { [HOPLITE]: int(r.losses) } : {};
          if (r.lootShips !== undefined && r.lootShips !== null) t.lootShips = int(r.lootShips);
        }
        localStorage.setItem(KEY, JSON.stringify(normalize(tiers)));
      }
    }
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
  window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === FOLLOW_KEY) emitTable(); });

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

  // Ek sefer askerleri: ana saldırının gemisi yetmediyse köy yıkıkken kalan kaynağı almaya giden 2., 3. … seferlerde
  // tam olarak bu askerler gider (gemi sayısı kalan kaynağa göre hesaplanır). Boşsa ek sefer yapılmaz.
  const FOLLOW_KEY = 'ikabot.barbar.follow.v1';
  const FOLLOW_DEFAULT = { [HOPLITE]: 1 };
  IB.getFollowUnits = () => {
    try {
      const raw = localStorage.getItem(FOLLOW_KEY);
      if (raw !== null) return cleanUnits(JSON.parse(raw));
    } catch (e) {}
    return { ...FOLLOW_DEFAULT };
  };
  IB.saveFollowUnits = (units) => {
    try {
      localStorage.setItem(FOLLOW_KEY, JSON.stringify(cleanUnits(units)));
    } catch (e) {}
    emitTable();
  };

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
  IB.planForLevel = (level) => {
    const row = tierFor(level);
    if (!row || !Object.keys(row.units).length) return null;
    return { level, tier: row.from, units: { ...row.units }, expectedLosses: { ...row.losses }, lootShips: lootShipsFor(row, level) };
  };

  IB.describeUnits = (u) =>
    Object.entries(u)
      .map(([id, n]) => `${n} ${IB.UNIT_NAMES[id] || id}`)
      .join(' + ');
})();
