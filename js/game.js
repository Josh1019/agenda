// Pauta — puntos, niveles, rachas e insignias. Lógica pura, sin interfaz.
import { isoDate } from './parser.js';

const parseIso = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const daysBetween = (a, b) => Math.round((parseIso(b) - parseIso(a)) / 86400000);

/* ---------- niveles ---------- */

export const LEVEL_NAMES = ['Aprendiz', 'Constante', 'Enfocado', 'Organizado', 'Imparable', 'Estratega', 'Maestro', 'Leyenda'];
// Puntos necesarios para llegar al nivel L: 0, 100, 300, 600, 1000, 1500…
export const levelNeed = (L) => 50 * L * (L - 1);

export function levelInfo(points) {
  let level = 1;
  while (points >= levelNeed(level + 1)) level++;
  const base = levelNeed(level);
  const next = levelNeed(level + 1);
  return {
    level, name: LEVEL_NAMES[Math.min(level - 1, LEVEL_NAMES.length - 1)],
    base, next, progress: (points - base) / (next - base), toNext: next - points,
  };
}

export const totalPoints = (log) => log.reduce((a, e) => a + (e.pts || 0), 0);

/* ---------- rachas ---------- */

// Días seguidos con al menos una tarea completada. Si hoy aún no hay ninguna,
// la racha sigue viva desde ayer pero queda "en riesgo".
export function streakInfo(log, today = isoDate(new Date())) {
  const days = new Set(log.filter((e) => e.kind === 'task').map((e) => e.d));
  const doneToday = days.has(today);
  let d = parseIso(today);
  if (!doneToday) d = addDays(d, -1);
  let streak = 0;
  while (days.has(isoDate(d))) { streak++; d = addDays(d, -1); }
  // mejor racha histórica
  const sorted = [...days].sort();
  let best = 0, run = 0, prev = null;
  for (const s of sorted) { run = prev && daysBetween(prev, s) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = s; }
  return { streak, doneToday, atRisk: !doneToday && streak > 0, best: Math.max(best, streak) };
}

/* ---------- puntuación ---------- */

// Cuántos puntos da completar una tarea hoy, y por qué.
export function scoreTask(it, doneDate = isoDate(new Date()), streak = 0) {
  const parts = [];
  let pts = 10;
  parts.push(['Tarea', 10]);
  if (it.priority) { pts += 5; parts.push(['Prioritaria', 5]); }
  if (it.date) {
    const ahead = daysBetween(doneDate, it.date); // >0: antes de la fecha
    if (ahead >= 1) { pts += 5; parts.push(['Antes de tiempo', 5]); }
    else if (ahead === 0) { pts += 3; parts.push(['A tiempo', 3]); }
    else { pts -= 5; parts.push(['Con retraso', -5]); }
  }
  if (streak >= 7) { pts += 5; parts.push([`Racha de ${streak} días`, 5]); }
  else if (streak >= 3) { pts += 2; parts.push([`Racha de ${streak} días`, 2]); }
  return { pts: Math.max(pts, 1), parts };
}

export const GOAL_BONUS = 20;
export const BADGE_BONUS = 25;
export const PAY_ON_TIME = 8;
export const PAY_LATE = 3;

/* ---------- insignias ---------- */

export const BADGES = [
  { id: 'primer-paso', name: 'Primer paso', desc: 'Completa tu primera tarea', icon: 'check', test: (c) => c.tasks >= 1 },
  { id: 'racha-3', name: 'En marcha', desc: '3 días seguidos completando tareas', icon: 'flame', test: (c) => c.streak >= 3 },
  { id: 'racha-7', name: 'Semana perfecta', desc: '7 días seguidos', icon: 'flame', test: (c) => c.streak >= 7 },
  { id: 'racha-30', name: 'Hábito de hierro', desc: '30 días seguidos', icon: 'flame', test: (c) => c.streak >= 30 },
  { id: 'meta-5', name: 'Cumplidor', desc: 'Cumple tu meta diaria 5 veces', icon: 'target', test: (c) => c.goals >= 5 },
  { id: 'prioridad-10', name: 'Lo importante primero', desc: '10 tareas prioritarias completadas', icon: 'star', test: (c) => c.prio >= 10 },
  { id: 'puntual-10', name: 'Puntual', desc: '10 tareas antes o en su fecha', icon: 'clock', test: (c) => c.punctual >= 10 },
  { id: 'madrugador', name: 'Madrugador', desc: 'Completa una tarea antes de las 8 a. m.', icon: 'sun', test: (c) => c.early >= 1 },
  { id: 'bandeja-limpia', name: 'Bandeja limpia', desc: 'Sin tareas vencidas ni pendientes de hoy', icon: 'spark', test: (c) => c.tasks >= 3 && c.clear },
  { id: 'tareas-25', name: 'Productivo', desc: '25 tareas completadas', icon: 'bolt', test: (c) => c.tasks >= 25 },
  { id: 'tareas-100', name: 'Centenario', desc: '100 tareas completadas', icon: 'trophy', test: (c) => c.tasks >= 100 },
  { id: 'al-corriente', name: 'Al corriente', desc: 'Paga 5 cuentas a tiempo', icon: 'wallet', test: (c) => c.paysOnTime >= 5 },
];

export function badgeContext(log, items, today = isoDate(new Date())) {
  const tasks = log.filter((e) => e.kind === 'task');
  return {
    tasks: tasks.length,
    prio: tasks.filter((e) => e.prio).length,
    punctual: tasks.filter((e) => e.punctual).length,
    early: tasks.filter((e) => e.h != null && e.h < 8).length,
    goals: log.filter((e) => e.kind === 'goal').length,
    paysOnTime: log.filter((e) => e.kind === 'pay' && e.punctual).length,
    streak: streakInfo(log, today).streak,
    clear: !items.some((i) => i.kind === 'task' && !i.done && i.date && i.date <= today),
  };
}

/* ---------- tareas estancadas ---------- */

// Tareas abiertas que llevan más de 2 días vencidas (aviso diario) o más de 2 días
// abiertas sin completarse (aviso cada 2 días).
export function staleTasks(items, nudges = {}, today = isoDate(new Date())) {
  const out = [];
  for (const it of items) {
    if (it.kind !== 'task' || it.done || it.demo) continue;
    const late = it.date ? daysBetween(it.date, today) : 0;
    const created = it.createdAt ? isoDate(new Date(it.createdAt)) : today;
    const age = daysBetween(created, today);
    let reason = null;
    if (late > 2) reason = { type: 'late', days: late, every: 1 };
    else if (age > 2) reason = { type: 'open', days: age, every: 2 };
    if (!reason) continue;
    const last = nudges[it.id];
    if (last && daysBetween(last, today) < reason.every) continue;
    out.push({ item: it, ...reason });
  }
  return out;
}
