// Bot menüsü: sol altta duran tek çubuk. Tıklayınca bütün bot panelleri birlikte gizlenir ya da gösterilir; paneller
// açıkken çubuğun üstüne dizilir. Kapalıyken de her botun durum rengi (bkz. src/live.js) çubukta görünür.
// Seçim (açık/kapalı) sayfa yenilense de korunur. Botlar gizliyken de çalışmaya devam eder.
// Çubuktaki "Tümü" tiki bütün botları tek seferde duraklatır / eski hallerine döndürür.
(() => {
  const IB = window.IkaBot;
  if (!window.ikariam || !ikariam.model || window.top !== window) return;

  const KEY = 'ikabot.dock';
  const GAP = 6;
  // Çubuğa konan botlar: panel kutusu id'si → kısa ad (modülü kaldırılmış bot listelenmez).
  const BOTS = [
    ['ikabot-host', 'Barbar'],
    ['ikabot-build-host', 'İnşaat'],
    ['ikabot-research-host', 'Araştırma'],
    ['ikabot-deney-host', 'Deney'],
    ['ikabot-ticaret-host', 'Ticaret'],
    ['ikabot-uzum-host', 'Üzüm'],
  ];

  // Paneller gizliyken sayfaya yer açılır; güncelleme uyarısı ve çubuğun kendisi gizlenmez.
  const style = document.createElement('style');
  style.textContent = 'html[data-ikabot-dock="closed"] [id^="ikabot-"]:not(#ikabot-dock):not(#ikabot-update) { display:none !important; }';
  document.head.appendChild(style);

  const host = document.createElement('div');
  host.id = 'ikabot-dock';
  host.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483000;';
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      :host { all: initial; color-scheme: light only; }
      * { box-sizing: border-box; }
      .bar { font: 12px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color:#1d1d1d; background:#ffffff;
        border:1px solid #a58552; border-radius:8px; box-shadow:0 4px 18px rgba(0,0,0,.35); padding:5px 10px;
        display:flex; flex-wrap:wrap; align-items:center; column-gap:10px; row-gap:3px; cursor:pointer; user-select:none; width:450px; }
      .all { display:flex; align-items:center; gap:3px; font-size:11px; cursor:pointer; white-space:nowrap; }
      .all.off { color:#b3392f; font-weight:600; }
      b { color:#1d1d1d; flex:1; white-space:nowrap; }
      .bots { order:9; flex:1 1 100%; display:flex; gap:12px; flex-wrap:wrap; } .bots:empty { display:none; }
      .bot { display:flex; align-items:center; gap:4px; font-size:11px; color:#444444; }
      .d { width:8px; height:8px; border-radius:50%; background:#9a9a9a; }
      .d.good { background:#2e9e44; } .d.bad { background:#d93a2f; }
      .arrow { color:#1d1d1d; white-space:nowrap; }
      button { font:inherit; font-size:11px; padding:1px 7px; border-radius:4px; border:1px solid #6b4c22; background:#ffffff;
        color:#1d1d1d; cursor:pointer; white-space:nowrap; }
      button.ok { color:#1e7d32; border-color:#1e7d32; } button.fail { color:#b3392f; border-color:#b3392f; }
      .backup { order:10; flex:1 1 100%; display:none; cursor:default; border-top:1px solid #e2d3b8; padding-top:5px; margin-top:2px;
        font-size:11px; color:#444444; user-select:text; }
      .backup.open { display:block; }
      .backup .row { display:flex; gap:6px; margin:4px 0; }
      .backup .msg { color:#1d1d1d; font-weight:600; } .backup .msg.ok { color:#1e7d32; } .backup .msg.fail { color:#b3392f; }
    </style>
    <div class="bar" id="bar" title="Bütün bot panellerini gizle / göster (botlar çalışmaya devam eder)">
      <b>Ikariam Bot</b><span class="bots" id="bots"></span>
      <label class="all" id="allLbl" title="Kapatınca bütün botlar duraklar. Açınca sadece bu düğmenin duraklattığı botlar devam eder; zaten kapalı olan bot kapalı kalır. Hiçbir kayıt silinmez."><input type="checkbox" id="all"> <span id="allTxt">Tümü açık</span></label>
      <button id="refresh" title="Açık olan bütün botlar planladıkları bekleme süresini beklemeden şimdi oyundan okuyup kontrol eder (her paneldeki 🔄 Şimdi düğmesinin hepsi birden). Kapalı botlara dokunulmaz.">🔄 Şimdi</button>
      <button id="copy" title="Bütün botların günlüklerini, durumlarını ve ayarlarını tek metin olarak panoya kopyalar (sorun bildirmek için). Oturum anahtarı eklenmez.">📋 Günlük</button>
      <button id="bk" title="Bütün bot ayarlarını ve kayıtlarını dosyaya yedekle ya da yedekten geri yükle (yeni bilgisayara taşımak için)">💾 Yedek</button>
      <span class="arrow" id="arrow"></span>
      <div class="backup" id="backup">
        Yeni bilgisayara taşımak için: burada <b>Dosyaya indir</b>, dosyayı yeni bilgisayara götür, orada aynı dünyada
        oyunu açıp <b>Dosyadan yükle</b>. Bütün botların ayarları, sıraları, rotasyonları, barbar tablosu ve günlükleri
        taşınır. Yüklenince oradaki eski bot kayıtlarının yerine geçer ve bütün botlar <b>duraklatılmış</b> gelir: eski
        bilgisayarda botları kapat, sonra yeni bilgisayarda çubuktaki <b>Tümü</b> tikini aç. Her dünya (sunucu) için ayrı
        yedek alınır. Eklenti penceresinde kaldırdığın modüller taşınmaz, orada yeniden seç.
        <div class="row">
          <button id="bkSave">⬇ Dosyaya indir</button>
          <button id="bkLoad">⬆ Dosyadan yükle</button>
          <input type="file" id="bkFile" accept=".json,application/json" style="display:none">
        </div>
        <div class="msg" id="bkMsg"></div>
      </div>
    </div>`;
  const $ = (id) => root.getElementById(id);

  const isOpen = () => document.documentElement.getAttribute('data-ikabot-dock') !== 'closed';
  function set(open) {
    document.documentElement.setAttribute('data-ikabot-dock', open ? 'open' : 'closed');
    $('arrow').textContent = open ? '▼ gizle' : '▲ göster';
    try {
      localStorage.setItem(KEY, open ? 'open' : 'closed');
    } catch (e) {}
    // Paneller yerini yeniden hesaplasın: alttakiler önce yerleşir, üsttekiler onlara göre (birkaç adımda).
    for (const ms of [0, 60, 200, 500]) setTimeout(() => window.dispatchEvent(new Event('resize')), ms);
  }
  let saved = 'open';
  try {
    saved = localStorage.getItem(KEY) || 'open';
  } catch (e) {}
  set(saved !== 'closed');
  $('bar').addEventListener('click', () => set(!isOpen()));

  // Her botun canlı satırının rengi çubuktaki noktaya yansır; satırın yazısı noktanın ipucudur.
  function tick() {
    const html = BOTS.map(([id, name]) => {
      const h = document.getElementById(id);
      if (!h || !h.shadowRoot) return '';
      const live = h.shadowRoot.getElementById('live');
      const tone = live ? (live.className.match(/t-(good|bad|idle)/) || [])[1] || 'idle' : 'idle';
      const tip = live ? live.textContent.replace(/"/g, '&quot;') : '';
      return `<span class="bot" title="${tip}"><span class="d ${tone}"></span>${name}</span>`;
    }).join('');
    if ($('bots').innerHTML !== html) $('bots').innerHTML = html;
  }
  setInterval(tick, 1000);
  setTimeout(tick, 500);

  // ---------- Hepsini duraklat ----------
  // Kapatınca o an açık olan botlar duraklatılır ve hangileri olduğu saklanır; açınca sadece onlar devam eder
  // (önceden kendi tikiyle kapatılmış bot kapalı kalır). Kayıt tüm sekmelerde ortaktır ve yenilemede korunur.
  const ALL_KEY = 'ikabot.pauseAll';
  const pausedByAll = () => {
    try {
      const v = JSON.parse(localStorage.getItem(ALL_KEY));
      return Array.isArray(v) ? v : null;
    } catch (e) {
      return null;
    }
  };
  function renderAll() {
    const off = !!pausedByAll();
    $('all').checked = !off;
    $('allLbl').className = off ? 'all off' : 'all';
    $('allTxt').textContent = off ? 'Tümü duraklatıldı' : 'Tümü açık';
  }
  function setAll(on) {
    const list = pausedByAll();
    if (on) {
      if (!list) return;
      try {
        localStorage.removeItem(ALL_KEY);
      } catch (e) {}
      for (const b of list) IB.setPaused(b, false);
    } else {
      if (list) return;
      const running = IB.BOTS.filter((b) => !IB.isPaused(b));
      try {
        localStorage.setItem(ALL_KEY, JSON.stringify(running));
      } catch (e) {}
      for (const b of running) IB.setPaused(b, true);
    }
    renderAll();
  }
  $('allLbl').addEventListener('click', (e) => e.stopPropagation()); // panelleri gizleyip göstermesin
  $('all').addEventListener('change', () => setAll($('all').checked));
  window.addEventListener('storage', (e) => {
    if (e.key === ALL_KEY) renderAll();
  });
  renderAll();

  // ---------- Tanı dökümü ("📋 Günlük") ----------
  // Sorun bildirmek için tek metin: sürüm, her botun canlı durumu ve bu oyun sayfasındaki bütün bot kayıtları
  // (günlükler, ayarlar, sıralar, deney botunun sakladığı akademi ekranı). Oturum anahtarı ve kilitler eklenmez.
  const scrub = (s) => String(s).replace(/actionRequest(["'=:\\]+)[0-9a-f]{20,}/gi, 'actionRequest$1…');
  function report() {
    const L = window.IkaBotLoader || {};
    const out = [
      `Ikariam Bot tanı dökümü — ${new Date().toLocaleString('tr-TR')}`,
      `Sürüm: ${L.version || 'yerel eklenti'} · kapalı modüller: ${(L.off || []).join(', ') || 'yok'} · sunucu: ${location.host}`,
      `Tarayıcı: ${navigator.userAgent}`,
      '',
      '== Canlı durum ==',
    ];
    for (const [id, name] of BOTS) {
      const h = document.getElementById(id);
      if (!h || !h.shadowRoot) {
        out.push(`${name}: (yüklü değil)`);
        continue;
      }
      const live = h.shadowRoot.getElementById('live');
      out.push(`${name}: ${live ? live.textContent : '?'}`);
      // Panel içindeki şehir/rotasyon durum satırları.
      for (const el of h.shadowRoot.querySelectorAll('.cs, [data-k="status"]')) {
        const t = el.textContent.replace(/\s+/g, ' ').trim();
        if (t) out.push(`   · ${t}`);
      }
    }
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('ikabot.') && !/\.lock$/.test(k)) keys.push(k);
    }
    // Sohbete yapıştırılınca kesilmesin diye kısa tutulur (~40 KB): önce deney ekranı ve deney günlüğü (en çok
    // sorun çıkan yer), sonra diğer günlüklerin son kayıtları, en son ayarlar (her biri kısaltılmış).
    const rank = (k) => (k === 'ikabot.deney.academyDump' || k === 'ikabot.uzum.tavernDump' ? 0 : k === 'ikabot.deney.log' ? 1 : /\.log$/.test(k) ? 2 : 3);
    keys.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    for (const k of keys) {
      const v = localStorage.getItem(k) || '';
      let list = null;
      try {
        list = /\.log$/.test(k) ? JSON.parse(v) : null;
      } catch (e) {}
      if (Array.isArray(list)) {
        const last = list.slice(-LOG_LINES);
        out.push('', `== ${k} (son ${last.length} / ${list.length} kayıt) ==`);
        for (const e of last) out.push(`${new Date(e.t).toLocaleString('tr-TR')} [${e.level}] ${e.msg}`);
      } else {
        const max = rank(k) === 0 ? 20000 : 1500;
        out.push('', `== ${k} (${v.length} karakter) ==`, v.length > max ? v.slice(0, max) + ' …(kesildi)' : v);
      }
    }
    return scrub(out.join('\n'));
  }
  const LOG_LINES = 40;

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      // Pano izni yoksa eski yöntem.
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    }
  }

  // Bütün açık botlara "şimdi kontrol et" (bkz. IB.refreshNow).
  $('refresh').addEventListener('click', (e) => {
    e.stopPropagation(); // çubuğa tıklamak panelleri gizler/gösterir
    for (const bot of IB.BOTS) if (!IB.isPaused(bot)) IB.refreshNow(bot);
    $('refresh').textContent = '✓ İstendi';
    setTimeout(() => { $('refresh').textContent = '🔄 Şimdi'; }, 1500);
  });
  $('copy').addEventListener('click', async (e) => {
    e.stopPropagation(); // çubuğa tıklama sayılmasın (panelleri gizleyip göstermesin)
    const b = $('copy');
    const text = report();
    const ok = await copyText(text);
    b.className = ok ? 'ok' : 'fail';
    b.textContent = ok ? `✓ kopyalandı (${Math.ceil(text.length / 1024)} KB)` : '✕ kopyalanamadı';
    setTimeout(() => {
      b.className = '';
      b.textContent = '📋 Günlük';
    }, 4000);
  });

  // ---------- Yedekle / geri yükle ("💾 Yedek") ----------
  // Bot kayıtları bu oyun sayfasının localStorage'ında durur (dünya başına, tarayıcıya özel); yeni bilgisayara
  // geçerken bunlar dosyaya yazılıp orada geri yüklenir. Kilitler, "şimdi kontrol et" istekleri ve oyuncunun son
  // dokunuşu o anlık şeylerdir, taşınmaz. Geri yükleme o sayfadaki bot kayıtlarını tamamen değiştirir ve iki
  // bilgisayar aynı anda aynı hesapta çalışmasın diye bütün botları "Tümü" düğmesiyle duraklatılmış bırakır.
  const BACKUP_TAG = 'ikabot-yedek';
  const transientKey = (k) => /\.lock$/.test(k) || k.startsWith('ikabot.refresh.') || k === 'ikabot.player';
  const botKeys = () => {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('ikabot.') && !transientKey(k)) out.push(k);
    }
    return out.sort();
  };
  const bkMsg = (text, cls) => {
    $('bkMsg').textContent = text;
    $('bkMsg').className = 'msg' + (cls ? ' ' + cls : '');
  };
  const pad = (n) => String(n).padStart(2, '0');

  function saveBackup() {
    const data = {};
    for (const k of botKeys()) data[k] = localStorage.getItem(k);
    const d = new Date();
    const file = {
      app: BACKUP_TAG,
      v: 1,
      host: location.host,
      time: d.toISOString(),
      version: (window.IkaBotLoader || {}).version || null,
      data,
    };
    const text = JSON.stringify(file);
    const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
    const name = `ikabot-yedek-${location.host.split('.')[0].replace(/[^\w-]/g, '-')}-${stamp}.json`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    bkMsg(`✓ ${name} indirildi (${Object.keys(data).length} kayıt, ${Math.ceil(text.length / 1024)} KB).`, 'ok');
  }

  async function loadBackup(f) {
    let file;
    try {
      file = JSON.parse(await f.text());
    } catch (e) {
      return bkMsg('✕ Dosya okunamadı: bot yedeği değil ya da bozuk.', 'fail');
    }
    const data = file && file.app === BACKUP_TAG && file.data && typeof file.data === 'object' ? file.data : null;
    const keys = data ? Object.keys(data).filter((k) => k.startsWith('ikabot.') && typeof data[k] === 'string' && !transientKey(k)) : [];
    if (!keys.length) return bkMsg('✕ Bu dosya bot yedeği değil ya da içinde kayıt yok.', 'fail');
    const when = file.time ? new Date(file.time).toLocaleString('tr-TR') : '?';
    let ask = `${when} tarihli yedekte ${keys.length} kayıt var (${file.host || '?'}).\n\n` +
      'Bu sayfadaki bütün bot ayarları ve kayıtları silinip yedektekilerle değiştirilecek. Bütün botlar duraklatılmış ' +
      'gelecek; eski bilgisayarda botları kapattıktan sonra çubuktaki "Tümü" tikini aç.\n\n' +
      'Başka oyun sekmesi açıksa önce onları kapat. Devam edilsin mi?';
    if (file.host && file.host !== location.host) {
      ask = `DİKKAT: Bu yedek başka bir dünyanın (${file.host}), burası ${location.host}. Şehirler ve köyler ` +
        'uyuşmaz; yanlış dünyayı seçmiş olabilirsin.\n\n' + ask;
    }
    if (!window.confirm(ask)) return bkMsg('Geri yükleme iptal edildi.');
    try {
      // Önce bu sekmede bütün botlar durur (diğer sekmeler de duraklatmayı anında görür), sonra kayıtlar değişir.
      for (const b of IB.BOTS) IB.setPaused(b, true);
      for (const k of botKeys()) localStorage.removeItem(k);
      for (const k of keys) localStorage.setItem(k, data[k]);
      // Yedekte çalışan botlar "Tümü" listesine yazılır: Tümü tikini açınca tam onlar devam eder.
      let list = null;
      try {
        list = JSON.parse(data[ALL_KEY] || 'null');
      } catch (e) {}
      const running = IB.BOTS.filter((b) => data['ikabot.paused.' + b] !== '1');
      localStorage.setItem(ALL_KEY, JSON.stringify(Array.isArray(list) ? [...new Set([...list, ...running])] : running));
      for (const b of IB.BOTS) localStorage.setItem('ikabot.paused.' + b, '1');
    } catch (e) {
      return bkMsg('✕ Yazılamadı: ' + e.message + ' (sayfayı yenileyip tekrar dene).', 'fail');
    }
    bkMsg('✓ Geri yüklendi, sayfa yenileniyor…', 'ok');
    setTimeout(() => location.reload(), 800);
  }

  $('backup').addEventListener('click', (e) => e.stopPropagation()); // çubuğa tıklama sayılmasın
  $('bk').addEventListener('click', (e) => {
    e.stopPropagation();
    $('backup').classList.toggle('open');
    schedule();
  });
  $('bkSave').addEventListener('click', () => {
    try {
      saveBackup();
    } catch (e) {
      bkMsg('✕ Yedek alınamadı: ' + e.message, 'fail');
    }
  });
  $('bkLoad').addEventListener('click', () => $('bkFile').click());
  $('bkFile').addEventListener('change', () => {
    const f = $('bkFile').files[0];
    $('bkFile').value = '';
    if (f) loadBackup(f);
  });

  // ---------- Panel yerleşimi ----------
  // Bütün bot panelleri burada, tek yerden, BOTS sırasıyla alttan üste dizilir: her panel bir alttakinin hemen
  // üstüne oturur (gizli / yüklü olmayan panel yer kaplamaz). Açık panellerin toplamı ekrana sığmazsa açık
  // panellerin gövdeleri (kaydırılabilir kısım) kısaltılır; böylece paneller hiçbir zaman üst üste binmez ve
  // ekranın üstünden taşmaz. Çubuk, paneller ya da pencere boyut değiştirince yeniden hesaplanır.
  const TOP = 8; // ekranın üstünde bırakılan boşluk
  const MIN_BODY = 80; // sıkışınca bile bir gövdenin alabileceği en az yükseklik
  const base = () => 12 + (host.offsetHeight || 30) + GAP;
  const observed = new WeakSet();
  const ro = window.ResizeObserver ? new ResizeObserver(() => schedule()) : null;
  if (ro) ro.observe(host);
  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      layout();
    });
  }
  function hosts() {
    const out = [];
    for (const [id] of BOTS) {
      const h = document.getElementById(id);
      if (!h) continue;
      if (ro && !observed.has(h)) {
        observed.add(h);
        ro.observe(h);
      }
      out.push(h);
    }
    return out;
  }
  function layout() {
    const list = hosts();
    // 1) Gövde sınırı: açık gövdelerin doğal yükseklikleri sığmıyorsa boş yer aralarında paylaştırılır
    //    (kısa gövde tam alır, kalanı uzunlara kalır).
    const shown = list.filter((h) => h.offsetHeight > 0);
    const bodies = [];
    let fixed = 0;
    for (const h of shown) {
      const body = h.shadowRoot && h.shadowRoot.querySelector('.body');
      const bh = body ? body.offsetHeight : 0;
      fixed += h.offsetHeight - bh + GAP;
      if (body && bh > 0) bodies.push({ h, need: body.scrollHeight });
      else if (h.style.getPropertyValue('--ikabot-body-max')) h.style.removeProperty('--ikabot-body-max');
    }
    let room = window.innerHeight - base() - TOP - fixed;
    bodies.sort((a, b) => a.need - b.need);
    bodies.forEach((b, i) => {
      const share = Math.max(MIN_BODY, Math.floor(room / (bodies.length - i)));
      const give = Math.min(b.need, share);
      room -= give;
      const v = give + 'px';
      if (b.h.style.getPropertyValue('--ikabot-body-max') !== v) b.h.style.setProperty('--ikabot-body-max', v);
    });
    // 2) Dizilim: her panel bir öncekinin hemen üstüne.
    let bottom = base();
    for (const h of list) {
      const v = bottom + 'px';
      if (h.style.bottom !== v) h.style.bottom = v;
      const ht = h.offsetHeight;
      if (ht > 0) bottom += ht + GAP;
    }
  }
  window.addEventListener('resize', schedule);
  setInterval(layout, 1000); // gövde içeriği büyüyüp küçülünce de (panel boyu değişmese bile) güncel kalsın

  // Paneller oluşturulunca kendilerini buraya bildirir.
  IB.dock = { base, add: schedule, layout: schedule };
})();
