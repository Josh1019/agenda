/* Overlay Studio — núcleo compartido (overlays + controlador) */
(function () {
  const listeners = { state: [], event: [], feed: [], status: [], toast: [], feedAll: [] };
  let ws = null; let offset = 0; let retry = 0; let lastState = null;

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws`);
    ws.onopen = () => { retry = 0; emit('status', true); ping(); };
    ws.onclose = () => { emit('status', false); setTimeout(connect, Math.min(5000, 500 + retry++ * 700)); };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.serverTime) offset = m.serverTime - Date.now();
      if (m.type === 'state') { lastState = m.state; emit('state', m.state); }
      else if (m.type === 'event') emit('event', m.name, m.data);
      else if (m.type === 'feed') emit('feed', m.item);
      else if (m.type === 'feedAll') emit('feedAll', m.items);
      else if (m.type === 'toast') emit('toast', m);
      else if (m.type === 'pong') offset = m.serverTime + (Date.now() - m.t) / 2 - Date.now();
    };
  }
  function ping() { if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'ping', t: Date.now() })); }
  setInterval(ping, 20000);
  function emit(k, ...a) { listeners[k].forEach((fn) => fn(...a)); }

  const OS = window.OS = {
    on(k, fn) { listeners[k].push(fn); if (k === 'state' && lastState) fn(lastState); return OS; },
    action(action, payload = {}) { if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'action', action, payload })); },
    now: () => Date.now() + offset,
    get state() { return lastState; },
    $: (s, r = document) => r.querySelector(s),
    $$: (s, r = document) => [...r.querySelectorAll(s)],
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    fmtTime(ms) {
      const s = Math.max(0, Math.ceil(ms / 1000)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const ss = s % 60;
      return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
    },
    fmtNum(n) { n = Number(n) || 0; if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M'; if (n >= 1e4) return (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'K'; return Math.round(n).toLocaleString('es'); },
    initials: (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase(),
    /** Anima un número dentro de un elemento */
    tweenNumber(el, to, dur = 900, fmt = OS.fmtNum) {
      const from = Number(el.dataset.v || 0); el.dataset.v = to;
      if (from === to) { el.textContent = fmt(to); return; }
      const t0 = performance.now();
      cancelAnimationFrame(el._raf);
      const step = (t) => { const k = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - k, 4); el.textContent = fmt(from + (to - from) * e); if (k < 1) el._raf = requestAnimationFrame(step); };
      el._raf = requestAnimationFrame(step);
    },
    /** Animación FLIP para reordenar listas suavemente */
    flip(container, mutate) {
      const kids = [...container.children]; const first = new Map(kids.map((k) => [k, k.getBoundingClientRect()]));
      mutate();
      [...container.children].forEach((k) => {
        const f = first.get(k); if (!f) return; const l = k.getBoundingClientRect();
        const dx = f.left - l.left; const dy = f.top - l.top; if (!dx && !dy) return;
        k.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'translate(0,0)' }], { duration: 700, easing: 'cubic-bezier(.2,.9,.2,1)' });
      });
    },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    /** Lista tipo "ticker": conserva las entradas existentes y solo anima las nuevas */
    ticker(box, items, keyFn, htmlFn) {
      const keys = items.map(keyFn);
      const existing = new Map([...box.children].map((el) => [el.dataset.key, el]));
      [...box.children].forEach((el) => { if (!keys.includes(el.dataset.key)) el.remove(); });
      items.forEach((it, i) => {
        let el = existing.get(keys[i]);
        if (!el) { const tmp = document.createElement('div'); tmp.innerHTML = htmlFn(it).trim(); el = tmp.firstChild; el.dataset.key = keys[i]; }
        if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null);
      });
    },
    connect
  };

  /* ---------------- FX: confeti + partículas en canvas ---------------- */
  const FX = OS.fx = { parts: [], canvas: null, ctx: null, running: false };
  function ensureCanvas() {
    if (FX.canvas) return;
    const c = document.createElement('canvas'); c.className = 'fx-canvas';
    Object.assign(c.style, { position: 'fixed', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 9999 });
    document.body.appendChild(c); FX.canvas = c; FX.ctx = c.getContext('2d');
    const rs = () => { c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio; FX.ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); };
    addEventListener('resize', rs); rs();
  }
  function loop() {
    const { ctx, canvas } = FX; ctx.clearRect(0, 0, canvas.width, canvas.height);
    FX.parts = FX.parts.filter((p) => p.life > 0);
    for (const p of FX.parts) {
      p.vx *= p.drag; p.vy = p.vy * p.drag + p.g; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life -= 1; p.tilt += 0.1;
      const a = Math.min(1, p.life / 40);
      ctx.save(); ctx.globalAlpha = a; ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      if (p.shape === 'rect') { ctx.fillStyle = p.color; ctx.scale(1, Math.cos(p.tilt)); ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); }
      else if (p.shape === 'spark') { ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(0, 0, 0, 0, 0, p.s); g.addColorStop(0, p.color); g.addColorStop(1, 'transparent'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, p.s, 0, 7); ctx.fill(); }
      else if (p.shape === 'star') { ctx.fillStyle = p.color; star(ctx, p.s); }
      else { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(0, 0, p.s / 2, 0, 7); ctx.fill(); }
      ctx.restore();
    }
    if (FX.parts.length) requestAnimationFrame(loop); else { FX.running = false; ctx.clearRect(0, 0, canvas.width, canvas.height); }
  }
  function star(ctx, r) { ctx.beginPath(); for (let i = 0; i < 10; i++) { const rr = i % 2 ? r * 0.42 : r; const a = (i * Math.PI) / 5 - Math.PI / 2; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); }
  function start() { if (!FX.running) { FX.running = true; requestAnimationFrame(loop); } }
  FX.confetti = function ({ x = innerWidth / 2, y = innerHeight * 0.35, count = 180, colors = ['#ffd36b', '#ff5fa2', '#8b7bff', '#3ee6c3', '#ffffff'], spread = 1, power = 1 } = {}) {
    ensureCanvas();
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.4 * spread; const sp = (8 + Math.random() * 16) * power;
      FX.parts.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, g: 0.32, drag: 0.965, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, tilt: Math.random() * 6, s: 9 + Math.random() * 9, life: 160 + Math.random() * 90, color: colors[i % colors.length], shape: Math.random() < 0.75 ? 'rect' : (Math.random() < 0.5 ? 'star' : 'dot') });
    }
    start();
  };
  FX.rain = function ({ duration = 2500, colors } = {}) {
    const t0 = performance.now();
    const tick = () => { FX.confetti({ x: Math.random() * innerWidth, y: -20, count: 6, colors, spread: 0.3, power: 0.25 }); if (performance.now() - t0 < duration) setTimeout(tick, 60); };
    tick();
  };
  FX.sparks = function ({ x, y, count = 40, color = '#ffd36b', speed = 9 } = {}) {
    ensureCanvas();
    for (let i = 0; i < count; i++) { const a = Math.random() * Math.PI * 2; const sp = Math.random() * speed; FX.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 0.05, drag: 0.93, rot: 0, vr: 0, tilt: 0, s: 6 + Math.random() * 14, life: 40 + Math.random() * 40, color, shape: 'spark' }); }
    start();
  };

  /** Si el overlay recibe ?bg=1 muestra un fondo de prueba (para previsualizar fuera de OBS) */
  if (/[?&]bg=1/.test(location.search)) document.documentElement.classList.add('preview-bg');
  connect();
})();
