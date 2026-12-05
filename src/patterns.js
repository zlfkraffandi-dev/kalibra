// Pola uji. Semua digambar dalam piksel fisik (W x H device px), koordinat dibulatkan
// supaya garis 1 piksel benar-benar 1 piksel monitor.
const Patterns = (() => {
  const MONO = '"JetBrains Mono", ui-monospace, monospace';
  const gr = v => `rgb(${v},${v},${v})`;
  const col = (m, v) => `rgb(${m[0] * v},${m[1] * v},${m[2] * v})`;
  const RGBW = [[1, 1, 1], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

  function kit(c) {
    const rect = (fill, x, y, w, h) => {
      c.fillStyle = fill;
      const X = Math.round(x), Y = Math.round(y);
      c.fillRect(X, Y, Math.round(x + w) - X, Math.round(y + h) - Y);
    };
    const text = (s, x, y, size, fill, align = 'center') => {
      c.fillStyle = fill; c.font = `500 ${Math.round(size)}px ${MONO}`;
      c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, x, y);
    };
    // pola 2x2 berulang dari titik (0,0) kanvas: 'h' garis horizontal, 'v' vertikal, 'c' kotak-kotak
    const pattern = (a, b, kind) => {
      const p = document.createElement('canvas'); p.width = p.height = 2;
      const q = p.getContext('2d');
      q.fillStyle = a; q.fillRect(0, 0, 2, 2); q.fillStyle = b;
      if (kind === 'h') q.fillRect(0, 1, 2, 1);
      else if (kind === 'v') q.fillRect(1, 0, 1, 2);
      else { q.fillRect(0, 0, 1, 1); q.fillRect(1, 1, 1, 1); }
      return c.createPattern(p, 'repeat');
    };
    return { rect, text, pattern };
  }

  function levels(c, W, H, d, bg, vals, label) {
    const { rect, text } = kit(c);
    rect(gr(bg), 0, 0, W, H);
    const cols = vals.length > 10 ? 10 : vals.length, rows = Math.ceil(vals.length / cols), rh = 1.4;
    const s = Math.min(W * 0.86 / cols, H * 0.7 / (rows * rh));
    const x0 = (W - cols * s) / 2, y0 = (H - rows * s * rh) / 2 + s * 0.1;
    vals.forEach((v, i) => {
      const x = x0 + (i % cols) * s, y = y0 + Math.floor(i / cols) * s * rh;
      rect(gr(v), x + s * 0.07, y, s * 0.86, s * 0.86);
      text(String(v), x + s / 2, y + s * 1.08, Math.max(10 * d, s * 0.16), label);
    });
  }

  const draw = {
    black: (c, W, H, d) => levels(c, W, H, d, 0, range(1, 20), '#5a5a5a'),
    white: (c, W, H, d) => levels(c, W, H, d, 255, range(235, 254), '#8c8c8c'),
    // Kolom abu-abu besar tanpa celah: rona lebih mudah terlihat di area luas.
    neutral(c, W, H, d) {
      const { rect, text } = kit(c);
      const vals = [26, 51, 77, 102, 128, 153, 179, 204, 230, 255];
      rect('#000', 0, 0, W, H);
      const x0 = W * 0.06, bw = W * 0.88 / vals.length, y0 = H * 0.14, bh = H * 0.66;
      vals.forEach((v, i) => {
        rect(gr(v), x0 + i * bw, y0, bw, bh);
        text(String(v), x0 + (i + 0.5) * bw, y0 + bh + 18 * d, 11 * d, '#5a5a5a');
      });
    },

    // Kotak solid 255*0.5^(1/γ) memancarkan 50% luminans = rata-rata garis 0/255.
    gamma(c, W, H, d) {
      const { rect, text, pattern } = kit(c);
      rect('#000', 0, 0, W, H);
      const gs = [1.8, 2.0, 2.2, 2.4, 2.6];
      const x0 = W * 0.06, bw = W * 0.88, cw = bw / gs.length;
      const rowH = Math.min(H * 0.17, cw * 0.9), gap = rowH * 0.16;
      const y0 = (H - (4 * rowH + 3 * gap)) / 2 + rowH * 0.15;
      gs.forEach((g, j) => text('γ ' + g.toFixed(1), x0 + cw * (j + 0.5), y0 - rowH * 0.28,
        Math.max(11 * d, rowH * 0.17), g === 2.2 ? '#c9a45a' : '#8c8c8c'));
      RGBW.forEach((m, i) => {
        const y = y0 + i * (rowH + gap);
        rect(pattern(col(m, 0), col(m, 255), 'h'), x0, y, bw, rowH);
        gs.forEach((g, j) => rect(col(m, Math.round(255 * Math.pow(0.5, 1 / g))),
          x0 + cw * j + cw * 0.28, y + rowH * 0.22, cw * 0.44, rowH * 0.56));
      });
    },

    ramps(c, W, H) {
      const { rect } = kit(c);
      rect('#000', 0, 0, W, H);
      const x0 = W * 0.05, bw = W * 0.9, bh = H * 0.13, gap = H * 0.035;
      const y0 = (H - (5 * bh + 4 * gap)) / 2;
      RGBW.forEach((m, i) => {
        const y = y0 + i * (bh + gap);
        for (let v = 0; v < 256; v++) rect(col(m, v), x0 + bw * v / 256, y, bw / 256, bh);
      });
      const y = y0 + 4 * (bh + gap);
      for (let k = 0; k < 32; k++) rect(gr(Math.round(k * 255 / 31)), x0 + bw * k / 32, y, bw / 32, bh);
    },

    color(c, W, H) {
      const { rect } = kit(c);
      const cs = [[1, 1, 1], [1, 1, 0], [0, 1, 1], [0, 1, 0], [1, 0, 1], [1, 0, 0], [0, 0, 1]];
      rect('#000', 0, 0, W, H);
      const bw = W / cs.length;
      cs.forEach((m, i) => {
        rect(col(m, 255), i * bw, 0, bw, H * 0.6);
        rect(col(m, 191), i * bw, H * 0.6, bw, H * 0.25);
        rect(col(m, 64), i * bw, H * 0.85, bw, H * 0.15);
      });
    },

    sharp(c, W, H, d) {
      const { rect, text, pattern } = kit(c);
      rect('#000', 0, 0, W, H);
      const kinds = [['v', 'VERTIKAL 1PX'], ['h', 'HORIZONTAL 1PX'], ['c', 'KOTAK 1PX']];
      const gap = W * 0.05, bw = (W - gap * 4) / 3, bh = H * 0.34, y = H * 0.08;
      kinds.forEach(([k, label], i) => {
        const x = gap + i * (bw + gap);
        rect(pattern('#000', '#fff', k), x, y, bw, bh);
        text(label, x + bw / 2, y + bh + 16 * d, 11 * d, '#8c8c8c');
      });
      let ty = y + bh + 48 * d;
      c.textBaseline = 'middle';
      for (const s of [9, 10, 11, 12, 14, 16, 20]) {
        if (ty > H - 12 * d) break;
        c.fillStyle = '#fff'; c.textAlign = 'left';
        c.font = `400 ${Math.round(s * d)}px "Host Grotesk", system-ui, sans-serif`;
        c.fillText(`${s}px  Teks harus tajam tanpa bayangan. Kalibra 0123456789`, gap, ty);
        ty += s * 1.75 * d;
      }
    },

    solid: (c, W, H, d, fill) => kit(c).rect(fill, 0, 0, W, H),
  };

  // Gambar uji perbandingan 1920x1080, dibuka di semua device supaya yang dibandingkan identik.
  // Nilai ColorChecker 24 dalam sRGB (nilai referensi umum).
  const CHECKER = [
    [115, 82, 68], [194, 150, 130], [98, 122, 157], [87, 108, 67], [133, 128, 177], [103, 189, 170],
    [214, 126, 44], [80, 91, 166], [193, 90, 99], [94, 60, 108], [157, 188, 64], [224, 163, 46],
    [56, 61, 150], [70, 148, 73], [175, 54, 60], [231, 199, 31], [187, 86, 149], [8, 133, 161],
    [243, 243, 242], [200, 200, 200], [160, 160, 160], [122, 122, 121], [85, 85, 85], [52, 52, 52],
  ];
  function reference(c, W, H) {
    const { rect, text } = kit(c);
    const rgb = a => `rgb(${a[0]},${a[1]},${a[2]})`;
    rect(gr(118), 0, 0, W, H); // abu-abu 18%: mata tidak teradaptasi ke latar terang/gelap
    text('KALIBRA  ·  GAMBAR UJI PERBANDINGAN', 60, 62, 22, '#d8d8d8', 'left');
    text('Buka gambar ini di semua device, ukuran penuh, brightness sama.', W - 60, 62, 18, '#c8c8c8', 'right');
    // ColorChecker 6x4
    const cs = 148, cg = 14, cx = 60, cy = 110;
    CHECKER.forEach((v, i) => rect(rgb(v), cx + (i % 6) * (cs + cg), cy + Math.floor(i / 6) * (cs + cg), cs, cs));
    const rx = cx + 6 * (cs + cg) + 46, rw = W - 60 - rx;
    // Step wedge 0..255, 18 langkah
    for (let k = 0; k < 18; k++) rect(gr(Math.round(k * 255 / 17)), rx + rw * k / 18, 110, rw / 18 + 1, 110);
    // Detail gelap 0..20 di atas hitam, detail terang 235..255 di atas putih
    rect('#000', rx, 250, rw, 120); rect('#fff', rx, 390, rw, 120);
    for (let k = 0; k < 11; k++) {
      const x = rx + 18 + k * (rw - 36) / 11, w = (rw - 36) / 11 - 10;
      rect(gr(k * 2), x, 268, w, 70); text(String(k * 2), x + w / 2, 354, 14, '#555');
      rect(gr(235 + k * 2), x, 408, w, 70); text(String(235 + k * 2), x + w / 2, 494, 14, '#999');
    }
    // Gradasi halus abu-abu, merah, hijau, biru
    RGBW.forEach((m, i) => { for (let v = 0; v < 256; v++) rect(col(m, v), rx + rw * v / 256, 534 + i * 54, rw / 256 + 1, 46); });
    // Warna primer & sekunder 100% dan 50%
    const P = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 1, 1], [1, 0, 1], [1, 1, 0], [1, 1, 1]];
    const pw = (W - 120) / P.length;
    P.forEach((m, i) => { rect(col(m, 255), 60 + i * pw, 790, pw + 1, 120); rect(col(m, 128), 60 + i * pw, 910, pw + 1, 110); });
  }

  return { draw, reference };
})();
