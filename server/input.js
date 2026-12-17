import { requestFor } from '../src/ai/prompts.js'

const limit = 620000
const fields = {
  question: ['kind', 'topics', 'avoid', 'level'],
  guess: ['kind', 'image', 'rejected'],
  judge: ['kind', 'name', 'answer']
}

function check(ok) {
  if (!ok) throw Error('invalid')
}

// Count actual bytes, even for chunked bodies and understated Content-Length.
// Grow one bounded buffer instead of retaining arbitrarily many small chunks.
async function readBytes(request) {
  const declared = request.headers.get('content-length')
  if (declared !== null) {
    check(/^\d+$/.test(declared))
    if (Number(declared) > limit) throw Error('size')
  }
  const reader = request.body.getReader()
  let bytes = new Uint8Array(1024), used = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      check(value instanceof Uint8Array)
      const next = used + value.byteLength
      if (next > limit) {
        reader.cancel().catch(() => {})
        throw Error('size')
      }
      if (next > bytes.length) {
        const expanded = new Uint8Array(Math.min(limit, Math.max(next, bytes.length * 2)))
        expanded.set(bytes)
        bytes = expanded
      }
      bytes.set(value, used)
      used = next
    }
  } finally {
    reader.releaseLock()
  }
  return bytes.subarray(0, used)
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0)
  return n
})

// Accept a single, bounded PNG from canvas.toDataURL. Validate the chunk
// envelope without inflating image data on the public request path.
function checkSketch(url) {
  const data = url.slice('data:image/png;base64,'.length)
  check(data.length % 4 === 0)
  const binary = atob(data)
  check(binary.length >= 67 && binary.startsWith('\x89PNG\r\n\x1a\n'))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i)
  const view = new DataView(bytes.buffer)
  check(view.getUint32(8) === 13 && binary.slice(12, 16) === 'IHDR')
  const w = view.getUint32(16), h = view.getUint32(20)
  check(w >= 192 && w <= 640 && h >= 192 && h <= 640)
  check(bytes[24] === 8 && [0, 2, 3, 4, 6].includes(bytes[25]))
  check(bytes[26] === 0 && bytes[27] === 0 && bytes[28] <= 1)

  let imageSize = 0
  for (let i = 8; i + 12 <= bytes.length;) {
    const size = view.getUint32(i)
    const end = i + 8 + size
    check(end + 4 <= bytes.length)
    const type = binary.slice(i + 4, i + 8)
    let crc = 0xffffffff
    for (let j = i + 4; j < end; j++) crc = crcTable[(crc ^ bytes[j]) & 255] ^ (crc >>> 8)
    check(((crc ^ 0xffffffff) >>> 0) === view.getUint32(end))
    if (type === 'IEND') {
      check(!size && imageSize >= 16 && end + 4 === bytes.length)
      return
    }
    if (type === 'IDAT') imageSize += size
    else if (i !== 8) {
      // Color profiles, palette, transparency and display metadata only.
      check(!imageSize && /^(PLTE|cHRM|gAMA|iCCP|sBIT|sRGB|bKGD|pHYs|tRNS|cICP|mDCV|cLLI)$/.test(type))
    }
    i = end + 4
  }
  throw Error('invalid')
}

export async function readInput(request) {
  try {
    check(request.method === 'POST')
    check(/^application\/json(?:\s*;\s*charset\s*=\s*(?:"utf-8"|utf-8))?$/i.test(request.headers.get('content-type')))
    check(!request.headers.has('content-encoding') || request.headers.get('content-encoding') === 'identity')
    const bytes = await readBytes(request)
    const input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    check(typeof input?.kind === 'string' && Object.hasOwn(fields, input.kind))
    check(Object.keys(input).every(k => fields[input.kind].includes(k)))
    requestFor(input) // Share all field types, ranges and prompt limits with the game.
    if (input.kind === 'guess') checkSketch(input.image)
    if (input.kind === 'judge') {
      for (const value of [input.name, input.answer]) {
        check(!/[\x00-\x1f\x7f]|\/\/|\b(?:data|javascript|mailto|file):|\bwww\./i.test(value))
      }
    }
    return input
  } catch (error) {
    throw Error(error?.message === 'size' ? 'size' : 'invalid')
  }
}
