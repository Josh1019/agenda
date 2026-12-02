// Pauta — interfaz.
import { parseNote, isoDate, CATEGORY_LABEL, CATEGORIES, guessCategory } from './parser.js';
import { store, newId } from './store.js';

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
function render() {
  const view = $('#view');
  const fn = { agenda: viewAgenda, pendientes: viewPendientes, finanzas: viewFinanzas, ajustes: viewAjustes }[ui.tab] || viewAgenda;
  view.classList.toggle('animate', lastRendered !== ui.tab);
  lastRendered = ui.tab;
  view.innerHTML = fn();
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
        <label class="icon-btn" aria-label="Elegir fecha" style="position:relative">${icon('cal')}<input type="date" id="pick-date" value="${ui.sel}" style="position:absolute;inset:0;opacity:0;width:100%;height:100%" aria-label="Elegir fecha"></label>
        <button class="icon-btn" data-act="new-item" data-d="${ui.sel}" aria-label="Agregar">${icon('plus')}</button>
      </div>
    </header>

    <div class="week">
      <button class="nav" data-act="week" data-n="-7" aria-label="Semana anterior">${icon('left')}</button>
      <div class="days">${weekHtml}</div>
      <button class="nav" data-act="week" data-n="7" aria-label="Semana siguiente">${icon('right')}</button>
    </div>

    ${store.hasDemo() ? `<div class="notice"><p><b>Datos de ejemplo.</b> Así se ve Pauta con algunos pendientes. Bórralos cuando empieces con los tuyos.</p><button class="act" data-act="clear-demo">Borrar</button></div>` : ''}

    <div class="glance">
      <button class="g" data-act="tab" data-tab="pendientes"><span class="k"><i style="background:var(--work)"></i>Pendientes</span><span class="v">${openTasks}</span></button>
      <div class="g"><span class="k"><i style="background:var(--personal)"></i>Eventos</span><span class="v">${timed.length + untimed.filter((i) => i.kind === 'event').length}</span></div>
      <button class="g" data-act="tab" data-tab="finanzas"><span class="k"><i style="background:var(--money)"></i>Gastado</span><span class="v num">${esc(money(spentDay, { round: true }))}</span></button>
    </div>

    ${isToday && overdue.length ? `<div class="notice alert"><p><b>${overdue.length} ${overdue.length === 1 ? 'pendiente vencido' : 'pendientes vencidos'}.</b> ${esc(overdue.slice(0, 2).map((o) => o.title).join(', '))}${overdue.length > 2 ? '…' : ''}</p><button class="act" data-act="go-overdue">Ver</button></div>` : ''}

    ${timed.length ? `<section><div class="section-head"><h2>Con hora</h2><span class="count">${timed.length}</span></div><div class="timeline">${timeline}</div></section>` : ''}

    ${untimed.length ? `<section><div class="section-head"><h2>Durante el día</h2><span class="count">${untimed.filter((i) => !i.done).length} abiertos</span></div><div class="card rows">${untimed.map(taskRow).join('')}</div></section>` : ''}

    ${dues.length ? `<section><div class="section-head"><h2>Pagos que vencen</h2><span class="count">${esc(money(dues.reduce((a, f) => a + (+f.amount || 0), 0)))}</span></div><div class="card rows">${dues.map(dueRow).join('')}</div></section>` : ''}

    ${nothing ? `<div class="card empty"><span class="big">Día despejado</span><span>Toca el micrófono y di algo como <b>“reunión con mamá a las 5”</b>, o agrega un pendiente con +.</span></div>` : ''}
  `;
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
  return `<button class="check d-${it.domain} ${it.done ? 'on' : ''}" data-act="toggle-done" data-id="${it.id}" aria-label="${it.done ? 'Marcar como pendiente' : 'Marcar como hecho'}">${icon('check')}</button>`;
}

function taskRow(it, opts = {}) {
  const meta = [];
  if (opts.showDomain) meta.push(`<span class="tag d-${it.domain}"><i></i>${DOMAIN_LABEL[it.domain]}</span>`);
  if (opts.showDate && it.date) {
    const late = !it.done && it.date < todayIso();
    meta.push(`<span class="${late ? 'late' : ''}">${icon('cal')}${relDay(it.date)}${it.time ? ` · ${fmtTime(it.time)}` : ''}</span>`);
  } else if (it.time) meta.push(`<span>${icon('clock')}${fmtTime(it.time)}</span>`);
  if (it.kind === 'event') meta.push('<span>Evento</span>');
  if (it.reminderMin != null) meta.push(`<span>${icon('bell')}${esc(reminderLabel(it.reminderMin))}</span>`);
  if (it.notes) meta.push(`<span>Nota</span>`);
  return `<div class="row d-${it.domain} ${it.done ? 'done' : ''}" role="button" tabindex="0" data-act="edit-item" data-id="${it.id}">
    ${checkBtn(it)}
    <span class="body"><span class="t">${esc(it.title)}</span>${meta.length ? `<span class="m">${meta.join('')}</span>` : ''}</span>
    <span class="trail"><button class="star ${it.priority ? 'on' : ''}" data-act="toggle-prio" data-id="${it.id}" aria-label="${it.priority ? 'Quitar prioridad' : 'Marcar como prioritario'}">${icon(it.priority ? 'star' : 'star-o')}</button></span>
  </div>`;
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
  if (ui.pendFilter === 'nodate') list = list.filter((t) => !t.date);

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
    ['Sin fecha', pending.filter((t) => !t.date)],
  ];
  const done = list.filter((t) => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const showDomain = ui.pendDomain === 'todo';
  const prioCount = tasks.filter((t) => !t.done && t.priority && (ui.pendDomain === 'todo' || t.domain === ui.pendDomain)).length;

  const body = groups.filter(([, l]) => l.length).map(([label, l, alert]) => `
    <section>
      <div class="section-head"><h2 ${alert ? 'style="color:var(--danger)"' : ''}>${label}</h2><span class="count">${l.length}</span></div>
      <div class="card rows">${l.map((t) => taskRow(t, { showDomain, showDate: label !== 'Hoy' })).join('')}</div>
    </section>`).join('');

  return `
    <header class="masthead">
      <div><div class="eyebrow">${open('todo')} abiertos · ${prioCount} prioritarios</div><h1 class="title-xl">Pendientes</h1></div>
      <button class="icon-btn" data-act="new-item" data-domain="${ui.pendDomain === 'todo' ? 'personal' : ui.pendDomain}" aria-label="Agregar pendiente">${icon('plus')}</button>
    </header>
    <div class="seg" role="group" aria-label="Agenda">
      ${['trabajo', 'personal', 'todo'].map((d) => `<button data-act="pend-domain" data-d="${d}" aria-pressed="${ui.pendDomain === d}">${d === 'todo' ? 'Todo' : DOMAIN_LABEL[d]} <span class="n">${open(d)}</span></button>`).join('')}
    </div>
    <div class="chips" role="group" aria-label="Filtro">
      ${[['all', 'Todos', ''], ['prio', 'Prioritarios', 'star'], ['rem', 'Con recordatorio', 'bell'], ['nodate', 'Sin fecha', '']].map(([k, l, ic]) => `<button class="chip" data-act="pend-filter" data-f="${k}" aria-pressed="${ui.pendFilter === k}">${ic ? icon(ic) : ''}${l}</button>`).join('')}
    </div>
    ${body || `<div class="card empty"><span class="big">Nada pendiente</span><span>${ui.pendFilter === 'all' ? `Dicta algo como <b>“tengo que mandar el reporte al cliente el viernes”</b>.` : 'Ningún pendiente coincide con este filtro.'}</span></div>`}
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
        <div class="big ${bal < 0 ? 'neg' : ''}"><span class="cur">${bal < 0 ? '−' : ''}${esc(sym)}</span>${esc(balNum)}</div>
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
        : `<div class="card empty"><span class="big">Sin movimientos</span><span>Di <b>“me gasté 350 en gasolina”</b> o <b>“me pagaron la quincena, 12 mil”</b>.</span></div>`}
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

function viewAjustes() {
  const s = S();
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  const sr = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  return `
    <header class="masthead"><div><div class="eyebrow">Pauta</div><h1 class="title-xl">Ajustes</h1></div></header>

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
        <button class="list-btn" data-act="ics-all">Enviar próximos eventos al Calendario${icon('share')}</button>
        <div class="field"><div class="hint">Pauta te avisa cuando la abres o la tienes en pantalla. Para alarmas aunque la app esté cerrada, abre un pendiente y toca <b>Calendario</b>: se agrega a la app Calendario de iPhone con su alarma.</div></div>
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
  const segBtn = (name, val, label) => `<button type="button" data-seg="${name}" data-v="${val}" aria-pressed="${it[name] === val}">${label}</button>`;
  openSheet({
    title: existing ? 'Editar' : 'Nuevo pendiente',
    body: `
      <input class="title-input" id="f-title" value="${esc(it.title)}" placeholder="¿Qué hay que hacer?" autocomplete="off">
      <div class="seg">${segBtn('domain', 'trabajo', 'Trabajo')}${segBtn('domain', 'personal', 'Personal')}</div>
      <div class="seg">${segBtn('kind', 'task', 'Tarea')}${segBtn('kind', 'event', 'Evento')}</div>
      <div class="grid2">
        <div><label class="lbl-sm" for="f-date">Fecha</label><input class="input" type="date" id="f-date" value="${it.date || ''}"></div>
        <div><label class="lbl-sm" for="f-time">Hora</label><input class="input" type="time" id="f-time" value="${it.time || ''}"></div>
      </div>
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
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-seg]');
        if (!b) return;
        it[b.dataset.seg] = b.dataset.v;
        el.querySelectorAll(`[data-seg="${b.dataset.seg}"]`).forEach((x) => x.setAttribute('aria-pressed', x === b));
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
    date: $('#f-date', el).value || null,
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
        <div class="review" id="review">${parsed.map(rcard).join('')}</div>`
        : `<div class="card empty"><span class="big">No encontré pendientes</span><span>Prueba con frases como <b>“tengo que…”</b>, una fecha o un monto.</span></div>`);
      setFooter(`<button class="btn ghost" id="cap-back">Editar texto</button><button class="btn primary" id="cap-save" ${parsed.length ? '' : 'disabled'}>Guardar ${parsed.length || ''}</button>`);
    };
    draw();
    const el = currentSheet.el;
    el.onclick = (e) => {
      const card = e.target.closest('.rcard');
      const r = e.target.closest('[data-r]');
      if (e.target.closest('#cap-back')) { el.onclick = null; el.oninput = null; mountInput(); return; }
      if (e.target.closest('#cap-save')) {
        store.addParsed(parsed);
        const n = parsed.length;
        closeSheet();
        toast(`${n} ${n === 1 ? 'elemento guardado' : 'elementos guardados'}`);
        render();
        return;
      }
      if (!card || !r) return;
      const p = parsed[+card.dataset.i];
      if (r.dataset.r === 'del') parsed.splice(+card.dataset.i, 1);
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
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>`;
  t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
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

/* ================= eventos ================= */

function go(tab) {
  ui.tab = tab;
  if (location.hash !== `#${tab}`) history.replaceState(null, '', `#${tab}`);
  render();
  window.scrollTo({ top: 0 });
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act], .tab, #mic-btn');
  if (!t) return;
  if (t.classList.contains('tab')) return go(t.dataset.tab);
  if (t.id === 'mic-btn') return captureSheet();
  const { act, id } = t.dataset;
  switch (act) {
    case 'tab': return go(t.dataset.tab);
    case 'sel-day': ui.sel = t.dataset.d; return render();
    case 'week': ui.sel = isoDate(addDays(parseIso(ui.sel), +t.dataset.n)); return render();
    case 'go-overdue': ui.pendDomain = 'todo'; ui.pendFilter = 'all'; return go('pendientes');
    case 'new-item': return itemSheet(null, { date: t.dataset.d || (ui.tab === 'agenda' ? ui.sel : null), domain: t.dataset.domain || 'personal' });
    case 'edit-item': return itemSheet(id);
    case 'toggle-done': e.stopPropagation(); store.toggleDone(id); return render();
    case 'toggle-prio': e.stopPropagation(); store.togglePriority(id); return render();
    case 'pend-domain': ui.pendDomain = t.dataset.d; return render();
    case 'pend-filter': ui.pendFilter = t.dataset.f; return render();
    case 'month': ui.finMonth = new Date(ui.finMonth.getFullYear(), ui.finMonth.getMonth() + +t.dataset.n, 1); return render();
    case 'new-fin': return finSheet(null, { type: t.dataset.type });
    case 'edit-fin': return finSheet(id);
    case 'pay': {
      e.stopPropagation();
      const f = store.get().fin.find((x) => x.id === id);
      store.payDue(id);
      render();
      return toast(`${f.concept} pagado${f.recurring ? '. Programé el del próximo mes.' : ''}`);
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
const h = location.hash.slice(1);
if (['agenda', 'pendientes', 'finanzas', 'ajustes'].includes(h)) ui.tab = h;
render();
checkReminders();
setInterval(checkReminders, 30000);
// refresca la línea de "ahora" cada minuto
setInterval(() => { if (ui.tab === 'agenda' && !currentSheet && document.activeElement?.tagName !== 'INPUT') render(); }, 60000);

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* sin modo sin conexión */ });
}
