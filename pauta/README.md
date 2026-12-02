# Pauta

Agenda personal por voz para iPhone. Dictas lo que tienes pendiente y Pauta lo ordena en tres agendas:

- **Trabajo**: pendientes con fecha de entrega, prioridad y recordatorio.
- **Personal**: lo mismo, para tu vida fuera del trabajo.
- **Finanzas**: gastos, ingresos y pagos por hacer, con balance del mes, gasto por categoría y pagos mensuales recurrentes.

Ejemplos de lo que entiende:

| Dices | Pauta guarda |
|---|---|
| "Reunión con mamá a las 5 de la tarde" | Evento personal, hoy 17:00 |
| "Pasado mañana a las 4 es el concierto" | Evento personal, en dos días, 16:00 |
| "Tengo que mandar el reporte al cliente el viernes, es urgente" | Tarea de trabajo, viernes, prioritaria |
| "Me gasté 350 en gasolina y pagué 1,200 de la luz" | Dos gastos: Transporte y Servicios |
| "Tengo que pagar la tarjeta, son 4,500 el 15" | Pago pendiente, vence el día 15 |
| "Pagar la renta de 8 mil cada mes a fin de mes" | Pago mensual recurrente |

## Cómo funciona

- Es una app web instalable (PWA). No tiene servidor ni cuentas: los datos se guardan en tu iPhone.
- El dictado usa el reconocimiento de voz de Safari. Si no está disponible, el micrófono del teclado de iOS funciona igual.
- El intérprete local (`js/parser.js`) funciona sin internet.
- Opcional: en Ajustes puedes pegar una clave de API de Anthropic para que Claude interprete notas largas o ambiguas. La clave queda en el teléfono y las notas van directo a la API de Anthropic.
- Recordatorios: Pauta avisa mientras está abierta. Para alarmas con la app cerrada, el botón **Calendario** de cada pendiente lo agrega a la app Calendario de iOS con su alarma.

## Publicarla e instalarla

La app necesita HTTPS para instalarse. Con GitHub Pages:

1. En GitHub: Settings › Pages › Source: **GitHub Actions**.
2. Al llegar los cambios a `master`, el flujo `.github/workflows/pauta-pages.yml` publica la carpeta `pauta/` (también se puede lanzar a mano desde Actions).
3. En el iPhone, abre la URL en Safari › Compartir › **Agregar a inicio**.

Alternativa sin GitHub: arrastra la carpeta `pauta/` a https://app.netlify.com/drop.

## Desarrollo

```bash
cd pauta && python3 -m http.server 8000   # http://localhost:8000
```

`js/vendor/anthropic-sdk.js` es el SDK oficial `@anthropic-ai/sdk@1.10.0` empaquetado como módulo ES. `icons/make.py` regenera los íconos.
