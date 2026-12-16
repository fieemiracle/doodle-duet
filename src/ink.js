const widths = { pen: 9, bold: 19, eraser: 49 }
const fallback = ['#ffae49', '#ff7279', '#6ad7bb', '#91bafc', '#b598f3']
const midpoint = (a, b) => [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5]

// Draw only the newest quadratic segment. Replaying the same segments keeps
// erasing, antialiasing and single taps consistent across undo/redo.
function segment(ctx, stroke, i, finish = false) {
  const { points, tool } = stroke
  const current = points[i]
  const prev = points[i - 1]
  ctx.lineWidth = widths[tool] * ctx.canvas.width / 900
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.strokeStyle = ctx.fillStyle = '#24232b'
  ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over'
  ctx.beginPath()
  if (!i) {
    ctx.arc(...current, ctx.lineWidth / 2, 0, Math.PI * 2)
    ctx.fill()
  } else if (finish) {
    ctx.moveTo(...midpoint(prev, current))
    ctx.lineTo(...current)
    ctx.stroke()
  } else {
    ctx.moveTo(...(i === 1 ? prev : midpoint(points[i - 2], prev)))
    ctx.quadraticCurveTo(...prev, ...midpoint(prev, current))
    ctx.stroke()
  }
  ctx.globalCompositeOperation = 'source-over'
}

export function attachInk(canvas, onChange = () => {}) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const history = []
  let cursor = 0
  let tool = 'pen'
  let active = null
  let locked = false
  let colored = false
  let ink = false
  const prevTouch = canvas.style.touchAction
  canvas.style.touchAction = 'none'
  const wipe = () => ctx.clearRect(0, 0, canvas.width, canvas.height)
  wipe()

  function changed() {
    // An eraser pass can remove the last mark. Don't enable guessing on a blank board.
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    ink = false
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 60) { ink = true; break }
    }
    onChange()
  }

  function replay(next) {
    if (active || locked || next < 0 || next > history.length) return
    cursor = next
    wipe()
    let first = cursor
    while (first > 0 && history[first - 1] !== null) first--
    for (let i = first; i < cursor; i++) {
      const stroke = history[i]
      const length = stroke.points.length
      for (let j = 0; j < length; j++) segment(ctx, stroke, j)
      if (length > 1) segment(ctx, stroke, length - 1, true)
    }
    changed()
  }

  function commit(stroke) {
    history.length = cursor
    history.push(stroke)
    cursor++
    changed()
  }

  function add(e, rect) {
    if (!rect.width || !rect.height) return
    const x = (e.clientX - rect.left) * canvas.width / rect.width
    const y = (e.clientY - rect.top) * canvas.height / rect.height
    const { points } = active
    const prev = points[points.length - 1]
    if (prev && Math.hypot(prev[0] - x, prev[1] - y) < 0.8) return
    points.push([x, y])
    segment(ctx, active, points.length - 1)
  }

  function start(e) {
    if (locked || active || e.button !== 0 || e.isPrimary === false) return
    e.preventDefault()
    canvas.setPointerCapture(e.pointerId)
    active = { id: e.pointerId, tool, points: [] }
    add(e, canvas.getBoundingClientRect())
  }

  function move(e) {
    if (active?.id !== e.pointerId || locked) return
    const rect = canvas.getBoundingClientRect()
    const samples = e.getCoalescedEvents?.()
    if (samples?.length) for (const sample of samples) add(sample, rect)
    else add(e, rect)
  }

  function finish(e) {
    if (!active || (e && active.id !== e.pointerId)) return
    if (e?.type === 'pointerup') add(e, canvas.getBoundingClientRect())
    const stroke = active
    active = null
    if (canvas.hasPointerCapture(stroke.id)) canvas.releasePointerCapture(stroke.id)
    const n = stroke.points.length
    if (n > 1) segment(ctx, stroke, n - 1, true)
    if (n && !locked) commit(stroke)
  }

  const events = { pointerdown: start, pointermove: move, pointerup: finish,
    pointercancel: finish, lostpointercapture: finish }
  for (const [type, handler] of Object.entries(events)) canvas.addEventListener(type, handler)

  return {
    flush: () => finish(),
    undo: () => replay(cursor - 1),
    redo: () => replay(cursor + 1),
    hasInk: () => ink,
    canUndo: () => !locked && cursor > 0,
    canRedo: () => !locked && cursor < history.length,
    setTool(next) { if (Object.prototype.hasOwnProperty.call(widths, next)) tool = next },
    clear() {
      if (locked || active || !ink) return
      wipe()
      commit(null)
    },
    reveal(palette) {
      if (colored) return
      finish()
      locked = colored = true
      colorDrawing(ctx, palette)
    },
    dispose() {
      locked = true
      for (const [type, handler] of Object.entries(events)) canvas.removeEventListener(type, handler)
      finish()
      history.length = cursor = 0
      canvas.style.touchAction = prevTouch
    },
  }
}

function colorDrawing(ctx, palette) {
  const colors = [...new Set((palette || []).filter(c => /^#([\da-f]{3}|[\da-f]{6})$/i.test(c)))]
  if (!colors.length) colors.push(...fallback)
  const { width: w, height: h } = ctx.canvas
  const n = w * h
  const image = ctx.getImageData(0, 0, w, h)
  const { data } = image
  const labels = new Int32Array(n)
  const queue = new Int32Array(n)
  let tail = 0

  // First grow the ink mask to bridge tiny gaps, without changing the visible drawing.
  // Negative labels mark ink, positive labels mark connected components.
  for (let i = 0; i < n; i++) {
    if (data[i * 4 + 3] >= 96) {
      labels[i] = -1
      queue[tail++] = i
    }
  }
  if (!tail) return

  function visit(i, label) {
    if (labels[i] === 0) {
      labels[i] = label
      queue[tail++] = i
    }
  }
  function expand(i) {
    const label = labels[i]
    if (i >= w) visit(i - w, label)
    if (i < n - w) visit(i + w, label)
    if (i % w) visit(i - 1, label)
    if (i % w < w - 1) visit(i + 1, label)
  }
  let head = 0
  const margin = Math.max(2, Math.round(w / 110))
  for (let depth = 0; depth < margin; depth++) {
    const end = tail
    while (head < end) expand(queue[head++])
  }

  // Find enclosed regions. Leave every region touching the edge transparent.
  const regions = []
  let id = 0
  let area = 0
  for (let i = 0; i < n; i++) {
    if (labels[i]) continue
    tail = 0
    visit(i, ++id)
    let exterior = false
    for (head = 0; head < tail; head++) {
      const j = queue[head]
      if (j < w || j >= n - w || !(j % w) || j % w === w - 1) exterior = true
      expand(j)
    }
    if (!exterior && tail > 12) {
      regions.push({ id, area: tail })
      area += tail
    }
  }

  // Open sketches such as a lightning bolt still get a colored reveal.
  if (area < n * 0.001) {
    const gradient = ctx.createLinearGradient(0, h, w, 0)
    const stops = colors.length > 1 ? colors : [...colors, fallback[1]]
    stops.forEach((color, i) => gradient.addColorStop(i / (stops.length - 1), color))
    ctx.save()
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
    // Darken pale pen colors for contrast when no closed shape could be filled.
    ctx.save()
    ctx.globalCompositeOperation = 'source-atop'
    ctx.fillStyle = 'rgba(28,21,37,.25)'
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
    return
  }

  // Give the largest region the primary color, then restore the gap margin
  // from both sides so the fills meet the original antialiased edges.
  const paints = new Map()
  regions.sort((a, b) => b.area - a.area).forEach((region, index) => {
    let hex = colors[index % colors.length].slice(1)
    if (hex.length === 3) hex = [...hex].map(c => c + c).join('')
    const rgb = Number.parseInt(hex, 16)
    paints.set(region.id, [rgb >> 16, (rgb >> 8) & 255, rgb & 255])
  })
  tail = 0
  for (let i = 0; i < n; i++) {
    if (labels[i] > 0) queue[tail++] = i
    else if (data[i * 4 + 3] < 96) labels[i] = 0
  }
  for (head = 0; head < tail; head++) expand(queue[head])
  for (let i = 0; i < n; i++) {
    const color = paints.get(labels[i])
    if (!color) continue
    const k = i * 4
    const a = data[k + 3] / 255
    for (let c = 0; c < 3; c++) data[k + c] = data[k + c] * a + color[c] * (1 - a)
    data[k + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
}
