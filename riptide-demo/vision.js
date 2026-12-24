/* RIPTIDE vision engine.
   Input: grayscale frames. Nothing else. It never sees the simulator's settings.
   Method: ensemble correlation (as in particle image velocimetry). For each patch of water we
   correlate consecutive frames over a range of shifts, average those correlation surfaces over
   about two seconds, and take the peak. Each frame is first smoothed and lined up with the
   long-term average picture, so a camera shaking on its pole doesn't look like moving water. Averaging cancels random flicker and leaves steady drift.
   A rip is a connected, seaward-moving, elongated group of patches that persists. */
(function (root) {
  class RipVision {
    constructor(o = {}) {
      this.W = o.W || 320; this.H = o.H || 200;
      this.cell = o.cell || 10; this.half = o.half || 7;
      this.r = Object.assign({ x: 4, up: 7, down: 4 }, o.range);   // search range in pixels
      this.sea = o.sea || [0, -1];                                  // unit vector pointing out to sea
      this.minSpeed = o.minSpeed || 0.9;                            // px per frame
      this.minQ = o.minQ || 0.16;                                   // strong match, or…
      this.minZ = o.minZ || 5.5;                                    // …a peak this many deviations above the rest
      this.frame = o.frame || [0, 0, this.W, this.H];               // picture area, without letterbox bars
      this.decay = o.decay || 0.93;
      this.water = o.water || (() => true);                         // (x, y) in engine pixels
      this.nx = Math.floor(this.W / this.cell); this.ny = Math.floor(this.H / this.cell);
      this.reset();
    }
    reset() {
      const n = this.W * this.H, r = this.r;
      this.shift = [0, 0]; this.tmp = new Float32Array(n); this.im = new Float32Array(n);
      this.bg = null; this.prev = new Float32Array(n); this.cur = new Float32Array(n);
      this.sw = 2 * r.x + 1; this.sh = r.up + r.down + 1; this.ns = this.sw * this.sh;
      this.cells = [];
      const m = this.half;
      for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) {
        const x = Math.round((i + 0.5) * this.cell), y = Math.round((j + 0.5) * this.cell);
        if (x - m - r.x < 0 || x + m + r.x >= this.W || y - m - r.up < 0 || y + m + r.down >= this.H) continue;
        if (!this.water(x, y) || !this.water(x, y + m) || !this.water(x, y - m)) continue;
        this.cells.push({ i, j, x, y, C: new Float32Array(this.ns), E: 0, u: 0, v: 0, q: 0, out: 0, rip: false });
      }
      this.grid = new Map(this.cells.map(c => [c.j * this.nx + c.i, c]));
      this.frames = 0; this.hist = []; this.det = null; this.ms = 0;
    }
    /** gray: Float32Array(W*H), 0..255. Returns the confirmed detection or null. */
    push(gray) {
      const t0 = performance.now(), { W, H } = this, n = W * H;
      gray = this._smooth(gray);
      if (!this.bg) { this.bg = Float32Array.from(gray); return null; }
      gray = this._stabilise(gray);
      // global brightness change (clouds, auto exposure) is not motion
      let d = 0; for (let i = 0; i < n; i += 7) d += gray[i] - this.bg[i];
      d /= Math.ceil(n / 7);
      const cur = this.cur, bg = this.bg;
      for (let i = 0; i < n; i++) {
        const f = gray[i] - bg[i] - d;
        cur[i] = f > 22 ? 22 : f < -22 ? -22 : f;       // bright wave crests must not drown out foam
        bg[i] += 0.06 * (gray[i] - bg[i]);
      }
      this.frames++;
      if (this.frames > 2) { for (const c of this.cells) this._correlate(c); this._classify(); }
      const t = this.prev; this.prev = this.cur; this.cur = t;
      this.ms = this.ms * 0.9 + (performance.now() - t0) * 0.1;
      return this.det;
    }
    /** 3x3 mean: cuts sensor noise about threefold. */
    _smooth(g) {
      const { W, H, tmp, im } = this;
      for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) tmp[p] = (g[x ? p - 1 : p] + g[p] + g[x < W - 1 ? p + 1 : p]) / 3;
      for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) im[p] = (tmp[y ? p - W : p] + tmp[p] + tmp[y < H - 1 ? p + W : p]) / 3;
      return im;
    }
    /** Finds how far the whole picture moved against the long-term average and moves it back. */
    _stabilise(g) {
      const { W, H, bg, tmp } = this, [x0, y0, x1, y1] = this.frame, M = 9; let [a, b] = this.shift;
      const at = (x, y) => { const i = x | 0, j = y | 0, f = x - i, e = y - j, p = j * W + i; return (g[p] * (1 - f) + g[p + 1] * f) * (1 - e) + (g[p + W] * (1 - f) + g[p + W + 1] * f) * e; };
      for (let it = 0; it < 6; it++) {
        let xx = 0, xy = 0, yy = 0, ex = 0, ey = 0, m = 0, k = 0;
        const X0 = Math.max(M, Math.ceil(x0 + M)), Y0 = Math.max(M, Math.ceil(y0 + M)), X1 = Math.min(W - M, x1 - M), Y1 = Math.min(H - M, y1 - M);
        for (let y = Y0; y < Y1; y += 6) for (let x = X0; x < X1; x += 6) { m += at(x + a, y + b) - bg[y * W + x]; k++; }
        m /= k || 1;
        for (let y = Y0; y < Y1; y += 2) for (let x = X0; x < X1; x += 2) {
          const p = y * W + x, gx = (bg[p + 1] - bg[p - 1]) / 2, gy = (bg[p + W] - bg[p - W]) / 2;
          if (gx * gx + gy * gy < 4) continue;
          const e = at(x + a, y + b) - bg[p] - m, w = 1 / (1 + (e / 20) ** 2);     // moving foam gets little say
          xx += w * gx * gx; xy += w * gx * gy; yy += w * gy * gy; ex += w * gx * e; ey += w * gy * e;
        }
        xx += 50; yy += 50; const D = xx * yy - xy * xy, da = (yy * ex - xy * ey) / D, db = (xx * ey - xy * ex) / D;
        a = Math.max(-8, Math.min(8, a - da)); b = Math.max(-8, Math.min(8, b - db));
        if (Math.abs(da) + Math.abs(db) < .02) break;
      }
      this.shift = [a, b];
      if (Math.abs(a) + Math.abs(b) < .05) return g;
      for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) tmp[p] = at(Math.max(0, Math.min(W - 1.01, x + a)), Math.max(0, Math.min(H - 1.01, y + b)));
      return tmp;
    }
    _correlate(c) {
      const { W, half: m, r, decay, prev, cur, sw } = this, C = c.C;
      let e1 = 0, e2 = 0;
      for (let y = c.y - m; y <= c.y + m; y++) for (let x = c.x - m, p = y * W + x; x <= c.x + m; x++, p++) { e1 += prev[p] * prev[p]; e2 += cur[p] * cur[p]; }
      c.E = c.E * decay + Math.sqrt(e1 * e2);
      let k = 0, best = -Infinity, bk = 0, m1 = 0, m2 = 0;
      for (let dy = -r.up; dy <= r.down; dy++) for (let dx = -r.x; dx <= r.x; dx++, k++) {
        let s = 0; const off = dy * W + dx;
        for (let y = c.y - m; y <= c.y + m; y++) { const a = y * W + c.x - m, b = a + 2 * m; for (let p = a; p <= b; p++) s += prev[p] * cur[p + off]; }
        const v = C[k] = C[k] * decay + s;
        m1 += v; m2 += v * v; if (v > best) { best = v; bk = k; }
      }
      const ix = bk % sw, iy = (bk - ix) / sw;
      const sub = (a, b, d) => { const z = a - 2 * b + d; return z < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - d) / z)) : 0; };
      const sx = ix > 0 && ix < sw - 1 ? sub(C[bk - 1], best, C[bk + 1]) : 0;
      const sy = iy > 0 && iy < this.sh - 1 ? sub(C[bk - sw], best, C[bk + sw]) : 0;
      c.u = ix - r.x + sx; c.v = iy - r.up + sy;
      c.q = c.E > 1 ? best / c.E : 0;
      m1 /= this.ns; const sd = Math.sqrt(Math.max(1e-9, m2 / this.ns - m1 * m1)); c.z = (best - m1) / sd;
      c.sure = c.q > this.minQ || (c.q > .04 && c.z > this.minZ);
      c.out = c.u * this.sea[0] + c.v * this.sea[1];
    }
    _classify() {
      const ok = c => c.sure && c.out > this.minSpeed && c.out > 0.8 * Math.hypot(c.u, c.v);
      const seen = new Set(); let best = null;
      for (const c of this.cells) {
        c.rip = false;
        if (seen.has(c) || !ok(c)) continue;
        const comp = [], st = [c]; seen.add(c);
        while (st.length) {
          const a = st.pop(); comp.push(a);
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const i = a.i + di, j = a.j + dj; if (i < 0 || i >= this.nx) continue;
            const b = this.grid.get(j * this.nx + i);
            if (b && !seen.has(b) && ok(b)) { seen.add(b); st.push(b); }
          }
        }
        const along = comp.map(a => a.i * this.sea[0] + a.j * this.sea[1]);
        const span = Math.max(...along) - Math.min(...along) + 1;
        if (comp.length >= 6 && span >= 5 && (!best || comp.length > best.comp.length)) best = { comp, span };
      }
      let cx = null;
      if (best) { cx = best.comp.reduce((s, c) => s + c.x, 0) / best.comp.length; }
      this.hist.push(best ? cx : null); if (this.hist.length > 12) this.hist.shift();
      const agree = cx === null ? 0 : this.hist.filter(h => h !== null && Math.abs(h - cx) < 30).length / 12;
      if (best) for (const c of best.comp) c.rip = true;
      if (best && agree >= 0.5) {
        const xs = best.comp.map(c => c.x), ys = best.comp.map(c => c.y), h = this.cell / 2;
        const speed = best.comp.reduce((s, c) => s + c.out, 0) / best.comp.length;
        const q = best.comp.reduce((s, c) => s + c.q, 0) / best.comp.length;
        this.det = {
          x: Math.min(...xs) - h, y: Math.min(...ys) - h,
          w: Math.max(...xs) - Math.min(...xs) + 2 * h, h: Math.max(...ys) - Math.min(...ys) + 2 * h,
          cx, speed, cells: best.comp,
          // a 0-1 evidence score, not a calibrated probability: size, persistence, correlation quality
          score: 0.35 * Math.min(1, best.comp.length / 16) + 0.35 * agree + 0.3 * Math.min(1, q / 0.5),
          age: 0
        };
      } else if (this.det && ++this.det.age > 10) this.det = null;   // ride out brief dropouts (~1 s)
    }
    /** Is this point inside the detected channel (or right at its mouth, within pad px)? */
    inRip(x, y, pad = 6) {
      const d = this.det; if (!d) return false;
      let near = null, bd = Infinity;
      for (const c of d.cells) { const dd = Math.abs(c.y - y); if (dd < bd) { bd = dd; near = [c]; } else if (dd === bd) near.push(c); }
      if (bd > this.cell * 3) return false;
      return near.some(c => Math.abs(c.x - x) <= this.cell / 2 + pad);
    }
  }
  function toGray(img, out) {
    const a = img.data; for (let i = 0, p = 0; i < out.length; i++, p += 4) out[i] = 0.299 * a[p] + 0.587 * a[p + 1] + 0.114 * a[p + 2];
    return out;
  }
  root.RipVision = RipVision; root.toGray = toGray;
})(typeof window !== 'undefined' ? window : globalThis);
