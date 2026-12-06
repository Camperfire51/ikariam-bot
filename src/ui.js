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
    .lv input[data-t="loss"] { width:42px; }
    .lv select { width:auto; flex:1; }
    .lv button { padding:1px 6px; }
    ${IB.live.CSS}
  </style>
  <div class="panel collapsed" id="panel">
    <div class="head" id="head"><span class="dot" id="dot"></span><b id="headTitle">Barbar Rotasyonu</b><label class="onoff" id="onoffLbl" title="Bütün barbar botunun ana anahtarı. Açıkken kartında Başlat'a basılmış her rotasyon sürekli çalışır; sorun çıkarsa durmaz, tekrar tekrar dener. Kapatınca sadece barbar botu durur, diğer botlar çalışmaya devam eder. Hiçbir kayıt silinmez, açınca kaldığı yerden devam eder."><input type="checkbox" id="onoff"> Açık</label><span id="toggle">▲</span></div>${IB.live.HTML}
    <div class="body">
      <div class="row">
        <button id="add">+ Rotasyon ekle</button>
        <button id="notifyBtn">Bildirimlere izin ver</button>
        <button id="tableBtn">Seviye tablosu ▸</button>
      </div>
      <div class="status" id="passiveNote" style="display:none">Bot başka bir sekmede çalışıyor. Bu sekme sadece durumu gösterir; ayarları çalışan sekmeden yap.</div>
      <div class="tbl" id="tbl" style="display:none">
        <div class="tbl-note">Askerler köy tipine göre aralık aralık girilir (1-9, 10-19, 20-29; 30-39 ve üstü şimdilik kapalı; her aralıkta köyün kralı, savaş alanı ve birlikleri değişir). Aralığın bütün seviyelerine tam olarak buradaki askerler gider, bu yüzden aralığın son seviyesini rahat kesecek kadar yaz. Kayıp: her birimin yanında, o birimden saldırı başına ölmesi beklenen sayı. Bunu bot kendisi doldurur: her saldırının askerleri dönerken kaç tanesinin öldüğünü oyundan ölçer ve aralığın son 5 ölçümünün en büyüğünü yazar; asker havuzu ölecekleri buna göre önceden basar. Elle de değiştirebilirsin, sonraki ölçüm üzerine yazar. Gemi sayısı otomatik: askerlerin yükü + köydeki kaynak (köy ayaktaysa oyundan; erken gönderimde köy henüz kurulmadığı için o seviyenin kaynağı hazır tablodan). Boşta o kadar gemi yoksa boştakilerin hepsiyle gidilir. Değişiklikler hemen kaydedilir, çalışan rotasyonlar bir sonraki turda yeni değerleri kullanır.</div>
        <div class="tbl-note"><b>Köyde kalan mal:</b> saldırıdan sonra köyde kaynak kaldıysa askerler dönünce her zaman şahmerdan taktiği uygulanır: önce 1 şahmerdan gider (köyün süresini uzatır, sonra geri döner; yenisi basılmaz), 60-90 sn sonra 30 hoplit + 12 havan topu kalan malın tamamını alacak kadar gemiyle gider; gönderilir gönderilmez ölecek hoplitlerin yerine 3 hoplit basılır. Gemi yetmezse dönünce bu tur tekrarlanır. Sayılar sabittir, değiştirilemez. Şahmerdan bir köy seviyesi için yalnız 1 kez gönderilir.</div>
        <div class="tbl-note" id="tblInfo"></div>
        <div id="tblRows" style="display:grid;gap:5px"></div>
        <div class="row">
          <button id="tblAdd">+ Aralık ekle</button>
          <button class="danger" id="tblReset">Varsayılana dön</button>
        </div>
      </div>
      <div id="cards" style="display:grid;gap:8px"></div>
      <div class="log" id="log"></div>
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

  // losses verilirse her birimin yanında "kayıp" kutusu da olur.
  const unitsHtml = (units, losses) =>
    Object.entries(units)
      .map(
        ([id, n]) => `
        <div class="lv-unit" data-u>
          <select data-t="unit">${unitOptions(id)}</select>
          <input type="number" data-t="count" min="0" value="${n}" title="Gidecek sayı">
          ${losses ? `<span>kayıp</span><input type="number" data-t="loss" min="0" value="${losses[id] || 0}" title="Bu birimden saldırı başına ölmesi beklenen. Bot her saldırıdan sonra oyundan ölçüp otomatik doldurur (son 5 ölçümün en büyüğü); asker havuzu bu kadar fazladan basar.">` : ''}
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

  function tierHtml(r) {
    const units = unitsHtml(r.units, r.losses);
    const m = IB.measuredLosses(r.from);
    const note = m
      ? `<span title="Kayıplar bot tarafından oyundan ölçülüp yazılıyor (son ${IB.LOSS_SAMPLES} ölçümün en büyüğü)">kayıp: ${m.count} ölçüm</span>`
      : '<span title="Bu aralıkta henüz saldırı dönmedi; ilk saldırının askerleri dönerken kayıp ölçülüp yazılır">kayıp henüz ölçülmedi</span>';
    return `
      <div class="lv" data-lv data-from="${r.from}">
        <div class="lv-head">
          <b>Seviye ${IB.tierLabel(r.from)}</b>
          ${note}
          <button class="danger" data-a="delRow" title="Aralığı sil">✕</button>
        </div>
        ${units || '<div class="tbl-note err">Bu aralıkta asker yok; aralık kullanılamaz.</div>'}
        <div><button data-a="addUnit">+ birim</button></div>
      </div>`;
  }

  function readTable() {
    return [...$('tblRows').querySelectorAll('[data-lv]')].map((el) => ({
      from: Number(el.dataset.from),
      units: readUnits(el),
      losses: readUnits(el, 'loss'),
    }));
  }

  function tableInfo(rows) {
    const max = IB.maxTableLevel();
    const unused = rows.filter((r) => r.from > max && Object.keys(r.units).length).map((r) => IB.tierLabel(r.from));
    $('tblInfo').classList.toggle('err', !max || unused.length > 0);
    $('tblInfo').textContent = !max
      ? '1-9 aralığı tanımlı değil (ya da askeri yok); rotasyon başlatılamaz.'
      : `Rotasyonlar seviye 1-${max} arasında çalışır (tablodaki son seviyeye kadar vurulur).` +
        (unused.length ? ` Arada eksik ya da askersiz aralık olduğu için ${unused.join(', ')} kullanılmaz.` : '');
  }

  let tableSelfSave = false;
  function saveTable(rows) {
    tableSelfSave = true;
    IB.saveTable(rows);
    tableSelfSave = false;
  }

  function buildTable() {
    const rows = IB.getTable();
    $('tblRows').innerHTML = rows.map(tierHtml).join('');
    tableInfo(rows);
    const next = nextTier(rows);
    $('tblAdd').textContent = next ? `+ Aralık ekle (${IB.tierLabel(next)})` : '+ Aralık ekle';
    const passive = M.passive;
    for (const el of $('tbl').querySelectorAll('input, select, button')) el.disabled = passive;
    if (!next) $('tblAdd').disabled = true;
  }

  // Eklenecek sıradaki aralık: tablodaki son aralığın bir üstü (hiç yoksa 1-9).
  function nextTier(rows) {
    const last = rows[rows.length - 1];
    if (!last) return 1;
    return IB.TIER_STARTS.find((s) => s > last.from) || null;
  }

  $('tableBtn').addEventListener('click', () => {
    const open = $('tbl').style.display === 'none';
    $('tbl').style.display = open ? 'grid' : 'none';
    $('tableBtn').textContent = open ? 'Seviye tablosu ▾' : 'Seviye tablosu ▸';
    if (open) buildTable();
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
      if (!window.confirm(`Seviye ${IB.tierLabel(row.from)} aralığı tablodan silinsin mi?`)) return;
      rows.splice(idx, 1);
    } else editUnits(btn, lvEl, row.units);
    saveTable(rows);
    buildTable();
  });

  $('tblAdd').addEventListener('click', () => {
    if (M.passive) return;
    const rows = IB.getTable();
    const from = nextTier(rows);
    if (!from) return;
    const last = rows[rows.length - 1];
    rows.push(
      last
        ? { from, units: { ...last.units }, losses: { ...last.losses } }
        : { from, units: { [IB.HOPLITE]: 1 }, losses: {} }
    );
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
    if (!tableSelfSave && $('tbl').style.display !== 'none') buildTable();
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
  try {
    if (localStorage.getItem('ikabot.panelOpen') === '1') {
      $('panel').classList.remove('collapsed');
      $('toggle').textContent = '▼';
    }
  } catch (e) {}
  liveTick = IB.live.attach(root, () => {
    const cur = M.current === 'stock' ? 'asker havuzu' : M.current ? (M.get(M.current) || {}).label : null;
    return {
      paused: IB.isPaused('barbar'),
      passive: M.passive,
      running: M.rotations.some((r) => r.running),
      status: "Çalışan rotasyon yok; kartta Başlat'a bas.",
      current: cur,
      items: M.rotations.filter((r) => r.running).map((r) => ({ label: r.label, status: r.st.status, nextAt: r.st.nextAt })),
    };
  });
  render();
})();
