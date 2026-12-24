/* RIPTIDE visual effects. Display only: nothing here feeds the detector.
   1. Opening scene (one fragment shader)  2. Camera post-processing (bloom, shockwaves, glitch)
   3. Alert banner, counters, panel lighting. Needs WebGL2; without it the page simply shows no effects. */
(() => {
  const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const VS = '#version 300 es\nin vec2 p;out vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0,1);}';
  function setup(cv, fs, names) {
    const gl = cv.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!gl) return null;
    const pr = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) { console.warn('Effect disabled:', gl.getShaderInfoLog(o)); return null; } gl.attachShader(pr, o);
    }
    gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn('Effect disabled:', gl.getProgramInfoLog(pr)); return null; }
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    return { gl, u: Object.fromEntries(names.map(n => [n, gl.getUniformLocation(pr, n)])) };
  }

  // ================= 1. opening scene =================
  const SEA = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform vec2 R, M; uniform float T, S;
float h1(float n){return fract(sin(n*127.1)*43758.5453);} float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
const vec3 Y=vec3(.99,.93,.04), C=vec3(0.,.94,1.), P=vec3(1.,.08,.42);
float sunX(){return min(.42,R.x/R.y*.27);}
vec3 sky(vec2 p){                                   // p.y = height above the horizon
  vec3 c=mix(vec3(.15,.02,.24),vec3(.008,.008,.03),smoothstep(0.,.46,p.y));
  c+=P*.55*exp(-p.y*10.)+vec3(.25,.05,.5)*.35*exp(-p.y*3.5);
  vec2 g=floor(p*260.); float st=h2(g); c+=step(.9978,st)*smoothstep(.1,.35,p.y)*(.5+.5*sin(T*2.+st*900.));
  c+=vec3(.35,.05,.45)*.30*smoothstep(.45,.9,ns(p*vec2(3.,9.)+vec2(T*.03,0.)))*smoothstep(.5,.1,p.y);
  vec2 q=p-vec2(sunX(),.185); float d=length(q), cut=smoothstep(.0,.012,abs(fract((q.y-T*.006)*17.)-.5)-.5*clamp(.52-q.y*2.6,0.,.92)*.62);
  c+=mix(P,Y,.45)*.42*exp(-max(d-.17,0.)*7.);
  c=mix(c,mix(P*1.05,Y*1.12,smoothstep(-.13,.10,q.y)),smoothstep(.172,.169,d)*mix(1.,cut,step(q.y,.07)));
  for(float L=0.;L<2.;L++){                          // skyline, far then near
    float w=.034+.018*L, i=floor((p.x+L*.4)/w), f=fract((p.x+L*.4)/w), k=h1(i+L*50.);
    float away=smoothstep(.10,.55,abs((i+.5)*w-L*.4-sunX())), H=(.018+.135*k*k*(1.1-.35*L))*mix(.35,1.,away);
    if(k>.72&&abs(f-.5)<.035)H+=.035; 
    if(p.y<H&&f>.05){ vec3 b=mix(vec3(.10,.02,.17),vec3(.018,.012,.045),L); vec2 cell=floor(vec2(f*6.,p.y*150.)); float lit=h2(cell+i*7.+L*31.);
      vec2 cf=fract(vec2(f*6.,p.y*150.)); float win=step(.25,cf.x)*step(.35,cf.y); vec3 wc=lit>.965?P:lit>.93?C:Y;
      b+=wc*win*step(.80,lit)*(.25+.45*L)*(.75+.25*sin(T*.7+lit*300.)); if(H-p.y<.0025)b+=(k>.5?C:P)*.7; c=b; }
    if(k>.72&&length((vec2(f-.5,0.)*w)+vec2(0.,p.y-H))<.0022)c=vec3(1.,.1,.15)*(.6+.4*sin(T*2.+k*40.))*1.6;
  }
  return c;
}
float palm(vec2 p,float ht,float s){                 // silhouette, 1 inside
  float x=p.x-.05*s*sin(p.y*4.2), d=step(0.,ht-p.y)*step(abs(x),.0065-.004*p.y/ht);
  vec2 q=p-vec2(.05*s*sin(ht*4.2),ht); float sway=.05*sin(T*.8+s*3.);
  for(float i=0.;i<9.;i++){ float a=-.55+i*.53+sway; vec2 e=vec2(cos(a),sin(a)); float t=dot(q,e); float L=.145+.025*h1(i+s); if(t<0.||t>L)continue;
    float off=q.y-(e.y*t-3.6*t*t), ox=q.x-e.x*t; float n=length(vec2(ox,off)); float w=.016*sin(3.14*t/L)*(.55+.45*step(.45,fract(t*75.))); d=max(d,step(n,w+.0015)); }
  return clamp(d,0.,1.);
}
void main(){
  vec2 u=(gl_FragCoord.xy-.5*R)/R.y; u.x+=M.x*.018; u.y+=M.y*.008+S*.12; float hz=-.045, y=u.y-hz; vec3 c;
  if(y>=0.)c=sky(vec2(u.x,y));
  else{
    float z=.20/(-y+.0015), wx=u.x*z*2.2, near=smoothstep(7.,.6,z); vec2 w=vec2(wx,z*2.4);
    float e=.05, a=ns(w*2.2+vec2(T*.25,T*.9))+.5*ns(w*5.+vec2(-T*.4,T*1.3)), bx=ns((w+vec2(e,0))*2.2+vec2(T*.25,T*.9))+.5*ns((w+vec2(e,0))*5.+vec2(-T*.4,T*1.3)), by=ns((w+vec2(0,e))*2.2+vec2(T*.25,T*.9))+.5*ns((w+vec2(0,e))*5.+vec2(-T*.4,T*1.3));
    vec2 n=vec2(bx-a,by-a)/e;
    vec3 r=sky(vec2(u.x+n.x*.020*(1.+near),max(.001,-y*.92+n.y*.030)));
    c=vec3(.006,.012,.05)+r*(.30+.42*smoothstep(3.,14.,z)); c+=C*.10*near*pow(clamp(a-.75,0.,1.),2.)*9.;
    // the rip: a channel running out to sea, chevrons moving away from the viewer
    float cx=sunX()*z*2.2*.86+.30*sin(z*.7+.5), dx=wx-cx, wd=.62+.10*sin(z*2.), in_=smoothstep(wd,wd*.72,abs(dx))*smoothstep(12.,5.,z);
    float cr=fract(z*.85+T*.16+.05*sin(wx*3.)), foam=smoothstep(.90,.985,cr)*smoothstep(1.,.99,cr)*near*(.45+.55*ns(vec2(wx*7.,z*3.)));
    c+=vec3(.75,.9,1.)*foam*(1.-in_)*.75;
    c=mix(c,c*.35+vec3(.02,.018,0.),in_);
    float ch=fract(z*2.1-T*.75+abs(dx)*1.5+.10*ns(vec2(wx*5.,z*4.-T))), cv_=smoothstep(.62,.80,ch)*smoothstep(1.,.93,ch); float st=ns(vec2(dx*26.+sin(z*3.),z*2.6-T*2.4)); st=smoothstep(.50,.85,st);
    c+=Y*in_*smoothstep(10.,1.2,z)*(cv_*(.30+.75*st)+st*.30)+Y*in_*smoothstep(2.,9.,z)*cv_*.5;
    float ed=smoothstep(.07,.0,abs(abs(dx)-wd*.86))*smoothstep(12.,3.,z); c+=Y*ed*.42*(.45+.55*ns(vec2(z*9.-T*3.,2.)));
    c+=P*.35*exp(y*26.);
  }
  // palms on a dark shore
  float A=R.x/R.y*.5, sh=smoothstep(.004,-.004,u.y+.46+.03*sin(u.x*2.4)-.05*smoothstep(.3*A,A,abs(u.x))); 
  float pl=max(palm((u-vec2(A-.10,-.46))*.92,.50,-1.),palm((u-vec2(A-.27,-.48))*1.18,.44,1.)); if(A>.7)pl=max(pl,palm((u-vec2(-A+.07,-.48))*.95,.40,1.));
  c=mix(c,vec3(.010,.006,.022),max(sh,pl));
  float rn=0.; for(float i=1.;i<3.;i++){ vec2 q=vec2(u.x*(95.*i)+u.y*9.,u.y*1.1*i+T*(1.9+i*.5)); float k=h2(vec2(floor(q.x),i)); float f=fract(q.y+k*9.); rn+=step(.93,k)*smoothstep(.90,1.,f)*smoothstep(.5,.1,abs(fract(q.x)-.5))*.13; } c+=vec3(.5,.75,1.)*rn;
  c*=1.-.42*dot(v-.5,v-.5)*2.; c*=.95+.05*sin(gl_FragCoord.y*1.8); c+=(h2(gl_FragCoord.xy+fract(T)*61.)-.5)*.022;
  c=mix(c,vec3(.031,.031,.051),smoothstep(.10,0.,v.y)); o=vec4(pow(max(c,0.),vec3(.92)),1.);
}`;
  const sky = $('sky'), scene = setup(sky, SEA, ['R', 'M', 'T', 'S']); let seeSky = true, mx = 0, my = 0, tx = 0, ty = 0, q1 = 1, skyDirty = true;
  if (!scene) $('hero').classList.add('nogl');
  new IntersectionObserver(e => { seeSky = e[0].isIntersecting; }).observe($('hero'));
  addEventListener('pointermove', e => { tx = e.clientX / innerWidth * 2 - 1; ty = 1 - e.clientY / innerHeight * 2; const c = e.target.closest && e.target.closest('.card,.stat,.step'); if (c) { const r = c.getBoundingClientRect(); c.style.setProperty('--mx', e.clientX - r.left + 'px'); c.style.setProperty('--my', e.clientY - r.top + 'px'); } }, { passive: true });
  addEventListener('resize', () => skyDirty = true);
  function drawSky(t) {
    const { gl, u } = scene, d = Math.min(devicePixelRatio || 1, Math.sqrt(9e5 / (sky.clientWidth * sky.clientHeight || 1))) * q1, w = Math.round(sky.clientWidth * d), h = Math.round(sky.clientHeight * d); if (!w || !h) return;
    if (sky.width !== w || sky.height !== h) { sky.width = w; sky.height = h; } gl.viewport(0, 0, w, h);
    mx += (tx - mx) * .05; my += (ty - my) * .05;
    gl.uniform2f(u.R, w, h); gl.uniform2f(u.M, mx, my); gl.uniform1f(u.T, t); gl.uniform1f(u.S, Math.min(1, scrollY / innerHeight)); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ================= 2. camera post-processing =================
  const POST = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D X; uniform float T,G,A,Q; uniform vec3 K[4];
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){
  vec2 u=v; float ring=0.;
  for(int i=0;i<4;i++){ if(K[i].z>=1.)continue; vec2 d=(v-K[i].xy)*vec2(1.6,1.); float l=length(d),w=(l-K[i].z*.75)/.028,g=exp(-w*w)*(1.-K[i].z); u-=normalize(d+1e-4)*g*.016/vec2(1.6,1.); ring+=g; }
  float row=floor(v.y*26.), tt=floor(T*10.); u.x+=(h2(vec2(row,tt))-.5)*step(.80,h2(vec2(row+9.,tt)))*G*.05;
  vec2 e=v-.5; float ca=.0006+dot(e,e)*.0022+G*.006+ring*.004; vec2 cd=vec2(ca,0.);
  vec3 c=vec3(texture(X,u+cd).r,texture(X,u).g,texture(X,u-cd).b);
  vec3 b=vec3(0.); for(float l=2.;l<6.5;l++){ vec3 s=textureLod(X,u,l).rgb; float m=max(s.r,max(s.g,s.b)), n=min(s.r,min(s.g,s.b)); b+=s*smoothstep(.10,.75,m-n*.7)*(1.25-l*.12); }
  c+=b*.30*Q; c+=vec3(1.,.86,.2)*ring*.40;
  float sw=fract(T*.11), sd=v.x-sw*1.3+.15; c+=vec3(0.,.8,1.)*(smoothstep(-.16,0.,sd)*step(sd,0.)*.055+smoothstep(.0022,0.,abs(sd))*.35);
  float ed=smoothstep(.30,.72,length(e*vec2(1.,1.05))); c=mix(c,c*vec3(1.,.35,.4)+vec3(.75,.02,.10),ed*A*(.42+.16*sin(T*5.)));
  c*=.955+.045*sin(v.y*1500.); c*=1.-.30*ed; c+=(h2(gl_FragCoord.xy+fract(T)*71.)-.5)*.025; o=vec4(c,1.);
}`;
  const cam = $('cam'), post = $('post'), lens = setup(post, POST, ['X', 'T', 'G', 'A', 'Q', 'K']); let seeCam = true, glitch = 0, alarm = 0, waves = [];
  if (lens) {
    const { gl } = lens; gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  new IntersectionObserver(e => { seeCam = e[0].isIntersecting; }).observe(cam);
  for (const [c, off] of [[sky, () => { seeSky = false; $('hero').classList.add('nogl'); }], [post, () => { post.hidden = true; lost = true; }]]) c.addEventListener('webglcontextlost', off);
  let lost = false;
  function drawPost(t, dt) {
    const { gl, u } = lens; if (post.width !== cam.width || post.height !== cam.height) { post.width = cam.width; post.height = cam.height; gl.viewport(0, 0, cam.width, cam.height); }
    glitch = Math.max(0, glitch - dt * 1.7); alarm = Math.max(0, alarm - dt * .28); waves.forEach(w => w[2] += dt * .75); waves = waves.filter(w => w[2] < 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cam); gl.generateMipmap(gl.TEXTURE_2D);
    const k = new Float32Array(12).fill(1); waves.slice(-4).forEach((w, i) => k.set(w, i * 3));
    gl.uniform1f(u.T, t % 600); gl.uniform1f(u.G, glitch); gl.uniform1f(u.A, Math.min(1, alarm)); gl.uniform1f(u.Q, 1); gl.uniform3fv(u.K, k); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ================= loop, with automatic slow-computer fallback =================
  let on = !calm.matches, prev = performance.now(), slow = 0, still = false;
  try { const s = localStorage.getItem('riptide-vfx'); if (s) on = s === '1'; } catch {}
  function apply() { window.VFX.on = on; document.documentElement.classList.toggle('fx', on); post.hidden = !on || !lens || lost; still = false; skyDirty = true; const b = $('bFx'); b.textContent = 'VFX: ' + (on ? 'on' : 'off'); b.setAttribute('aria-pressed', on); }
  $('bFx').onclick = () => { on = !on; slow = 0; q1 = 1; try { localStorage.setItem('riptide-vfx', on ? '1' : '0'); } catch {} apply(); };
  function step(t) {
    const raw = t - prev, dt = Math.min(.1, Math.max(0, raw / 1000)); prev = t;
    if (on && raw < 500 && (seeSky || seeCam)) { slow += raw > 40 ? 1 : -.5; if (slow < 0) slow = 0; if (slow > 90) { slow = 0; if (q1 > .5) q1 = q1 > .8 ? .7 : .45; else if (!post.hidden) post.hidden = true; } }   // lower scene detail first, then drop the lens
    if (scene && seeSky && (on || skyDirty)) { drawSky(on ? t / 1000 : 8); skyDirty = false; }
    if (lens && !post.hidden && seeCam) drawPost(t / 1000, dt);
  }
  apply(); (function frame(t) { if (t) step(t); requestAnimationFrame(frame); })();
  setInterval(() => { const t = performance.now(); if (t - prev > 150) step(t); }, 100);      // keeps the lens live if the browser stops animation frames
  window.VFX.step = step;
  /** For testing: average milliseconds the GPU needs per frame. */
  window.VFX.bench = (n = 20) => { const px = new Uint8Array(4), run = (s, f) => { if (!s) return null; const rd = () => s.gl.readPixels(0, 0, 1, 1, s.gl.RGBA, s.gl.UNSIGNED_BYTE, px); f(0); rd(); const t = performance.now(); for (let i = 0; i < n; i++) { f(i); rd(); } return +((performance.now() - t) / n).toFixed(1); }; return { scene: run(scene, i => drawSky(5 + i / 60)), lens: run(lens, i => drawPost(5 + i / 60, 0)), size: [sky.width, sky.height, post.width, post.height], q: q1 }; };

  // ================= 3. events from the console =================
  let hideBar = 0;
  function bar(text, cls) { const b = $('abar'); b.textContent = text; b.className = 'abar ' + cls; void b.offsetWidth; b.classList.add('go'); clearTimeout(hideBar); hideBar = setTimeout(() => b.classList.remove('go'), 2600); }
  const HANDLE = {
    detect: d => { glitch = Math.max(glitch, .5); wave(d); bar(`RIP LOCKED // ZONE ${d.zone}`, 'y'); },
    early: d => { wave(d); glitch = .7; alarm = Math.max(alarm, .7); bar(`WARNING // SWIMMER #${d.id} HEADING INTO RIP`, 'o'); },
    danger: d => { wave(d); glitch = 1; alarm = 1.25; bar(`DANGER // SWIMMER #${d.id} IN RIP // ZONE ${d.zone}`, 'r'); if (on) { const b = $('box'); b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); } },
    reached: d => { wave(d); alarm = Math.min(alarm, .3); },
    rescued: d => { wave(d); alarm = 0; bar(`SWIMMER #${d.id} SAFE`, 'g'); },
    turned: d => { wave(d); alarm = 0; bar(`SWIMMER #${d.id} TURNED BACK`, 'g'); },
    right: d => { wave(d); glitch = .5; bar('CORRECT', 'g'); }, wrong: d => { glitch = 1; bar('NOT A RIP // +5 S', 'r'); }
  };
  const wave = d => waves.push([d.x / 960, 1 - d.y / 600, 0]);
  addEventListener('riptide', e => { const f = HANDLE[e.detail.type]; if (f) f(e.detail); });
  // numbers jump when they change
  document.querySelectorAll('.stat b').forEach(b => new MutationObserver(() => { if (b.dataset.v === b.textContent) return; const first = b.dataset.v === undefined; b.dataset.v = b.textContent; if (first || !on) return; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }).observe(b, { childList: true, characterData: true, subtree: true }));
  // panels power up as they scroll into view; headings decode
  const GL = '/\\<>#%&=+*01';
  function decode(h) { const n = h.firstChild; if (!n || n.nodeType !== 3) return; const full = n.textContent, len = full.trim().length; let i = 0; const id = setInterval(() => { i += Math.max(1, len / 14); n.textContent = i >= full.length ? full : full.slice(0, i) + [...full.slice(i)].map(c => c === ' ' ? c : GL[Math.random() * GL.length | 0]).join(''); if (i >= full.length) clearInterval(id); }, 35); }
  const seen = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; seen.unobserve(e.target); e.target.classList.add('in'); if (on) { const h = e.target.querySelector('h2'); if (h) decode(h); } }), { threshold: .08 });
  document.querySelectorAll('.card,.stat,.step').forEach((c, i) => { c.classList.add('rise'); c.style.setProperty('--d', (i % 5) * 60 + 'ms'); seen.observe(c); });

  // ================= buttons =================
  const go = () => $('console').scrollIntoView({ behavior: on ? 'smooth' : 'auto' });
  $('hEnter').onclick = go; $('hDemo').onclick = () => { $('screen').scrollIntoView({ behavior: on ? 'smooth' : 'auto', block: 'center' }); setTimeout(() => { if (!window.RIPTIDE.tour) $('bTour').click(); }, on ? 900 : 0); };
  $('bFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('screen').requestFullscreen && $('screen').requestFullscreen().catch(() => {});
})();
