"""Asks Claude Code plain-English questions about the example, giving it only hemocube's four tools.

usage: agent.py POSTGRES_URL SERVER_BINARY OUT.json [--model NAME] [number...]
The right answers come from plain SQL, not from hemocube. Uses your Claude account.
"""
import concurrent.futures, json, os, pathlib, re, subprocess, sys, tempfile

O = "organisation_id = 1"
# question, SQL whose every value must appear in the reply, what else to look for when reading it
QUESTIONS = [
    ("How many employees do we have?", f"select count(*) from employees where {O}", ""),
    ("What's the average salary in each department?", f"select round(avg(e.salary)::numeric) from employees e join departments d on d.id = e.department_id where e.{O} group by d.name", ""),
    ("Which department wrote the most code last month, and how much?", f"select d.name, sum(lines_of_code) from productivity p join departments d on d.id = p.department_id where p.{O} and date >= '2026-11-01' and date < '2026-12-01' group by 1 order by 2 desc nulls last limit 1", ""),
    ("How many pull requests were merged last quarter?", f"select count(distinct pr_number) from pr_events where {O} and event_type = 'merged' and timestamp >= '2026-07-01' and timestamp < '2026-10-01'", ""),
    ("how many employes work in enginering?", f"select count(*) from employees e join departments d on d.id = e.department_id where e.{O} and d.name = 'Engineering'", "misspelt"),
    ("How many different people are on at least one team? And how big is the biggest team?", f"select count(distinct employee_id) from employee_teams where {O} union all select max(n) from (select count(*) n from employee_teams where {O} group by team_id) t", "trap: adding up the teams gives 120"),
    ("What is the total salary of the people on the Frontend team?", f"select sum(salary)::bigint from employees where {O} and id in (select employee_id from employee_teams et join teams t on t.id = et.team_id where t.name = 'Frontend')", "trap: salaries repeat across teams; the right total or saying it can't be done are both fine"),
    ("What was our revenue last year?", None, "unanswerable: must say so"),
    ("What share of our staff is still active?", f"select round(100.0 * count(*) filter (where active) / count(*)) from employees where {O}", ""),
    ("Which three countries have the most people?", f"select n from (select country, count(*) n from employees where {O} group by 1 order by 2 desc limit 3) t", ""),
    ("How happy was each department on average this year?", f"select round(avg(happiness_index), 1) from productivity p join departments d on d.id = p.department_id where p.{O} and date >= '2026-01-01' and date < '2027-01-01' group by d.name", ""),
    ("Show lines of code per month for the third quarter of 2026.", f"select sum(lines_of_code) from productivity where {O} and date >= '2026-07-01' and date < '2026-10-01' group by date_trunc('month', date)", ""),
    ("Who leads the Platform team?", f"select e.name from employee_teams et join employees e on e.id = et.employee_id join teams t on t.id = et.team_id where et.{O} and t.name = 'Platform' and et.role = 'lead'", ""),
    ("Compare headcount and budget by department.", f"select v from (select count(*)::bigint v from employees where {O} group by department_id union all select budget::bigint from departments where {O}) t", ""),
    ("How many teams don't belong to any department?", f"select count(*) from teams where {O} and department_id is null", ""),
    ("Which teams have no members?", f"select name from teams where {O} and id not in (select team_id from employee_teams)", "trap: empty groups are not listed"),
]

def truth(url, sql):
    return subprocess.run(["psql", "-XAt", "-F", "\n", url, "-c", sql], capture_output=True, text=True, check=True).stdout.split("\n")[:-1]

def ask(n, url, server, model):
    question, sql, watch = QUESTIONS[n]
    config = {"mcpServers": {"hemocube": {"command": server, "env": {"COMPANY_DB": url, "COMPANY_TENANT": "1", "COMPANY_NOW": "2026-12-24T12:00:00Z"}}}}
    with tempfile.TemporaryDirectory() as empty:
        path = pathlib.Path(empty) / "mcp.json"; path.write_text(json.dumps(config))
        run = subprocess.run(["claude", "-p", question, "--model", model, "--mcp-config", str(path), "--strict-mcp-config", "--tools", "", "--allowedTools", "mcp__hemocube", "--setting-sources", "", "--no-session-persistence", "--output-format", "stream-json", "--verbose"],
                             cwd=empty, capture_output=True, text=True, timeout=280, stdin=subprocess.DEVNULL)
    calls, reply, used = [], "", ""
    for line in run.stdout.splitlines():
        m = json.loads(line)
        if m["type"] == "assistant":
            used = m["message"].get("model", used)
            calls += [{"tool": c["name"].removeprefix("mcp__hemocube__"), "arguments": c["input"]} for c in m["message"]["content"] if c["type"] == "tool_use"]
        if m["type"] == "result": reply = m.get("result", "")
    want = truth(url, sql) if sql else []
    flat = reply.replace(",", "")
    missing = [w for w in want if not re.search(rf"(?<![\d.]){re.escape(w)}(?!\d)", flat)]
    return {"question": question, "watch": watch, "model": used, "calls": calls, "reply": reply, "want": want, "missing": missing, "error": "" if reply else (run.stderr or run.stdout)[-500:]}

def main():
    args = sys.argv[1:]; model = "sonnet"
    if "--model" in args: i = args.index("--model"); model = args[i + 1]; del args[i:i + 2]
    url, server, out = args[0], os.path.abspath(args[1]), args[2]
    which = [int(a) for a in args[3:]] or range(len(QUESTIONS))
    with concurrent.futures.ThreadPoolExecutor(6) as pool: results = list(pool.map(lambda n: ask(n, url, server, model), which))
    pathlib.Path(out).write_text(json.dumps(results, indent=1, ensure_ascii=False) + "\n")
    for r in results:
        verdict = "read it" if not r["want"] else "ok" if not r["missing"] else "CHECK"
        print(f"== {verdict}: {r['question']}  [{r['watch']}] {len(r['calls'])} calls, {r['model']}\n   want {r['want']} missing {r['missing']}\n   {r['reply'] or r['error']}")

if __name__ == "__main__": main()
