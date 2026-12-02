# Genera los íconos de Pauta: tres trazos (trabajo, personal, finanzas) sobre tinta.
import sys
from PIL import Image, ImageDraw

def icon(size, pad_ratio=0.0):
    S = size * 4
    img = Image.new('RGB', (S, S), (18, 20, 27))
    d = ImageDraw.Draw(img)
    # degradado sutil
    for y in range(S):
        t = y / S
        c = (int(24 - 8 * t), int(27 - 8 * t), int(38 - 10 * t))
        d.line([(0, y), (S, y)], fill=c)
    inner = S * (1 - 2 * pad_ratio)
    ox = S * pad_ratio
    h = inner * 0.095
    gap = inner * 0.085
    x0 = ox + inner * 0.25
    bars = [((124, 136, 255), 0.50), ((67, 201, 160), 0.34), ((226, 181, 101), 0.42)]
    total = 3 * h + 2 * gap
    y = ox + (inner - total) / 2
    for col, w in bars:
        d.rounded_rectangle([x0, y, x0 + inner * w, y + h], radius=h / 2, fill=col)
        y += h + gap
    # punto de "hoy"
    r = h * 0.55
    cx, cy = x0 + inner * 0.50 + inner * 0.07, ox + (inner - total) / 2 + h / 2
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(241, 242, 246))
    return img.resize((size, size), Image.LANCZOS)

out = sys.argv[1]
icon(180).save(f'{out}/apple-touch-icon.png')
icon(192).save(f'{out}/icon-192.png')
icon(512).save(f'{out}/icon-512.png')
icon(512, pad_ratio=0.1).save(f'{out}/icon-maskable-512.png')
