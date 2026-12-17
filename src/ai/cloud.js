import {gameOrigin, trialOrigin} from './trial.js'
import {requestFor} from './prompts.js'
import {parseQuestion,parseGuess,parseJudgment} from './schema.js'
const validators={question:parseQuestion,guess:parseGuess,judge:parseJudgment}
let ready
export const hasTrial=location.origin===gameOrigin
export async function trialBalance(){
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),8000)
  try{
    const res=await fetch(trialOrigin+'/api/status',{
      credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal
    })
    if(!res.ok)return null
    const data=await res.json()
    const n=data.remaining
    return data.kimi&&Number.isInteger(n)&&n>=0&&n<=5?n:null
  }catch{return null}
  finally{clearTimeout(timer)}
}
export const onLocal=['127.0.0.1','localhost'].includes(location.hostname)
export async function localKimi(){
  if(!onLocal)return false
  try{
    const res=await fetch('/api/status',{cache:'no-store'})
    return res.ok&&(await res.json()).kimi===true
  }catch{return false}
}

// The SDK is optional. Only load it when the player has opted into the remote service.
export function loadAccount(){
  if(window.puter?.ai)return Promise.resolve(window.puter)
  if(ready)return ready
  ready=new Promise((resolve,reject)=>{
    const tag=document.createElement('script')
    const failed=()=>{clearTimeout(timer);tag.remove();ready=null;reject(Error('sdk'))}
    const timer=setTimeout(failed,16000)
    tag.src='https://js.puter.com/v2/'
    tag.referrerPolicy='no-referrer'
    tag.onerror=failed
    tag.onload=()=>{clearTimeout(timer);if(window.puter?.ai)resolve(window.puter);else failed()}
    document.head.append(tag)
  })
  return ready
}
export async function signIn(){
  const {auth}=window.puter
  if(!auth.isSignedIn())await auth.signIn()
  if(!auth.isSignedIn())throw Error('signin')
}

export async function requestAI(provider,input,signal,onBalance){
  let raw
  if(provider==='kimi'||provider==='trial'){
    const trial=provider==='trial'
    const res=await fetch((trial?trialOrigin:'')+'/api/ai',{
      method:'POST',headers:{'Content-Type':'application/json','X-Doodle':'sketch'},
      body:JSON.stringify(input),credentials:'omit',redirect:'error',signal
    })
    const left=res.headers.get('X-Doodle-Remaining')
    if(trial&&left!==null&&/^[0-5]$/.test(left))onBalance?.(Number(left))
    raw=await res.json()
    if(!res.ok)throw Error(raw.error||'unavailable')
  }else if(provider==='puter'){
    if(!window.puter?.auth.isSignedIn())throw Error('signin')
    const {messages,max_tokens}=requestFor(input)
    const options={model:'moonshotai/kimi-k3.1-pro',max_tokens,reasoning_effort:'low',normalize:true,signal,fallback:false}
    let reply
    if(input.kind==='guess'){
      const bytes=Uint8Array.from(atob(input.image.split(',')[1]),c=>c.charCodeAt(0))
      const file=new File([bytes],'drawing.png',{type:'image/png'})
      const prompt=messages[0].content+'\n'+messages[1].content[1].text
      reply=await window.puter.ai.chat(prompt,file,false,options)
    }else reply=await window.puter.ai.chat(messages,false,options)
    if(reply?.finish_reason==='length')throw Error('length')
    if(reply?.error)throw Error('provider')
    raw=reply?.message?.content
    if(Array.isArray(raw))raw=raw.map(part=>part.text||'').join('')
  }else throw Error('missing')
  try{return validators[input.kind](raw)}
  catch{throw Error('format')}
}

export function errorText(err){
  const messages={
    daily:'今日全站 5 次免费体验已用完，北京时间零点恢复。',
    invalid:'内容无法识别，请调整后再试。',size:'画作过大，请尝试简化线条。',
    signin:'请重新登录 Puter 后再试。',sdk:'没能连接 Puter，请检查网络。',missing:'当前服务未配置大模型。',
    busy:'请求较频繁，请稍后再试。',length:'模型输出不完整，请再试一次。',format:'这次没收到可用的画稿或答案，请重试。',
    'provider-401':'模型服务认证失败，请检查账户。','provider-429':'模型服务暂时繁忙或额度不足。',
    'provider-403':'模型权限或账户额度不足。',timeout:'模型响应超时，请稍后重试。'
  }
  return messages[err?.message]||'模型服务暂时不可用，请检查网络、登录状态和账户额度。'
}
