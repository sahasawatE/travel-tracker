"""Writes public/landmarks/<id>.svg from the drawings in design/source/c_b.py. Run: python3 scripts/export_landmarks.py"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.dont_write_bytecode = True  # leave design/ untouched
sys.path.insert(0, str(ROOT / 'design/source'))
from c_b import INK, P, building, ell, g, ghost, landmark, mountain, palm, pine, tree  # noqa: E402

# Toy units: a tile has radius 34. Every file has the same box, with the standing point in the
# middle and FOOT above the bottom edge, so that shadows and front corners fit. TOY in src/map/render.ts must match.
WIDTH, HEIGHT, FOOT = 64, 68, 20

SHADOW = ell(2, 2, 24, 11, INK, .16)  # as in landmark()
GREEN = '#2fae6e'

TOYS = {
    'chiangmai': landmark('เชียงใหม่'),
    'nan': landmark('น่าน'),
    'loei': landmark('เลย'),
    'khonkaen': landmark('ขอนแก่น'),
    'khaoyai': landmark('เขาใหญ่'),
    'bangkok': landmark('กรุงเทพ'),
    'ayutthaya': landmark('อยุธยา'),
    'kanchanaburi': landmark('กาญจนบุรี'),
    'krabi': landmark('กระบี่'),
    'phuket': landmark('ภูเก็ต'),
    'kohchang': landmark('เกาะช้าง'),
    # shared by many provinces
    'temple': landmark('เชียงราย'),
    'beach': landmark('หัวหิน'),
    'field': landmark('อุบลราชธานี'),
    'mountain': SHADOW + g(mountain(0, 0, 0, 16, 37, '#2fa37c'), x=-2, y=-4)
                + P(pine, -20, 4, .5, '#1f8f6c') + P(pine, 19, 4, .6, '#1f8f6c'),
    'forest': SHADOW + P(pine, -14, -5, .8, '#1f8f6c') + P(tree, 3, -7, .9, '#38b069') + P(pine, 19, -2, .7, '#1f8f6c')
              + P(tree, -8, 6, .65, GREEN) + P(tree, 10, 7, .5, GREEN),
    'city': SHADOW + g(building(-6, -6, 0, 12, 12, 26, '#7f9cff'), x=-6, y=-5)
            + g(building(-5, -5, 0, 11, 11, 16, '#ff8a5c'), x=11, y=-1)
            + g(building(-5, -5, 0, 10, 10, 11, '#ffffff', '#7f9cff'), x=-4, y=7) + P(tree, -20, 3, .5, GREEN),
    # white toys for places not visited yet; the palm stands on islands
    **{f'ghost-{i}': ghost(i) for i in range(5)},
    'ghost-palm': P(palm, 0, 2, .7, '#e3e8fb', '#c3cdef'),
}

if __name__ == '__main__':
    out = ROOT / 'public/landmarks'
    out.mkdir(parents=True, exist_ok=True)
    for name, body in TOYS.items():
        (out / f'{name}.svg').write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{HEIGHT}" '
            f'viewBox="{-WIDTH // 2} {FOOT - HEIGHT} {WIDTH} {HEIGHT}">{body}</svg>\n', encoding='utf-8')
    print(f'{len(TOYS)} files in {out.relative_to(ROOT)}')
