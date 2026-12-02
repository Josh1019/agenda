// Pauta — interpretación avanzada con Claude (opcional).
// Sólo se usa si guardas tu clave de API en Ajustes. La clave vive en este iPhone
// y la petición va directo de tu teléfono a la API de Anthropic.
import { isoDate } from './parser.js';

const SDK_URL = './vendor/anthropic-sdk.js'; // SDK oficial @anthropic-ai/sdk 1.10.0, empaquetado
const MODEL = 'claude-opus-5-5';

const ITEM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'domain', 'title', 'date', 'time', 'priority', 'reminderMin', 'amount', 'category', 'recurring'],
  properties: {
    kind: { type: 'string', enum: ['task', 'event', 'gasto', 'ingreso', 'porpagar'] },
    domain: { type: 'string', enum: ['trabajo', 'personal', 'finanzas'] },
    title: { type: 'string' },
    date: { type: ['string', 'null'] },
    time: { type: ['string', 'null'] },
    priority: { type: 'boolean' },
    reminderMin: { type: ['integer', 'null'] },
    amount: { type: ['number', 'null'] },
    category: {
      type: ['string', 'null'],
      enum: ['comida', 'transporte', 'vivienda', 'servicios', 'salud', 'deudas', 'ocio', 'compras', 'educacion', 'trabajo', 'otros', 'ingreso', null],
    },
    recurring: { type: ['string', 'null'], enum: ['mensual', null] },
  },
};

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: { items: { type: 'array', items: ITEM_SCHEMA } },
};

const SYSTEM = `Eres el intérprete de una agenda personal en español. Recibes la transcripción de una nota de voz y devuelves cada pendiente, evento o movimiento de dinero que mencione, como elementos separados.

Reglas:
- kind "event": algo que ocurre en un momento (reunión, cita, concierto, cena). kind "task": algo que la persona debe hacer.
- domain "trabajo" para asuntos laborales (clientes, jefe, oficina, proyectos, reportes); "personal" para lo demás; "finanzas" siempre que kind sea gasto, ingreso o porpagar.
- kind "gasto": dinero ya gastado o pagado. "ingreso": dinero recibido. "porpagar": deuda o pago pendiente (tarjeta, renta, servicios, préstamo).
- date en formato AAAA-MM-DD calculada a partir de la fecha actual que se te da; "mañana", "pasado mañana", "el viernes", "el 15" se resuelven a una fecha concreta futura. null si no se menciona. Para gastos e ingresos sin fecha usa hoy.
- time en formato HH:MM de 24 horas. "a las 5" sin más contexto suele ser 17:00; "de la mañana" es AM. null si no hay hora.
- title: breve y natural, empieza con mayúscula, sin la fecha, la hora ni el monto. Para tareas conserva el verbo ("Enviar reporte al cliente").
- priority true si dice urgente, importante, prioritario o sin falta.
- reminderMin: minutos de anticipación si pide recordatorio ("avísame un día antes" = 1440). Si pide recordatorio sin decir cuándo, 30. Para pagos pendientes usa 1440. Si no, null.
- amount: número sin símbolo. "8 mil" = 8000. category sólo para finanzas.
- recurring "mensual" si dice cada mes o mensual.
- No inventes elementos que no estén en la nota.`;

export async function extractWithClaude(text, apiKey, now = new Date()) {
  const { default: Anthropic } = await import(SDK_URL);
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 60_000 });
  const days = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: `Fecha actual: ${days[now.getDay()]} ${isoDate(now)}, ${hhmm}.\n\nNota:\n${text}`,
    }],
  });

  if (res.stop_reason === 'refusal') throw new Error('Claude no pudo procesar esta nota.');
  const block = res.content.find((b) => b.type === 'text');
  if (!block) throw new Error('Claude no devolvió resultados.');
  const data = JSON.parse(block.text);
  let n = 0;
  return data.items.map((it) => ({
    ...it,
    id: `${Date.now().toString(36)}ai${(n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    source: text,
  }));
}
