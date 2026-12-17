import test from 'node:test'
import assert from 'node:assert/strict'
import { parseGuess, parseJudgment, parseQuestion } from '../src/ai/schema.js'
import { questions } from '../src/questions.js'

const sample = {
  name: '潜水艇', category: '交通', aliases: ['潜艇', 'submarine'],
  hint: '它能潜到很深的海里。', parts: [
    ['M40 130Q40 70 160 70T280 130Q280 190 160 190T40 130Z', '#FDAB03'],
    ['M120 130h60', 'none']
  ]
}
const question = props => parseQuestion({ ...sample, ...props })
const withPath = d => question({ parts: [[d, '#aAbBcC']] })

test('Read JSON, plain objects and standalone fenced JSON, without retaining references', () => {
  const json = JSON.stringify(sample)
  for (const raw of [sample, json, '```json\n' + json + '\n```', '  ```\r\n' + json + '\r\n```  ']) {
    const parsed = parseQuestion(raw)
    assert.deepEqual(parsed, sample)
    assert.notEqual(parsed.aliases, sample.aliases)
    assert.notEqual(parsed.parts[0], sample.parts[0])
  }
  const { aliases, ...short } = sample
  assert.deepEqual(parseQuestion(short).aliases, [])
  assert.equal(question({ name: ' 𠮷祥物 ' }).name, '𠮷祥物')
  assert.equal(question({ name: '猫'.repeat(14) }).name.length, 14)
})

test('All local illustrations and their path commands fit the model drawing limits', () => {
  for (const { name, category, hint, parts } of questions) {
    assert.deepEqual(parseQuestion({ name, category, hint, parts }).parts, parts, name)
  }
})

test('Parse relative moves, repeated parameters, shorthand, exponents and adjacent flags', () => {
  for (const d of [
    'm100,120 20 10,0-10z m10 10 h30 v20',
    'M.5.2 L1e2 2.5E+1 100 20 H320 V260 Z',
    'M100 100c0 -10 10 -10 20 0s10 10 20 0Q150 90 160 100t20 0Z',
    'M100 100A20 20 0 01140 100a20 20 0 01-40 0Z',
    'M160 80A0 0 0 0 0 160 100'
  ]) assert.equal(withPath(d).parts[0][0], d)
})

test('Reject malformed or invisible paths, arbitrary attributes and unsafe geometry', () => {
  for (const d of [
    '', null, 37, 'M0 0', 'M0 0Z', 'M10 10L10 10', 'L10 10', 'M2 2 R5 5',
    'M2,3,Q10 10 50 0', 'M,0 0L20 30', 'M0 0L20,,30', 'M0 0L10 10,',
    'M0 0L10 10Z 30 30', 'M0 0L10 10L', 'M0 0C20 30', 'M0 0L20% 10%',
    'M0 0L10 10" onload="alert(1)', 'M1 1L2 2</path>', 'M0 0L1 1&amp;',
    'M0 0LNaN 20', 'M0 0L1e+999 10', 'M0 0L-1 30', 'M0 0L321 100',
    'M0 0L100 261', 'm100 20 120 10 120 10', 'M20 30h160 160',
    'M10 20h300z l-20 10', 'M10 10C0 0 450 40 30 30', 'M10 10Q200 10 10 20T20 20',
    'M100 100A20 30 0 2 1 120 120', 'M100 100A-10 10 0 0 1 110 110',
    'M100 100A20 30 0 0 1 120', 'M1 1A.01 50 0 1 0 200 100'
  ]) assert.throws(() => withPath(d), TypeError, String(d))
})

test('Bound input size, number of commands and layers, aliases and colors', () => {
  const repeated = 'M100 10' + 'h1-1'.repeat(130)
  const long = 'M1 1' + ' '.repeat(800) + 'L2 2'
  for (const parts of [
    [], null, new Array(2), ['M0 0L20 10'], [['M0 0L20 10', '#11cc00', 'bad']],
    Array(41).fill(sample.parts[0]), Array(2).fill([repeated, '#123456']),
    Array(21).fill([long, '#123456']), [['M0 0L1 1' + ' '.repeat(1024), '#abcdef']]
  ]) assert.throws(() => question({ parts }), TypeError)
  for (const fill of ['none', '#123', 'url(#a)', '#abcXYZ', '#ffffff" onclick="', 'red', 123456, null]) {
    assert.throws(() => question({ parts: [['M1 1L4 4', fill]] }), TypeError)
  }
  for (const props of [
    { name: ' ' }, { name: '了'.repeat(15) }, { name: 'a" onclick="x' },
    { category: '<style>' }, { aliases: ['&lt;'] }, { aliases: '苹果' },
    { aliases: Array(9).fill('猫') }, { hint: '<script>alert(0)</script>' },
    { hint: '一'.repeat(81) }, { hint: '看\u202e见' }, { hint: null }, { svg: '<svg/>' }
  ]) assert.throws(() => question(props), TypeError)
})

test('Guess and judgment fields have independent, strict schemas', () => {
  assert.deepEqual(parseGuess({ guess: '纸飞机' }), { guess: '纸飞机', palette: [], reason: '' })
  const g = { guess: '风力发电机', reason: '有三片长叶，下面是塔。', palette: ['#F0A327', '#123abc'] }
  assert.deepEqual(parseGuess(JSON.stringify(g)), g)
  for (const bad of [
    { guess: null }, { guess: ['狗'] }, { guess: '狗或猫？' },
    { ...g, reason: '<img src=x onerror=alert(1)>' }, { ...g, palette: ['none'] },
    { ...g, palette: ['#fff'] }, { ...g, palette: Array(9).fill('#aabbcc') },
    { ...g, correct: true }
  ]) assert.throws(() => parseGuess(bad), TypeError)
  for (const correct of [true, false]) assert.deepEqual(parseJudgment({ correct }), { correct })
  for (const correct of [0, 1, null, undefined, 'true', 'false', []]) {
    assert.throws(() => parseJudgment({ correct }), TypeError)
  }
})

test('Never extract JSON from prose or accept accessors, inherited properties or extra keys', () => {
  const json = '{"correct":true}'
  const getter = { get correct() { assert.fail('accessor executed') } }
  for (const raw of [
    null, [], false, 'null', 'true', 'not JSON', '这就是答案' + json,
    '```json\n' + json + '\n```\nmore', json + json, json + ' '.repeat(33000),
    '{"correct":false,"__proto__":{}}', Object.create({ correct: true }), getter
  ]) assert.throws(() => parseJudgment(raw), TypeError)
})
