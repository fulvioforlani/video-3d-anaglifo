(() => {
  if (window.__p3d) return; window.__p3d = true;
  const DEF = {trans:10, mode:2, ana:0, aspect:0, swap:false, eyes:0, depth:0, zoom:1, px:0, py:0, sat:1, con:1, gam:1, bri:1};
  let acc = 0, lastT = performance.now(), boundVid = null;
  let GEO = null, trasc = null;   // 11-12-26: geometria del riquadro ingrandito e trascinamento in corso
  const ZMAX = 8;
  let S = {...DEF}, on = false, vid = null, cv = null, gl = null, U = {}, tex = null, host = null, sh = null, loopId = 0;

  // 11-12-26 (Fulvio): zoom e spostamento sono della SCHEDA (sessionStorage), non comuni: prima chrome.storage li
  // mandava a tutte le schede aperte e muovevano tutte insieme. Il resto (profondita', colori, formato) resta comune.
  const VISTA = ['zoom', 'px', 'py'];
  const comuni = o => { o = {...o}; delete o.mode; for (const k of VISTA) delete o[k]; return o; };
  const save = () => {
    try { chrome.storage.local.set({p3d: comuni(S)}); } catch(e){}
    try { sessionStorage.setItem('p3dVista', JSON.stringify({zoom: S.zoom, px: S.px, py: S.py})); } catch(e){}
  };
  try { const v = JSON.parse(sessionStorage.getItem('p3dVista') || 'null'); if (v) for (const k of VISTA) if (typeof v[k] === 'number') S[k] = v[k]; } catch(e){}
  try { chrome.storage.local.get('p3d', r => { if (r && r.p3d) { Object.assign(S, comuni(r.p3d)); syncPanel(); } }); } catch(e){}
  try { chrome.storage.onChanged.addListener(c => { if (c.p3d && c.p3d.newValue) { Object.assign(S, comuni(c.p3d.newValue)); syncPanel(); } }); } catch(e){}
  try { chrome.runtime.onMessage.addListener(m => { if (m && m.cmd === 'toggle') toggle(); }); } catch(e){}

  const VS = `attribute vec2 p; varying vec2 uv; void main(){ uv=vec2(p.x*.5+.5, .5-p.y*.5); gl_Position=vec4(p,0.,1.); }`;
  const FS = `precision mediump float;
varying vec2 uv; uniform sampler2D tex;
uniform float mode, shift, swp, ana, bri, zoom, sat, con, gam; uniform vec2 ew, pan; uniform vec4 vis;
vec3 grade(vec3 c){ float y=dot(c,vec3(.299,.587,.114)); c=mix(vec3(y),c,sat); c=(c-.5)*con+.5; return pow(max(c,0.),vec3(1./gam)); }
vec3 eye(float e, vec2 q){
  if (q.x<0.||q.x>1.||q.y<0.||q.y>1.) return vec3(0.);
  vec2 c;
  if (mode < .5) c = vec2(q.x*.5+e*.5, q.y);
  else if (mode < 1.5) c = vec2(q.x, q.y*.5+e*.5);
  else c = q;
  return texture2D(tex, c).rgb;
}
void main(){
  float a = swp; vec2 q = ((vis.zw + uv*vis.xy)-.5)/zoom + .5 + pan;   // vis: parte visibile del riquadro ingrandito
  vec3 L = eye(a, q + vec2(shift*ew.x,0.));
  vec3 R = eye(1.-a, q - vec2(shift*ew.y,0.));
  L = grade(L); R = grade(R);
  vec3 o;
  if (ana < .5) {
    o.r = dot(L, vec3( .437, .449, .164)) + dot(R, vec3(-.011,-.032,-.007));
    o.g = dot(L, vec3(-.062,-.062,-.024)) + dot(R, vec3( .377, .761, .009));
    o.b = dot(L, vec3(-.048,-.050,-.017)) + dot(R, vec3(-.026,-.093,1.234));
  } else if (ana < 1.5) { o = vec3(L.r, R.g, R.b); }
  else if (ana < 2.5) { float gL = dot(L, vec3(.299,.587,.114)), gr = dot(R, vec3(.299,.587,.114)); o = vec3(gL, gr, gr); }
  else { float gL = dot(L, vec3(.299,.587,.114)), gr = dot(R, vec3(.299,.587,.114)); o = vec3(gL, 0., gr); }
  gl_FragColor = vec4(clamp(o*bri,0.,1.),1.);
}`;

  function initGL() {
    cv = document.createElement('canvas');
    cv.style.cssText = 'position:absolute;pointer-events:none;background:#000;';
    gl = cv.getContext('webgl', {antialias:false});
    if (!gl) return false;
    const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error('[3D]', gl.getShaderInfoLog(o)); return o; };
    const pr = gl.createProgram(); gl.attachShader(pr, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
    const l = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    for (const n of ['mode','shift','swp','ana','bri','zoom','sat','con','gam','ew','pan','vis']) U[n] = gl.getUniformLocation(pr, n);
    return true;
  }

  const shadowOf = el => { try { return (chrome.dom && chrome.dom.openOrClosedShadowRoot(el)) || el.shadowRoot; } catch(e) { return el.shadowRoot; } };
  function allVideos(root, out) {
    for (const el of root.querySelectorAll('*')) {
      if (el.localName === 'video') out.push(el);
      const sr = shadowOf(el); if (sr) allVideos(sr, out);
    }
    return out;
  }
  function pickVideo() {
    let best = null, ba = 0;
    for (const v of allVideos(document, [])) {
      const r = v.getBoundingClientRect(), a = r.width * r.height;
      if (a > ba && v.videoWidth && r.bottom > 0 && r.top < innerHeight) { best = v; ba = a; }
    }
    return best;
  }
  let lastPick = 0;

  const resetTrans = () => { acc = 0; lastT = performance.now(); };
  function bind(v) {
    if (boundVid === v) return;
    if (boundVid) for (const ev of ['seeking','emptied','loadstart']) boundVid.removeEventListener(ev, resetTrans);
    boundVid = v;
    for (const ev of ['seeking','emptied','loadstart']) v.addEventListener(ev, resetTrans);
    resetTrans();
  }
  const prog = () => S.trans > 0 ? Math.min(1, acc / (S.trans*1000)) : 1;
  const effDepth = () => S.depth * prog();

  // riquadro ingrandito (11-12-26, rifatto per gli Short verticali): parte dal video visibile (vr, bw0 x bh0) e cresce di 'zoom'
  // SENZA limite. Se sta nella finestra VWxVH resta dentro; se e' piu' grande copre la finestra e il resto esce dai bordi.
  // Sullo schermo va solo la parte dentro la finestra (canvas = parte visibile); vis = quale parte del riquadro e' (per lo shader).
  // px, py (11-12-26 pan col mouse): spostamento del riquadro ingrandito in frazioni della sua misura. Il riquadro non
  // scopre mai bordi neri: se e' piu' grande della finestra resta sempre sopra tutta la finestra. ex, ey = spostamento vero.
  function ingrandito(vr, bw0, bh0, zoom, VW, VH, px, py) {
    const gw = bw0 * zoom, gh = bh0 * zoom;
    const cx = vr.left + vr.width / 2 - (px || 0) * gw, cy = vr.top + vr.height / 2 - (py || 0) * gh;
    const lim = (c, g, V) => g <= V ? Math.min(Math.max(c - g / 2, 0), V - g) : Math.min(Math.max(c - g / 2, V - g), 0);
    const L = lim(cx, gw, VW), T = lim(cy, gh, VH);
    const x0 = Math.max(L, 0), y0 = Math.max(T, 0), x1 = Math.min(L + gw, VW), y1 = Math.min(T + gh, VH);
    return {left: x0, top: y0, w: x1 - x0, h: y1 - y0, L: L, T: T, gw: gw, gh: gh,
            ex: (vr.left + vr.width / 2 - (L + gw / 2)) / gw, ey: (vr.top + vr.height / 2 - (T + gh / 2)) / gh,
            vis: [(x1 - x0) / gw, (y1 - y0) / gh, (x0 - L) / gw, (y0 - T) / gh]};
  }
  window.__p3dIngrandito = ingrandito;

  // barra dei comandi in basso sull'immagine ingrandita (11-12-26): pausa/play, posizione, tempo. Si vede col mouse
  // in movimento o in pausa, sparisce dopo 3 s.
  let barra = null, barraTrasc = false, ultimoMov = 0, clicAttesa = 0;
  const mmss = t => { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  function barraCrea() {
    barra = document.createElement('div');
    barra.style.cssText = 'position:fixed;z-index:2147483646;display:none;align-items:center;gap:10px;padding:6px 12px;box-sizing:border-box;' +
      'background:rgba(0,0,0,.65);color:#fff;font:13px system-ui,sans-serif;border-radius:8px 8px 0 0;';
    barra.innerHTML = '<button style="all:unset;cursor:pointer;font-size:18px;width:22px;text-align:center">⏸</button>' +
      '<input type="range" min="0" max="1000" value="0" style="flex:1;accent-color:#e74c3c;cursor:pointer"><span style="min-width:90px;text-align:right">0:00 / 0:00</span>';
    const [b, r] = [barra.children[0], barra.children[1]];
    b.onclick = e => { e.stopPropagation(); if (!vid) return; if (vid.paused) vid.play().catch(() => {}); else vid.pause(); };
    r.oninput = () => { barraTrasc = true; if (vid && vid.duration) vid.currentTime = r.value / 1000 * vid.duration; };
    r.onchange = () => { barraTrasc = false; };
    for (const ev of ['mousedown', 'mouseup', 'click', 'wheel', 'dblclick']) barra.addEventListener(ev, e => e.stopPropagation());
    barra.addEventListener('mousemove', () => { ultimoMov = performance.now(); });
  }
  function barraMostra(v, g) {
    if (!barra) barraCrea();
    const par = document.fullscreenElement || document.documentElement;
    if (barra.parentNode !== par) par.appendChild(barra);
    const vedi = v.paused || barraTrasc || performance.now() - ultimoMov < 3000;
    barra.style.display = vedi ? 'flex' : 'none'; if (!vedi) return;
    const w = Math.min(g.w, 700);
    barra.style.width = w + 'px'; barra.style.left = (g.left + (g.w - w) / 2) + 'px'; barra.style.top = (g.top + g.h - 40) + 'px';
    barra.children[0].textContent = v.paused ? '▶' : '⏸';
    if (!barraTrasc && v.duration) barra.children[1].value = Math.round(v.currentTime / v.duration * 1000);
    barra.children[2].textContent = mmss(v.currentTime) + ' / ' + (isFinite(v.duration) ? mmss(v.duration) : 'diretta');
  }
  function barraNascondi() { if (barra) barra.style.display = 'none'; }

  let stTxt = '';
  function status(msg) { msg = msg || ''; if (sh && msg !== stTxt) { stTxt = msg; sh.getElementById('st').textContent = msg; } }

  function frame() {
    if (!on) return;
    let v = (vid && vid.isConnected && vid.videoWidth) ? vid : null;
    if (!v && performance.now() - lastPick > 600) { lastPick = performance.now(); v = vid = pickVideo(); }
    schedule();
    if (!v) { if (cv.parentNode) cv.remove(); status('Nessun video in questa pagina'); return; }
    bind(v);
    const now = performance.now(); if (!v.paused) acc += now - lastT; lastT = now;
    const vw = v.videoWidth, vh = v.videoHeight;
    let ar;
    if (S.mode == 0) { const e = (vw/2)/vh; ar = S.aspect==1 ? vw/vh : S.aspect==2 ? e : (e < 1.5 ? vw/vh : e); }
    else if (S.mode == 1) { const e = vw/(vh/2); ar = S.aspect==1 ? vw/vh : S.aspect==2 ? e : (e > 3.2 ? vw/vh : e); }
    else ar = vw/vh;
    const W = v.offsetWidth, H = v.offsetHeight; if (!W || !H) return;
    const w = Math.min(W, H*ar), h = w/ar, dpr = devicePixelRatio || 1;
    // 11-12-26 (Fulvio): lo zoom deve ingrandire TUTTA l'immagine, non tagliarla dentro il riquadro del video.
    // Con zoom > 1 il riquadro 3D esce dal video (position:fixed) e cresce fino alla finestra; solo lo zoom che
    // avanza oltre la finestra diventa taglio (zoom nello shader).
    const vr = v.getBoundingClientRect(), k = vr.width / W || 1;
    let zs = S.zoom, cw = w, ch = h, vis = [1, 1, 0, 0], pan = [S.px, S.py]; GEO = null;
    if (S.zoom > 1.001 && isFinite(k) && k > 0) {
      const g = ingrandito(vr, w*k, h*k, S.zoom, innerWidth, innerHeight, S.px, S.py);
      GEO = {vr: vr, bw0: w*k, bh0: h*k, VW: innerWidth, VH: innerHeight, g: g};
      const par = document.fullscreenElement || document.documentElement;
      if (cv.parentNode !== par) par.appendChild(cv);
      cv.style.position = 'fixed'; cv.style.zIndex = '2147483646';
      cv.style.left = g.left + 'px'; cv.style.top = g.top + 'px'; cv.style.width = g.w + 'px'; cv.style.height = g.h + 'px';
      cw = g.w; ch = g.h; zs = 1; vis = g.vis; pan = [0, 0]; barraMostra(v, g); cv.style.pointerEvents = 'auto'; cv.style.cursor = trasc ? 'grabbing' : 'grab';
    } else {
      cv.style.position = 'absolute'; cv.style.pointerEvents = 'none'; barraNascondi();
      if (cv.previousSibling !== v) v.parentNode.insertBefore(cv, v.nextSibling);
      cv.style.left = (v.offsetLeft + (W-w)/2) + 'px'; cv.style.top = (v.offsetTop + (H-h)/2) + 'px';
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
      const zi = getComputedStyle(v).zIndex; cv.style.zIndex = zi === 'auto' ? '' : zi;
      // correzione per transform propri del video (es. translate(-50%,-50%)) e contenitori trasformati
      const cr = cv.getBoundingClientRect();
      if (isFinite(k) && k > 0) {
        const dx = (vr.left + vr.width/2) - (cr.left + cr.width/2), dy = (vr.top + vr.height/2) - (cr.top + cr.height/2);
        if (Math.abs(dx) > .5 || Math.abs(dy) > .5) {
          cv.style.left = (v.offsetLeft + (W-w)/2 + dx/k) + 'px'; cv.style.top = (v.offsetTop + (H-h)/2 + dy/k) + 'px';
        }
      }
    }
    const bw = Math.round(cw*dpr), bh = Math.round(ch*dpr);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; gl.viewport(0, 0, bw, bh); }
    if (v.readyState < 2) return;
    try {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v);
    } catch (e) {
      if (e.name === 'SecurityError' && !v.__p3dFix) fixCors(v);
      else if (v.__p3dFix !== 1) status('Video protetto: il sito non permette di leggerlo');
      cv.remove(); return;
    }
    const pg = prog();
    status(pg < 1 ? 'Transizione: ora ' + (effDepth()>0?'+':'') + effDepth().toFixed(1) + '% → ' + S.depth.toFixed(1) + '%' : '');
    gl.uniform1f(U.mode, S.mode); gl.uniform1f(U.shift, effDepth()/100); gl.uniform1f(U.swp, S.swap?1:0);
    gl.uniform1f(U.ana, S.ana); gl.uniform1f(U.bri, S.bri); gl.uniform1f(U.zoom, zs); gl.uniform4f(U.vis, vis[0], vis[1], vis[2], vis[3]);
    gl.uniform1f(U.sat, S.sat); gl.uniform1f(U.con, S.con); gl.uniform1f(U.gam, S.gam);
    gl.uniform2f(U.ew, S.eyes==1?2:S.eyes==2?0:1, S.eyes==2?2:S.eyes==1?0:1); gl.uniform2f(U.pan, pan[0], pan[1]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!cv.parentNode) (S.zoom > 1.001 ? (document.fullscreenElement || document.documentElement) : v.parentNode).appendChild(cv);
  }
  // video di un altro dominio senza CORS: chiede al background di aggiungere l'header CORS
  // alle risposte media di questa scheda, poi ricarica il video dallo stesso punto
  async function fixCors(v) {
    v.__p3dFix = 1; status('Video di altro dominio: abilito la lettura…');
    try { await chrome.runtime.sendMessage({cmd:'cors', on:true}); } catch(e) {}
    const t = v.currentTime, play = !v.paused;
    const off = () => { v.removeEventListener('loadedmetadata', onMeta); v.removeEventListener('error', onErr); };
    const onMeta = () => { off(); v.__p3dFix = 2; try { v.currentTime = t; } catch(e) {} if (play) v.play().catch(() => {}); };
    const onErr = () => { off(); v.__p3dFix = 3; v.removeAttribute('crossorigin'); v.load(); try { v.currentTime = t; } catch(e) {} if (play) v.play().catch(() => {}); status('Video protetto: il sito non permette di leggerlo'); };
    v.addEventListener('loadedmetadata', onMeta); v.addEventListener('error', onErr);
    v.crossOrigin = 'anonymous'; v.load();
  }
  function schedule() {
    cancelAnimationFrame(loopId);
    loopId = requestAnimationFrame(frame);
  }

  // ---------- pannello ----------
  const SL = [['depth','Profondità (fine)',-30,30,.05],['trans','Transizione s',0,60,1],['zoom','Zoom',1,ZMAX,.01],['px','◀ ▶',-.5,.5,.002,true],['py','▲ ▼',-.5,.5,.002],['sat','Colore',.5,3,.02],['con','Contrasto',.7,1.8,.02],['gam','Gamma',.6,2,.02],['bri','Luminosità',.6,1.8,.02]];
  function buildPanel() {
    host = document.createElement('div');
    host.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;';
    sh = host.attachShadow({mode:'open'});
    const HTML = `<style>
      .p{font:12px system-ui,sans-serif;color:#eee;background:rgba(16,16,22,.93);border:1px solid #333;border-radius:10px;padding:8px 10px;width:290px}
      .h{display:flex;justify-content:space-between;align-items:center;font-weight:600;margin-bottom:4px}
      .r{display:flex;align-items:center;gap:6px;margin:3px 0}.r span:first-child{width:74px;color:#aaa}
      input[type=range]{flex:1;accent-color:#ff4d4d;min-width:0}select,button{background:#22222c;color:#eee;border:1px solid #3a3a46;border-radius:5px;padding:2px 4px;font:inherit}
      #st{color:#ff8a8a;margin-top:4px}.v{width:46px;text-align:right}.hide .b{display:none}
    </style><div class="p" id="pn"><div class="h"><span>3D anaglifo</span><span><button id="mn">_</button> <button id="x">✕</button></span></div><div class="b">
      <div class="r"><span>Formato</span><select id="mode"><option value="0">Side-by-Side</option><option value="1">Top-Bottom</option><option value="2">2D</option></select></div>
      <div class="r"><span>Anaglifo</span><select id="ana"><option value="0">R/C Dubois</option><option value="1">R/C colore</option><option value="2">R/C grigio</option><option value="3">R/Blu</option></select></div>
      <div class="r"><span>Larghezza</span><select id="aspect"><option value="0">Auto</option><option value="1">Mezzo</option><option value="2">Pieno</option></select></div>
      <div class="r"><span>Sposta</span><select id="eyes"><option value="0">Entrambi</option><option value="1">Solo sx</option><option value="2">Solo dx</option></select><label><input type="checkbox" id="swap"> scambia occhi</label></div>
      ${SL.map(s => `<div class="r"><span>${s[1]}</span><input type="range" id="${s[0]}" min="${s[2]}" max="${s[3]}" step="${s[4]}"><span class="v" id="${s[0]}V"></span></div>`).join('')}
      <div class="r"><button id="rv">reset vista</button><button id="rc">reset colori</button><button id="rd">profondità 0</button></div>
      <div style="color:#888">Alt+3 on/off · Alt+←/→ profondità · Alt+H pannello</div>
    </div><div id="st"></div></div>`;
    { const d = new DOMParser().parseFromString(HTML, 'text/html'); for (const n of [...d.head.childNodes, ...d.body.childNodes]) sh.appendChild(n); }
    for (const id of ['mode','ana','aspect','eyes']) sh.getElementById(id).onchange = e => { S[id] = +e.target.value; save(); };
    sh.getElementById('swap').onchange = e => { S.swap = e.target.checked; save(); };
    for (const s of SL) sh.getElementById(s[0]).oninput = e => { S[s[0]] = s[5] ? -(+e.target.value) : +e.target.value; syncPanel(); save(); };
    sh.getElementById('rv').onclick = () => { S.zoom = 1; S.px = 0; S.py = 0; syncPanel(); save(); };
    sh.getElementById('rc').onclick = () => { S.sat = S.con = S.gam = S.bri = 1; syncPanel(); save(); };
    sh.getElementById('rd').onclick = () => { S.depth = 0; syncPanel(); save(); };
    sh.getElementById('mn').onclick = () => sh.getElementById('pn').classList.toggle('hide');
    sh.getElementById('x').onclick = () => toggle(false);
    syncPanel();
  }
  function syncPanel() {
    if (!sh) return;
    for (const id of ['mode','ana','aspect','eyes']) sh.getElementById(id).value = S[id];
    sh.getElementById('swap').checked = S.swap;
    for (const s of SL) {
      const v = s[5] ? -S[s[0]] : S[s[0]];
      sh.getElementById(s[0]).value = v;
      sh.getElementById(s[0]+'V').textContent = s[0]==='depth' ? (S.depth>0?'+':'')+S.depth.toFixed(1)+'%' : s[0]==='trans' ? (+v)+' s' : (+v).toFixed(2);
    }
  }
  function placeHost() { const p = document.fullscreenElement || document.documentElement; if (host && host.parentNode !== p) p.appendChild(host); }
  document.addEventListener('fullscreenchange', () => {
    placeHost();
    const f = document.fullscreenElement;   // video messo a schermo intero da solo: non puo' contenere il canvas -> sposta al contenitore
    if (on && f && f.localName === 'video') { const p = f.parentElement || (f.getRootNode() && f.getRootNode().host); if (p && p.requestFullscreen) p.requestFullscreen().catch(() => {}); }
  });

  function toggle(force) {
    on = typeof force === 'boolean' ? force : !on;
    if (on) {
      resetTrans();
      if (!pickVideo()) { on = false; return 'none'; }   // frame senza video: ignora
      if (!gl && !initGL()) { on = false; return 'none'; }
      if (!host) buildPanel();
      placeHost(); host.style.display = '';
      vid = pickVideo(); frame();
    } else {
      cancelAnimationFrame(loopId);
      if (cv) cv.remove(); barraNascondi();
      if (host) host.style.display = 'none';
    }
    return on ? 'on' : 'off';
  }
  window.__p3dToggle = () => toggle();

  // 11-12-26 (Fulvio): rotella = zoom verso il punto del mouse; trascina = sposta; clic senza trascinare = pausa/play.
  function dentro(x, y, r) { return r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }
  function zoomVerso(nz, mx, my) {
    nz = Math.max(1, Math.min(ZMAX, Math.round(nz * 100) / 100));
    if (nz <= 1.001) { S.zoom = 1; S.px = 0; S.py = 0; return; }
    if (GEO) {   // il punto sotto il mouse resta fermo
      const g = GEO.g, fx = (mx - g.L) / g.gw, fy = (my - g.T) / g.gh, gw = GEO.bw0 * nz, gh = GEO.bh0 * nz;
      const c = {x: mx - fx * gw + gw / 2, y: my - fy * gh + gh / 2}, vr = GEO.vr;
      const n = ingrandito(vr, GEO.bw0, GEO.bh0, nz, GEO.VW, GEO.VH, (vr.left + vr.width / 2 - c.x) / gw, (vr.top + vr.height / 2 - c.y) / gh);
      S.px = n.ex; S.py = n.ey;
    } else { S.px = 0; S.py = 0; }
    S.zoom = nz;
  }
  window.addEventListener('wheel', e => {
    if (!on || !vid) return;
    if (!(dentro(e.clientX, e.clientY, cv && cv.isConnected && cv.getBoundingClientRect()) || dentro(e.clientX, e.clientY, vid.getBoundingClientRect()))) return;
    if (host && e.composedPath().includes(host)) return;   // rotella sul pannello: lasciala ai cursori
    e.preventDefault(); e.stopPropagation();   // niente scorrimento allo Short successivo
    zoomVerso(S.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX, e.clientY); syncPanel(); save();
  }, {capture: true, passive: false});
  window.addEventListener('mousedown', e => {
    if (!on || e.button !== 0 || e.target !== cv || !GEO) return;
    e.preventDefault(); e.stopPropagation();
    trasc = {x: e.clientX, y: e.clientY, px: S.px, py: S.py, mosso: false};
  }, true);
  window.addEventListener('mousemove', e => {
    ultimoMov = performance.now();
    if (!trasc || !GEO) return;
    const dx = e.clientX - trasc.x, dy = e.clientY - trasc.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) trasc.mosso = true;
    const n = ingrandito(GEO.vr, GEO.bw0, GEO.bh0, S.zoom, GEO.VW, GEO.VH, trasc.px - dx / GEO.g.gw, trasc.py - dy / GEO.g.gh);
    S.px = n.ex; S.py = n.ey;   // spostamento vero: oltre il bordo non si accumula
  }, true);
  window.addEventListener('mouseup', e => {
    if (!trasc) return;
    const t = trasc; trasc = null; e.preventDefault(); e.stopPropagation();
    if (!t.mosso && vid) {
      if (clicAttesa) { clearTimeout(clicAttesa); clicAttesa = 0; S.zoom = 1; S.px = 0; S.py = 0; }   // doppio clic = vista azzerata
      else clicAttesa = setTimeout(() => { clicAttesa = 0; if (vid.paused) vid.play().catch(() => {}); else vid.pause(); }, 260);
    }
    syncPanel(); save();
  }, true);
  window.addEventListener('click', e => { if (on && e.target === cv) { e.preventDefault(); e.stopPropagation(); } }, true);

  // tasti quando l'immagine ingrandita copre i comandi del sito: spazio = pausa, frecce = -5/+5 s
  window.addEventListener('keydown', e => {
    if (!on || !GEO || !vid || e.altKey || e.ctrlKey || e.metaKey) return;
    const a = document.activeElement;
    if (a && (a.isContentEditable || /^(input|textarea|select)$/i.test(a.localName))) return;
    let fatto = true;
    if (e.key === ' ' || e.key === 'k' || e.key === 'K') { if (vid.paused) vid.play().catch(() => {}); else vid.pause(); }
    else if (e.key === 'ArrowLeft') vid.currentTime = Math.max(0, vid.currentTime - 5);
    else if (e.key === 'ArrowRight') vid.currentTime = Math.min(vid.duration || 1e9, vid.currentTime + 5);
    else fatto = false;
    if (fatto) { e.preventDefault(); e.stopImmediatePropagation(); ultimoMov = performance.now(); }
  }, true);

  window.addEventListener('keydown', e => {
    if (!e.altKey) return;
    if (!on) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      S.depth = Math.max(-30, Math.min(30, Math.round((S.depth + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 1 : .1))*100)/100));
      syncPanel(); save();
    } else if (e.key === 'h' || e.key === 'H') { e.preventDefault(); host.style.display = host.style.display === 'none' ? '' : 'none'; }
  }, true);
})();
