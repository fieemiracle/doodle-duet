import {pixels} from './brain.js'

const ns='http://www.w3.org/2000/svg'
const rnd=()=>Math.random()*2-1
const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches
// A shared, smooth displacement field gives all the layers of a drawing the same
// perspective. Re-sample each contour so even curved edges vary from game to game.
function distort(q) {
  const a=rnd()*6,b=rnd()*6,c=rnd()*5,d=rnd()*5
  const tilt=rnd()*.055,sy=0.95+rnd()*.035,sx=0.95+rnd()*.045
  const flip=q.category!=='成语'&&Math.random()<.45?-1:1
  const source=document.createElementNS(ns,'path')
  function point(x,y){
    const xx=160+flip*((x-160)*sx+(y-130)*tilt+a*Math.sin(y/51)+b*Math.cos(x/44))
    const yy=130+(y-130)*sy-(x-160)*tilt+c*Math.cos(x/42)+d*Math.sin(y/55)
    return xx.toFixed(1)+' '+yy.toFixed(1)
  }
  return q.parts.map(([path,color])=>{
    source.setAttribute('d',path)
    const n=Math.ceil(source.getTotalLength()/1.8)
    const step=source.getTotalLength()/n
    let last,p=''
    for(let j=0;j<=n;j++){
      const pt=source.getPointAtLength(j*step||0)
      const lift=!last||Math.hypot(pt.x-last.x,pt.y-last.y)>step+0.02
      p+=(lift?'M':'L')+point(pt.x,pt.y)
      last=pt
    }
    if(/z\s*$/i.test(path))p+='Z'
    return [p,color]
  })
}
function sketch(parts) {
  const canvas=document.createElement('canvas')
  canvas.width=320;canvas.height=260
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  ctx.lineWidth=10
  ctx.lineJoin=ctx.lineCap='round'
  ctx.fillStyle='white'
  for(const [path,col] of parts) {
    const p=new Path2D(path)
    if(col!=='none')ctx.fill(p)
    ctx.stroke(p)
  }
  const data=ctx.getImageData(0,0,320,260)
  for(let k=0;k<data.data.length;k+=4)data.data[k+3]=data.data[k+3]*(1-data.data[k]/255)
  ctx.putImageData(data,0,0)
  return pixels(canvas,false)
}
// Generate candidates, then retain the one with the strongest logit margin versus
// the best competing class. The labels are used for planning only, never for guessing.
export function plan(q,brain) {
  let best=-Infinity,chosen=q.parts
  for(let i=0;i<3;i++){
    const paths=distort(q)
    const pred=brain(sketch(paths))
    const margin=pred.find(v=>v.name===q.name).score-pred.find(v=>v.name!==q.name).score+Math.random()*.8
    if(margin>best){best=margin;chosen=paths}
  }
  return chosen
}
export function illustration(q,parts=q.parts,animated=false) {
  return `<svg class="drawing" viewBox="0 0 320 260" fill="none" stroke="#27242b" stroke-width="${q.category==='成语'?4:4.5}" stroke-linecap="round" stroke-linejoin="round" aria-label="${animated?'线稿':q.name}">${parts.map(([d,c])=>`<path d="${d}" data-color="${c}" fill="${animated?'none':c}" ${animated?'visibility="hidden"':''}/>`).join('')}</svg>`
}

export function animate(el,q,done) {
  const paths=[...el.querySelectorAll('path')]
  const pen=document.createElementNS(ns,'g')
  pen.innerHTML='<path d="M0 0l4-12 23-23q3-3 6 0l2 2q3 3 0 6L12-4Z" fill="#fff" stroke-width="2.6"/><path d="M4-12l8 8m12-28 8 8M3-5l3 3" stroke-width="2.6"/>'
  el.append(pen)
  const weights=paths.map(p=>p.getTotalLength()+30)
  const sum=weights.reduce((a,b)=>a+b,0)
  const duration=Math.min(8000,Math.max(4200,sum*2.3))
  let id,elapsed=0,last=0,index=0,sofar=0,ended=false
  function finishPath(p) {
    p.removeAttribute('visibility')
    p.removeAttribute('stroke-dasharray')
    p.setAttribute('fill',p.dataset.color==='none'?'none':'#fff')
  }
  function finish() {
    if(ended)return
    ended=true
    cancelAnimationFrame(id)
    pen.remove()
    paths.forEach(finishPath)
    done()
  }
  function tick(now) {
    if(last)elapsed+=now-last
    last=now
    const target=sum*elapsed/duration
    while(index<paths.length && target>=sofar+weights[index]){
      finishPath(paths[index])
      sofar+=weights[index++]
    }
    if(index===paths.length){finish();return}
    const path=paths[index]
    const len=target-sofar
    path.removeAttribute('visibility')
    path.setAttribute('stroke-dasharray',len+' '+sum)
    const {x,y}=path.getPointAtLength(len)
    pen.setAttribute('transform','translate('+x+' '+y+') scale(.83)')
    id=requestAnimationFrame(tick)
  }
  const resume=()=>{if(!ended){last=0;id=requestAnimationFrame(tick)}}
  if(reduced())finish()
  else resume()
  return {
    pause:()=>cancelAnimationFrame(id), resume, finish,
    reveal(){
      finish()
      el.setAttribute('aria-label',q.name)
      el.getBoundingClientRect()
      paths.forEach((p,i)=>{
        p.style.transition=reduced()?'none':'fill .42s ease '+i/paths.length*.55+'s'
        p.setAttribute('fill',p.dataset.color)
      })
    }
  }
}

// Offline fallback during model download. Smooth the sketch, then find the closest
// prototype by cosine similarity, allowing either orientation. Never sees the prompt.
function soften(input){
  const out=new Float32Array(784)
  let norm=0
  for(let y=1;y<27;y++)for(let x=1;x<27;x++){
    const i=y*28+x
    const v=4*input[i]+2*(input[i-1]+input[i+1]+input[i-28]+input[i+28])
      +input[i-27]+input[i+27]+input[i-29]+input[i+29]
    out[i]=v
    norm+=v*v
  }
  return out.map(v=>v/Math.sqrt(norm||1))
}
const protos=new Map()
export function byShape(input,bank){
  const target=soften(input)
  return bank.map(({name,parts})=>{
    if(!protos.has(name))protos.set(name,soften(sketch(parts)))
    const ref=protos.get(name)
    let direct=0,mirror=0
    for(let i=0;i<784;i++){
      direct+=target[i]*ref[i]
      mirror+=target[i]*ref[i+27-2*(i%28)]
    }
    return {name,score:Math.max(direct,mirror)}
  }).sort((a,b)=>b.score-a.score)
}
