import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from '../server/worker.js'

const origin = 'https://fieemiracle.github.io'
const marker = 'testOnly824'
const verdict = { kind: 'judge', name: '小提琴', answer: 'violin' }
function reply(content) {
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }))
}

// Stand in for the D1 binding and provider. The quota tests exercise real SQL.
function fixture(transport = () => reply({ correct: true })) {
  const stats = { used: 0, reads: 0, writes: 0, calls: 0 }
  const DB = {
    prepare(sql) {
      return { bind: () => ({ async first() {
        if (/^\s*SELECT/i.test(sql)) {
          stats.reads++
          return stats.used ? { used: stats.used } : null
        }
        stats.writes++
        return stats.used >= 5 ? null : { used: ++stats.used }
      } }) }
    }
  }
  const env = { DB, KIMI_API_KEY: marker }
  const fakeTransport = async (...args) => {
    stats.calls++
    return transport(...args)
  }
  async function send({
    path = '/api/ai', method = 'POST', from = origin, extra = {}, input = verdict, signal
  } = {}) {
    const headers = new Headers(extra)
    if (from !== null) headers.set('Origin', from)
    if (method === 'POST') {
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
      if (!headers.has('X-Doodle')) headers.set('X-Doodle', 'sketch')
    }
    const body = method === 'POST' ? JSON.stringify(input) : undefined
    const request = new Request('https://worker.invalid' + path, { method, headers, body, signal })
    const res = await handle(request, env, fakeTransport)
    const raw = await res.text()
    assert.ok(!raw.includes(marker))
    assert.ok(!JSON.stringify([...res.headers]).includes(marker))
    return { status: res.status, headers: res.headers, data: raw ? JSON.parse(raw) : null }
  }
  return { send, stats, env }
}

const status = { path: '/api/status', method: 'GET' }
const preflight = method => ({
  method: 'OPTIONS',
  extra: { 'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': 'Content-Type, X-Doodle' }
})

test('Reject missing and untrusted origins before any database or provider operation', async () => {
  const { send, stats } = fixture()
  for (const from of [null, 'null', origin + '.example.invalid', 'http://fieemiracle.github.io']) {
    for (const options of [{}, status, preflight('POST')]) {
      const res = await send({ ...options, from })
      assert.equal(res.status, 403)
      assert.deepEqual(res.data, { error: 'origin' })
      assert.equal(res.headers.has('Access-Control-Allow-Origin'), false)
    }
  }
  assert.deepEqual(stats, { used: 0, reads: 0, writes: 0, calls: 0 })
})

test('CORS permits only the matching method, origin and game headers without reserving', async () => {
  const { send, stats } = fixture()
  for (const [path, method] of [['/api/status', 'GET'], ['/api/ai', 'POST']]) {
    const res = await send({ path, ...preflight(method) })
    assert.equal(res.status, 204)
    assert.equal(res.data, null)
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), origin)
    assert.equal(res.headers.get('Access-Control-Allow-Methods'), method)
    assert.equal(res.headers.get('Access-Control-Allow-Headers'), 'Content-Type, X-Doodle')
    assert.equal(res.headers.get('Vary'), 'Origin')
    assert.equal((await send({ path, ...preflight('PUT') })).status, 403)
  }
  assert.deepEqual(stats, { used: 0, reads: 0, writes: 0, calls: 0 })
})

test('Status reads only, and invalid, oversized or pre-cancelled requests never reserve', async () => {
  const { send, stats } = fixture()
  const controller = new AbortController()
  controller.abort()
  for (const [options, expected] of [
    [{ method: 'GET' }, 405], [{ path: '/api/status' }, 405],
    [{ path: '/api/ai?model=other' }, 404], [{ path: '/api/chat' }, 404],
    [{ extra: { 'X-Doodle': 'other' } }, 403], [{ extra: { 'Content-Type': 'text/plain' } }, 400],
    [{ input: { ...verdict, model: 'other' } }, 400], [{ input: { kind: 'chat' } }, 400],
    [{ input: { kind: 'guess', image: 'https://example.invalid' } }, 400],
    [{ input: 'x'.repeat(620001) }, 413], [{ signal: controller.signal }, 408]
  ]) assert.equal((await send(options)).status, expected)
  assert.deepEqual(stats, { used: 0, reads: 0, writes: 0, calls: 0 })
  for (let i = 0; i < 3; i++) {
    const res = await send(status)
    assert.equal(res.status, 200)
    assert.deepEqual(res.data, { kimi: true, remaining: 5 })
    assert.equal(res.headers.get('Cache-Control'), 'no-store')
  }
  assert.deepEqual(stats, { used: 0, reads: 3, writes: 0, calls: 0 })
})

test('Five reservations dispatch exactly five calls, then the sixth is blocked before dispatch', async () => {
  const { send, stats } = fixture()
  for (let left = 4; left >= 0; left--) {
    const res = await send()
    assert.equal(res.status, 200)
    assert.deepEqual(res.data, { correct: true })
    assert.equal(res.headers.get('X-Doodle-Remaining'), String(left))
    assert.equal(res.headers.get('Access-Control-Expose-Headers'), 'X-Doodle-Remaining')
    assert.deepEqual((await send(status)).data, { kimi: true, remaining: left })
  }
  const res = await send()
  assert.equal(res.status, 429)
  assert.deepEqual(res.data, { error: 'daily' })
  assert.equal(res.headers.get('X-Doodle-Remaining'), '0')
  assert.equal(stats.calls, 5)
  assert.equal(stats.used, 5)
})

test('Missing configuration and D1 outages fail closed without any billable call', async () => {
  const { send, env, stats } = fixture()
  const db = env.DB
  for (const missing of ['DB', 'KIMI_API_KEY']) {
    const value = env[missing]
    delete env[missing]
    for (const options of [status, {}]) {
      const res = await send(options)
      assert.equal(res.status, 503)
      assert.deepEqual(res.data, { error: 'missing' })
    }
    env[missing] = value
  }
  db.prepare = () => { throw new Error('D1 error ' + marker) }
  for (const options of [status, {}]) {
    const res = await send(options)
    assert.equal(res.status, 503)
    assert.deepEqual(res.data, { error: 'unavailable' })
  }
  assert.equal(stats.calls, 0)
})

test('Provider errors expose only stable error codes, with no retry or reservation refund', async () => {
  for (const [transport, code] of [
    [() => new Response('private ' + marker, { status: 401 }), 'provider-401'],
    [() => new Response('private ' + marker, { status: 429 }), 'provider-429'],
    [() => new Response('private ' + marker, { status: 500 }), 'unavailable'],
    [() => { throw new Error('transport ' + marker) }, 'unavailable'],
    [() => reply({ correct: true, details: marker }), 'format']
  ]) {
    const { send, stats } = fixture(transport)
    const res = await send()
    assert.equal(res.status, 502)
    assert.deepEqual(res.data, { error: code })
    assert.equal(res.headers.get('X-Doodle-Remaining'), '4')
    assert.equal(stats.used, 1)
    assert.equal(stats.calls, 1)
  }
})

test('Even valid model output cannot echo the synthetic environment value', async () => {
  for (const name of ['晴雨伞', marker]) {
    const question = {
      name, category: '生活', hint: '下雨时用得着。', aliases: [],
      parts: [['M32 100Q160 18 288 100Z', '#F0AA36']]
    }
    const { send } = fixture(() => reply(question))
    const res = await send({ input: { kind: 'question' } })
    assert.equal(res.status, name === marker ? 502 : 200)
    assert.deepEqual(res.data, name === marker ? { error: 'format' } : question)
  }
})
