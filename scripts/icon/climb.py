"""The icon: three notes climbing, as they look on Musique's timeline.
climb.py <mac|win> <pixels> <out.svg>. Small sizes sit on whole pixels, with every note and step the same, so they stay sharp."""
import sys
where, px, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
box = (0, 1024) if where == 'mac' else (100, 824); unit = box[1] / px
whole = (lambda v: max(1, round(v / unit)) * unit) if px <= 64 else (lambda v: v)
wide, high, over, up = whole(232), whole(144), whole(174), whole(166)
if up <= high: up = high + unit  # always a gap between one note and the next
snap = (lambda v: box[0] + round((v - box[0]) / unit) * unit) if px <= 64 else (lambda v: v)
x, y = snap(512 - (wide + 2 * over) / 2), snap(512 - (high + 2 * up) / 2)
notes = ''.join(f'<rect x="{x + over * i:.2f}" y="{y + up * (2 - i):.2f}" width="{wide:.2f}" height="{high:.2f}" fill="{c}"/>' for i, c in enumerate(('#F4573A', '#F6BC3F', '#F6EEDF')))
open(out, 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box[0]} {box[0]} {box[1]} {box[1]}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f1e20"/><stop offset="1" stop-color="#0e0d0f"/></linearGradient></defs><rect x="100" y="100" width="824" height="824" rx="186" fill="url(#g)"/>{notes}</svg>')
