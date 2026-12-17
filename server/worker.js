// Anonymous game API. No general-purpose chat, provider options or API keys from clients.
import {callKimi} from './kimi.js'
import {parseGuess, parseJudgment, parseQuestion} from '../src/ai/schema.js'
import {readInput} from './input.js'
import {remaining, reserve} from './quota.js'

const origin = 'https://fieemiracle.github.io'
const game = origin + '/doodle-duet/'
const parse = {question: parseQuestion, guess: parseGuess, judge: parseJudgment}
export async function handle(request, env, transport) {
  const url = new URL(request.url)
  if (url.pathname === '/' && request.method === 'GET') return Response.redirect(game, 302)
  const allowed = request.headers.get('Origin') === origin
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Type': 'application/json; charset=utf-8',
    'Vary': 'Origin'
  })
  if (allowed) {
    headers.set('Access-Control-Allow-Origin', origin)
    headers.set('Access-Control-Expose-Headers', 'X-Doodle-Remaining')
  }
  const json = (status, data) => new Response(JSON.stringify(data), {status, headers})
  const error = (status, code) => json(status, {error: code})
  if (!allowed) return error(403, 'origin')
  const status = url.pathname === '/api/status'
  if (url.search || (!status && url.pathname !== '/api/ai')) return error(404, 'path')
  const method = status ? 'GET' : 'POST'
  if (request.method === 'OPTIONS') {
    if (request.headers.get('Access-Control-Request-Method') !== method) return error(403, 'method')
    headers.set('Access-Control-Allow-Methods', method)
    headers.set('Access-Control-Allow-Headers', 'Content-Type, X-Doodle')
    headers.set('Access-Control-Max-Age', '600')
    return new Response(null, {status: 204, headers})
  }
  if (request.method !== method) return error(405, 'method')
  const key = env.KIMI_API_KEY
  if (!env.DB || !key) return error(503, 'missing')
  if (status) {
    try { return json(200, {kimi: true, remaining: await remaining(env.DB)}) }
    catch { return error(503, 'unavailable') }
  }
  if (request.headers.get('X-Doodle') !== 'sketch') return error(403, 'origin')

  let input
  try { input = await readInput(request) }
  catch (e) { return e.message === 'size' ? error(413, 'size') : error(400, 'invalid') }

  // Reserve before sending. A failure after dispatch can still be billable.
  if (request.signal.aborted) return error(408, 'timeout')
  try {
    const left = await reserve(env.DB)
    headers.set('X-Doodle-Remaining', String(Math.max(0, left)))
    if (left < 0) return error(429, 'daily')
  } catch { return error(503, 'unavailable') }

  const controller = new AbortController()
  const cancel = () => controller.abort()
  const timer = setTimeout(cancel, 85000)
  request.signal.addEventListener('abort', cancel, {once: true})
  try {
    if (request.signal.aborted) return error(408, 'timeout')
    const raw = await callKimi(input, {key, signal: controller.signal, transport})
    try {
      const data = parse[input.kind](raw)
      if (JSON.stringify(data).includes(key)) return error(502, 'format')
      return json(200, data)
    } catch { return error(502, 'format') }
  } catch (e) {
    if (controller.signal.aborted) return error(504, 'timeout')
    return error(502, /^(provider-(401|403|429)|length|format)$/.test(e.message) ? e.message : 'unavailable')
  } finally {
    clearTimeout(timer)
    request.signal.removeEventListener('abort', cancel)
  }
}

export default {fetch(request, env) { return handle(request, env) }}
