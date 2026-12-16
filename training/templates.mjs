// Use six line widths and levels of detail to complement the human sketches.
import {createRequire} from 'node:module'
import {writeFileSync} from 'node:fs'
import {questions} from '../src/questions.js'
const {Resvg} = createRequire(process.cwd()+'/package.json')('@resvg/resvg-js')
for (const q of questions) {
  for (let i=0;i<6;i++) {
    const paths=q.parts.slice(0,Math.ceil(q.parts.length*[1,.85,.65,1,.8,1][i]))
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="320" height="260" stroke="black" stroke-width="'+[6,8,10,11,13,15][i]+'" stroke-linecap="round" stroke-linejoin="round">'+
      paths.map(([d,col])=>'<path d="'+d+'" fill="'+(col==='none'?'none':'white')+'"/>').join('')+'</svg>'
    const raw=new Resvg(svg,{font:{loadSystemFonts:false}}).render().pixels
    let x0=320,y0=260,x1=0,y1=0
    for(let y=0;y<260;y++)for(let x=0;x<320;x++){
      if(raw[4*(y*320+x)+3]<40)continue
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
    }
    const side=Math.max(x1-x0,y1-y0)*1.12
    if(side<=0)throw Error(q.name)
    const vb=[(x0+x1-side)/2,(y0+y1-side)/2,side,side].join(' ')
    const render=new Resvg(svg.replace('width="320" height="260"', 'width="196" height="196" viewBox="'+vb+'"'),{background:'white',font:{loadSystemFonts:false}})
    writeFileSync('samples/'+q.name+i+'.png',render.render().asPng())
  }
}
