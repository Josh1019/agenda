/**
 * Overlay Studio — servidor local
 * - Sirve el controlador (/) y los overlays (/overlay/*.html) para OBS
 * - Se conecta al LIVE de TikTok (comentarios, tap-taps, regalos, follows, shares)
 * - Guarda TODO el estado en data/state.json (persistencia entre reinicios)
 * - Sincroniza controlador y overlays en tiempo real por WebSocket
 */
const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

let TikTokLib = null;
try { TikTokLib = require('tiktok-live-connector'); } catch (e) { console.warn('[tiktok] librería no instalada: ejecuta "npm install"'); }

const BASE_PORT = Number(process.env.PORT) || 3000;
let PORT = BASE_PORT;

// En Windows la ventana de comandos usa otra codificación: pasamos a UTF-8 para ver bien acentos.
if (process.platform === 'win32') { try { require('child_process').execSync('chcp 65001 >nul', { stdio: 'inherit' }); } catch {} }
try { process.title = 'Overlay Studio'; } catch {}

// ¿Se está ejecutando como programa compilado (un solo archivo)? Entonces los archivos
// web van incrustados y los datos se guardan junto al ejecutable.
let EMBEDDED = null;
try { EMBEDDED = require('./build/assets.gen.js'); } catch { EMBEDDED = null; }
const IS_BINARY = !!EMBEDDED;

function canWrite(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); const t = path.join(dir, '.prueba'); fs.writeFileSync(t, '1'); fs.unlinkSync(t); return true; } catch { return false; }
}
function resolveDataDir() {
  if (!IS_BINARY) return path.join(__dirname, 'data');
  const exeDir = path.dirname(process.execPath);
  const portable = path.join(exeDir, 'OverlayStudio-datos');
  const tmp = require('os').tmpdir().toLowerCase();
  // Si se abrió desde dentro de un .zip (carpeta temporal) o la carpeta no permite escribir,
  // guardamos en la carpeta del usuario para no perder nada.
  const inTemp = exeDir.toLowerCase().startsWith(tmp) || /\\temp\\|\\temporary internet files\\|\\content\.ie5\\/i.test(exeDir);
  if (fs.existsSync(portable) && canWrite(portable)) return portable;
  if (!inTemp && canWrite(portable)) return portable;
  const home = process.env.APPDATA || process.env.LOCALAPPDATA || path.join(require('os').homedir(), '.config');
  return path.join(home, 'OverlayStudio');
}
const DATA_DIR = resolveDataDir();
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const uid = () => crypto.randomBytes(5).toString('hex');
const now = () => Date.now();

/* ------------------------------------------------------------------ */
/* Estado                                                              */
/* ------------------------------------------------------------------ */
const DEFAULT_CATEGORIES = [
  'Mejor Sonrisa', 'Más Divertida', 'Mejor Look', 'Revelación del Año',
  'Más Carismática', 'Mejor Momento', 'Reina del Live'
];

function defaultState() {
  return {
    version: 1,
    tiktok: { username: '', signApiKey: '', autoReconnect: true },
    awards: {
      maxNominees: 15,
      categories: DEFAULT_CATEGORIES.map((name) => ({ id: uid(), name, subtitle: '', nominees: [], winnerId: null })),
      config: {
        durationSec: 180,
        sources: { comments: true, likes: false, gifts: true },
        weights: { comment: 1, like: 0.1, coin: 1 },
        oneVotePerUser: true
      },
      voting: { status: 'idle', categoryId: null, endsAt: 0, remainingMs: 0, durationMs: 0, startedAt: 0 },
      choices: {},      // usuario -> nomineeId (para taps/regalos)
      commentVoted: {}, // usuario -> true (un voto por comentario por usuario)
      recent: [],       // últimos votos (ticker)
      display: { visible: true, scene: 'voting', categoryId: null } // scene: nominees | voting | results | winner
    },
    confessions: {
      active: false,
      points: 0,
      items: Array.from({ length: 5 }, (_, i) => ({ id: uid(), title: `Confesión #${i + 1}`, text: '', threshold: (i + 1) * 1000, unlocked: false, unlockedAt: 0 })),
      config: {
        sources: { comments: true, likes: true, gifts: true },
        weights: { comment: 2, like: 1, coin: 10 },
        cardSeconds: 14
      },
      display: { visible: true, showingId: null, showingSince: 0 },
      recent: []
    },
    vault: {
      active: false,
      girls: [],
      config: {
        defaultMinutes: 5,
        mode: 'add', // add = los fans suman tiempo, sub = los fans restan tiempo
        sources: { comments: false, likes: true, gifts: true },
        weights: { comment: 1, like: 0.2, coin: 5 }, // segundos por unidad
      },
      choices: {},
      display: { visible: true, focusId: null, layout: 'bottom' },
      recent: []
    },
    stats: { comments: 0, likes: 0, coins: 0, gifts: 0, follows: 0, shares: 0, viewers: 0 }
  };
}

function deepMerge(base, saved) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return saved === undefined ? base : saved;
  const out = { ...base };
  if (saved && typeof saved === 'object') {
    for (const k of Object.keys(saved)) out[k] = k in base ? deepMerge(base[k], saved[k]) : saved[k];
  }
  return out;
}

let state = defaultState();
try {
  if (fs.existsSync(STATE_FILE)) {
    state = deepMerge(defaultState(), JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')));
    console.log('[estado] cargado desde', STATE_FILE);
  }
} catch (e) { console.error('[estado] no se pudo leer, se usa estado nuevo:', e.message); }

let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.writeFileSync(STATE_FILE + '.tmp', JSON.stringify(state, null, 1));
      fs.renameSync(STATE_FILE + '.tmp', STATE_FILE);
    } catch (e) { console.error('[estado] error al guardar:', e.message); }
  }, 300);
}

/* ------------------------------------------------------------------ */
/* HTTP                                                                */
/* ------------------------------------------------------------------ */
const app = express();
app.use(express.json({ limit: '15mb' }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));
if (IS_BINARY) {
  // Archivos web incrustados dentro del ejecutable
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let p = decodeURIComponent(req.path);
    if (p === '/') p = '/controller.html';
    const f = EMBEDDED.files[p] || EMBEDDED.files[p + '.html'];
    if (!f) return next();
    res.setHeader('Content-Type', f.type); res.setHeader('Cache-Control', 'no-cache');
    res.end(Buffer.from(f.data, 'base64'));
  });
} else {
  app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
  app.get('/', (_, res) => res.sendFile(path.join(__dirname, 'public', 'controller.html')));
}
app.get('/api/info', (_, res) => res.json({ port: PORT, lan: lanAddresses().map((ip) => `http://${ip}:${PORT}/`), dataDir: DATA_DIR }));

// Subida de fotos (dataURL ya redimensionada por el controlador)
app.post('/api/upload', (req, res) => {
  const m = /^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/.exec(req.body?.dataUrl || '');
  if (!m) return res.status(400).json({ error: 'Imagen inválida' });
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const name = `${uid()}${now().toString(36)}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), Buffer.from(m[2], 'base64'));
  res.json({ url: `/uploads/${name}` });
});

app.get('/api/state', (_, res) => res.json(state));
app.get('/api/export', (_, res) => {
  res.setHeader('Content-Disposition', 'attachment; filename="overlay-studio-backup.json"');
  res.json(state);
});

const server = http.createServer(app);

/* ------------------------------------------------------------------ */
/* WebSocket                                                           */
/* ------------------------------------------------------------------ */
const wss = new WebSocketServer({ server, path: '/ws' });
let tiktokStatus = { state: 'disconnected', message: '', roomId: null };

function publicState() {
  // El estado completo se envía (sin la API key)
  const { tiktok, ...rest } = state;
  return { ...rest, tiktok: { username: tiktok.username, autoReconnect: tiktok.autoReconnect, hasKey: !!tiktok.signApiKey }, tiktokStatus };
}
function send(ws, msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }
function broadcast(msg) { const s = JSON.stringify(msg); wss.clients.forEach((c) => c.readyState === 1 && c.send(s)); }

let stateTimer = null; let stateDirty = false;
function changed(immediate = false) {
  persist();
  stateDirty = true;
  if (immediate) { flushState(); return; }
  if (!stateTimer) stateTimer = setTimeout(flushState, 120);
}
function flushState() {
  clearTimeout(stateTimer); stateTimer = null;
  if (!stateDirty) return; stateDirty = false;
  broadcast({ type: 'state', state: publicState(), serverTime: now() });
}
function emit(name, data = {}) { broadcast({ type: 'event', name, data, serverTime: now() }); }

wss.on('connection', (ws) => {
  send(ws, { type: 'state', state: publicState(), serverTime: now() });
  ws.on('message', (raw) => {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (msg.type === 'ping') return send(ws, { type: 'pong', t: msg.t, serverTime: now() });
    if (msg.type === 'action') {
      try { handleAction(msg.action, msg.payload || {}, ws); }
      catch (e) { console.error('[acción]', msg.action, e); send(ws, { type: 'toast', level: 'error', text: e.message }); }
    }
  });
});

/* ------------------------------------------------------------------ */
/* Utilidades de búsqueda                                              */
/* ------------------------------------------------------------------ */
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Devuelve el elemento de la lista elegido por un comentario: "3", "#3", "voto 3" o el nombre. */
function matchByComment(list, text) {
  if (!list.length) return null;
  const t = norm(text);
  const num = /(?:^|\s|#)(\d{1,2})(?:\s|$)/.exec(' ' + String(text).replace('#', ' ') + ' ');
  if (num) { const i = parseInt(num[1], 10); if (i >= 1 && i <= list.length) return list[i - 1]; }
  let best = null; let bestLen = 0;
  for (const it of list) {
    const n = norm(it.name); if (n.length < 3) continue;
    const first = n.split(' ')[0];
    const words = ` ${t} `;
    if (words.includes(` ${n} `) && n.length > bestLen) { best = it; bestLen = n.length; }
    else if (first.length >= 3 && words.includes(` ${first} `) && first.length > bestLen) { best = it; bestLen = first.length; }
  }
  return best;
}
const pushRecent = (arr, item, max = 12) => { arr.unshift({ ...item, t: now() }); if (arr.length > max) arr.length = max; };
const round = (n) => Math.round(n * 100) / 100;

/* ------------------------------------------------------------------ */
/* Lógica: Premiación                                                  */
/* ------------------------------------------------------------------ */
const A = () => state.awards;
const findCat = (id) => A().categories.find((c) => c.id === id);
function activeCat() { const v = A().voting; return v.status === 'running' ? findCat(v.categoryId) : null; }

function awardVote(user, nominee, amount, kind) {
  if (!nominee || amount <= 0) return;
  nominee.votes = round((nominee.votes || 0) + amount);
  pushRecent(A().recent, { user: user.name, avatar: user.avatar, nomineeId: nominee.id, nominee: nominee.name, amount: round(amount), kind });
  emit('vote', { nomineeId: nominee.id, amount: round(amount), kind, user });
}

/* ------------------------------------------------------------------ */
/* Lógica: Confesiones                                                 */
/* ------------------------------------------------------------------ */
const C = () => state.confessions;
function addConfessionPoints(amount, user, kind) {
  const c = C(); if (amount <= 0) return;
  c.points = round(c.points + amount);
  if (user) pushRecent(c.recent, { user: user.name, avatar: user.avatar, amount: round(amount), kind }, 8);
  checkConfessionUnlocks();
}
function checkConfessionUnlocks() {
  const c = C();
  const sorted = [...c.items].sort((a, b) => a.threshold - b.threshold);
  for (const it of sorted) {
    if (!it.unlocked && c.points >= it.threshold) {
      it.unlocked = true; it.unlockedAt = now();
      queueConfession(it.id);
    }
  }
}
const confessionQueue = [];
function queueConfession(id) {
  confessionQueue.push(id);
  if (!C().display.showingId) nextConfession();
}
function nextConfession() {
  const id = confessionQueue.shift();
  const c = C();
  if (!id) { c.display.showingId = null; changed(true); return; }
  c.display.showingId = id; c.display.showingSince = now();
  const idx = [...c.items].sort((a, b) => a.threshold - b.threshold).findIndex((x) => x.id === id);
  emit('confessionUnlock', { id, index: idx });
  changed(true);
}

/* ------------------------------------------------------------------ */
/* Lógica: Baúl de los recuerdos                                       */
/* ------------------------------------------------------------------ */
const V = () => state.vault;
const findGirl = (id) => V().girls.find((g) => g.id === id);
function girlRemaining(g) { return g.running ? Math.max(0, g.endsAt - now()) : g.remainingMs; }
function girlAddTime(g, ms) {
  if (g.finished && ms <= 0) return;
  if (g.running) g.endsAt = Math.max(now(), g.endsAt + ms);
  else g.remainingMs = Math.max(0, g.remainingMs + ms);
  if (ms > 0 && g.finished) { g.finished = false; }
}
function vaultFanTime(user, girl, units, weight, kind) {
  if (!girl || units <= 0 || girl.finished) return;
  const sec = units * weight; if (sec <= 0) return;
  const sign = V().config.mode === 'sub' ? -1 : 1;
  girlAddTime(girl, sign * sec * 1000);
  pushRecent(V().recent, { user: user.name, avatar: user.avatar, girlId: girl.id, girl: girl.name, seconds: round(sign * sec), kind }, 10);
  emit('vaultTime', { girlId: girl.id, seconds: round(sign * sec), user });
}

/* ------------------------------------------------------------------ */
/* Eventos de TikTok (reales o simulados)                              */
/* ------------------------------------------------------------------ */
const feed = [];
function logFeed(item) {
  pushRecent(feed, item, 60);
  broadcast({ type: 'feed', item: { ...item, t: now() } });
}

function onChat(user, text) {
  state.stats.comments++;
  logFeed({ kind: 'comment', user, text });
  // Premiación
  const cat = activeCat();
  if (cat) {
    const a = A(); const nom = matchByComment(cat.nominees, text);
    if (nom) {
      a.choices[user.id] = nom.id;
      if (a.config.sources.comments) {
        if (!a.config.oneVotePerUser || !a.commentVoted[user.id]) {
          a.commentVoted[user.id] = true;
          awardVote(user, nom, a.config.weights.comment, 'comment');
        }
      }
    }
  }
  // Confesiones
  const c = C();
  if (c.active && c.config.sources.comments) addConfessionPoints(c.config.weights.comment, user, 'comment');
  // Baúl
  const v = V();
  if (v.active) {
    const girl = matchByComment(v.girls, text);
    if (girl) { v.choices[user.id] = girl.id; if (v.config.sources.comments) vaultFanTime(user, girl, 1, v.config.weights.comment, 'comment'); }
  }
  changed();
}

function onLike(user, count) {
  state.stats.likes += count;
  logFeed({ kind: 'like', user, count });
  const cat = activeCat(); const a = A();
  if (cat && a.config.sources.likes) {
    const nom = cat.nominees.find((n) => n.id === a.choices[user.id]);
    if (nom) awardVote(user, nom, count * a.config.weights.like, 'like');
  }
  const c = C();
  if (c.active && c.config.sources.likes) addConfessionPoints(count * c.config.weights.like, user, 'like');
  const v = V();
  if (v.active && v.config.sources.likes) vaultFanTime(user, findGirl(v.choices[user.id]), count, v.config.weights.like, 'like');
  changed();
}

function onGift(user, gift) {
  const coins = gift.coins * gift.count;
  state.stats.coins += coins; state.stats.gifts += gift.count;
  logFeed({ kind: 'gift', user, gift });
  const cat = activeCat(); const a = A();
  if (cat && a.config.sources.gifts) {
    const nom = cat.nominees.find((n) => n.id === a.choices[user.id]);
    if (nom) awardVote(user, nom, coins * a.config.weights.coin, 'gift');
  }
  const c = C();
  if (c.active && c.config.sources.gifts) addConfessionPoints(coins * c.config.weights.coin, user, 'gift');
  const v = V();
  if (v.active && v.config.sources.gifts) vaultFanTime(user, findGirl(v.choices[user.id]), coins, v.config.weights.coin, 'gift');
  emit('gift', { user, gift });
  changed();
}

/* --- Normalizadores (soporta tiktok-live-connector v1 y v2) --- */
function pickUser(d) {
  const u = d.user || d;
  const id = u.uniqueId || u.displayId || d.uniqueId || u.userId || d.userId || 'anon';
  const pic = u.profilePictureUrl || d.profilePictureUrl || u.avatarThumb?.urlList?.[0] || u.avatarMedium?.urlList?.[0] || '';
  return { id: String(id), name: u.nickname || d.nickname || String(id), avatar: pic };
}

let tiktok = null; let reconnectTimer = null; let manualDisconnect = false;
function setTikTokStatus(st, message = '') { tiktokStatus = { ...tiktokStatus, state: st, message }; changed(true); }

async function connectTikTok() {
  if (!TikTokLib) return setTikTokStatus('error', 'Falta la librería. Ejecuta "npm install".');
  const username = (state.tiktok.username || '').replace(/^@/, '').trim();
  if (!username) return setTikTokStatus('error', 'Escribe el usuario de TikTok');
  disconnectTikTok(true); manualDisconnect = false;
  setTikTokStatus('connecting', `Conectando a @${username}…`);
  const Conn = TikTokLib.TikTokLiveConnection || TikTokLib.WebcastPushConnection;
  const opts = { processInitialData: false, enableExtendedGiftInfo: false };
  if (state.tiktok.signApiKey) opts.signApiKey = state.tiktok.signApiKey;
  const conn = new Conn(username, opts);
  tiktok = conn;
  const E = TikTokLib.WebcastEvent || {};
  const ev = (k, fallback) => E[k] || fallback;

  conn.on(ev('CHAT', 'chat'), (d) => onChat(pickUser(d), d.content || d.comment || ''));
  conn.on(ev('LIKE', 'like'), (d) => onLike(pickUser(d), Number(d.count ?? d.likeCount ?? 1) || 1));
  conn.on(ev('GIFT', 'gift'), (d) => {
    const type = d.gift?.type ?? d.giftType;
    if (type === 1 && !d.repeatEnd) return; // racha en curso: contar al final
    const coins = Number(d.gift?.diamondCount ?? d.diamondCount ?? d.giftDetails?.diamondCount ?? 0);
    const name = d.gift?.name || d.giftName || d.extendedGiftInfo?.name || 'Regalo';
    const image = d.gift?.image?.urlList?.[0] || d.giftPictureUrl || d.gift?.icon?.urlList?.[0] || '';
    onGift(pickUser(d), { name, coins, count: Number(d.repeatCount) || 1, image });
  });
  conn.on(ev('FOLLOW', 'follow'), (d) => { state.stats.follows++; logFeed({ kind: 'follow', user: pickUser(d) }); changed(); });
  conn.on(ev('SHARE', 'share'), (d) => { state.stats.shares++; logFeed({ kind: 'share', user: pickUser(d) }); changed(); });
  conn.on(ev('ROOM_USER', 'roomUser'), (d) => { state.stats.viewers = Number(d.viewerCount ?? d.total ?? d.totalUser ?? state.stats.viewers) || 0; changed(); });
  conn.on(ev('STREAM_END', 'streamEnd'), () => { setTikTokStatus('ended', 'El LIVE terminó'); });
  const onDisc = () => {
    if (tiktok !== conn) return;
    setTikTokStatus('disconnected', 'Desconectado');
    if (!manualDisconnect && state.tiktok.autoReconnect) scheduleReconnect();
  };
  conn.on('disconnected', onDisc);
  conn.on('error', (e) => console.warn('[tiktok] error:', e?.message || e));

  try {
    const st = await conn.connect();
    if (tiktok !== conn) return;
    tiktokStatus.roomId = st?.roomId || null;
    setTikTokStatus('connected', `Conectado a @${username}`);
    console.log('[tiktok] conectado a', username, st?.roomId || '');
  } catch (e) {
    if (tiktok !== conn) return;
    const msg = e?.message || String(e);
    console.warn('[tiktok] no se pudo conectar:', msg);
    setTikTokStatus('error', /offline|not.*live|UserOffline|Room ID/i.test(msg) ? `No se encontró un LIVE activo de @${username} (¿está en vivo? ¿usuario correcto?)` : /sign|rate|429|key/i.test(msg) ? `Servidor de firmas de TikTok rechazó la conexión: ${msg.slice(0, 140)}` : msg.slice(0, 220));
    if (!manualDisconnect && state.tiktok.autoReconnect) scheduleReconnect();
  }
}
function scheduleReconnect() {
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => { if (!manualDisconnect) connectTikTok(); }, 15000);
  tiktokStatus.message += ' · reintento en 15 s'; changed(true);
}
function disconnectTikTok(silent = false) {
  manualDisconnect = true; clearTimeout(reconnectTimer);
  if (tiktok) { const t = tiktok; tiktok = null; try { t.disconnect(); } catch {} }
  if (!silent) setTikTokStatus('disconnected', 'Desconectado');
}

/* ------------------------------------------------------------------ */
/* Acciones desde el controlador                                       */
/* ------------------------------------------------------------------ */
function setPath(obj, p, value) {
  const keys = p.split('.'); let o = obj;
  for (let i = 0; i < keys.length - 1; i++) { if (o[keys[i]] == null) throw new Error('Ruta inválida: ' + p); o = o[keys[i]]; }
  o[keys[keys.length - 1]] = value;
}
const ALLOWED_SET = [/^awards\.config\./, /^awards\.display\./, /^awards\.maxNominees$/, /^confessions\.config\./, /^confessions\.display\.visible$/, /^confessions\.active$/, /^vault\.config\./, /^vault\.display\./, /^vault\.active$/, /^tiktok\.(autoReconnect)$/];

function handleAction(action, p, ws) {
  const a = A(); const c = C(); const v = V();
  switch (action) {
    /* --- genérico --- */
    case 'set':
      if (!ALLOWED_SET.some((r) => r.test(p.path))) throw new Error('No permitido: ' + p.path);
      setPath(state, p.path, p.value); break;

    /* --- TikTok --- */
    case 'tiktok.connect':
      if (typeof p.username === 'string') state.tiktok.username = p.username.trim();
      if (typeof p.signApiKey === 'string' && p.signApiKey !== '••••') state.tiktok.signApiKey = p.signApiKey.trim();
      persist(); connectTikTok(); return;
    case 'tiktok.disconnect': disconnectTikTok(); return;

    /* --- Premiación --- */
    case 'awards.addCategory': a.categories.push({ id: uid(), name: p.name || 'Nueva categoría', subtitle: '', nominees: [], winnerId: null }); break;
    case 'awards.updateCategory': { const cat = findCat(p.id); if (cat) Object.assign(cat, pick(p, ['name', 'subtitle'])); break; }
    case 'awards.removeCategory': a.categories = a.categories.filter((x) => x.id !== p.id); break;
    case 'awards.moveCategory': moveItem(a.categories, p.id, p.dir); break;
    case 'awards.addNominee': {
      const cat = findCat(p.categoryId); if (!cat) break;
      if (cat.nominees.length >= a.maxNominees) throw new Error(`Máximo ${a.maxNominees} nominados por categoría`);
      cat.nominees.push({ id: uid(), name: p.name || 'Nominada', photo: p.photo || '', votes: 0 }); break;
    }
    case 'awards.updateNominee': { const cat = findCat(p.categoryId); const n = cat?.nominees.find((x) => x.id === p.id); if (n) Object.assign(n, pick(p, ['name', 'photo', 'votes'])); break; }
    case 'awards.removeNominee': { const cat = findCat(p.categoryId); if (cat) cat.nominees = cat.nominees.filter((x) => x.id !== p.id); break; }
    case 'awards.moveNominee': { const cat = findCat(p.categoryId); if (cat) moveItem(cat.nominees, p.id, p.dir); break; }
    case 'awards.addVotes': { const cat = findCat(p.categoryId); const n = cat?.nominees.find((x) => x.id === p.id); if (n) awardVote({ name: 'Producción', avatar: '' }, n, Number(p.amount) || 0, 'manual'); if (n && p.amount < 0) n.votes = Math.max(0, round(n.votes + Number(p.amount))); break; }
    case 'awards.resetVotes': { const cat = findCat(p.categoryId); if (cat) { cat.nominees.forEach((n) => (n.votes = 0)); cat.winnerId = null; } a.recent = []; a.choices = {}; a.commentVoted = {}; break; }
    case 'awards.show': Object.assign(a.display, pick(p, ['scene', 'categoryId', 'visible'])); emit('awardsScene', a.display); break;
    case 'awards.startVoting': {
      const cat = findCat(p.categoryId); if (!cat) throw new Error('Categoría no encontrada');
      if (!cat.nominees.length) throw new Error('Agrega nominados antes de votar');
      const dur = Math.max(10, Number(p.durationSec || a.config.durationSec)) * 1000;
      a.config.durationSec = dur / 1000;
      Object.assign(a.voting, { status: 'running', categoryId: cat.id, startedAt: now(), endsAt: now() + dur, durationMs: dur, remainingMs: dur });
      a.choices = {}; a.commentVoted = {}; a.recent = [];
      Object.assign(a.display, { scene: 'voting', categoryId: cat.id, visible: true });
      emit('votingStart', { categoryId: cat.id }); break;
    }
    case 'awards.pauseVoting': if (a.voting.status === 'running') { a.voting.remainingMs = Math.max(0, a.voting.endsAt - now()); a.voting.status = 'paused'; } break;
    case 'awards.resumeVoting': if (a.voting.status === 'paused') { a.voting.endsAt = now() + a.voting.remainingMs; a.voting.status = 'running'; } break;
    case 'awards.extendVoting': {
      const ms = (Number(p.sec) || 30) * 1000;
      if (a.voting.status === 'running') { a.voting.endsAt += ms; a.voting.durationMs += ms; }
      else if (a.voting.status === 'paused') { a.voting.remainingMs += ms; a.voting.durationMs += ms; }
      break;
    }
    case 'awards.stopVoting': endVoting(); break;
    case 'awards.revealWinner': {
      const cat = findCat(p.categoryId || a.display.categoryId || a.voting.categoryId); if (!cat || !cat.nominees.length) throw new Error('Sin nominados');
      const winner = [...cat.nominees].sort((x, y) => y.votes - x.votes)[0];
      if (a.voting.categoryId === cat.id && ['running', 'paused'].includes(a.voting.status)) { a.voting.status = 'ended'; a.voting.remainingMs = 0; a.voting.endsAt = now(); }
      cat.winnerId = p.nomineeId || winner.id;
      Object.assign(a.display, { scene: 'winner', categoryId: cat.id, visible: true });
      emit('awardsWinner', { categoryId: cat.id, nomineeId: cat.winnerId }); break;
    }

    /* --- Confesiones --- */
    case 'confessions.setItems': {
      const count = Math.max(1, Math.min(50, Number(p.count) || 1)); const step = Math.max(1, Number(p.step) || 1000);
      const items = c.items.slice(0, count);
      while (items.length < count) items.push({ id: uid(), title: `Confesión #${items.length + 1}`, text: '', threshold: 0, unlocked: false, unlockedAt: 0 });
      if (p.regenerate !== false) items.forEach((it, i) => (it.threshold = (i + 1) * step));
      c.items = items; break;
    }
    case 'confessions.updateItem': { const it = c.items.find((x) => x.id === p.id); if (it) Object.assign(it, pick(p, ['title', 'text', 'threshold'])); if (it && p.threshold != null) it.threshold = Math.max(0, Number(p.threshold) || 0); break; }
    case 'confessions.removeItem': c.items = c.items.filter((x) => x.id !== p.id); break;
    case 'confessions.addItem': { const last = Math.max(0, ...c.items.map((x) => x.threshold)); c.items.push({ id: uid(), title: `Confesión #${c.items.length + 1}`, text: '', threshold: last + 1000, unlocked: false, unlockedAt: 0 }); break; }
    case 'confessions.addPoints': {
      const n = Number(p.amount) || 0;
      if (n >= 0) addConfessionPoints(n, { name: 'Producción', avatar: '' }, 'manual'); else c.points = Math.max(0, round(c.points + n));
      break;
    }
    case 'confessions.reveal': { const it = c.items.find((x) => x.id === p.id); if (it) { if (!it.unlocked) { it.unlocked = true; it.unlockedAt = now(); } queueConfession(it.id); } break; }
    case 'confessions.relock': { const it = c.items.find((x) => x.id === p.id); if (it) { it.unlocked = false; it.unlockedAt = 0; } break; }
    case 'confessions.hideCard': nextConfession(); break;
    case 'confessions.reset': c.points = 0; c.items.forEach((it) => { it.unlocked = false; it.unlockedAt = 0; }); c.display.showingId = null; confessionQueue.length = 0; c.recent = []; break;

    /* --- Baúl --- */
    case 'vault.addGirl': {
      const ms = (Number(p.minutes) || v.config.defaultMinutes) * 60000;
      v.girls.push({ id: uid(), name: p.name || 'Chica', photo: p.photo || '', baseMs: ms, remainingMs: ms, endsAt: 0, running: false, finished: false, finishedAt: 0, memory: p.memory || '' }); break;
    }
    case 'vault.updateGirl': {
      const g = findGirl(p.id); if (!g) break;
      Object.assign(g, pick(p, ['name', 'photo', 'memory']));
      if (p.minutes != null) { g.baseMs = Math.max(0, Number(p.minutes)) * 60000; if (!g.running && !g.finished) g.remainingMs = g.baseMs; }
      break;
    }
    case 'vault.removeGirl': v.girls = v.girls.filter((x) => x.id !== p.id); if (v.display.focusId === p.id) v.display.focusId = null; break;
    case 'vault.moveGirl': moveItem(v.girls, p.id, p.dir); break;
    case 'vault.start': forGirls(p.id, (g) => { if (!g.running && !g.finished && g.remainingMs > 0) { g.running = true; g.endsAt = now() + g.remainingMs; } }); break;
    case 'vault.pause': forGirls(p.id, (g) => { if (g.running) { g.remainingMs = Math.max(0, g.endsAt - now()); g.running = false; } }); break;
    case 'vault.reset': forGirls(p.id, (g) => { g.running = false; g.finished = false; g.finishedAt = 0; g.remainingMs = g.baseMs; g.endsAt = 0; }); break;
    case 'vault.addTime': forGirls(p.id, (g) => girlAddTime(g, (Number(p.sec) || 0) * 1000)); break;
    case 'vault.open': forGirls(p.id, (g) => finishGirl(g)); break;
    case 'vault.focus': v.display.focusId = p.id || null; break;

    /* --- Simulador --- */
    case 'sim.event': simulate(p); return;
    case 'sim.burst': simBurst(p); return;

    /* --- Sistema --- */
    case 'system.import': {
      if (!p.state || typeof p.state !== 'object') throw new Error('Archivo inválido');
      const keepTikTok = state.tiktok; state = deepMerge(defaultState(), p.state); state.tiktok = { ...keepTikTok, ...pick(p.state.tiktok || {}, ['username', 'autoReconnect']) };
      break;
    }
    case 'system.resetStats': state.stats = defaultState().stats; break;
    case 'feed.get': send(ws, { type: 'feedAll', items: feed }); return;
    default: throw new Error('Acción desconocida: ' + action);
  }
  changed(true);
}

function pick(o, keys) { const r = {}; keys.forEach((k) => { if (o[k] !== undefined) r[k] = o[k]; }); return r; }
function moveItem(arr, id, dir) { const i = arr.findIndex((x) => x.id === id); const j = i + (dir === 'up' ? -1 : 1); if (i < 0 || j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; }
function forGirls(id, fn) { (id ? V().girls.filter((g) => g.id === id) : V().girls).forEach(fn); }
function finishGirl(g) {
  if (g.finished) return;
  g.running = false; g.remainingMs = 0; g.finished = true; g.finishedAt = now();
  V().display.focusId = g.id;
  emit('vaultOpen', { girlId: g.id });
}
function endVoting() {
  const a = A(); if (a.voting.status === 'idle' || a.voting.status === 'ended') return;
  a.voting.status = 'ended'; a.voting.remainingMs = 0; a.voting.endsAt = now();
  if (a.display.scene === 'voting' || a.display.scene === 'nominees') { a.display.scene = 'results'; a.display.categoryId = a.voting.categoryId; }
  emit('votingEnd', { categoryId: a.voting.categoryId });
}

/* --- Simulador (para probar sin estar en LIVE) --- */
const SIM_NAMES = ['luna_star', 'carlitos.mx', 'vale_ok', 'eldiego', 'sofi.rose', 'mateo_99', 'karla.vibes', 'nico_live', 'ana.bella', 'pepe_fan', 'majo.tk', 'leo.gamer'];
const SIM_GIFTS = [{ name: 'Rosa', coins: 1 }, { name: 'TikTok', coins: 1 }, { name: 'Dedo corazón', coins: 5 }, { name: 'Gorra', coins: 99 }, { name: 'Perfume', coins: 20 }, { name: 'Galaxia', coins: 1000 }, { name: 'León', coins: 29999 }];
function simUser(name) { const n = name || SIM_NAMES[Math.floor(Math.random() * SIM_NAMES.length)]; return { id: n, name: n, avatar: '' }; }
function simulate(p) {
  const user = simUser(p.user);
  if (p.kind === 'comment') onChat(user, p.text || '1');
  else if (p.kind === 'like') onLike(user, Number(p.count) || 15);
  else if (p.kind === 'gift') onGift(user, { name: p.giftName || 'Regalo', coins: Number(p.coins) || 1, count: Number(p.count) || 1, image: '' });
  else if (p.kind === 'follow') { state.stats.follows++; logFeed({ kind: 'follow', user }); changed(); }
}
function simBurst(p) {
  const n = Math.min(80, Number(p.count) || 20);
  for (let i = 0; i < n; i++) {
    setTimeout(() => {
      const r = Math.random(); const user = simUser();
      const cat = activeCat(); const list = cat ? cat.nominees : V().girls;
      const choice = list.length ? String(1 + Math.floor(Math.random() * list.length)) : 'hola!';
      if (r < 0.45) onChat(user, choice);
      else if (r < 0.85) { onChat(user, choice); onLike(user, 5 + Math.floor(Math.random() * 40)); }
      else { onChat(user, choice); const g = SIM_GIFTS[Math.floor(Math.random() * (SIM_GIFTS.length - 2))]; onGift(user, { ...g, count: 1 + Math.floor(Math.random() * 3), image: '' }); }
    }, i * 140 + Math.random() * 120);
  }
}

/* ------------------------------------------------------------------ */
/* Reloj del servidor                                                  */
/* ------------------------------------------------------------------ */
setInterval(() => {
  const a = A();
  if (a.voting.status === 'running' && now() >= a.voting.endsAt) { endVoting(); changed(true); }
  let any = false;
  for (const g of V().girls) if (g.running && now() >= g.endsAt) { finishGirl(g); any = true; }
  if (any) changed(true);
  const c = C();
  if (c.display.showingId && c.config.cardSeconds > 0 && now() - c.display.showingSince > c.config.cardSeconds * 1000 + 3500) nextConfession();
}, 200);

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(require('os').networkInterfaces())) {
    if (/vbox|virtual|vmware|vethernet|wsl|docker|hyper-v|loopback/i.test(name)) continue; // adaptadores virtuales
    for (const n of list || []) if (n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.')) out.push(n.address);
  }
  const rank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b));
}
function openBrowser(url) {
  if (process.env.NO_BROWSER) return;
  const { exec } = require('child_process');
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}
function waitAndExit(code) {
  if (!IS_BINARY || !process.stdin.isTTY) process.exit(code);
  console.log('\nPresiona Enter para cerrar…');
  process.stdin.resume(); process.stdin.once('data', () => process.exit(code));
}

/** Revisa un puerto antes de usarlo: 'free' (libre), 'ours' (Overlay Studio ya abierto) o 'busy' (otro programa). */
function probePort(port) {
  return new Promise((resolve) => {
    const sock = require('net').connect({ host: '127.0.0.1', port });
    let done = false; const finish = (r) => { if (!done) { done = true; try { sock.destroy(); } catch {} resolve(r); } };
    sock.setTimeout(1200, () => finish('busy'));
    sock.on('error', () => finish('free'));
    sock.on('connect', () => {
      sock.destroy(); done = true;
      const req = http.get({ host: '127.0.0.1', port, path: '/api/info', timeout: 1500 }, (res) => {
        let body = ''; res.on('data', (d) => (body += d));
        res.on('end', () => { let ours = false; try { ours = !!JSON.parse(body).dataDir; } catch {} resolve(ours ? 'ours' : 'busy'); });
      });
      req.on('error', () => resolve('busy')); req.on('timeout', () => { req.destroy(); resolve('busy'); });
    });
  });
}

let started = false;
async function start() {
  for (PORT = BASE_PORT; PORT <= BASE_PORT + 10; PORT++) {
    const st = await probePort(PORT);
    if (st === 'ours') {
      console.log(`\nOverlay Studio ya está abierto (puerto ${PORT}). Abriendo el controlador…`);
      openBrowser(`http://localhost:${PORT}/`);
      return setTimeout(() => process.exit(0), 2000);
    }
    if (st === 'free') {
      try { server.listen(PORT); return; } catch (e) { if (!/in use|EADDRINUSE/i.test(String(e?.message || e?.code))) throw e; }
    }
  }
  console.error(`No hay puertos libres entre ${BASE_PORT} y ${BASE_PORT + 10}. Cierra otros programas e intenta de nuevo.`);
  waitAndExit(1);
}
server.on('error', (e) => { console.error('Error al iniciar el servidor:', e.message); if (!started) waitAndExit(1); });
start();

server.on('listening', () => {
  started = true;
  const line = '─'.repeat(62);
  const lan = lanAddresses();
  console.log(`\n${line}\n  OVERLAY STUDIO listo  ·  NO CIERRES ESTA VENTANA\n${line}`);
  console.log(`  Controlador:   http://localhost:${PORT}/`);
  if (lan.length) console.log(`  Desde el celular/tablet (misma WiFi): http://${lan[0]}:${PORT}/`);
  console.log(`\n  Overlays para OBS (Fuente de navegador 1920x1080):`);
  console.log(`   • Premiación:  http://localhost:${PORT}/overlay/premiacion.html`);
  console.log(`   • Confesiones: http://localhost:${PORT}/overlay/confesiones.html`);
  console.log(`   • Baúl:        http://localhost:${PORT}/overlay/baul.html`);
  console.log(`\n  Datos guardados en: ${DATA_DIR}`);
  console.log(`${line}\n`);
  openBrowser(`http://localhost:${PORT}/`);
  if (state.tiktok.username && state.tiktok.autoReconnect) setTimeout(connectTikTok, 800);
});

process.on('uncaughtException', (e) => {
  console.error('[error]', e?.message || e);
  if (!started && /port|in use|EADDRINUSE|listen/i.test(String(e?.message))) waitAndExit(1);
});
process.on('unhandledRejection', (e) => console.error('[error]', e?.message || e));
process.on('SIGINT', () => { try { fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1)); } catch {} process.exit(0); });
