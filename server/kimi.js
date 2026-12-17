import {requestFor} from '../src/ai/prompts.js'
export const model='kimi-k3.1-pro'
export async function callKimi(input,{key,signal,transport=fetch}){
  if(!key)throw Error('missing')
  const {messages,max_tokens:max_completion_tokens}=requestFor(input)
  const res=await transport('https://api.moonshot.cn/v1/chat/completions',{
    method:'POST',redirect:'error',signal,
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify({model,reasoning_effort:'low',response_format:{type:'json_object'},messages,max_completion_tokens})
  })
  if(!res.ok)throw Error('provider-'+res.status)
  const json=await res.json()
  const reply=json.choices?.[0]
  if(reply?.finish_reason==='length')throw Error('length')
  if(typeof reply?.message?.content!=='string')throw Error('format')
  return reply.message.content
}
