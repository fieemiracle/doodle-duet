// Identify real strokes separately from isolated pixels left by the eraser.
// Keep disconnected details (eyes, seeds, rays) once there is a drawing.
export function cropRect({ data, width, height }) {
  const mask = new Uint8Array(width * height)
  let count = 0
  for (let i = 0; i < mask.length; i++) {
    const k = i * 4
    if (data[k + 3] < 48) continue
    const darkness = 255 - (data[k] + 2 * data[k + 1] + data[k + 2]) / 4
    if (darkness * data[k + 3] < 40 * 255) continue
    mask[i] = 1
    count++
  }
  if (count < 12) return null

  let left = width, top = height, right = -1, bottom = -1
  let hasStroke = false
  const queue = new Uint32Array(count)
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    queue[0] = i
    mask[i] = 0
    let size = 1
    let x0 = width, y0 = height, x1 = -1, y1 = -1
    for (let j = 0; j < size; j++) {
      const x = queue[j] % width
      const y = Math.floor(queue[j] / width)
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
      // Eight neighbors keep thin diagonal marks connected.
      for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
        for (let col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
          const p = row * width + col
          if (!mask[p]) continue
          mask[p] = 0
          queue[size++] = p
        }
      }
    }
    if (size < 5) continue
    const w = x1 - x0 + 1, h = y1 - y0 + 1
    // The widest brush is 19 px. Reject round taps without requiring a
    // closed shape, a minimum fraction of the board, or multiple strokes.
    const span = Math.max(w, h)
    const tap = span <= 21 && Math.min(w, h) >= span * 0.75 && size >= w * h * 0.6
    if (span >= 12 && !tap) hasStroke = true
    left = Math.min(left, x0)
    right = Math.max(right, x1)
    top = Math.min(top, y0)
    bottom = Math.max(bottom, y1)
  }
  return hasStroke ? { x: left, y: top, width: right - left + 1, height: bottom - top + 1 } : null
}

// Read only the transparent board. The game labels, prompts and answer never
// enter the PNG, and padding is added even when the sketch touches an edge.
export function prepareSketch(canvas) {
  const { width, height } = canvas
  if (!width || !height) return null
  const source = canvas.getContext('2d')
  const rect = cropRect(source.getImageData(0, 0, width, height))
  if (!rect) return null

  const scale = 512 / Math.max(rect.width, rect.height)
  const w = Math.round(rect.width * scale)
  const h = Math.round(rect.height * scale)
  const out = canvas.ownerDocument.createElement('canvas')
  out.width = Math.max(192, w + 128)
  out.height = Math.max(192, h + 128)
  const ctx = out.getContext('2d', { alpha: false })
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(canvas, rect.x, rect.y, rect.width, rect.height,
    (out.width - w) / 2, (out.height - h) / 2, w, h)
  return out.toDataURL('image/png')
}
