import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { readInput } from '../server/input.js'

// Fetch Request objects only. Nothing is sent or fetched by these tests.
const endpoint = 'https://game.invalid/api/ai'
const post = (body, headers = {}) => new Request(endpoint, {
  method: 'POST', body, duplex: 'half',
  headers: { 'Content-Type': 'application/json', ...headers }
})
const parse = value => readInput(post(JSON.stringify(value)))
const invalid = { name: 'Error', message: 'invalid' }
const size = { name: 'Error', message: 'size' }

function chunk(type, data = Buffer.alloc(0)) {
  const result = Buffer.alloc(12 + data.length)
  result.writeUInt32BE(data.length)
  result.write(type, 4)
  data.copy(result, 8)
  let crc = 0xffffffff
  for (const byte of result.subarray(4, -4)) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
  }
  result.writeUInt32BE(~crc >>> 0, data.length + 8)
  return result
}

function png(w = 640, h = 192, extra = []) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(w)
  header.writeUInt32BE(h, 4)
  header[8] = 8
  header[9] = 6
  const pixels = deflateSync(Buffer.alloc((4 * w + 1) * h))
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('sRGB', Buffer.from([0])),
    ...extra, chunk('IDAT', pixels.subarray(0, 10)), chunk('IDAT', pixels.subarray(10)), chunk('IEND')
  ])
}
const toUrl = bytes => 'data:image/png;base64,' + bytes.toString('base64')
const sketch = { kind: 'guess', image: toUrl(png()), rejected: ['潜水艇'] }

test('Accept all three game tasks, optional fields and PNG size boundaries', async () => {
  for (const input of [
    { kind: 'question' },
    { kind: 'question', topics: ['海底世界'], avoid: ['水母', '章鱼'], level: 5 },
    sketch, { kind: 'guess', image: toUrl(png(192, 640)) },
    { kind: 'judge', name: '小提琴', answer: 'violin' }
  ]) assert.deepEqual(await parse(input), input)
})

test('Enforce task-specific field names and the shared prompt limits', async () => {
  for (const bad of [
    null, [], {}, { kind: 'constructor' }, { kind: ['question'] }, { kind: 'other' },
    { kind: 'question', model: 'other' }, { kind: 'question', level: 0 },
    { kind: 'question', url: 'https://example.invalid' }, { kind: 'question', topics: ['a\nb'] },
    { kind: 'question', avoid: Array(26).fill('猫') }, { kind: 'question', answer: '猫' },
    { ...sketch, name: '答案' }, { ...sketch, rejected: Array(6).fill('猫') },
    { ...sketch, image: 'https://example.invalid/sketch.png' }, { ...sketch, image: 'data:image/svg+xml,<svg/>' },
    { kind: 'judge', name: '鱼', answer: '' }, { kind: 'judge', name: '鱼', answer: 'a'.repeat(33) },
    { kind: 'judge', name: '鱼', answer: 'http://example.invalid' },
    { kind: 'judge', name: '鱼', answer: '鱼', messages: [] }
  ]) await assert.rejects(parse(bad), invalid)
  await assert.rejects(readInput(post('{"kind":"question","__proto__":{}}')), invalid)
})

test('Validate PNG signature, IHDR, dimensions, chunk lengths, checksum and final boundary', async () => {
  const bytes = png()
  const corrupt = Buffer.from(bytes)
  corrupt[corrupt.length - 20] ^= 1
  const hugeChunk = Buffer.from(bytes)
  hugeChunk.writeUInt32BE(0xffffffff, 33)
  for (const bad of [
    Buffer.alloc(120), bytes.subarray(0, 33), corrupt, hugeChunk,
    png(191, 256), png(256, 191), png(641, 192), png(192, 641),
    png(200, 200, [chunk('IHDR', Buffer.alloc(13))]),
    png(200, 200, [chunk('acTL', Buffer.alloc(8))]),
    bytes.subarray(0, -12), Buffer.concat([bytes, Buffer.from('extra')])
  ]) await assert.rejects(parse({ kind: 'guess', image: toUrl(bad) }), invalid)
  await assert.rejects(parse({ ...sketch, image: sketch.image + '=' }), invalid)
})

test('Reject invalid HTTP envelopes, malformed UTF-8 and JSON without exposing exceptions', async () => {
  const body = '{"kind":"question"}'
  for (const req of [
    new Request(endpoint), post(body, { 'Content-Type': 'text/plain' }),
    post(body, { 'Content-Encoding': 'gzip' }), post('{oops'), post(null),
    post(Buffer.concat([Buffer.from('{"kind":"judge","name":"鱼","answer":"'), Buffer.from([255]), Buffer.from('"}')])),
    post(new ReadableStream({ start(c) { c.error(new Error('private error')) } }))
  ]) await assert.rejects(readInput(req), invalid)
  const req = post(body, { 'Content-Type': 'application/json; charset=UTF-8' })
  assert.deepEqual(await readInput(req), { kind: 'question' })
  await assert.rejects(readInput(req), invalid)
})

test('Count wire bytes across chunks, preserve split UTF-8, and abort on the first excess byte', async () => {
  const q = { kind: 'question', topics: ['海底世界'] }
  const json = Buffer.from(JSON.stringify(q))
  const split = json.indexOf('海') + 1
  const exact = Buffer.concat([json, Buffer.alloc(620000 - json.length, 32)])
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(exact.subarray(0, split))
      c.enqueue(exact.subarray(split))
      c.close()
    }
  })
  assert.deepEqual(await readInput(post(stream)), q)
  await assert.rejects(readInput(post(json, { 'Content-Length': '620001' })), size)
  let cancelled = false
  const oversized = new ReadableStream({
    start(c) { c.enqueue(exact); c.enqueue(Uint8Array.of(32)) },
    cancel() { cancelled = true }
  })
  await assert.rejects(readInput(post(oversized, { 'Content-Length': '10' })), size)
  assert.equal(cancelled, true)
})
