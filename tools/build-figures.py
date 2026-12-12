"""Erzeugt assets/figures/*.webp und js/data/figures.js aus den Stellarium-Illustrationen.

Benötigt im Arbeitsordner:
  st_index.json   = skycultures/modern/index.json aus dem Stellarium-Repo
  ill/*.png       = skycultures/modern/illustrations/*.png
  package/data/stars.8.json  (aus dem npm-Paket d3-celestial)
Aufruf: python3 build-figures.py <ztars-Ordner>
"""
import json, os, sys
from PIL import Image, ImageOps
root = sys.argv[1] if len(sys.argv) > 1 else '.'
d = json.load(open('st_index.json'))
stars = {x['id']: x['geometry']['coordinates'] for x in json.load(open('package/data/stars.8.json'))['features']}
COL = (170, 200, 255)
figs = []
for c in d['constellations']:
    if 'image' not in c:
        continue
    con = c['id'].split()[-1]; im = c['image']
    src = Image.open('ill/' + os.path.basename(im['file'])).convert('L')
    sw, sh = im['size']
    alpha = ImageOps.autocontrast(src, cutoff=0.5)          # Helligkeit -> Deckkraft
    out = Image.new('RGBA', src.size, COL + (0,)); out.putalpha(alpha)
    name = os.path.splitext(os.path.basename(im['file']))[0] + '.webp'
    out.save(os.path.join(root, 'assets/figures', name), 'WEBP', quality=78, method=6)
    sx, sy = src.size[0] / sw, src.size[1] / sh
    anchors = []
    for an in im['anchors']:
        ra, dec = stars[an['hip']]
        anchors.append([round(an['pos'][0] * sx, 1), round(an['pos'][1] * sy, 1), round(ra % 360, 3), round(dec, 3)])
    figs.append({'con': con, 'f': name, 'w': src.size[0], 'h': src.size[1], 'a': anchors})
with open(os.path.join(root, 'js/data/figures.js'), 'w') as f:
    f.write("/* Sternbild-Figuren: Illustrationen von Johan Meuris aus Stellarium (Free Art License 1.3)\n"
            " * a = Ankerpunkte [x, y im Bild, RA, Dek J2000] */\nwindow.Z = window.Z || {};\nZ.FIGURES = "
            + json.dumps(figs, separators=(',', ':')) + ";\n")
print(len(figs), 'Figuren')
