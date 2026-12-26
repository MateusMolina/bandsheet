/* Minimal QR code encoder: error correction level L, byte and numeric segments. No dependencies; runs in the browser and Node. */
(function (root) {
  'use strict';
  // per version 1..40, level L
  const ECC_LEN = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
  const BLOCKS = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25];

  /** Modules available for data + error correction. */
  function rawModules(v) {
    let r = (16 * v + 128) * v + 64;
    if (v >= 2) { const a = Math.floor(v / 7) + 2; r -= (25 * a - 10) * a - 55; if (v >= 7) r -= 36; }
    return r;
  }
  const dataCodewords = (v) => (rawModules(v) >> 3) - ECC_LEN[v - 1] * BLOCKS[v - 1];

  // GF(256) arithmetic and Reed-Solomon
  function mul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
    return z;
  }
  function rsDivisor(deg) {
    const r = new Array(deg - 1).fill(0).concat(1);
    let rt = 1;
    for (let i = 0; i < deg; i++) {
      for (let j = 0; j < deg; j++) { r[j] = mul(r[j], rt); if (j + 1 < deg) r[j] ^= r[j + 1]; }
      rt = mul(rt, 2);
    }
    return r;
  }
  function rsRemainder(data, div) {
    const r = div.map(() => 0);
    for (const b of data) { const k = b ^ r.shift(); r.push(0); if (k) div.forEach((c, i) => { r[i] ^= mul(c, k); }); }
    return r;
  }

  /** The message as bits for a version; the length fields grow with the version. */
  function messageBits(bytes, digits, v) {
    const bits = [];
    const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    if (bytes.length) { put(4, 4); put(bytes.length, v < 10 ? 8 : 16); for (const b of bytes) put(b, 8); }
    if (digits) {
      put(1, 4); put(digits.length, v < 10 ? 10 : v < 27 ? 12 : 14);
      for (let i = 0; i < digits.length; i += 3) { const d = digits.slice(i, i + 3); put(+d, d.length * 3 + 1); }
    }
    return bits;
  }

  function codewords(bits, v) {
    const cap = dataCodewords(v) * 8;
    for (let i = 0; i < 4 && bits.length < cap; i++) bits.push(0);
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let pad = 0xec; data.length < cap / 8; pad ^= 0xec ^ 0x11) data.push(pad);
    // split into blocks (the later ones are one byte longer) and interleave
    const nb = BLOCKS[v - 1], el = ECC_LEN[v - 1], raw = rawModules(v) >> 3;
    const short = nb - (raw % nb), slen = Math.floor(raw / nb) - el, div = rsDivisor(el);
    const blocks = [];
    for (let i = 0, k = 0; i < nb; i++) { const d = data.slice(k, k += slen + (i < short ? 0 : 1)); blocks.push([d, rsRemainder(d, div)]); }
    const out = [];
    for (let i = 0; i <= slen; i++) for (const [d] of blocks) if (i < d.length) out.push(d[i]);
    for (let i = 0; i < el; i++) for (const b of blocks) out.push(b[1][i]);
    return out;
  }

  const MASKS = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];

  function build(words, v) {
    const n = v * 4 + 17;
    const m = Array.from({ length: n }, () => new Array(n).fill(0));
    const fixed = Array.from({ length: n }, () => new Array(n).fill(false));
    const set = (x, y, d) => { m[y][x] = d ? 1 : 0; fixed[y][x] = true; };
    for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]])
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
        if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4);
      }
    if (v > 1) {
      const cnt = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (cnt * 2 - 2)) * 2;
      const pos = [6];
      for (let p = n - 7; pos.length < cnt; p -= step) pos.splice(1, 0, p);
      pos.forEach((cx, i) => pos.forEach((cy, j) => {
        if ((i === 0 && j === 0) || (i === 0 && j === cnt - 1) || (i === cnt - 1 && j === 0)) return;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }));
    }
    const format = (mask) => {
      const data = (1 << 3) | mask;   // level L = 01
      let rem = data;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const b = ((data << 10) | rem) ^ 0x5412, bit = (i) => (b >>> i) & 1;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
      set(8, n - 8, 1);
    };
    format(0);   // reserves the area; rewritten with the chosen mask
    if (v >= 7) {
      let rem = v;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const b = (v << 12) | rem;
      for (let i = 0; i < 18; i++) { const a = n - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, (b >>> i) & 1); set(c, a, (b >>> i) & 1); }
    }
    let k = 0;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
        const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - vert : vert;
        if (!fixed[y][x] && k < words.length * 8) { m[y][x] = (words[k >> 3] >>> (7 - (k & 7))) & 1; k++; }
      }
    }
    const flip = (mask) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y][x] && MASKS[mask](x, y)) m[y][x] ^= 1; };
    let best = 0, low = Infinity;
    for (let i = 0; i < 8; i++) { flip(i); format(i); const p = penalty(m, n); if (p < low) { low = p; best = i; } flip(i); }
    flip(best); format(best);
    return m;
  }

  /** How hard a pattern is to scan (the standard's four rules); the mask with the lowest score is used. */
  function penalty(m, n) {
    let p = 0, dark = 0;
    for (const at of [(a, b) => m[a][b], (a, b) => m[b][a]]) for (let a = 0; a < n; a++) {
      let run = 0, prev = -1, win = 0;
      for (let b = 0; b < n; b++) {
        const c = at(a, b);
        if (c === prev) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else { run = 1; prev = c; }
        win = ((win << 1) | c) & 0x7ff;
        if (b >= 10 && (win === 0x5d0 || win === 0x05d)) p += 40;
      }
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const c = m[y][x]; dark += c;
      if (x && y && c === m[y][x - 1] && c === m[y - 1][x] && c === m[y - 1][x - 1]) p += 3;
    }
    return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  }

  /** text (byte mode) followed by digits (numeric mode, the densest) -> { n, path } with an SVG path of the dark
   *  modules in an n×n box, or null if it needs more than maxVersion. */
  function encode(text, digits, maxVersion) {
    const bytes = new TextEncoder().encode(text);
    for (let v = 1; v <= (maxVersion || 40); v++) {
      if (bytes.length * 8 + (digits || '').length * 10 / 3 > dataCodewords(v) * 8) continue;
      const bits = messageBits(bytes, digits || '', v);
      if (bits.length > dataCodewords(v) * 8) continue;
      const m = build(codewords(bits, v), v);
      let path = '';
      m.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x]) { const s = x; while (r[x + 1]) x++; path += `M${s} ${y}h${x - s + 1}v1h-${x - s + 1}z`; } });
      return { n: m.length, path, version: v };
    }
    return null;
  }

  const api = { encode };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BandsheetQR = api;
})(typeof window !== 'undefined' ? window : globalThis);
