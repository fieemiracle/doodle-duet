import test from 'node:test'
import assert from 'node:assert/strict'
import { requestFor } from '../src/ai/prompts.js'
import { callKimi } from '../server/kimi.js'

// All tests use synthetic inputs and network stubs. No model account is needed.
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

test('Free drawing sends only the sketch and previously rejected guesses, never a target or category', () => {
  const { messages } = requestFor({
    kind: 'guess', image, rejected: ['风筝'],
    name: '气球', topics: ['生日用品'], aliases: ['热气球'], answer: '球'
  })
  assert.equal(messages.length, 2)
  assert.deepEqual(messages[1].content[0], { type: 'image_url', image_url: { url: image } })
  assert.match(messages[1].content[1].text, /风筝/)
  assert.doesNotMatch(JSON.stringify(messages), /气球|生日用品/)
})

test('Question generation accepts open-ended and custom topics without a fixed deck', () => {
  const question = params => JSON.parse(requestFor({ kind: 'question', ...params }).messages[1].content)
  assert.match(question({}).范围, /不限/)
  const data = question({ topics: ['航天器'], avoid: ['空间站'], level: 4 })
  assert.deepEqual(data.范围, ['航天器'])
  assert.deepEqual(data.近期已出请避开, ['空间站'])
  assert.match(data.难度, /4/)
})

test('Reject invalid input before any provider request', async () => {
  let calls = 0
  for (const input of [
    null, { kind: 'toString' }, { kind: ['question'] }, { kind: 'other' },
    { kind: 'question', topics: [42] }, { kind: 'question', level: 0 },
    { kind: 'guess', image: 'https://example.com/photo.png' },
    { kind: 'guess', image: image + 'a'.repeat(600000) },
    { kind: 'guess', image, rejected: Array(6).fill('鸟') },
    { kind: 'judge', name: '画', answer: ' ' }
  ]) {
    await assert.rejects(callKimi(input, { key: 'demo', transport: () => { calls++ } }), TypeError)
  }
  assert.equal(calls, 0)
})

test('Kimi uses fixed model, endpoint and structured output. Only the requested answer is returned', async () => {
  const signal = new AbortController().signal
  const input = { kind: 'judge', name: '航空母舰', answer: '航母', model: 'other', url: 'https://example.com' }
  const transport = async (url, request) => {
    assert.equal(url, 'https://api.moonshot.cn/v1/chat/completions')
    assert.equal(request.signal, signal)
    assert.equal(request.redirect, 'error')
    assert.equal(request.headers.Authorization, 'Bearer demo')
    const body = JSON.parse(request.body)
    assert.equal(body.model, 'kimi-k3.1-pro')
    assert.equal(body.response_format.type, 'json_object')
    assert.deepEqual(JSON.parse(body.messages[1].content), { 谜底: '航空母舰', 玩家作答: '航母' })
    return { ok: true, json: async () => ({choices: [{message: {content: '{"correct":true}'}}]}) }
  }
  assert.equal(await callKimi(input, { key: 'demo', transport, signal }), '{"correct":true}')
})

test('Provider errors and truncation are reported without leaking error bodies or automatic retries', async () => {
  const input = { kind: 'question' }
  let attempts = 0
  const transport = async () => {
    attempts++
    return { ok: false, status: 429, json: async () => ({ error: 'private info' }) }
  }
  await assert.rejects(callKimi(input, { key: '', transport }), { message: 'missing' })
  await assert.rejects(callKimi(input, { key: 'demo', transport }), { message: 'provider-429' })
  assert.equal(attempts, 1)
  const truncated = async () => ({ ok: true, json: async () => ({choices: [{finish_reason: 'length'}]}) })
  await assert.rejects(callKimi(input, { key: 'demo', transport: truncated }), { message: 'length' })
})
