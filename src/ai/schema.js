// Only return fresh, validated data. Never pass model-supplied SVG markup to the DOM.
function check(ok, field = 'JSON') {
  if (!ok) throw new TypeError('AI 返回的' + field + '格式不正确')
}

function fieldOf(object, key) {
  const desc = Object.getOwnPropertyDescriptor(object, key)
  check(desc && Object.hasOwn(desc, 'value'), key)
  return desc.value
}

function record(raw, keys) {
  if (typeof raw === 'string') {
    check(raw.length <= 32768)
    let json = raw.trim()
    if (json.startsWith('```')) {
      const match = /^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i.exec(json)
      check(match)
      json = match[1]
    }
    try { raw = JSON.parse(json) }
    catch { check(false) }
  }
  check(raw !== null && typeof raw === 'object' && !Array.isArray(raw))
  const proto = Object.getPrototypeOf(raw)
  check(proto === Object.prototype || proto === null)
  const fields = Object.create(null)
  for (const key of Reflect.ownKeys(raw)) {
    check(keys.includes(key))
    fields[key] = fieldOf(raw, key)
  }
  return fields
}

function list(value, min, max, parse) {
  check(Array.isArray(value) && value.length >= min && value.length <= max, '数组')
  const result = []
  for (let i = 0; i < value.length; i++) result.push(parse(fieldOf(value, i), i))
  return result
}

function text(value, title = false) {
  check(typeof value === 'string' && value.length <= 180, '文字')
  const s = value.trim()
  check(s.length && [...s].length <= (title ? 14 : 80), '文字长度')
  // Limit to visible labels and punctuation. Reject markup, entities and bidi overrides.
  const allowed = title
    ? /^[\p{Script=Han}A-Za-z0-9][\p{Script=Han}A-Za-z0-9 ·-]*$/u
    : /^[\p{Script=Han}A-Za-z0-9 ·，。！？、；：“”‘’「」【】（）《》…—,.!?():;%-]+$/u
  check(allowed.test(s), '文字')
  return s
}

function color(value) {
  check(typeof value === 'string' && /^#[a-fA-F0-9]{6}$/.test(value), '颜色')
  return value
}

const arity = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }
const number = /[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?/y
const ws = /[ \t\r\n]/
const pathCheck = ok => check(ok, 'SVG 路径')

// SVG automatically scales up undersized radii. Check the effective radii too,
// so an extremely thin ellipse cannot produce an enormous path between nearby points.
function arc([rx, ry, angle], dx, dy) {
  pathCheck(rx >= 0 && rx <= 320 && ry >= 0 && ry <= 260 && Math.abs(angle) <= 360)
  if (!rx || !ry) return // SVG treats a zero-radius arc as a line.
  const r = angle * Math.PI / 180
  const c = Math.cos(r), s = Math.sin(r)
  const scale = Math.hypot((c * dx + s * dy) / rx, (c * dy - s * dx) / ry) / 2
  pathCheck(scale * Math.max(rx, ry) <= 400)
}

function path(value, budget) {
  pathCheck(typeof value === 'string' && value.length <= 1024)
  budget.chars += value.length
  const d = value.trim()
  pathCheck(budget.chars <= 16000 && /^[Mm]/.test(d))
  let i = 0, op = '', previous = '', visible = false
  let x = 0, y = 0, startX = 0, startY = 0, cx = 0, cy = 0

  function skip() {
    while (i < d.length && ws.test(d[i])) i++
  }
  function read(allowComma, flag) {
    skip()
    if (allowComma && d[i] === ',') { i++; skip() }
    if (flag) {
      pathCheck(d[i] === '0' || d[i] === '1')
      return Number(d[i++])
    }
    number.lastIndex = i
    const token = number.exec(d)
    pathCheck(token && token[0].length <= 24)
    i = number.lastIndex
    const n = Number(token[0])
    pathCheck(Number.isFinite(n) && Math.abs(n) <= 1024)
    return n
  }
  function control(a, b) {
    // Bezier handles may extend slightly beyond the viewBox.
    pathCheck(a >= -64 && a <= 384 && b >= -64 && b <= 324)
    if (a !== x || b !== y) visible = true
    cx = a
    cy = b
  }
  while (i < d.length) {
    const explicit = /[a-zA-Z]/.test(d[i])
    if (explicit) op = d[i++]
    const cmd = op.toUpperCase()
    pathCheck(Object.hasOwn(arity, cmd) && ++budget.steps <= 512)
    const v = []
    for (let k = 0; k < arity[cmd]; k++) {
      v.push(read(!explicit || k > 0, cmd === 'A' && (k === 3 || k === 4)))
    }
    const ox = op === cmd ? 0 : x, oy = op === cmd ? 0 : y
    let endX, endY
    if (cmd === 'Z') {
      endX = startX
      endY = startY
      op = '' // No implicit numbers may follow a closepath.
    } else if (cmd === 'H') {
      endX = ox + v[0]
      endY = y
    } else if (cmd === 'V') {
      endX = x
      endY = oy + v[0]
    } else {
      endX = ox + v[v.length - 2]
      endY = oy + v[v.length - 1]
    }
    pathCheck(endX >= 0 && endX <= 320 && endY >= 0 && endY <= 260)
    if (cmd === 'M') {
      startX = endX
      startY = endY
      op = op === 'M' ? 'L' : 'l'
    } else if (endX !== x || endY !== y) {
      visible = true
    }
    if (cmd === 'A') arc(v, endX - x, endY - y)
    if (cmd === 'C' || cmd === 'Q') control(ox + v[0], oy + v[1])
    if (cmd === 'S' && (previous === 'C' || previous === 'S')) control(2*x - cx, 2*y - cy)
    if (cmd === 'C' || cmd === 'S') control(ox + v[v.length - 4], oy + v[v.length - 3])
    if (cmd === 'T') {
      if (previous === 'T' || previous === 'Q') control(2*x - cx, 2*y - cy)
      else control(x, y)
    }
    x = endX
    y = endY
    previous = cmd
    skip()
  }
  pathCheck(visible)
  return d
}

export function parseQuestion(raw) {
  const q = record(raw, ['name', 'category', 'aliases', 'hint', 'parts'])
  const name = text(q.name, true)
  const category = text(q.category, true)
  const aliases = list(q.aliases === undefined ? [] : q.aliases, 0, 8, a => text(a, true))
  const hint = text(q.hint)
  const budget = { chars: 0, steps: 0 }
  const parts = list(q.parts, 1, 40, pair => list(pair, 2, 2, (item, i) =>
    i === 0 ? path(item, budget) : item === 'none' ? item : color(item)))
  check(parts.some(([, fill]) => fill !== 'none'), '画面颜色')
  return { name, category, aliases, hint, parts }
}

export function parseGuess(raw) {
  const g = record(raw, ['guess', 'reason', 'palette'])
  const guess = text(g.guess, true)
  const reason = g.reason === undefined || g.reason === '' ? '' : text(g.reason)
  const palette = list(g.palette === undefined ? [] : g.palette, 0, 8, color)
  return { guess, reason, palette }
}

export function parseJudgment(raw) {
  const { correct } = record(raw, ['correct'])
  check(typeof correct === 'boolean', '判断结果')
  return { correct }
}
