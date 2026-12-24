"""Builds the documentation site: site/pages into one folder of static files. usage: site.py OUT

A page starts with `<!-- menu name | title | description -->`. In a page, {{code FILE "Title"}} shows a
file from this repository, and {{code FILE#from..to "Title"}} the lines from the first holding `from` to the
next holding `to`. {{text "Title" LANGUAGE}}...{{/text}} shows what is between. So samples are never typed twice.
"""
import html, pathlib, re, shutil, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "site"))
import hero

ORDER = ["index", "how-it-works", "describe", "choices", "reference", "proof", "example"]
WORDS = {
    "blood": "pub|struct|enum|fn|let|match|provide|needs|fails|for|in|if|else|return|namespace|catch|test|Option",
    "sql": "SELECT|FROM|LEFT JOIN|JOIN|ON|WHERE|GROUP BY|ORDER BY|LIMIT|AS|AND|UNION ALL|SUM|COUNT|MAX|CAST|COALESCE|NULLS LAST|DESC|ASC|CREATE TABLE|INSERT INTO|VALUES|PRIMARY KEY|NOT NULL|TEXT|INTEGER|NULL",
    "sh": "blood|claude|sqlite3|sh|env", "json": "true|false|null", "yaml": "", "": "",
}

def paint(code, lang):
    comment = {"blood": r"//[^\n]*", "sql": r"--[^\n]*", "sh": r"(?m:^#[^\n]*)", "yaml": r"#[^\n]*"}.get(lang, r"(?!)")
    words = WORDS[lang]
    pattern = re.compile(rf"(?P<c>{comment})|(?P<s>\"(?:\\.|[^\"\\\n])*\"|'[^'\n]*')|(?P<k>@[\w.]+|\b(?:{words})\b)|(?P<n>\b\d[\d.,]*\b)" if words else rf"(?P<c>{comment})|(?P<s>\"(?:\\.|[^\"\\\n])*\")|(?P<k>(?!))|(?P<n>\b\d[\d.]*\b)")
    if not lang: return html.escape(code, quote=False)
    out, at = [], 0
    for m in pattern.finditer(code):
        out += [html.escape(code[at:m.start()], quote=False), f'<span class="{m.lastgroup}">{html.escape(m.group(), quote=False)}</span>']
        at = m.end()
    return "".join(out) + html.escape(code[at:], quote=False)

def figure(title, code, lang, wrap=False, copy=True):
    return f'<figure class="code{" wrap" if wrap else ""}"{" data-copy" if copy else ""}><figcaption><span>{title}</span></figcaption><pre tabindex="0"><code>{paint(code.strip(chr(10)), lang)}</code></pre></figure>'

def from_file(m):
    name, _, part = m[1].partition("#")
    text = (ROOT / name).read_text()
    if part:
        # An underscore stands for a space, and ^ for the start of a line.
        first, last = (("\n" + p[1:] if p[0] == "^" else p).replace("_", " ") for p in part.split(".."))
        lines = text.split("\n")
        a = next(i for i, l in enumerate(lines) if first in "\n" + l)
        b = next(i for i in range(a, len(lines)) if last in "\n" + lines[i] and (i > a or first == last))
        if a and lines[a - 1].startswith("@derive"): a -= 1
        text = "\n".join(lines[a:b + 1])
        pad = min(len(l) - len(l.lstrip()) for l in text.split("\n") if l.strip())
        text = "\n".join(l[pad:] for l in text.split("\n"))
    lang = {".blood": "blood", ".sql": "sql", ".yaml": "yaml", ".sh": "sh", ".json": "json", ".txt": ""}.get(pathlib.Path(name).suffix, "")
    return figure(m[2], text, lang, wrap=True)

def slug(t): return re.sub(r"[^a-z0-9]+", "-", re.sub(r"<[^>]+>", "", t).lower()).strip("-")

def page(name, pages):
    menu, title, about, body = pages[name]
    body = re.sub(r'\{\{code (\S+?) "([^"]+)"\}\}', from_file, body)
    body = re.sub(r'\{\{text "([^"]+)" ?(\w*) ?(wrap)?\}\}\n(.*?)\n\{\{/text\}\}', lambda m: figure(m[1], m[4], m[2], bool(m[3]), m[2] != ""), body, flags=re.S)
    assert "{{" not in body.replace("{{hero}}", ""), f"{name}: an unknown directive"
    toc = []
    def heading(m):
        toc.append((slug(m[1]), m[1])); return f'<h2 id="{slug(m[1])}">{m[1]}</h2>'
    body = re.sub(r"<h2>(.*?)</h2>", heading, body)
    top = ""
    if name == "index":
        top, body = body.split("<!-- content -->")
        top = top.replace("{{hero}}", hero.draw())
    links = "".join(f'<li><a href="{p}.html"{" aria-current=%spage%s" % (chr(34), chr(34)) if p == name else ""}>{pages[p][0]}</a></li>' for p in ORDER) + '<li><a href="demo/">Live demo</a></li>'
    i = ORDER.index(name)
    after = f'<a href="{ORDER[i + 1]}.html">Next: {pages[ORDER[i + 1]][0]}</a>' if i + 1 < len(ORDER) else '<a href="demo/">Next: Live demo</a>'
    before = f'<a href="{ORDER[i - 1]}.html">Back: {pages[ORDER[i - 1]][0]}</a>' if i else "<span></span>"
    contents = "".join(f'<li><a href="#{s}">{t}</a></li>' for s, t in toc)
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{title}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="{html.escape(about)}">
<meta name="theme-color" content="#0f0808">
<link rel="icon" href="assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="assets/site.css">
<script src="assets/site.js" defer></script>
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
{mast(links)}
{top}<div class="frame shell">
<nav class="side" aria-label="Pages"><ul>{links}</ul></nav>
<nav class="toc" aria-label="On this page"><p>On this page</p><ul>{contents}</ul></nav>
<main id="content" tabindex="-1">
{body.strip()}
<nav class="next" aria-label="More pages">{before}{after}</nav>
</main>
</div>
{footer()}
</body>
</html>
'''

def mast(links, base=""):
    mark = (ROOT / "site/assets/icon.svg").read_text().replace("<svg ", '<svg aria-hidden="true" ').replace("#140808", "var(--ground)").replace("#e5384a", "var(--red)").strip()
    return f'''<header class="frame mast">
<a class="wordmark" href="{base}index.html" aria-label="hemocube docs, start page">{mark}<b>hemocube</b><span aria-hidden="true">docs</span></a>
<a class="out" href="{base}demo/">Live demo</a>
<a class="out" href="https://github.com/cliftonc/hemocube">GitHub</a>
<details class="menu"><summary>Pages</summary><nav aria-label="Pages"><ul>{links}</ul></nav></details>
</header>'''

def footer(base=""):
    return f'''<footer><div class="frame">
<p><strong>hemocube is an independent library. It is not an official Blood project.</strong> Its design and sample data come from <a href="https://github.com/cliftonc/drizzle-cube">drizzle-cube</a>, under the MIT licence. Blood is made by its own authors at <a href="https://github.com/anomalyco/blood">github.com/anomalyco/blood</a>.</p>
<p>Set in <a href="{base}assets/fonts/Inter-LICENSE.txt">Inter</a>, <a href="{base}assets/fonts/Oswald-OFL.txt">Oswald</a> and <a href="{base}assets/fonts/IBMPlexMono-LICENSE.txt">IBM Plex Mono</a>, each under the SIL Open Font License.</p>
</div></footer>'''

def main():
    out = pathlib.Path(sys.argv[1])
    pages = {}
    for name in ORDER:
        text = (ROOT / f"site/pages/{name}.html").read_text()
        head, body = text.split("-->", 1)
        pages[name] = (*[x.strip() for x in head.removeprefix("<!--").split("|")], body)
    shutil.copytree(ROOT / "site/assets", out / "assets", dirs_exist_ok=True)
    for name in ORDER: (out / f"{name}.html").write_text(page(name, pages))
    links = "".join(f'<li><a href="../{p}.html">{pages[p][0]}</a></li>' for p in ORDER) + '<li><a href="./" aria-current="page">Live demo</a></li>'
    (out / "demo").mkdir(exist_ok=True)
    demo = (ROOT / "examples/company-web/index.html").read_text()
    (out / "demo/index.html").write_text(demo.replace("{{mast}}", mast(links, "../")).replace("{{footer}}", footer("../")))

if __name__ == "__main__": main()
