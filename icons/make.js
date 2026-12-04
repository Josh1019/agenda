// Genera los íconos PNG a partir de icons/logo.svg (requiere Playwright).
// Uso: node icons/make.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const svg = fs.readFileSync(path.join(dir, 'logo.svg'), 'utf8');
// Versión "maskable": el glifo al 80 % para que quepa en la zona segura.
const maskable = svg.replace('<g transform="translate(14 -4)">', '<g transform="translate(256 256) scale(.8) translate(-256 -256) translate(14 -4)">');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  for (const [name, size, src] of [['apple-touch-icon.png', 180, svg], ['icon-192.png', 192, svg], ['icon-512.png', 512, svg], ['icon-maskable-512.png', 512, maskable]]) {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${src}`);
    await p.screenshot({ path: path.join(dir, name) });
  }
  await b.close();
})();
