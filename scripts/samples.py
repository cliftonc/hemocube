"""Asks the example server for the samples the docs show. usage: samples.py SERVER_COMMAND [--check]"""
import json, pathlib, re, shlex, subprocess, sys

HERE = pathlib.Path(__file__).resolve().parent.parent / "site/samples"
def sql(a):
    s = re.sub(r"\s(FROM|LEFT JOIN|WHERE|GROUP BY|ORDER BY|UNION ALL|LIMIT)\b", r"\n\1", a["sql"])
    out, depth = [], 0
    for line in s.split("\n"):
        out.append("  " * depth + line)
        depth += line.count("(SELECT") - (1 if re.search(r"\) AS [ut]\b", line) and "(SELECT" not in line else 0)
    return "\n".join(out) + "\n"
def pretty(*keys): return lambda a: json.dumps({k: a[k] for k in keys if k in a}, indent=2) + "\n"
SAMPLES = {
    "two-totals.sql": ("query", {"measures": ["Employees.totalSalary", "Productivity.totalLinesOfCode"], "dimensions": ["Departments.name"]}, sql),
    "two-totals.json": ("query", {"measures": ["Employees.totalSalary", "Productivity.totalLinesOfCode"], "dimensions": ["Departments.name"]}, pretty("rows", "notes")),
    "refused.json": ("query", {"measures": ["Employees.totalSalary"], "dimensions": ["Teams.name"]}, pretty("problems")),
    "misspelt.json": ("validate", {"measures": ["Employees.totalSallary"]}, pretty("valid", "problems", "corrected", "correctedQuery")),
}
def main():
    lines = [json.dumps({"jsonrpc": "2.0", "id": i, "method": "tools/call", "params": {"name": t, "arguments": a}}) for i, (t, a, _) in enumerate(SAMPLES.values())]
    run = subprocess.run(shlex.split(sys.argv[1]), input="\n".join(lines) + "\n", capture_output=True, text=True, timeout=60, check=True)
    bad = 0
    for (name, (_, _, form)), line in zip(SAMPLES.items(), run.stdout.splitlines()):
        text = form(json.loads(json.loads(line)["result"]["content"][0]["text"]))
        if "--check" not in sys.argv: (HERE / name).write_text(text)
        elif (HERE / name).read_text() != text: bad += 1; print(f"FAILED: site/samples/{name} is out of date")
    print(f"samples: {len(SAMPLES)} from the server, {bad} out of date")
    return bad
if __name__ == "__main__": sys.exit(main())
