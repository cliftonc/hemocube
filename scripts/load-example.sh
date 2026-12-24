#!/bin/sh
# Loads the example data. It is one frozen run of drizzle-cube's dev seed, taken 2026-12-24.
#   load-example.sh sqlite FILE [DATA_DIR]
#   load-example.sh postgres URL [DATA_DIR]     into tables of the database at URL, which must not exist yet
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
kind=$1; target=$2; data=${3:-$here/examples/company/data}
schema=$here/examples/company/schema.sql
tables="departments employees teams employee_teams productivity pr_events"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
for t in $tables; do gzip -dc "$data/$t.csv.gz" > "$tmp/$t.csv"; done

case $kind in
sqlite)
    mkdir -p "$(dirname "$target")"; rm -f "$target" "$target-wal" "$target-shm"
    {
        cat "$schema"; echo "BEGIN;"
        for t in $tables; do echo ".import --csv --skip 1 $tmp/$t.csv $t"; done
        # CSV has no nulls or booleans, so an empty field and t/f are put right after loading.
        for c in name email city region country; do echo "UPDATE employees SET $c = NULL WHERE $c = '';"; done
        for c in salary department_id latitude longitude active created_at; do echo "UPDATE employees SET $c = NULL WHERE $c = '';"; done
        echo "UPDATE employees SET active = (active = 't') WHERE active IS NOT NULL;"
        echo "UPDATE departments SET budget = NULL WHERE budget = '';"
        for c in description department_id; do echo "UPDATE teams SET $c = NULL WHERE $c = '';"; done
        for c in role joined_at; do echo "UPDATE employee_teams SET $c = NULL WHERE $c = '';"; done
        for c in department_id lines_of_code pull_requests live_deployments days_off happiness_index; do echo "UPDATE productivity SET $c = NULL WHERE $c = '';"; done
        echo "UPDATE productivity SET days_off = (days_off = 't') WHERE days_off IS NOT NULL;"
        echo "COMMIT;"
    } | sqlite3 -bail "$target"
    ;;
postgres)
    {
        cat "$schema"
        for t in $tables; do printf '%s\n' "\\copy $t ($(head -1 "$tmp/$t.csv")) from '$tmp/$t.csv' csv header"; done
        echo "ANALYZE;"
    } | psql -X -q -v ON_ERROR_STOP=1 "$target" > /dev/null
    ;;
*) echo "first argument is sqlite or postgres" >&2; exit 2 ;;
esac

# A load that quietly did nothing would make every later check meaningless.
for t in $tables; do
    want=$(($(wc -l < "$tmp/$t.csv") - 1))
    if [ "$kind" = sqlite ]; then got=$(sqlite3 "$target" "SELECT COUNT(*) FROM $t"); else got=$(psql -X -At "$target" -c "SELECT COUNT(*) FROM $t"); fi
    [ "$got" = "$want" ] || { echo "$t: loaded $got of $want rows" >&2; exit 1; }
done
