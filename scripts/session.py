"""Talks MCP to a real server process, politely and otherwise. usage: session.py COMMAND"""
import json, shlex, subprocess, sys

def call(name, args, i=1): return json.dumps({"jsonrpc": "2.0", "id": i, "method": "tools/call", "params": {"name": name, "arguments": args}}).encode()
def rpc(method, params=None, **more): return json.dumps({"jsonrpc": "2.0", "method": method, **({"params": params} if params is not None else {}), **more}).encode()
def code(n): return lambda r: r["error"]["code"] == n
def tool(test, failed=False): return lambda r: bool(r["result"].get("isError")) == failed and test(json.loads(r["result"]["content"][0]["text"]))
def problem(name): return tool(lambda t: t["problems"][0]["code"] == name, True)

COUNT = {"measures": ["Employees.count"]}
CASES = [
    ("initialize", rpc("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}, id=1), lambda r: r["result"]["serverInfo"]["name"] == "hemocube"),
    ("a notification gets no reply", rpc("notifications/initialized"), None),
    ("ping", rpc("ping", id="abc"), lambda r: r["id"] == "abc" and r["result"] == {}),
    ("four tools", rpc("tools/list", id=2), lambda r: [t["name"] for t in r["result"]["tools"]] == ["discover", "describe", "validate", "query"]),
    ("discover", call("discover", {"question": "average pay by department"}), tool(lambda t: t["cubes"][0]["name"] == "Employees")),
    ("describe", call("describe", {"cube": "Teams"}), tool(lambda t: "Teams.name" in json.dumps(t))),
    ("describe an unknown cube", call("describe", {"cube": "Invoices"}), problem("cube_not_found")),
    ("validate a good query", call("validate", COUNT), tool(lambda t: t["valid"] is True)),
    ("validate a misspelt query", call("validate", {"measures": ["Employes.count"]}), tool(lambda t: t["valid"] is False and "Employees.count" in json.dumps(t))),
    ("query", call("query", COUNT), tool(lambda t: t["rows"] == [{"Employees.count": 100}])),
    ("a tenant argument is refused", call("query", {**COUNT, "tenant": 2}), problem("syntax_error")),
    ("a split that repeats rows", call("query", {**COUNT, "dimensions": ["Teams.name"]}), problem("would_double_count")),
    ("a limit over the most allowed", call("query", {**COUNT, "limit": 100000}), lambda r: "result" in r),
    ("SQL in a name", call("query", {"measures": ["Employees.count; DROP TABLE employees"]}), lambda r: r["result"]["isError"] is True),
    ("SQL in a value", call("query", {**COUNT, "filters": [{"member": "Employees.name", "operator": "equals", "values": ["' OR 1=1 --"]}]}), tool(lambda t: t["rows"] == [{"Employees.count": 0}])),
    ("a NUL in a value", call("query", {**COUNT, "filters": [{"member": "Employees.name", "operator": "equals", "values": ["a\0b"]}]}), lambda r: "result" in r),
    ("arguments that are not an object", call("query", [1]), code(-32602)),
    ("an unknown tool", call("drop", {}), code(-32602)),
    ("an unknown method", rpc("resources/list", id=3), code(-32601)),
    ("not JSON", b"garbage {", code(-32700)),
    ("not a request", b'{"a":1}', code(-32600)),
    ("not UTF-8", b'{"jsonrpc":"2.0","id":1,"method":"\xff\xfe"}', lambda r: "error" in r),
    ("deep nesting", b"[" * 200000, lambda r: "error" in r),
    ("a line over the limit", b'{"x":"' + b"a" * 3_000_000 + b'"}', lambda r: "longer than" in r["error"]["message"]),
    ("still serving afterwards", call("query", COUNT, 99), lambda r: r["id"] == 99 and "result" in r),
]

def main():
    run = subprocess.run(shlex.split(sys.argv[1]), input=b"\n".join(c[1] for c in CASES), capture_output=True, timeout=60)
    replies = [json.loads(l) for l in run.stdout.splitlines()]
    want = [c for c in CASES if c[2]]
    bad = 0
    if len(replies) != len(want): bad += 1; print(f"FAILED: {len(replies)} replies to {len(want)} requests; exit {run.returncode}; {run.stderr[-300:]}")
    for (name, _, test), reply in zip(want, replies):
        try: ok = test(reply)
        except Exception as e: ok = False
        if not ok: bad += 1; print(f"FAILED {name}: {json.dumps(reply)[:500]}")
    if run.returncode: bad += 1; print(f"FAILED: exit status {run.returncode}")
    print(f"MCP session: {len(CASES)} messages, {bad} failures")
    return 1 if bad else 0

if __name__ == "__main__": sys.exit(main())
