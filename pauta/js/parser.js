// Pauta — intérprete local de notas dictadas en español.
// Convierte texto libre en tareas, eventos y movimientos financieros.
// No usa red: todo se resuelve con reglas sobre el texto.

/* ---------- utilidades de texto ---------- */

const FOLD = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u', ñ: 'n', à: 'a', è: 'e', ì: 'i', ò: 'o', ù: 'u' };

// Minúsculas y sin acentos, conservando la longitud (índices válidos sobre el original).
export function fold(s) {
  let out = '';
  for (const ch of s.toLowerCase()) out += FOLD[ch] || (ch.length === 1 ? ch : ' ');
  return out;
}

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/* ---------- números escritos con palabras ---------- */

const UNITS = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17,
  dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22,
  veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28,
  veintinueve: 29,
};
const TENS = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 };
const HUNDREDS = {
  cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600,
  seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800,
  novecientos: 900, novecientas: 900,
};
const isNumWord = (w) => w in UNITS || w in TENS || w in HUNDREDS || w === 'mil' || /^millon(es)?$/.test(w);

// Reemplaza secuencias como "mil quinientos" o "treinta y cinco" por dígitos.
export function digitize(text) {
  const f = fold(text);
  const re = /[a-z]+|\d+(?:[.,]\d+)?|\s+|./g;
  const toks = [];
  let m;
  while ((m = re.exec(f))) toks.push({ t: m[0], s: m.index, e: m.index + m[0].length });

  let out = '';
  let last = 0;
  for (let i = 0; i < toks.length; i++) {
    const w = toks[i].t;
    if (!isNumWord(w)) continue;
    // "un/una/uno" sólo cuentan como número si les sigue "mil" o "millón".
    const nextWord = () => { let j = i + 1; while (j < toks.length && /^\s+$/.test(toks[j].t)) j++; return toks[j]?.t; };
    if ((w === 'un' || w === 'una' || w === 'uno') && !/^(mil|millon(es)?)$/.test(nextWord() || '')) continue;
    // "8 mil" lo resuelve el lector de montos
    if (/^(mil|millon(es)?)$/.test(w)) { let k = i - 1; while (k >= 0 && /^\s+$/.test(toks[k].t)) k--; if (k >= 0 && /^\d/.test(toks[k].t)) continue; }

    let total = 0, cur = 0, j = i, endTok = i, prevKind = null;
    while (j < toks.length) {
      const t = toks[j].t;
      if (/^\s+$/.test(t)) { j++; continue; }
      if (t === 'y' && prevKind === 'tens') {
        let k = j + 1; while (k < toks.length && /^\s+$/.test(toks[k].t)) k++;
        if (toks[k] && toks[k].t in UNITS && UNITS[toks[k].t] < 10) { j = k; continue; }
        break;
      }
      if (t in UNITS) { cur += UNITS[t]; prevKind = 'unit'; }
      else if (t in TENS) { cur += TENS[t]; prevKind = 'tens'; }
      else if (t in HUNDREDS) { cur += HUNDREDS[t]; prevKind = 'hund'; }
      else if (t === 'mil') { total += (cur || 1) * 1000; cur = 0; prevKind = 'mil'; }
      else if (/^millon(es)?$/.test(t)) { total = (total + (cur || 1)) * 1e6; cur = 0; prevKind = 'mill'; }
      else break;
      endTok = j;
      j++;
    }
    const value = total + cur;
    out += text.slice(last, toks[i].s) + String(value);
    last = toks[endTok].e;
    i = endTok;
  }
  return out + text.slice(last);
}

/* ---------- vocabulario ---------- */

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

const ACTION = '(?:tengo|tenemos|hay|debo|debemos|necesito|gaste|gastamos|pague|pagamos|compre|cobre|me pagaron|me depositaron|recibi|recuerdame|recordarme|acuerdate|agenda|agendame|anota|apunta|reunion|junta|cita|llamar|ir|comprar|pagar|mandar|enviar|entregar|revisar|preparar|terminar|hacer|me gaste|me costo|me cobraron|el lunes|el martes|el miercoles|el jueves|el viernes|el sabado|el domingo|manana|pasado manana|hoy)\\b';

const SPLIT_RE = new RegExp(
  `[.;!?\\n]+|,\\s*(?:y\\s+)?(?=${ACTION})|\\s+(?:y\\s+)?(?:tambien|ademas|luego|otra cosa(?:\\s+es)?)\\b\\s*,?|\\s+y\\s+(?=${ACTION})`,
  'g',
);

const WORK_RE = /\b(trabajo|oficina|jefe|jefa|cliente|clientes|proveedor(?:es)?|junta|reporte|informe|presentacion|propuesta|cotizacion|proyecto|entregable|deadline|sprint|equipo|contrato|kpi|presupuesto del|auditoria|gerente|director(?:a)?|ventas|zoom|teams|slack|codigo|deploy|cierre de mes|laboral|colega|socio|socios|empresa|negocio|minuta|onboarding|capacitacion|webinar|demo|release|backlog)\b/;
const PERSONAL_HINT_RE = /\b(personal|mama|papa|mami|papi|hermano|hermana|novia|novio|esposa|esposo|hijo|hija|familia|amigo|amiga|abuela|abuelo|gym|gimnasio|doctor|doctora|dentista|medico|super|supermercado|casa|perro|gato|veterinario|cumpleanos|boda|fiesta|concierto|cine|viaje)\b/;
const EVENT_RE = /\b(reunion|junta|cita|concierto|cumpleanos|cena|comida con|almuerzo|desayuno|evento|boda|fiesta|vuelo|partido|clase|consulta|doctor|dentista|llamada|entrevista|conferencia|webinar|presentacion|obra|cine|misa|graduacion|funeral|visita)\b/;
const PRIORITY_RE = /\b(urgente|urgentemente|es importante|muy importante|importante|prioridad|prioritari[oa]|sin falta|asap|cuanto antes|lo antes posible|no se me puede olvidar|no se me olvide)\b/g;

const INCOME_RE = /\b(cobre|me pagaron|me pago|me depositaron|me deposito|recibi|me llego|me llegaron|ingreso|ingresaron|gane|vendi|me transfirieron|sueldo|salario|quincena|nomina|honorarios|aguinaldo|bono)\b/;
const DUE_RE = /\b(tengo que pagar|tenemos que pagar|hay que pagar|debo pagar|necesito pagar|pagar|le debo|debo|vence|se vence|vencimiento|pendiente de pago|abonar|cuota|mensualidad|liquidar)\b/;
const EXPENSE_RE = /\b(gaste|gastamos|me gaste|pague|pagamos|compre|compramos|me costo|costo|me cobraron|salio en|invert[ií]|gasto)\b/;

export const CATEGORIES = [
  { id: 'comida', label: 'Comida', re: /\b(comida|restaurante|restaurant|cafe|cafeteria|tacos|pizza|cena|almuerzo|desayuno|uber eats|rappi|didi food|antojo|bar|cerveza|super|supermercado|despensa|mandado|walmart|costco|soriana|mercado)\b/ },
  { id: 'transporte', label: 'Transporte', re: /\b(gasolina|uber|didi|taxi|metro|camion|estacionamiento|caseta|peaje|transporte|auto|carro|coche|mecanico|llantas|verificacion|tenencia|vuelo|avion|boleto)\b/ },
  { id: 'vivienda', label: 'Vivienda', re: /\b(renta|alquiler|hipoteca|mantenimiento|predial|condominio|casa|departamento|depa)\b/ },
  { id: 'servicios', label: 'Servicios', re: /\b(luz|agua|gas|internet|telefono|celular|cfe|telmex|izzi|totalplay|cable|streaming|netflix|spotify|disney|hbo|youtube|icloud|suscripcion|plan)\b/ },
  { id: 'salud', label: 'Salud', re: /\b(doctor|doctora|medico|farmacia|medicina|medicinas|dentista|hospital|consulta|seguro medico|gym|gimnasio|terapia|psicologo|laboratorio|analisis)\b/ },
  { id: 'deudas', label: 'Tarjetas y deudas', re: /\b(tarjeta|credito|prestamo|deuda|abono|mensualidad|meses sin intereses|msi|banco|financiamiento)\b/ },
  { id: 'ocio', label: 'Ocio', re: /\b(cine|concierto|fiesta|bar|antro|viaje|vacaciones|hotel|juego|videojuego|boletos|teatro|museo|salida)\b/ },
  { id: 'compras', label: 'Compras', re: /\b(ropa|zapatos|amazon|mercado libre|liverpool|regalo|compras|tienda|electronica|libro|libros)\b/ },
  { id: 'educacion', label: 'Educación', re: /\b(colegiatura|escuela|universidad|curso|clase|clases|libros escolares|inscripcion|maestria)\b/ },
  { id: 'trabajo', label: 'Trabajo', re: /\b(oficina|software|herramientas|proveedor|cliente|freelance|honorarios|sueldo|salario|nomina|quincena|factura)\b/ },
];
export const CATEGORY_LABEL = Object.fromEntries([...CATEGORIES.map((c) => [c.id, c.label]), ['otros', 'Otros'], ['ingreso', 'Ingreso']]);

export function guessCategory(text, kind) {
  const f = fold(text);
  if (kind === 'ingreso') return 'ingreso';
  for (const c of CATEGORIES) if (c.re.test(f)) return c.id;
  return 'otros';
}

/* ---------- fechas ---------- */

function nextWeekday(from, wd) {
  const d = startOfDay(from);
  let diff = (wd - d.getDay() + 7) % 7;
  if (diff === 0) diff = 7;
  return addDays(d, diff);
}

// Devuelve { date: Date|null, ranges: [[s,e]] }
export function parseDate(f, now) {
  const today = startOfDay(now);
  const ranges = [];
  let date = null;
  const take = (m, d) => { if (!date) { date = d; ranges.push([m.index, m.index + m[0].length]); } };
  let m;

  if ((m = /\b(?:para\s+)?pasado\s+manana\b/.exec(f))) take(m, addDays(today, 2));
  if (!date && (m = /(?<!de la |por la |en la |la |esta )\b(?:para\s+)?manana\b/.exec(f))) take(m, addDays(today, 1));
  if (!date && (m = /\b(?:para\s+)?(?:hoy|esta noche|esta tarde|hoy mismo)\b/.exec(f))) take(m, today);

  if (!date && (m = /\b(?:en|dentro de)\s+(\d+)\s+(dias?|semanas?|mes(?:es)?)\b/.exec(f))) {
    const n = +m[1];
    const d = m[2].startsWith('dia') ? addDays(today, n) : m[2].startsWith('semana') ? addDays(today, 7 * n) : new Date(today.getFullYear(), today.getMonth() + n, today.getDate());
    take(m, d);
  }
  if (!date && (m = /\b(?:la\s+)?(?:proxima\s+semana|semana\s+que\s+viene)\b/.exec(f))) take(m, nextWeekday(today, 1));
  if (!date && (m = /\b(?:el\s+|este\s+)?fin(?:\s+de)?\s+semana\b/.exec(f))) take(m, today.getDay() === 6 ? today : nextWeekday(today, 6));
  if (!date && (m = /\b(?:a\s+|para\s+)?(?:fin|final|finales)\s+de(?:l)?\s+mes\b/.exec(f))) take(m, new Date(today.getFullYear(), today.getMonth() + 1, 0));
  if (!date && (m = /\b(?:el\s+)?(?:proximo\s+mes|mes\s+que\s+viene)\b/.exec(f))) take(m, new Date(today.getFullYear(), today.getMonth() + 1, 1));

  // 15 de diciembre (de 2027) / el 3 de enero
  if (!date) {
    const re = new RegExp(`\\b(?:el\\s+)?(?:dia\\s+)?(\\d{1,2})\\s+de\\s+(${MONTHS.join('|')})(?:\\s+(?:de|del)\\s+(\\d{4}))?\\b`);
    if ((m = re.exec(f))) {
      const day = +m[1], mon = MONTHS.indexOf(m[2]);
      let y = m[3] ? +m[3] : today.getFullYear();
      let d = new Date(y, mon, day);
      if (!m[3] && d < today) d = new Date(y + 1, mon, day);
      if (day >= 1 && day <= 31) take(m, d);
    }
  }
  // 15/12 o 15/12/2026
  if (!date && (m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(f))) {
    const day = +m[1], mon = +m[2] - 1;
    let y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : today.getFullYear();
    let d = new Date(y, mon, day);
    if (!m[3] && d < today) d = new Date(y + 1, mon, day);
    if (mon >= 0 && mon < 12) take(m, d);
  }
  // el próximo viernes / este martes / el lunes que viene / el lunes
  if (!date) {
    const re = new RegExp(`\\b(?:(?:para\\s+)?(?:el|este|esta|para el)\\s+)?(?:proximo\\s+)?(${WEEKDAYS.join('|')})(?:\\s+que\\s+viene|\\s+proximo)?\\b`);
    if ((m = re.exec(f))) take(m, nextWeekday(today, WEEKDAYS.indexOf(m[1])));
  }
  // el 15 / el día 15 (sin mes)
  if (!date && (m = /\b(?:el|para el)\s+(?:dia\s+)?(\d{1,2})\b(?!\s*(?:pesos|dolares|euros|mil|%|:|hrs|horas|minutos))/.exec(f))) {
    const day = +m[1];
    if (day >= 1 && day <= 31) {
      let d = new Date(today.getFullYear(), today.getMonth(), day);
      if (d < today) d = new Date(today.getFullYear(), today.getMonth() + 1, day);
      take(m, d);
    }
  }
  return { date, ranges };
}

/* ---------- horas ---------- */

export function parseTime(f, now) {
  const ranges = [];
  let m;
  const res = (h, min, r, dayOffset = null) => ({ time: `${pad(h)}:${pad(min)}`, ranges: [r], dayOffset });

  if ((m = /\b(?:en|dentro de)\s+(\d+)\s+(minutos?|horas?|hrs?)\b/.exec(f))) {
    const n = +m[1];
    const t = new Date(now.getTime() + (m[2].startsWith('min') ? n : n * 60) * 60000);
    return { ...res(t.getHours(), t.getMinutes(), [m.index, m.index + m[0].length]), absolute: t };
  }
  if ((m = /\b(?:a|al|para el|para)\s+medio\s*dia\b|\bmedio\s*dia\b/.exec(f))) return res(12, 0, [m.index, m.index + m[0].length]);
  if ((m = /\b(?:a\s+la\s+)?media\s*noche\b/.exec(f))) return res(0, 0, [m.index, m.index + m[0].length]);

  const re = /\b(?:a\s+las?|a\s+eso\s+de\s+las?|tipo|como\s+a\s+las?|desde\s+las?|para\s+las?)\s+(\d{1,2})(?:(?::|\.)(\d{2})|\s+y\s+(media|cuarto|\d{1,2})|\s+menos\s+(cuarto|\d{1,2}))?(?:\s*(?:hrs|horas|h)\b)?(?:\s*(am|pm|a\.?\s?m\.?|p\.?\s?m\.?)|\s+(?:de\s+la|en\s+la|por\s+la)\s+(manana|tarde|noche|madrugada)|\s+del?\s+(mediodia))?/;
  const re2 = /\b(\d{1,2})(?::(\d{2}))\s*(am|pm|hrs|h)?\b|\b(\d{1,2})\s*(am|pm|a\.\s?m\.|p\.\s?m\.)/;
  m = re.exec(f);
  let h, min = 0, period = null;
  if (m) {
    h = +m[1];
    if (m[2]) min = +m[2];
    else if (m[3]) min = m[3] === 'media' ? 30 : m[3] === 'cuarto' ? 15 : +m[3];
    else if (m[4]) { h -= 1; min = 60 - (m[4] === 'cuarto' ? 15 : +m[4]); }
    period = m[5] ? (m[5].startsWith('p') ? 'pm' : 'am') : m[6] || (m[7] ? 'tarde' : null);
  } else if ((m = re2.exec(f))) {
    if (m[1]) { h = +m[1]; min = +m[2]; period = m[3] === 'pm' ? 'pm' : m[3] === 'am' ? 'am' : 'explicit'; }
    else { h = +m[4]; period = m[5].startsWith('p') ? 'pm' : 'am'; }
  } else {
    return { time: null, ranges };
  }
  if (h > 23 || min > 59) return { time: null, ranges };

  if (period === 'pm' || period === 'tarde') { if (h < 12) h += 12; }
  else if (period === 'noche') { if (h < 12 && h >= 5) h += 12; else if (h === 12) h = 0; }
  else if (period === 'am' || period === 'manana' || period === 'madrugada') { if (h === 12) h = 0; }
  else if (period === null && h >= 1 && h <= 7) h += 12; // "a las 5" casi siempre es por la tarde
  return res(h % 24, min, [m.index, m.index + m[0].length]);
}

/* ---------- montos ---------- */

function toNumber(raw) {
  let s = raw.replace(/\s/g, '');
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) return +s.replace(/[.,]/g, '');
  if (/^\d{1,3}(,\d{3})+\.\d+$/.test(s)) return +s.replace(/,/g, '');
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) return +s.replace(/\./g, '').replace(',', '.');
  return +s.replace(',', '.');
}

export function parseAmount(f, exclude = []) {
  const inside = (a, b) => exclude.some(([x, y]) => a < y && b > x);
  const CUR = '(?:pesos|peso|varos|dolares|dolar|dlls|usd|mxn|euros|euro|eur|soles|quetzales|lempiras|colones|bolivares|reales)';
  const res = [
    new RegExp(`\\$\\s?(\\d[\\d.,]*)(?:\\s*(mil|k|millones|millon))?(?:\\s*${CUR})?`),
    new RegExp(`\\b(\\d[\\d.,]*)\\s*(mil|k|millones|millon)?\\s*(?:de\\s+)?${CUR}\\b`),
    /\b(\d[\d.,]*)\s*(mil|k|millones|millon)\b/,
  ];
  for (const re of res) {
    const m = re.exec(f);
    if (!m || inside(m.index, m.index + m[0].length)) continue;
    let n = toNumber(m[1]);
    const mult = m[2];
    if (mult === 'mil' || mult === 'k') n *= 1000;
    else if (mult && mult.startsWith('millon')) n *= 1e6;
    if (!isFinite(n) || n <= 0) continue;
    return { amount: n, range: [m.index, m.index + m[0].length] };
  }
  // Número suelto en una frase con verbo de dinero: "pagué 1,200 de la luz"
  if (/\b(pagar|pague|pagamos|gaste|gastamos|cobre|me pagaron|recibi|costo|debo|deposit\w*|transfiri\w*|vendi|compre)\b/.test(f)) {
    const g = /\b\d[\d.,]*\d\b|\b\d{2,}\b/g;
    let m;
    while ((m = g.exec(f))) {
      if (inside(m.index, m.index + m[0].length)) continue;
      if (/^\s*(?:de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)|dias?|semanas?|meses|horas?|minutos?|:|\/|%)/.test(f.slice(m.index + m[0].length))) continue;
      const n = toNumber(m[0]);
      if (isFinite(n) && n >= 10) return { amount: n, range: [m.index, m.index + m[0].length] };
    }
  }
  return null;
}

/* ---------- limpieza de títulos ---------- */

const LEAD_FILLERS = [
  'oye', 'ok', 'bueno', 'este', 'ah', 'y', 'tambien', 'ademas', 'luego',
  'anota que', 'anota', 'apunta que', 'apunta', 'agenda que', 'agendame', 'agenda', 'pon que', 'pon', 'registra',
  'recuerdame que', 'recuerdame', 'recordarme que', 'recordarme', 'acuerdate de que', 'acuerdate de', 'avisame que',
  'no olvides', 'no olvidar', 'no se me olvide', 'que no se me olvide',
  'tengo que', 'tenemos que', 'hay que', 'debo de', 'debo', 'debemos', 'necesito', 'necesitamos', 'quiero', 'voy a', 'vamos a', 'tengo',
  'me gaste', 'gaste', 'gastamos', 'pague', 'pagamos', 'compre', 'compramos', 'me costo', 'me cobraron', 'cobre',
  'me pagaron', 'me depositaron', 'recibi', 'me llego', 'me transfirieron', 'vendi',
  'le debo a', 'le debo', 'pagar', 'es', 'son', 'sera', 'va a ser', 'hay', 'tengo una', 'tengo un',
  'el', 'la', 'los', 'las', 'un', 'una', 'que', 'de', 'del', 'en', 'por', 'para', 'a', 'al', 'mi', 'mis',
];
const TRAIL_FILLERS = ['son', 'fueron', 'fue', 'eran', 'en total', 'total', 'y', 'el', 'la', 'de', 'del', 'a', 'al', 'en', 'para', 'por', 'que', 'es', 'con', 'pesos', 'por favor', 'porfa'];

function cleanTitle(original, foldedRanges, { keepVerb = true, finance = false } = {}) {
  // Elimina rangos (de mayor a menor) sobre el original, que comparte índices con el plegado.
  let s = original;
  const rs = [...foldedRanges].sort((a, b) => b[0] - a[0]);
  for (const [a, b] of rs) s = s.slice(0, a) + ' ' + s.slice(b);
  s = s.replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').trim();

  const strip = (str, list, atStart) => {
    let changed = true;
    while (changed) {
      changed = false;
      const f = fold(str);
      for (const w of list) {
        if (!finance && keepVerb && ['pagar'].includes(w)) continue;
        if (atStart && (f === w || f.startsWith(w + ' ') || f.startsWith(w + ','))) {
          str = str.slice(w.length).replace(/^[\s,:]+/, '');
          changed = true; break;
        }
        if (!atStart && (f === w || f.endsWith(' ' + w))) {
          str = str.slice(0, str.length - w.length).replace(/[\s,:]+$/, '');
          changed = true; break;
        }
      }
    }
    return str;
  };
  s = s.replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '');
  s = strip(s, LEAD_FILLERS, true);
  s = strip(s, TRAIL_FILLERS, false);
  s = s.replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '');
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function allMatches(re, f) {
  const out = [];
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  let m;
  while ((m = g.exec(f))) { out.push([m.index, m.index + m[0].length]); if (!m[0]) g.lastIndex++; }
  return out;
}

/* ---------- segmentación ---------- */

export function splitSegments(text) {
  const f = fold(text);
  const parts = [];
  let last = 0, m;
  SPLIT_RE.lastIndex = 0;
  while ((m = SPLIT_RE.exec(f))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    last = m.index + m[0].length;
    if (!m[0]) SPLIT_RE.lastIndex++;
  }
  parts.push(text.slice(last));
  return parts.map((p) => p.trim()).filter((p) => fold(p).replace(/[^a-z0-9]/g, '').length > 2);
}

/* ---------- análisis de un segmento ---------- */

let seq = 0;
const uid = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function parseSegment(seg, now = new Date()) {
  const f = fold(seg);
  const ranges = [];

  // dominio explícito
  let domain = null;
  for (const [re, d] of [[/\b(?:del|de|para el|en el)\s+trabajo\b|\blaboral\b|\bde la oficina\b/, 'trabajo'], [/\b(?:es\s+)?(?:algo\s+)?personal\b/, 'personal']]) {
    const mm = re.exec(f);
    if (mm) { domain = d; ranges.push([mm.index, mm.index + mm[0].length]); break; }
  }

  // prioridad
  const pr = allMatches(PRIORITY_RE, f);
  const priority = pr.length > 0;
  ranges.push(...pr);

  // recordatorio
  let reminderMin = null;
  const rem = /\b(?:y\s+)?(?:recuerdamelo|recuerdame|avisame|me avisas|ponme (?:una )?alarma|con recordatorio)(?:\s+(\d+)\s+(minutos?|horas?|dias?)\s+antes)?\b/.exec(f);
  const remBefore = /\b(\d+)\s+(minutos?|horas?|dias?)\s+antes\b/.exec(f);
  if (rem || remBefore) {
    const src = rem && rem[1] ? rem : remBefore;
    if (src && src[1]) {
      const n = +src[1];
      reminderMin = src[2].startsWith('min') ? n : src[2].startsWith('hora') ? n * 60 : n * 1440;
    } else reminderMin = 30;
    if (rem && rem[1]) ranges.push([rem.index, rem.index + rem[0].length]);
    else if (remBefore) ranges.push([remBefore.index, remBefore.index + remBefore[0].length]);
  }
  // "recuérdame" al inicio se quita como relleno, no como rango

  const { date, ranges: dr } = parseDate(f, now);
  ranges.push(...dr);
  const t = parseTime(f, now);
  ranges.push(...t.ranges);

  let dateIso = date ? isoDate(date) : null;
  let time = t.time;
  if (t.absolute) dateIso = isoDate(t.absolute);
  if (time && !dateIso) {
    // sin fecha: hoy, o mañana si la hora ya pasó
    const [hh, mi] = time.split(':').map(Number);
    const cand = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mi);
    dateIso = isoDate(cand < now ? addDays(cand, 1) : cand);
  }

  // finanzas
  const amt = parseAmount(f, ranges);
  const isIncome = INCOME_RE.test(f);
  const isDue = DUE_RE.test(f) && !EXPENSE_RE.test(f.replace(/\b(tengo|hay|debo|necesito) que pagar\b/, ''));
  const isExpense = EXPENSE_RE.test(f);
  const billWord = /\b(luz|agua|gas|internet|renta|tarjeta|telefono|celular|predial|colegiatura|seguro|hipoteca|prestamo|mensualidad|tenencia)\b/.test(f);

  let kind = null;
  if (amt || (isDue && billWord && /\bpagar\b/.test(f))) {
    if (isIncome && !/\b(tengo que|hay que|debo|necesito)\s+pagar\b/.test(f)) kind = 'ingreso';
    else if (isDue && !(/\b(pague|pagamos)\b/.test(f))) kind = 'porpagar';
    else if (isExpense || amt) kind = 'gasto';
  }

  if (kind) {
    if (amt) ranges.push(amt.range);
    const recur = /\b(?:cada mes|mensual(?:mente)?|todos los meses)\b/.exec(f);
    if (recur) ranges.push([recur.index, recur.index + recur[0].length]);
    let concept = cleanTitle(seg, ranges, { finance: true }) || (kind === 'ingreso' ? 'Ingreso' : 'Gasto');
    if (/\ble debo\b/.test(f) && concept.split(' ').length <= 3) concept = `Deuda con ${concept}`;
    const today = isoDate(now);
    return {
      id: uid(), kind, domain: 'finanzas', title: concept, amount: amt ? amt.amount : null,
      category: guessCategory(f, kind),
      date: kind === 'porpagar' ? dateIso : (dateIso && dateIso <= today ? dateIso : today),
      time: null, priority, reminderMin: kind === 'porpagar' ? (reminderMin ?? 1440) : null,
      recurring: recur ? 'mensual' : null,
      source: seg,
    };
  }

  // tarea o evento
  if (!domain) domain = WORK_RE.test(f) ? 'trabajo' : 'personal';
  const title = cleanTitle(seg, ranges);
  if (!title) return null;
  // "Preparar la presentación" es una tarea aunque mencione un evento
  const startsWithVerb = /^[a-z]+(?:ar|er|ir)(?:le|la|lo|les|los|las|me|se)?$/.test(fold(title.split(' ')[0]));
  const isEvent = Boolean(time) || (EVENT_RE.test(f) && Boolean(dateIso) && !startsWithVerb);
  return {
    id: uid(), kind: isEvent ? 'event' : 'task', domain, title, date: dateIso, time,
    priority, reminderMin: reminderMin ?? (isEvent && time ? 30 : null), amount: null, category: null,
    source: seg,
  };
}

/* ---------- entrada principal ---------- */

export function parseNote(text, now = new Date()) {
  const clean = digitize(String(text || '').replace(/[“”"]/g, ''));
  return splitSegments(clean).map((s) => parseSegment(s, now)).filter(Boolean);
}
