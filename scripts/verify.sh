#!/bin/sh
# Runs every check, on SQLite and on a temporary Postgres it starts and removes. Needs blood, python3,
# sqlite3, Postgres's own tools, node and Chrome (CHROME names another browser). Prints one line per check, and the output of any that fail.
#   verify.sh            everything
#   verify.sh quick      without the planted bugs, which take about two minutes
set -u
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH" PYTHONDONTWRITEBYTECODE=1 BLOOD_NO_VERDICT_CACHE=1 LC_ALL=C
work=$(mktemp -d "${TMPDIR:-/tmp}/hemocube-verify.XXXXXX")
cleanup() {
    [ -f "$work/pg/postmaster.pid" ] && pg_ctl -D "$work/pg" -m immediate -w stop >/dev/null 2>&1
    rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

port=$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
initdb -D "$work/pg" -U hemocube --auth=trust --encoding=UTF8 --locale=C >"$work/initdb.log" 2>&1 &&
    pg_ctl -D "$work/pg" -l "$work/pg.log" -o "-p $port -c listen_addresses=127.0.0.1 -c unix_socket_directories= -c fsync=off" -w start >/dev/null || {
    echo "FAILED  could not start a temporary Postgres"; cat "$work/initdb.log" "$work/pg.log" 2>/dev/null; exit 1; }
base="postgres://hemocube@127.0.0.1:$port"
for d in company random; do createdb -h 127.0.0.1 -p "$port" -U hemocube "$d" || exit 1; done
pg="$base/company"; lite="$work/company.sqlite"

# run NAME COMMAND...: runs a check in the background and keeps its output and status.
names=""
run() {
    name=$1; shift; names="$names $name"
    { "$@" >"$work/$name.log" 2>&1; echo $? >"$work/$name.status"; } &
}
unit_and_random() {
    HEMOCUBE_TEST_PG="$base/random" blood test pkg/tests --show-output || return 1
    # The test itself says when it had no database, which here would mean a check was missed.
    if [ "$(psql -XAt "$base/random" -c "select count(*) from pg_tables where tablename = 't_orders'")" != 1 ]; then echo "the Postgres test did not run"; return 1; fi
}
# Blood allows one build at a time in a folder, so these go one after another.
blood_steps() {
    blood check && blood lint >"$work/lint.txt" 2>&1; lint=$?
    if [ $lint -ne 0 ]; then grep -v " advice lint" "$work/lint.txt"; return 1; fi
    blood build company.server.main -o "$work/company" && blood build hemocube.app.main -o "$work/hemocube" &&
        blood build start.main -o "$PWD/build/start" && sh scripts/build-site.sh "$work/site" && touch "$work/built" && unit_and_random
}
run blood blood_steps
run load-sqlite sh scripts/load-example.sh sqlite "$lite"
run load-postgres sh scripts/load-example.sh postgres "$pg"
[ "${1:-}" = quick ] || run planted-bugs python3 scripts/mutants.py

# The rest need the binaries and the data.
while [ ! -f "$work/load-sqlite.status" ] || [ ! -f "$work/load-postgres.status" ] || { [ ! -f "$work/built" ] && [ ! -f "$work/blood.status" ]; }; do sleep 0.2; done
sleep 1
structs="$work/company"; file="$work/hemocube examples/company/model.ossie.yaml"
run compare-structs-sqlite python3 scripts/compare.py scripts/drizzle/answers.json "structs on SQLite=env COMPANY_DB=$lite COMPANY_TENANT={tenant} $structs"
run compare-structs-postgres python3 scripts/compare.py scripts/drizzle/answers.json "structs on Postgres=env COMPANY_DB=$pg COMPANY_TENANT={tenant} $structs"
run compare-file-sqlite python3 scripts/compare.py scripts/drizzle/answers.json "file on SQLite=env HEMOCUBE_DB=$lite HEMOCUBE_TENANT={tenant} $file"
run compare-file-postgres python3 scripts/compare.py scripts/drizzle/answers.json "file on Postgres=env HEMOCUBE_DB=$pg HEMOCUBE_TENANT={tenant} $file"
run mcp-sqlite python3 scripts/session.py "env COMPANY_DB=$lite COMPANY_TENANT=1 $structs"
run samples python3 scripts/samples.py "env COMPANY_DB=$pg COMPANY_TENANT=1 $structs" --check
quick_start() { sh examples/start/ask.sh | diff examples/start/reply.json - && echo "the quick start gives the answer its page shows"; }
run quick-start quick_start
run compare-browser-engine python3 scripts/compare.py scripts/drizzle/answers.json "WebAssembly with PGlite=node scripts/web-server.mjs"
run mcp-browser-engine python3 scripts/session.py "node scripts/web-server.mjs"
run website node scripts/web-test.mjs "$work/site"
run mcp-postgres python3 scripts/session.py "env COMPANY_DB=$pg COMPANY_TENANT=1 $structs"
wait

bad=0
for name in $names; do
    if [ "$(cat "$work/$name.status")" = 0 ]; then
        echo "ok      $name: $(tail -1 "$work/$name.log")"
    else
        bad=1; echo "FAILED  $name"; tail -60 "$work/$name.log" | cut -c1-1500 | sed 's/^/        /'
    fi
done
exit $bad
