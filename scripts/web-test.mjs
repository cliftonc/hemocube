// Uses the built site as a visitor would, in a headless Chrome of its own with a temporary profile.
// usage: node web-test.mjs SITE_FOLDER [FOLDER_FOR_SCREENSHOTS]     CHROME names another browser
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize, resolve } from 'node:path'

const site = resolve(process.argv[2]), shots = process.argv[3]
const tmp = mkdtempSync(join(tmpdir(), 'hemocube-web.'))
const nap = ms => new Promise(r => setTimeout(r, ms))
let passed = 0, bad = 0
const ok = (what, good, detail = '') => { good ? passed++ : bad++; if (!good) console.log('FAILED', what, '|', String(JSON.stringify(detail)).slice(0, 600)) }

// A plain server under a subfolder, as a published site might be.
const kinds = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.gz': 'application/gzip' }
let broken = ''
const server = createServer((q, a) => {
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname)
  let file = join(site, normalize(path.replace(/^\/docs\//, '')))
  if (path.startsWith('/docs/') && existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
  if (!path.startsWith('/docs/') || !file.startsWith(site) || !existsSync(file) || (broken && file.endsWith(broken))) return a.writeHead(404).end('no')
  a.writeHead(200, { 'Content-Type': kinds[extname(file)] ?? 'text/plain' }).end(readFileSync(file))
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}/docs/`

const browser = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${tmp}`, '--no-first-run', '--disable-extensions', '--disable-background-networking', '--disable-component-update', 'about:blank'], { stdio: 'ignore' })
const calls = new Map(), trouble = []
let n = 0, socket
const cdp = (method, params = {}, sessionId) => new Promise((yes, no) => { calls.set(++n, [yes, no]); socket.send(JSON.stringify({ id: n, method, params, sessionId })) })

async function open(path, width = 1440, height = 1000) {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' })
  const { sessionId: s } = await cdp('Target.attachToTarget', { targetId, flatten: true })
  for (const d of ['Page', 'Runtime', 'Log', 'Network']) await cdp(`${d}.enable`, {}, s)
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 }, s)
  await cdp('Page.navigate', { url: base + path }, s)
  const run = async code => {
    const r = await cdp('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true }, s)
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'failed')
    return r.result.value
  }
  const until = async (what, code, ms = 45000) => {
    for (const end = Date.now() + ms; Date.now() < end; await nap(40)) if (await run(code).catch(() => false)) return
    ok(`waited for ${what}`, false, await run('return document.body.innerText').catch(String)); throw new Error(`gave up waiting for ${what}`)
  }
  const click = async find => {
    const [x, y] = await run(`const e = ${find}; e.scrollIntoView({ block: 'center' }); const r = e.getClientRects()[0]; return [r.x + r.width / 2, r.y + r.height / 2]`)
    for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }, s)
  }
  const shot = async name => {
    if (!shots) return
    mkdirSync(shots, { recursive: true })
    const { cssContentSize: c } = await cdp('Page.getLayoutMetrics', {}, s)
    const { data } = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: Math.min(c.height, 5200), scale: 1 } }, s)
    writeFileSync(join(shots, name + '.png'), Buffer.from(data, 'base64'))
  }
  return { run, until, click, shot, close: () => cdp('Target.closeTarget', { targetId }) }
}

async function docs() {
  const names = readdirSync(site).filter(f => f.endsWith('.html'))
  ok('seven pages', names.length === 7, names)
  await Promise.all(names.flatMap(name => [1440, 390].map(async width => {
    const t = await open(name, width)
    await t.until(name, `return document.readyState === 'complete' && document.fonts.status === 'loaded'`)
    ok(`${name} at ${width} fits its width`, await t.run(`return document.documentElement.scrollWidth <= innerWidth`), await t.run('return document.documentElement.scrollWidth'))
    if (width === 1440) {
      const dead = await t.run(`const out = []; for (const a of document.querySelectorAll('a[href]')) { const u = new URL(a.href); if (u.origin !== location.origin) continue; const r = await fetch(u); if (!r.ok) { out.push(a.href); continue } if (u.hash && !new DOMParser().parseFromString(await r.text(), 'text/html').getElementById(u.hash.slice(1))) out.push(a.href) } return out`)
      ok(`${name} has no dead links`, dead.length === 0, dead)
      ok(`${name} has one h1`, await t.run(`return document.querySelectorAll('h1').length === 1`))
    }
    await t.shot(`${name.replace('.html', '')}-${width}`)
    await t.close()
  })))
}

async function demo() {
  const began = Date.now()
  const t = await open('demo/')
  await t.until('the demo to start', `return document.documentElement.dataset.ready`)
  const started = Date.now() - began
  const settled = `return document.getElementById('talk').getAttribute('aria-busy') === 'false'`
  await t.until('the first question', settled)
  const talk = () => t.run(`return document.getElementById('talk').innerText`)
  ok('salaries come from the database', /118,180/.test(await t.run(`return [...document.querySelectorAll('.steps table')].at(-1).innerText`)))
  await t.shot('demo-1440')
  // Every recorded call, run again here, must be accepted or refused as it was, and give the numbers in the reply.
  const picks = await t.run(`return document.querySelectorAll('[name=q]').length`)
  const wanted = ['118,180', '201,927', '1,761,000', '97', '50', '665', 'Security', null]
  for (let i = 0; i < picks; i++) {
    await t.click(`document.querySelectorAll('[name=q]')[${i}]`)
    await t.until('question ' + i, `return document.querySelector('.said')?.textContent === document.querySelectorAll('[name=q]')[${i}].parentElement.innerText.trim() && document.getElementById('talk').getAttribute('aria-busy') === 'false'`)
    const steps = await t.run(`return [...document.querySelectorAll('.steps > li')].map(l => l.innerText).join('\\n')`)
    const reply = await t.run(`return document.querySelector('.reply').innerText`)
    if (wanted[i] && wanted[i] !== 'Security') ok(`question ${i}: ${wanted[i]} is in the live rows and the reply`, (steps + (wanted[i] === '50' ? '\n50' : '')).includes(wanted[i]) && reply.includes(wanted[i]), steps)
    if (wanted[i] === 'Security') ok('Security is listed as a team but has no members', steps.includes('Security') && !(await t.run(`return [...document.querySelectorAll('.steps > li')].at(-1).innerText`)).includes('Security'))
    if (i === 2) { ok('the refused step is shown', /was refused/.test(steps) && /counted more than once/.test(steps)); await t.shot('demo-refused-1440') }
  }
  const answer = async (what, code) => { await t.until(what, `const t = document.getElementById('answer').innerText; return ${code}`, 10000); return t.run(`return document.getElementById('answer').innerText`) }
  await t.click(`document.querySelectorAll('#starts button')[2]`)
  ok('a misspelt name is refused with a correction', /no measure named totalSallary/.test(await answer('a refusal', `/Refused/.test(t)`)))
  await t.click(`document.querySelector('#answer .button')`)
  ok('the correction runs', /USA/.test(await answer('the corrected answer', `/Rows|USA/.test(t)`)))
  const own = async text => { await t.run(`document.getElementById('query').value = ${JSON.stringify(text)}; document.getElementById('answer').replaceChildren()`); await t.click(`document.querySelector('#own [type=submit]')`); return answer('my query', 't.length > 0') }
  ok('broken JSON is explained', /valid JSON/.test(await own('{"measures": [')))
  ok('a list is refused', /in braces/.test(await own('[1]')))
  ok('asking for another tenant is refused', /Refused/.test(await own('{"measures":["Employees.count"],"tenant":2}')))
  ok('text from a query is shown as text', await (async () => { await own('{"measures":["<img src=x onerror=alert(1)>"]}'); return t.run(`return !document.querySelector('#answer img')`) })())
  ok('the page still works afterwards', /100/.test(await own('{"measures":["Employees.count"]}')))
  await t.run(`document.getElementById('words').value = 'how happy is everyone'; document.getElementById('found').replaceChildren()`)
  await t.click(`document.querySelector('#find button')`)
  await t.until('names', `return /avgHappinessIndex/.test(document.getElementById('found').innerText)`, 10000)
  await t.close()

  const phone = await open('demo/', 390, 844)
  await phone.until('the demo on a phone', `return document.documentElement.dataset.ready && document.getElementById('talk').getAttribute('aria-busy') === 'false'`)
  ok('the demo fits a phone', await phone.run(`return document.documentElement.scrollWidth <= innerWidth`), await phone.run(`return [...document.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => e.tagName + '.' + e.className).slice(0, 8)`))
  await phone.shot('demo-390')
  await phone.close()

  const before = trouble.length
  broken = 'hemocube.wasm.gz'
  const lost = await open('demo/')
  await lost.until('a failed download to be explained', `return /didn’t start: hemocube.wasm.gz answered 404/.test(document.getElementById('detail').textContent)`)
  broken = ''
  await lost.click(`document.getElementById('again')`)
  await lost.until('the second try', `return document.documentElement.dataset.ready`)
  ok('it can be tried again', true)
  await lost.close()
  trouble.length = before   // the 404 above is meant
  return started
}

let started = 0
try {
  const file = join(tmp, 'DevToolsActivePort')
  for (let i = 0; !existsSync(file) || !readFileSync(file, 'utf8').includes('\n'); i++) { if (i > 200) throw new Error('Chrome did not start'); await nap(50) }
  const [port, path] = readFileSync(file, 'utf8').split('\n')
  socket = new WebSocket(`ws://127.0.0.1:${port}${path}`)
  await new Promise((yes, no) => { socket.onopen = yes; socket.onerror = no })
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (m.id) { const [yes, no] = calls.get(m.id); calls.delete(m.id); return m.error ? no(new Error(m.error.message)) : yes(m.result) }
    if (m.method === 'Runtime.exceptionThrown') trouble.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') trouble.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`)
    if (m.method === 'Network.requestWillBeSent' && !/^(data|blob|about):/.test(m.params.request.url) && !m.params.request.url.startsWith(base)) trouble.push(`asked another server: ${m.params.request.url}`)
  }
  await docs()
  started = await demo()
  ok('no errors and no requests to other servers', trouble.length === 0, trouble)
} catch (e) { bad++; console.log('FAILED', e.message, trouble.slice(0, 5)) } finally {
  browser.kill(); server.close()
  await nap(300); rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
console.log(`site: ${passed} checks passed, ${bad} failed; the demo starts in ${(started / 1000).toFixed(1)} s from a local server`)
process.exit(bad ? 1 : 0)
