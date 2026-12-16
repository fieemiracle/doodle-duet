import nature from './art/nature.js'
import daily from './art/life.js'
import idioms from './art/idioms.js'

export const questions = [...nature,...daily,...idioms]
export const topics = ['水果','动物','植物','成语','美食','交通','生活','自然','运动','乐器']
export const normalize = answer => answer.normalize('NFKC').toLowerCase().replace(/[\s。！?!？、，.「」]/gu, '')
export const matches = (q,answer) => [q.name,...q.aliases].some(word=>normalize(word)===normalize(answer))

export function shuffle(arr) {
  const pile = [...arr]
  for (let i=pile.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1))
    ;[pile[i],pile[j]]=[pile[j],pile[i]]
  }
  return pile
}

export function optionsFor(q,pool) {
  const others=shuffle(pool.filter(item=>item.category===q.category && item!==q))
  return shuffle([q,...others.slice(0,3)].map(item=>item.name))
}
