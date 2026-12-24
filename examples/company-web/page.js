// The page around the demo. Every number it shows comes back from worker.js, which runs hemocube.
const $ = id => document.getElementById(id)
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k != null)); return n }

// Which of the recorded questions to offer, by their first words.
const SHOWN = ["What's the average", 'Which department wrote', 'What is the total salary', 'How many different people', 'how many employes', 'How many pull requests', 'Which teams have no', 'What was our revenue']
const STARTS = [
  ['Two totals at once', { measures: ['Employees.totalSalary', 'Productivity.totalLinesOfCode'], dimensions: ['Departments.name'] }],
  ['One that gets refused', { measures: ['Employees.totalSalary'], dimensions: ['Teams.name'] }],
  ['A misspelt name', { measures: ['Employees.totalSallary'], dimensions: ['Employees.contry'] }],
  ['Month by month', { measures: ['Productivity.totalPullRequests'], timeDimensions: [{ dimension: 'Productivity.date', granularity: 'month', dateRange: 'this year' }] }],
]

// ---- Talking to the worker ----

let worker, count = 0
const waiting = new Map()
const ask = (tool, args) => new Promise(done => { waiting.set(++count, done); worker.postMessage({ id: count, tool, args }) })
const mb = n => (n / 1e6).toFixed(1)

function failed(why) {
  worker.terminate()
  $('bar').hidden = true
  $('detail').textContent = `The demo didn’t start: ${why}. Check your connection, then try again.`
  $('again').hidden = false
}

function start() {
  worker = new Worker('worker.js', { type: 'module' })
  worker.onerror = e => { e.preventDefault(); failed('its files could not be loaded') }
  worker.onmessage = ({ data }) => {
    if (data.step === 'download') {
      $('bar').value = data.got / data.total
      $('detail').textContent = `Downloading Postgres, hemocube and the company’s data: ${mb(data.got)} of ${mb(data.total)} MB`
    } else if (data.step) {
      $('bar').removeAttribute('value')
      $('detail').textContent = data.step === 'create' ? 'Starting Postgres. This takes a few seconds.' : 'Loading 158,000 rows.'
    } else if (data.failed) failed(data.failed)
    else if (data.ready) ready()
    else { waiting.get(data.id)(data); waiting.delete(data.id) }
  }
}
$('again').onclick = () => { $('again').hidden = true; $('bar').hidden = false; start() }

// ---- Showing an answer ----

const titled = name => el('code', { textContent: name })
const isKey = c => /(^|\.)id$/.test(c.member)

function shown(value, column) {
  if (value === null) return el('span', { className: 'none', textContent: 'none' })
  if (typeof value === 'number' && !isKey(column)) return value.toLocaleString('en-GB', { maximumFractionDigits: 2 })
  return String(value)
}

function table(a, most = 12) {
  if (!a.rows.length) return el('p', { className: 'hint', textContent: 'No rows.' })
  const wide = a.columns.map(c => c.type === 'number' ? 'num' : '')
  const row = r => el('tr', {}, ...a.columns.map((c, i) => el('td', { className: wide[i] }, shown(r[c.member], c))))
  const t = el('table', {}, el('thead', {}, el('tr', {}, ...a.columns.map((c, i) => el('th', { scope: 'col', className: wide[i], title: c.member }, c.title)))), el('tbody', {}, ...a.rows.slice(0, most).map(row)))
  const box = el('div', { className: 'scroll', tabIndex: 0, role: 'region' }, t)
  box.setAttribute('aria-label', 'Rows')
  const left = a.rows.length - most
  return el('div', {}, box, left > 0 || a.moreRows ? el('p', { className: 'hint', textContent: left > 0 ? `and ${left} more rows${a.moreRows ? ', with others beyond the limit' : ''}` : 'More rows matched than the limit allows.' }) : null)
}

function problems(a, use) {
  const list = (a.problems ?? []).map(p => el('div', { className: 'refused' },
    el('p', {}, el('strong', { textContent: 'Refused. ' }), p.message),
    p.suggestions?.length ? el('p', { className: 'hint' }, 'Suggested: ', ...p.suggestions.flatMap((s, i) => i ? [', ', titled(s)] : [titled(s)])) : null))
  if (a.correctedQuery && use) list.push(el('button', { type: 'button', className: 'button', textContent: 'Use the corrected query', onclick: () => use(a.correctedQuery) }))
  return el('div', { className: 'stack' }, ...list)
}

function found(a) {
  if (!a.cubes?.length) return el('p', { className: 'hint', textContent: 'Nothing fits those words.' })
  const names = (what, items) => items?.length ? el('p', {}, el('span', { className: 'what', textContent: what }), ...items.flatMap((x, i) => i ? [' ', titled(x.member)] : [titled(x.member)])) : null
  return el('ul', { className: 'found' }, ...a.cubes.slice(0, 6).map(c => el('li', {}, el('strong', { textContent: c.title }), el('p', { className: 'hint', textContent: c.description ?? '' }), names('Measures', c.measures), names('Split by', c.dimensions))))
}

const folded = (title, text) => el('details', {}, el('summary', { textContent: title }), el('pre', { tabIndex: 0 }, el('code', { textContent: text })))
const pretty = q => JSON.stringify(q, null, 2).replace(/\[\s+("[^"\n]*"|[\d.]+)((?:,\s+(?:"[^"\n]*"|[\d.]+))*)\s+\]/g, (_, a, b) => `[${a}${b.replace(/,\s+/g, ', ')}]`)

function outcome({ ok, answer: a, ran, ms }, tool, use) {
  const body = !ok || (tool === 'validate' && !a.valid) ? problems(a, use) : tool === 'query' ? table(a) : tool === 'discover' ? found(a) : tool === 'validate' ? el('p', { textContent: 'This query is fine.' }) : el('p', {}, `${a.measures.length} measures and ${a.dimensions.length} dimensions of `, el('strong', { textContent: a.title }), '.')
  return el('div', { className: 'stack' }, body,
    a.notes?.length ? el('ul', { className: 'notes' }, ...a.notes.map(n => el('li', { textContent: n }))) : null,
    ran.length ? el('p', { className: 'time', textContent: `${ms.toFixed(0)} ms in this page, ${ran.reduce((t, r) => t + r.ms, 0).toFixed(0)} of them in Postgres` }) : null,
    a.sql ? folded('SQL that ran', a.sql) : null)
}

// Claude's replies use a little Markdown: bold, lists and tables.
function markdown(text) {
  const inline = s => s.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(p => p.startsWith('**') ? el('strong', { textContent: p.slice(2, -2) }) : p)
  const cells = l => l.replace(/^\||\|$/g, '').split('|').map(c => c.trim())
  return text.split(/\n{2,}/).map(block => {
    const lines = block.split('\n')
    if (lines[0].startsWith('|')) return el('div', { className: 'scroll', tabIndex: 0 }, el('table', {}, el('thead', {}, el('tr', {}, ...cells(lines[0]).map(c => el('th', { scope: 'col' }, ...inline(c))))), el('tbody', {}, ...lines.slice(2).map(l => el('tr', {}, ...cells(l).map(c => el('td', {}, ...inline(c))))))))
    if (lines[0].startsWith('- ')) return el('ul', {}, ...lines.map(l => el('li', {}, ...inline(l.slice(2)))))
    return el('p', {}, ...inline(lines.join(' ')))
  })
}

// ---- Pick a question ----

const VERB = { discover: 'looked for names', describe: 'read about a cube', validate: 'checked a query', query: 'wrote a cube query' }
let turn = 0

async function replay(q, recorded) {
  const mine = ++turn
  const talk = $('talk')
  talk.setAttribute('aria-busy', 'true')
  const steps = el('ol', { className: 'steps' })
  talk.replaceChildren(el('p', { className: 'said' }, q.question), steps)
  for (const { tool, arguments: args } of q.calls) {
    const got = await ask(tool, args)
    if (mine !== turn) return
    const refused = !got.ok
    steps.append(el('li', { className: refused ? 'bad' : '' },
      el('h3', {}, `Claude ${VERB[tool]}`, refused ? ' and was refused' : ''),
      folded('What it sent', pretty(args)),
      outcome(got, tool)))
  }
  const last = q.calls.filter(c => c.tool === 'query').at(-1)
  if (last) $('query').value = pretty(last.arguments)
  talk.append(el('div', { className: 'reply' }, el('h3', { textContent: 'Claude’s reply' }), ...markdown(q.reply), el('p', { className: 'hint', textContent: `Recorded on 24 December 2026 (${recorded.model}). The steps above ran just now.` })))
  talk.setAttribute('aria-busy', 'false')
}

// ---- Your own query ----

async function run() {
  let args
  const use = q => { $('query').value = pretty(q); run() }
  try { args = JSON.parse($('query').value) } catch (e) {
    return $('answer').replaceChildren(problems({ problems: [{ message: `That isn’t valid JSON: ${e.message}` }] }))
  }
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return $('answer').replaceChildren(problems({ problems: [{ message: 'A query is a JSON object, in braces.' }] }))
  $('answer').replaceChildren(outcome(await ask('query', args), 'query', use))
}
$('own').onsubmit = e => { e.preventDefault(); run() }
$('query').onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (!$('own').querySelector('button').disabled) run() } }
$('starts').append(...STARTS.map(([name, q]) => el('button', { type: 'button', className: 'button', disabled: true, textContent: name, onclick: () => { $('query').value = pretty(q); run() } })))

async function find() { $('found').replaceChildren(outcome(await ask('discover', { question: $('words').value }), 'discover')) }
$('find').onsubmit = e => { e.preventDefault(); find() }

// ---- Starting ----

const recorded = await (await fetch('recorded.json')).json()
const questions = SHOWN.map(s => recorded.questions.find(q => q.question.startsWith(s)))
$('questions').firstElementChild.append(...questions.map((q, i) => el('label', {}, el('input', { type: 'radio', name: 'q', checked: i === 0, onchange: () => replay(q, recorded) }), el('span', { textContent: q.question }))))
$('query').value = pretty(STARTS[0][1])
start()

async function ready() {
  $('start').hidden = true
  for (const b of document.querySelectorAll('main button[disabled], main fieldset[disabled]')) b.disabled = false
  document.documentElement.dataset.ready = 'true'
  const picked = [...document.querySelectorAll('[name=q]')].findIndex(r => r.checked)
  await Promise.all([replay(questions[picked], recorded), find()])
}
