"""Draws the hero: a cube of dots with one slice drawn out into an answer."""
import math, random

N, S = 11, 41.0
def at(x, y, z, ox=208, oy=352):
    """Isometric: x runs down-right, y down-left, z up."""
    return ox + (x - y) * S * 0.62 * .72, oy + (x + y) * S * 0.36 * .72 - z * S * .72
def path(points): return "M" + "L".join(f"{x:.1f},{y:.1f}" for x, y in points)
def dots(points): return "".join(f"M{x:.1f} {y:.1f}h0" for x, y in points)

def draw():
    rng = random.Random(7)
    lift, cut = 3.6, 6           # the slice is layer `cut` and up, raised by `lift`
    out = []
    def block(z0, z1, dz, cls):
        a = lambda x, y, z: at(x, y, z + dz)
        faces = [[a(0, 0, z1), a(N, 0, z1), a(N, N, z1), a(0, N, z1)], [a(0, N, z0), a(N, N, z0), a(N, N, z1), a(0, N, z1)], [a(N, 0, z0), a(N, N, z0), a(N, N, z1), a(N, 0, z1)]]
        out.extend(f'<path class="{cls}" d="{path(f)}Z"/>' for f in faces)
        return a
    a = block(0, cut, 0, "art-face")
    dim, mid = [], []
    for i in range(N):
        for j in range(N):
            (mid if rng.random() < .75 else dim).append(a(i + .5, j + .5, cut))
        for z in range(cut):
            for p, chance in ((a(i + .5, N, z + .5), .7), (a(N, i + .5, z + .5), .45)): (mid if rng.random() < chance else dim).append(p)
    out += [f'<path class="art-dots d-b" d="{dots(dim)}"/>', f'<path class="art-dots d-a" d="{dots(mid)}"/>']
    a = block(cut, cut + 1, lift, "art-slab")
    lit = [a(i + .5, j + .5, cut + 1) for i in range(N) for j in range(N)] + [a(i + .5, N, cut + .5) for i in range(N)] + [a(N, i + .5, cut + .5) for i in range(N)]
    # Threads from the cube up into the slice, then from the slice into the card.
    for k in range(3):
        lines = []
        for i in range(k, N, 3):
            for j in (N, N - 4):
                x, y = at(i + .5, j - .2, cut); lines.append(f"M{x:.1f} {y:.1f}V{y - lift * S * .72:.1f}")
        out.append(f'<g class="art-flow"><path class="f{k}" d="{"".join(lines)}"/></g>')
    out.append(f'<path class="art-bright" d="{dots(lit)}"/>')
    rows = [("Engineering", "118,180"), ("Sales", "103,400"), ("Marketing", "88,778"), ("HR", "87,750")]
    for k in range(3):
        lines = []
        for i in range(k, N * 2, 3):
            x, y = a(i / 2 + .3, .6, cut + 1); ty = 128 + (i % 4) * 46 + i
            lines.append(f"M{x:.1f} {y:.1f}C{x + 20:.1f} {y - 70:.1f} {330 - i * 3:.1f} {ty:.1f} 372 {ty:.1f}")
        out.append(f'<g class="art-flow"><path class="f{k}" d="{"".join(lines)}"/></g>')
    out.append('<path class="art-card" d="M388 24H676V268L660 284H372V40Z"/><path class="art-rule" d="M372 82H676M390 130H658M390 180H658M390 230H658"/><g class="art-text"><text class="t-head" x="392" y="60">avg salary</text>')
    for n, (k, v) in enumerate(rows): out.append(f'<text class="t-key" x="392" y="{114 + n * 50}">{k}</text><text class="t-val" x="658" y="{114 + n * 50}" text-anchor="end">{v}</text>')
    out.append("</g>")
    return '<svg class="hero-art" viewBox="0 0 690 600" role="img" aria-labelledby="art-t"><title id="art-t">A cube of data with one slice lifted out. Threads run from the slice to a card listing the average salary of four departments.</title>' + "\n".join(out) + "</svg>"
