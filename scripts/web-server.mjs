// The browser version on standard input and output, so the native server's tests can run against it.
// usage: node web-server.mjs   (needs scripts/pglite.sh and scripts/wasm.sh to have run)
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { PGlite } from '../build/pglite/dist/index.js'
import { fill, serve } from '../examples/company-web/engine.js'

const at = p => new URL('../' + p, import.meta.url)
const input = readFileSync(0)
const db = await PGlite.create('memory://')
await fill(db, readFileSync(at('examples/company/schema.sql'), 'utf8'), t => new Blob([gunzipSync(readFileSync(at(`examples/company/data/${t}.csv.gz`)))]))
const { output } = serve(new WebAssembly.Module(readFileSync(at('build/hemocube.wasm'))), db, new Uint8Array(input))
process.stdout.write(output, () => process.exit(0))
