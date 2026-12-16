// Inference for our fused Conv/ReLU/Pool sketch network. Channel-first 28x28 images.
function conv(x, side, layer, pool) {
  const {shape:[out,ins],w,b}=layer, step=side+2
  const padded=new Float32Array(ins*step*step)
  for(let c=0;c<ins;c++) for(let i=0;i<side;i++){
    const p=(c*side+i)*side
    padded.set(x.subarray(p,p+side),(c*step+i+1)*step+1)
  }
  const z=new Float32Array(side*side*out)
  const m=pool?side>>1:side
  const y=pool?new Float32Array(m*m*out):z
  let k=0
  for(let d=0;d<out;d++){
    const off=d*side*side
    z.fill(b[d],off,off+side*side)
    for(let c=0;c<ins;c++){
      const a=w[k++],e=w[k++],f=w[k++],g=w[k++],h=w[k++],j=w[k++],r=w[k++],s=w[k++],t=w[k++]
      let q=off
      for(let i=0;i<side;i++){
        let p=(c*step+i)*step
        for(let col=0;col<side;col++,p++){
          z[q++]+=padded[p]*a+padded[p+1]*e+padded[p+2]*f+
            padded[p+step]*g+padded[p+step+1]*h+padded[p+step+2]*j+
            padded[p+2*step]*r+padded[p+2*step+1]*s+padded[p+2*step+2]*t
        }
      }
    }
    if(pool){
      for(let i=0;i<m;i++)for(let j=0;j<m;j++){
        const p=off+2*(i*side+j)
        y[(d*m+i)*m+j]=Math.max(0,z[p],z[p+1],z[p+side],z[p+side+1])
      }
    }else for(let p=off;p<off+side*side;p++)z[p]=Math.max(0,z[p])
  }
  return y
}
function linear(x,{w,b},relu) {
  const y=b.slice()
  let k=0
  for(let i=0;i<b.length;i++){
    let sum=b[i]
    for(let j=0;j<x.length;j++)sum+=x[j]*w[k++]
    y[i]=relu?Math.max(0,sum):sum
  }
  return y
}
export function network(meta,weights) {
  const data=new Float32Array(weights)
  let pos=0
  const take=n=>data.subarray(pos,(pos+=n))
  const layers=meta.layers.map(shape=>({shape,w:take(shape.reduce((a,b)=>a*b)),b:take(shape[0])}))
  if(pos!==data.length)throw Error('模型文件不完整')
  return pixels=>{
    const a=conv(pixels,28,layers[0],true)
    const b=conv(a,14,layers[1],true)
    const c=conv(b,7,layers[2],false)
    const d=conv(c,7,layers[3],true)
    const scores=linear(linear(d,layers[4],true),layers[5],false)
    return meta.labels.map((name,i)=>({name,score:scores[i]})).sort((x,y)=>y.score-x.score)
  }
}

export async function loadBrain() {
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),12000)
  try {
    return await loadWeights(controller.signal)
  } finally {clearTimeout(timer)}
}
async function loadWeights(signal) {
  const [meta,params]=await Promise.all(['json','bin'].map(async ext=>{
    const res=await fetch(new URL('../model/sketch.'+ext,import.meta.url),{signal})
    if(!res.ok)throw Error('模型加载失败')
    return ext==='json'?res.json():res.arrayBuffer()
  }))
  return network(meta,params)
}

// Crop transparent handwriting. Ninety percent of the model input spans the longer side.
// Grow thin pen traces before area resampling to approximate the training stroke widths.
export function pixels(canvas,dilate=true) {
  const {width,height}=canvas
  const raw=canvas.getContext('2d').getImageData(0,0,width,height).data
  let l=width,r=0,t=height,b=0
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    if(raw[4*(y*width+x)+3]<70)continue
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
  }
  const size=Math.max(r-l,b-t)
  if(size<6)return null
  const scale=100/size
  const tmp=document.createElement('canvas')
  tmp.width=tmp.height=112
  const ctx=tmp.getContext('2d',{willReadFrequently:true})
  ctx.translate(56,56)
  ctx.scale(scale,scale)
  ctx.translate(-(l+r)/2,-(b+t)/2)
  ctx.drawImage(canvas,0,0)
  const data=ctx.getImageData(0,0,112,112).data
  const p=new Float32Array(784)
  for(let i=0;i<112*112;i++){
    let alpha=data[4*i+3]
    if(dilate && i>112 && i<112*111 && i%112!==0 && i%112!==111){
      for(const delta of [-2,-1,1,2,-112,112,-113,113,111,-111]){
        alpha=Math.max(alpha,data[4*(i+delta)+3])
      }
    }
    p[(i/448|0)*28+((i%112)>>2)]+=alpha/4080
  }
  return p
}
