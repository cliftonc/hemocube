#!/bin/sh
# Puts the docs and the browser demo in one folder of static files, ready to publish.
#   scripts/build-site.sh FOLDER     docs at /, demo at /demo/. FOLDER is replaced if this script made it.
set -eu
[ $# = 1 ] || { echo "usage: build-site.sh FOLDER" >&2; exit 2; }
case $1 in /*) out=$1;; *) out=$PWD/$1;; esac
cd "$(dirname "$0")/.."
if [ -e "$out" ] && [ ! -f "$out/demo/files.json" ]; then echo "build-site.sh: $out exists and is not a site built by this script" >&2; exit 2; fi
sh scripts/pglite.sh
sh scripts/wasm.sh >&2
new=$(mktemp -d); trap 'rm -rf "$new"' EXIT
python3 -B scripts/site.py "$new"
web=$new/demo; from=examples/company-web
mkdir -p "$web/pglite" "$web/data"
cp $from/engine.js $from/worker.js $from/page.js $from/demo.css $from/recorded.json $from/THIRD-PARTY.txt examples/company/schema.sql "$web/"
cp examples/company/data/*.csv.gz "$web/data/"
# index.js and every file it imports outright. The rest is for storage this demo does not use.
cp build/pglite/LICENSE "$web/pglite/"
todo=index.js
while [ -n "$todo" ]; do
    more=
    for f in $todo; do
        [ -f "$web/pglite/$f" ] && continue
        cp "build/pglite/dist/$f" "$web/pglite/$f"
        more="$more $(grep -oE '(from|import)"\./[A-Za-z0-9_-]+\.js"' "build/pglite/dist/$f" | sed 's/.*"\.\///; s/"//')"
    done
    todo=$(echo $more)
done
for f in pglite.wasm initdb.wasm pglite.data; do gzip -9 -n -c "build/pglite/dist/$f" >"$web/pglite/$f.gz"; done
gzip -9 -n -c build/hemocube.wasm >"$web/hemocube.wasm.gz"
# What the page downloads, and how large each file is.
(cd "$web" && python3 -B -c 'import glob, json, os; print(json.dumps({f: os.path.getsize(f) for f in sorted(glob.glob("**/*.gz", recursive=True))}, indent=1))' >files.json.new && mv files.json.new files.json)
chmod 755 "$new"
rm -rf "$out"; mkdir -p "$(dirname "$out")"; mv "$new" "$out"; trap - EXIT
echo "built $out: $(find "$out" -type f | wc -l | tr -d ' ') files, $(du -sh "$out" | cut -f1 | tr -d ' ')"
