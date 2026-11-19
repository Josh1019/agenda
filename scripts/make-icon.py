"""Genera assets/icon.ico (icono del ejecutable de Windows). Uso: python3 scripts/make-icon.py"""
from PIL import Image, ImageDraw
import os

S = 1024
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
# degradado violeta -> rosa
grad = Image.new('RGBA', (S, S))
gp = grad.load()
for y in range(S):
    for x in range(S):
        t = (x + y) / (2 * S)
        gp[x, y] = (int(139 + (255 - 139) * t), int(123 + (95 - 123) * t), int(255 + (162 - 255) * t), 255)
mask = Image.new('L', (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([24, 24, S - 24, S - 24], radius=230, fill=255)
img.paste(grad, (0, 0), mask)
d = ImageDraw.Draw(img)
# corona blanca
k = S / 64
pts = [(12, 44), (15, 22), (25, 32), (32, 14), (39, 32), (49, 22), (52, 44)]
d.polygon([(x * k, y * k) for x, y in pts], fill=(255, 255, 255, 255))
d.rounded_rectangle([12 * k, 46 * k, 52 * k, 51 * k], radius=1.5 * k, fill=(255, 255, 255, 255))
for cx, cy in [(15, 21), (32, 13), (49, 21)]:
    d.ellipse([(cx - 3) * k, (cy - 3) * k, (cx + 3) * k, (cy + 3) * k], fill=(255, 236, 170, 255))
out = os.path.join(os.path.dirname(__file__), '..', 'assets', 'icon.ico')
os.makedirs(os.path.dirname(out), exist_ok=True)
img.save(out, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
img.resize((256, 256), Image.LANCZOS).save(out.replace('.ico', '.png'))
print('ok', out)
