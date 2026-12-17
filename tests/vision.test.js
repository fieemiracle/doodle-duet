import assert from 'node:assert/strict'
import test from 'node:test'
import { cropRect, prepareSketch } from '../src/ai/vision.js'

function board(width = 900, height = 640) {
  const data = new Uint8ClampedArray(width * height * 4)
  const dot = (x, y, alpha = 255) => data.set([36, 35, 43, alpha], (y * width + x) * 4)
  return { data, width, height, dot }
}

test('Empty boards, faded eraser remnants and taps are not sent', () => {
  const blank = board()
  assert.equal(cropRect(blank), null)
  blank.data.fill(255)
  assert.equal(cropRect(blank), null)
  for (let i = 0; i < 70; i++) blank.dot(i, i, 20)
  for (const radius of [4, 9]) {
    for (let y = -radius; y <= radius; y++) {
      for (let x = -radius; x <= radius; x++) {
        if (Math.hypot(x, y) <= radius) blank.dot(20 * radius + x, 100 + y)
      }
    }
    assert.equal(cropRect(blank), null)
  }
  const canvas = { ...blank, getContext: () => ({ getImageData: () => blank }) }
  assert.equal(prepareSketch(canvas), null)
})

test('A small thin diagonal is valid, isolated noise does not expand the crop', () => {
  const img = board()
  img.dot(0, 0)
  img.dot(899, 639)
  for (let i = 0; i < 16; i++) img.dot(410 + i, 399 - i)
  assert.deepEqual(cropRect(img), { x: 410, y: 384, width: 16, height: 16 })
})

test('Keep detached small details, include the last column and row', () => {
  const img = board()
  for (let x = 783; x < 900; x++) img.dot(x, 639)
  for (let x = 750; x < 755; x++) img.dot(x, 595)
  assert.deepEqual(cropRect(img), { x: 750, y: 595, width: 150, height: 45 })
})

test('Encode the canvas only, on a padded white background at original aspect ratio', () => {
  const img = board()
  for (let i = 0; i < 160; i++) img.dot(i, Math.floor(i / 2))
  const calls = []
  const target = {
    fillRect(...args) { calls.push([this.fillStyle, ...args]) },
    drawImage(...args) { calls.push(args) },
  }
  const out = {
    getContext: () => target,
    toDataURL: type => 'data:' + type + ';base64,encoded',
  }
  const canvas = {
    width: img.width, height: img.height,
    getContext: () => ({ getImageData: () => img }),
    ownerDocument: { createElement: () => out },
  }
  assert.equal(prepareSketch(canvas), 'data:image/png;base64,encoded')
  assert.deepEqual([out.width, out.height], [640, 384])
  assert.deepEqual(calls, [['#fff', 0, 0, 640, 384], [canvas, 0, 0, 160, 80, 64, 64, 512, 256]])
  assert.equal(target.imageSmoothingEnabled, true)
})
