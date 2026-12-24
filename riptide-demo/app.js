window.VFX = window.VFX || { on: true };
(() => {
  const { W, H, ZW, shoreY, zoneOf, clamp, ripStrength } = BEACH;
  const $ = id => document.getElementById(id), ZN = 'ABCDE', K = 3;      // K: camera px per engine px
  const cv = $('cam'), ctx = cv.getContext('2d');
  const EW = W / K, EH = H / K;
  const small = Object.assign(document.createElement('canvas'), { width: EW, height: EH }), sx = small.getContext('2d', { willReadFrequently: true });
  const gray = new Float32Array(EW * EH);
  const col = { ok: '#2BFF88', warn: '#FF9F1C', bad: '#FF2347' }, level = r => r >= 65 ? 'bad' : r >= 35 ? 'warn' : 'ok';
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, fmtS = a => a.length ? avg(a).toFixed(1) + ' s' : '–';
  const pressed = (el, on) => el.setAttribute('aria-pressed', !!on);
  function fit() { const d = Math.min(2, devicePixelRatio || 1); cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); }
  fit(); addEventListener('resize', fit);

  const BEACHES = { Calangute: [15.54, 73.75], Baga: [15.56, 73.74], Morjim: [15.63, 73.73], Colva: [15.28, 73.91], Palolem: [15.01, 74.02] };
  let beach = 'Calangute', lang = 'en', aiView = true, vectors = true, paused = false, sound = false, last = performance.now();
  let queue = [], poleAlarm = [0, 0, 0, 0, 0], zoneRisk = [0, 0, 0, 0, 0], zoneAlerted = [-1e9, -1e9, -1e9, -1e9, -1e9];
  let phones = 0, rescues = 0, turned = 0, reach = [], lead = [], events = [], lastAlert = null, lastV = 0, autoNext = 9000, detZone = -1;
  const heat = new Float32Array(48);

  // ---------- simulated beach + vision ----------
  const simWater = (x, y) => y > 38 && y * K < shoreY(x * K) - 6;
  const newEngine = () => new RipVision({ water: simWater });
  let engine = newEngine();
  let world = new World({ on: onWorld });
  let video = null, game = null, tour = null;

  function clock() { const t = 16 * 3600 + 1800 + Math.floor(world.now / 1000); return [t / 3600 % 24, t / 60 % 60, t % 60].map(v => String(Math.floor(v)).padStart(2, '0')).join(':'); }
  function log(tag, msg, lvl = 'info') {
    events.push([clock(), beach, tag, msg]); if (events.length > 2000) events.shift();
    const li = document.createElement('li'); li.className = lvl;
    [['time', '', clock()], ['span', 't', tag], ['span', 'm', msg]].forEach(([e, c, t]) => { const n = document.createElement(e); n.className = c; n.textContent = t; li.append(n); });
    $('log').prepend(li); while ($('log').children.length > 40) $('log').lastChild.remove();
  }
  const emit = (type, d) => dispatchEvent(new CustomEvent('riptide', { detail: Object.assign({ type }, d) }));
  const at = (s, z) => ({ x: s.x, y: s.y, id: s.id, zone: ZN[z === undefined ? zoneOf(s.x) : z] });
  const after = (ms, fn) => queue.push({ at: world.now + ms, fn });

  // ---------- agent: turns what the camera measured into actions ----------
  function publish(m) {
    m.beach = beach;
    if (channel) channel.postMessage(m);
    if (server) fetch('/api/alert', { method: 'POST', body: JSON.stringify(m) }).catch(() => {});
  }
  function warnZone(z, type, s) {
    poleAlarm[z] = world.now + 14000; lastAlert = { z, at: world.now }; renderBubble();
    if (world.now - zoneAlerted[z] > 12000) {
      const n = 8 + Math.floor(Math.random() * 22); phones += n;
      log('AGENT', `Pole ${ZN[z]} red. ${n} simulated phones near Zone ${ZN[z]} warned in 5 languages.`, 'warn'); siren();
    }
    zoneAlerted[z] = world.now;
    publish(Object.assign({ type, zone: ZN[z], swimmer: s.id }, s.rescuer ? { tower: s.rescuer.n, metres: s.metres } : {}));
    const stamp = lastAlert; after(14000, () => { if (lastAlert === stamp) { publish({ type: 'clear' }); renderBubble(); } });
  }
  function wrist(face, title, text, buzz) {
    $('wFace').textContent = face; $('wTitle').textContent = title; $('wText').textContent = text;
    const w = $('wrist'); w.classList.remove('buzz'); if (buzz) { void w.offsetWidth; w.classList.add('buzz'); }
  }
  /** Runs after every vision frame. Uses the detected channel and tracked positions only. */
  function assess() {
    const now = world.now;
    for (const s of world.swimmers) {
      if (s.state !== 'swim' && s.state !== 'drift') continue;
      s.track.push([s.x, s.y, now]); if (s.track.length > 9) s.track.shift();
      s.path = null;
      if (s.alerted) { if (!s.rescuer) send(s); continue; }
      if (engine.inRip(s.x / K, s.y / K, 2)) {
        s.alerted = now; const z = zoneOf(s.x);
        log('VISION', `Swimmer #${s.id} is inside the detected rip.`, 'bad'); send(s); warnZone(z, 'danger', s); emit('danger', at(s)); continue;
      }
      const a = s.track[0], dt = now - a[2];
      if (!engine.det || dt < 600 || s.state !== 'swim') { s.hits = 0; continue; }
      const vx = (s.x - a[0]) / dt, vy = (s.y - a[1]) / dt; let hit = 0;
      for (let t = 500; t <= 4000 && !hit; t += 250) if (engine.inRip((s.x + vx * t) / K, (s.y + vy * t) / K, 0)) hit = t;
      s.hits = hit ? (s.hits || 0) + 1 : 0;
      if (hit) s.path = [s.x + vx * hit, s.y + vy * hit];
      if (s.hits === 3 && !(s.early && now - s.early < 20000)) {
        s.early = now; const z = zoneOf(s.path[0]);
        log('FORECAST', `Swimmer #${s.id} is on course to enter the rip in about ${(hit / 1000).toFixed(0)} s.`, 'warn');
        wrist('!', 'Nearest wristband', `Watch swimmer #${s.id}: heading into the rip, Zone ${ZN[z]}.`, true); warnZone(z, 'early', s); emit('early', at(s, z));
        if (s.heeds !== false) after(700, () => { if (s.state === 'swim') { world.retarget(s); s.path = null; turned++; emit('turned', at(s)); log('OUTCOME', `Swimmer #${s.id} saw the red pole and turned back. No rescue needed.`, 'ok'); } });
      }
    }
  }
  function send(s) {
    const d = world.dispatch(s);
    if (!d) { if (!s.waiting) { s.waiting = true; log('AGENT', `All lifeguards busy. Calling backup for swimmer #${s.id}.`, 'bad'); } return; }
    s.metres = d.metres;
    log('AGENT', `Tower ${d.guard.n} lifeguard sent, ${d.metres} m away.`, 'warn');
    wrist('T' + d.guard.n, `Tower ${d.guard.n} wristband`, `GO: swimmer #${s.id} in rip, Zone ${ZN[zoneOf(s.x)]}, ${d.metres} m.`, true);
  }
  function onWorld(type, e) {
    if (type === 'drift') {
      if (e.early) lead.push((world.now - e.early) / 1000);
      const s = e; after(12000, () => { if (s.state === 'drift' && !s.alerted) { s.alerted = world.now; log('MISSED', `The camera missed swimmer #${s.id}. A lifeguard spotted them by eye.`, 'bad'); send(s); } });
    } else if (type === 'reached') { emit('reached', at(e.s)); reach.push((world.now - e.s.t0) / 1000 || 0); log('RESCUE', `Tower ${e.g.n} reached swimmer #${e.s.id}. Towing sideways, out of the rip.`, 'ok'); }
    else if (type === 'rescued') { rescues++; emit('rescued', at(e.s)); log('RESCUE', `Swimmer #${e.s.id} is safe on the sand.`, 'ok'); wrist('T' + e.g.n, `Tower ${e.g.n} wristband`, 'Rescue complete. Back on watch.', false); }
  }
  let ac = null;
  function siren() {
    if (!sound) return; ac = ac || new AudioContext(); const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    for (let i = 0; i < 3; i++) { o.frequency.setValueAtTime(650, t + i * .5); o.frequency.linearRampToValueAtTime(1100, t + i * .5 + .25); o.frequency.linearRampToValueAtTime(650, t + i * .5 + .5); }
    g.gain.value = .12; o.connect(g).connect(ac.destination); o.start(); o.stop(t + 1.5);
  }

  // ---------- vision tick ----------
  function look() {
    sx.setTransform(1 / K, 0, 0, 1 / K, 0, 0); world.draw(sx);
    engine.push(toGray(sx.getImageData(0, 0, EW, EH), gray));
    if (game) return;
    const d = engine.det, z = d ? zoneOf(d.cx * K) : -1;
    if (z !== detZone) {
      if (z >= 0) emit('detect', { x: d.cx * K, y: (d.y + d.h / 2) * K, zone: ZN[z] });
      if (z >= 0) log('VISION', `Rip measured in Zone ${ZN[z]}: water moving out to sea.`, 'bad'); else log('VISION', 'No rip in view.', 'ok');
      detZone = z;
    }
    if (d) for (const c of d.cells) heat[clamp(Math.floor(c.x * K / W * 48), 0, 47)] += 1;
    assess();
  }

  // ---------- panels ----------
  [...ZN].forEach((n, i) => { const d = document.createElement('div'); d.className = 'zone'; d.innerHTML = `<span class="name">Zone ${n}</span><div class="track"><i id="zb${i}"></i></div><span class="val" id="zv${i}">0</span><span class="pill ok" id="zp${i}">LOW</span>`; $('zones').append(d); });
  for (let i = 0; i < 48; i++) $('heat').append(document.createElement('i'));
  function panels() {
    const d = engine.det;
    for (let i = 0; i < 5; i++) {
      let r = 8 + world.swellN * 14;
      if (d) r += 66 * d.score * Math.max(0, 1 - Math.abs((i + .5) * ZW - d.cx * K) / 230);
      for (const s of world.swimmers) if (s.alerted && (s.state === 'drift' || s.state === 'carried') && zoneOf(s.x) === i) r += 30;
      zoneRisk[i] += (clamp(r, 0, 100) - zoneRisk[i]) * .3;
      const v = Math.round(zoneRisk[i]), L = level(v);
      $('zb' + i).style.cssText = `width:${v}%;background:${col[L]}`; $('zv' + i).textContent = v;
      $('zp' + i).className = 'pill ' + L; $('zp' + i).textContent = { ok: 'LOW', warn: 'CAUTION', bad: 'DANGER' }[L];
    }
    const m = Math.max(1, ...heat); [...$('heat').children].forEach((e, i) => e.style.opacity = .08 + .92 * heat[i] / m);
    $('sTurned').textContent = turned; $('sLead').textContent = fmtS(lead); $('sAlerts').textContent = phones; $('sRescues').textContent = rescues; $('sResp').textContent = fmtS(reach);
    $('clock').textContent = `${beach.toUpperCase()} · SIMULATED · ${clock()}`;
    $('evid').textContent = !d ? 'no rip found' : `evidence ${Math.round(d.score * 100)}/100`;
    $('vms').textContent = `${engine.ms.toFixed(0)} ms per frame`;
  }
  function renderBubble() {
    const hot = lastAlert && world.now - lastAlert.at < 14000, b = $('bubble');
    b.className = 'bubble' + (hot ? ' alarm' : ''); b.lang = lang; b.textContent = hot ? ALERTS.warn(lang, beach, ZN[lastAlert.z]) : ALERTS.clear(lang);
  }

  // ---------- drawing ----------
  const mono = '700 11px "JetBrains Mono", monospace';
  function tag(t, x, y, bg) { ctx.font = '700 12px "JetBrains Mono", monospace'; const w = ctx.measureText(t).width + 14; x = clamp(x, 0, W - w); ctx.fillStyle = bg; ctx.fillRect(x, y - 20, w, 20); ctx.fillStyle = '#08080D'; ctx.fillText(t, x + 7, y - 6); }
  function arrow(x, y, dx, dy, h = 5) { const m = Math.hypot(dx, dy) || 1, a = dx / m, b = dy / m; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx, y + dy); ctx.moveTo(x + dx - a * h + b * h * .7, y + dy - b * h - a * h * .7); ctx.lineTo(x + dx, y + dy); ctx.lineTo(x + dx - a * h - b * h * .7, y + dy - b * h + a * h * .7); ctx.stroke(); }
  // Light streaks carried by the measured flow field (not by the simulator's own numbers).
  let trails = [], trailT = 0;
  function flowTrails(eng) {
    const dt = clamp((world.now - trailT) / 1000, 0, .1); trailT = world.now; const sure = eng.cells.filter(c => c.sure), hot = eng.det ? sure.filter(c => c.rip) : [];
    if (!sure.length) { trails = []; return; }
    while (trails.length < 230) trails.push({ life: 0 });
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (const p of trails) {
      let c = p.life > 0 && eng.grid.get(Math.floor(p.y / K / eng.cell) * eng.nx + Math.floor(p.x / K / eng.cell));
      if (!c || !c.sure) { c = hot.length && Math.random() < .4 ? hot[Math.random() * hot.length | 0] : sure[Math.random() * sure.length | 0]; p.x = (c.x + (Math.random() - .5) * eng.cell) * K; p.y = (c.y + (Math.random() - .5) * eng.cell) * K; p.max = p.life = .5 + Math.random() * 1.1; }
      const vx = c.u * K * 10, vy = c.v * K * 10, rip = c.rip && eng.det, a = Math.sin(Math.PI * clamp(p.life / p.max, 0, 1)); p.x += vx * dt; p.y += vy * dt; p.life -= dt;
      const L = rip ? .22 : .16, g = ctx.createLinearGradient(p.x, p.y, p.x - vx * L, p.y - vy * L), q = rip ? '252,238,10' : '0,200,255';
      g.addColorStop(0, `rgba(${q},${(rip ? .95 : .34) * a})`); g.addColorStop(1, `rgba(${q},0)`); ctx.strokeStyle = g; ctx.lineWidth = rip ? 2.6 : 1.2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - vx * L, p.y - vy * L); ctx.stroke();
    }
    ctx.restore();
  }
  /** Targeting ring that snaps onto a swimmer when they are first flagged. */
  function reticle(s, c, since) {
    const k = clamp((world.now - since) / 450, 0, 1), e = 1 - (1 - k) ** 3, R = 74 - 50 * e; ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(world.now / 900 + (1 - e) * 2.5); ctx.strokeStyle = c; ctx.globalAlpha = .35 + .65 * e; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, R, i * 2.094, i * 2.094 + 1.25); ctx.stroke(); } ctx.restore();
  }
  function beam(x, y, c, sweep) {
    const a = -Math.PI / 2 + Math.sin(world.now / 700) * sweep, L = 330, g = ctx.createRadialGradient(x, y, 4, x, y, L); g.addColorStop(0, c + 'AA'); g.addColorStop(.35, c + '33'); g.addColorStop(1, c + '00');
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, L, a - .16, a + .16); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function drawAI(eng) {
    if (vectors) for (const c of eng.cells) {
      if (!c.sure) continue; const m = Math.hypot(c.u, c.v); if (m < .3) continue;
      const hot = c.rip && eng.det, L = Math.min(m * 5, 22) / m;
      ctx.strokeStyle = hot ? 'rgba(252,238,10,.95)' : 'rgba(0,240,255,.38)'; ctx.lineWidth = hot ? 2.4 : 1.2; arrow(c.x * K, c.y * K, c.u * L, c.v * L);
    }
    const d = eng.det; if (!d) return;
    const x = d.x * K, y = d.y * K, w = d.w * K, h = d.h * K, c = 20;
    ctx.fillStyle = 'rgba(252,238,10,.10)'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = '#FCEE0A'; ctx.lineWidth = 4; ctx.beginPath();
    for (const [a, b, e, f] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { ctx.moveTo(a, b + c * f); ctx.lineTo(a, b); ctx.lineTo(a + c * e, b); }
    ctx.stroke(); tag('RIP CURRENT // MEASURED', x, y - 3, '#FCEE0A');
  }
  /** False-colour tint for the screen only. The detector's copy of the picture (see look()) is never tinted. */
  function neon() {
    ctx.save(); ctx.globalCompositeOperation = 'color'; ctx.fillStyle = 'rgba(52,64,190,.62)'; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#A9A4C8'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += 8) ctx.lineTo(x, shoreY(x) + 2); ctx.lineTo(W, H); ctx.closePath(); ctx.fillStyle = '#131308'; ctx.fill(); ctx.clip();
    ctx.strokeStyle = 'rgba(252,238,10,.10)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = -200; x < W + 200; x += 40) { ctx.moveTo(W / 2 + (x - W / 2) * .8, 450); ctx.lineTo(W / 2 + (x - W / 2) * 1.25, H); }
    for (let y = 462, d = 14; y < H; y += d, d *= 1.25) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke(); ctx.restore();
    ctx.strokeStyle = '#FCEE0A'; ctx.lineWidth = 2; ctx.beginPath(); for (let x = 0; x <= W; x += 8) ctx.lineTo(x, shoreY(x) + 2); ctx.stroke();
    for (const s of world.swimmers) if (s.state === 'safe') { ctx.fillStyle = '#F2C9A0'; ctx.beginPath(); ctx.arc(s.x, s.y, 4.5, 0, 7); ctx.fill(); }
  }
  function drawSim() {
    world.draw(ctx); neon(); ctx.font = mono;
    if (!game) {
      for (const g of world.guards) { ctx.fillStyle = '#8A6A3A'; ctx.fillRect(g.hx - 13, 556, 26, 18); ctx.fillStyle = '#FF2347'; ctx.fillRect(g.hx - 15, 552, 30, 6); ctx.fillStyle = '#08080D'; ctx.fillText('T' + g.n, g.hx - 7, 570); }
      for (let i = 0; i < 5; i++) {
        const x = (i + .5) * ZW + 30, y = shoreY(x) + 46, al = poleAlarm[i] > world.now, L = al ? 'bad' : level(zoneRisk[i]), on = !al || Math.floor(world.now / 300) % 2 === 0;
        if (al && VFX.on) beam(x, y - 3, col.bad, .45);
        ctx.strokeStyle = '#8A8418'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y + 30); ctx.lineTo(x, y); ctx.stroke();
        ctx.save(); ctx.shadowColor = col[L]; ctx.shadowBlur = on ? 18 : 0; ctx.fillStyle = on ? col[L] : '#5a2a30'; ctx.beginPath(); ctx.arc(x, y - 3, 7, 0, 7); ctx.fill(); ctx.restore();
        ctx.fillStyle = '#FCEE0A'; ctx.fillText(ZN[i], x + 10, y + 26);
      }
      for (const g of world.guards) { ctx.fillStyle = '#FF2347'; ctx.strokeStyle = '#FF9F1C'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(g.x, g.y, 6, 0, 7); ctx.fill(); ctx.stroke(); if (g.state !== 'idle') { ctx.fillStyle = '#FF9F1C'; ctx.fillText('LG' + g.n, g.x + 9, g.y - 8); } }
    }
    if (game ? game.reveal : aiView) { if (VFX.on) flowTrails(engine); drawAI(engine); }
    if (!game && aiView) {
      ctx.font = mono;
      for (const s of world.swimmers) {
        if (s.state !== 'swim' && s.state !== 'drift') continue;
        const c = s.alerted ? col.bad : s.path ? col.warn : '#00F0FF';
        ctx.strokeStyle = ctx.fillStyle = c; ctx.lineWidth = s.alerted ? 2.5 : 1.5; ctx.strokeRect(s.x - 13, s.y - 13, 26, 26); ctx.fillText(s.alerted ? `#${s.id} IN RIP` : `#${s.id}`, s.x - 13, s.y - 17);
        if (VFX.on && (s.alerted || (s.early && s.path))) reticle(s, c, s.alerted || s.early);
        ctx.strokeStyle = c; ctx.lineWidth = 2;
        if (s.path) { ctx.setLineDash([5, 5]); ctx.lineDashOffset = -world.now / 40; arrow(s.x, s.y, s.path[0] - s.x, s.path[1] - s.y); ctx.setLineDash([]); }
        if (s.alerted && engine.det) { const e = s.x < engine.det.cx * K ? -1 : 1; ctx.strokeStyle = ctx.fillStyle = col.ok; ctx.lineWidth = 3; arrow(s.x + 18 * e, s.y, 62 * e, 0, 8); ctx.fillText('WAY OUT', s.x + (e > 0 ? 26 : -76), s.y + 18); }
      }
    }
  }
  function draw() {
    if (video) drawVideo(); else drawSim();
    ctx.fillStyle = 'rgba(8,8,13,.78)'; ctx.fillRect(0, 0, W, 30); ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.fillStyle = '#00F0FF'; ctx.fillText(video ? 'YOUR FOOTAGE · EXPERIMENTAL' : game ? 'SPOT THE RIP · CLICK WHERE THE WATER IS PULLING OUT' : aiView ? 'AI VIEW · ARROWS ARE MEASURED FROM THE PIXELS' : 'HUMAN VIEW · CAN YOU SPOT THE RIP?', 12, 20);
    const t = video ? '' : 'SIMULATED BEACH'; ctx.fillStyle = '#FCEE0A'; ctx.fillText(t, W - 12 - ctx.measureText(t).width, 20);
    if (paused) { ctx.fillStyle = 'rgba(8,8,13,.6)'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#F7F7F0'; ctx.font = '800 40px Syne, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('PAUSED', W / 2, H / 2); ctx.textAlign = 'left'; }
  }

  // ---------- your own footage ----------
  function videoRect() { const v = video.el, r = Math.min(W / (v.videoWidth || 16), H / (v.videoHeight || 10)), w = (v.videoWidth || 16) * r, h = (v.videoHeight || 10) * r; return [(W - w) / 2, (H - h) / 2, w, h]; }
  function setupVideo() {
    if (!video) return; const [x, y, w, h] = videoRect(), top = y + h * $('vTop').value / 100, bot = y + h * $('vBot').value / 100;
    const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[$('vSea').value];
    video.roi = [x, top, w, bot - top];
    video.eng = new RipVision({ frame: [x / K, y / K, (x + w) / K, (y + h) / K], sea: d, minSpeed: .5, range: { x: 6, up: 6, down: 6 }, water: (a, b) => a * K >= x && a * K <= x + w && b * K >= top && b * K <= bot }); video.t = -1; video.seen = 0;
    $('oStep').textContent = (+$('vStep').value).toFixed(1) + ' s';
  }
  function openVideo(src, stream) {
    closeVideo(); endGame(); endTour(); const el = document.createElement('video'); el.muted = el.loop = el.playsInline = true;
    video = { el, eng: null, t: -1, url: stream ? null : src }; if (stream) el.srcObject = src; else el.src = src;
    const mine = video;
    el.onloadedmetadata = () => { if (video === mine) { setupVideo(); el.play().catch(() => {}); } };
    el.onerror = () => { if (video === mine) { closeVideo(); $('viewHint').textContent = 'This browser can’t play that video. Try an MP4 (H.264) or WebM file.'; } };
    $('vPanel').hidden = false; $('viewHint').textContent = 'The same detector on your own clip. Works best with a fixed camera looking down at the surf. Give it 10–15 seconds to measure; short clips loop. It does not track swimmers here, and it can be wrong.';
  }
  function closeVideo() { if (!video) return; video.el.pause(); if (video.el.srcObject) video.el.srcObject.getTracks().forEach(t => t.stop()); if (video.url) URL.revokeObjectURL(video.url); video.el.onerror = null; video.el.removeAttribute('src'); video = null; $('vPanel').hidden = true; setView(true); }
  function drawVideo() {
    ctx.fillStyle = '#050509'; ctx.fillRect(0, 0, W, H); const v = video.el; if (!video.eng || v.readyState < 2) return;
    ctx.drawImage(v, ...videoRect());
    if (!paused && Math.abs(v.currentTime - video.t) >= +$('vStep').value) {
      const wrapped = v.currentTime < video.t; video.t = v.currentTime;
      if (wrapped) video.eng.frames = 1;                                    // don't compare the last frame with the first
      sx.setTransform(1, 0, 0, 1, 0, 0); sx.fillStyle = '#000'; sx.fillRect(0, 0, EW, EH); sx.setTransform(1 / K, 0, 0, 1 / K, 0, 0); sx.drawImage(v, ...videoRect());
      video.seen++; video.eng.push(toGray(sx.getImageData(0, 0, EW, EH), gray));
    }
    ctx.strokeStyle = 'rgba(0,240,255,.6)'; ctx.lineWidth = 1.5; ctx.setLineDash([8, 6]); ctx.strokeRect(...video.roi); ctx.setLineDash([]); drawAI(video.eng);
    tag(video.eng.det ? 'RIP-LIKE FLOW FOUND' : video.seen < 40 ? 'MEASURING…' : 'NO RIP-LIKE FLOW', 12, 62, video.eng.det ? '#FCEE0A' : '#00F0FF');
  }

  // ---------- spot-the-rip game ----------
  function startGame() { closeVideo(); endTour(); if (game) return endGame(); game = { home: world, eng: engine, round: 0, you: [], ai: [], reveal: false }; $('bGame').textContent = 'Leave game'; $('gamePanel').hidden = false; $('gRows').replaceChildren(); nextRound(); }
  function nextRound() {
    if (!game) return; if (++game.round > 5) return finishGame();
    const xs = []; while (xs.length < 3) { const x = 90 + Math.random() * (W - 180); if (xs.every(q => Math.abs(q - x) > 190)) xs.push(x); }
    world = new World({ crowd: 0, ripX: xs[0], decoys: xs.slice(1), cond: { swell: .9 + Math.random() * .9, tide: .4, wind: 12, onshore: true } });
    engine = newEngine(); lastV = world.now; Object.assign(game, { t0: world.now, reveal: false, aiT: null, miss: 0, done: false });
    $('gMsg').textContent = `Round ${game.round} of 5. Three dark gaps, one real rip. Click it (or press 1–5 for the zone, left to right).`;
  }
  function guess(x, isZone) {
    if (!game || game.done || paused) return;
    if (isZone ? zoneOf(world.ripX) === x : Math.abs(x - world.ripX) < 60) { emit('right', { x: world.ripX, y: 330 }); endRound((world.now - game.t0) / 1000 + game.miss * 5); }
    else { game.miss++; emit('wrong', {}); $('gMsg').textContent = 'Not that one. That water is only dark: nothing is flowing out. +5 s.'; }
  }
  function endRound(you) {
    game.done = game.reveal = true; const g = game, ai = g.aiT;
    g.you.push(you); g.ai.push(ai);
    const tr = document.createElement('tr'); for (const t of [g.round, you === null ? 'not found' : you.toFixed(1) + ' s' + (g.miss ? ` (${g.miss} wrong)` : ''), ai === null ? 'not yet' : ai.toFixed(1) + ' s']) { const td = document.createElement('td'); td.textContent = t; tr.append(td); } $('gRows').append(tr);
    $('gMsg').textContent = you === null ? 'Time’s up. Yellow arrows show the real rip.' : 'Correct. Yellow arrows show what the detector measured.';
    setTimeout(() => { if (game === g) nextRound(); }, 3500);
  }
  function finishGame() {
    const w = game.you.filter((y, i) => y !== null && (game.ai[i] === null || y < game.ai[i])).length;
    $('gMsg').textContent = `You were faster in ${w} of 5 rounds. Now imagine doing it for eight hours, on every stretch of beach at once.`; game.done = true;
    world = game.home; engine = newEngine(); lastV = world.now; game = null; $('bGame').textContent = 'Play again';
  }
  function endGame() { if (!game) return; world = game.home; engine = newEngine(); lastV = world.now; game = null; $('gamePanel').hidden = true; $('bGame').textContent = 'Spot the rip game'; }
  function gameTick() {
    const t = (world.now - game.t0) / 1000; if (game.done) return;
    if (game.aiT === null && engine.det && Math.abs(engine.det.cx * K - world.ripX) < 60) game.aiT = t;
    $('gTime').textContent = t.toFixed(1) + ' s'; if (t > 25) endRound(null);
  }

  // ---------- one-click pitch demo ----------
  let hero = null;
  const STEPS = [
    ['This is what a lifeguard sees. One strip of this water can kill you. Which one?', 9, null, () => setView(false)],
    ['RIPTIDE measures which way every patch of water is moving. The yellow strip is pulling out to sea.', 10, () => engine.det, () => { engine = newEngine(); setView(true); }],
    ['A swimmer heads for the calm-looking gap. RIPTIDE projects their path…', 3, () => hero && (hero.early || hero.state !== 'swim'), () => { hero = world.lure(false); }],
    ['…and turns the pole red before they get there. This swimmer doesn’t notice.', 3, () => hero.alerted, null],
    ['They’re in the rip. The nearest lifeguard already knows who and where. Green arrow: swim sideways, not back.', 4, () => ['carried', 'safe', 'gone'].includes(hero.state), null],
    ['Brought in sideways, out of the rip.', 3, () => ['safe', 'gone'].includes(hero.state), null],
    ['Seen. Predicted. Warned. Rescued.', 8, null, null]
  ];
  function startTour() {
    if (tour) return endTour(); closeVideo(); endGame(); if (paused) $('bPause').click();
    Object.assign(world.cond, { swell: 1.6, tide: .25, wind: 18, onshore: true }); $('condSrc').textContent = 'manual'; sync();
    for (const s of world.swimmers) if (s.lure) world.retarget(s);
    tour = { i: -1 }; if (cv.getBoundingClientRect().top < 0 || cv.getBoundingClientRect().bottom > innerHeight) $('screen').scrollIntoView({ block: 'center' }); $('bTour').textContent = 'Stop demo'; $('cap').hidden = false; tourNext();
  }
  function tourNext() { if (++tour.i >= STEPS.length) return endTour(); const s = STEPS[tour.i]; tour.t = world.now; if (s[3]) s[3](); $('cap').textContent = s[0]; }
  function tourTick() { const [, min, cond] = STEPS[tour.i], t = (world.now - tour.t) / 1000; autoNext = world.now + 15000; if (t > min && (!cond || cond() || t > 40)) { if (tour.i === 2 && !hero) return endTour(); tourNext(); } }
  function endTour() { if (!tour) return; tour = null; hero = null; $('cap').hidden = true; $('bTour').textContent = '▶ Run the 45-second demo'; setView(true); }

  // ---------- loop ----------
  let panelT = 0;
  function tick(t) {
    const dt = Math.min(120, Math.max(0, t - last)); last = t;
    if (!paused && !video) {
      const n = Math.ceil(dt / 17) || 0; for (let i = 0; i < n; i++) world.step(dt / n / 16.67);
      if (world.now - lastV >= 100) { lastV = world.now; look(); }
      const due = queue.filter(q => q.at <= world.now); if (!game && due.length) { queue = queue.filter(q => q.at > world.now); due.forEach(q => q.fn()); }
      if (game) gameTick(); else if (tour) tourTick();
      else if (world.now > autoNext) { autoNext = world.now + 24000 + Math.random() * 8000; if (!world.swimmers.some(s => s.lure || s.state === 'drift' || s.state === 'carried')) world.lure(Math.random() < .5); }
      if (!game && t - panelT > 200) { panelT = t; panels(); }
    }
    draw();
  }
  (function loop(t) { tick(t || performance.now()); requestAnimationFrame(loop); })();
  setInterval(() => { const t = performance.now(); if (t - last > 150) tick(t); }, 100);

  // ---------- controls ----------
  function sync() {
    const c = world.cond, was = world.ripOn; $('iSwell').value = c.swell; $('iTide').value = Math.round(c.tide * 100); $('iWind').value = c.wind;
    $('oSwell').textContent = c.swell.toFixed(1) + ' m'; $('oTide').textContent = c.tide < .34 ? 'Low' : c.tide < .67 ? 'Mid' : 'High'; $('oWind').textContent = Math.round(c.wind) + ' km/h';
    pressed($('wOn'), c.onshore); pressed($('wOff'), !c.onshore); world.refresh(); const S = world.S;
    $('ripBar').style.cssText = `width:${Math.round(S * 100)}%;background:${S > .65 ? col.bad : S > .4 ? col.warn : col.ok}`; $('oRip').textContent = Math.round(S * 100) + '/100';
    if (was !== world.ripOn) log('SEA', world.ripOn ? 'Conditions can now form a rip.' : 'Calmer sea. The rip fades.', world.ripOn ? 'warn' : 'ok');
  }
  const manual = f => e => { endGame(); f(e); $('condSrc').textContent = 'manual'; sync(); };
  $('iSwell').oninput = manual(e => world.cond.swell = +e.target.value); $('iTide').oninput = manual(e => world.cond.tide = e.target.value / 100); $('iWind').oninput = manual(e => world.cond.wind = +e.target.value);
  $('wOn').onclick = manual(() => world.cond.onshore = true); $('wOff').onclick = manual(() => world.cond.onshore = false);
  function setView(ai) { aiView = ai; pressed($('vAI'), ai); pressed($('vHuman'), !ai); $('viewHint').textContent = ai ? 'Yellow = water measured moving out to sea. Orange dashes = a swimmer’s projected path. The detector gets only the camera picture, never the simulator’s settings.' : 'No overlay. The rip is the darker, calmer-looking gap where waves don’t break. Hard to spot, right?'; }
  $('vAI').onclick = () => setView(true); $('vHuman').onclick = () => setView(false);
  $('bVec').onclick = e => { vectors = !vectors; e.target.textContent = 'Arrows: ' + (vectors ? 'on' : 'off'); pressed(e.target, vectors); };
  $('bSend').onclick = () => { closeVideo(); endGame(); autoNext = world.now + 25000; if (!world.lure(Math.random() < .5)) log('SYSTEM', world.ripOn ? 'No free swimmer right now.' : 'No rip in these conditions. Raise the swell or lower the tide.'); };
  $('bShift').onclick = () => { closeVideo(); endGame(); let x; do x = 110 + Math.random() * (W - 220); while (Math.abs(x - world.ripX) < 200); world.moveRip(x); log('SEA', 'The sandbar shifted and the rip moved. The camera has to find it again.', 'warn'); };
  $('bPause').onclick = e => { paused = !paused; e.target.textContent = paused ? 'Resume' : 'Pause'; if (video) paused ? video.el.pause() : video.el.play(); };
  $('bSound').onclick = e => { sound = !sound; pressed(e.target, sound); e.target.textContent = 'Sound: ' + (sound ? 'on' : 'off'); surf(); siren(); };
  // surf (filtered noise that swells) plus a low synth drone
  let bed = null;
  function surf() {
    ac = ac || new AudioContext(); ac.resume();
    if (!bed) {
      const b = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); bed = ac.createGain(); bed.gain.value = 0; bed.connect(ac.destination);
      n.buffer = b; n.loop = true; f.type = 'lowpass'; f.frequency.value = 520; g.gain.value = .10; l.frequency.value = .13; lg.gain.value = .06; l.connect(lg).connect(g.gain); n.connect(f).connect(g).connect(bed); n.start(); l.start();
      for (const [hz, v] of [[55, .05], [82.6, .028], [110.4, .014]]) { const o = ac.createOscillator(), og = ac.createGain(), of = ac.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = hz; of.type = 'lowpass'; of.frequency.value = 190; og.gain.value = v; o.connect(of).connect(og).connect(bed); o.start(); }
    }
    bed.gain.setTargetAtTime(sound ? 1 : 0, ac.currentTime, .4);
  }
  function blip(f, f2, len) { if (!sound || !ac) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = 'square'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + len); g.gain.setValueAtTime(.05, t); g.gain.exponentialRampToValueAtTime(.0005, t + len); o.connect(g).connect(ac.destination); o.start(); o.stop(t + len); }
  addEventListener('riptide', e => ({ detect: () => blip(300, 1200, .18), rescued: () => blip(520, 1040, .3), turned: () => blip(520, 1040, .3), right: () => blip(600, 1200, .2), wrong: () => blip(220, 90, .3) })[e.detail.type]?.());
  $('bTour').onclick = startTour; $('bGame').onclick = startGame;
  cv.onclick = e => { const r = cv.getBoundingClientRect(); guess((e.clientX - r.left) / r.width * W); };
  addEventListener('keydown', e => { if (game && e.key >= '1' && e.key <= '5' && !/INPUT|SELECT/.test(e.target.tagName)) guess(+e.key - 1, true); });
  $('bFile').onclick = () => $('fVid').click(); $('fVid').onchange = e => { const f = e.target.files[0]; if (f) openVideo(URL.createObjectURL(f)); e.target.value = ''; };
  $('bCam').onclick = async () => { try { openVideo(await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }), true); } catch { $('viewHint').textContent = 'No camera available, or permission was declined.'; } };
  $('vClose').onclick = closeVideo; for (const i of ['vTop', 'vBot', 'vSea', 'vStep']) $(i).oninput = () => { if (+$('vBot').value < +$('vTop').value + 30) { if (i === 'vTop') $('vTop').value = $('vBot').value - 30; else $('vBot').value = +$('vTop').value + 30; } setupVideo(); };
  ALERTS.langs.forEach(l => { const b = document.createElement('button'); b.textContent = ALERTS.label(l); pressed(b, l === lang); b.onclick = () => { lang = l; [...$('langs').children].forEach(x => pressed(x, x === b)); renderBubble(); }; $('langs').append(b); });
  $('bCsv').onclick = () => { const q = v => `"${String(v).replace(/"/g, '""')}"`, a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeffSimulated time,Beach,Type,Event\n' + events.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' })); a.download = 'riptide-simulated-log.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };

  // ---------- 48 h outlook from live sea data ----------
  for (const b in BEACHES) $('selBeach').add(new Option(b)); let hours = [], fcId = 0;
  $('selBeach').onchange = e => { beach = e.target.value; lastAlert = null; renderBubble(); outlook(); };
  const lvl = s => s > .65 ? 'bad' : s > .4 ? 'warn' : 'ok', word = { ok: 'lower', warn: 'medium', bad: 'high' }, hh = t => t.slice(11, 16);
  const day = t => new Date(t + ':00Z').toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });
  async function outlook() {
    const id = ++fcId, [la, lo] = BEACHES[beach], q = `latitude=${la}&longitude=${lo}&forecast_days=3&timezone=Asia%2FKolkata`; hours = []; $('fc').replaceChildren(); $('fcBest').textContent = ''; $('fcRead').textContent = 'Loading sea data…'; $('bUse').disabled = true;
    try {
      const get = u => fetch(u, { signal: AbortSignal.timeout(12000) }).then(r => { if (!r.ok) throw 0; return r.json(); });
      const [m, w] = await Promise.all([get(`https://marine-api.open-meteo.com/v1/marine?${q}&hourly=wave_height,sea_level_height_msl`), get(`https://api.open-meteo.com/v1/forecast?${q}&hourly=wind_speed_10m,wind_direction_10m`)]);
      if (id !== fcId) return;
      const sl = m.hourly.sea_level_height_msl.filter(v => v !== null), lo2 = Math.min(...sl), hi = Math.max(...sl), nowH = new Date(Date.now() + 19800000).toISOString().slice(0, 13);
      const wind = new Map(w.hourly.time.map((t, i) => [t, i]));
      hours = m.hourly.time.map((t, i) => { const j = wind.get(t), wh = m.hourly.wave_height[i], s = m.hourly.sea_level_height_msl[i]; if (j === undefined || wh === null || s === null) return null; const dir = w.hourly.wind_direction_10m[j], c = { swell: clamp(wh, 0, 3), tide: hi > lo2 ? (s - lo2) / (hi - lo2) : .5, wind: clamp(w.hourly.wind_speed_10m[j], 0, 45), onshore: dir >= 180 && dir <= 360 }; return { t, c, S: ripStrength(c) }; }).filter(h => h && h.t.slice(0, 13) >= nowH).slice(0, 48);
      if (!hours.length) throw 0;
      hours.forEach((h, i) => { const b = document.createElement('button'); b.style.height = 12 + h.S * 88 + '%'; b.style.background = col[lvl(h.S)]; b.setAttribute('aria-label', text(h)); if (hh(h.t) === '00:00') b.className = 'mid'; b.onmouseenter = b.onfocus = () => $('fcRead').textContent = text(h); b.onclick = () => use(i); $('fc').append(b); });
      $('fcRead').textContent = text(hours[0]); $('bUse').disabled = false;
      let best = null; for (let i = 0; i + 1 < hours.length; i++) { const a = +hours[i].t.slice(11, 13), s = (hours[i].S + hours[i + 1].S) / 2; if (a >= 7 && a <= 16 && (!best || s < best.s)) best = { i, s }; }
      if (best) $('fcBest').textContent = `Lowest daytime rip strength: ${day(hours[best.i].t)} ${hh(hours[best.i].t)}–${String(+hours[best.i].t.slice(11, 13) + 2).padStart(2, '0')}:00.`;
    } catch { if (id === fcId) $('fcRead').textContent = 'Live sea data isn’t reachable here. Everything else works offline.'; }
  }
  const text = h => `${day(h.t)} ${hh(h.t)} · ${word[lvl(h.S)]} (${Math.round(h.S * 100)}/100) · waves ${h.c.swell.toFixed(1)} m · wind ${Math.round(h.c.wind)} km/h`;
  function use(i) { endGame(); Object.assign(world.cond, hours[i].c); $('condSrc').textContent = `Open-Meteo · ${day(hours[i].t)} ${hh(hours[i].t)}`; sync(); }
  $('bUse').onclick = () => use(0);

  // ---------- real phones ----------
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel('riptide') : null; let server = false, qrFor = '';
  function qr(url) { const m = qrMatrix(url), n = m.length + 8; let p = ''; m.forEach((r, y) => r.forEach((v, x) => { if (v) p += `M${x + 4} ${y + 4}h1v1h-1z`; })); $('qr').innerHTML = `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="QR code to join from a phone" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${p}" fill="#000"/></svg>`; }
  async function ping() {
    if (!/^http/.test(location.protocol)) return false;
    try {
      const r = await fetch('/api/info'); if (!r.ok) return false; const i = await r.json(); server = true; const c = i.connected;
      $('joined').textContent = `${c.tourist} tourist · ${c.lifeguard} lifeguard · ${c.pole} pole`;
      if (i.phone && qrFor !== i.phone) { qrFor = i.phone; qr(i.phone); $('joinTxt').textContent = 'Scan on the same Wi-Fi, pick a role, then send a swimmer into the rip.'; $('joinUrl').textContent = i.phone; }
      return true;
    } catch { return server; }
  }
  ping().then(ok => {
    if (ok) return setInterval(ping, 3000);
    // hosted as a plain website: there is no alert server, so only tabs in this browser can be linked
    if (/^http/.test(location.protocol)) $('joinTxt').innerHTML = '<a href="phone.html" target="_blank">Open the phone page</a> in a second window, pick a role, then send a swimmer into the rip. Alerts on other devices need the laptop version.';
  });

  sync(); setView(true); renderBubble(); outlook();
  log('SYSTEM', 'Camera online: 5 warning poles, 3 lifeguard towers.');
  // read-only hooks for automated tests
  window.RIPTIDE = { get world() { return world; }, get engine() { return engine; }, get video() { return video; }, get game() { return game; }, get tour() { return tour; }, get stats() { return { phones, rescues, turned, reach, lead, events }; }, tick };
})();
