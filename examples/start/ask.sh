#!/bin/sh
# Builds the quick start, asks it one question and prints the answer. Run from anywhere.
set -eu
cd "$(dirname "$0")/../.."
export PATH="$HOME/.blood/bin:$PATH"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
[ -x build/start ] || blood build start.main -o "$PWD/build/start" >&2
sqlite3 "$tmp/shop.sqlite" < examples/start/shop.sql
server=$PWD/build/start; ask=$PWD/examples/start/question.json
(cd "$tmp" && "$server" < "$ask") | python3 -c 'import json, sys
a = json.loads(json.loads(sys.stdin.read())["result"]["content"][0]["text"])
print(json.dumps({k: a[k] for k in ("rows", "notes")}, indent=2))'
