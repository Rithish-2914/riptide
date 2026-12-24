/* RIPTIDE beach simulator: water, waves, swimmers, lifeguards. Draws a raw camera picture.
   It knows where the rip is; the vision engine does not. */
(function (root) {
  const W = 960, H = 600, ZW = W / 5, PX_M = 0.25;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const zoneOf = x => clamp(Math.floor(x / ZW), 0, 4);
  const shoreY = x => 470 + 8 * Math.sin(x / 140) + 5 * Math.sin(x / 53);
  function seeded(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  /** Concept risk model, 0-1. Same formula drives the simulator and the 48 h outlook. */
  function ripStrength(c) {
    const s = c.swell / 2.5, w = c.wind / 40;
    return clamp(0.12 + s * 0.55 + (1 - c.tide) * 0.25 + (c.onshore ? w * 0.2 : -w * 0.1), 0, 1);
  }

  class World {
    constructor(o = {}) {
      this.rnd = o.rng || Math.random; this.on = o.on || (() => {});
      this.cond = Object.assign({ swell: 1.4, tide: 0.3, wind: 18, onshore: true }, o.cond);
      this.ripX = o.ripX || 470; this.noRip = !!o.noRip; this.decoys = o.decoys || [];
      this.crowd = o.crowd === undefined ? 6 : o.crowd; this.tint = o.tint === undefined ? 0.4 : o.tint;
      this.now = 0; this.nextId = 1; this.crestTimer = 0;
      this.particles = []; this.crests = []; this.swimmers = []; this.guards = [];
      this.refresh();
      for (let i = 0; i < 700; i++) this.particles.push(this._particle({}));
      for (let y = 110; y < 470; y += 70) this.crests.push({ y, ph: this.rnd() * 6 });
      this.guards = [150, 480, 810].map((x, i) => ({ n: i + 1, hx: x, hy: 548, x, y: 548, state: 'idle', target: null }));
      for (let i = 0; i < this.crowd; i++) this.addSwimmer();
      for (let i = 0; i < 200; i++) this.step(1);
    }
    refresh() { this.S = ripStrength(this.cond); this.swellN = this.cond.swell / 2.5; this.ripOn = !this.noRip && this.S > 0.32; }
    hw(y) { return 20 + (shoreY(this.ripX) - y) * 0.06; }
    headR() { return 55 + 45 * this.S; }
    flow(x, y) {
      if (y > shoreY(x) || y < 100) return [0, 0];
      const { S, ripX, ripOn } = this, push = 0.18 + 0.25 * this.swellN;
      let vx = this.cond.onshore ? 0.05 : -0.05, vy = 0;
      if (y > 300) { vy += push; if (ripOn) vx += Math.sign(ripX - x) * 0.7 * S * Math.exp(-Math.abs(x - ripX) / 200); }
      if (ripOn) {
        const dx = x - ripX;
        if (y >= 230) { const h = this.hw(y); if (Math.abs(dx) < h) { const k = 1 - (dx / h) ** 2; vy -= 2.6 * S * k + (y > 300 ? push * k : 0); vx *= 1 - k; } }
        else { const r = Math.hypot(dx, (y - 200) * 1.3), R = this.headR(); if (r < R) { const k = 1 - r / R; vx += dx / (r + 1) * 0.9 * S * k; vy += -0.5 * S * k + (y - 200) / (r + 1) * 0.5 * S * k; } }
      }
      return [vx, vy];
    }
    inChannel(x, y) {
      if (!this.ripOn || y > shoreY(x)) return false;
      return y >= 230 ? Math.abs(x - this.ripX) < this.hw(y) : Math.hypot(x - this.ripX, (y - 200) * 1.3) < this.headR();
    }
    _particle(p) { p.x = this.rnd() * W; p.y = 110 + Math.pow(this.rnd(), 0.7) * (shoreY(p.x) - 112); p.age = 0; p.life = 200 + this.rnd() * 300; return p; }
    target(side) {
      const R = this.rnd;
      for (let i = 0; i < 30; i++) {
        const x = 30 + R() * (W - 60), y = 345 + R() * (shoreY(x) - 360);
        if (Math.abs(x - this.ripX) > 100 && (!side || Math.sign(x - this.ripX) === side)) return [x, y];
      }
      return [clamp(this.ripX + (side || 1) * 200, 30, W - 30), 400];
    }
    sideOf(x) { return Math.sign(x - this.ripX) || 1; }
    addSwimmer() {
      const [x, y] = this.target(), t = this.target(this.sideOf(x));
      const s = { id: this.nextId++, x, y, tx: t[0], ty: t[1], state: 'swim', phase: this.rnd() * 6, track: [] };
      this.swimmers.push(s); return s;
    }
    retarget(s) { s.lure = false; const t = this.target(this.sideOf(s.x)); s.tx = t[0]; s.ty = t[1]; }
    /** Someone walks toward the calm-looking gap. */
    lure(heeds) {
      const c = this.swimmers.filter(s => s.state === 'swim' && !s.lure).sort((a, b) => Math.abs(a.x - this.ripX) - Math.abs(b.x - this.ripX));
      if (!c.length || !this.ripOn) return null;
      const s = c[0]; s.lure = true; s.heeds = heeds; s.early = 0; s.alerted = 0;
      s.tx = this.ripX + (this.rnd() - 0.5) * 10; s.ty = shoreY(this.ripX) - 42; return s;
    }
    moveRip(x) {
      this.ripX = x;
      for (const s of this.swimmers) if (s.state === 'swim') { if (Math.abs(s.x - x) < 100) s.x = clamp(x + this.sideOf(s.x) * 105, 20, W - 20); this.retarget(s); s.track = []; }
    }
    dispatch(s) {
      let b = null, bd = 1e9;
      for (const g of this.guards) if (g.state === 'idle' || g.state === 'return') { const d = Math.hypot(g.x - s.x, g.y - s.y); if (d < bd) { bd = d; b = g; } }
      if (!b) return null;
      b.state = 'run'; b.target = s; s.rescuer = b; return { guard: b, metres: Math.round(bd * PX_M) };
    }
    step(k) {
      this.now += k * 16.67; const now = this.now, R = this.rnd;
      for (const p of this.particles) {
        const [vx, vy] = this.flow(p.x, p.y);
        p.x += vx * 1.1 * k + (R() - 0.5) * 0.3; p.y += vy * 1.1 * k + (R() - 0.5) * 0.3; p.age += k;
        if (p.x < 0 || p.x > W || p.y < 100 || p.y > shoreY(p.x) || p.age > p.life) this._particle(p);
      }
      this.crestTimer -= k;
      if (this.crestTimer <= 0) { this.crests.push({ y: 110, ph: R() * 6 }); this.crestTimer = 150 - this.swellN * 70; }
      for (const c of this.crests) c.y += (0.45 + this.swellN * 0.5) * k;
      this.crests = this.crests.filter(c => c.y < 480);

      for (const s of this.swimmers) {
        s.phase += 0.08 * k;
        const [vx, vy] = this.flow(s.x, s.y);
        if (s.state === 'swim') {
          const dx = s.tx - s.x, dy = s.ty - s.y, d = Math.hypot(dx, dy) || 1;
          if (!s.lure && (d < 6 || R() < 0.002 * k)) this.retarget(s);
          s.x += dx / d * 0.3 * k + (s.lure ? vx * 0.35 * k : 0);
          s.y = Math.min(s.y + dy / d * 0.3 * k + Math.max(0, vy) * 0.3 * k, shoreY(s.x) - 6);
          if (this.inChannel(s.x, s.y) && this.flow(s.x, s.y)[1] < -0.35) { s.lure = false; s.state = 'drift'; s.t0 = now; this.on('drift', s); }
        } else if (s.state === 'drift') {
          s.x += vx * 0.8 * k + Math.sin(s.phase) * 0.2 * k; s.y = Math.max(115, s.y + Math.min(vy, -0.15) * 0.8 * k);
        } else if (s.state === 'carried') { s.x = s.rescuer.x + 7; s.y = s.rescuer.y; }
        else if (s.state === 'safe' && now > s.safeUntil) s.state = 'gone';
      }
      this.swimmers = this.swimmers.filter(s => s.state !== 'gone');
      while (this.swimmers.length < this.crowd - 1) this.addSwimmer();

      for (const g of this.guards) {
        const go = (x, y, v, near) => { const dx = x - g.x, dy = y - g.y, d = Math.hypot(dx, dy); if (d < near) return true; const m = Math.min(d, v * k); g.x += dx / d * m; g.y += dy / d * m; return false; };
        const s = g.target;
        if (g.state === 'run' && go(s.x, s.y, g.y < shoreY(g.x) ? 1.5 : 2.3, 9)) {
          s.state = 'carried'; g.state = 'tow';
          const tx = clamp(s.x + this.sideOf(s.x) * 90, 20, W - 20); g.tow = [tx, shoreY(tx) + 14];
          this.on('reached', { g, s });
        } else if (g.state === 'tow' && go(...g.tow, 1.15, 4)) {
          s.state = 'safe'; s.safeUntil = now + 6000; s.y = g.y + 8; g.state = 'return'; g.target = null; this.on('rescued', { g, s });
        } else if (g.state === 'return' && go(g.hx, g.hy, 1.8, 3)) { g.state = 'idle'; g.x = g.hx; g.y = g.hy; }
      }
    }
    /** The raw camera picture: no labels, no overlay. This is all the AI gets. */
    draw(ctx) {
      const { ripX, S, ripOn, now } = this;
      const g = ctx.createLinearGradient(0, 0, 0, 480);
      g.addColorStop(0, '#061820'); g.addColorStop(1, '#0F3E4C'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const patch = (x0, a) => {               // dark, wave-free water: a rip looks like this, but so does a reef
        const sy = shoreY(x0), hw = y => 20 + (sy - y) * 0.06, R = 55 + 45 * S;
        ctx.fillStyle = `rgba(3,12,16,${a})`; ctx.beginPath(); ctx.moveTo(x0 - hw(sy), sy);
        for (let y = sy; y >= 230; y -= 10) ctx.lineTo(x0 - hw(y), y);
        ctx.ellipse(x0, 200, R, R / 1.3, 0, Math.PI * 0.75, Math.PI * 2.25);
        for (let y = 230; y <= sy; y += 10) ctx.lineTo(x0 + hw(y), y);
        ctx.closePath(); ctx.fill();
      };
      if (ripOn) patch(ripX, this.tint * S);
      for (const d of this.decoys) patch(d, this.tint * S);
      ctx.fillStyle = 'rgba(234,246,242,0.5)';
      for (const p of this.particles) ctx.fillRect(p.x, p.y, 2.3, 2.3);
      const gaps = ripOn ? [ripX, ...this.decoys] : this.decoys;
      ctx.lineCap = 'round';
      for (const c of this.crests) {
        const t = clamp((c.y - 110) / 360, 0, 1);
        ctx.strokeStyle = `rgba(234,246,242,${0.12 + 0.7 * t * t})`; ctx.lineWidth = 1 + 4 * t * t; ctx.beginPath();
        let pen = false;
        for (let x = 0; x <= W; x += 8) {
          const y = c.y + Math.sin(x / 60 + c.ph) * 4 * (1 - t) + Math.sin(x / 23 + c.ph * 2) * 1.5;
          if (y > shoreY(x) - 2 || (c.y > 250 && gaps.some(q => Math.abs(x - q) < this.hw(c.y) + 14))) { pen = false; continue; }
          if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; }
        }
        ctx.stroke();
      }
      ctx.fillStyle = '#C9A66B'; ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 8) ctx.lineTo(x, shoreY(x));
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(234,246,242,0.75)'; ctx.lineWidth = 3; ctx.beginPath();
      for (let x = 0; x <= W; x += 8) { const y = shoreY(x) + Math.sin(x / 20 + now / 400) * 1.5; x ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke();
      for (const s of this.swimmers) {
        if (s.state === 'drift') { ctx.strokeStyle = 'rgba(234,246,242,0.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(s.x, s.y, 8 + (s.phase * 3 % 8), 0, 7); ctx.stroke(); }
        const a = Math.sin(s.phase) * 4;
        if (s.state !== 'safe') { ctx.strokeStyle = '#F2C9A0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(s.x - 8, s.y + a); ctx.lineTo(s.x, s.y + 2); ctx.lineTo(s.x + 8, s.y - a); ctx.stroke(); }
        ctx.fillStyle = '#F2C9A0'; ctx.beginPath(); ctx.arc(s.x, s.y, 4.5, 0, 7); ctx.fill();
      }
    }
  }
  Object.assign(root, { World, BEACH: { W, H, ZW, PX_M, shoreY, zoneOf, clamp, seeded, ripStrength } });
})(typeof window !== 'undefined' ? window : globalThis);
