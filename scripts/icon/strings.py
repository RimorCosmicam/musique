# Draws the icon's strings: opal ridges of sound, three of them plucked. Used by build.sh.
import math, random, sys
BG='#0E0E13'
def mix(a,b,t): return tuple(x+(y-x)*t for x,y in zip(a,b))
def hx(c): return '#%02X%02X%02X'%tuple(max(0,min(255,round(v))) for v in c)
OPAL=[(255,196,221),(255,226,200),(206,246,222),(178,232,246),(196,205,255),(232,200,255)]
MILK=(244,241,238)
def opal(p):
    p=(p%1)*len(OPAL); i=int(p); f=p-i; f=f*f*(3-2*f); return mix(OPAL[i],OPAL[(i+1)%len(OPAL)],f)
HOT={4:[(255,176,46),(255,120,92),(255,206,120),(255,150,190),(255,176,46)],5:[(255,74,48),(255,96,150),(255,132,64),(214,110,255),(255,74,48)],6:[(255,104,180),(186,120,255),(104,190,255),(150,130,255),(255,104,180)]}
def ridge(n, i, bumps, tall):
    """One line's own vibration: uneven peaks crowding the middle, and a faint tremble out to both ends."""
    r = random.Random(1979 + n * 100 + i); peaks = [(r.gauss(.5, .1), r.uniform(.3, 1) ** 1.3, r.uniform(.016, .034) * (10 / bumps) ** .8) for _ in range(bumps)]; w = [(r.uniform(9, 26), r.uniform(0, 6.3)) for _ in range(3)]
    def y(t):
        env = math.exp(-((t - .5) / .19) ** 4); v = sum(h * math.exp(-((t - c) / d) ** 2) for c, h, d in peaks) * env
        still = min(1, t / .08, (1 - t) / .08); return tall * v + (tall * .035 * sum(math.sin(f * 2 * math.pi * t + p) for f, p in w) + tall * .05) * max(0, still)
    pts = [y(j / 320) for j in range(321)]; top = max(pts); want = tall * r.uniform(.72, 1.15); k = want / top; return [p * (k if p > tall * .15 else 1 + (k - 1) * max(0, p) / (tall * .15)) for p in pts]
def strings(n, glow):
    """n: how many lines, fewer for smaller sizes. glow: the light around them instead of the lines."""
    w, tall, bumps, top, low = {10: (7.5, 128, 9, 348, 776), 7: (18, 120, 5, 340, 776), 5: (40, 120, 3, 340, 780)}[n]; mid = n // 2
    defs = b = ''; horizon = [1e9] * 321
    for i in reversed(range(n)):  # nearest first, so what's behind a ridge can be left out
        y0 = top + (low - top) * i / (n - 1); hot = {mid - 1: 6, mid: 5, mid + 1: 4}.get(i); stops = ''
        for s in range(13):
            u = s / 12
            if hot: h = HOT[hot]; q = u * (len(h) - 1); k = min(int(q), len(h) - 2); c = mix(h[k], h[k + 1], q - k); c = mix(MILK, c, .8 if glow else .5 if i == mid else .36)
            else: c = mix(MILK, opal(u * .95 + i * .13 + .10 * math.sin(u * 5 + i)), 1 if glow else .42)
            stops += f'<stop offset="{u:.3f}" stop-color="{hx(c)}"/>'
        defs += f'<linearGradient id="g{i}" gradientUnits="userSpaceOnUse" x1="236" y1="0" x2="788" y2="0">{stops}</linearGradient>'
        ys = [y0 - v for v in ridge(n, i, bumps, tall)]; run, d = [], ''
        for j, y in enumerate(ys + [None]):
            if y is not None and y < horizon[j] - w * .9: run.append(f'{236 + 552 * j / 320:.1f} {y:.1f}')
            else:
                if len(run) > 1: d += 'M' + ' L'.join(run)
                run = []
        horizon = [min(a, y) for a, y in zip(horizon, ys)]
        b += f'<path d="{d}" fill="none" stroke="url(#g{i})" stroke-width="{w * (1.6 if glow and hot else 1)}" stroke-opacity="{(.8 if hot else .42) if glow else 1}" stroke-linecap="round" stroke-linejoin="round"/>'
    return defs, b
def svg(name, box, defs, b): open(name, 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}"><defs>{defs}</defs>{b}</svg>')
out = sys.argv[1]
for where, box in (('mac', '0 0 1024 1024'), ('win', '100 100 824 824')):
    svg(f'{out}/{where}-back.svg', box, '', f'<rect x="100" y="100" width="824" height="824" rx="186" fill="{BG}"/>')
    for kind in (10, 7, 5):
        svg(f'{out}/{where}-{kind}.svg', box, *strings(kind, False)); svg(f'{out}/{where}-{kind}-glow.svg', box, *strings(kind, True))
