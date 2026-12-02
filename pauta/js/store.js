// Pauta — almacenamiento local (en el propio iPhone, sin servidor).
import { isoDate } from './parser.js';

const KEY = 'pauta.v1';

const defaults = () => ({
  items: [], // tareas y eventos (trabajo / personal)
  fin: [], // gastos, ingresos y pagos pendientes
  settings: {
    name: '',
    currency: 'MXN',
    locale: 'es-MX',
    speechLang: 'es-MX',
    apiKey: '',
    useAI: false,
  },
  seeded: false,
});

let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      const d = defaults();
      return { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
    }
  } catch (e) { /* almacenamiento no disponible */ }
  return defaults();
}

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* sin espacio o bloqueado */ }
  listeners.forEach((fn) => fn(state));
}

export const store = {
  get: () => state,
  subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },

  setSettings(patch) { state.settings = { ...state.settings, ...patch }; persist(); },

  upsertItem(item) {
    const i = state.items.findIndex((x) => x.id === item.id);
    const clean = { ...item, updatedAt: Date.now() };
    if (i >= 0) state.items[i] = { ...state.items[i], ...clean };
    else state.items.push({ createdAt: Date.now(), done: false, ...clean });
    persist();
  },
  removeItem(id) { state.items = state.items.filter((x) => x.id !== id); persist(); },
  toggleDone(id) {
    const it = state.items.find((x) => x.id === id);
    if (it) { it.done = !it.done; it.doneAt = it.done ? Date.now() : null; persist(); }
  },
  togglePriority(id) {
    const it = state.items.find((x) => x.id === id);
    if (it) { it.priority = !it.priority; persist(); }
  },
  markNotified(id) {
    const it = state.items.find((x) => x.id === id) || state.fin.find((x) => x.id === id);
    if (it) { it.notified = true; persist(); }
  },

  upsertFin(entry) {
    const i = state.fin.findIndex((x) => x.id === entry.id);
    const clean = { ...entry, updatedAt: Date.now() };
    if (i >= 0) state.fin[i] = { ...state.fin[i], ...clean };
    else state.fin.push({ createdAt: Date.now(), paid: false, ...clean });
    persist();
  },
  removeFin(id) { state.fin = state.fin.filter((x) => x.id !== id); persist(); },

  // Marca un pago pendiente como pagado. Si es mensual, crea el del mes siguiente.
  payDue(id, on = new Date()) {
    const e = state.fin.find((x) => x.id === id);
    if (!e) return;
    e.paid = true;
    e.paidDate = isoDate(on);
    if (e.recurring === 'mensual' && e.date) {
      const [y, m, d] = e.date.split('-').map(Number);
      const next = new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate()));
      state.fin.push({
        ...e, id: newId(), paid: false, paidDate: null, notified: false,
        date: isoDate(next), createdAt: Date.now(), demo: e.demo,
      });
    }
    persist();
  },
  unpay(id) {
    const e = state.fin.find((x) => x.id === id);
    if (e) { e.paid = false; e.paidDate = null; persist(); }
  },

  addParsed(list) {
    for (const p of list) {
      const { source, ...rest } = p;
      if (p.domain === 'finanzas') {
        this.upsertFin({
          id: p.id, type: p.kind, amount: p.amount, concept: p.title, category: p.category,
          date: p.date, recurring: p.recurring || null, reminderMin: p.reminderMin, note: source, source: 'voz',
        });
      } else {
        this.upsertItem({ ...rest, notes: '', source: 'voz' });
      }
    }
  },

  clearDemo() {
    state.items = state.items.filter((x) => !x.demo);
    state.fin = state.fin.filter((x) => !x.demo);
    persist();
  },
  hasDemo: () => state.items.some((x) => x.demo) || state.fin.some((x) => x.demo),

  exportJSON: () => JSON.stringify({ app: 'pauta', version: 1, exportedAt: new Date().toISOString(), items: state.items, fin: state.fin, settings: { ...state.settings, apiKey: '' } }, null, 2),
  importJSON(text) {
    const data = JSON.parse(text);
    if (!Array.isArray(data.items) || !Array.isArray(data.fin)) throw new Error('El archivo no es un respaldo de Pauta.');
    state.items = data.items;
    state.fin = data.fin;
    state.settings = { ...state.settings, ...(data.settings || {}), apiKey: state.settings.apiKey };
    persist();
  },
  reset() { const keep = state.settings; state = defaults(); state.settings = keep; state.seeded = true; persist(); },

  seedIfNeeded() {
    if (state.seeded) return;
    state.seeded = true;
    const t = new Date();
    const d = (n) => { const x = new Date(t); x.setDate(x.getDate() + n); return isoDate(x); };
    const monthDay = (day) => isoDate(new Date(t.getFullYear(), t.getMonth(), day));
    const demo = { demo: true, createdAt: Date.now(), source: 'ejemplo' };
    state.items.push(
      { ...demo, id: newId(), kind: 'event', domain: 'personal', title: 'Comida con mamá', date: d(0), time: '17:00', priority: false, reminderMin: 30, done: false },
      { ...demo, id: newId(), kind: 'event', domain: 'trabajo', title: 'Junta semanal con el equipo', date: d(0), time: '10:00', priority: false, reminderMin: 10, done: false },
      { ...demo, id: newId(), kind: 'task', domain: 'trabajo', title: 'Enviar propuesta al cliente', date: d(0), time: null, priority: true, reminderMin: null, done: false },
      { ...demo, id: newId(), kind: 'task', domain: 'trabajo', title: 'Revisar contrato con proveedor', date: d(-1), time: null, priority: false, reminderMin: null, done: false },
      { ...demo, id: newId(), kind: 'task', domain: 'trabajo', title: 'Preparar reporte de cierre de mes', date: d(3), time: null, priority: true, reminderMin: null, done: false },
      { ...demo, id: newId(), kind: 'event', domain: 'personal', title: 'Concierto', date: d(2), time: '20:30', priority: false, reminderMin: 120, done: false },
      { ...demo, id: newId(), kind: 'task', domain: 'personal', title: 'Renovar licencia de conducir', date: d(6), time: null, priority: false, reminderMin: null, done: false },
      { ...demo, id: newId(), kind: 'task', domain: 'personal', title: 'Comprar regalo para Ana', date: null, time: null, priority: false, reminderMin: null, done: false },
      { ...demo, id: newId(), kind: 'task', domain: 'personal', title: 'Agendar cita con el dentista', date: d(1), time: null, priority: false, reminderMin: null, done: true, doneAt: Date.now() },
    );
    state.fin.push(
      { ...demo, id: newId(), type: 'ingreso', amount: 18500, concept: 'Quincena', category: 'ingreso', date: monthDay(1), paid: false },
      { ...demo, id: newId(), type: 'gasto', amount: 1240, concept: 'Súper de la semana', category: 'comida', date: monthDay(Math.min(2, t.getDate())), paid: false },
      { ...demo, id: newId(), type: 'gasto', amount: 650, concept: 'Gasolina', category: 'transporte', date: d(0), paid: false },
      { ...demo, id: newId(), type: 'gasto', amount: 389, concept: 'Cena con amigos', category: 'ocio', date: d(0), paid: false },
      { ...demo, id: newId(), type: 'porpagar', amount: 9500, concept: 'Renta', category: 'vivienda', date: d(4), recurring: 'mensual', reminderMin: 1440, paid: false },
      { ...demo, id: newId(), type: 'porpagar', amount: 4320, concept: 'Tarjeta de crédito', category: 'deudas', date: d(9), reminderMin: 1440, paid: false },
      { ...demo, id: newId(), type: 'porpagar', amount: 589, concept: 'Internet', category: 'servicios', date: d(-1), recurring: 'mensual', reminderMin: 1440, paid: false },
    );
    persist();
  },
};

export function newId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
