import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { questions, topics, matches, optionsFor } from '../src/questions.js'
import { makeDeck, points, predictions, lengthFor, config } from '../src/rules.js'
import { network } from '../src/brain.js'
import { illustration } from '../src/painter.js'

test('Drawings, clues, choices and accepted aliases', () => {
  assert.equal(questions.length,new Set(questions.map(q=>q.name)).size)
  for (const q of questions) {
    assert.ok(topics.includes(q.category) && q.parts.length>0 && q.hint)
    for(const [path,fill] of q.parts){
      assert.match(path,/^[Mm]/)
      assert.doesNotMatch(path,/undefined|NaN|"/)
      assert.match(fill,/^(none|#[0-9a-fA-F]{6})$/)
    }
    const choices=optionsFor(q,questions)
    assert.equal(new Set(choices).size,4)
    assert.equal(choices.filter(c=>matches(q,c)).length,1)
    for(const a of q.aliases)assert.ok(matches(q,' '+a.toUpperCase()+'！'))
    const svg=illustration(q,q.parts,true)
    assert.doesNotMatch(svg,/ fill="#/)
    assert.ok(illustration(q).includes('fill="#'))
  }
})
test('Game lengths, category limits and no consecutive repeats',()=>{
  for(const mode of [0,1,2])for(const cat of topics){
    const deck=makeDeck({...config,mode,cats:[cat]})
    assert.equal(deck.length,lengthFor(mode))
    assert.ok(deck.every((q,i)=>q.category===cat&&q!==deck[i-1]))
    assert.equal(new Set(deck).size,Math.min(lengthFor(mode),questions.filter(q=>q.category===cat).length))
  }
})
test('Bonuses, streak cap, hints and no points for incorrect answers',()=>{
  assert.equal(points({ok:false,mode:2,remaining:24000,streak:4}),0)
  assert.equal(points({ok:true,mode:0,remaining:24000,streak:10}),150)
  assert.equal(points({ok:true,mode:1,hint:true,streak:0}),70)
  assert.equal(points({ok:true,mode:2,remaining:24301,streak:1}),160)
})
test('Bundled CNN covers the whole deck and returns a score per label',()=>{
  const meta=JSON.parse(readFileSync('model/sketch.json'))
  assert.deepEqual(meta.labels.slice().sort(),questions.map(q=>q.name).sort())
  const buf=readFileSync('model/sketch.bin')
  const guess=network(meta,buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength))
  const p=new Float32Array(784)
  for(let i=0;i<784;i++){
    const r=Math.hypot(i%28-13.5,(i/28|0)-13.5)
    if(Math.abs(r-11)<1||Math.abs(r-5)<1)p[i]=1
  }
  const ranked=guess(p)
  assert.ok(ranked.every(x=>Number.isFinite(x.score)))
  assert.equal(predictions(ranked,[]).length,3)
  assert.ok(predictions(ranked,['美食']).includes('甜甜圈'))
  assert.ok(predictions(ranked,['水果','植物']).every(n=>questions.some(q=>q.name===n&&['水果','植物'].includes(q.category))))
})
