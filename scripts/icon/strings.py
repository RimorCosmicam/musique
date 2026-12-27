# Draws the icon's strings: opal along each line, three of them plucked. Used by build.sh.
import math, sys
BG='#0E0E13'
def mix(a,b,t): return tuple(x+(y-x)*t for x,y in zip(a,b))
def hx(c): return '#%02X%02X%02X'%tuple(max(0,min(255,round(v))) for v in c)
OPAL=[(255,196,221),(255,226,200),(206,246,222),(178,232,246),(196,205,255),(232,200,255)]
MILK=(244,241,238)
def opal(p):
    p=(p%1)*len(OPAL); i=int(p); f=p-i; f=f*f*(3-2*f); return mix(OPAL[i],OPAL[(i+1)%len(OPAL)],f)
HOT={4:[(255,176,46),(255,120,92),(255,206,120),(255,150,190),(255,176,46)],5:[(255,74,48),(255,96,150),(255,132,64),(214,110,255),(255,74,48)],6:[(255,104,180),(186,120,255),(104,190,255),(150,130,255),(255,104,180)]}
def wave(i, t, kind):
    """A note sounding through the strings, with a little of its octave: still at both ends, strongest on the plucked three."""
    f = {11: 6, 7: 4, 5: 3}[kind]; p = 2 * math.pi * f * (t - .5) - (i - 5) * .22
    return (math.cos(p) + .14 * math.cos(2 * p + 1.2)) * math.exp(-((t - .5) / .27) ** 2) * math.sin(math.pi * t) ** .5 * math.exp(-((i - 5) / 2.7) ** 2)
def strings(kind, glow):
    """kind: how many strings, for ever smaller sizes. glow: the light around them instead of the lines."""
    rows, gap, w, lift, sheen = {11: (range(11), 56, 12, 52, .85), 7: ([1, 3, 4, 5, 6, 7, 9], 56, 24, 52, .7), 5: ([2, 4, 5, 6, 8], 138, 54, 58, .6)}[kind]
    defs = b = ''
    for n, i in enumerate(rows):
        y0 = 802 - i * 56 if kind != 5 else 830 - n * 138; stops = ''
        for s in range(13):
            u = s / 12
            if i in HOT:
                h = HOT[i]; q = u * (len(h) - 1); k = min(int(q), len(h) - 2); c = mix(h[k], h[k + 1], q - k)
                if not glow: c = mix(c, MILK, .22 * max(0, math.sin(u * math.pi * 3 + i)) ** 4)
            else:
                c = mix(MILK, opal(u * .95 + i * .13 + .10 * math.sin(u * 5 + i)), 1 if glow else sheen)
                if not glow: c = mix(c, (255, 255, 255), .5 * max(0, math.sin(u * math.pi * 2.5 + i * .8)) ** 8)
            stops += f'<stop offset="{u:.3f}" stop-color="{hx(c)}"/>'
        defs += f'<linearGradient id="g{i}" gradientUnits="userSpaceOnUse" x1="240" y1="0" x2="784" y2="0">{stops}</linearGradient>'
        pts = [f'{240 + 544 * t:.1f} {y0 - lift * wave(i, t, kind):.1f}' for t in (j / 240 for j in range(241))]
        b += f'<path d="M{" L".join(pts)}" fill="none" stroke="url(#g{i})" stroke-width="{w * (1.5 if glow and i in HOT else 1)}" stroke-opacity="{(1 if i in HOT else .42) if glow else 1}" stroke-linecap="round" stroke-linejoin="round"/>'
    return defs, b
def svg(name, box, defs, b): open(name, 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}"><defs>{defs}</defs>{b}</svg>')
out = sys.argv[1]
for where, box in (('mac', '0 0 1024 1024'), ('win', '100 100 824 824')):
    svg(f'{out}/{where}-back.svg', box, '', f'<rect x="100" y="100" width="824" height="824" rx="186" fill="{BG}"/>')
    for kind in (11, 7, 5):
        svg(f'{out}/{where}-{kind}.svg', box, *strings(kind, False)); svg(f'{out}/{where}-{kind}-glow.svg', box, *strings(kind, True))
