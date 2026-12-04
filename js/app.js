// Pauta — interfaz.
import { parseNote, parseDate, fold, digitize, isoDate, CATEGORY_LABEL, CATEGORIES, guessCategory } from './parser.js';
import { store, newId } from './store.js';
import { scoreTask, levelInfo, levelNeed, LEVEL_NAMES, BADGES, GOAL_BONUS, daysBetween } from './game.js';
import { haptic, burst, rain, floatText, countUp, center, reduced } from './fx.js';

/* ================= utilidades ================= */

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (id, cls = '') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const S = () => store.get().settings;

const parseIso = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const todayIso = () => isoDate(new Date());
const dayDiff = (iso) => Math.round((parseIso(iso) - parseIso(todayIso())) / 86400000);

const WD = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const WD_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MO_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function relDay(iso) {
  if (!iso) return 'Sin fecha';
  const n = dayDiff(iso);
  const d = parseIso(iso);
  if (n === 0) return 'Hoy';
  if (n === 1) return 'Mañana';
  if (n === -1) return 'Ayer';
  if (n > 1 && n < 7) return WD[d.getDay()].replace(/^./, (c) => c.toUpperCase());
  const y = d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : '';
  return `${d.getDate()} ${MO_SHORT[d.getMonth()]}${y}`;
}
function fmtTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h}:${String(m).padStart(2, '0')}`;
}
function money(n, opts = {}) {
  const s = S();
  try {
    return new Intl.NumberFormat(s.locale || 'es-MX', {
      style: 'currency', currency: s.currency || 'MXN', minimumFractionDigits: 0,
      maximumFractionDigits: Number.isInteger(n) || opts.round ? 0 : 2,
    }).format(n || 0);
  } catch { return `$${Math.round(n || 0).toLocaleString()}`; }
}
const curSymbol = () => money(0).replace(/[\d\s.,]/g, '') || '$';
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; };
const DOMAIN_LABEL = { trabajo: 'Trabajo', personal: 'Personal', finanzas: 'Finanzas' };
const KIND_LABEL = { task: 'Tarea', event: 'Evento', gasto: 'Gasto', ingreso: 'Ingreso', porpagar: 'Por pagar' };
const CAT_COLORS = { comida: '#D9822B', transporte: '#3A8FD6', vivienda: '#7C63D6', servicios: '#2BA58A', salud: '#D9576B', deudas: '#B0568F', ocio: '#E0A93A', compras: '#5B6CF0', educacion: '#6F9A3A', trabajo: '#5E7A93', otros: '#8C8F99' };
const REMINDERS = [[null, 'Sin recordatorio'], [0, 'A la hora'], [10, '10 min antes'], [30, '30 min antes'], [60, '1 hora antes'], [120, '2 horas antes'], [1440, '1 día antes'], [2880, '2 días antes'], [10080, '1 semana antes']];
const reminderLabel = (m) => (REMINDERS.find(([v]) => v === m) || [m, `${m} min antes`])[1];

/* ================= estado de la interfaz ================= */

const ui = {
  tab: 'agenda',
  sel: todayIso(),
  pendDomain: 'trabajo',
  pendFilter: 'all',
  finMonth: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
};
try { Object.assign(ui, JSON.parse(sessionStorage.getItem('pauta.ui') || '{}'), { sel: todayIso() }); ui.finMonth = new Date(ui.finMonth); } catch { /* sin sesión */ }
const saveUi = () => { try { sessionStorage.setItem('pauta.ui', JSON.stringify(ui)); } catch { /* nada */ } };

/* ================= vistas ================= */

let lastRendered = null;
let inTransition = false;
function render() {
  const view = $('#view');
  const fn = { agenda: viewAgenda, pendientes: viewPendientes, finanzas: viewFinanzas, ajustes: viewAjustes }[ui.tab] || viewAgenda;
  const changed = lastRendered !== ui.tab;
  view.classList.toggle('animate', changed && !inTransition);
  lastRendered = ui.tab;
  view.innerHTML = fn();
  if (changed && view.classList.contains('animate')) view.querySelectorAll('.row, .ev').forEach((r, i) => r.style.setProperty('--i', Math.min(i, 14)));
  if (changed) view.querySelectorAll('[data-count]').forEach((n) => countUp(n, +n.dataset.count, { format: (v) => Math.round(v).toLocaleString(S().locale || 'es-MX') }));
  document.querySelectorAll('.tab').forEach((b) => { if (b.dataset.tab === ui.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  saveUi();
}

/* ---------- Agenda ---------- */

function itemsOn(iso) { return store.get().items.filter((i) => i.date === iso); }
function duesOn(iso) { return store.get().fin.filter((f) => f.type === 'porpagar' && !f.paid && f.date === iso); }

function viewAgenda() {
  const st = store.get();
  const sel = parseIso(ui.sel);
  const isToday = ui.sel === todayIso();
  const name = S().name ? `, ${esc(S().name)}` : '';

  // semana (lunes a domingo) que contiene el día seleccionado
  const monday = addDays(sel, -((sel.getDay() + 6) % 7));
  const days = [...Array(7)].map((_, i) => addDays(monday, i));
  const weekHtml = days.map((d) => {
    const iso = isoDate(d);
    const its = itemsOn(iso).filter((i) => !i.done);
    const dots = [];
    if (its.some((i) => i.domain === 'trabajo')) dots.push('var(--work)');
    if (its.some((i) => i.domain === 'personal')) dots.push('var(--personal)');
    if (duesOn(iso).length) dots.push('var(--money)');
    const cls = ['dayc', iso === todayIso() ? 'today' : '', iso === ui.sel ? 'sel' : ''].join(' ');
    return `<button class="${cls}" data-act="sel-day" data-d="${iso}" aria-label="${WD[d.getDay()]} ${d.getDate()}" ${iso === ui.sel ? 'aria-pressed="true"' : ''}>
      <span class="w">${WD_SHORT[d.getDay()]}</span><span class="n">${d.getDate()}</span>
      <span class="dots">${dots.map((c) => `<i style="background:${c}"></i>`).join('')}</span></button>`;
  }).join('');

  const its = itemsOn(ui.sel);
  const timed = its.filter((i) => i.time).sort((a, b) => a.time.localeCompare(b.time));
  const untimed = its.filter((i) => !i.time).sort((a, b) => (a.done - b.done) || (b.priority - a.priority));
  const dues = duesOn(ui.sel);
  const spentDay = st.fin.filter((f) => (f.type === 'gasto' && f.date === ui.sel) || (f.type === 'porpagar' && f.paid && f.paidDate === ui.sel)).reduce((a, f) => a + (+f.amount || 0), 0);
  const openTasks = its.filter((i) => i.kind === 'task' && !i.done).length;
  const overdue = st.items.filter((i) => i.kind === 'task' && !i.done && i.date && i.date < todayIso());

  // línea de tiempo con marcador de "ahora"
  let timeline = '';
  if (timed.length) {
    const nowT = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;
    let nowPlaced = !isToday;
    for (const it of timed) {
      if (!nowPlaced && it.time > nowT) { timeline += nowLine(); nowPlaced = true; }
      const past = isToday && it.time < nowT;
      timeline += `<div class="slot"><div class="hr ${past ? 'past' : ''}">${fmtTime(it.time)}</div><div>${eventCard(it)}</div></div>`;
    }
    if (!nowPlaced) timeline += nowLine();
  }

  const nothing = !timed.length && !untimed.length && !dues.length;
  return `
    <header class="masthead">
      <div>
        <div class="eyebrow">${isToday ? `${greeting()}${name}` : relDay(ui.sel)}</div>
        <div class="datebig">
          <span class="day">${sel.getDate()}</span>
          <span class="meta"><span class="wd">${WD[sel.getDay()]}</span><span class="mo">${MO[sel.getMonth()]} ${sel.getFullYear()}</span></span>
        </div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        ${isToday ? '' : `<button class="pill-btn" data-act="sel-day" data-d="${todayIso()}">Hoy</button>`}
        ${themeBtn()}
        <label class="icon-btn" aria-label="Elegir fecha" style="position:relative">${icon('cal')}<input type="date" id="pick-date" value="${ui.sel}" style="position:absolute;inset:0;opacity:0;width:100%;height:100%" aria-label="Elegir fecha"></label>
        <button class="icon-btn" data-act="new-item" data-d="${ui.sel}" aria-label="Agregar">${icon('plus')}</button>
      </div>
    </header>

    <div class="week">
      <button class="nav" data-act="week" data-n="-7" aria-label="Semana anterior">${icon('left')}</button>
      <div class="days">${weekHtml}</div>
      <button class="nav" data-act="week" data-n="7" aria-label="Semana siguiente">${icon('right')}</button>
    </div>

    ${progressCard()}

    ${store.hasDemo() ? `<div class="notice"><p><b>Datos de ejemplo.</b> Así se ve Pauta con algunos pendientes. Bórralos cuando empieces con los tuyos.</p><button class="act" data-act="clear-demo">Borrar</button></div>` : ''}

    <div class="glance">
      <button class="g" data-act="tab" data-tab="pendientes"><span class="k"><i style="background:var(--work)"></i>Pendientes</span><span class="v">${openTasks}</span></button>
      <div class="g"><span class="k"><i style="background:var(--personal)"></i>Eventos</span><span class="v">${timed.length + untimed.filter((i) => i.kind === 'event').length}</span></div>
      <button class="g" data-act="tab" data-tab="finanzas"><span class="k"><i style="background:var(--money)"></i>Gastado</span><span class="v num">${esc(money(spentDay, { round: true }))}</span></button>
    </div>

    ${isToday && overdue.length ? `<div class="notice alert"><p><b>${overdue.length} ${overdue.length === 1 ? 'pendiente vencido' : 'pendientes vencidos'}.</b> ${esc(overdue.slice(0, 2).map((o) => o.title).join(', '))}${overdue.length > 2 ? '…' : ''}</p><button class="act" data-act="stale-sheet">Reprogramar</button></div>` : ''}

    ${timed.length ? `<section><div class="section-head"><h2>Con hora</h2><span class="count">${timed.length}</span></div><div class="timeline">${timeline}</div></section>` : ''}

    ${untimed.length ? `<section><div class="section-head"><h2>Durante el día</h2><span class="count">${untimed.filter((i) => !i.done).length} abiertos</span></div><div class="card rows">${untimed.map(taskRow).join('')}</div></section>` : ''}

    ${dues.length ? `<section><div class="section-head"><h2>Pagos que vencen</h2><span class="count">${esc(money(dues.reduce((a, f) => a + (+f.amount || 0), 0)))}</span></div><div class="card rows">${dues.map(dueRow).join('')}</div></section>` : ''}

    ${nothing ? `<div class="card empty">${emptyArt()}<span class="big">Día despejado</span><span>Toca el micrófono y di algo como <b>“reunión con mamá a las 5”</b>, o agrega un pendiente con +.</span></div>` : ''}
  `;
}

function progressCard() {
  const g = store.game();
  const today = todayIso();
  const doneToday = g.log.filter((e) => e.kind === 'task' && e.d === today).length;
  const goal = g.dailyGoal;
  const pct = Math.min(1, doneToday / goal);
  const C = 2 * Math.PI * 22;
  const lv = g.level;
  const st = g.streak;
  const left = goal - doneToday;
  return `<button class="progress card" data-act="progress" aria-label="Ver tu progreso">
    <span class="ring-wrap"><svg viewBox="0 0 56 56" class="ring" aria-hidden="true"><circle class="trk" cx="28" cy="28" r="22"/><circle class="arc ${pct >= 1 ? 'full' : ''}" cx="28" cy="28" r="22" style="stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C * (1 - pct)).toFixed(1)};--c0:${C.toFixed(1)}"/></svg><span class="ring-n"><b>${doneToday}</b>/${goal}</span></span>
    <span class="pg-body">
      <span class="pg-t">${pct >= 1 ? 'Meta del día cumplida' : left === 1 ? 'Te falta 1 tarea para tu meta' : `Te faltan ${left} tareas para tu meta`}</span>
      <span class="pg-lv"><span>Nivel ${lv.level} · ${lv.name}</span><span class="lv-bar"><i style="width:${Math.max(2, Math.round(lv.progress * 100))}%"></i></span></span>
      <span class="pg-pts"><b data-count="${g.points}">${g.points.toLocaleString()}</b> puntos · faltan ${lv.toNext} para nivel ${lv.level + 1}</span>
    </span>
    <span class="streak ${st.doneToday ? 'lit' : ''} ${st.atRisk ? 'risk' : ''}" aria-label="Racha de ${st.streak} días">${icon('flame')}<b>${st.streak}</b><small>${st.atRisk ? 'en riesgo' : st.streak === 1 ? 'día' : 'días'}</small></span>
  </button>`;
}

function nowLine() {
  const d = new Date();
  return `<div class="now-line" aria-hidden="true"><span>${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}</span><i></i></div>`;
}

function eventCard(it) {
  const meta = [];
  meta.push(`<span class="tag d-${it.domain}"><i></i>${DOMAIN_LABEL[it.domain]}</span>`);
  if (it.kind === 'task') meta.push('<span>Tarea</span>');
  if (it.reminderMin != null) meta.push(`<span>${icon('bell')}${esc(reminderLabel(it.reminderMin))}</span>`);
  return `<div class="ev d-${it.domain} ${it.done ? 'done' : ''}" role="button" tabindex="0" data-act="edit-item" data-id="${it.id}">
    <span class="bar"></span>
    <span style="min-width:0"><span class="t">${esc(it.title)}</span><span class="m">${meta.join('')}</span></span>
    <span class="trail">${it.kind === 'task' ? checkBtn(it) : it.priority ? `<span class="star on">${icon('star')}</span>` : ''}</span>
  </div>`;
}

function checkBtn(it) {
  return `<button class="check d-${it.domain} ${it.done ? 'on' : ''}" data-act="toggle-done" data-id="${it.id}" aria-label="${it.done ? 'Marcar como pendiente' : 'Marcar como hecho'}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle class="ck-ring" cx="12" cy="12" r="10.3"/><circle class="ck-fill" cx="12" cy="12" r="10.3"/><path class="ck-tick" d="M7.2 12.4l3.2 3.2 6.6-6.8"/></svg></button>`;
}

// "Vence hoy", "Venció hace 3 días"…
function dueLabel(it) {
  if (!it.date) return { text: 'Sin fecha', cls: '' };
  const n = dayDiff(it.date);
  const when = it.time ? ` · ${fmtTime(it.time)}` : '';
  if (it.done) return { text: `${relDay(it.date)}${when}`, cls: '' };
  if (n < -2) return { text: `Venció hace ${-n} días`, cls: 'late stale' };
  if (n < 0) return { text: n === -1 ? 'Venció ayer' : `Venció hace ${-n} días`, cls: 'late' };
  if (n === 0) return { text: `Vence hoy${when}`, cls: 'today' };
  if (n === 1) return { text: `Vence mañana${when}`, cls: '' };
  return { text: `Vence ${relDay(it.date).toLowerCase()}${when}`, cls: '' };
}
const previewPts = (it) => scoreTask(it, todayIso(), store.game().streak.streak + (store.game().streak.doneToday ? 0 : 1)).pts;

function taskRow(it, opts = {}) {
  const meta = [];
  if (opts.showDomain) meta.push(`<span class="tag d-${it.domain}"><i></i>${DOMAIN_LABEL[it.domain]}</span>`);
  if (it.kind === 'task') {
    const dl = dueLabel(it);
    meta.push(`<span class="due ${dl.cls}">${dl.cls.includes('stale') ? '<i class="pulse"></i>' : icon('cal')}${dl.text}</span>`);
  } else if (it.time) meta.push(`<span>${icon('clock')}${fmtTime(it.time)}</span>`);
  if (it.kind === 'event') meta.push('<span>Evento</span>');
  if (it.reminderMin != null) meta.push(`<span>${icon('bell')}${esc(reminderLabel(it.reminderMin))}</span>`);
  if (it.notes) meta.push(`<span>Nota</span>`);
  const pts = it.kind === 'task' && !it.done ? `<span class="pts-chip">+${previewPts(it)}</span>` : '';
  const swipe = it.kind === 'task' && !it.done;
  return `<div class="swipe ${swipe ? '' : 'locked'}" data-id="${it.id}">
    ${swipe ? `<div class="under" aria-hidden="true"><span class="u-done">${icon('check')}Hecho</span><span class="u-later">Mañana${icon('later')}</span></div>` : ''}
    <div class="row d-${it.domain} ${it.done ? 'done' : ''}" role="button" tabindex="0" data-act="edit-item" data-id="${it.id}">
    ${checkBtn(it)}
    <span class="body"><span class="t"><span class="tt">${esc(it.title)}</span></span>${meta.length ? `<span class="m">${meta.join('')}</span>` : ''}</span>
    <span class="trail">${pts}<button class="star ${it.priority ? 'on' : ''}" data-act="toggle-prio" data-id="${it.id}" aria-label="${it.priority ? 'Quitar prioridad' : 'Marcar como prioritario'}">${icon(it.priority ? 'star' : 'star-o')}</button></span>
  </div></div>`;
}

function dueRow(f) {
  const late = f.date && f.date < todayIso();
  const meta = [`<span class="${late ? 'late' : ''}">${f.date ? `Vence ${relDay(f.date).toLowerCase()}` : 'Sin fecha'}</span>`];
  if (f.recurring) meta.push(`<span>${icon('repeat')}Mensual</span>`);
  meta.push(`<span>${esc(CATEGORY_LABEL[f.category] || 'Otros')}</span>`);
  return `<div class="row money-row d-finanzas" role="button" tabindex="0" data-act="edit-fin" data-id="${f.id}">
    <span class="glyph">${icon('wallet')}</span>
    <span class="body"><span class="t">${esc(f.concept)}</span><span class="m">${meta.join('')}</span></span>
    <span class="trail" style="flex-direction:column;align-items:flex-end;gap:6px"><span class="amt">${f.amount != null ? esc(money(+f.amount)) : '—'}</span><button class="pay-btn" data-act="pay" data-id="${f.id}">Pagar</button></span>
  </div>`;
}

/* ---------- Pendientes ---------- */

function viewPendientes() {
  const st = store.get();
  const tasks = st.items.filter((i) => i.kind === 'task');
  const open = (d) => tasks.filter((t) => !t.done && (d === 'todo' || t.domain === d)).length;
  let list = tasks.filter((t) => ui.pendDomain === 'todo' || t.domain === ui.pendDomain);
  if (ui.pendFilter === 'prio') list = list.filter((t) => t.priority);
  if (ui.pendFilter === 'rem') list = list.filter((t) => t.reminderMin != null);
  if (ui.pendFilter === 'late') list = list.filter((t) => t.date && t.date < todayIso());

  const today = todayIso();
  const in7 = isoDate(addDays(new Date(), 7));
  const tomorrow = isoDate(addDays(new Date(), 1));
  const sorter = (a, b) => (b.priority - a.priority) || ((a.date || '9') + (a.time || '')).localeCompare((b.date || '9') + (b.time || ''));
  const pending = list.filter((t) => !t.done).sort(sorter);
  const groups = [
    ['Vencidas', pending.filter((t) => t.date && t.date < today), true],
    ['Hoy', pending.filter((t) => t.date === today)],
    ['Mañana', pending.filter((t) => t.date === tomorrow)],
    ['Próximos 7 días', pending.filter((t) => t.date > tomorrow && t.date <= in7)],
    ['Más adelante', pending.filter((t) => t.date > in7)],
  ];
  const done = list.filter((t) => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const showDomain = ui.pendDomain === 'todo';
  const prioCount = tasks.filter((t) => !t.done && t.priority && (ui.pendDomain === 'todo' || t.domain === ui.pendDomain)).length;

  const body = groups.filter(([, l]) => l.length).map(([label, l, alert]) => `
    <section>
      <div class="section-head"><h2 ${alert ? 'style="color:var(--danger)"' : ''}>${label}</h2>${alert ? `<button class="link" data-act="stale-sheet">Reprogramar ${l.length}</button>` : `<span class="count">${l.length}</span>`}</div>
      <div class="card rows">${l.map((t) => taskRow(t, { showDomain, showDate: label !== 'Hoy' })).join('')}</div>
    </section>`).join('');

  return `
    <header class="masthead">
      <div><div class="eyebrow">${open('todo')} abiertos · ${prioCount} prioritarios</div><h1 class="title-xl">Pendientes</h1></div>
      <button class="icon-btn" data-act="new-item" data-domain="${ui.pendDomain === 'todo' ? 'personal' : ui.pendDomain}" aria-label="Agregar pendiente">${icon('plus')}</button>
    </header>
    ${progressCard()}
    <div class="seg" role="group" aria-label="Agenda">
      ${['trabajo', 'personal', 'todo'].map((d) => `<button data-act="pend-domain" data-d="${d}" aria-pressed="${ui.pendDomain === d}">${d === 'todo' ? 'Todo' : DOMAIN_LABEL[d]} <span class="n">${open(d)}</span></button>`).join('')}
    </div>
    <div class="chips" role="group" aria-label="Filtro">
      ${[['all', 'Todos', ''], ['prio', 'Prioritarios', 'star'], ['late', 'Vencidos', 'later'], ['rem', 'Con recordatorio', 'bell']].map(([k, l, ic]) => `<button class="chip" data-act="pend-filter" data-f="${k}" aria-pressed="${ui.pendFilter === k}">${ic ? icon(ic) : ''}${l}</button>`).join('')}
    </div>
    ${body || `<div class="card empty">${emptyArt()}<span class="big">Nada pendiente</span><span>${ui.pendFilter === 'all' ? `Dicta algo como <b>“tengo que mandar el reporte al cliente el viernes”</b>.` : 'Ningún pendiente coincide con este filtro.'}</span></div>`}
    ${done.length ? `<details class="group"><summary><div class="section-head"><h2>Completados</h2><span class="count">${done.length}</span></div></summary><div class="card rows">${done.slice(0, 40).map((t) => taskRow(t, { showDomain, showDate: true })).join('')}</div></details>` : ''}
  `;
}

/* ---------- Finanzas ---------- */

function monthKey(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
function finForMonth(key) {
  const st = store.get();
  const inM = (iso) => iso && iso.slice(0, 7) === key;
  const gastos = st.fin.filter((f) => (f.type === 'gasto' && inM(f.date)) || (f.type === 'porpagar' && f.paid && inM(f.paidDate || f.date)));
  const ingresos = st.fin.filter((f) => f.type === 'ingreso' && inM(f.date));
  const dueMonth = st.fin.filter((f) => f.type === 'porpagar' && !f.paid && inM(f.date));
  return { gastos, ingresos, dueMonth };
}
const sum = (l) => l.reduce((a, f) => a + (+f.amount || 0), 0);

function viewFinanzas() {
  const st = store.get();
  const m = ui.finMonth;
  const key = monthKey(m);
  const { gastos, ingresos, dueMonth } = finForMonth(key);
  const tg = sum(gastos), ti = sum(ingresos), td = sum(dueMonth);
  const bal = ti - tg;
  const isCurrent = key === monthKey(new Date());

  // por pagar: todo lo no pagado, ordenado por fecha
  const dues = st.fin.filter((f) => f.type === 'porpagar' && !f.paid).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const dueTotal = sum(dues);

  // categorías
  const byCat = {};
  for (const g of gastos) byCat[g.category || 'otros'] = (byCat[g.category || 'otros'] || 0) + (+g.amount || 0);
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);

  // movimientos del mes
  const moves = [...gastos.map((g) => ({ ...g, _d: g.type === 'porpagar' ? (g.paidDate || g.date) : g.date })), ...ingresos.map((i) => ({ ...i, _d: i.date }))]
    .sort((a, b) => b._d.localeCompare(a._d) || (b.createdAt || 0) - (a.createdAt || 0));
  const byDay = {};
  for (const mv of moves) (byDay[mv._d] = byDay[mv._d] || []).push(mv);

  const balStr = money(Math.abs(bal), { round: true });
  const sym = curSymbol();
  const balNum = balStr.replace(sym, '').trim();

  return `
    <header class="masthead" style="align-items:center">
      <div><div class="eyebrow">Finanzas</div>
        <div class="monthbar"><span class="lbl">${MO[m.getMonth()]} <em>${m.getFullYear()}</em></span></div>
      </div>
      <div style="display:flex;gap:8px">
        <button class="icon-btn" data-act="month" data-n="-1" aria-label="Mes anterior">${icon('left')}</button>
        <button class="icon-btn" data-act="month" data-n="1" aria-label="Mes siguiente">${icon('right')}</button>
      </div>
    </header>

    <section class="card ledger">
      <div>
        <div class="k">Balance del mes</div>
        <div class="big ${bal < 0 ? 'neg' : ''}"><span class="cur">${bal < 0 ? '−' : ''}${esc(sym)}</span><span data-count="${Math.round(Math.abs(bal))}">${esc(balNum)}</span></div>
      </div>
      ${spendChart(m, gastos)}
      <div class="trio">
        <div><span class="k">Ingresos</span><span class="v in">${esc(money(ti, { round: true }))}</span></div>
        <div><span class="k">Gastos</span><span class="v">${esc(money(tg, { round: true }))}</span></div>
        <div><span class="k">Por pagar ${isCurrent ? 'este mes' : ''}</span><span class="v due">${esc(money(td, { round: true }))}</span></div>
      </div>
    </section>

    <div class="add-row">
      <button class="d-finanzas" data-act="new-fin" data-type="gasto">${icon('plus')}<span>Gasto</span></button>
      <button style="--c:var(--ok)" data-act="new-fin" data-type="ingreso">${icon('plus')}<span>Ingreso</span></button>
      <button style="--c:var(--danger)" data-act="new-fin" data-type="porpagar">${icon('plus')}<span>Por pagar</span></button>
    </div>

    <section>
      <div class="section-head"><h2>Por pagar</h2><span class="count">${esc(money(dueTotal, { round: true }))}</span></div>
      ${dues.length ? `<div class="card rows">${dues.map(dueRow).join('')}</div>` : `<div class="card empty"><span>Sin pagos pendientes. Di <b>“tengo que pagar la tarjeta, 4,500 el día 15”</b>.</span></div>`}
    </section>

    ${cats.length ? `<section>
      <div class="section-head"><h2>Gastos por categoría</h2><span class="count">${cats.length}</span></div>
      <div class="card cats">
        <div class="stack" role="img" aria-label="Distribución de gastos">${cats.map(([c, v]) => `<i style="width:${(v / tg) * 100}%;background:${CAT_COLORS[c] || CAT_COLORS.otros}"></i>`).join('')}</div>
        <div class="catlist">${cats.map(([c, v]) => `<div class="catrow"><i style="background:${CAT_COLORS[c] || CAT_COLORS.otros}"></i><span>${esc(CATEGORY_LABEL[c] || 'Otros')}</span><span class="p">${Math.round((v / tg) * 100)}%</span><span class="v">${esc(money(v, { round: true }))}</span></div>`).join('')}</div>
      </div>
    </section>` : ''}

    <section>
      <div class="section-head"><h2>Movimientos</h2><span class="count">${moves.length}</span></div>
      ${moves.length ? `<div class="card">${Object.entries(byDay).map(([d, l]) => `<div class="day-label">${relDay(d) === 'Hoy' || relDay(d) === 'Ayer' ? relDay(d) : `${WD[parseIso(d).getDay()]} ${parseIso(d).getDate()}`}</div><div class="rows">${l.map(moveRow).join('')}</div>`).join('')}</div>`
        : `<div class="card empty">${emptyArt()}<span class="big">Sin movimientos</span><span>Di <b>“me gasté 350 en gasolina”</b> o <b>“me pagaron la quincena, 12 mil”</b>.</span></div>`}
    </section>
  `;
}

function moveRow(f) {
  const isIn = f.type === 'ingreso';
  const cat = isIn ? 'Ingreso' : (CATEGORY_LABEL[f.category] || 'Otros');
  const color = isIn ? 'var(--ok)' : (CAT_COLORS[f.category] || CAT_COLORS.otros);
  const meta = [`<span>${esc(cat)}</span>`];
  if (f.type === 'porpagar') meta.push('<span>Pago programado</span>');
  return `<div class="row money-row" role="button" tabindex="0" data-act="edit-fin" data-id="${f.id}" style="--c:${color};--c-soft:color-mix(in srgb, ${color} 14%, transparent)">
    <span class="glyph">${esc((cat[0] || '·').toUpperCase())}</span>
    <span class="body"><span class="t">${esc(f.concept)}</span><span class="m">${meta.join('')}</span></span>
    <span class="amt ${isIn ? 'in' : ''}">${isIn ? '+' : '−'}${esc(money(+f.amount || 0))}</span>
  </div>`;
}

// Gasto acumulado por día: mes en curso (área) frente al mes anterior (línea punteada).
function spendChart(m, gastos) {
  const daysIn = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const prevM = new Date(m.getFullYear(), m.getMonth() - 1, 1);
  const prev = finForMonth(monthKey(prevM)).gastos;
  const cum = (list, n) => {
    const arr = Array(n).fill(0);
    for (const g of list) {
      const d = +(g.type === 'porpagar' ? (g.paidDate || g.date) : g.date).slice(8, 10);
      if (d >= 1 && d <= n) arr[d - 1] += +g.amount || 0;
    }
    for (let i = 1; i < n; i++) arr[i] += arr[i - 1];
    return arr;
  };
  const isCurrent = monthKey(m) === monthKey(new Date());
  const lastDay = isCurrent ? new Date().getDate() : daysIn;
  const cur = cum(gastos, daysIn).slice(0, lastDay);
  const prv = cum(prev, new Date(prevM.getFullYear(), prevM.getMonth() + 1, 0).getDate());
  const max = Math.max(1, ...cur, ...prv);
  if (!cur.some((v) => v) && !prv.some((v) => v)) return '';
  const W = 320, H = 64, P = 4;
  const x = (i) => P + (i / (daysIn - 1)) * (W - 2 * P);
  const y = (v) => H - P - (v / max) * (H - 2 * P);
  const line = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const area = cur.length ? `${line(cur)}L${x(cur.length - 1).toFixed(1)},${H - P}L${x(0).toFixed(1)},${H - P}Z` : '';
  const end = cur.length - 1;
  return `<div>
    <svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Gasto acumulado del mes">
      <defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--money)" stop-opacity=".28"/><stop offset="1" stop-color="var(--money)" stop-opacity="0"/></linearGradient></defs>
      <line x1="${P}" x2="${W - P}" y1="${H - P}" y2="${H - P}" stroke="var(--line-2)" stroke-width="1" vector-effect="non-scaling-stroke"/>
      ${prv.some((v) => v) ? `<path d="${line(prv.slice(0, daysIn))}" fill="none" stroke="var(--ink-3)" stroke-width="1.3" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>` : ''}
      ${area ? `<path d="${area}" fill="url(#sg)"/><path d="${line(cur)}" fill="none" stroke="var(--money)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>` : ''}
      ${end >= 0 ? `<circle cx="${x(end)}" cy="${y(cur[end])}" r="3.5" fill="var(--money)" stroke="var(--surface)" stroke-width="2" vector-effect="non-scaling-stroke"/>` : ''}
    </svg>
    <div class="spark-legend"><span>1 ${MO_SHORT[m.getMonth()]}</span><span>— gasto acumulado · · · mes anterior</span><span>${daysIn} ${MO_SHORT[m.getMonth()]}</span></div>
  </div>`;
}

/* ---------- Ajustes ---------- */

/* ---------- tema ---------- */

const darkMQ = window.matchMedia('(prefers-color-scheme: dark)');
const effTheme = (pref) => (pref === 'light' || pref === 'dark' ? pref : darkMQ.matches ? 'dark' : 'light');
function paintTheme(pref) {
  const root = document.documentElement;
  if (pref === 'light' || pref === 'dark') root.dataset.theme = pref; else delete root.dataset.theme;
  const eff = effTheme(pref);
  root.dataset.eff = eff;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = eff === 'dark' ? '#0C0D11' : '#F3F4F7'; });
}
// Cambia el tema con un círculo que se expande desde el botón tocado.
function switchTheme(pref, [x, y] = [innerWidth / 2, 0]) {
  const root = document.documentElement;
  const before = root.dataset.eff;
  store.setSettings({ theme: pref });
  haptic();
  if (effTheme(pref) === before || !document.startViewTransition || reduced()) { paintTheme(pref); return; }
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.classList.add('theme-vt');
  const t = document.startViewTransition(() => paintTheme(pref));
  t.ready.then(() => root.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
    { duration: 720, easing: 'cubic-bezier(.45,0,.15,1)', pseudoElement: '::view-transition-new(root)' },
  )).catch(() => {});
  t.finished.finally(() => root.classList.remove('theme-vt'));
}
darkMQ.addEventListener?.('change', () => { if ((S().theme || 'auto') === 'auto') paintTheme('auto'); });

// Botón sol/luna: el ícono se transforma de uno a otro.
function themeBtn() {
  return `<button class="icon-btn theme-btn" data-act="theme-toggle" aria-label="Cambiar entre modo día y modo noche">
    <svg viewBox="0 0 24 24" class="sunmoon"><mask id="sm-mask"><rect width="24" height="24" fill="#fff"/><circle class="sm-cut" cx="17.5" cy="6.5" r="6.5" fill="#000"/></mask>
      <g mask="url(#sm-mask)"><circle class="sm-core" cx="12" cy="12" r="8" fill="currentColor"/></g>
      <g class="sm-rays" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 1.8v2.3M12 19.9v2.3M1.8 12h2.3M19.9 12h2.3M4.8 4.8l1.6 1.6M17.6 17.6l1.6 1.6M4.8 19.2l1.6-1.6M17.6 6.4l1.6-1.6"/></g></svg></button>`;
}
const THEMES = [['auto', 'Automático', 'auto'], ['light', 'Día', 'sun'], ['dark', 'Noche', 'moon']];
function themeSeg() {
  const cur = S().theme || 'auto';
  const i = THEMES.findIndex(([v]) => v === cur);
  return `<div class="seg seg-theme" style="--i:${i}" role="group" aria-label="Apariencia"><span class="thumb"></span>${THEMES.map(([v, l, ic]) => `<button data-act="theme-set" data-v="${v}" aria-pressed="${v === cur}">${icon(ic)}${l}</button>`).join('')}</div>`;
}

// Ilustración animada para estados vacíos: las tres agendas orbitando una palomita.
function emptyArt() {
  return `<svg class="empty-art" viewBox="0 0 120 120" aria-hidden="true">
    <circle class="ea-orbit" cx="60" cy="60" r="44"/>
    <g class="ea-spin"><circle cx="60" cy="16" r="5" fill="var(--work)"/><circle cx="98.1" cy="82" r="5" fill="var(--personal)"/><circle cx="21.9" cy="82" r="5" fill="var(--money)"/></g>
    <circle class="ea-core" cx="60" cy="60" r="25"/>
    <path class="ea-tick" pathLength="1" d="M49 60.5l7.5 7.5 15-16"/></svg>`;
}

function viewAjustes() {
  const s = S();
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  const sr = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  return `
    <header class="masthead"><div><div class="eyebrow brand-eyebrow"><svg class="brand-glyph"><use href="#logo-glyph"/></svg>Pauta</div><h1 class="title-xl">Ajustes</h1></div>${themeBtn()}</header>

    <section><div class="section-head"><h2>Apariencia</h2></div>
      <div class="card form-card" style="padding:12px">
        ${themeSeg()}
        <div class="hint" style="padding:10px 4px 0">${s.theme === 'auto' || !s.theme ? 'Sigue el modo claro u oscuro de tu iPhone.' : s.theme === 'light' ? 'Siempre en modo día.' : 'Siempre en modo noche.'}</div>
      </div>
    </section>

    <section><div class="section-head"><h2>Perfil</h2></div>
      <div class="card form-card">
        <div class="field"><label for="set-name">Tu nombre</label><input class="input" id="set-name" data-set="name" value="${esc(s.name)}" placeholder="Para saludarte" autocomplete="given-name"></div>
        <div class="grid2" style="padding:0 16px 12px">
          <div><label class="lbl-sm" for="set-cur">Moneda</label><select class="select" id="set-cur" data-set="currency">${['MXN', 'USD', 'EUR', 'COP', 'CLP', 'ARS', 'PEN', 'GTQ', 'CRC', 'DOP', 'UYU', 'BOB', 'PYG', 'HNL', 'NIO', 'VES'].map((c) => `<option ${c === s.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
          <div><label class="lbl-sm" for="set-lang">Dictado</label><select class="select" id="set-lang" data-set="speechLang">${[['es-MX', 'Español (México)'], ['es-US', 'Español (EE. UU.)'], ['es-ES', 'Español (España)'], ['es-CO', 'Español (Colombia)'], ['es-AR', 'Español (Argentina)'], ['es-CL', 'Español (Chile)'], ['es-PE', 'Español (Perú)']].map(([v, l]) => `<option value="${v}" ${v === s.speechLang ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        </div>
      </div>
    </section>

    <section><div class="section-head"><h2>Interpretación avanzada</h2></div>
      <div class="card form-card">
        <div class="switch-row"><div><div class="lab">Usar Claude para entender tus notas</div><div class="hint">Entiende frases largas y ambiguas mejor que el intérprete local.</div></div>
          <label class="switch"><input type="checkbox" id="set-ai" data-set="useAI" ${s.useAI ? 'checked' : ''} aria-label="Usar Claude"><span></span></label></div>
        <div class="field"><label for="set-key">Clave de API de Anthropic</label><input class="input" id="set-key" data-set="apiKey" type="password" value="${esc(s.apiKey)}" placeholder="sk-ant-…" autocomplete="off" autocapitalize="off" spellcheck="false">
          <div class="hint">Se guarda sólo en este iPhone y se envía directo a Anthropic con cada nota. Cada nota cuesta una fracción de centavo de dólar. Sin clave, Pauta usa su intérprete local, que funciona sin internet.</div></div>
      </div>
    </section>

    <section><div class="section-head"><h2>Recordatorios</h2></div>
      <div class="card form-card">
        <button class="list-btn" data-act="notif">${notif === 'granted' ? 'Notificaciones activadas' : notif === 'denied' ? 'Notificaciones bloqueadas en Ajustes de iOS' : notif === 'unsupported' ? 'Instala Pauta en tu inicio para activar avisos' : 'Activar notificaciones'}${icon('bell')}</button>
        <div class="switch-row"><div><div class="lab">Avisarme de tareas atrasadas</div><div class="hint">Cuando una tarea lleve más de 2 días vencida (cada día) o más de 2 días sin completarse (cada 2 días).</div></div>
          <label class="switch"><input type="checkbox" id="set-stale" data-set="staleNudges" ${s.staleNudges !== false ? 'checked' : ''} aria-label="Avisos de tareas atrasadas"><span></span></label></div>
        <button class="list-btn" data-act="ics-all">Enviar próximos eventos al Calendario${icon('share')}</button>
        <div class="field"><div class="hint">Pauta te avisa cuando la abres o la tienes en pantalla. Para alarmas aunque la app esté cerrada, abre un pendiente y toca <b>Calendario</b>: se agrega a la app Calendario de iPhone con su alarma.</div></div>
      </div>
    </section>

    <section><div class="section-head"><h2>Progreso</h2></div>
      <div class="card form-card">
        <button class="list-btn" data-act="progress">Ver nivel, racha e insignias${icon('trophy')}</button>
        <button class="list-btn danger" data-act="reset-game">Reiniciar puntos${icon('x')}</button>
      </div>
    </section>

    <section><div class="section-head"><h2>Tus datos</h2></div>
      <div class="card form-card">
        <button class="list-btn" data-act="export">Exportar respaldo${icon('share')}</button>
        <label class="list-btn" style="cursor:pointer">Importar respaldo${icon('plus')}<input type="file" id="import-file" accept="application/json,.json" hidden></label>
        ${store.hasDemo() ? `<button class="list-btn" data-act="clear-demo">Borrar datos de ejemplo${icon('x')}</button>` : ''}
        <button class="list-btn danger" data-act="reset">Borrar todo${icon('x')}</button>
      </div>
    </section>

    <section><div class="section-head"><h2>Instalar en iPhone</h2></div>
      <div class="card" style="padding:14px 16px">
        <ol class="steps"><li>Abre esta página en Safari.</li><li>Toca Compartir y luego <b>Agregar a inicio</b>.</li><li>Abre Pauta desde su ícono: funciona a pantalla completa y sin conexión.</li></ol>
      </div>
    </section>

    <div class="about-brand"><svg class="app-logo"><use href="#logo-app"/></svg><div><div class="ab-name">Pauta</div><div class="ab-tag">Tu agenda por voz</div></div></div>
    <p class="about">Dictado: ${sr ? 'reconocimiento de voz del sistema disponible.' : 'usa el micrófono del teclado de iOS para dictar.'} Todo se guarda en este dispositivo. Pauta no tiene servidor ni cuentas.</p>
  `;
}

/* ================= hojas ================= */

let currentSheet = null;
function openSheet({ title, body, footer = '', onMount, onClose }) {
  closeSheet(true);
  const root = $('#sheet-root');
  root.innerHTML = `<div class="scrim" data-act="close-sheet"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="grab"></div>
      <header><h3>${esc(title)}</h3><button class="x" data-act="close-sheet" aria-label="Cerrar">${icon('x')}</button></header>
      <div class="content">${body}</div>
      ${footer ? `<footer>${footer}</footer>` : ''}
    </div>`;
  const el = $('.sheet', root);
  currentSheet = { el, onClose };
  enableSheetDrag(el);
  onMount && onMount(el);
  document.body.style.overflow = 'hidden';
  return el;
}
function closeSheet(immediate = false) {
  if (!currentSheet) return;
  const { onClose } = currentSheet;
  currentSheet = null;
  onClose && onClose();
  const root = $('#sheet-root');
  document.body.style.overflow = '';
  if (immediate) { root.innerHTML = ''; return; }
  root.querySelectorAll('.sheet, .scrim').forEach((n) => n.classList.add('closing'));
  setTimeout(() => { if (!currentSheet) root.innerHTML = ''; }, 200);
}
function setFooter(html) { const f = currentSheet && $('footer', currentSheet.el); if (f) f.innerHTML = html; }
function setBody(html) { const c = currentSheet && $('.content', currentSheet.el); if (c) c.innerHTML = html; }

/* ---------- pendiente / evento ---------- */

function itemSheet(id, defaults = {}) {
  const existing = id ? store.get().items.find((i) => i.id === id) : null;
  const it = existing ? { ...existing } : { id: newId(), kind: 'task', domain: 'personal', title: '', date: null, time: null, priority: false, reminderMin: null, notes: '', ...defaults };
  if (!it.date) it.date = todayIso();
  const segBtn = (name, val, label) => `<button type="button" data-seg="${name}" data-v="${val}" aria-pressed="${it[name] === val}">${label}</button>`;
  openSheet({
    title: existing ? 'Editar' : 'Nuevo pendiente',
    body: `
      <input class="title-input" id="f-title" value="${esc(it.title)}" placeholder="¿Qué hay que hacer?" autocomplete="off">
      <div class="seg">${segBtn('domain', 'trabajo', 'Trabajo')}${segBtn('domain', 'personal', 'Personal')}</div>
      <div class="seg">${segBtn('kind', 'task', 'Tarea')}${segBtn('kind', 'event', 'Evento')}</div>
      <div class="grid2">
        <div><label class="lbl-sm" for="f-date" id="f-date-l">${it.kind === 'event' ? 'Fecha' : 'Fecha límite'}</label><input class="input" type="date" id="f-date" value="${it.date || ''}" required></div>
        <div><label class="lbl-sm" for="f-time">Hora <span style="font-weight:400;color:var(--ink-3)">(opcional)</span></label><input class="input" type="time" id="f-time" value="${it.time || ''}"></div>
      </div>
      <div class="qchips" id="f-quick">${quickDates().map(([l, d]) => `<button type="button" class="qchip" data-qd="${d}" aria-pressed="${it.date === d}">${l}</button>`).join('')}</div>
      <div><label class="lbl-sm" for="f-rem">Recordatorio</label><select class="select" id="f-rem">${REMINDERS.map(([v, l]) => `<option value="${v ?? ''}" ${v === it.reminderMin ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="card form-card"><div class="switch-row"><div><div class="lab">Prioritario</div><div class="hint">Aparece primero en tus listas.</div></div><label class="switch"><input type="checkbox" id="f-prio" ${it.priority ? 'checked' : ''} aria-label="Prioritario"><span></span></label></div></div>
      <div><label class="lbl-sm" for="f-notes">Notas</label><textarea class="textarea" id="f-notes" rows="3" style="min-height:80px" placeholder="Detalles, direcciones, enlaces…">${esc(it.notes || '')}</textarea></div>
      ${it.source && it.source !== 'voz' && it.source !== 'ejemplo' ? '' : ''}
    `,
    footer: `${existing ? `<button class="btn danger" data-act="del-item" data-id="${it.id}" aria-label="Eliminar">${icon('x')}</button>` : ''}
      <button class="btn ghost" data-act="ics-item" aria-label="Agregar al Calendario de iPhone">${icon('cal')}Calendario</button>
      <button class="btn primary" data-act="save-item">Guardar</button>`,
    onMount(el) {
      el._item = it;
      const syncQuick = () => el.querySelectorAll('[data-qd]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.qd === $('#f-date', el).value));
      $('#f-date', el).addEventListener('change', syncQuick);
      el.addEventListener('click', (e) => {
        const q = e.target.closest('[data-qd]');
        if (q) { $('#f-date', el).value = q.dataset.qd; syncQuick(); haptic(); return; }
        const b = e.target.closest('[data-seg]');
        if (!b) return;
        it[b.dataset.seg] = b.dataset.v;
        haptic();
        el.querySelectorAll(`[data-seg="${b.dataset.seg}"]`).forEach((x) => x.setAttribute('aria-pressed', x === b));
        if (b.dataset.seg === 'kind') $('#f-date-l', el).textContent = b.dataset.v === 'event' ? 'Fecha' : 'Fecha límite';
      });
      if (!existing) setTimeout(() => $('#f-title', el).focus(), 320);
    },
  });
}

function readItemForm(el) {
  const it = el._item;
  const rem = $('#f-rem', el).value;
  return {
    ...it,
    title: $('#f-title', el).value.trim(),
    date: $('#f-date', el).value || todayIso(),
    time: $('#f-time', el).value || null,
    reminderMin: rem === '' ? null : +rem,
    priority: $('#f-prio', el).checked,
    notes: $('#f-notes', el).value.trim(),
    notified: false,
  };
}

/* ---------- movimiento financiero ---------- */

function finSheet(id, defaults = {}) {
  const existing = id ? store.get().fin.find((f) => f.id === id) : null;
  const f = existing ? { ...existing } : { id: newId(), type: 'gasto', amount: null, concept: '', category: 'otros', date: todayIso(), recurring: null, reminderMin: null, ...defaults };
  if (!existing && f.type === 'porpagar') { f.date = isoDate(addDays(new Date(), 7)); f.reminderMin = 1440; }
  const segBtn = (val, label) => `<button type="button" data-ftype="${val}" aria-pressed="${f.type === val}">${label}</button>`;
  const catOpts = (sel) => [...CATEGORIES.map((c) => [c.id, c.label]), ['otros', 'Otros']].map(([v, l]) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${l}</option>`).join('');
  openSheet({
    title: existing ? 'Editar movimiento' : 'Nuevo movimiento',
    body: `
      <div class="seg">${segBtn('gasto', 'Gasto')}${segBtn('ingreso', 'Ingreso')}${segBtn('porpagar', 'Por pagar')}</div>
      <label class="amount-wrap" for="m-amount"><span>${esc(curSymbol())}</span><input class="amount-input" id="m-amount" inputmode="decimal" placeholder="0" value="${f.amount ?? ''}" autocomplete="off"></label>
      <div><label class="lbl-sm" for="m-concept">Concepto</label><input class="input" id="m-concept" value="${esc(f.concept)}" placeholder="Gasolina, renta, quincena…" autocomplete="off"></div>
      <div class="grid2">
        <div id="m-cat-wrap" ${f.type === 'ingreso' ? 'hidden' : ''}><label class="lbl-sm" for="m-cat">Categoría</label><select class="select" id="m-cat">${catOpts(f.category === 'ingreso' ? 'otros' : f.category)}</select></div>
        <div><label class="lbl-sm" for="m-date" id="m-date-l">${f.type === 'porpagar' ? 'Vence' : 'Fecha'}</label><input class="input" type="date" id="m-date" value="${f.date || ''}"></div>
      </div>
      <div class="card form-card" id="m-due-opts" ${f.type === 'porpagar' ? '' : 'hidden'}>
        <div class="switch-row"><div><div class="lab">Se repite cada mes</div><div class="hint">Al pagarlo se programa el siguiente.</div></div><label class="switch"><input type="checkbox" id="m-rec" ${f.recurring ? 'checked' : ''} aria-label="Mensual"><span></span></label></div>
        ${existing ? `<div class="switch-row"><div><div class="lab">Pagado</div><div class="hint">${f.paid && f.paidDate ? `Pagado el ${relDay(f.paidDate).toLowerCase()}` : 'Cuenta como gasto al marcarlo.'}</div></div><label class="switch"><input type="checkbox" id="m-paid" ${f.paid ? 'checked' : ''} aria-label="Pagado"><span></span></label></div>` : ''}
      </div>
    `,
    footer: `${existing ? `<button class="btn danger" data-act="del-fin" data-id="${f.id}" aria-label="Eliminar">${icon('x')}</button>` : ''}
      <button class="btn primary" data-act="save-fin">Guardar</button>`,
    onMount(el) {
      el._fin = f;
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-ftype]');
        if (!b) return;
        f.type = b.dataset.ftype;
        el.querySelectorAll('[data-ftype]').forEach((x) => x.setAttribute('aria-pressed', x === b));
        $('#m-cat-wrap', el).hidden = f.type === 'ingreso';
        $('#m-due-opts', el).hidden = f.type !== 'porpagar';
        $('#m-date-l', el).textContent = f.type === 'porpagar' ? 'Vence' : 'Fecha';
      });
      $('#m-concept', el).addEventListener('change', (e) => {
        if ($('#m-cat', el).value === 'otros') $('#m-cat', el).value = guessCategory(e.target.value, f.type) === 'ingreso' ? 'otros' : guessCategory(e.target.value, f.type);
      });
      if (!existing) setTimeout(() => $('#m-amount', el).focus(), 320);
    },
  });
}

/* ---------- captura por voz ---------- */

const EXAMPLES = [
  'Reunión con mamá a las 5 de la tarde',
  'Pasado mañana a las 8 es el concierto, avísame 2 horas antes',
  'Tengo que mandar el reporte al cliente el viernes, es urgente',
  'Me gasté 350 en gasolina y pagué 1,200 de la luz',
  'Tengo que pagar la tarjeta, son 4,500 el día 15',
];

function captureSheet() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, listening = false, finalText = '', parsed = [];

  const status = (html) => { const s = $('#cap-status'); if (s) s.innerHTML = html; };
  const area = () => $('#cap-text');

  const inputBody = () => `
    <div class="capture">
      <div class="orb" id="orb"><span class="ring"></span><span class="ring"></span><span class="ring"></span>
        <button id="orb-btn" aria-label="Empezar a dictar">${icon('mic')}</button></div>
      <div class="wave" aria-hidden="true">${'<i></i>'.repeat(9)}</div>
      <div class="cap-status" id="cap-status">${SR ? 'Toca para hablar. Di todo lo que tengas pendiente.' : 'Toca el cuadro y usa el <b>micrófono del teclado</b> para dictar.'}</div>
      <textarea class="transcript textarea" id="cap-text" rows="4" placeholder="Ej.: reunión con mamá a las 5 de la tarde, y pasado mañana a las 4 es el concierto" aria-label="Texto de la nota">${esc(finalText)}</textarea>
      <div class="examples" id="cap-examples">${finalText ? '' : EXAMPLES.map((e) => `<button data-ex="${esc(e)}">“${esc(e)}”</button>`).join('')}</div>
    </div>`;

  const inputFooter = () => `<button class="btn primary" id="cap-go">${icon('spark')}Interpretar</button>`;

  function stop() {
    listening = false;
    $('#orb')?.classList.remove('live');
    const b = $('#orb-btn');
    if (b) { b.innerHTML = icon('mic'); b.setAttribute('aria-label', 'Empezar a dictar'); }
    try { rec && rec.stop(); } catch { /* ya detenido */ }
  }

  function start() {
    if (!SR) { area().focus(); return; }
    finalText = area().value.trim() ? `${area().value.trim()} ` : '';
    rec = new SR();
    rec.lang = S().speechLang || 'es-MX';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += `${r[0].transcript.trim()}. `;
        else interim += r[0].transcript;
      }
      area().value = (finalText + interim).trim();
      $('#cap-examples') && ($('#cap-examples').innerHTML = '');
    };
    rec.onerror = (e) => {
      stop();
      const msg = e.error === 'not-allowed' || e.error === 'service-not-allowed'
        ? 'Permite el micrófono en Ajustes › Safari, o dicta con el <b>micrófono del teclado</b>.'
        : e.error === 'no-speech' ? 'No te escuché. Toca otra vez para intentarlo.' : 'El dictado se detuvo. Puedes escribir o usar el micrófono del teclado.';
      status(msg);
    };
    rec.onend = () => { if (listening) { stop(); status('Listo. Revisa el texto y toca <b>Interpretar</b>.'); } };
    try {
      rec.start();
      listening = true;
      $('#orb').classList.add('live');
      $('#orb-btn').innerHTML = icon('stop');
      $('#orb-btn').setAttribute('aria-label', 'Detener');
      status('<b>Escuchando…</b> toca para terminar.');
    } catch { status('No se pudo iniciar el dictado. Usa el micrófono del teclado.'); area().focus(); }
  }

  async function interpret() {
    stop();
    const text = area().value.trim();
    if (!text) { status('Dicta o escribe algo primero.'); return; }
    finalText = text;
    const s = S();
    let usedAI = false;
    if (s.useAI && s.apiKey) {
      setBody(`<div class="capture" style="padding:40px 0"><div class="spinner"></div><div class="cap-status">Claude está leyendo tu nota…</div></div>`);
      setFooter('');
      try {
        const { extractWithClaude } = await import('./ai.js');
        parsed = await extractWithClaude(text, s.apiKey);
        usedAI = true;
      } catch (err) {
        console.warn(err);
        toast('No se pudo usar Claude. Usé el intérprete local.');
        parsed = parseNote(text);
      }
    } else parsed = parseNote(text);
    // Toda tarea lleva fecha: si no la dijiste, te la pregunto (y por defecto es hoy).
    for (const p of parsed) if (p.domain !== 'finanzas' && !p.date) { p.askDate = true; p.date = todayIso(); }
    haptic();
    showReview(usedAI);
  }

  function rcard(p, i) {
    const fin = p.domain === 'finanzas';
    const kinds = fin ? ['gasto', 'ingreso', 'porpagar'] : ['task', 'event'];
    return `<div class="rcard d-${p.domain}" data-i="${i}">
      <div class="top"><div class="kind">
        <button class="rchip" data-r="domain">${DOMAIN_LABEL[p.domain]}</button>
        <button class="rchip plain" data-r="kind" aria-label="Cambiar tipo: ${kinds.map((k) => KIND_LABEL[k]).join(', ')}">${KIND_LABEL[p.kind]}</button>
        ${fin ? '' : `<button class="rchip ${p.priority ? '' : 'plain'}" data-r="prio" aria-pressed="${p.priority}">${icon(p.priority ? 'star' : 'star-o')}Prioridad</button>`}
      </div><button class="del" data-r="del" aria-label="Quitar">${icon('x')}</button></div>
      <input class="t" data-f="title" value="${esc(p.title)}" aria-label="Título">
      ${p.askDate ? `<div class="ask"><span class="q">${icon('cal')}${p.kind === 'event' ? '¿Cuándo es?' : '¿Para cuándo lo quieres tener?'}</span>
        <div class="qchips">${quickDates().map(([l, d]) => `<button class="qchip" data-r="qd" data-d="${d}" aria-pressed="${p.date === d}">${l}</button>`).join('')}
        ${window.SpeechRecognition || window.webkitSpeechRecognition ? `<button class="qchip voice" data-r="qvoice">${icon('mic')}Decirlo</button>` : ''}</div></div>` : ''}
      <div class="meta">
        ${fin ? `<input type="number" inputmode="decimal" data-f="amount" value="${p.amount ?? ''}" placeholder="Monto" aria-label="Monto">` : ''}
        <input type="date" data-f="date" value="${p.date || ''}" aria-label="Fecha">
        ${fin ? (p.kind === 'ingreso' ? '' : `<select data-f="category" aria-label="Categoría">${[...CATEGORIES.map((c) => [c.id, c.label]), ['otros', 'Otros']].map(([v, l]) => `<option value="${v}" ${v === p.category ? 'selected' : ''}>${l}</option>`).join('')}</select>`) : `<input type="time" data-f="time" value="${p.time || ''}" aria-label="Hora">`}
      </div>
    </div>`;
  }

  function showReview(usedAI) {
    if (!currentSheet) return;
    const draw = () => {
      setBody(parsed.length ? `
        <div class="ai-badge">${icon('spark')}${usedAI ? 'Interpretado con Claude' : 'Interpretado en tu iPhone'} · revisa y ajusta</div>
        ${parsed.some((p) => p.askDate) ? `<p class="sheet-lead">${parsed.filter((p) => p.askDate).length === 1 ? 'Un pendiente no tiene fecha' : `${parsed.filter((p) => p.askDate).length} pendientes no tienen fecha`}: elige para cuándo lo quieres tener. Si no eliges, queda para hoy.</p>` : ''}
        <div class="review" id="review">${parsed.map(rcard).join('')}</div>`
        : `<div class="card empty">${emptyArt()}<span class="big">No encontré pendientes</span><span>Prueba con frases como <b>“tengo que…”</b>, una fecha o un monto.</span></div>`);
      setFooter(`<button class="btn ghost" id="cap-back">Editar texto</button><button class="btn primary" id="cap-save" ${parsed.length ? '' : 'disabled'}>Guardar ${parsed.length || ''}</button>`);
    };
    draw();
    const el = currentSheet.el;
    el.onclick = (e) => {
      const card = e.target.closest('.rcard');
      const r = e.target.closest('[data-r]');
      if (e.target.closest('#cap-back')) { el.onclick = null; el.oninput = null; mountInput(); return; }
      if (e.target.closest('#cap-save')) {
        for (const p of parsed) if (p.domain !== 'finanzas' && !p.date) p.date = todayIso();
        store.addParsed(parsed);
        const n = parsed.length;
        const [x, y] = center(e.target.closest('#cap-save'));
        haptic();
        burst(x, y, { count: 12, spread: 60 });
        closeSheet();
        toast(`${n} ${n === 1 ? 'elemento guardado' : 'elementos guardados'}`, 2600, null, 'check');
        render();
        return;
      }
      if (!card || !r) return;
      const p = parsed[+card.dataset.i];
      haptic();
      if (r.dataset.r === 'qd') p.date = r.dataset.d;
      if (r.dataset.r === 'qvoice') { askDateByVoice((iso) => { p.date = iso; draw(); }); return; }
      if (r.dataset.r === 'del') {
        card.classList.add('removing');
        setTimeout(() => { parsed.splice(parsed.indexOf(p), 1); draw(); }, 220);
        return;
      }
      if (r.dataset.r === 'prio') p.priority = !p.priority;
      if (r.dataset.r === 'domain') {
        const order = ['trabajo', 'personal', 'finanzas'];
        p.domain = order[(order.indexOf(p.domain) + 1) % 3];
        if (p.domain === 'finanzas') { p.kind = 'gasto'; p.category = guessCategory(p.title, 'gasto'); p.time = null; }
        else if (!['task', 'event'].includes(p.kind)) p.kind = p.time ? 'event' : 'task';
      }
      if (r.dataset.r === 'kind') {
        const kinds = p.domain === 'finanzas' ? ['gasto', 'ingreso', 'porpagar'] : ['task', 'event'];
        p.kind = kinds[(kinds.indexOf(p.kind) + 1) % kinds.length];
        if (p.kind === 'ingreso') p.category = 'ingreso';
        else if (p.domain === 'finanzas' && p.category === 'ingreso') p.category = guessCategory(p.title, p.kind);
        if (p.kind === 'porpagar' && p.reminderMin == null) p.reminderMin = 1440;
      }
      draw();
    };
    el.oninput = (e) => {
      const card = e.target.closest('.rcard');
      const fld = e.target.dataset.f;
      if (!card || !fld) return;
      const p = parsed[+card.dataset.i];
      p[fld] = fld === 'amount' ? (e.target.value === '' ? null : +e.target.value) : (e.target.value || null);
      if (fld === 'date') card.querySelectorAll('[data-r="qd"]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.d === p.date));
      if (fld === 'title') p.title = e.target.value;
    };
  }

  function mountInput() {
    setBody(inputBody());
    setFooter(inputFooter());
    const el = currentSheet.el;
    $('#orb-btn', el).onclick = () => (listening ? (stop(), status('Listo. Revisa el texto y toca <b>Interpretar</b>.')) : start());
    $('#cap-go', el).onclick = interpret;
    area().addEventListener('input', () => { if (area().value.trim()) $('#cap-examples').innerHTML = ''; });
    $('#cap-examples', el).onclick = (e) => {
      const b = e.target.closest('[data-ex]');
      if (b) { area().value = b.dataset.ex; $('#cap-examples').innerHTML = ''; }
    };
  }

  openSheet({ title: 'Nueva nota', body: '', footer: ' ', onClose: () => { listening = false; try { rec && rec.abort(); } catch { /* nada */ } } });
  mountInput();
  if (SR) setTimeout(() => { if (currentSheet && !listening) start(); }, 350);
}

/* ================= calendario (.ics) ================= */

function icsFor(items) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const escI = (s) => String(s || '').replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  const ev = items.filter((i) => i.date).map((i) => {
    const d = i.date.replace(/-/g, '');
    let lines;
    if (i.time) {
      const [h, m] = i.time.split(':').map(Number);
      const end = new Date(2000, 0, 1, h, m + 60);
      lines = [`DTSTART:${d}T${i.time.replace(':', '')}00`, `DTEND:${d}T${String(end.getHours()).padStart(2, '0')}${String(end.getMinutes()).padStart(2, '0')}00`];
    } else {
      const next = isoDate(addDays(parseIso(i.date), 1)).replace(/-/g, '');
      lines = [`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${next}`];
    }
    const rem = i.reminderMin != null ? i.reminderMin : (i.time ? 30 : null);
    const alarm = rem != null ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escI(i.title)}`, i.time ? `TRIGGER:-PT${rem}M` : `TRIGGER:${rem >= 1440 ? `-P${Math.round(rem / 1440)}D` : 'PT9H'}`, 'END:VALARM'] : [];
    return ['BEGIN:VEVENT', `UID:${i.id}@pauta`, `DTSTAMP:${stamp}`, ...lines, `SUMMARY:${escI(i.title)}`, `DESCRIPTION:${escI(`${DOMAIN_LABEL[i.domain] || ''}${i.notes ? ` · ${i.notes}` : ''}`)}`, ...alarm, 'END:VEVENT'].join('\r\n');
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pauta//ES', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n');
}

async function openIcs(items, name = 'pauta') {
  const ics = icsFor(items);
  const file = new File([ics], `${name}.ics`, { type: 'text/calendar' });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && !/iPhone|iPad/.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: 'Pauta' }); return; } catch { /* cancelado */ }
  }
  // En iOS, abrir un .ics muestra la pantalla "Agregar al calendario".
  const a = document.createElement('a');
  a.href = `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
  a.download = `${name}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/* ================= recordatorios ================= */

function checkReminders() {
  const st = store.get();
  const now = Date.now();
  const due = [];
  const at = (date, time, min) => { const [y, m, d] = date.split('-').map(Number); const [h, mi] = (time || '09:00').split(':').map(Number); return new Date(y, m - 1, d, h, mi).getTime() - (time ? min : Math.max(0, min - 0)) * 60000; };
  for (const i of st.items) {
    if (i.done || i.notified || i.reminderMin == null || !i.date) continue;
    const t = at(i.date, i.time, i.reminderMin);
    if (now >= t && now - t < 3 * 86400000) due.push({ id: i.id, title: i.title, body: `${relDay(i.date)}${i.time ? ` · ${fmtTime(i.time)}` : ''}` });
  }
  for (const f of st.fin) {
    if (f.type !== 'porpagar' || f.paid || f.notified || !f.date || f.reminderMin == null) continue;
    const t = at(f.date, null, f.reminderMin);
    if (now >= t && now - t < 5 * 86400000) due.push({ id: f.id, title: `Pagar ${f.concept}`, body: `${f.amount ? money(+f.amount) + ' · ' : ''}vence ${relDay(f.date).toLowerCase()}` });
  }
  for (const r of due) {
    store.markNotified(r.id);
    notify(r.title, r.body);
  }
  // Tareas que llevan más de 2 días vencidas o más de 2 días abiertas.
  const stale = store.takeStale();
  if (stale.length) {
    const late = stale.filter((x) => x.type === 'late');
    const one = stale[0];
    const title = stale.length === 1
      ? (one.type === 'late' ? `“${one.item.title}” venció hace ${one.days} días` : `“${one.item.title}” lleva ${one.days} días sin completarse`)
      : `${stale.length} tareas siguen sin completarse`;
    const body = stale.length === 1
      ? (one.type === 'late' ? 'Complétala o elige una nueva fecha.' : `Vence ${relDay(one.item.date).toLowerCase()}. Un pequeño avance cuenta.`)
      : `${late.length ? `${late.length} ${late.length === 1 ? 'vencida' : 'vencidas'} hace más de 2 días. ` : ''}Ábrelas en Pauta y reprográmalas o complétalas.`;
    notify(title, body);
  }
}

async function notify(title, body) {
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) { await reg.showNotification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: title }); return; }
      new Notification(title, { body });
      return;
    } catch { /* cae al aviso en pantalla */ }
  }
  toast(`${title} · ${body}`, 6000);
}

/* ================= toast ================= */

let toastTimer;
let toastAction = null;
function toast(msg, ms = 2600, action = null, ic = null) {
  const t = $('#toast');
  toastAction = action;
  t.innerHTML = `${ic ? `<span class="tk">${icon(ic)}</span>` : ''}<span class="tm">${esc(msg)}</span>${action ? `<button data-act="toast-action">${esc(action.label)}</button>` : ''}`;
  t.hidden = false;
  t.classList.remove('out');
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.add('out'); setTimeout(() => { if (t.classList.contains('out')) t.hidden = true; }, 220); }, ms);
}

/* ================= confirmación ================= */

function confirmSheet(title, text, label, onYes) {
  openSheet({
    title,
    body: `<p style="margin:0;color:var(--ink-2);font-size:15px">${text}</p>`,
    footer: `<button class="btn ghost" data-act="close-sheet" style="flex:1">Cancelar</button><button class="btn primary" id="confirm-yes" style="background:var(--danger);color:#fff">${esc(label)}</button>`,
    onMount(el) { $('#confirm-yes', el).onclick = () => { closeSheet(); onYes(); }; },
  });
}

/* ================= fechas rápidas ================= */

function quickDates() {
  const t = new Date();
  const out = [['Hoy', todayIso()], ['Mañana', isoDate(addDays(t, 1))]];
  const toFri = ((5 - t.getDay() + 7) % 7) || 7;
  if (toFri > 1) out.push([toFri <= 6 && t.getDay() < 5 ? 'Este viernes' : 'Viernes', isoDate(addDays(t, toFri))]);
  const toMon = ((1 - t.getDay() + 7) % 7) || 7;
  out.push(['Próx. semana', isoDate(addDays(t, toMon))]);
  const seen = new Set();
  return out.filter(([, d]) => (seen.has(d) ? false : seen.add(d)));
}

// Escucha una sola frase y la convierte en fecha ("el jueves", "en 3 días").
function askDateByVoice(cb) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('Elige la fecha en el calendario'); return; }
  const r = new SR();
  r.lang = S().speechLang || 'es-MX';
  r.interimResults = false;
  r.maxAlternatives = 1;
  toast('Escuchando… di la fecha', 4000);
  haptic();
  r.onresult = (e) => {
    const txt = e.results[0][0].transcript;
    const { date } = parseDate(fold(digitize(txt)), new Date());
    if (date) { const iso = isoDate(date); cb(iso); toast(`Entendí: ${relDay(iso).toLowerCase()} (${parseIso(iso).getDate()} ${MO_SHORT[parseIso(iso).getMonth()]})`); }
    else toast(`No entendí una fecha en “${txt}”`);
  };
  r.onerror = () => toast('No te escuché. Elige la fecha con los botones.');
  try { r.start(); } catch { toast('No se pudo usar el micrófono'); }
}

/* ================= celebraciones ================= */

function celebrate(anchor, res) {
  if (!res || !anchor) return;
  const [x, y] = center(anchor);
  const c = getComputedStyle(anchor).getPropertyValue('--c').trim();
  if (res.done) {
    haptic(Boolean(res.goal || res.levelUp));
    if (res.pts) {
      burst(x, y, { count: res.goal ? 26 : 16, colors: c ? [c, c, getComputedStyle(document.documentElement).getPropertyValue('--money').trim()] : undefined });
      floatText(x, y - 14, `+${res.pts}`);
    }
    let delay = 500;
    if (res.goal) { setTimeout(() => { rain(); toast(`Meta del día cumplida · +${GOAL_BONUS}`, 3200, null, 'target'); }, delay); delay += 1400; }
    (res.badges || []).forEach((b) => { setTimeout(() => { burst(innerWidth / 2, innerHeight - 140, { count: 22, spread: 70 }); toast(`Insignia nueva: ${b.name} · +25`, 3600, null, b.icon); }, delay); delay += 1800; });
    if (res.levelUp) setTimeout(() => levelUpSheet(res.levelUp), delay);
  } else {
    haptic();
    if (res.pts) floatText(x, y - 14, `${res.pts}`, getComputedStyle(document.documentElement).getPropertyValue('--ink-3').trim());
  }
}

function completeWithUndo(id, anchor) {
  const it = store.get().items.find((x) => x.id === id);
  const res = store.toggleDone(id);
  celebrate(anchor, res);
  if (res && res.done && it.kind === 'task') {
    toast(`${it.title} · +${res.pts}`, 3400, { label: 'Deshacer', fn: () => { const r = store.toggleDone(id); haptic(); toast(r && r.pts ? `Se descontaron ${-r.pts} puntos` : 'Reabierta'); render(); } }, 'check');
  }
  return res;
}

/* ================= hojas de progreso ================= */

function medal(level, progress, size = 132) {
  const R = 52, C = 2 * Math.PI * R;
  const rays = [...Array(12)].map((_, i) => `<line x1="70" y1="6" x2="70" y2="16" transform="rotate(${i * 30} 70 70)"/>`).join('');
  return `<svg class="medal" viewBox="0 0 140 140" width="${size}" height="${size}" aria-hidden="true">
    <g class="rays">${rays}</g>
    <circle cx="70" cy="70" r="${R}" class="m-trk"/>
    <circle cx="70" cy="70" r="${R}" class="m-arc" style="stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C * (1 - progress)).toFixed(1)};--c0:${C.toFixed(1)}" transform="rotate(-90 70 70)"/>
    <circle cx="70" cy="70" r="40" class="m-core"/>
    <text x="70" y="84" text-anchor="middle" class="m-num">${level}</text>
  </svg>`;
}

function progressSheet() {
  const g = store.game();
  const lv = g.level, st = g.streak;
  const tasks = g.log.filter((e) => e.kind === 'task');
  const punctual = tasks.length ? Math.round((tasks.filter((e) => e.punctual).length / tasks.length) * 100) : 0;
  const days = [...Array(7)].map((_, i) => isoDate(addDays(new Date(), i - 6)));
  const counts = days.map((d) => tasks.filter((e) => e.d === d).length);
  const max = Math.max(g.dailyGoal, ...counts, 1);
  const W = 308, H = 132, base = 104, top = 14, bw = 26;
  const gx = (i) => 14 + i * ((W - 28 - bw) / 6);
  const gy = (v) => base - (v / max) * (base - top);
  const bars = counts.map((v, i) => {
    const met = v >= g.dailyGoal;
    const h = Math.max(v ? 4 : 2, base - gy(v));
    const d = parseIso(days[i]);
    return `<rect class="bar ${met ? 'met' : ''} ${v ? '' : 'zero'}" x="${gx(i)}" y="${base - h}" width="${bw}" height="${h}" rx="7" style="animation-delay:${i * 50}ms"/>
      ${v ? `<text class="bv" x="${gx(i) + bw / 2}" y="${base - h - 5}" text-anchor="middle">${v}</text>` : ''}
      <text class="bl ${days[i] === todayIso() ? 'today' : ''}" x="${gx(i) + bw / 2}" y="${H - 8}" text-anchor="middle">${WD_SHORT[d.getDay()].slice(0, 2)}</text>`;
  }).join('');
  const goalY = gy(g.dailyGoal);
  const badgeHtml = BADGES.map((b, i) => {
    const got = g.badges[b.id];
    const hue = ['var(--work)', 'var(--personal)', 'var(--money)', 'var(--ok)'][i % 4];
    return `<div class="badge ${got ? 'got' : ''}" style="--b:${hue}">
      <svg viewBox="0 0 48 48" aria-hidden="true"><path class="b-shape" d="M24 3l17 9.8v19.6L24 42 7 32.4V12.8z"/><use href="#i-${b.icon}" x="13" y="12.5" width="22" height="22"/></svg>
      <span class="b-name">${esc(b.name)}</span><span class="b-desc">${got ? `Obtenida el ${parseIso(got).getDate()} ${MO_SHORT[parseIso(got).getMonth()]}` : esc(b.desc)}</span></div>`;
  }).join('');
  openSheet({
    title: 'Tu progreso',
    body: `
      <div class="lv-hero">
        ${medal(lv.level, lv.progress)}
        <div class="lv-txt"><span class="eyebrow">Nivel ${lv.level}</span><span class="lv-name">${lv.name}</span>
          <span class="lv-pts"><b data-count="${g.points}">${g.points.toLocaleString()}</b> puntos</span>
          <span class="lv-next">${lv.toNext} para ${LEVEL_NAMES[Math.min(lv.level, LEVEL_NAMES.length - 1)]}</span></div>
      </div>
      <div class="stats">
        <div><span class="sv ${st.doneToday ? 'lit' : ''}">${icon('flame')}${st.streak}</span><span class="sk">Racha actual</span></div>
        <div><span class="sv">${st.best}</span><span class="sk">Mejor racha</span></div>
        <div><span class="sv">${tasks.length}</span><span class="sk">Completadas</span></div>
        <div><span class="sv">${punctual}%</span><span class="sk">A tiempo</span></div>
      </div>
      ${st.atRisk ? `<div class="notice alert"><p><b>Tu racha de ${st.streak} ${st.streak === 1 ? 'día' : 'días'} está en riesgo.</b> Completa una tarea hoy para mantenerla.</p></div>` : ''}
      <section>
        <div class="section-head"><h2>Últimos 7 días</h2><span class="count">meta: ${g.dailyGoal} al día</span></div>
        <div class="card chart-card">
          <svg class="week-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tareas completadas por día">
            <line class="goal-line" x1="8" x2="${W - 8}" y1="${goalY}" y2="${goalY}"/>
            <text class="goal-lbl" x="${W - 8}" y="${goalY - 5}" text-anchor="end">meta</text>
            ${bars}
          </svg>
        </div>
      </section>
      <section>
        <div class="section-head"><h2>Meta diaria</h2></div>
        <div class="card goal-step">
          <span>Tareas por día</span>
          <span class="stepper"><button data-goal="-1" aria-label="Menos">−</button><b>${g.dailyGoal}</b><button data-goal="1" aria-label="Más">${icon('plus')}</button></span>
        </div>
      </section>
      <section>
        <div class="section-head"><h2>Insignias</h2><span class="count">${Object.keys(g.badges).length} de ${BADGES.length}</span></div>
        <div class="badges">${badgeHtml}</div>
      </section>
      <section>
        <div class="section-head"><h2>Cómo sumas puntos</h2></div>
        <div class="card rules">
          <div><span>Completar una tarea</span><b>+10</b></div>
          <div><span>Si es prioritaria</span><b>+5</b></div>
          <div><span>Antes de su fecha · en su fecha</span><b>+5 · +3</b></div>
          <div><span>Después de su fecha</span><b class="neg">−5</b></div>
          <div><span>Racha de 3 días · de 7 días</span><b>+2 · +5</b></div>
          <div><span>Cumplir la meta del día</span><b>+${GOAL_BONUS}</b></div>
          <div><span>Pagar una cuenta a tiempo</span><b>+8</b></div>
          <div><span>Desbloquear una insignia</span><b>+25</b></div>
        </div>
      </section>`,
    onMount(el) {
      el.querySelectorAll('[data-count]').forEach((n) => countUp(n, +n.dataset.count));
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-goal]');
        if (!b) return;
        store.setDailyGoal(store.game().dailyGoal + +b.dataset.goal);
        haptic();
        $('.stepper b', el).textContent = store.game().dailyGoal;
        render();
      });
    },
  });
}

function levelUpSheet(level) {
  rain(60);
  haptic(true);
  const name = LEVEL_NAMES[Math.min(level - 1, LEVEL_NAMES.length - 1)];
  openSheet({
    title: 'Nivel nuevo',
    body: `<div class="levelup">${medal(level, 1, 168)}<span class="eyebrow">Subiste al nivel ${level}</span><span class="lu-name">${name}</span>
      <p>Llevas ${store.game().points.toLocaleString()} puntos. El siguiente nivel está a ${levelNeed(level + 1) - store.game().points} puntos.</p></div>`,
    footer: `<button class="btn primary" data-act="close-sheet">Seguir</button>`,
  });
}

function staleSheet() {
  const today = todayIso();
  const list = store.get().items.filter((i) => i.kind === 'task' && !i.done && i.date && i.date < today).sort((a, b) => a.date.localeCompare(b.date));
  const row = (it) => `<div class="row stale-row d-${it.domain}" data-id="${it.id}">
      <span class="body"><span class="t"><span class="tt">${esc(it.title)}</span></span><span class="m"><span class="due late">${dueLabel(it).text}</span></span></span>
      <span class="trail qa"><button class="qbtn" data-q="0">Hoy</button><button class="qbtn" data-q="1">Mañana</button>${checkBtn(it)}</span></div>`;
  openSheet({
    title: 'Reprogramar vencidas',
    body: list.length ? `<p class="sheet-lead">Elige cuándo harás cada una. Completarlas todavía suma puntos.</p><div class="card rows">${list.map(row).join('')}</div>`
      : `<div class="empty"><span class="big">Todo al día</span></div>`,
    footer: list.length ? `<button class="btn ghost" data-qall="0" style="flex:1">Todas para hoy</button><button class="btn primary" data-act="close-sheet">Listo</button>` : `<button class="btn primary" data-act="close-sheet">Listo</button>`,
    onMount(el) {
      el.addEventListener('click', (e) => {
        const q = e.target.closest('[data-q]');
        const all = e.target.closest('[data-qall]');
        if (!q && !all) return;
        const rows = all ? [...el.querySelectorAll('.stale-row:not(.gone)')] : [q.closest('.stale-row')];
        for (const r of rows) {
          store.setDate(r.dataset.id, isoDate(addDays(new Date(), +((q || all).dataset.q || (q || all).dataset.qall))));
          r.classList.add('gone');
        }
        haptic();
        toast(rows.length > 1 ? `${rows.length} tareas reprogramadas` : `Reprogramada para ${(q || all).dataset.q === '1' ? 'mañana' : 'hoy'}`);
        render();
        if (!el.querySelector('.stale-row:not(.gone):not(:has(.check.on))')) setTimeout(closeSheet, 450);
      });
    },
  });
}

/* ================= gestos ================= */

// Deslizar una tarea: a la derecha la completa, a la izquierda la pasa a mañana.
let sw = null;
let suppressClickUntil = 0;
document.addEventListener('pointerdown', (e) => {
  const row = e.target.closest('.swipe:not(.locked) > .row');
  if (!row || e.target.closest('button') || e.button > 0) return;
  sw = { row, wrap: row.parentElement, x0: e.clientX, y0: e.clientY, dx: 0, active: false, armed: false, pid: e.pointerId };
});
document.addEventListener('pointermove', (e) => {
  if (!sw || e.pointerId !== sw.pid) return;
  const dx = e.clientX - sw.x0, dy = e.clientY - sw.y0;
  if (!sw.active) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; }
    if (Math.abs(dx) < 10) return;
    sw.active = true;
    sw.wrap.classList.add('dragging');
    try { sw.row.setPointerCapture(e.pointerId); } catch { /* nada */ }
  }
  const lim = 140;
  const r = Math.abs(dx) <= lim ? dx : Math.sign(dx) * (lim + (Math.abs(dx) - lim) * 0.25);
  sw.dx = dx;
  sw.row.style.transform = `translateX(${r}px)`;
  sw.wrap.dataset.dir = dx > 0 ? 'right' : 'left';
  const armed = Math.abs(dx) > 84;
  if (armed !== sw.armed) { sw.armed = armed; sw.wrap.classList.toggle('armed', armed); if (armed) haptic(); }
}, { passive: true });
function endSwipe() {
  if (!sw) return;
  const s0 = sw;
  sw = null;
  if (!s0.active) return;
  suppressClickUntil = Date.now() + 400;
  s0.wrap.classList.remove('dragging');
  const id = s0.wrap.dataset.id;
  if (s0.armed) {
    const right = s0.dx > 0;
    s0.row.style.transition = 'transform .26s cubic-bezier(.2,.8,.3,1)';
    s0.row.style.transform = `translateX(${right ? 110 : -110}%)`;
    if (right) completeWithUndo(id, s0.wrap.querySelector('.u-done'));
    else {
      const prev = store.get().items.find((x) => x.id === id)?.date;
      store.postpone(id, 1);
      const nd = store.get().items.find((x) => x.id === id)?.date;
      haptic();
      toast(`Pasada a ${relDay(nd).toLowerCase()}`, 3200, { label: 'Deshacer', fn: () => { store.setDate(id, prev); render(); } }, 'later');
    }
    s0.wrap.style.height = `${s0.wrap.offsetHeight}px`;
    requestAnimationFrame(() => s0.wrap.classList.add('collapse'));
    setTimeout(render, 460);
  } else {
    s0.row.style.transition = 'transform .4s cubic-bezier(.3,1.5,.5,1)';
    s0.row.style.transform = '';
    s0.wrap.classList.remove('armed');
    setTimeout(() => { s0.row.style.transition = ''; }, 420);
  }
}
document.addEventListener('pointerup', endSwipe);
document.addEventListener('pointercancel', endSwipe);

// Arrastrar una hoja hacia abajo para cerrarla.
function enableSheetDrag(el) {
  let y0 = null, dy = 0, t0 = 0;
  const scrim = $('.scrim');
  const down = (e) => {
    if (e.target.closest('button, input, select, textarea')) return;
    y0 = e.clientY; dy = 0; t0 = performance.now();
    el.style.transition = 'none';
    try { el.setPointerCapture(e.pointerId); } catch { /* nada */ }
  };
  const move = (e) => {
    if (y0 == null) return;
    dy = Math.max(0, e.clientY - y0);
    el.style.transform = `translateY(${dy}px)`;
    if (scrim) scrim.style.opacity = String(Math.max(0.2, 1 - dy / 400));
  };
  const up = () => {
    if (y0 == null) return;
    y0 = null;
    const v = dy / Math.max(1, performance.now() - t0);
    el.style.transition = 'transform .32s cubic-bezier(.2,.9,.25,1)';
    if (dy > 120 || v > 0.6) { el.style.transform = 'translateY(105%)'; setTimeout(() => closeSheet(true), 260); }
    else { el.style.transform = ''; if (scrim) scrim.style.opacity = ''; }
  };
  [$('.grab', el), $('header', el)].forEach((h) => h && h.addEventListener('pointerdown', down));
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

/* ================= eventos ================= */

const TABS = ['agenda', 'pendientes', 'finanzas', 'ajustes'];
function go(tab) {
  if (tab === ui.tab) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  const dir = TABS.indexOf(tab) > TABS.indexOf(ui.tab) ? 'fwd' : 'back';
  ui.tab = tab;
  if (location.hash !== `#${tab}`) history.replaceState(null, '', `#${tab}`);
  haptic();
  const swap = () => { render(); window.scrollTo({ top: 0 }); };
  if (document.startViewTransition && !reduced()) {
    document.documentElement.dataset.dir = dir;
    inTransition = true;
    const vt = document.startViewTransition(swap);
    vt.finished.finally(() => { inTransition = false; });
  } else swap();
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act], .tab, #mic-btn');
  if (!t) return;
  if (Date.now() < suppressClickUntil && t.closest('.swipe')) return;
  if (t.classList.contains('tab')) return go(t.dataset.tab);
  if (t.id === 'mic-btn') { haptic(); return captureSheet(); }
  const { act, id } = t.dataset;
  switch (act) {
    case 'tab': return go(t.dataset.tab);
    case 'sel-day': ui.sel = t.dataset.d; return render();
    case 'week': ui.sel = isoDate(addDays(parseIso(ui.sel), +t.dataset.n)); return render();
    case 'go-overdue': ui.pendDomain = 'todo'; ui.pendFilter = 'all'; return go('pendientes');
    case 'new-item': return itemSheet(null, { date: t.dataset.d || (ui.tab === 'agenda' ? ui.sel : null), domain: t.dataset.domain || 'personal' });
    case 'edit-item': return itemSheet(id);
    case 'toggle-done': {
      e.stopPropagation();
      const wasDone = t.classList.contains('on');
      t.classList.toggle('on', !wasDone);
      const row = t.closest('.row, .ev');
      if (row) row.classList.toggle('done', !wasDone);
      if (wasDone) { const r = store.toggleDone(id); celebrate(t, r); setTimeout(render, 260); return; }
      completeWithUndo(id, t);
      setTimeout(render, 760);
      return;
    }
    case 'toast-action': { const a = toastAction; toastAction = null; $('#toast').hidden = true; if (a) a.fn(); return; }
    case 'progress': haptic(); return progressSheet();
    case 'stale-sheet': return staleSheet();
    case 'toggle-prio': {
      e.stopPropagation();
      store.togglePriority(id);
      haptic();
      t.classList.add('bump');
      setTimeout(render, 220);
      return;
    }
    case 'pend-domain': ui.pendDomain = t.dataset.d; return render();
    case 'pend-filter': ui.pendFilter = t.dataset.f; return render();
    case 'month': ui.finMonth = new Date(ui.finMonth.getFullYear(), ui.finMonth.getMonth() + +t.dataset.n, 1); return render();
    case 'new-fin': return finSheet(null, { type: t.dataset.type });
    case 'edit-fin': return finSheet(id);
    case 'pay': {
      e.stopPropagation();
      const f = store.get().fin.find((x) => x.id === id);
      const r = store.payDue(id);
      const [x, y] = center(t);
      haptic();
      burst(x, y, { count: 14, colors: [getComputedStyle(document.documentElement).getPropertyValue('--money').trim(), getComputedStyle(document.documentElement).getPropertyValue('--ok').trim()] });
      if (r) floatText(x, y - 14, `+${r.pts}`);
      t.textContent = 'Pagado';
      t.classList.add('paid');
      (r?.badges || []).forEach((b, i) => setTimeout(() => toast(`Insignia nueva: ${b.name} · +25`, 3600, null, b.icon), 1200 + i * 1800));
      setTimeout(render, 650);
      return toast(`${f.concept} pagado${r?.punctual ? ' a tiempo' : ''}${f.recurring ? '. Programé el del próximo mes.' : ''}`, 3200, { label: 'Deshacer', fn: () => { store.unpay(id); render(); } }, 'wallet');
    }
    case 'clear-demo': store.clearDemo(); toast('Ejemplos borrados'); return render();
    case 'close-sheet': return closeSheet();
    case 'save-item': {
      const el = currentSheet.el;
      const it = readItemForm(el);
      if (!it.title) { $('#f-title', el).focus(); return toast('Escribe un título'); }
      store.upsertItem(it);
      closeSheet(); render();
      return toast('Guardado');
    }
    case 'del-item': store.removeItem(id); closeSheet(); render(); return toast('Eliminado');
    case 'ics-item': {
      const it = readItemForm(currentSheet.el);
      if (!it.date) return toast('Ponle una fecha para enviarlo al Calendario');
      return openIcs([{ ...it, title: it.title || 'Pendiente' }], 'pauta-evento');
    }
    case 'save-fin': {
      const el = currentSheet.el;
      const f = el._fin;
      const raw = $('#m-amount', el).value.replace(/[^\d.,]/g, '');
      const amount = raw ? +(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw) ? raw.replace(/,/g, '') : raw.replace(',', '.')) : null;
      if (f.type !== 'porpagar' && !amount) { $('#m-amount', el).focus(); return toast('Escribe el monto'); }
      const concept = $('#m-concept', el).value.trim() || KIND_LABEL[f.type];
      const paidEl = $('#m-paid', el);
      const entry = {
        ...f, amount, concept, date: $('#m-date', el).value || (f.type === 'porpagar' ? null : todayIso()),
        category: f.type === 'ingreso' ? 'ingreso' : $('#m-cat', el).value,
        recurring: f.type === 'porpagar' && $('#m-rec', el).checked ? 'mensual' : null,
        reminderMin: f.type === 'porpagar' ? (f.reminderMin ?? 1440) : null, notified: false,
      };
      const wasPaid = f.paid;
      store.upsertFin(entry);
      if (paidEl) { if (paidEl.checked && !wasPaid) store.payDue(f.id); else if (!paidEl.checked && wasPaid) store.unpay(f.id); }
      closeSheet(); render();
      return toast('Guardado');
    }
    case 'del-fin': store.removeFin(id); closeSheet(); render(); return toast('Eliminado');
    case 'notif':
      if (!('Notification' in window)) return toast('Instala Pauta en tu pantalla de inicio para activar avisos');
      return Notification.requestPermission().then((p) => { render(); toast(p === 'granted' ? 'Avisos activados' : 'No se activaron los avisos'); });
    case 'ics-all': {
      const up = store.get().items.filter((i) => !i.done && i.date && i.date >= todayIso());
      if (!up.length) return toast('No hay eventos próximos con fecha');
      return openIcs(up, 'pauta-proximos');
    }
    case 'export': {
      const blob = new Blob([store.exportJSON()], { type: 'application/json' });
      const file = new File([blob], `pauta-respaldo-${todayIso()}.json`, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], title: 'Respaldo de Pauta' }).catch(() => {});
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
      return;
    }
    case 'theme-toggle': {
      const next = document.documentElement.dataset.eff === 'dark' ? 'light' : 'dark';
      switchTheme(next, center(t));
      if (ui.tab === 'ajustes') setTimeout(render, 760);
      return;
    }
    case 'theme-set': {
      const seg = t.closest('.seg-theme');
      seg.style.setProperty('--i', THEMES.findIndex(([v]) => v === t.dataset.v));
      seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
      switchTheme(t.dataset.v, center(t));
      setTimeout(render, 760);
      return;
    }
    case 'reset-game':
      return confirmSheet('Reiniciar puntos', 'Tus puntos, nivel, racha e insignias vuelven a cero. Tus tareas no cambian.', 'Reiniciar', () => { store.resetGame(); render(); toast('Puntos reiniciados'); });
    case 'reset':
      return confirmSheet('Borrar todo', 'Se eliminarán todos tus pendientes, eventos y movimientos de este iPhone. Tus ajustes se conservan. Esta acción no se puede deshacer.', 'Borrar todo', () => { store.reset(); render(); toast('Todo borrado'); });
    default:
  }
});

// Enter / espacio en filas con role="button"
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"][data-act]')) { e.preventDefault(); e.target.click(); }
  if (e.key === 'Escape') closeSheet();
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'pick-date' && t.value) { ui.sel = t.value; render(); return; }
  if (t.dataset.set) {
    const v = t.type === 'checkbox' ? t.checked : t.value.trim();
    const patch = { [t.dataset.set]: v };
    if (t.dataset.set === 'speechLang') patch.locale = v;
    store.setSettings(patch);
    if (t.dataset.set === 'useAI' && v && !S().apiKey) toast('Pega tu clave de API para activarlo');
    else toast('Ajuste guardado', 1400);
    return;
  }
  if (t.id === 'import-file' && t.files[0]) {
    t.files[0].text().then((txt) => { store.importJSON(txt); render(); toast('Respaldo importado'); }).catch((err) => toast(err.message || 'No se pudo leer el archivo'));
  }
});

window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (['agenda', 'pendientes', 'finanzas', 'ajustes'].includes(h) && h !== ui.tab) go(h); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (ui.tab === 'agenda' && !currentSheet) render(); checkReminders(); } });

/* ================= arranque ================= */

store.seedIfNeeded();
paintTheme(S().theme || 'auto');
// la pantalla de bienvenida se retira sola
setTimeout(() => document.getElementById('splash')?.remove(), 1800);
const h = location.hash.slice(1);
if (['agenda', 'pendientes', 'finanzas', 'ajustes'].includes(h)) ui.tab = h;
render();
checkReminders();
setInterval(checkReminders, 30000);
// refresca la línea de "ahora" cada minuto
setInterval(() => { if (ui.tab === 'agenda' && !currentSheet && document.activeElement?.tagName !== 'INPUT') render(); }, 60000);

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // Si llega una versión nueva, recarga una vez para usarla.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded && !currentSheet) { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch(() => { /* sin modo sin conexión */ });
}
