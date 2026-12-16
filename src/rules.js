import {questions,shuffle} from './questions.js'
export const modes=['闯关模式','计分模式','倒计时模式']
export const targets=[2,3,3,4,5]
export const config={mode:0,cats:[],time:30,sound:true}
export const lengthFor=mode=>[5,10,5][mode]
export const topicName=cats=>cats.length===0?'不限范围':cats.length===1?cats[0]:cats.length+' 个主题'
export const timeName=t=>t?t+' 秒':'不限时'
export function makeDeck(prefs,last=''){
  const pool=questions.filter(q=>!prefs.cats.length||prefs.cats.includes(q.category))
  const deck=[]
  while(deck.length<lengthFor(prefs.mode)){
    const block=shuffle(pool)
    if(block[0].name===(deck.at(-1)?.name||last))block.push(block.shift())
    deck.push(...block)
  }
  return deck.slice(0,lengthFor(prefs.mode))
}
export function points({ok,hint,remaining,mode,streak}){
  return ok?100+(mode===2?2*Math.ceil(remaining/1000):0)+Math.min(5,streak)*10-(hint?30:0):0
}
export function predictions(ranked,cats){
  const names=new Set(questions.filter(x=>!cats.length||cats.includes(x.category)).map(x=>x.name))
  return ranked.filter(item=>names.has(item.name)).slice(0,names.size<=12?2:3).map(item=>item.name)
}
