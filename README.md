# Overlay Studio — Premiación · Confesiones · Baúl de los recuerdos

Controlador + overlays para **OBS**, conectados en tiempo real al **LIVE de TikTok**
(comentarios, tap-taps, regalos, follows y shares). Todo el estado se guarda en disco.

## Instalación (una sola vez)

1. Instala **Node.js 18 o superior** → https://nodejs.org
2. En esta carpeta ejecuta:
   ```bash
   npm install
   ```

## Uso

- **Windows:** doble clic en `iniciar.bat`
- **Cualquier sistema:** `npm start`

Se abre el controlador en **http://localhost:3000/**

### Overlays para OBS
En OBS → Fuentes → **+** → **Navegador**, ancho **1920**, alto **1080**:

| Overlay | URL |
|---|---|
| Premiación | `http://localhost:3000/overlay/premiacion.html` |
| Confesiones | `http://localhost:3000/overlay/confesiones.html` |
| Baúl de los recuerdos | `http://localhost:3000/overlay/baul.html` |

El fondo es transparente. Para verlos con un fondo de prueba en el navegador agrega `?bg=1`.

## Módulos

### 1. Premiación
- 7 categorías iniciales (editables, puedes agregar/quitar/reordenar).
- Hasta **15 nominadas** por categoría, con foto (arrastrar y soltar o clic) y nombre.
- Votación con **duración configurable**, pausa, +30 s / +1 min y finalizar.
- Eliges qué cuenta como voto: **💬 comentarios**, **❤️ tap-taps**, **🎁 regalos** y cuánto vale cada uno.
- El público comenta el **número** (`3`, `#3`) o el **nombre** de su favorita. Sus tap-taps y regalos posteriores suman a esa elegida.
- Escenas del overlay: **Nominadas → Votación (carrera de barras en vivo) → Resultados → Revelar ganadora** (corona, laureles SVG, reflectores y confeti).

### 2. Confesiones
- Defines cuántas confesiones hay y los puntos de cada hito (o los editas uno por uno).
- Barra de progreso con candados SVG; al alcanzar un hito se reproduce la animación de desbloqueo y aparece la confesión con efecto máquina de escribir.
- Fuentes de puntos configurables (comentarios / taps / monedas) y botones para sumar puntos manualmente o revelar a mano.

### 3. Baúl de los recuerdos
- Cada chica tiene su temporizador (foto, nombre, frase/recuerdo y duración).
- Iniciar / pausar / ±1 min / reiniciar, individual o todas.
- Opcional: el público comenta el número de una chica y sus interacciones **suman o restan tiempo**.
- Al llegar a cero se abre el baúl con animación (cofre SVG, luz, polvo dorado y confeti).
- Tres diseños: tira inferior, lateral o cuadrícula.

## Simulador
En la sección **Simulador** puedes enviar comentarios, tap-taps, regalos o ráfagas de público
falsas para probar todo sin estar en LIVE.

## Persistencia y respaldo
- Todo se guarda automáticamente en `data/state.json`; las fotos en `data/uploads/`.
- Desde **OBS y respaldo** puedes exportar/importar el estado completo.

## Sobre la conexión con TikTok
Usa la librería [`tiktok-live-connector`](https://github.com/zerodytrash/TikTok-Live-Connector).
La cuenta debe estar **en vivo** para conectar. Si TikTok limita las conexiones, puedes pegar
una API key gratuita de Euler Stream en la pantalla de conexión para mayor estabilidad.
