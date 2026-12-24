"""Compares hemocube's rows with drizzle-cube's for the same questions and data.

usage: compare.py DRIZZLE_ROWS.json LABEL=COMMAND... Each command serves MCP on stdio; {tenant} is filled in,
and a command without it is only asked about tenant 1.
"""
import datetime, json, pathlib, shlex, subprocess, sys

QUESTIONS = json.loads((pathlib.Path(__file__).parent / "drizzle/questions.json").read_text())

def ask(command, tenant):
    lines = [json.dumps({"jsonrpc": "2.0", "id": i, "method": "tools/call", "params": {"name": "query", "arguments": {**q, "limit": 1000}}}) for i, q in enumerate(QUESTIONS)]
    run = subprocess.run(shlex.split(command.replace("{tenant}", str(tenant))), input="\n".join(lines) + "\n", capture_output=True, text=True, timeout=100)
    if run.returncode: sys.exit(f"{command}: {run.stderr[-800:]}")
    return [json.loads(json.loads(l)["result"]["content"][0]["text"]) for l in run.stdout.splitlines()], run.stderr

def plain(v):
    if isinstance(v, bool) or v is None: return v
    if isinstance(v, (int, float)): return float(f"{v:.9g}")
    s = str(v)
    try: return float(f"{float(s):.9g}")
    except ValueError: pass
    # drizzle-cube gives a period as a full time, hemocube as its first day.
    try: return datetime.datetime.fromisoformat(s.replace("Z", "+00:00")).date().isoformat() if s[:4].isdigit() and s[4:5] == "-" else s
    except ValueError: return s

def rows(rs): return sorted(json.dumps({k: plain(v) for k, v in r.items()}, sort_keys=True) for r in rs)

def differences(want, got):
    """The rows only one side has, ignoring those listed in known.json."""
    a, b = rows(want), rows(got)
    return [r for r in a if r not in b], [r for r in b if r not in a], len(a) - len(b)

def main():
    known = {(k["question"], k["tenant"]): k for k in json.loads((pathlib.Path(__file__).parent / "drizzle/known.json").read_text())}
    want = json.load(open(sys.argv[1]))
    bad = 0
    for arg in sys.argv[2:]:
        label, command = arg.split("=", 1)
        same = explained = 0
        tenants = (1, 2) if "{tenant}" in command else (1,)
        total = len(QUESTIONS) * len(tenants)
        for tenant in tenants:
            got, _ = ask(command, tenant)
            assert len(got) == len(QUESTIONS)
            for i, g in enumerate(got):
                w = want[i * 2 + tenant - 1]
                k = known.get((i, tenant), {"only_drizzle": [], "only_hemocube": []})
                theirs, ours = rows(k["only_drizzle"]), rows(k["only_hemocube"])
                # A listed difference must be exactly as written, and must still be there.
                if isinstance(w, list) and "rows" in g and differences(w, g["rows"]) == (theirs, ours, len(theirs) - len(ours)):
                    if theirs or ours: explained += 1
                    else: same += 1
                    continue
                bad += 1
                print(f"DIFFERENT {label}, tenant {tenant}: {json.dumps(QUESTIONS[i])}")
                print("   drizzle-cube:", json.dumps(w)[:420]); print("   hemocube:    ", json.dumps(g.get("rows", g))[:420])
        print(f"{label}: {same} of {total} answers match drizzle-cube, {explained} differ exactly as known.json explains, {total - same - explained} unexplained")
    return 1 if bad else 0

if __name__ == "__main__": sys.exit(main())
