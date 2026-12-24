/* Small QR encoder: byte mode, error level L, versions 1-5 (up to 106 characters). Enough for a local URL. */
(function (root) {
  const DATA = [0, 19, 34, 55, 80, 108], EC = [0, 7, 10, 15, 20, 26];
  const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 285; }
  const mul = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
  function ecc(data, n) {
    let g = [1]; for (let i = 0; i < n; i++) { const h = Array(g.length + 1).fill(0); g.forEach((c, j) => { h[j] ^= c; h[j + 1] ^= mul(c, EXP[i]); }); g = h; }
    const r = [...data, ...Array(n).fill(0)];
    for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) for (let j = 0; j < g.length; j++) r[i + j] ^= mul(g[j], f); }
    return r.slice(data.length);
  }
  root.qrMatrix = text => {
    const b = [...new TextEncoder().encode(text)]; let v = 1; while (v < 6 && b.length + 2 > DATA[v]) v++;
    if (v > 5) throw new Error('Text too long for this QR encoder');
    let bits = '0100' + b.length.toString(2).padStart(8, '0') + b.map(x => x.toString(2).padStart(8, '0')).join('') + '0000';
    bits = bits.slice(0, DATA[v] * 8); while (bits.length % 8) bits += '0';
    const cw = bits.match(/.{8}/g).map(x => parseInt(x, 2)); for (let i = 0; cw.length < DATA[v]; i++) cw.push(i % 2 ? 17 : 236);
    const all = [...cw, ...ecc(cw, EC[v])].map(x => x.toString(2).padStart(8, '0')).join('');
    const n = 17 + 4 * v, M = Array.from({ length: n }, () => Array(n).fill(null)), set = (r, c, x) => { if (r >= 0 && c >= 0 && r < n && c < n) M[r][c] = x ? 1 : 0; };
    for (const [R, C] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) { const d = Math.max(Math.abs(r - 3), Math.abs(c - 3)); set(R + r, C + c, d !== 2 && d < 4); }
    if (v > 1) for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) set(n - 7 + r, n - 7 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
    for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    let f = 8 << 10; for (let i = 14; i >= 10; i--) if (f >> i & 1) f ^= 0x537 << (i - 10); f = (8 << 10 | f) ^ 0x5412;   // level L (01), mask 0
    for (let i = 0; i < 15; i++) {
      const x = f >> i & 1;
      if (i < 6) set(i, 8, x); else if (i < 8) set(i + 1, 8, x); else set(n - 15 + i, 8, x);
      if (i < 8) set(8, n - 1 - i, x); else if (i === 8) set(8, 7, x); else set(8, 14 - i, x);
    }
    set(n - 8, 8, 1);
    let k = 0, up = true;
    for (let c = n - 1; c > 0; c -= 2) { if (c === 6) c--; for (let t = 0; t < n; t++) { const r = up ? n - 1 - t : t; for (const q of [c, c - 1]) if (M[r][q] === null) { const x = k < all.length ? +all[k] : 0; k++; M[r][q] = x ^ ((r + q) % 2 === 0 ? 1 : 0); } } up = !up; }
    return M;
  };
})(typeof window !== 'undefined' ? window : globalThis);
