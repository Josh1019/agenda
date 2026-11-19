# Overlay Studio — Premiación · Confesiones · Baúl de los recuerdos

Controlador + overlays para **OBS**, conectados en tiempo real al **LIVE de TikTok**
(comentarios, tap-taps, regalos, follows y shares). Todo el estado se guarda en disco.

## Uso en Windows (sin instalar nada)

1. Descomprime `OverlayStudio-Windows.zip` (clic derecho → *Extraer todo*). **No lo abras desde dentro del zip.**
2. Doble clic en **`OverlayStudio-Windows.exe`**.
3. Se abre una ventana negra (**no la cierres**: es el programa) y el controlador aparece solo en el navegador.

Primera vez:
- Si sale **"Windows protegió su PC"** → *Más información* → *Ejecutar de todas formas* (pasa con cualquier programa sin firma digital).
- Si el **Firewall de Windows** pregunta, pulsa *Permitir* (solo hace falta para controlar desde el celular).

Datos:
- Junto al .exe se crea la carpeta `OverlayStudio-datos` con todo lo guardado (categorías, fotos, progreso).
  Para llevarte tu configuración a otra PC copia el .exe **junto con esa carpeta**, o usa *OBS y respaldo → Exportar*.
- Si abres el programa dos veces, no pasa nada: solo abre el controlador que ya está funcionando.
- Si el puerto 3000 está ocupado por otro programa, usa el 3001 (la ventana negra muestra las direcciones correctas).

Celular / tablet: no ejecutan el programa, pero sí pueden **controlarlo**: con el programa abierto en la PC,
abre en el celular la dirección que aparece en *OBS y respaldo → Controlar desde el celular* (misma WiFi).

### Cómo generar el ejecutable
- Automático (con icono): en GitHub → *Actions* → **Compilar para Windows** → *Run workflow*.
  Al terminar, descarga el zip en *Artifacts*. Si creas un tag `v1.0.1`, se publica como versión descargable.
- Manual: instala [Bun](https://bun.sh) y ejecuta `bun install && bun run build`. Queda en `dist/`.
  (`bun scripts/build.js all` genera también Mac y Linux.)

## Uso para desarrollo (con Node.js)

1. Instala **Node.js 18 o superior** y ejecuta `npm install`
2. `npm start` (o doble clic en `iniciar.bat` en Windows)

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
- Todo se guarda automáticamente en `OverlayStudio-datos/` junto al ejecutable (o en `data/` si usas Node).
- Desde **OBS y respaldo** puedes exportar/importar el estado completo.

## Sobre la conexión con TikTok
Usa la librería [`tiktok-live-connector`](https://github.com/zerodytrash/TikTok-Live-Connector).
La cuenta debe estar **en vivo** para conectar. Si TikTok limita las conexiones, puedes pegar
una API key gratuita de Euler Stream en la pantalla de conexión para mayor estabilidad.
