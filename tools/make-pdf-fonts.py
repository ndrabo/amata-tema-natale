# -*- coding: utf-8 -*-
"""0.8.7 "Scarica il PDF": every font file the PDF uses, and the coverage table, made ONCE at build time.

Why a separate set of files:
  1. pdfkit (inside pdfmake) cannot read the plugin's WOFF2 files: fontkit 3.0's WOFF2 reader fails on them
     ("Offset is outside the bounds of the DataView" while subsetting, tested 2026-12-10 on Poppins, DM Serif
     Display and a Noto Sans Math cut). It reads WOFF (zlib) without trouble. So every PDF font is written here
     as WOFF, into plugin/assets/print/pdf-fonts/, fetched only when a reader clicks "Scarica il PDF".
  2. pdfkit has no per-glyph font fallback: a run of text is drawn in ONE font. The PDF code splits every string
     into runs by which font has each character, so this script writes the table of which characters each file
     has (frontend/src/ui/pdf/coverage.ts) and each file's vertical metrics.
  3. Poppins and DM Serif Display have no prime marks, arrows or "less than or equal" (′ ″ ↗ ↘ ≤), and the shipped
     Noto Sans Symbols 2 file is 382 KB for eight glyphs: two small subsets are cut here, from OFL fonts in
     node_modules (build machine only; nothing of fontTools runs in the browser).

Files written (all OFL; the licence texts ship beside them as OFL-*.txt, plus the plugin's licenses/ folder):
  text faces, the same glyphs as the screen (format change only, WOFF2 -> WOFF):
    poppins-400/500/600-normal-latin(-ext).woff, dmserifdisplay-400-normal-latin(-ext).woff
  wheel (SVG text keeps each font's OWN vertical metrics, as the browser draws the screen wheel):
    amata-tn-pdf-wheel-500 / -600   'Amata TN Symbols' (a variable font) fixed at 500 and 600, the wheel's weights
    amata-tn-pdf-symbols-math       the plugin's own math-symbol subset (∠ ⊗ ⊻ ⊼ ⦨ …)
    amata-tn-pdf-symbols2           Noto Sans Symbols 2 subset (the Sun, the star mark, aspect squares)
    amata-tn-pdf-math               Noto Sans Math subset (primes, arrows, ≤)
  text runs (the four symbol sources merged into one font per weight, its line metrics set SMALLER than
  Poppins' (875/-292 vs 1050/-350), so a glyph inside a line of Poppins neither grows the line nor drops its
  baseline: pdfmake sets a line's baseline at its tallest ascender, and Noto Symbols' is 1480):
    amata-tn-pdf-glyphs-400 / -500

Usage: python tools/make-pdf-fonts.py        (fontTools on the build machine; not -I: fontTools is a user package)
"""
import io
import json
import os
import sys

from fontTools.ttLib import TTFont
from fontTools import subset

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..'))
NM = os.path.join(ROOT, 'frontend', 'node_modules', '@fontsource')
SRC_FONTS = os.path.join(ROOT, 'frontend', 'src', 'theme', 'fonts')        # the files vite copies to dist/assets
OUT_DIR = os.path.join(ROOT, 'plugin', 'assets', 'print', 'pdf-fonts')
OUT_TS = os.path.join(ROOT, 'frontend', 'src', 'ui', 'pdf', 'coverage.ts')
FLAVOR = 'woff'

NSS2 = os.path.join(NM, 'noto-sans-symbols-2', 'files', 'noto-sans-symbols-2-symbols-400-normal.woff2')
MATH = os.path.join(NM, 'noto-sans-math', 'files', 'noto-sans-math-latin-400-normal.woff2')

# Every non-Latin character the plugin can print (grep of frontend/src without compat/, 2026-12-10), plus the
# planet, sign and aspect blocks whole, so a later glyph change does not fall into a hole. Kept narrow: these
# files are fetched at the click, on phones too.
WANT = {0x2013, 0x2014, 0x2018, 0x2019, 0x2021, 0x2026, 0x2027, 0x2032, 0x2033, 0x2192, 0x2197, 0x2198, 0x2212,
        0x2220, 0x2264, 0x2265, 0x226C, 0x2293, 0x2297, 0x22BB, 0x22BC, 0x25A1, 0x25B3, 0x2605, 0x2713, 0x2731,
        0x29A8}
for a, b in [(0x2609, 0x2653), (0x26B3, 0x26BC), (0x2BD0, 0x2BFF)]:
    WANT.update(range(a, b + 1))

TEXT_SRC = {
    'p400': ['poppins-400-normal-latin', 'poppins-400-normal-latin-ext'],
    'p500': ['poppins-500-normal-latin', 'poppins-500-normal-latin-ext'],
    'p600': ['poppins-600-normal-latin', 'poppins-600-normal-latin-ext'],
    'dm': ['dmserifdisplay-400-normal-latin', 'dmserifdisplay-400-normal-latin-ext'],
}
TEXT_FACES = {k: [f'{n}.{FLAVOR}' for n in v] for k, v in TEXT_SRC.items()}
# the wheel's symbol chain, in order ('amata-tn-pdf-wheel' = the -500/-600 pair)
WHEEL_CHAIN = ['amata-tn-pdf-wheel', f'amata-tn-pdf-symbols-math.{FLAVOR}', f'amata-tn-pdf-symbols2.{FLAVOR}',
               f'amata-tn-pdf-math.{FLAVOR}']
GLYPHS = 'amata-tn-pdf-glyphs'


def out(name):
    return os.path.join(OUT_DIR, name)


def cmap(path):
    return set(TTFont(path).getBestCmap())


def save(f, name):
    f.flavor = FLAVOR
    f.save(out(name))
    return out(name)


def cut(src, keep, name):
    opts = subset.Options()
    opts.layout_features = []          # plain glyphs: no shaping needed for single symbols
    opts.drop_tables += ['MATH', 'GSUB', 'GPOS', 'GDEF']
    opts.name_IDs = ['*']              # keep the copyright and licence names
    opts.notdef_outline = True
    f = TTFont(src)
    s = subset.Subsetter(opts)
    s.populate(unicodes=sorted(keep))
    s.subset(f)
    return cmap(save(f, name))


def static(src, wght):
    from fontTools.varLib import instancer
    f = instancer.instantiateVariableFont(TTFont(src), {'wght': wght})
    for tag in ['STAT', 'MVAR', 'HVAR']:
        if tag in f:
            del f[tag]
    return f


def glyph_font(wght):
    """Merge the four symbol sources into one static font with line metrics inside Poppins'."""
    from fontTools.merge import Merger, Options
    tmp = []
    srcs = [static(os.path.join(SRC_FONTS, 'amata-tn-symbols.woff2'), wght),
            TTFont(out(WHEEL_CHAIN[1])), TTFont(out(WHEEL_CHAIN[2])), TTFont(out(WHEEL_CHAIN[3]))]
    for i, t in enumerate(srcs):
        t.flavor = None
        for tag in ['GSUB', 'GPOS', 'GDEF', 'MATH', 'FFTM', 'STAT', 'meta', 'vhea', 'vmtx', 'gasp', 'cvt ', 'fpgm', 'prep']:
            if tag in t:
                del t[tag]
        p = os.path.join(os.environ.get('TEMP', '.'), f'amata-tn-pdf-merge-{wght}-{i}.ttf')
        t.save(p)
        tmp.append(p)
    f = Merger(options=Options()).merge(tmp)
    for p in tmp:
        os.remove(p)
    f['hhea'].ascent, f['hhea'].descent, f['hhea'].lineGap = 875, -292, 0
    f['OS/2'].sTypoAscender, f['OS/2'].sTypoDescender, f['OS/2'].sTypoLineGap = 875, -292, 0
    f['OS/2'].usWinAscent, f['OS/2'].usWinDescent = 875, 292
    f['name'].setName(f'Amata TN PDF Glyphs {wght}', 4, 3, 1, 0x409)
    return f


def ranges(cps):
    res, start, prev = [], None, None
    for c in sorted(cps):
        if start is None:
            start = prev = c
        elif c == prev + 1:
            prev = c
        else:
            res.append((start, prev)); start = prev = c
    if start is not None:
        res.append((start, prev))
    return res


def metrics(path):
    t = TTFont(path)
    k = 1000 / t['head'].unitsPerEm
    return [round(t['hhea'].ascent * k), round(t['hhea'].descent * k)]


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for old in os.listdir(OUT_DIR):            # a clean set: nothing left from an earlier format
        if old.endswith(('.woff', '.woff2', '.ttf')):
            os.remove(out(old))

    for files in TEXT_SRC.values():            # the text faces: format change only
        for n in files:
            save(TTFont(os.path.join(SRC_FONTS, n + '.woff2')), f'{n}.{FLAVOR}')
    save(TTFont(os.path.join(SRC_FONTS, 'amata-tn-symbols-math.woff2')), WHEEL_CHAIN[1])

    sym = os.path.join(SRC_FONTS, 'amata-tn-symbols.woff2')
    have = cmap(sym) | cmap(out(WHEEL_CHAIN[1]))
    got2 = cut(NSS2, (WANT & cmap(NSS2)) - have, WHEEL_CHAIN[2])
    math = cmap(MATH)
    keepm = ((WANT & math) - have - got2) | ({0x2032, 0x2033, 0x2197, 0x2198, 0x2264} & math)
    gotm = cut(MATH, keepm, WHEEL_CHAIN[3])
    for c in '′″↗↘≤':
        assert ord(c) in gotm, f'{c} missing from the math subset'
    for w in (500, 600):
        save(static(sym, w), f'amata-tn-pdf-wheel-{w}.{FLAVOR}')
    for w in (400, 500):
        save(glyph_font(w), f'{GLYPHS}-{w}.{FLAVOR}')

    cov, met = {}, {}
    for files in TEXT_FACES.values():
        for f in files:
            cov[f] = ranges(cmap(out(f)))
            met[f] = metrics(out(f))
    cov[WHEEL_CHAIN[0]] = ranges(cmap(out(f'amata-tn-pdf-wheel-500.{FLAVOR}')))
    met[WHEEL_CHAIN[0]] = metrics(out(f'amata-tn-pdf-wheel-500.{FLAVOR}'))
    for f in WHEEL_CHAIN[1:]:
        cov[f] = ranges(cmap(out(f)))
        met[f] = metrics(out(f))
    cov[GLYPHS] = ranges(cmap(out(f'{GLYPHS}-400.{FLAVOR}')))
    met[GLYPHS] = metrics(out(f'{GLYPHS}-400.{FLAVOR}'))
    assert cmap(out(f'{GLYPHS}-400.{FLAVOR}')) == cmap(out(f'{GLYPHS}-500.{FLAVOR}'))
    assert cmap(out(f'amata-tn-pdf-wheel-500.{FLAVOR}')) == cmap(out(f'amata-tn-pdf-wheel-600.{FLAVOR}')) == cmap(sym)
    for c in '′″↗↘≤☉★□△':
        assert ord(c) in cmap(out(f'{GLYPHS}-400.{FLAVOR}')), f'{c} missing from the text glyph font'

    lines = [
        '/* GENERATED by tools/make-pdf-fonts.py: do not edit. Which characters each PDF font has, as ranges, so the',
        ' * PDF code can split text into runs per font (pdfkit has no per-glyph fallback), and each font\'s hhea',
        ' * [ascender, descender] per 1000 units. Every file lives in assets/print/pdf-fonts/. */',
        f'export const TEXT_FACES = {json.dumps(TEXT_FACES)} as const;',
        f'export const WHEEL_CHAIN = {json.dumps(WHEEL_CHAIN)} as const;',
        f'export const FLAVOR = {json.dumps(FLAVOR)};',
        'export const COVERAGE: Readonly<Record<string, ReadonlyArray<readonly [number, number]>>> = {',
    ]
    for f, r in cov.items():
        lines.append(f'  {json.dumps(f)}: {json.dumps([list(x) for x in r], separators=(",", ":"))},')
    lines.append('};')
    lines.append('export const METRICS: Readonly<Record<string, readonly [number, number]>> = {')
    for f, m in met.items():
        lines.append(f'  {json.dumps(f)}: [{m[0]}, {m[1]}],')
    lines.append('};')
    with open(OUT_TS, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write('\n'.join(lines) + '\n')

    total = 0
    for name in sorted(os.listdir(OUT_DIR)):
        if name.endswith('.' + FLAVOR):
            p = out(name)
            total += os.path.getsize(p)
            print(f'{name}: {os.path.getsize(p)} bytes, {len(cmap(p))} characters, hhea {metrics(p)}')
    print(f'total {total} bytes; wrote {OUT_TS}')


if __name__ == '__main__':
    main()
