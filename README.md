# Overlay Studio — Premiación · Confesiones · Baúl de los recuerdos

Controlador + overlays para **OBS**, conectados en tiempo real al **LIVE de TikTok**
(comentarios, tap-taps, regalos, follows y shares). Todo el estado se guarda en disco.

## Uso rápido (sin instalar nada)

Descarga **un solo archivo** según tu computadora y haz doble clic:

| Sistema | Archivo |
|---|---|
| Windows | `OverlayStudio-Windows.exe` |
| Mac (M1/M2/M3/M4) | `OverlayStudio-Mac-AppleSilicon` |
| Mac (Intel) | `OverlayStudio-Mac-Intel` |
| Linux | `OverlayStudio-Linux` |

- Se abre una ventana negra (**no la cierres**: es el programa) y el controlador aparece en el navegador.
- Junto al archivo se crea la carpeta `OverlayStudio-datos` con todo lo guardado (categorías, fotos, progreso). Para llevarte tu configuración a otra PC, copia el programa **junto con esa carpeta**.
- **Windows:** si sale "Windows protegió su PC", pulsa *Más información → Ejecutar de todas formas*.
- **Mac:** la primera vez haz clic derecho → *Abrir* → *Abrir*. Si dice que está dañado, en Terminal: `xattr -cr ~/Downloads/OverlayStudio-Mac-*` y vuelve a abrirlo.
- **Celular / tablet:** no pueden ejecutar el programa, pero sí **controlarlo**: con el programa abierto en la PC, abre en el celular la dirección de *OBS y respaldo → Controlar desde el celular* (misma WiFi).

### Cómo generar los ejecutables
- Automático: en GitHub → *Actions* → **Compilar ejecutables** → *Run workflow* (o crea un tag `v1.0.0` para publicar una versión con los archivos).
- Manual: instala [Bun](https://bun.sh) y ejecuta `bun install && bun run build`. Quedan en `dist/`.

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
