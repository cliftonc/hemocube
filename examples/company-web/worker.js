// Postgres and hemocube, both WebAssembly, away from the page so that it stays responsive.
import { TABLES, call, fill } from './engine.js'

let db, server

// The large files are stored compressed. Some servers unpack .gz files on the way; those arrive ready to use.
async function download(files) {
  const total = Object.values(files).reduce((a, b) => a + b, 0)
  let got = 0
  const all = {}
  await Promise.all(Object.entries(files).map(async ([name, size]) => {
    const r = await fetch(name)
    if (!r.ok) throw new Error(`${name} answered ${r.status}`)
    const parts = []
    let mine = 0
    for (const reader = r.body.getReader(); ;) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value)
      const more = Math.min(value.length, size - mine)
      mine += more
      got += more
      postMessage({ step: 'download', got, total })
    }
    const blob = new Blob(parts)
    const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer())
    all[name] = head[0] === 0x1f && head[1] === 0x8b ? await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob() : blob
  }))
  return all
}

async function start() {
  try {
    const get = async f => { const r = await fetch(f); if (!r.ok) throw new Error(`${f} answered ${r.status}`); return r }
    const [{ PGlite }, files, schema] = await Promise.all([import('./pglite/index.js'), get('files.json').then(r => r.json()), get('schema.sql').then(r => r.text())])
    const got = await download(files)
    postMessage({ step: 'create' })
    const compile = async name => WebAssembly.compile(await got[name].arrayBuffer())
    const [pgliteWasmModule, initdbWasmModule, module] = await Promise.all(['pglite/pglite.wasm.gz', 'pglite/initdb.wasm.gz', 'hemocube.wasm.gz'].map(compile))
    server = module
    db = await PGlite.create('memory://', { pgliteWasmModule, initdbWasmModule, fsBundle: got['pglite/pglite.data.gz'] })
    postMessage({ step: 'fill' })
    await fill(db, schema, t => got[`data/${t}.csv.gz`])
    postMessage({ ready: true })
  } catch (e) {
    console.info(e)
    postMessage({ failed: String(e.message ?? e).replace(/\.$/, '') })
  }
}

const ready = start()
onmessage = async ({ data: { id, tool, args } }) => {
  await ready
  try { postMessage({ id, ...call(server, db, tool, args) }) } catch (e) {
    console.info(e)
    postMessage({ id, ok: false, ran: [], ms: 0, answer: { problems: [{ message: `Something went wrong in the page: ${e.message}` }] } })
  }
}
