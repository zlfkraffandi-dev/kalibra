'use strict';
const $ = id => document.getElementById(id);
const T = window.__TAURI__;
const win = T && T.window.getCurrentWindow();

// ---------- backend ----------
// DDC/CI tidak tahan perintah bersamaan: semua panggilan monitor diantre satu per satu.
let chain = Promise.resolve();
const serial = f => { const p = chain.then(f); chain = p.catch(() => {}); return p; };

const api = T ? {
  list: () => serial(() => T.core.invoke('list_monitors')), // list juga membaca DDC/CI
  getVcp: (device, code) => serial(() => T.core.invoke('get_vcp', { device, code })),
  setVcp: (device, code, value) => serial(() => T.core.invoke('set_vcp', { device, code, value })),
  setRamp: (device, ramp) => T.core.invoke('set_ramp', { device, ramp }),
  saveFile: (name, bytes) => T.core.invoke('save_file', { name, bytes: Array.from(bytes) }),
  getVibrance: device => T.core.invoke('get_vibrance', { device }),
  setVibrance: (device, level) => T.core.invoke('set_vibrance', { device, level }),
  setSaturation: value => T.core.invoke('set_saturation', { value }),
  getAppPrefs: () => T.core.invoke('get_app_prefs'),
  setCloseToTray: enabled => T.core.invoke('set_close_to_tray', { enabled }),
  setAutostart: enabled => T.core.invoke('set_autostart', { enabled }),
  quitApp: () => T.core.invoke('quit_app'),
} : mockApi();

// Dipakai saat index.html dibuka di browser biasa (pratinjau desain tanpa Tauri).
function mockApi() {
  const vcp = { 16: 70, 18: 60, 22: 100, 24: 100, 26: 100, 135: 50, 138: 50 };
  let vib = 50, closeToTray = true, autostart = true;
  const wait = v => new Promise(r => setTimeout(() => r(v), 120));
  return {
    list: () => wait([
      { id: 'mock-1', device: '\\\\.\\DISPLAY1', name: 'Pratinjau browser', primary: true, width: 2560, height: 1440, ddc: true },
      { id: 'mock-2', device: '\\\\.\\DISPLAY2', name: 'Monitor kedua', primary: false, width: 1920, height: 1080, ddc: false },
    ]),
    getVcp: (dev, code) => dev.endsWith('1') && code in vcp ? wait({ current: vcp[code], max: 100 }) : Promise.reject('VCP tidak didukung'),
    setVcp: (dev, code, v) => { vcp[code] = v; return wait(); },
    setRamp: () => wait(),
    getVibrance: dev => dev.endsWith('1') ? wait({ current: vib, min: 0, max: 100, default: 50 }) : Promise.reject('Monitor ini tidak terhubung ke GPU NVIDIA'),
    setVibrance: (dev, v) => { vib = v; return wait(); },
    setSaturation: () => wait(),
    getAppPrefs: () => wait({ closeToTray, autostart }),
    setCloseToTray: v => { closeToTray = v; return wait(); },
    setAutostart: v => { autostart = v; return wait(v); },
    quitApp: () => wait(),
    saveFile: (name, bytes) => {
      const a = el('a', { href: URL.createObjectURL(new Blob([bytes], { type: 'image/png' })), download: name });
      a.click(); return wait('Downloads/' + name);
    },
  };
}

// ---------- langkah panduan ----------
const SOLIDS = [['Putih', '#ffffff'], ['Hitam', '#000000'], ['Merah', '#ff0000'], ['Hijau', '#00ff00'], ['Biru', '#0000ff'], ['Abu 50%', '#808080']];
const STEPS = [
  { id: 'start', label: 'Persiapan', title: 'Sebelum mulai', next: 'Mulai kalibrasi',
    lead: 'Hasil kalibrasi visual bergantung pada kondisi monitor dan ruangan. Pastikan hal-hal ini sudah beres.',
    checklist: ['Monitor sudah menyala minimal 30 menit', 'Mode gambar Standard atau Custom, yang mengizinkan brightness, contrast, dan gain RGB diubah', 'Night light, HDR, dan dynamic contrast dimatikan', 'Lampu ruangan seperti saat kamu biasa bekerja'] },
  { id: 'black', label: 'Level hitam', title: 'Level hitam', draw: 'black', hw: [[0x10, 'Brightness']],
    lead: 'Atur brightness sampai latar tetap hitam pekat dan sebanyak mungkin kotak terlihat. Kotak 1 dan 2 boleh nyaris hilang.',
    good: 'Latar hitam pekat, kotak 3 ke atas terlihat, kotak 1 dan 2 samar.',
    bad: 'Latar tampak abu-abu: brightness terlalu tinggi. Banyak kotak hilang: terlalu rendah, detail gelap lenyap.' },
  { id: 'white', label: 'Level putih', title: 'Level putih', draw: 'white', hw: [[0x12, 'Contrast']],
    lead: 'Naikkan contrast setinggi mungkin selama kotak-kotak terang masih terpisah dari latar putih.',
    good: 'Kotak sampai 252 atau lebih masih bisa dibedakan dari latar.',
    bad: 'Kotak terang menyatu dengan latar: contrast terlalu tinggi dan detail terang terpotong.',
    note: 'Brightness dan contrast saling memengaruhi. Kembali ke level hitam sekali lagi setelah ini.' },
  { id: 'gamma', label: 'Gamma', title: 'Gamma', draw: 'gamma', sw: ['gamma'],
    lead: 'Mundur sedikit atau sipitkan mata. Geser slider sampai kotak γ 2.2 paling menyatu dengan latar bergaris.',
    good: 'Kotak γ 2.2 hilang ke dalam garis di keempat baris.',
    bad: 'Merah, hijau, dan biru menyatu di kolom yang berbeda: nada tengah akan berona.',
    note: 'Nilai slider adalah gamma asli monitormu. 2.20 berarti tanpa koreksi. Kalau menu monitor punya setelan Gamma, coba itu dulu.' },
  { id: 'balance', label: 'White balance', title: 'White balance', draw: 'neutral',
    hw: [[0x16, 'Gain merah'], [0x18, 'Gain hijau'], [0x1A, 'Gain biru']], sw: ['r', 'g', 'b'],
    lead: 'Semua kolom harus abu-abu netral. Turunkan gain warna yang terasa berlebih. Pakai setelan monitor dulu; koreksi software hanya kalau monitor tidak mendukung.',
    good: 'Abu-abu tanpa rona dari kolom tergelap sampai putih.',
    bad: 'Kolom terasa kebiruan, kemerahan, atau kehijauan.',
    note: 'Kalau monitor punya preset 6500K atau sRGB, mulai dari preset itu.' },
  { id: 'ramp', label: 'Gradasi', title: 'Gradasi', draw: 'ramps',
    lead: 'Setiap gradasi harus mulus dari hitam sampai penuh, tanpa pita atau lompatan warna.',
    good: '32 tingkat abu-abu di baris bawah terpisah semua.',
    bad: 'Pita tegas (banding) atau rona yang berubah di tengah gradasi.',
    note: 'Banding parah biasanya datang dari koreksi gamma yang terlalu jauh atau panel 6-bit.' },
  { id: 'color', label: 'Warna', title: 'Warna dan saturasi', draw: 'color', hw: [[0x8A, 'Saturasi monitor']],
    lead: 'Warna harus jelas tanpa terlihat seperti neon. Tiga tingkat di setiap kolom harus terlihat berbeda.',
    good: 'Kuning bersih, putih tanpa rona, tingkat 25% masih terlihat.',
    bad: 'Warna menyala berlebihan, atau tingkat terbawah hilang ke hitam.' },
  { id: 'sharp', label: 'Ketajaman', title: 'Ketajaman', draw: 'sharp', hw: [[0x87, 'Sharpness']],
    lead: 'Garis 1 piksel harus rata dan tegas. Dari jauh, area bergaris terlihat seperti abu-abu polos.',
    good: 'Tepi garis bersih, teks 9 px masih terbaca.',
    bad: 'Halo terang di tepi teks: sharpness terlalu tinggi. Blur: resolusi Windows bukan resolusi native.' },
  { id: 'pixels', label: 'Piksel mati', title: 'Piksel mati dan keseragaman', draw: 'solid', solids: true,
    hint: 'Klik pola atau tekan Spasi untuk ganti warna',
    lead: 'Masuk layar penuh, lalu periksa setiap warna dari dekat.',
    list: [['Piksel mati', 'titik yang tidak ikut berubah warna'], ['Backlight bleed', 'cahaya bocor di tepi saat layar hitam; cek dengan lampu redup'], ['Keseragaman', 'area yang lebih gelap atau berwarna di layar putih dan abu-abu']] },
  { id: 'done', label: 'Selesai', title: 'Selesai', next: 'Kalibrasi ulang',
    lead: 'Setelan hardware tersimpan di monitor itu sendiri. Koreksi software, vibrance, dan saturasi layar tetap aktif selama Kalibra berjalan di system tray dan dipasang otomatis saat Windows menyala.' },
];

// ---------- setelan ----------
const pct = v => (v * 100).toFixed(1) + '%';
const signed = (v, f) => (v > 0 ? '+' : v < 0 ? '−' : '') + f(Math.abs(v));
const SW = {
  gamma: { label: 'Gamma monitor', min: 1.6, max: 3.0, step: 0.01, def: 2.2, fmt: v => v.toFixed(2) },
  bright: { label: 'Brightness (GPU)', min: -0.1, max: 0.1, step: 0.005, def: 0, fmt: v => signed(v, pct) },
  contrast: { label: 'Contrast (GPU)', min: 0.8, max: 1.1, step: 0.005, def: 1, fmt: pct },
  temp: { label: 'Suhu warna', min: 4500, max: 8000, step: 50, def: 6500, fmt: v => v + ' K' },
  r: { label: 'Gain merah (GPU)', min: 0.8, max: 1, step: 0.005, def: 1, fmt: pct },
  g: { label: 'Gain hijau (GPU)', min: 0.8, max: 1, step: 0.005, def: 1, fmt: pct },
  b: { label: 'Gain biru (GPU)', min: 0.8, max: 1, step: 0.005, def: 1, fmt: pct },
  gr: { label: 'Gamma merah', min: -0.3, max: 0.3, step: 0.01, def: 0, fmt: v => signed(v, x => x.toFixed(2)) },
  gg: { label: 'Gamma hijau', min: -0.3, max: 0.3, step: 0.01, def: 0, fmt: v => signed(v, x => x.toFixed(2)) },
  gb: { label: 'Gamma biru', min: -0.3, max: 0.3, step: 0.01, def: 0, fmt: v => signed(v, x => x.toFixed(2)) },
};
const DEF_SW = Object.fromEntries(Object.entries(SW).map(([k, d]) => [k, d.def]));
const isIdentity = sw => Object.keys(SW).every(k => sw[k] === SW[k].def);

// Semua kontrol DDC/CI yang umum (kode VCP MCCS).
const HW_ALL = [[0x10, 'Brightness'], [0x12, 'Contrast'], [0x16, 'Gain merah'], [0x18, 'Gain hijau'], [0x1A, 'Gain biru'],
  [0x6C, 'Black level merah'], [0x6E, 'Black level hijau'], [0x70, 'Black level biru'], [0x8A, 'Saturasi monitor'], [0x90, 'Hue'], [0x87, 'Sharpness']];

// Suhu warna -> pengali RGB relatif terhadap 6500K (aproksimasi Tanner Helland), kanal terkuat = 1.
function kelvinRgb(k) {
  const t = k / 100, c = v => Math.min(255, Math.max(0, v));
  return [
    t <= 66 ? 255 : c(329.698727446 * Math.pow(t - 60, -0.1332047592)),
    c(t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492)),
    t >= 66 ? 255 : t <= 19 ? 0 : c(138.5177312231 * Math.log(t - 10) - 305.0447927307),
  ];
}
function tempGains(k) {
  const a = kelvinRgb(k), d = kelvinRgb(6500), m = a.map((v, i) => v / d[i]), mx = Math.max(...m);
  return m.map(v => v / mx);
}
const rampOf = sw => {
  const t = tempGains(sw.temp);
  return { gamma: sw.gamma, channelGamma: [sw.gr, sw.gg, sw.gb], brightness: sw.bright, contrast: sw.contrast, gains: [sw.r * t[0], sw.g * t[1], sw.b * t[2]] };
};

// ---------- state ----------
let monitors = [], mon = null, step = 0, solid = 0, token = 0, mode = 'guide';
const checked = new Set();
const hwSeen = {}; // nilai DDC terakhir per monitor: { device: { code: [label, value, max] } }
const hwMissing = {}; // kode VCP yang tidak didukung per monitor: { device: Set }

const storeKey = m => 'kalibra:' + m.id;
function readJson(key, def) { try { return JSON.parse(localStorage.getItem(key)) ?? def; } catch { return def; } }
function writeJson(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch {} }
function load(m) {
  const s = readJson(storeKey(m), {});
  return { done: s.done || [], sw: { ...DEF_SW, ...s.sw } };
}
const save = (m, data) => writeJson(storeKey(m), data);
// Saturasi = matriks layar penuh Windows (satu nilai untuk semua monitor); vibrance = driver NVIDIA per monitor.
const getSat = () => readJson('kalibra:sat', 1);
const getVib = m => readJson('kalibra:vib:' + m.id, null);
const vibSeen = {}; // { device: {current,min,max,default} | 'none' }
const appPrefs = { closeToTray: readJson('kalibra:closeToTray', true), autostart: false };

const studio = { source: 'photo', fit: 'fit', bg: 'black', split: false, ...readJson('kalibra:studio', {}) };
const saveStudio = () => writeJson('kalibra:studio', { source: studio.source, fit: studio.fit, bg: studio.bg, split: studio.split });
let photos = [], photoIdx = 0;

// ---------- util ----------
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}
const debounce = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
let toastT;
function toast(msg) {
  const t = $('toast'); t.textContent = String(msg); t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3600);
}
const CHECK = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-5"/></svg>';
// Kontrol segmen memperbarui tombolnya sendiri, tanpa membangun ulang panel (fokus keyboard tetap).
const segmented = (label, opts, cur, onPick) => {
  const seg = el('div', { class: 'seg', role: 'group', 'aria-label': label });
  seg.append(...opts.map(([v, text, extra = {}]) => el('button', { class: v === cur ? 'on' : '', 'aria-pressed': v === cur ? 'true' : 'false', ...extra,
    onclick: e => {
      for (const b of seg.children) { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-pressed', b === e.currentTarget); }
      onPick(v);
    } }, text)));
  return seg;
};

// ---------- slider ----------
function slider({ label, min, max, step = 1, value, fmt = String, onInput, def }) {
  const id = 'c' + Math.random().toString(36).slice(2, 8);
  const out = el('output', { for: id, 'aria-live': 'off' });
  const input = el('input', { type: 'range', id, min, max, step });
  const root = el('div', { class: 'ctl' }, el('div', { class: 'ctl-top' }, el('label', { for: id }, label), out), input);
  const paint = () => {
    const v = +input.value;
    out.textContent = fmt(v);
    input.setAttribute('aria-valuetext', fmt(v));
    // Slider dua arah (min < 0 < max) terisi dari titik nol, bukan dari kiri.
    const at = x => ((x - min) / (max - min) * 100) + '%', zero = min < 0 && max > 0 ? 0 : min;
    input.style.setProperty('--a', at(Math.min(zero, v)));
    input.style.setProperty('--p', at(Math.max(zero, v)));
    root.classList.toggle('changed', def != null && v !== def);
  };
  input.addEventListener('input', () => { paint(); onInput && onInput(+input.value); });
  // Klik ganda pada slider = kembali ke nilai bawaan.
  if (def != null) input.addEventListener('dblclick', () => { input.value = def; input.dispatchEvent(new Event('input')); });
  const set = v => { input.value = v; paint(); };
  if (value != null) set(value);
  return { root, input, set };
}

// ---------- rail ----------
function renderRail() {
  const data = mon ? load(mon) : { done: [] };
  $('studioBtn').classList.toggle('active', mode === 'studio');
  $('studioBtn').setAttribute('aria-current', mode === 'studio' ? 'page' : 'false');
  $('steps').replaceChildren(...STEPS.map((s, i) => {
    const done = data.done.includes(s.id), act = mode === 'guide' && i === step;
    const b = el('button', { class: 'step' + (act ? ' active' : '') + (done ? ' done' : ''), 'aria-current': act ? 'step' : false, onclick: () => go(i) },
      el('span', { class: 'num' }, String(i + 1).padStart(2, '0')),
      el('span', { class: 'lbl' }, s.label));
    const mark = el('span', { class: 'mark' }); if (done) mark.innerHTML = CHECK;
    b.append(mark);
    return el('li', { style: `--i:${i + 1}` }, b);
  }));
  $('railFoot').replaceChildren(mon ? el('div', { class: 'mon-card' },
    el('div', { class: 'mon-name' }, mon.name),
    el('div', { class: 'mon-meta' }, `${mon.width} × ${mon.height}${mon.primary ? '  ·  utama' : ''}`),
    el('div', { class: 'chip' + (mon.ddc ? ' on' : '') }, mon.ddc ? 'DDC/CI aktif' : 'DDC/CI tidak tersedia')) : '');
}

// ---------- stage ----------
const SOURCES = [['photo', 'Foto'], ['black', 'Hitam'], ['white', 'Putih'], ['gamma', 'Gamma'], ['neutral', 'Netral'], ['ramps', 'Gradasi'], ['color', 'Warna'], ['sharp', 'Tajam']];
const drawKey = () => mode === 'studio' ? (studio.source === 'photo' ? null : studio.source) : STEPS[step].draw;
const canFs = () => mode === 'studio' || !!STEPS[step].draw;

function renderStage() {
  const page = $('stagePage'), frame = $('frame'), isStudio = mode === 'studio';
  const s = STEPS[step], photo = isStudio && studio.source === 'photo';
  frame.classList.toggle('page', !isStudio && !s.draw);
  frame.classList.toggle('photo', photo);
  frame.dataset.bg = photo ? studio.bg : '';
  $('stageHint').textContent = isStudio ? '' : s.hint || '';
  $('fsBtn').hidden = !canFs();
  if (photo) { page.replaceChildren(); renderPhoto(); return; }
  $('photoView').replaceChildren();
  if (drawKey()) { page.replaceChildren(); drawPattern(); return; }
  if (s.id === 'start') page.replaceChildren(welcome());
  if (s.id === 'done') page.replaceChildren(summary());
}

function welcome() {
  return el('div', { class: 'welcome' },
    el('p', { class: 'eyebrow' }, 'Kalibra'),
    el('h1', {}, 'Kalibrasi monitor langsung dari aplikasi'),
    el('p', { class: 'sub' }, 'Delapan pola uji untuk brightness, contrast, gamma, warna, dan ketajaman. Kalau monitormu mendukung DDC/CI, setelannya diatur dari slider di sini, tanpa menekan tombol monitor.'),
    el('div', { class: 'w-actions' },
      el('button', { class: 'btn primary', onclick: () => go(1) }, 'Mulai panduan'),
      el('button', { class: 'btn ghost', onclick: openStudio }, 'Buka pengaturan lengkap')),
    el('h2', { class: 'w-h' }, 'Monitor terdeteksi'),
    el('div', { class: 'mon-grid' }, monitors.map((m, i) => el('button', {
      class: 'mon-tile' + (m === mon ? ' sel' : ''), 'aria-pressed': m === mon ? 'true' : 'false',
      onclick: () => selectMonitor(i),
    },
      monitorGlyph(m),
      el('span', { class: 't-name' }, m.name),
      el('span', { class: 't-meta' }, `${m.width} × ${m.height}${m.primary ? ' · utama' : ''}`),
      el('span', { class: 'chip' + (m.ddc ? ' on' : '') }, m.ddc ? 'Diatur dari aplikasi' : 'Atur lewat tombol monitor')))),
    el('h2', { class: 'w-h' }, 'Pemeriksaan'),
    el('div', { class: 'thumbs' }, STEPS.map((s, i) => s.draw && el('button', { class: 'thumb', onclick: () => go(i) },
      thumb(s.draw), el('span', {}, el('span', { class: 'mono' }, String(i + 1).padStart(2, '0')), s.label)))));
}

function thumb(key) {
  const c = el('canvas', { 'aria-hidden': 'true' }), d = window.devicePixelRatio || 1;
  c.width = Math.round(176 * d); c.height = Math.round(110 * d);
  Patterns.draw[key](c.getContext('2d'), c.width, c.height, d * 0.5, SOLIDS[0][1]);
  return c;
}

function monitorGlyph(m) {
  // Bingkai monitor dengan rasio aspek aslinya.
  const w = 64, h = Math.round(w * m.height / m.width);
  const g = el('span', { class: 'glyph', 'aria-hidden': 'true' });
  g.innerHTML = `<svg viewBox="0 0 72 60" width="72" height="60"><rect x="${(72 - w) / 2}" y="${(46 - h) / 2}" width="${w}" height="${h}" rx="3"/><path d="M30 52h12M36 ${(46 + h) / 2}v6"/></svg>`;
  return g;
}

function summary() {
  const data = load(mon), seen = Object.values(hwSeen[mon.device] || {});
  const rows = [
    ...seen.map(([label, v, max]) => [label, max === 100 ? String(v) : `${v} / ${max}`, 'Monitor']),
    ...Object.entries(SW).filter(([k]) => data.sw[k] !== SW[k].def).map(([k, d]) => [d.label, d.fmt(data.sw[k]), 'Software']),
    ...(getSat() !== 1 ? [['Saturasi layar', SAT.fmt(getSat()), 'Windows']] : []),
    ...(getVib(mon) != null ? [['Vibrance', getVib(mon) + '%', 'NVIDIA']] : []),
  ];
  const doneCount = data.done.filter(id => id !== 'start' && id !== 'done').length;
  return el('div', { class: 'welcome' },
    el('p', { class: 'eyebrow' }, mon.name),
    el('h1', {}, doneCount ? `${doneCount} dari 8 pemeriksaan selesai` : 'Belum ada pemeriksaan selesai'),
    el('p', { class: 'sub' }, rows.length ? 'Nilai terakhir yang dibaca atau diatur dari aplikasi:' : 'Belum ada setelan yang dibaca atau diatur dari aplikasi. Setelan lewat tombol monitor tetap tersimpan di monitor.'),
    rows.length ? el('table', { class: 'sum' },
      el('tbody', {}, rows.map(r => el('tr', {}, el('th', {}, r[0]), el('td', { class: 'mono' }, r[1]), el('td', { class: 'src' }, r[2]))))) : '');
}

// ---------- foto ----------
function renderPhoto() {
  const view = $('photoView'), d = window.devicePixelRatio || 1;
  view.dataset.fit = studio.fit;
  if (!photos.length) { view.replaceChildren(); return; }
  photoIdx = Math.min(photoIdx, photos.length - 1);
  const shown = studio.split && photos.length > 1 ? [photoIdx, (photoIdx + 1) % photos.length] : [photoIdx];
  view.classList.toggle('split', shown.length > 1);
  view.replaceChildren(...shown.map((i, n) => {
    const p = photos[i];
    const img = el('img', { src: p.url, alt: p.name, draggable: 'false' });
    // 1:1 = satu piksel foto tepat satu piksel monitor.
    if (studio.fit === '1:1') { img.style.width = p.w / d + 'px'; img.style.height = p.h / d + 'px'; }
    const kb = studio.fit === '1:1' ? { tabindex: '0', 'aria-label': `${p.name}, ukuran asli. Gunakan tombol panah untuk menggeser.` } : {};
    return el('div', { class: 'pane', ...kb }, img,
      el('span', { class: 'pane-tag' }, shown.length > 1 ? `${'AB'[n]}  ·  ${p.name}` : p.name));
  }));
}

function addFiles(files) {
  const imgs = [...files].filter(f => f.type.startsWith('image/'));
  if (!imgs.length) return toast('Pilih file gambar (JPG, PNG, WebP, ...)');
  let pending = imgs.length, added = 0;
  const done = () => {
    if (--pending || !added) return;
    photoIdx = photos.length - 1; studio.source = 'photo'; saveStudio();
    if (mode === 'studio') { renderStage(); refreshPhotos(); syncSrcTabs(); }
  };
  imgs.forEach(f => {
    const url = URL.createObjectURL(f), probe = new Image();
    probe.onload = () => { photos.push({ name: f.name, url, w: probe.naturalWidth, h: probe.naturalHeight }); added++; done(); };
    probe.onerror = () => { URL.revokeObjectURL(url); toast(`${f.name} tidak bisa dibuka`); done(); };
    probe.src = url;
  });
}

function removePhoto(i) {
  if (photos[i].builtin) return;
  URL.revokeObjectURL(photos[i].url);
  photos.splice(i, 1);
  if (photoIdx >= i && photoIdx > 0) photoIdx--;
  renderStage(); refreshPhotos();
  document.querySelector('.ph-add')?.focus();
}

function selectPhoto(i) {
  photoIdx = (i + photos.length) % photos.length;
  studio.source = 'photo'; saveStudio();
  renderStage(); syncSrcTabs();
  document.querySelectorAll('.ph').forEach((b, j) => { b.classList.toggle('sel', j === photoIdx); b.setAttribute('aria-pressed', j === photoIdx); });
}

// Gambar uji bawaan: dibuka juga di HP / device lain supaya yang dibandingkan identik.
function makeReference() {
  const c = el('canvas'); c.width = 1920; c.height = 1080;
  Patterns.reference(c.getContext('2d'), c.width, c.height);
  return c;
}
async function saveReference() {
  const blob = await new Promise(r => makeReference().toBlob(r, 'image/png'));
  try {
    const path = await api.saveFile('kalibra-gambar-uji.png', new Uint8Array(await blob.arrayBuffer()));
    toast(`Tersimpan di ${path}. Kirim ke HP, buka di sana, lalu bandingkan.`);
  } catch (e) { toast(e); }
}

// ---------- inspector ----------
function renderInspector() {
  const my = ++token, body = $('inspBody');
  $('inspFoot').hidden = mode === 'studio';
  body.replaceChildren(...(mode === 'studio' ? studioPanel(my) : guidePanel(my)));
  body.classList.remove('swap'); void body.offsetWidth; body.classList.add('swap');
}

function guidePanel(my) {
  const s = STEPS[step], data = load(mon);
  const kids = [
    el('p', { class: 'eyebrow mono' }, `Langkah ${String(step + 1).padStart(2, '0')} / ${String(STEPS.length).padStart(2, '0')}`),
    el('h2', {}, s.title),
    el('p', { class: 'lead' }, s.lead),
  ];
  if (s.checklist) kids.push(el('ul', { class: 'checks' }, s.checklist.map(t => el('li', {}, el('label', {}, el('input', { type: 'checkbox', checked: checked.has(t), onchange: e => e.target.checked ? checked.add(t) : checked.delete(t) }), el('span', { class: 'box' }), el('span', {}, t))))));
  if (s.good) kids.push(el('div', { class: 'look' },
    el('div', { class: 'look-row good' }, el('span', { class: 'tag' }, 'Benar'), el('p', {}, s.good)),
    el('div', { class: 'look-row bad' }, el('span', { class: 'tag' }, 'Salah'), el('p', {}, s.bad))));
  if (s.list) kids.push(el('dl', { class: 'defs' }, s.list.map(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])));
  if (s.solids) kids.push(el('div', { class: 'swatches', role: 'group', 'aria-label': 'Warna layar' }, SOLIDS.map(([n, c], i) =>
    el('button', { class: 'sw' + (i === solid ? ' sel' : ''), 'aria-pressed': i === solid ? 'true' : 'false', onclick: () => setSolid(i) },
      el('span', { class: 'chipc', style: `background:${c}` }), n))));
  if (s.hw) kids.push(hwGroup(s.hw, my, 'Setelan monitor'));
  if (s.id === 'color') kids.push(satGroup(my));
  if (s.sw) kids.push(swGroup(s.sw, data, 'Koreksi software'));
  if (s.note) kids.push(el('p', { class: 'note' }, s.note));
  if (s.id === 'done') kids.push(el('div', { class: 'actions' },
    el('button', { class: 'btn ghost wide', onclick: resetSoftware }, 'Reset koreksi software'),
    el('p', { class: 'note' }, 'Untuk akurasi warna kerja desain atau foto cetak, pakai colorimeter. Kalibrasi visual hanya mendekati.')));
  $('prevBtn').disabled = step === 0;
  $('nextBtn').textContent = s.next || `Lanjut ke ${STEPS[step + 1].label.toLowerCase()}`;
  return kids;
}

// Opsi foto hanya mengubah tampilan: pilih sumber Foto lalu gambar ulang stage, panel tetap.
const showPhotoOpt = () => { studio.source = 'photo'; saveStudio(); renderStage(); syncSrcTabs(); };
function syncSrcTabs() {
  for (const b of document.querySelectorAll('#srcTabs button')) {
    const on = b.textContent === SOURCES.find(s => s[0] === studio.source)[1];
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
  }
}
function photoSection() {
  const fileInput = el('input', { type: 'file', accept: 'image/*', multiple: true, class: 'sr', tabindex: '-1', 'aria-hidden': 'true',
    onchange: e => { addFiles(e.target.files); e.target.value = ''; } });
  return el('section', { class: 'group', id: 'phSection' },
    el('h3', {}, 'Foto pembanding', el('span', { class: 'sub-h' }, String(photos.length))),
    el('div', { class: 'ph-grid' }, photos.map((p, i) => el('div', { class: 'ph-cell' },
      el('button', { class: 'ph' + (i === photoIdx ? ' sel' : ''), 'aria-pressed': i === photoIdx ? 'true' : 'false', title: p.name, onclick: () => selectPhoto(i) },
        el('img', { src: p.url, alt: p.name, draggable: 'false' })),
      !p.builtin && el('button', { class: 'ph-x', 'aria-label': `Hapus ${p.name}`, onclick: () => removePhoto(i) }, '×'))),
      el('button', { class: 'ph-add', onclick: () => fileInput.click() }, el('span', { 'aria-hidden': 'true' }, '+'), 'Tambah foto')),
    fileInput,
    el('p', { class: 'muted' }, 'Tarik foto ke area tampilan, atau klik Tambah foto. Panah kiri dan kanan untuk ganti foto.'),
    el('div', { class: 'opt-row' }, el('span', {}, 'Ukuran'),
      segmented('Ukuran foto', [['fit', 'Pas'], ['1:1', '1:1'], ['fill', 'Penuh']], studio.fit, v => { studio.fit = v; showPhotoOpt(); })),
    el('div', { class: 'opt-row' }, el('span', {}, 'Latar'),
      segmented('Latar foto', [['black', 'Hitam'], ['gray', 'Abu'], ['white', 'Putih']], studio.bg, v => { studio.bg = v; showPhotoOpt(); })),
    el('div', { class: 'opt-row' }, el('span', {}, 'Tampilan'),
      segmented('Jumlah foto', [[false, 'Satu'], [true, 'Berdampingan', { disabled: photos.length < 2 }]], studio.split && photos.length > 1, v => { studio.split = v; showPhotoOpt(); })),
    el('button', { class: 'btn ghost wide', onclick: saveReference }, 'Simpan gambar uji untuk device lain'));
}
const refreshPhotos = () => $('phSection')?.replaceWith(photoSection());

function studioPanel(my) {
  const data = load(mon);
  return [
    el('p', { class: 'eyebrow mono' }, 'Pengaturan lengkap'),
    el('h2', {}, 'Semua setelan'),
    el('p', { class: 'lead' }, 'Buka foto yang sama di HP atau device lain, letakkan di samping monitor, lalu geser setelan sampai tampilannya sama.'),
    photoSection(),

    hwGroup(HW_ALL, my, 'Monitor'),
    swGroup(['gamma', 'bright', 'contrast'], data, 'Nada', 'GPU'),
    swGroup(['temp', 'r', 'g', 'b'], data, 'Warna', 'GPU'),
    satGroup(my),
    swGroup(['gr', 'gg', 'gb'], data, 'Gamma per kanal', 'GPU'),
    presetGroup(data),
    appGroup(),
    el('p', { class: 'note' }, 'Koreksi GPU berlaku untuk seluruh layar dan terpasang lagi otomatis saat Kalibra mulai. Klik ganda slider untuk kembali ke nilai awal. Windows menolak koreksi yang terlalu ekstrem; kalau muncul pesan galat, kurangi nilainya.'),
  ];
}

function hwGroup(list, my, title) {
  const box = el('section', { class: 'group' }, el('h3', {}, title, el('span', { class: 'sub-h' }, 'DDC/CI')));
  if (!mon.ddc) {
    box.append(el('p', { class: 'muted' }, `Monitor ini tidak menerima perintah DDC/CI. Atur ${list.map(h => h[1].toLowerCase()).join(', ')} lewat tombol menu di monitor. Di banyak monitor, DDC/CI bisa dinyalakan dari menu itu.`));
    return box;
  }
  const m = mon, missing = [], seen = (hwSeen[m.device] ||= {}), skip = (hwMissing[m.device] ||= new Set());
  // Nilai yang sudah pernah dibaca dipakai lagi: membaca DDC/CI lambat dan antre satu per satu.
  const read = code => seen[code] ? Promise.resolve({ current: seen[code][1], max: seen[code][2] })
    : skip.has(code) ? Promise.reject() : api.getVcp(m.device, code).catch(e => { skip.add(code); throw e; });
  Promise.allSettled(list.map(([code, label]) => {
    if (skip.has(code)) { missing.push(label); return null; }
    const sl = slider({ label, min: 0, max: 100, fmt: v => String(v) });
    sl.root.classList.add('loading'); sl.input.disabled = true;
    box.append(sl.root);
    return read(code).then(v => {
      if (my !== token) return;
      sl.input.max = v.max; sl.set(v.current); sl.input.disabled = false; sl.root.classList.remove('loading');
      sl.root.dataset.vcp = code;
      seen[code] = [label, v.current, v.max];
      const send = debounce(val => api.setVcp(m.device, code, val).catch(e => toast(e)), 140);
      sl.input.addEventListener('input', () => { hwSeen[m.device][code][1] = +sl.input.value; send(+sl.input.value); });
    }, () => { if (my === token) { sl.root.remove(); missing.push(label); } });
  })).then(() => {
    if (my === token && missing.length) box.append(el('p', { class: 'muted' }, `Tidak didukung monitor ini: ${missing.join(', ')}.`));
  });
  return box;
}

// `data` dipakai bersama oleh semua grup di panel yang sama supaya simpanan tidak saling menimpa.
function swGroup(keys, data, title, tag = 'GPU') {
  const m = mon;
  data.sliders ||= {};
  data.good ||= { ...data.sw };
  // Disimpan hanya setelah Windows menerima ramp-nya; kalau ditolak, slider kembali ke nilai terakhir yang diterima.
  data.apply ||= debounce(() => {
    const want = { ...data.sw };
    api.setRamp(m.device, rampOf(want)).then(() => {
      data.good = want; save(m, { done: data.done, sw: want });
    }, e => {
      for (const k of Object.keys(SW)) if (data.sw[k] !== data.good[k]) { data.sw[k] = data.good[k]; data.sliders[k]?.set(data.good[k]); }
      toast(e);
    });
  }, 50);
  const sliders = keys.map(k => [k, data.sliders[k] = slider({ ...SW[k], value: data.sw[k], onInput: v => { data.sw[k] = v; data.apply(); } })]);
  const reset = el('button', { class: 'link', onclick: () => {
    for (const [k, sl] of sliders) { data.sw[k] = SW[k].def; sl.set(SW[k].def); }
    data.apply();
  } }, 'Reset');
  return el('section', { class: 'group' }, el('h3', {}, title, el('span', { class: 'sub-h' }, tag), reset), sliders.map(x => x[1].root));
}

const SAT = { label: 'Saturasi layar', min: 0, max: 2, step: 0.01, def: 1, fmt: v => Math.round(v * 100) + '%' };
function satGroup(my) {
  const m = mon;
  const box = el('section', { class: 'group' }, el('h3', {}, 'Saturasi & vibrance'));
  // Vibrance: dibaca dari driver NVIDIA sekali, lalu dipakai lagi.
  const vibRow = el('div');
  box.append(vibRow);
  const seen = vibSeen[m.device];
  const read = seen === 'none' ? Promise.reject(vibSeen[m.device + ':err']) : seen ? Promise.resolve(seen) : api.getVibrance(m.device);
  read.then(v => {
    vibSeen[m.device] = v;
    if (my !== token) return;
    const send = debounce(val => api.setVibrance(m.device, val).then(() => { v.current = val; writeJson('kalibra:vib:' + m.id, val === v.default ? null : val); }, e => { sl.set(v.current); toast(e); }), 80);
    const sl = slider({ label: 'Vibrance', min: v.min, max: v.max, step: 1, def: v.default, value: v.current, fmt: x => x + '%', onInput: send });
    vibRow.replaceWith(el('div', {}, sl.root, el('p', { class: 'hint-s' }, el('span', { class: 'sub-h' }, 'NVIDIA'), ' Digital vibrance driver, khusus monitor ini. Bawaan 50%.')));
  }, e => {
    vibSeen[m.device] = 'none'; vibSeen[m.device + ':err'] = e;
    if (my === token) vibRow.replaceWith(el('p', { class: 'muted' }, `Vibrance tidak tersedia: ${e}`));
  });
  // Saturasi: matriks warna layar penuh.
  let good = getSat();
  const apply = debounce(val => api.setSaturation(val).then(() => { good = val; writeJson('kalibra:sat', val); }, e => { sat.set(good); toast(e); }), 50);
  const sat = slider({ ...SAT, value: good, onInput: apply });
  box.append(sat.root, el('p', { class: 'hint-s' }, el('span', { class: 'sub-h' }, 'Windows'), ' Berlaku untuk semua monitor selama Kalibra aktif (termasuk di system tray). 0% = hitam-putih.'));
  return box;
}

// Preset menyimpan koreksi GPU + nilai DDC yang terakhir dibaca/diatur, mis. "Siang" dan "Malam".
function presetGroup(data, focusKey) {
  const list = readJson('kalibra:presets', []);
  let k = 1; while (list.some(p => p.name === `Preset ${k}`)) k++;
  const name = el('input', { type: 'text', class: 'text', placeholder: `Preset ${k}`, 'aria-label': 'Nama preset', maxlength: '40', 'data-fk': 'name' });
  // Simpan/hapus hanya membangun ulang grup preset ini; fokus dikembalikan ke kontrol padanannya.
  const store = (l, fk) => { writeJson('kalibra:presets', l); const g = presetGroup(data, fk); box.replaceWith(g); };
  const saveP = () => {
    const hw = Object.fromEntries(Object.entries(hwSeen[mon.device] || {}).map(([c, v]) => [c, v[1]]));
    const n = name.value.trim() || name.placeholder;
    const v = vibSeen[mon.device];
    store([...list.filter(p => p.name !== n), { name: n, monitor: mon.id, sw: { ...data.good || data.sw }, hw, sat: getSat(), vib: v && v !== 'none' ? v.current : null }], 'name');
    toast(`Preset "${n}" disimpan`);
  };
  name.addEventListener('keydown', e => { if (e.key === 'Enter') saveP(); });
  const applyP = async p => {
    const m = mon, sw = { ...DEF_SW, ...p.sw };
    try { await api.setRamp(m.device, rampOf(sw)); save(m, { done: data.done, sw }); }
    catch (e) { return toast(e); }
    if (p.sat != null) await api.setSaturation(p.sat).then(() => writeJson('kalibra:sat', p.sat), e => toast(e));
    // Nilai DDC dan vibrance hanya cocok untuk monitor tempat preset disimpan.
    const sameMon = p.monitor === m.id;
    if (sameMon && p.vib != null) await api.setVibrance(m.device, p.vib).then(() => {
      writeJson('kalibra:vib:' + m.id, p.vib); const v = vibSeen[m.device]; if (v && v !== 'none') v.current = p.vib;
    }, () => {});
    if (m.ddc && sameMon) for (const [c, v] of Object.entries(p.hw || {})) {
      await api.setVcp(m.device, +c, v).then(() => { if (hwSeen[m.device]?.[c]) hwSeen[m.device][c][1] = v; }, () => {});
    }
    toast(sameMon || !Object.keys(p.hw || {}).length ? `Preset "${p.name}" dipasang` : `Preset "${p.name}" dipasang (setelan GPU saja; nilai monitor berasal dari monitor lain)`);
    if (mon === m && mode === 'studio') renderInspector();
  };
  const box = el('section', { class: 'group', id: 'presetGroup' },
    el('h3', {}, 'Preset'),
    el('div', { class: 'preset-new' }, name, el('button', { class: 'btn ghost', onclick: saveP, 'data-fk': 'save' }, 'Simpan')),
    list.length ? el('ul', { class: 'presets' }, list.map(p => el('li', {},
      el('span', { class: 'p-name' }, p.name),
      el('button', { class: 'link', onclick: () => applyP(p) }, 'Pakai'),
      el('button', { class: 'link', 'aria-label': `Hapus preset ${p.name}`, onclick: () => store(list.filter(x => x !== p), 'name') }, 'Hapus')))) :
      el('p', { class: 'muted' }, 'Belum ada preset. Simpan setelan sekarang, misalnya untuk siang dan malam.'));
  if (focusKey) requestAnimationFrame(() => box.querySelector(`[data-fk="${focusKey}"]`)?.focus());
  return box;
}

function appGroup() {
  const row = (id, label, checkedVal, onChange) => el('li', {}, el('label', {},
    el('input', { type: 'checkbox', id, checked: checkedVal, onchange: onChange }),
    el('span', { class: 'box' }),
    el('span', {}, label)));
  return el('section', { class: 'group' },
    el('h3', {}, 'Aplikasi'),
    el('ul', { class: 'checks' },
      row('optTray', 'Tetap jalan di system tray saat ditutup', appPrefs.closeToTray, e => {
        const on = e.target.checked;
        appPrefs.closeToTray = on;
        writeJson('kalibra:closeToTray', on);
        api.setCloseToTray(on).catch(err => toast(err));
      }),
      row('optAutostart', 'Mulai otomatis saat Windows menyala', appPrefs.autostart, e => {
        const want = e.target.checked;
        api.setAutostart(want).then(v => {
          appPrefs.autostart = v;
          e.target.checked = v;
          toast(v ? 'Kalibra akan mulai otomatis di tray saat Windows menyala' : 'Mulai otomatis saat Windows menyala dimatikan');
        }, err => {
          e.target.checked = appPrefs.autostart;
          toast(err);
        });
      })),
    el('p', { class: 'muted' }, 'Saat aktif di tray, saturasi layar tetap terjaga meski jendela ditutup. Klik kanan ikon Kalibra di taskbar untuk pasang ulang warna atau keluar sepenuhnya.'));
}

// ---------- pola ----------
const cv = $('pattern'), ctx = cv.getContext('2d');
function drawPattern() {
  const key = drawKey();
  if (!key) return;
  const r = $('frame').getBoundingClientRect(), d = window.devicePixelRatio || 1;
  const W = Math.floor(r.width * d), H = Math.floor(r.height * d);
  if (W < 2 || H < 2) return;
  cv.width = W; cv.height = H;
  cv.style.width = W / d + 'px'; cv.style.height = H / d + 'px';
  Patterns.draw[key](ctx, W, H, d, SOLIDS[solid][1]);
}
function setSolid(i) {
  solid = (i + SOLIDS.length) % SOLIDS.length;
  drawPattern();
  document.querySelectorAll('.sw').forEach((b, j) => { b.classList.toggle('sel', j === solid); b.setAttribute('aria-pressed', j === solid); });
}

// ---------- navigasi ----------
function render() {
  const a = document.activeElement;
  const where = a?.closest('.rail') ? 'rail' : a?.closest('.mon-tile') ? 'tile' : (a === $('prevBtn') || a === $('nextBtn')) ? 'foot' : null;
  $('srcTabs').replaceChildren(mode === 'studio' ? segmented('Tampilan', SOURCES, studio.source, v => { studio.source = v; saveStudio(); renderStage(); }) : '');
  renderRail(); renderStage(); renderInspector(); checkWindowMonitor();
  // Elemen yang fokus ikut terganti saat render; kembalikan fokus ke padanannya.
  if (where === 'rail') (mode === 'studio' ? $('studioBtn') : document.querySelector('.step.active'))?.focus();
  else if (where === 'tile') document.querySelector('.mon-tile.sel')?.focus();
  else if (where === 'foot' && a.disabled) $('nextBtn').focus();
}
const renderStudio = () => { renderStage(); renderInspector(); };
function go(i) {
  mode = 'guide';
  step = Math.max(0, Math.min(STEPS.length - 1, i));
  if (!canFs() && document.body.classList.contains('fs')) setFs(false);
  render();
}
function openStudio() { mode = 'studio'; render(); }
function next() {
  const s = STEPS[step];
  if (s.id === 'done') { const d = load(mon); d.done = []; save(mon, d); return go(0); }
  const d = load(mon);
  if (!d.done.includes(s.id)) { d.done.push(s.id); save(mon, d); }
  go(step + 1);
}
function selectMonitor(i) {
  mon = monitors[i];
  $('monitorSelect').value = String(i);
  $('ddcDot').classList.toggle('on', mon.ddc);
  render();
}
function resetSoftware() {
  const d = load(mon); d.sw = { ...DEF_SW }; save(mon, d);
  api.setRamp(mon.device, rampOf(d.sw)).then(() => toast('Koreksi software dikembalikan ke awal')).catch(e => toast(e));
  renderStage();
}

// Pola harus tampil di monitor yang sedang dikalibrasi.
async function checkWindowMonitor() {
  if (!win || !mon) return;
  try {
    const cur = await win.currentMonitor();
    const off = cur && cur.name && cur.name !== mon.device;
    $('stage').classList.toggle('elsewhere', !!off);
    if (off) $('stageHint').textContent = `Pindahkan jendela ini ke ${mon.name} agar tampil di monitor yang diatur`;
    else $('stageHint').textContent = mode === 'guide' ? STEPS[step].hint || '' : '';
  } catch {}
}

// ---------- layar penuh ----------
let idleT;
async function setFs(on) {
  document.body.classList.toggle('fs', on);
  document.body.classList.remove('panel-off');
  try {
    if (win) await win.setFullscreen(on);
    else if (on) await document.documentElement.requestFullscreen();
    else if (document.fullscreenElement) await document.exitFullscreen();
  } catch {}
  wake();
}
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleT);
  if (document.body.classList.contains('fs')) idleT = setTimeout(() => {
    if (!$('inspector').matches(':hover, :focus-within')) document.body.classList.add('idle');
  }, 2500);
}

// ---------- event ----------
$('nextBtn').onclick = next;
$('prevBtn').onclick = () => go(step - 1);
$('studioBtn').onclick = openStudio;
$('fsBtn').onclick = () => setFs(true);
$('monitorSelect').onchange = e => selectMonitor(+e.target.value);
$('frame').onclick = () => { if (mode === 'guide' && STEPS[step].solids) setSolid(solid + 1); };
if (win) {
  $('winMin').onclick = () => win.minimize();
  $('winMax').onclick = () => win.toggleMaximize();
  $('winClose').onclick = () => win.close();
  win.onMoved(debounce(checkWindowMonitor, 200));
} else document.querySelector('.win-btns').hidden = true;

addEventListener('keydown', e => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const typing = e.target.matches('input:not([type=range]):not([type=checkbox]), select, textarea');
  const fs = document.body.classList.contains('fs');
  if (typing) return;
  if (fs) wake();
  const onRange = e.target.matches('input[type=range]');
  const photoMode = mode === 'studio' && studio.source === 'photo';
  if ((e.key === 'f' || e.key === 'F') && canFs()) setFs(!fs);
  else if (e.key === 'Escape' && fs) setFs(false);
  else if ((e.key === 'h' || e.key === 'H') && fs) document.body.classList.toggle('panel-off');
  else if (e.key === 'PageDown' && !onRange && mode === 'guide') { e.preventDefault(); go(step + 1); }
  else if (e.key === 'PageUp' && !onRange && mode === 'guide') { e.preventDefault(); go(step - 1); }
  else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && photoMode && !onRange && !e.target.closest('.pane') && photos.length > 1) { e.preventDefault(); selectPhoto(photoIdx + (e.key === 'ArrowRight' ? 1 : -1)); }
  else if (e.key === ' ' && mode === 'guide' && STEPS[step].solids && (e.target.matches('.sw') || !e.target.matches('button, input'))) { e.preventDefault(); setSolid(solid + 1); }
  else return;
  wake();
});
addEventListener('mousemove', wake);
// Roda mouse vertikal menggeser tab sumber secara horizontal di jendela sempit.
$('srcTabs').addEventListener('wheel', e => {
  const t = e.currentTarget;
  if (e.deltaY && !e.deltaX && t.scrollWidth > t.clientWidth) { t.scrollLeft += e.deltaY; e.preventDefault(); }
}, { passive: false });
$('inspector').addEventListener('focusin', wake);
document.addEventListener('fullscreenchange', () => { if (!win && !document.fullscreenElement) document.body.classList.remove('fs'); });
new ResizeObserver(() => drawPattern()).observe($('frame'));
// Pindah ke monitor dengan skala Windows lain: ukuran CSS tetap, devicePixelRatio berubah.
(function watchDpr() {
  matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => {
    drawPattern(); if (mode === 'studio' && studio.source === 'photo') renderPhoto(); watchDpr();
  }, { once: true });
})();

// Tarik-lepas foto ke jendela (dragDropEnabled=false di tauri.conf agar event HTML5 sampai ke sini).
let dragDepth = 0;
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', e => { if (!hasFiles(e)) return; e.preventDefault(); if (++dragDepth === 1) document.body.classList.add('dropping'); });
addEventListener('dragleave', e => { if (!hasFiles(e)) return; if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dropping'); } });
addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('drop', e => {
  if (!hasFiles(e)) return;
  e.preventDefault(); dragDepth = 0; document.body.classList.remove('dropping');
  if (mode !== 'studio') { mode = 'studio'; studio.source = 'photo'; render(); }
  addFiles(e.dataTransfer.files);
});

// Geser foto 1:1 yang lebih besar dari layar dengan menyeret.
(() => {
  const v = $('photoView'); let drag = null;
  v.addEventListener('pointerdown', e => {
    const p = e.target.closest('.pane');
    if (studio.fit !== '1:1' || e.button !== 0 || !p) return;
    drag = { p, x: e.clientX, y: e.clientY, l: p.scrollLeft, t: p.scrollTop }; v.setPointerCapture(e.pointerId); v.classList.add('panning');
  });
  v.addEventListener('pointermove', e => { if (drag) { drag.p.scrollLeft = drag.l - (e.clientX - drag.x); drag.p.scrollTop = drag.t - (e.clientY - drag.y); } });
  const end = () => { drag = null; v.classList.remove('panning'); };
  v.addEventListener('pointerup', end); v.addEventListener('pointercancel', end);
})();

async function applySaved(notify = false) {
  for (const m of monitors) {
    const { sw } = load(m);
    if (!isIdentity(sw)) api.setRamp(m.device, rampOf(sw)).catch(e => toast(`Koreksi tersimpan untuk ${m.name} tidak bisa dipasang: ${e}`));
  }
  if (getSat() !== 1) api.setSaturation(getSat()).catch(e => toast(`Saturasi tersimpan tidak bisa dipasang: ${e}`));
  for (const m of monitors) if (getVib(m) != null) api.setVibrance(m.device, getVib(m)).catch(() => {});
  if (notify) toast('Setelan warna dipasang ulang');
}

// Monitor bisa dicabut/dipasang saat aplikasi terbuka: cek ulang setiap jendela kembali fokus.
const fillSelect = () => $('monitorSelect').replaceChildren(...monitors.map((m, i) => el('option', { value: i }, `${m.name}  ·  ${m.width}×${m.height}`)));
async function refreshMonitors() {
  let list;
  try { list = await api.list(); } catch { return; }
  const sig = ms => ms.map(m => m.id + m.device).join('|');
  if (!list.length || sig(list) === sig(monitors)) return;
  monitors = list;
  fillSelect();
  applySaved(false);
  const i = monitors.findIndex(m => m.id === mon?.id);
  if (i < 0) toast('Monitor yang dipilih terputus. Pilih monitor lain.');
  selectMonitor(Math.max(0, i));
}
addEventListener('focus', refreshMonitors);

// Setelah PC bangun dari sleep, Windows kadang mereset gamma ramp GPU; pasang ulang otomatis.
let lastTick = Date.now();
setInterval(() => {
  const now = Date.now();
  if (now - lastTick > 30000) setTimeout(() => applySaved(false), 1500);
  lastTick = now;
}, 15000);

if (T?.event) {
  T.event.listen('kalibra:reapply', () => applySaved(true));
  T.event.listen('kalibra:autostart-changed', e => {
    appPrefs.autostart = !!e.payload;
    const cb = $('optAutostart');
    if (cb) cb.checked = appPrefs.autostart;
  });
}

// ---------- mulai ----------
(async () => {
  try { monitors = await api.list(); } catch (e) { toast(e); }
  if (!monitors.length) monitors = [{ id: 'default', device: 'default', name: 'Monitor', primary: true, width: screen.width, height: screen.height, ddc: false }];
  fillSelect();
  // Pasang lagi koreksi software yang tersimpan (gamma ramp hilang setiap restart).
  applySaved(false);
  api.setCloseToTray(appPrefs.closeToTray).catch(() => {});
  if (!localStorage.getItem('kalibra:autostartInit')) {
    api.setAutostart(true).then(v => { appPrefs.autostart = v; localStorage.setItem('kalibra:autostartInit', '1'); const cb = $('optAutostart'); if (cb) cb.checked = v; }, () => {});
  } else {
    api.getAppPrefs().then(p => { appPrefs.autostart = !!p.autostart; const cb = $('optAutostart'); if (cb) cb.checked = appPrefs.autostart; }, () => {});
  }
  let start = monitors.findIndex(m => m.primary);
  if (win) try { const cur = await win.currentMonitor(); const i = monitors.findIndex(m => m.device === cur?.name); if (i >= 0) start = i; } catch {}
  await document.fonts.ready;
  const ref = makeReference();
  photos.push({ name: 'Gambar uji Kalibra', url: ref.toDataURL('image/png'), w: ref.width, h: ref.height, builtin: true });
  selectMonitor(Math.max(0, start));
  setTimeout(() => document.body.classList.remove('enter'), 900);
})();
document.body.classList.add('enter');
