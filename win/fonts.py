# Makes the app's fonts from open-licence ones (SIL OFL), since Windows has no Futura or Avenir. Needs fonttools.
# fonts.py <folder>            the fonts the app ships with
# fonts.py <folder> --compare  a picture of the candidates for headings
import sys, os, time, urllib.request, urllib.parse
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
COMMIT = '2aa2768a1ab6a957bc7a6623038282a862777038'; out = sys.argv[1]; os.makedirs(out, exist_ok=True)
def get(p):
    f = os.path.join(out, 'src-' + os.path.basename(p))
    for n in range(6):
        if os.path.exists(f): break
        try: urllib.request.urlretrieve(f'https://raw.githubusercontent.com/google/fonts/{COMMIT}/ofl/{urllib.parse.quote(p)}', f)
        except OSError:
            if n == 5: raise
            time.sleep(2 ** n)
    return f
def make(src, weight, family, name, squeeze=1.0):
    f = TTFont(get(src))
    if 'fvar' in f: f = instancer.instantiateVariableFont(f, {'wght': weight})
    if squeeze != 1:
        gs, glyf, hmtx = f.getGlyphSet(), f['glyf'], f['hmtx']; new = {}
        for g in f.getGlyphOrder():
            rec = DecomposingRecordingPen(gs); gs[g].draw(rec); pen = TTGlyphPen(None); rec.replay(TransformPen(pen, (squeeze, 0, 0, 1, 0, 0))); new[g] = pen.glyph()
        for g, v in new.items(): glyf[g] = v; v.recalcBounds(glyf); w, _ = hmtx[g]; hmtx[g] = (round(w * squeeze), getattr(v, 'xMin', 0) or 0)
        for t in ('fpgm', 'prep', 'cvt ', 'gasp', 'HVAR', 'MVAR'):
            if t in f: del f[t]
        def scale(st):
            for lk in st.table.LookupList.Lookup if st.table.LookupList else []:
                for s in lk.SubTable: walk(s)
        def walk(o, seen=None):
            seen = seen if seen is not None else set()
            if id(o) in seen or not hasattr(o, '__dict__'): return
            seen.add(id(o))
            for k, v in vars(o).items():
                if k in ('XAdvance', 'XPlacement', 'XCoordinate') and isinstance(v, int): setattr(o, k, round(v * squeeze))
                elif isinstance(v, list): [walk(x, seen) for x in v]
                else: walk(v, seen)
        if 'GPOS' in f: scale(f['GPOS'])
    n = f['name']; n.names = [r for r in n.names if r.nameID in (0, 5, 13, 14)]
    for i, v in ((1, family), (2, 'Regular'), (3, f'{family} {weight}'), (4, f'{family} {weight}'), (6, f'{family.replace(" ", "")}-{weight}'), (16, family), (17, str(weight))): n.setName(v, i, 3, 1, 0x409)
    f['OS/2'].usWeightClass = weight; f['OS/2'].fsSelection = f['OS/2'].fsSelection & ~0x21 | 0x40; f['head'].macStyle = 0
    p = os.path.join(out, name); f.save(p); return p
if '--compare' in sys.argv:
    from PIL import Image, ImageDraw, ImageFont
    c = [('Jost 900 x.76', make('jost/Jost[wght].ttf', 900, 'A', 'a.ttf', .76)), ('League Spartan 900 x.72', make('leaguespartan/LeagueSpartan[wght].ttf', 900, 'B', 'b.ttf', .72)), ('Barlow Condensed 900', get('barlowcondensed/BarlowCondensed-Black.ttf')), ('Sofia Sans XC 900 x1.2', make('sofiasansextracondensed/SofiaSansExtraCondensed[wght].ttf', 900, 'D', 'd.ttf', 1.2))]
    im = Image.new('RGB', (1300, 820), '#f3e6cb'); d = ImageDraw.Draw(im)
    for i, (n, p) in enumerate(c):
        y = 14 + i * 200; d.text((20, y), 'The Heron Takes the Ferry', font=ImageFont.truetype(p, 92), fill='#12403f'); d.text((20, y + 100), 'Play the keys  Sixteen Keys, One Door  98.4%', font=ImageFont.truetype(p, 44), fill='#12403f'); d.text((20, y + 158), n, font=ImageFont.truetype(get('barlowcondensed/BarlowCondensed-SemiBold.ttf'), 20), fill='#e8502a')
    im.save(os.path.join(out, 'compare.png'))
