const limit = 5

// One shared row per Shanghai calendar day. No visitor information is needed.
function shanghaiDay(now) {
  if (!Number.isSafeInteger(now)) throw new TypeError('Invalid quota timestamp')
  return Math.floor((now + 8 * 3_600_000) / 86_400_000)
}

function balance(row, minimum) {
  const used = row?.used
  if (!Number.isInteger(used) || used < minimum || used > limit) {
    throw new Error('Invalid quota response')
  }
  return limit - used
}

export async function remaining(db, now = Date.now()) {
  const row = await db.prepare('SELECT used FROM daily_usage WHERE day = ?')
    .bind(shanghaiDay(now)).first()
  return row === null ? limit : balance(row, 0)
}

export async function reserve(db, now = Date.now()) {
  // Only this write grants access. If the row is already full SQLite
  // skips the update, so RETURNING yields no row and D1 first() returns null.
  const row = await db.prepare(`
    INSERT INTO daily_usage (day, used) VALUES (?, 1)
    ON CONFLICT(day) DO UPDATE SET used = used + 1 WHERE used < ${limit}
    RETURNING used
  `).bind(shanghaiDay(now)).first()
  return row === null ? -1 : balance(row, 1)
}
