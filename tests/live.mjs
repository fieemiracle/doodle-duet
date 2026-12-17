// Run separately from npm test. Never send a valid game request or spend quota.
import assert from 'node:assert/strict'
import {gameOrigin, trialOrigin} from '../src/ai/trial.js'

async function check(path, method, expected, headers={}, body) {
  const res = await fetch(trialOrigin + path, {
    method, headers: {Origin: gameOrigin, ...headers}, body,
    redirect: 'manual', signal: AbortSignal.timeout(15000)
  })
  const cors = res.headers.get('access-control-allow-origin')
  const trace = [method, path, res.status, res.headers.get('content-type'), cors].join(' ')
  console.log(trace)
  assert.equal(res.status, expected, trace)
  assert.equal(cors, gameOrigin, trace)
  return res
}

const status = await check('/api/status', 'GET', 200)
const info = await status.json()
assert.equal(info.kimi, true)
assert.ok(Number.isInteger(info.remaining) && info.remaining >= 0 && info.remaining <= 5)
const preflight = await check('/api/ai', 'OPTIONS', 204, {
  'Access-Control-Request-Method': 'POST',
  'Access-Control-Request-Headers': 'content-type,x-doodle'
})
assert.match(preflight.headers.get('access-control-allow-headers'), /x-doodle/i)
const invalid = await check('/api/ai', 'POST', 400, {
  'Content-Type': 'application/json', 'X-Doodle': 'sketch'
}, '{}')
assert.equal((await invalid.json()).error, 'invalid')
