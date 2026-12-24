#!/bin/sh
# Unpacks PGlite into build/pglite and checks it against the hash below. To move to another version, change both lines.
set -eu
version=0.6.4
sha512=iRuBmkwJ0/vjJ9YQDJC1kk5s1eZI+hiNE9bvLXF7FaO0nvLyYc31l4sek+oDmBkBYz8rJp/XK6gg3SnTdNs0vQ==
cd "$(dirname "$0")/.."
[ -f "build/pglite/$version.ok" ] && exit 0
mkdir -p build/dl; f=build/dl/pglite-$version.tgz
[ -f "$f" ] || { curl -fsSL -o "$f.part" "https://registry.npmjs.org/@electric-sql/pglite/-/pglite-$version.tgz" && mv "$f.part" "$f"; }
[ "$(openssl dgst -sha512 -binary "$f" | openssl base64 -A)" = "$sha512" ] || { echo "pglite.sh: $f is not PGlite $version; delete it and try again" >&2; exit 1; }
rm -rf build/pglite; mkdir -p build/pglite; tar -xzf "$f" -C build/pglite --strip-components 1; touch "build/pglite/$version.ok"
