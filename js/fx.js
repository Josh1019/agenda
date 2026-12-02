// Pauta — efectos: vibración, confeti SVG, puntos flotantes y contadores.
const NS = 'http://www.w3.org/2000/svg';
export const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- vibración ---------- */
// iPhone no expone navigator.vibrate; Safari 18 sí vibra al tocar un interruptor nativo.
let hapticLabel = null;
export function haptic(strong = false) {
  try {
    if (navigator.vibrate) { navigator.vibrate(strong ? [12, 40, 18] : 10); return; }
    if (!hapticLabel) {
      hapticLabel = document.createElement('label');
      hapticLabel.setAttribute('aria-hidden', 'true');
      hapticLabel.style.cssText = 'position:fixed;left:-100px;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      input.tabIndex = -1;
      hapticLabel.appendChild(input);
      document.body.appendChild(hapticLabel);
    }
    hapticLabel.click();
    if (strong) setTimeout(() => hapticLabel.click(), 90);
  } catch { /* sin vibración */ }
}

/* ---------- capa de efectos ---------- */
let layer = null;
function fxLayer() {
  if (layer && document.body.contains(layer)) return layer;
  layer = document.createElementNS(NS, 'svg');
  layer.setAttribute('class', 'fx-layer');
  layer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(layer);
  return layer;
}

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
export const palette = () => [css('--work'), css('--personal'), css('--money'), css('--ok'), css('--danger')];

// Explosión de confeti desde un punto (x, y en píxeles de la ventana).
export function burst(x, y, { colors = palette(), count = 18, spread = 90, power = 1 } = {}) {
  if (reduced()) return;
  const svg = fxLayer();
  for (let i = 0; i < count; i++) {
    const shape = document.createElementNS(NS, i % 3 === 0 ? 'circle' : 'rect');
    const c = colors[i % colors.length];
    if (shape.tagName === 'circle') { shape.setAttribute('r', 3 + Math.random() * 2); }
    else { shape.setAttribute('width', 5 + Math.random() * 4); shape.setAttribute('height', 3 + Math.random() * 2); shape.setAttribute('rx', 1); }
    shape.setAttribute('fill', c);
    shape.setAttribute('x', 0); shape.setAttribute('y', 0);
    svg.appendChild(shape);
    const ang = (-90 + (Math.random() * 2 - 1) * spread) * (Math.PI / 180);
    const dist = (40 + Math.random() * 70) * power;
    const dx = Math.cos(ang) * dist;
    const dy = Math.sin(ang) * dist;
    const rot = (Math.random() * 2 - 1) * 540;
    const dur = 700 + Math.random() * 450;
    shape.animate([
      { transform: `translate(${x}px, ${y}px) rotate(0deg) scale(0.6)`, opacity: 1 },
      { transform: `translate(${x + dx}px, ${y + dy}px) rotate(${rot / 2}deg) scale(1)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${x + dx * 1.15}px, ${y + dy + 60 * power}px) rotate(${rot}deg) scale(0.8)`, opacity: 0 },
    ], { duration: dur, easing: 'cubic-bezier(.15,.7,.3,1)', fill: 'forwards' }).onfinish = () => shape.remove();
  }
}

// Lluvia de confeti a lo ancho de la pantalla (meta cumplida, nivel nuevo).
export function rain(count = 46) {
  if (reduced()) return;
  const svg = fxLayer();
  const W = innerWidth, H = innerHeight;
  const colors = palette();
  for (let i = 0; i < count; i++) {
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('width', 6 + Math.random() * 5); r.setAttribute('height', 3 + Math.random() * 3); r.setAttribute('rx', 1);
    r.setAttribute('fill', colors[i % colors.length]);
    svg.appendChild(r);
    const x0 = Math.random() * W;
    const drift = (Math.random() * 2 - 1) * 80;
    const delay = Math.random() * 350;
    r.animate([
      { transform: `translate(${x0}px, -20px) rotate(0deg)`, opacity: 1 },
      { transform: `translate(${x0 + drift}px, ${H * 0.55}px) rotate(${360 + Math.random() * 360}deg)`, opacity: 1, offset: 0.7 },
      { transform: `translate(${x0 + drift * 1.4}px, ${H * 0.85}px) rotate(${720}deg)`, opacity: 0 },
    ], { duration: 1500 + Math.random() * 700, delay, easing: 'cubic-bezier(.25,.6,.35,1)', fill: 'both' }).onfinish = () => r.remove();
  }
}

// "+15" que sube y se desvanece.
export function floatText(x, y, text, color = css('--ok')) {
  const el = document.createElement('div');
  el.className = 'float-pts';
  el.textContent = text;
  el.style.color = color;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  document.body.appendChild(el);
  const anim = el.animate([
    { transform: 'translate(-50%, -50%) scale(0.6)', opacity: 0 },
    { transform: 'translate(-50%, -110%) scale(1.15)', opacity: 1, offset: 0.25 },
    { transform: 'translate(-50%, -260%) scale(1)', opacity: 0 },
  ], { duration: reduced() ? 600 : 1100, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
  anim.onfinish = () => el.remove();
}

// Cuenta de un número a otro con suavizado.
export function countUp(el, to, { from = 0, ms = 900, format = (n) => Math.round(n).toLocaleString() } = {}) {
  if (reduced() || from === to) { el.textContent = format(to); return; }
  const t0 = performance.now();
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const step = (now) => {
    const t = Math.min(1, (now - t0) / ms);
    el.textContent = format(from + (to - from) * ease(t));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export const center = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
