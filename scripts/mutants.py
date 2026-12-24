"""Plants one bug at a time in a copy of the engine and requires the random test to fail.

A bug that survives means the tests would not notice it. usage: mutants.py [name...]
"""
import concurrent.futures, pathlib, shutil, subprocess, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
TEST = "hemocube.tests.random questions match a plain calculation on SQLite"
CORE = "pkg/core/"
MUTANTS = {
    "no tenant filter on the counted table": (CORE + "plan.blood", 'if scoped(root, "b", scope) is .Some(x) { tests.push(x) }', ""),
    "no tenant filter on joined tables": (CORE + "plan.blood", "if scoped(target, name, scope) is .Some(x) {", "if name.is_empty() && scoped(target, name, scope) is .Some(x) {"),
    "splits that repeat rows are allowed": (CORE + "resolve.blood", "    reach_problems(m, q, mut out)\n    order", "    order"),
    "row cap ignored": (CORE + "answer.blood", "for i in 0..std.num.min(total, p.limit) {", "for i in 0..total {"),
    "preferred path ignored": (CORE + "resolve.blood", "step = c.prefer[i].via.clone()", "step = ways[i].clone()"),
    "next midnight counted in a date range": (CORE + "filter.blood", 'compare_time(d, col, how, if s.open { "<" } else { "<=" }, s.stop)])', 'compare_time(d, col, how, "<=", s.stop)])'),
    "missing counts left empty": (CORE + "plan.blood", 'COALESCE(MAX(u.${t.name}), 0)', "MAX(u.${t.name})"),
    "wildcards in values not escaped": (CORE + "filter.blood", '.replace("%", "\\\\%").replace("_", "\\\\_")', ""),
    "missing values sorted first": (CORE + "plan.blood", '"DESC" } else { "ASC" }} NULLS LAST', '"DESC" } else { "ASC" }} NULLS FIRST'),
    "weeks start on Sunday": (CORE + "dialect.blood", "'weekday 0', '-6 days'", "'weekday 6', '-6 days'"),
    "condition on a measure ignored": (CORE + "plan.blood", "if !mea.only.is_empty() {", "if mea.only.len() > 9 {"),
    "filters on totals ignored": (CORE + "plan.blood", "if !having.is_empty() {", "if having.len() > 9 {"),
}

def copy_if_there(source, target):
    """A build running beside this one removes files from Blood's cache, which each copy can rebuild."""
    try: return shutil.copy2(source, target)
    except FileNotFoundError:
        if "/.blood/" not in source: raise

def attempt(name, base):
    file, old, new = MUTANTS[name]
    copy = pathlib.Path(tempfile.mkdtemp(dir=base)) / "w"
    shutil.copytree(ROOT, copy, ignore=shutil.ignore_patterns("build", ".git", "scratch-*"), copy_function=copy_if_there)
    source = (copy / file).read_text()
    if source.count(old) != 1:
        return name, f"BROKEN: its text appears {source.count(old)} times in {file}"
    (copy / file).write_text(source.replace(old, new))
    run = subprocess.run(["blood", "test", TEST, "--seed", "3"], cwd=copy, capture_output=True, text=True, timeout=280)
    out = run.stdout + run.stderr
    # Only a disagreement counts. A copy that does not compile proves nothing.
    if "smallest" in out or "property:" in out: return name, "caught"
    if run.returncode == 0 and "pass" in out: return name, "SURVIVED"
    return name, "BROKEN: " + out[-600:]

def main():
    names = sys.argv[1:] or list(MUTANTS)
    with tempfile.TemporaryDirectory(prefix="hemocube-mutants-") as base, concurrent.futures.ThreadPoolExecutor(4) as pool:
        results = list(pool.map(lambda n: attempt(n, base), names))
    for name, verdict in results: print(f"{verdict:9} {name}")
    bad = [r for r in results if r[1] != "caught"]
    print(f"{len(results) - len(bad)} of {len(results)} planted bugs caught")
    return 1 if bad else 0

if __name__ == "__main__": sys.exit(main())
