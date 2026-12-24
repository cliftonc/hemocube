// Runs hemocube's MCP server, compiled from Blood to WebAssembly, over PGlite.
//
// The server reads messages from standard input and writes replies to standard
// output. Its database is two functions given to it here: `page_ask` runs one
// statement, `page_take` hands over the reply.
const text = new TextEncoder(), words = new TextDecoder()

export const TABLES = ['departments', 'employees', 'teams', 'employee_teams', 'productivity', 'pr_events']

/** Creates the tables and fills them. `csv(name)` gives a table's rows as a Blob. */
export async function fill(db, schema, csv) {
  await db.exec(schema)
  for (const t of TABLES) await db.query(`COPY ${t} FROM '/dev/blob' WITH (FORMAT csv, HEADER)`, [], { blob: await csv(t) })
  // From here on Postgres itself refuses to change anything.
  await db.exec(`ANALYZE; SET default_transaction_read_only = on; SET TimeZone = 'UTC'`)
}

// ---- Postgres ----

const PARAM = { i: 20, f: 701, b: 16, t: 0, n: 0 }   // type numbers; 0 lets Postgres decide
const KIND = { 16: 'b', 20: 'i', 21: 'i', 23: 'i', 700: 'f', 701: 'f' }   // the rest stay text, exact decimals included

function message(letter, ...parts) {
  const body = join(parts.map(p => typeof p === 'string' ? text.encode(p + '\0') : p))
  return join([text.encode(letter), number(body.length + 4, 4), body])
}
function number(n, size) {
  const b = new Uint8Array(size), v = new DataView(b.buffer)
  size === 2 ? v.setInt16(0, n) : v.setInt32(0, n)
  return b
}

/** Runs one statement with bound values and returns `{rows}` or `{error}`. PGlite answers before it returns. */
function query(db, { sql, params }) {
  const values = params.flatMap(([kind, value]) => {
    if (kind === 'n') return [number(-1, 4)]
    const b = text.encode(value)
    return [number(b.length, 4), b]
  })
  const reply = db.execProtocolRawSync(join([
    message('P', '', sql, number(params.length, 2), ...params.map(([kind]) => number(PARAM[kind], 4))),
    message('B', '', '', number(0, 2), number(params.length, 2), ...values, number(0, 2)),
    message('D', text.encode('P'), ''), message('E', '', number(0, 4)), message('S'),
  ]))
  const view = new DataView(reply.buffer, reply.byteOffset, reply.byteLength)
  const rows = []
  let kinds = [], error
  for (let at = 0; at < reply.length; at += 1 + view.getInt32(at + 1)) {
    const letter = String.fromCharCode(reply[at])
    let p = at + 7
    const count = () => view.getInt16(at + 5)
    if (letter === 'T') {
      kinds = Array.from({ length: count() }, () => {
        while (reply[p]) p++
        const kind = KIND[view.getInt32(p + 7)] ?? 't'
        p += 19
        return kind
      })
    } else if (letter === 'D') {
      rows.push(Array.from({ length: count() }, (_, i) => {
        const size = view.getInt32(p)
        p += 4
        if (size < 0) return 'n'
        p += size
        return kinds[i] + words.decode(reply.subarray(p - size, p))
      }))
    } else if (letter === 'E') {
      error = words.decode(reply.subarray(at + 5, at + 1 + view.getInt32(at + 1))).split('\0').find(f => f[0] === 'M')?.slice(1) ?? 'unknown'
    }
  }
  return error ? { error } : { rows }
}

// ---- The server ----

class Exit { constructor(code) { this.code = code } }

/** Gives `input` to the server and returns everything it wrote, and the SQL it ran with how long each took. */
export function serve(module, db, input) {
  let memory, held, left = typeof input === 'string' ? text.encode(input) : input
  const out = [], log = [], ran = []
  const view = () => new DataView(memory.buffer)
  const bytes = (at, size) => new Uint8Array(memory.buffer, at >>> 0, size >>> 0)
  const spans = (at, n) => Array.from({ length: n }, (_, i) => bytes(view().getUint32(at + i * 8, true), view().getUint32(at + i * 8 + 4, true)))

  const program = new WebAssembly.Instance(module, {
    env: {
      page_ask(at, size) {
        const asked = JSON.parse(words.decode(bytes(at, Number(size))))
        const began = performance.now()
        const got = query(db, asked)
        ran.push({ ...asked, ms: performance.now() - began, error: got.error })
        held = text.encode(JSON.stringify(got))
        return held.length
      },
      page_take(at, size) { bytes(at, Number(size)).set(held.subarray(0, Number(size))) },
    },
    wasi_snapshot_preview1: {
      fd_read(_fd, at, n, done) {
        let total = 0
        for (const into of spans(at, n)) {
          const part = left.subarray(0, into.length)
          into.set(part)
          left = left.subarray(part.length)
          total += part.length
        }
        view().setUint32(done, total, true)
        return 0
      },
      fd_write(fd, at, n, done) {
        const parts = spans(at, n).map(b => b.slice())
        ;(fd === 1 ? out : log).push(...parts)
        view().setUint32(done, parts.reduce((a, b) => a + b.length, 0), true)
        return 0
      },
      proc_exit(code) { throw new Exit(code) },
    },
  })
  memory = program.exports.memory
  try { program.exports._start() } catch (e) {
    if (!(e instanceof Exit)) throw e
    if (e.code) throw new Error(`the server stopped with status ${e.code}: ${words.decode(join(log))}`)
  }
  return { output: words.decode(join(out)), ran }
}

let count = 0
/** Calls one tool. Returns `{ ok, answer, ran, ms }`. */
export function call(module, db, name, args) {
  const began = performance.now()
  const { output, ran } = serve(module, db, JSON.stringify({ jsonrpc: '2.0', id: ++count, method: 'tools/call', params: { name, arguments: args } }) + '\n')
  const reply = JSON.parse(output)
  if (reply.error) return { ok: false, answer: { problems: [{ message: reply.error.message }] }, ran, ms: performance.now() - began }
  return { ok: !reply.result.isError, answer: JSON.parse(reply.result.content[0].text), ran, ms: performance.now() - began }
}

function join(parts) {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { all.set(p, at); at += p.length }
  return all
}
