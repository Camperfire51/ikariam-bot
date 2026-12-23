// Oyun ekranının üstünde duran kontrol paneli: her rotasyon için bir kart.
(() => {
  const IB = window.IkaBot;
  if (!window.ikariam || !ikariam.model || window.top !== window) return;
  const M = IB.manager;

  const host = document.createElement('div');
  host.id = 'ikabot-host';
  host.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483000;';
  document.body.appendChild(host);
  if (IB.dock) IB.dock.add(host); // yerini bot menüsü (src/dock.js) belirler
  const root = host.attachShadow({ mode: 'open' });

  root.innerHTML = `
  <style>
    :host { all: initial; color-scheme: light only; }
    * { color-scheme: light only; forced-color-adjust: none; box-sizing: border-box; }
    .panel { font: 12px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1d1d1d; background: #ffffff;
      border: 1px solid #a58552; border-radius: 8px; box-shadow: 0 4px 18px rgba(0,0,0,.35); width: 370px; overflow: hidden; }
    .head { display:flex; align-items:center; gap:8px; padding:6px 10px; background:#ffffff; color:#1d1d1d;
      border-bottom:1px solid #d9c49a; cursor:pointer; user-select:none; }
    .head b { flex:1; font-size:12px; color:#1d1d1d; }
    label, span, div, li, h4, b { color:#1d1d1d; }
    select, option, input { color:#1d1d1d !important; background:#ffffff !important; }
    .dot { width:9px; height:9px; border-radius:50%; background:#999; flex:none; }
    .dot.run { background:#5bd16b; } .dot.err { background:#ff5a4f; } .dot.pause { background:#f0b429; }
    .onoff { display:flex; align-items:center; gap:3px; font-size:11px; cursor:pointer; }
    .body { padding:8px 10px; display:grid; gap:8px; max-height:min(75vh, var(--ikabot-body-max, 75vh)); overflow:auto; }
    .collapsed .body { display:none; }
    .card { border:1px solid #d9c49a; border-radius:6px; padding:6px 8px; display:grid; gap:5px; }
    .card.running { border-color:#5bd16b; }
    .card-head { display:flex; align-items:center; gap:6px; font-weight:600; }
    .card-head .title { flex:1; }
    label { display:grid; grid-template-columns: 120px 1fr; align-items:center; gap:6px; }
    label.chk { grid-template-columns: 18px 1fr; }
    select, input[type=number] { font:inherit; padding:2px 4px; border:1px solid #a58552; border-radius:4px; min-width:0; width:100%; }
    .row { display:flex; gap:6px; flex-wrap:wrap; }
    button { font:inherit; padding:3px 9px; border-radius:4px; border:1px solid #6b4c22; background:#ffffff; color:#1d1d1d; cursor:pointer; }
    button.primary { font-weight:600; border-width:2px; }
    button.danger { color:#b3392f; border-color:#b3392f; }
    button:disabled { opacity:.45; cursor:default; }
    .status { padding:5px; background:#ffffff; border:1px solid #e6d6b3; border-radius:4px; white-space:pre-wrap; font-size:11px;
      max-height:6.6em; overflow:auto; overflow-wrap:anywhere; }
    .status.err { color:#b3392f; }
    .summary { font-size:11px; color:#555555; }
    .log { height:150px; overflow:auto; background:#ffffff; border:1px solid #d9c49a; border-radius:4px; padding:4px; font-size:11px; }
    .log div { border-bottom:1px dotted #e6d6b3; padding:1px 0; }
    .log div.warn { color:#9a5b00; } .log div.error { color:#b3392f; font-weight:600; }
    .tbl { border:1px solid #d9c49a; border-radius:6px; padding:6px 8px; display:grid; gap:6px; }
    .tbl-note { font-size:11px; color:#555555; }
    .tbl-note.err { color:#b3392f; }
    .lv { border:1px solid #e6d6b3; border-radius:4px; padding:4px 6px; display:grid; gap:4px; }
    .lv-head, .lv-unit { display:flex; align-items:center; gap:4px; }
    .lv-head span, .lv-unit span { font-size:11px; }
    .lv-head button { margin-left:auto; }
    .lv input[type=number] { width:50px; flex:none; }
    .lv select { width:auto; flex:1; }
    .lv button { padding:1px 6px; }
    /* Sekmeler ve örslü/örssüz anahtarı: gövde kaydırılınca üstte kalır. */
    .sticky { position:sticky; top:-8px; z-index:5; background:#ffffff; margin:-8px -10px 0; padding:8px 10px 6px;
      border-bottom:1px solid #e6d6b3; display:grid; gap:6px; }
    .tabs { display:flex; gap:4px; }
    .tabs button { flex:1; border-color:#d9c49a; }
    .tabs button.on { font-weight:700; border-color:#6b4c22; border-width:2px; }
    .forgebar { display:grid; gap:4px; }
    .switch { display:flex; border-radius:14px; overflow:hidden; border:2px solid #e8892b; }
    .switch button { flex:1; border:0; border-radius:0; padding:4px 6px; font-weight:600; background:#ffffff; }
    .switch button[data-mode="plain"] { color:#b85d06; }
    .switch button[data-mode="forge"] { color:#1f64c4; }
    .switch.plain button[data-mode="plain"] { background:#e8892b !important; color:#ffffff; }
    .switch.forge { border-color:#2b7de8; }
    .switch.forge button[data-mode="forge"] { background:#2b7de8 !important; color:#ffffff; }
    .fs { font-size:11px; }
    .fs.on { color:#1f64c4; font-weight:600; }
    .tbl.plain { border-color:#e8892b; background:#fff8f0; }
    .tbl.plain .lv { border-color:#f3be8a; background:#fffdf9; }
    .tbl.plain .lv-head b { color:#b85d06; }
    .tbl.forge { border-color:#2b7de8; background:#f0f6ff; }
    .tbl.forge .lv { border-color:#9cc3f5; background:#fafcff; }
    .tbl.forge .lv-head b { color:#1f64c4; }
    .tbl .loss { padding:0 6px; border-radius:8px; font-size:11px; white-space:nowrap; color:#ffffff; }
    .tbl.plain .loss { background:#e8892b; }
    .tbl.forge .loss { background:#2b7de8; }
    .tbl .loss.none { background:#d6d6d6; color:#555555; }
    .tbl .meas { font-size:11px; color:#555555; }
    .tbl .tm { font-size:11px; color:#555555; white-space:nowrap; }
    ${IB.live.CSS}
  </style>
  <div class="panel collapsed" id="panel">
    <div class="head" id="head"><span class="dot" id="dot"></span><b id="headTitle">Barbar Rotasyonu</b><label class="onoff" id="onoffLbl" title="Bütün barbar botunun ana anahtarı. Açıkken kartında Başlat'a basılmış her rotasyon sürekli çalışır; sorun çıkarsa durmaz, tekrar tekrar dener. Kapatınca sadece barbar botu durur, diğer botlar çalışmaya devam eder. Hiçbir kayıt silinmez, açınca kaldığı yerden devam eder."><input type="checkbox" id="onoff"> Açık</label><span id="toggle">▲</span></div>${IB.live.HTML}
    <div class="body" id="body">
      <div class="sticky">
        <div class="tabs">
          <button data-tab="rot">Rotasyonlar</button>
          <button data-tab="tbl">Seviye tablosu</button>
        </div>
        <div class="forgebar" id="forgeBar">
          <div class="switch" id="forgeSwitch" title="Tablodaki kayıpların hangisi gösterilsin: örssüz (turuncu) ya da örslü (mavi, Hephaistos'un Demirhanesi mucizesi etkinken yapılan savaşlar). İkisi ayrı ayrı ölçülür ve saklanır.">
            <button data-mode="plain">Örssüz kayıplar</button>
            <button data-mode="forge">⚒ Örslü kayıplar</button>
          </div>
          <div class="fs" id="forgeState"></div>
        </div>
      </div>
      <div class="status" id="passiveNote" style="display:none">Bot başka bir sekmede çalışıyor. Bu sekme sadece durumu gösterir; ayarları çalışan sekmeden yap.</div>
      <div class="tbl plain" id="tbl">
        <div class="tbl-note">Her seviye için ayrı satır: o seviyeye tam olarak satırdaki askerler gider. Seviye sınırı yok, istediğin kadar seviye eklenir. <b>Kayıp</b>: her birimin yanında, o birimden ölmesi beklenen sayı. Elle girilmez: bot bir seviyeye saldırıp askerler dönerken kaç tanesinin öldüğünü oyundan ölçer ve o seviyenin kaybı olarak yazar (her saldırıda son ölçüm). Örslü ve örssüz savaşlar ayrı yazılır (üstteki anahtarla ikisi arasında geçilir); örs savaşın ortasında başladıysa ya da bittiyse ölçüm geçersizdir, hiçbir yere yazılmaz. Gri <b>—</b>: o seviye bu durumda henüz denenmedi. Asker havuzu ölecekleri buna göre önceden basar (örs etkinse örslü kayıp). Gemi sayısı otomatik: askerlerin yükü + köydeki kaynak (köy ayaktaysa oyundan; erken gönderimde köy henüz kurulmadığı için o seviyenin kaynağı hazır tablodan). Boşta o kadar gemi yoksa boştakilerin hepsiyle gidilir. Birim değişiklikleri hemen kaydedilir, çalışan rotasyonlar bir sonraki turda yeni değerleri kullanır.</div>
        <div class="tbl-note"><b>Köyde kalan mal:</b> saldırıdan sonra köyde kaynak kaldıysa askerler dönünce her zaman şahmerdan taktiği uygulanır: önce 1 şahmerdan gider (köyün süresini uzatır, sonra geri döner; yenisi basılmaz), 60-90 sn sonra 30 hoplit + 12 havan topu kalan malın tamamını alacak kadar gemiyle gider; savaştan sonra kaç asker öldüğü oyundan okunur ve tam o kadar basılır. Gemi yetmezse dönünce bu tur tekrarlanır. Sayılar sabittir, değiştirilemez. Şahmerdan bir köy seviyesi için yalnız 1 kez gönderilir.</div>
        <div class="tbl-note" id="tblInfo"></div>
        <div class="tbl-note" id="tblPlan"></div>
        <div id="tblRows" style="display:grid;gap:5px"></div>
        <div class="row">
          <button id="tblAdd">+ Seviye ekle</button>
          <button class="danger" id="tblReset">Varsayılana dön</button>
        </div>
      </div>
      <div id="tabRot" style="display:grid;gap:8px">
        <div class="row">
          <button id="add">+ Rotasyon ekle</button>
          <button id="notifyBtn">Bildirimlere izin ver</button>
        </div>
        <div class="card wonders" id="wonders">
          <div class="tbl-note"><b>Mucizeler (otomatik basma)</b>: örs (Hephaistos'un Demirhanesi) ve Poseidon, rotasyonların <b>en son turlarına</b> yetecek anda basılır. Bot rotasyonun son seviyesinin savaşının ne zaman biteceğini ölçülen tur sürelerinden hesaplar ve mucizenin süresi kadar önce basar (örn. rotasyon 24 sa, örs 20 sa: ilk 4 saat basılmaz, 4. saatte basılır, son 20 saati kapsar). Mucize her basışta örs <b>1 gün</b>, Poseidon <b>4 saat</b> sürer. Her şehrin bekleme süresi (tekrar ne zaman basılabileceği) oyundan, tapınak sayacından okunur; birden fazla tapınaklı şehir varsa beklemesi biten şehirler art arda basılır. Altta: rotasyonun kalanının ne kadarı örslü, ne kadarı örssüz geçecek.</div>
          <label class="row" style="cursor:pointer"><input type="checkbox" id="wForge"> <b>⚒ Örsü otomatik bas</b></label>
          <div class="fs" id="wForgeMsg"></div>
          <label class="row" style="cursor:pointer"><input type="checkbox" id="wPos"> <b>🔱 Poseidon'u otomatik bas</b></label>
          <div class="fs" id="wPosMsg"></div>
        </div>
        <div id="cards" style="display:grid;gap:8px"></div>
        <div class="log" id="log"></div>
      </div>
    </div>
  </div>`;

  const $ = (id) => root.getElementById(id);
  let liveTick = () => {}; // canlı satır (bkz. IB.live.attach); render sonrası geri sayımları hemen doldurur
  const FIELDS = ['originId', 'colonyId', 'autoTrain', 'sendSpearmen', 'buildPorts'];

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function cityOptions() {
    try {
      const r = ikariam.model.relatedCityData || {};
      return Object.keys(r)
        .filter((k) => k.startsWith('city_') && r[k].relationship === 'ownCity')
        .map((k) => ({ id: Number(r[k].id), label: `${r[k].coords.trim()} ${r[k].name}` }));
    } catch (e) {
      return [];
    }
  }

  function cardHtml(r) {
    const cities = cityOptions();
    const opts = '<option value="">— seç —</option>' + cities.map((c) => `<option value="${c.id}">${escapeHtml(c.label)}</option>`).join('');
    return `
      <div class="card" data-id="${r.id}">
        <div class="card-head"><span class="dot" data-k="dot"></span><span class="title" data-k="title"></span>
          <button class="primary" data-act="startStop"></button>
          <button class="danger" data-act="remove" title="Rotasyonu sil">✕</button></div>
        <div data-k="form" style="display:grid;gap:5px">
          <label>Kaynak şehir <select data-f="originId">${opts}</select></label>
          <label>Barbar sömürgesi <select data-f="colonyId">${opts}</select></label>
          <label class="chk"><input type="checkbox" data-f="autoTrain"> Eksik askeri otomatik bas</label>
          <label class="chk"><input type="checkbox" data-f="sendSpearmen"> Sömürgedeki mızrakçıları kaynak şehre yolla</label>
          <label class="chk"><input type="checkbox" data-f="buildPorts"> Sömürgede odun yettikçe ticaret limanı kur/yükselt (iki liman eşit)</label>
        </div>
        <div class="summary" data-k="summary"></div>
        <div class="status" data-k="status"></div>
      </div>`;
  }

  function fillCard(el, r) {
    for (const f of FIELDS) {
      const input = el.querySelector(`[data-f="${f}"]`);
      const v = r.cfg[f];
      if (input.type === 'checkbox') input.checked = !!v;
      else input.value = v === null || v === undefined ? '' : String(v);
    }
  }

  function readCard(el) {
    const out = {};
    for (const f of FIELDS) {
      const input = el.querySelector(`[data-f="${f}"]`);
      out[f] = input.type === 'checkbox' ? input.checked : input.value;
    }
    return out;
  }

  // Kartlar sadece rotasyon listesi değişince yeniden kurulur; düzenlemeler anında ayarlara yazılır.
  // Rotasyon sadece Başlat'a basılınca çalışır (Durdur'a kadar). Çalışırken ayar değişirse yeniden doğrulanıp
  // yeni ayarla devam eder.
  let cardsKey = '';
  function buildCards() {
    const key = M.rotations.map((r) => r.id).join(',');
    if (key === cardsKey) return;
    cardsKey = key;
    $('cards').innerHTML = M.rotations.map(cardHtml).join('');
    for (const el of $('cards').querySelectorAll('.card')) {
      const r = M.get(el.dataset.id);
      fillCard(el, r);
      el.addEventListener('change', () => {
        if (M.passive) return;
        const v = readCard(el);
        const originId = v.originId ? Number(v.originId) : null;
        const colonyId = v.colonyId ? Number(v.colonyId) : null;
        // Şehir/sömürge değiştiyse eski adlar ve hedef ada yeniden doğrulanana kadar gösterilmez.
        if (originId !== Number(r.cfg.originId) || colonyId !== Number(r.cfg.colonyId)) {
          Object.assign(r.cfg, { originName: null, colonyName: null, targetIslandId: null, targetIslandName: null });
        }
        Object.assign(r.cfg, {
          originId,
          colonyId,
          autoTrain: v.autoTrain,
          sendSpearmen: v.sendSpearmen,
          buildPorts: v.buildPorts,
        });
        r.st.nextAt = 0; // yeni ayar hemen doğrulansın
        if (!r.configured) r.st.status = 'Bekliyor';
        M.save();
        M.wake();
        if (window.Notification && Notification.permission === 'default') Notification.requestPermission().then(render);
      });
      el.querySelector('[data-act="startStop"]').addEventListener('click', () => {
        if (M.passive) return;
        if (r.cfg.enabled) M.stop(r.id);
        else M.start(r.id);
        render();
      });
      el.querySelector('[data-act="remove"]').addEventListener('click', () => {
        if (M.passive) return;
        if (window.confirm(`R${r.id} rotasyonu panelden silinsin mi? (Oyunda hiçbir şey silinmez.)`)) M.remove(r.id);
      });
    }
  }

  function render() {
    buildCards();
    const paused = IB.isPaused('barbar');
    const active = M.rotations.filter((r) => r.running);
    const anyErr = active.some((r) => r.st.error);
    $('onoff').checked = !paused;
    $('dot').className = 'dot ' + (paused ? 'pause' : anyErr ? 'err' : active.length ? 'run' : '');
    $('headTitle').textContent = `Barbar Rotasyonu (${active.length}/${M.rotations.length} çalışıyor)${paused ? ' · KAPALI' : ''}`;
    const passive = M.passive;
    $('passiveNote').style.display = passive ? 'block' : 'none';
    $('add').disabled = passive;
    $('notifyBtn').style.display = window.Notification && Notification.permission === 'default' ? '' : 'none';
    wonderView();

    for (const el of $('cards').querySelectorAll('.card')) {
      const r = M.get(el.dataset.id);
      if (!r) continue;
      const { cfg, st } = r;
      const on = r.running;
      el.classList.toggle('running', on && !paused);
      el.querySelector('[data-k="dot"]').className = 'dot ' + (!on ? '' : paused ? 'pause' : st.error ? 'err' : 'run');
      el.querySelector('[data-k="title"]').textContent = r.label;
      el.querySelector('[data-act="remove"]').disabled = passive;
      const ss = el.querySelector('[data-act="startStop"]');
      ss.textContent = cfg.enabled ? 'Durdur' : 'Başlat';
      ss.disabled = passive || (!cfg.enabled && !r.configured);
      ss.title = cfg.enabled
        ? 'Rotasyonu durdur: bundan sonra hiçbir şey göndermez, asker basmaz (kayıtlar korunur).'
        : r.configured
          ? 'Rotasyonu başlat: ayarlar oyundan okunup doğrulanır, sonra çalışır.'
          : 'Önce kaynak şehir ve barbar sömürgesi seç.';
      for (const input of el.querySelectorAll('[data-f]')) input.disabled = passive;
      const pool = on && cfg.autoTrain && M.stockInfo[cfg.originId];
      const poolText = pool
        ? `\nAsker havuzu (${pool.ranges.join(', ')}): gereken ${IB.describeUnits(pool.need)}` +
          (Object.keys(pool.deficit).length ? ` · eksik ${IB.describeUnits(pool.deficit)}` : ' · hazır') +
          ` · kontrol ${new Date(pool.checkedAt).toLocaleTimeString('tr-TR')}`
        : '';
      const summaryEl = el.querySelector('[data-k="summary"]');
      summaryEl.style.whiteSpace = 'pre-wrap';
      const originName = cfg.originName || ((cityOptions().find((c) => c.id === Number(cfg.originId)) || {}).label || '?').trim();
      summaryEl.textContent =
        on && cfg.targetIslandName
          ? `${originName} → ${cfg.colonyName} · hedef: ${cfg.targetIslandName} · seviye 1-${IB.maxTableLevel()} (tablo)` + poolText
          : '';
      // Durum satırı renkli; sonraki kontrole kalan süre saniyede bir güncellenir (bkz. IB.live.attach).
      const statusEl = el.querySelector('[data-k="status"]');
      const text = !r.configured
        ? "Kaynak şehir ve barbar sömürgesi seç, sonra Başlat'a bas."
        : !on
          ? "Durduruldu — Başlat'a basınca çalışır. Bu rotasyon hiçbir şey göndermez, asker basmaz."
          : (paused ? 'KAPALI — Açık tikini işaretleyince kaldığı yerden devam eder.\n' : '') + (st.status || '');
      const tone = !on || paused ? 'idle' : IB.live.tone(st.status);
      statusEl.className = `status t-${tone}`;
      statusEl.dataset.next = on && !paused && st.nextAt ? st.nextAt : 0;
      statusEl.innerHTML = `${escapeHtml(text)}<span class="cd"></span>`;
    }
    liveTick();

    const log = IB.getLog().slice(-150).reverse();
    $('log').innerHTML = log
      .map((e) => `<div class="${e.level}">${new Date(e.t).toLocaleString('tr-TR')} — ${escapeHtml(e.msg)}</div>`)
      .join('');
  }

  // ---------- Seviye tablosu düzenleyici ----------

  const unitOptions = (sel) =>
    IB.LAND_UNITS.map(([id, name]) => `<option value="${id}"${id === sel ? ' selected' : ''}>${escapeHtml(name)}</option>`).join('');

  // ---------- Örslü / örssüz görünüm ----------
  // Tablodaki kayıplar iki ayrı sütunda: örssüz (turuncu, losses) ve örslü (mavi, lossesForge). Anahtar sadece hangisinin
  // gösterildiğini seçer; bot hangisini kullanacağını örsün o anki durumuna göre kendi seçer.
  const VIEW_KEY = 'ikabot.barbar.lossView';
  const TAB_KEY = 'ikabot.barbar.tab';
  const readPref = (k, def) => {
    try {
      return localStorage.getItem(k) || def;
    } catch (e) {
      return def;
    }
  };
  const writePref = (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch (e) {}
  };
  let lossView = readPref(VIEW_KEY, 'plain') === 'forge' ? 'forge' : 'plain';
  let tab = readPref(TAB_KEY, 'rot') === 'tbl' ? 'tbl' : 'rot';
  const isForgeView = () => lossView === 'forge';

  // Gün/saat/dakika (örs planı için uzun süreler).
  const fmtLong = (sec) => {
    sec = Math.max(0, Math.round(sec || 0));
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    return (d ? d + 'g ' : '') + (d || h ? h + 'sa ' : '') + m + 'dk';
  };

  // Birim satırları: sayı düzenlenebilir, kayıp sadece gösterilir (elle girilmez, kullanıcı isteği).
  // known: bu görünümde (örslü/örssüz) o seviyenin kaybı biliniyor mu (bot ölçtü ya da savaş raporundan).
  const unitsHtml = (units, losses, known) =>
    Object.entries(units)
      .map(
        ([id, n]) => `
        <div class="lv-unit" data-u>
          <select data-t="unit">${unitOptions(id)}</select>
          <input type="number" data-t="count" min="0" value="${n}" title="Gidecek sayı">
          ${
            known
              ? `<span class="loss" title="Bu birimden ölmesi beklenen (${isForgeView() ? 'örslü' : 'örssüz'}). Bot ölçer, elle girilmez.">kayıp ${losses[id] || 0}</span>`
              : `<span class="loss none" title="Bu seviye ${isForgeView() ? 'örslü' : 'örssüz'} henüz denenmedi; ilk saldırıda ölçülüp yazılır.">kayıp —</span>`
          }
          <button class="danger" data-a="delUnit" title="Birimi çıkar">✕</button>
        </div>`
      )
      .join('');

  // Birim satırlarını okur; aynı birim iki kez seçildiyse sayıları toplanır.
  function readUnits(el, field = 'count') {
    const units = {};
    for (const u of el.querySelectorAll('[data-u]')) {
      const id = u.querySelector('[data-t="unit"]').value;
      const inp = u.querySelector(`[data-t="${field}"]`);
      units[id] = (units[id] || 0) + ((inp && Number(inp.value)) || 0);
    }
    return units;
  }

  // + birim / ✕ düğmesi: birim listesine ekler ya da çıkarır.
  function editUnits(btn, el, units) {
    if (btn.dataset.a === 'addUnit') {
      const free = IB.LAND_UNITS.find(([id]) => !(id in units));
      if (free) units[free[0]] = 1;
    } else if (btn.dataset.a === 'delUnit') {
      const uEls = [...el.querySelectorAll('[data-u]')];
      delete units[uEls[uEls.indexOf(btn.closest('[data-u]'))].querySelector('[data-t="unit"]').value];
    }
  }

  function levelHtml(r) {
    const forge = isForgeView();
    const kind = forge ? 'örslü' : 'örssüz';
    const losses = (forge ? r.lossesForge : r.losses) || {};
    const m = IB.measuredLosses(r.level, forge);
    // Bot ölçmediyse: eski kayıt / oyunun savaş raporu (örssüz; raporda kimse ölmediyse 0 da bilinir).
    const fromReport = !m && (Object.keys(losses).length > 0 || (!forge && IB.REPORT_LEVELS.has(r.level)));
    const units = unitsHtml(r.units, losses, !!m || fromReport);
    const note = m
      ? `<span class="meas" title="Son ölçüm ${new Date(m.at).toLocaleString('tr-TR')}">${kind} · ${m.count} ölçüm</span>`
      : fromReport
        ? `<span class="meas" title="Bot bu seviyeyi henüz ölçmedi; değer oyunun savaş raporundan / eski kayıttan. Bot saldırınca üzerine yazar.">${kind} · rapordan</span>`
        : `<span class="meas">${kind} · denenmedi</span>`;
    const t = IB.levelTimes(r.level);
    const tm = t
      ? `<span class="tm" title="${escapeHtml(
          [
            `Bu seviyenin ölçülen süreleri (son 3 saldırının ortalaması; ${t.count} saldırı kayıtlı):`,
            `tur (bu seviyenin varışından sonraki seviyenin varışına): ${t.cycle ? fmtLong(t.cycle) : 'henüz yok'}`,
            `yükleme: ${t.load !== null ? IB.fmtDur(t.load) : '?'} · yolculuk: ${t.journey ? IB.fmtDur(t.journey) : '?'}`,
            `savaş: ${t.battle !== null ? IB.fmtDur(t.battle) : '?'} · köyün toparlanması (savaştan sonra): ${t.rebuild ? fmtLong(t.rebuild) : '?'}`,
          ].join('\n')
        )}">⏱ ${t.cycle ? fmtLong(t.cycle) : '…'}</span>`
      : '';
    const lo = IB.learnedLoot(r.level);
    const loot = lo
      ? `<span class="tm" title="Köyün oyunda görülen gerçek kaynağı (son görülme ${new Date(lo.at).toLocaleString('tr-TR')}, ${lo.count} kez). Erken gönderimde ganimet gemisi buna göre hesaplanır.">💰 ${lo.loot}</span>`
      : `<span class="tm" title="Bu seviyenin kaynağı henüz oyunda görülmedi; ilk erken gönderimde gemi wiki tablosuna göre (${IB.villageLoot(r.level)}) gider, köy kurulunca gerçek değer okunup öğrenilir.">💰 ?</span>`;
    return `
      <div class="lv" data-lv data-level="${r.level}">
        <div class="lv-head">
          <b>Seviye ${r.level}</b>
          ${note}
          ${tm}
          ${loot}
          <button class="danger" data-a="delRow" title="Seviyeyi sil">✕</button>
        </div>
        ${units || '<div class="tbl-note err">Bu seviyede asker yok; seviye kullanılamaz.</div>'}
        <div><button data-a="addUnit">+ birim</button></div>
      </div>`;
  }

  // Ekrandaki birimler + kayıtlı kayıplar (kayıp ekranda düzenlenmez; kayıttan aynen alınır, kalkan birimin kaybı düşer).
  function readTable() {
    const stored = new Map(IB.getTable().map((r) => [r.level, r]));
    return [...$('tblRows').querySelectorAll('[data-lv]')].map((el) => {
      const level = Number(el.dataset.level);
      const old = stored.get(level) || {};
      return { level, units: readUnits(el), losses: { ...(old.losses || {}) }, lossesForge: { ...(old.lossesForge || {}) } };
    });
  }

  function tableInfo(rows) {
    const max = IB.maxTableLevel();
    const missing = IB.missingLevels();
    $('tblInfo').classList.toggle('err', !max || missing.length > 0);
    $('tblInfo').textContent = !max
      ? 'Askeri tanımlı seviye yok; rotasyon başlatılamaz.'
      : `Saldırı sadece tablodaki seviyelere gider (son seviye ${max}; köy daha yükseğe çıkınca bekler).` +
        (missing.length ? ` Tabloda olmayan ya da askersiz seviye: ${missing.join(', ')} — köy bu seviyedeyken saldırı gitmez, eklenince devam eder.` : '');
  }

  // Mucizeler kutusu: otomatik basma tikleri ve botun son planı (bkz. Manager.wonderTick).
  function wonderView() {
    if (!M.wonderAuto) return;
    const fi = M.forgeInfo();
    const plans = fi.plans || {};
    for (const [kind, box, msg] of [['forge', 'wForge', 'wForgeMsg'], ['poseidon', 'wPos', 'wPosMsg']]) {
      $(box).checked = M.wonderAuto(kind);
      $(box).disabled = M.passive;
      const p = plans[kind];
      $(msg).textContent = p
        ? `${p.msg} (${new Date(p.at * 1000).toLocaleTimeString('tr-TR')})`
        : 'Henüz plan yok; çalışan rotasyon olunca tapınaklar okunur ve plan çıkarılır.';
      $(msg).className = 'fs' + (p && /ETKİN/.test(p.msg) ? ' on' : '');
    }
  }
  for (const [kind, box] of [['forge', 'wForge'], ['poseidon', 'wPos']])
    $(box).addEventListener('change', () => {
      if (M.passive) return;
      M.setWonderAuto(kind, $(box).checked);
      wonderView();
    });

  // Sabit üst çubuk: örsün oyundan son okunan durumu. Tablo sekmesinde ayrıca örs planı (sadece hesap).
  function forgeView() {
    const fi = M.forgeInfo ? M.forgeInfo() : {};
    const st = fi.state;
    const at = st ? ` (${new Date(st.at * 1000).toLocaleTimeString('tr-TR')} okundu)` : '';
    $('forgeState').className = 'fs' + (st && st.active ? ' on' : '');
    $('forgeState').textContent = !st
      ? 'Örs durumu henüz okunmadı; rotasyon çalışınca tapınak ekranından okunur.'
      : st.error
        ? `Örs durumu okunamadı: ${st.error}${at}. Bu sırada ölçülen kayıplar tabloya yazılmaz.`
        : st.cities === 0
          ? `Örslü adada tapınaklı şehir yok: bütün savaşlar örssüz yazılır${at}.`
          : st.active === null
            ? `Örs durumu tapınak ekranından anlaşılamadı${at}; kayıplar yazılmıyor. 📋 Günlük dökümünü gönder.`
            : st.active
              ? `⚒ Örs şu an ETKİN, bitiş ${new Date(st.until * 1000).toLocaleString('tr-TR')}${at}.`
              : `Örs şu an etkin değil${at}.`;
    $('forgeSwitch').className = 'switch ' + lossView;
    $('tbl').className = 'tbl ' + lossView;
    const n = fi.scan ? fi.scan.cities.length : null;
    const p = IB.forgePlan(n || 0);
    $('tblPlan').textContent =
      'Örs planı (bütün tablo için hesap; otomatik basma Rotasyonlar sekmesindeki Mucizeler kutusunda): ' +
      (p.total
        ? `bütün tablo (1-${p.to}) kesintisiz ~${fmtLong(p.total)} sürüyor (${p.measured}/${p.levels} seviyenin tur süresi ölçüldü, gerisi ölçülenlerin ortalaması). `
        : 'seviyelerin tur süreleri henüz ölçülmedi; bot saldırdıkça seviye seviye ölçülür (⏱). ') +
      (n === null
        ? 'Tapınaklı örs şehirleri henüz taranmadı.'
        : n === 0
          ? 'Örslü adada tapınaklı şehir yok.'
          : `${n} tapınaklı örs şehri ≈ ${fmtLong(p.forgeSec)} örs` +
            (p.from
              ? p.forgeSec >= p.total
                ? ' → bütün tabloya yetiyor.'
                : ` → en son seviyeler için kullanılır: seviye ${p.from}-${p.to}; örslü ~${fmtLong(p.forgeSec)}, örssüz ~${fmtLong(p.total - p.forgeSec)}.`
              : '.'));
  }

  let tableSelfSave = false;
  function saveTable(rows) {
    tableSelfSave = true;
    IB.saveTable(rows);
    tableSelfSave = false;
  }

  function buildTable() {
    const rows = IB.getTable();
    $('tblRows').innerHTML = rows.map(levelHtml).join('');
    tableInfo(rows);
    forgeView();
    const next = nextLevel(rows);
    $('tblAdd').textContent = `+ Seviye ekle (${next})`;
    const passive = M.passive;
    for (const el of $('tbl').querySelectorAll('input, select, button')) el.disabled = passive;
  }

  // Eklenecek sıradaki seviye: tablodaki son seviyenin bir üstü (hiç yoksa 1). Seviye sınırı yok (kullanıcı isteği).
  function nextLevel(rows) {
    const last = rows[rows.length - 1];
    return last ? last.level + 1 : 1;
  }

  // Sekmeler: Rotasyonlar (kartlar + günlük) / Seviye tablosu. Seçilen sekme hatırlanır.
  function showTab(t) {
    tab = t;
    writePref(TAB_KEY, t);
    for (const b of root.querySelectorAll('.tabs button')) b.classList.toggle('on', b.dataset.tab === t);
    $('tabRot').style.display = t === 'rot' ? 'grid' : 'none';
    $('tbl').style.display = t === 'tbl' ? 'grid' : 'none';
    $('forgeBar').style.display = t === 'tbl' ? 'grid' : 'none';
    if (t === 'tbl') buildTable();
  }
  for (const b of root.querySelectorAll('.tabs button')) b.addEventListener('click', () => showTab(b.dataset.tab));
  for (const b of root.querySelectorAll('#forgeSwitch button'))
    b.addEventListener('click', () => {
      lossView = b.dataset.mode === 'forge' ? 'forge' : 'plain';
      writePref(VIEW_KEY, lossView);
      buildTable();
    });

  $('tblRows').addEventListener('change', () => {
    if (M.passive) return;
    saveTable(readTable());
    tableInfo(IB.getTable());
  });

  $('tblRows').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-a]');
    if (!btn || M.passive) return;
    const lvEl = btn.closest('[data-lv]');
    const idx = [...$('tblRows').querySelectorAll('[data-lv]')].indexOf(lvEl);
    const rows = readTable();
    const row = rows[idx];
    if (btn.dataset.a === 'delRow') {
      if (!window.confirm(`Seviye ${row.level} tablodan silinsin mi?`)) return;
      rows.splice(idx, 1);
    } else editUnits(btn, lvEl, row.units);
    saveTable(rows);
    buildTable();
  });

  $('tblAdd').addEventListener('click', () => {
    if (M.passive) return;
    const rows = IB.getTable();
    const level = nextLevel(rows);
    const last = rows[rows.length - 1];
    // Yeni seviye bir öncekinin askerleriyle başlar; kaybı o seviyeye ilk saldırıda ölçülür.
    rows.push({ level, units: last ? { ...last.units } : { [IB.HOPLITE]: 1 }, losses: {} });
    saveTable(rows);
    buildTable();
  });

  $('tblReset').addEventListener('click', () => {
    if (M.passive) return;
    if (!window.confirm('Seviye tablosu varsayılan değerlere dönsün mü? Yaptığın tüm değişiklikler silinir.')) return;
    tableSelfSave = true;
    IB.resetTable();
    tableSelfSave = false;
    buildTable();
  });

  // Başka sekmede değişirse yeniden kur (kendi kaydımızda kurulum yukarıda gerektiğinde yapılır).
  IB.onTableChange(() => {
    if (!tableSelfSave && tab === 'tbl') buildTable();
  });

  $('head').addEventListener('click', () => {
    $('panel').classList.toggle('collapsed');
    $('toggle').textContent = $('panel').classList.contains('collapsed') ? '▲' : '▼';
    try { localStorage.setItem('ikabot.panelOpen', $('panel').classList.contains('collapsed') ? '0' : '1'); } catch (e) {}
  });
  // Tik başlıkta: tıklamak paneli açıp kapamasın.
  $('onoffLbl').addEventListener('click', (e) => e.stopPropagation());
  $('onoff').addEventListener('change', () => {
    const pause = !$('onoff').checked;
    IB.setPaused('barbar', pause);
    IB.log(pause ? 'Barbar botu duraklatıldı; ayarlar ve kayıtlar korunuyor. Diğer botlar etkilenmez.' : 'Barbar botu devam ettirildi; kaldığı yerden sürüyor.');
    render();
  });
  IB.onPauseChange((bot) => { if (bot === 'barbar') render(); });
  $('add').addEventListener('click', () => { M.add(); render(); });
  $('notifyBtn').addEventListener('click', () => Notification.requestPermission().then(render));

  IB.onChange(render);
  setInterval(render, 5000);
  // Örs durumu/planı tablo sekmesi açıkken yarım dakikada bir tazelenir (tablo yeniden kurulmaz, düzenleme bozulmaz).
  setInterval(() => {
    if (tab === 'tbl') forgeView();
  }, 30000);
  showTab(tab);
  try {
    if (localStorage.getItem('ikabot.panelOpen') === '1') {
      $('panel').classList.remove('collapsed');
      $('toggle').textContent = '▼';
    }
  } catch (e) {}
  liveTick = IB.live.attach(root, () => {
    const cur = M.current === 'stock' ? 'asker havuzu' : M.current === 'wonder' ? 'mucize planı' : M.current ? (M.get(M.current) || {}).label : null;
    return {
      paused: IB.isPaused('barbar'),
      passive: M.passive,
      running: M.rotations.some((r) => r.running),
      status: "Çalışan rotasyon yok; kartta Başlat'a bas.",
      current: cur,
      items: M.rotations.filter((r) => r.running).map((r) => ({ label: r.label, status: r.st.status, nextAt: r.st.nextAt })),
    };
  }, 'barbar');
  render();
})();
