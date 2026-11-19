/**
 * Compila Overlay Studio en un solo archivo ejecutable por sistema operativo.
 * Uso:  bun scripts/build.js            (todas las plataformas)
 *       bun scripts/build.js windows    (solo una)
 * Resultado en la carpeta dist/
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const GEN = path.join(ROOT, 'build', 'assets.gen.js');
const DIST = path.join(ROOT, 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2' };

// 1) Incrustar la carpeta public/ dentro de un módulo JS
const files = {};
(function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f);
    if (fs.statSync(full).isDirectory()) { walk(full); continue; }
    const rel = '/' + path.relative(PUBLIC, full).split(path.sep).join('/');
    files[rel] = { type: TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', data: fs.readFileSync(full).toString('base64') };
  }
})(PUBLIC);
fs.mkdirSync(path.dirname(GEN), { recursive: true });
fs.writeFileSync(GEN, 'module.exports = ' + JSON.stringify({ files }) + ';\n');
console.log(`Archivos incrustados: ${Object.keys(files).length}`);

// 2) Compilar con Bun para cada plataforma
const TARGETS = {
  windows: ['bun-windows-x64', 'OverlayStudio-Windows.exe'],
  mac: ['bun-darwin-arm64', 'OverlayStudio-Mac-AppleSilicon'],
  'mac-intel': ['bun-darwin-x64', 'OverlayStudio-Mac-Intel'],
  linux: ['bun-linux-x64', 'OverlayStudio-Linux'],
};
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(TARGETS);
fs.mkdirSync(DIST, { recursive: true });
try {
  for (const k of wanted) {
    const [target, out] = TARGETS[k] || [];
    if (!target) { console.error('Plataforma desconocida:', k); continue; }
    console.log(`\n→ ${k} (${target})`);
    execSync(`bun build "${path.join(ROOT, 'server.js')}" --compile --minify --target=${target} --outfile "${path.join(DIST, out)}"`, { stdio: 'inherit', cwd: ROOT });
  }
} finally {
  fs.rmSync(GEN, { force: true }); // en desarrollo se sigue usando la carpeta public/
}
console.log('\nListo. Ejecutables en dist/');
