"""The icon: a shelf of sleeves seen edge on, with one drawn out and its record showing.
shelf.py <mac|win> <pixels> <out.svg>. Small sizes have fewer, wider spines, set on whole pixels so they stay sharp."""
import sys
CREAM, CORAL, AMBER, PINK, SKY = '#F3EADB', '#F2583A', '#F4B93F', '#F3A6C4', '#9CC9DA'
where, px, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
box = (0, 0, 1024) if where == 'mac' else (100, 100, 824); unit = box[2] / px
snap = (lambda v: box[0] + round((v - box[0]) / unit) * unit) if px <= 64 else (lambda v: v)
inner = px * 824 / box[2]  # how many pixels the tile itself gets
if inner > 60: spines, gap, top, up, r = [(74, SKY), (52, CREAM), (96, AMBER), (118, CORAL), (58, PINK), (84, CREAM), (46, AMBER)], 14, 330, 318, 146
elif inner > 21: spines, gap, top, up, r = [(110, SKY), (110, AMBER), (150, CORAL), (110, PINK), (110, CREAM)], 28, 390, 330, 160
else: spines, gap, top, up, r = [(150, SKY), (200, CORAL), (150, AMBER)], 55, 440, 330, 190
x = 512 - (sum(w for w, _ in spines) + gap * (len(spines) - 1)) / 2; left, pulled, right = '', '', ''
for w, c in spines:
    a, b = snap(x), snap(x + w); x += w + gap
    rect = lambda y: f'<rect x="{a:.2f}" y="{snap(y):.2f}" width="{b - a:.2f}" height="700" fill="{c}"/>'
    if c == CORAL:
        m = (a + b) / 2; pulled = f'<circle cx="{m:.2f}" cy="{up}" r="{r}" fill="{"#2b2631" if inner > 60 else "#4a4254"}"/>'
        if inner > 60: pulled += ''.join(f'<circle cx="{m:.2f}" cy="{up}" r="{k}" fill="none" stroke="#443d4c" stroke-width="7"/>' for k in (112, 84))
        pulled += f'<circle cx="{m:.2f}" cy="{up}" r="{50 if inner > 60 else r * .42:.0f}" fill="{CREAM}"/>' + rect(up)
    elif pulled: right += rect(top)
    else: left += rect(top)
open(out, 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box[0]} {box[1]} {box[2]} {box[2]}"><defs><clipPath id="p"><rect x="100" y="100" width="824" height="824" rx="186"/></clipPath><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d1922"/><stop offset="1" stop-color="#0d0b11"/></linearGradient></defs><g clip-path="url(#p)"><rect width="1024" height="1024" fill="url(#g)"/>{left}{pulled}{right}</g></svg>')
