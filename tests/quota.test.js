import test from 'node:test'
import assert from 'node:assert/strict'
import { remaining, reserve } from '../server/quota.js'

let DatabaseSync
try {
  const sqlite = await import('node:sqlite')
  DatabaseSync = sqlite.DatabaseSync
} catch (error) {
  if (error.code !== 'ERR_UNKNOWN_BUILTIN_MODULE') throw error
}

const midnight = Date.parse('2026-12-18T00:00:00+08:00')

// Match D1 first(): a row object or null. Yield before every statement so
// splitting the limit check and update would expose a race in the burst test.
function binding(read) {
  return {
    prepare(text) {
      return {
        bind(...values) {
          return { async first() { await Promise.resolve(); return read(text, values) } }
        },
      }
    },
  }
}

const quotaTest = (name, run) => test(name, { skip: !DatabaseSync && 'Requires node:sqlite' }, async t => {
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  sql.exec('CREATE TABLE daily_usage (day INTEGER PRIMARY KEY, used INTEGER NOT NULL CHECK(used BETWEEN 0 AND 5))')
  const db = binding((text, values) => sql.prepare(text).get(...values) ?? null)
  await run(db, sql)
})

quotaTest('Reading quota costs nothing, the fifth call succeeds and the sixth is rejected', async (db, sql) => {
  assert.equal(await remaining(db, midnight), 5)
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM daily_usage').get().n, 0)
  for (let left = 4; left >= 0; left--) {
    assert.equal(await reserve(db, midnight), left)
    assert.equal(await remaining(db, midnight), left)
  }
  assert.equal(await reserve(db, midnight), -1)
  assert.equal(await remaining(db, midnight), 0)
})

quotaTest('One global daily counter grants exactly five concurrent reservations', async (db, sql) => {
  const attempts = await Promise.all(Array.from({ length: 50 }, () => reserve(db, midnight)))
  assert.deepEqual(attempts.filter(n => n >= 0).sort(), [0, 1, 2, 3, 4])
  assert.equal(attempts.filter(n => n === -1).length, 45)
  assert.deepEqual(sql.prepare('SELECT used FROM daily_usage').all().map(row => row.used), [5])
})

quotaTest('Shanghai midnight starts a fresh day; UTC midnight does not', async db => {
  for (let i = 0; i < 5; i++) await reserve(db, midnight - 1)
  assert.equal(await remaining(db, midnight - 1), 0)
  assert.equal(await remaining(db, midnight), 5)
  assert.equal(await reserve(db, midnight), 4)
  assert.equal(await reserve(db, midnight - 1), -1)
  assert.equal(await remaining(db, midnight + 8 * 3_600_000), 4)
  assert.equal(await remaining(db, midnight + 86_400_000), 5)
})

test('Invalid D1 responses and database failures throw instead of granting access', async () => {
  for (const action of [remaining, reserve]) {
    for (const row of [undefined, {}, {used: '2'}, {used: 0.5}, {used: -1}, {used: 6}]) {
      await assert.rejects(action(binding(() => row)), /Invalid quota response/)
    }
    await assert.rejects(action(binding(() => { throw new Error('D1 unavailable') })), /D1 unavailable/)
    await assert.rejects(action(binding(() => null), NaN), /Invalid quota timestamp/)
  }
  assert.equal(await remaining(binding(() => ({used: 0}))), 5)
  await assert.rejects(reserve(binding(() => ({used: 0}))), /Invalid quota response/)
})
