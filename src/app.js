import {questions,topics,matches,optionsFor} from './questions.js'
import {modes,targets,config,lengthFor,topicName,timeName,makeDeck,points,predictions} from './rules.js'
import {icon,decorations} from './icons.js'
import {attachInk} from './ink.js'
import {plan,illustration,animate,byShape} from './painter.js'
import {loadBrain,pixels} from './brain.js'

const $=sel=>document.querySelector(sel)
const app=$('#app'), modal=$('#panel')
const storageKey='doodle-duet:v1'
let prefs={...config}, records=[], levels={guess:1,draw:1}
try {
  const saved=JSON.parse(localStorage.getItem(storageKey))
  if(saved){
    prefs={...config,...saved.prefs}
    if(![0,1,2].includes(prefs.mode)||![0,15,30,45,60,90].includes(prefs.time))throw Error()
    prefs.cats=topics.filter(t=>prefs.cats.includes(t))
    records=(saved.records||[]).filter(x=>typeof x.date==='string'&&/^[0-9./-]+$/.test(x.date)&&[x.level,x.good,x.mode,x.score].every(Number.isInteger))
    levels=saved.levels||levels
  }
} catch {prefs={...config}}
function save(){
  try {localStorage.setItem(storageKey,JSON.stringify({prefs,records,levels}))}
  catch {notice('浏览器未允许存储，本局记录仅保留在当前页面')}
}
let game,round,brain,pending,audio,toastTimer,draft,afterClose
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
function prepare(){
  if(!pending)pending=loadBrain().then(fn=>{
    brain=fn
    if(round?.drawing&&!round.finished)detect()
  }).catch(()=>{
    pending=null
    if(round?.drawing&&!round.finished)notice('网络较慢，继续使用本地轮廓匹配')
  })
  return pending
}
prepare()

function sound(kind='tap') {
  if(!prefs.sound)return
  try {
    audio??=new (window.AudioContext||window.webkitAudioContext)()
    if(audio.state==='suspended')audio.resume()
    const seq={tap:[565],ok:[523,659,784,1047],no:[392,294],end:[523,659,784,659,1047],tick:[790]}[kind]
    seq.forEach((v,i)=>{
      const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*.095
      o.type='sine';o.frequency.value=v
      g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.065,t+.008)
      g.gain.exponentialRampToValueAtTime(.0001,t+(kind==='tap'?.085:.27))
      o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.3)
    })
  }catch{/* Audio is optional in embedded browsers. */}
}
function notice(msg) {
  const toast=$('#notice')
  toast.textContent=msg;toast.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>toast.classList.remove('show'),2400)
}
const button=(action,label,i=action,cls='')=>`<button class="icon-button ${cls}" data-act="${action}" aria-label="${label}" title="${label}">${icon(i,22)}</button>`
const soundBtn=()=>button('sound',prefs.sound?'关闭音效':'开启音效',prefs.sound?'volume':'muted')
const settings=()=>[
  ['mode','游戏模式',modes[prefs.mode]],
  ['topics','题目范围',topicName(prefs.cats)],
  ['time','每题时长',timeName(prefs.time)]
].map(([id,label,value])=>`<button data-act="${id}">${icon(id,32)}<span><small>${label}</small><b>${value}</b></span>${icon('down',19)}</button>`).join('')
function cleanup(){
  clearInterval(round?.clock)
  round?.painter?.pause()
  round?.ink?.dispose()
  round=null
}
function home(){
  cleanup()
  game=null
  app.classList.remove('in-game')
  app.innerHTML=`${decorations}
    <header class="mast">
      <div class="brand"><img src="./assets/mark.svg" alt="">Doodle Duet</div>
      <nav><button class="icon-button records" data-act="history" aria-label="我的战绩">${icon('cup',23)}<span>我的战绩</span></button>${soundBtn()}${button('help','玩法说明')}</nav>
    </header>
    <main class="home">
      <div class="title">
        <h1><img src="./assets/title.svg" alt="你画我猜"></h1>
        <svg viewBox="0 0 700 175" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M51 60 31 43M64 42 57 16M40 80l-25-5M651 108l24-13M657 126l27 3M648 142l17 18"/>
        <path d="M645 13q4 28 25 30-21 4-25 30-4-25-25-30 22-3 25-30Z" fill="#ffce3f" stroke-width="4"/>
        <path d="M45 102q2 20 16 24-14 1-16 22-3-19-17-22 14-2 17-24Z" fill="#ffce3f" stroke-width="4"/>
        </svg>
      </div>
      <p class="intro">选个角色，和 AI 来一场<span>默契挑战</span>！</p>
      <section class="roles" aria-label="选择角色">
        ${role('guess','robot','AI 画我猜','看 AI 画画，猜出答案')}
        ${role('draw','cat','我画 AI 猜','拿起画笔，考考 AI')}
      </section>
      <section class="settings" aria-label="游戏设置">${settings()}</section>
    </main>`
  scrollTo(0,0)
}
function role(id,img,title,desc){
  return `<button data-act="${id}" class="role ${id}"><img draggable="false" src="./assets/${img}.svg" alt="">
    <span class="role-copy"><b>${title}</b><small>${desc}</small></span>
    <span class="go">${icon('arrow',29)}</span></button>`
}
function panel(title,body,cb){
  afterClose=cb
  modal.innerHTML=`<div class="panel-body"><div class="panel-top"><h2 id="panel-title">${title}</h2>${button('close','关闭')}</div>${body}</div>`
  modal.showModal()
}
function closePanel(callback=true){
  if(!modal.open)return
  modal.close()
  const fn=afterClose
  afterClose=null
  if(callback)fn?.()
}
modal.addEventListener('cancel',e=>{e.preventDefault();closePanel()})
modal.addEventListener('click',e=>{if(e.target===modal)closePanel()})
function updatePrefs(){
  save()
  closePanel()
  if($('.settings'))$('.settings').innerHTML=settings()
}
function pickMode(){
  panel('游戏模式',modes.map((s,k)=>`<button class="choice" data-act="setMode" data-val="${k}" aria-pressed="${prefs.mode===k}"><span><b>${s}</b><small>${[
    '每关 5 题，答对指定题数就能升级',
    '连玩 10 题，连续猜对可加分',
    '挑战 5 题，猜得越快分数越高'
  ][k]}</small></span>${icon('check')}</button>`).join(''))
}
function pickTopics(){
  draft=[...prefs.cats]
  panel('题目范围',`<p>可多选，不限范围时从全部 ${questions.length} 道题中随机出题。</p>
    <div class="chips">${['不限范围',...topics].map(t=>`<button data-act="toggleTopic" data-val="${t}">${t}</button>`).join('')}</div>
    <button class="primary full" data-act="apply">确定</button>`)
  markTopics()
}
function markTopics() {
  modal.querySelectorAll('.chips button').forEach((b,i)=>b.setAttribute('aria-pressed',i?draft.includes(b.dataset.val):!draft.length))
}
function pickTime(){
  panel('每题时长',`<div class="chips times">${[15,30,45,60,90,0].map(t=>`<button data-act="setTime" data-val="${t}" aria-pressed="${t===prefs.time}" ${!t&&prefs.mode===2?'disabled':''}>${timeName(t)}</button>`).join('')}</div>
    <p>${prefs.mode===2?'倒计时模式需选择时长。':'选择不限时，可以慢慢画、慢慢猜。'}</p>`)
}
function historyPanel(){
  panel('我的战绩',records.length?`<div class="summary"><span>已完成 <b>${records.length}</b> 局</span><span>最高分 <b>${Math.max(...records.map(r=>r.score))}</b></span></div>
    <p>本机最近 50 局</p>${records.map(r=>`<div class="row"><span><b>${r.role==='guess'?'AI 画我猜':'我画 AI 猜'}</b><small>${r.date} · ${r.mode===0?'第 '+r.level+' 关':modes[r.mode]} · ${r.good}/${lengthFor(r.mode)} 题</small></span><b>${r.score} 分</b></div>`).join('')}`:
    '<div class="empty">'+icon('cup',58)+'<h3>第一座奖杯等你来拿</h3><p>完成一局后，这里会记录你的成绩。</p></div><button class="primary full" data-act="close">去玩一局</button>')
}
function help(){
  panel('怎么玩？',`<div class="guide">
  <h3>AI 画我猜</h3><p>看 AI 逐笔画出黑白线稿，点选答案或切换为打字。每题只有一次提交机会。</p>
  <h3>我画 AI 猜</h3><p>按题目画画，松开画笔，AI 就会更新猜测。点「画好了」时，猜测中有题目就得分。成语等复杂画面较难识别，可以试着画出示例中的关键形状。</p>
  <h3>揭晓和计分</h3><p>答对、答错、跳过或超时都会上色。答对得 100 分，连对每次多得 10 分，最高加 50 分。使用提示少得 30 分。倒计时模式每剩 1 秒再加 2 分。</p>
  <p>闯关模式共有 5 关，每关 5 题。两种角色分别保存进度。计分模式共 10 题，倒计时模式共 5 题。</p>
  <small>图像识别在本机运行。画作不会上传，战绩保存在当前浏览器。</small></div>
  <button class="primary full" data-act="close">知道了</button>`)
}

function start(role,level=1){
  closePanel(false)
  if(!brain)prepare()
  const last=round?.q.name||game?.deck.at(-1)?.name
  game={role,level,deck:makeDeck(prefs,last),index:0,good:0,streak:0,score:0,results:[]}
  nextRound()
}

function selectRole(role){
  if(prefs.mode!==0||levels[role]===1)return start(role)
  panel('选择关卡',`<div class="chips stages">${targets.map((n,i)=>`<button data-act="level" data-role="${role}" data-val="${i+1}" ${i>=levels[role]?'disabled':''}>第 ${i+1} 关<small>答对 ${n} 题</small></button>`).join('')}</div>`)
}
const getTitle=()=>prefs.mode===0?'第 '+game.level+' 关':modes[prefs.mode]
const inkTools=()=>`<div class="tools">${['pen','bold','eraser','undo','redo','clear'].map((t,i)=>button(t,['画笔','粗笔','橡皮擦','撤销','重做','清空'][i],t,i===0?'active':'')).join('')}</div>`
function nextRound(){
  cleanup()
  const g=game,q=g.deck[g.index],drawing=g.role==='draw'
  const r=round={q,drawing,remaining:prefs.time*1000,choices:optionsFor(q,questions),guesses:[],hint:false,finished:false}
  if(!drawing&&!brain)notice('模型加载中，本题使用原版线稿')
  const paths=drawing?null:brain?plan(q,brain):q.parts
  app.classList.add('in-game')
  app.innerHTML=`${decorations}<main class="game">
    <div class="game-head">${button('exit','退出本局','back')}<strong>${getTitle()} <span>·</span> ${g.index+1} / ${g.deck.length}</strong>
      <b id="score">${icon('star',25)} ${g.score}</b>${soundBtn()}${button('pause','暂停')}</div>
    <section class="board">
      <div class="board-top"><span class="tag">${q.category}</span>
        <b>${drawing?'请画出「'+q.name+'」':'猜猜这是什么？'}</b>
        <span id="timer">${icon('time',21)}<span>${prefs.time?prefs.time+'s':'∞'}</span></span>
      </div>
      <div class="meter"><i></i></div>
      <div class="page ${drawing?'manual':''}">${drawing?'<canvas aria-label="黑白画板" width="900" height="640"></canvas><span id="start-draw">在这里画一画</span>':illustration(q,paths,true)}</div>
      <div id="board-foot">${drawing?inkTools():'<span class="thinking">AI 正在画画…</span>'}</div>
    </section>
    <div id="controls"></div>
  </main>`
  if(drawing) {
    $('#controls').innerHTML=`<div class="live" aria-live="polite"></div>
      <div class="action-row"><button data-act="hint">${icon('bulb',20)}看示例</button><button data-act="skip">跳过${icon('skip',19)}</button>
      <button class="primary" data-act="submit">画好了 ${icon('arrow',21)}</button></div>`
    const canvas=$('canvas')
    r.ink=attachInk(canvas,detect)
    canvas.addEventListener('pointerdown',()=>{$('#start-draw')?.remove()},{once:true})
    detect()
  }else{
    r.painter=animate($('.drawing'),q,()=>{if(!r.finished)$('#board-foot').textContent='画好啦！想好答案了吗？'})
    answerControls()
  }
  scrollTo(0,0)
  resumeClock()
}
function answerControls(){
  const r=round
  $('#controls').innerHTML=`
    <div class="action-row secondary">
    <button data-act="hint">${icon('bulb',20)}${r.hint?'查看提示':'提示'}</button>
    <button data-act="input">${icon(r.typing?'grid':'keyboard',21)}${r.typing?'选项作答':'打字作答'}</button>
    <button data-act="skip">跳过${icon('skip',17)}</button></div>
    ${r.typing?`<form id="answer"><input required maxlength="24" enterkeyhint="done" placeholder="输入你的答案" aria-label="你的答案" autocomplete="off"><button class="primary">提交</button></form>`:`<div class="answers">${r.choices.map((c,i)=>`<button data-act="answer" data-val="${i}">${c}</button>`).join('')}</div>`}`
  if(r.typing){
    $('#answer').onsubmit=e=>{
      e.preventDefault()
      const str=$('#answer input').value.trim()
      if(str)finish('answer',str)
    }
    $('#answer input').focus()
  }
}
function detect(){
  const r=round
  if(r.finished)return
  const img=r.ink.hasInk()?pixels($('canvas')):null
  const pool=questions.filter(q=>!prefs.cats.length||prefs.cats.includes(q.category))
  r.guesses=img?predictions(brain?brain(img):byShape(img,pool),prefs.cats):[]
  const prefix=brain?'AI 猜是：':'轮廓匹配：'
  $('.live').textContent=r.guesses.length?prefix+r.guesses.join('、'):brain?'AI 正在等你落笔…':'可以先画，模型加载前使用轮廓匹配'
  $('[data-act=submit]').disabled=!r.guesses.length
  $('[data-act=undo]').disabled=!r.ink.canUndo()
  $('[data-act=redo]').disabled=!r.ink.canRedo()
  $('[data-act=clear]').disabled=!r.ink.hasInk()
}

function tick(){
  const r=round
  if(!r||r.finished||r.paused||!prefs.time)return
  r.remaining=Math.max(0,r.ends-Date.now())
  const sec=Math.ceil(r.remaining/1000)
  if(r.last!==sec){
    r.last=sec
    $('#timer span').textContent=sec+'s'
    $('#timer').classList.toggle('urgent',sec<=5)
    if(sec>0&&sec<=3)sound('tick')
  }
  $('.meter i').style.transform='scaleX('+(r.remaining/prefs.time/1000)+')'
  if(!r.remaining)finish('timeout')
}
function resumeClock(){
  const r=round
  if(!r||r.finished)return
  if(r.paused)r.painter?.resume()
  r.paused=false
  if(!prefs.time)return
  r.ends=Date.now()+r.remaining
  clearInterval(r.clock)
  r.clock=setInterval(tick,80)
}
function pause(type){
  const r=round
  if(!r||r.finished||r.paused)return
  tick()
  if(r.finished)return
  r.ink?.flush()
  r.paused=true
  clearInterval(r.clock)
  r.painter?.pause()
  if(type==='hint'){
    r.hint=true
    panel(r.drawing?'作画示例':'一点提示',`${r.drawing?`<div class="sample">${illustration(r.q,r.q.parts.map(([p,c])=>[p,c==='none'?'none':'white']))}</div>`:`<p class="clue">${r.q.hint}</p>`}<p>本题使用提示，答对少得 30 分。</p><button class="primary full" data-act="close">继续游戏</button>`,resumeClock)
  }else{
    panel(type==='exit'?'退出本局？':'已暂停',`<p>${type==='exit'?'退出后，本局成绩不会保存。':getTitle()+' · '+(game.index+1)+' / '+game.deck.length+' 题'+(prefs.mode===0?'，答对 '+targets[game.level-1]+' 题过关。':'')}</p>
      <button class="primary full" data-act="close">继续游戏</button><button class="plain full" data-act="home">返回首页</button>`,resumeClock)
  }
}
function finish(reason,answer=''){
  const r=round,g=game
  if(!r||r.finished||r.paused)return
  if(prefs.time){
    r.remaining=Math.max(0,r.ends-Date.now())
    if(!r.remaining)reason='timeout'
  }
  r.ink?.flush()
  r.finished=true
  clearInterval(r.clock)
  const q=r.q
  const ok=reason==='answer'&&(r.drawing?r.guesses.includes(q.name):matches(q,answer))
  const gain=points({ok,hint:r.hint,remaining:r.remaining,mode:prefs.mode,streak:g.streak})
  g.score+=gain
  g.streak=ok?g.streak+1:0
  if(ok)g.good++
  g.results.push({name:q.name,ok})
  sound(ok?'ok':'no')
  const last=g.index===g.deck.length-1
  if(last){
    if(prefs.mode===0&&g.good>=targets[g.level-1])levels[g.role]=Math.min(5,Math.max(levels[g.role],g.level+1))
    records.unshift({date:new Date().toLocaleDateString('zh-CN',{year:'numeric',month:'numeric',day:'numeric'}).replace(/[^0-9./-]/g,''),role:g.role,mode:prefs.mode,level:g.level,good:g.good,score:g.score})
    records.length=Math.min(records.length,50)
    save()
  }
  if(r.drawing){
    $('#start-draw')?.remove()
    const palette=q.parts.map(x=>x[1]).filter(c=>{
      if(!/^#[0-9a-f]{6}$/i.test(c))return false
      const rgb=c.slice(1).match(/../g).map(v=>parseInt(v,16))
      return Math.max(...rgb)-Math.min(...rgb)>48
    })
    const canvas=$('canvas')
    r.ink.reveal(palette)
    if(!r.ink.hasInk()){
      $('.page').classList.remove('manual')
      $('.page').innerHTML=illustration(q)
    }else{
      $('.page').classList.add('compare')
      canvas.insertAdjacentHTML('afterend',illustration(q))
    }
  }else r.painter.reveal()
  const headline=reason==='timeout'?'时间到啦':reason==='skip'?'已跳过':ok?(r.drawing?'AI 猜到了！':'猜对啦！'):(r.drawing?'AI 没猜中':'差一点！')
  $('.board-top b').textContent=headline
  $('#score').innerHTML=icon('star',25)+' '+g.score
  $('#timer').outerHTML='<b class="gain">+'+gain+'</b>'
  $('[data-act=pause]').disabled=true
  $('.meter').classList.add(ok?'won':'lost')
  $('#board-foot').innerHTML=`<span>答案是 <b>${q.name}</b></span>`
  $('#controls').innerHTML=`<p class="detail"></p><p class="hint-text"></p>
    <button class="primary next" data-act="next">${last?'查看成绩':'下一题'} ${icon('arrow',24)}</button>`
  $('.detail').textContent=r.drawing&&r.guesses.length?'AI 猜了'+r.guesses.join('、'):!ok&&answer?'你猜的是「'+answer+'」':''
  $('.hint-text').textContent=q.hint
  if(ok&&!reduced)confetti()
}
function confetti(){
  for(let i=0;i<26;i++){
    const node=document.createElement('i')
    node.className='confetti'
    node.style.cssText=`left:${Math.random()*100}%;animation-delay:${Math.random()*.4}s;background:${['#ff7973','#fed347','#78c6ff','#79d9af'][i%4]}`
    app.append(node)
    setTimeout(()=>node.remove(),2200)
  }
}
function summary(){
  cleanup()
  const g=game,isLevel=prefs.mode===0,pass=g.good>=targets[g.level-1],advance=isLevel&&pass&&g.level<5
  const heading=isLevel?(pass?(advance?'闯关成功！':'全部通关！'):'再试一次吧'):'挑战完成！'
  app.innerHTML=`${decorations}<main class="summary-page">
    ${icon('cup',74)}<h1>${heading}</h1>
    <p>${getTitle()} · 答对 ${g.good} / ${g.deck.length} 题${isLevel&&!pass?' · 需答对 '+targets[g.level-1]+' 题':''}</p>
    <h2>${g.score} <small>分</small></h2>
    <div class="results">${g.results.map(item=>`<span class="${item.ok?'right':'wrong'}">${icon(item.ok?'check':'close',16)} ${item.name}</span>`).join('')}</div>
    <button class="primary full" data-act="again" data-val="${advance?g.level+1:g.level}">${advance?'进入下一关':'再来一局'} ${icon('arrow')}</button>
    <button class="plain full" data-act="home">返回首页</button></main>`
  sound('end')
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&round&&!modal.open)pause('pause')
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&round&&!modal.open&&!round.finished){e.preventDefault();pause('pause')}
})
document.addEventListener('click',e=>{
  const btn=e.target.closest('button[data-act]')
  if(!btn||btn.disabled)return
  const {act,val,role}=btn.dataset
  if(!['sound','answer','submit','skip'].includes(act))sound()
  switch(act){
    case 'sound':
      prefs.sound=!prefs.sound;save();btn.outerHTML=soundBtn();sound();break
    case 'close':closePanel();break
    case 'home':closePanel(false);home();break
    case 'mode':pickMode();break
    case 'topics':pickTopics();break
    case 'time':pickTime();break
    case 'setMode':prefs.mode=+val;if(prefs.mode===2&&!prefs.time)prefs.time=30;updatePrefs();break
    case 'setTime':prefs.time=+val;updatePrefs();break
    case 'toggleTopic':
      if(val==='不限范围')draft=[]
      else if(draft.includes(val))draft=draft.filter(t=>t!==val)
      else draft.push(val)
      markTopics();break
    case 'apply':prefs.cats=draft.length===topics.length?[]:draft;updatePrefs();break
    case 'history':historyPanel();break
    case 'help':help();break
    case 'guess':case 'draw':selectRole(act);break
    case 'level':start(role,+val);break
    case 'again':start(game.role,+val);break
    case 'exit':if(round?.finished)home();else pause('exit');break
    case 'hint':case 'pause':pause(act);break
    case 'skip':finish('skip');break
    case 'input':round.typing=!round.typing;answerControls();break
    case 'answer':finish('answer',round.choices[+val]);break
    case 'submit':finish('answer');break
    case 'pen':case 'bold':case 'eraser':
      $('.tools .active').classList.remove('active')
      btn.classList.add('active');round.ink.setTool(act);break
    case 'undo':case 'redo':case 'clear':round.ink[act]();break
    case 'next':if(++game.index>=game.deck.length)summary();else nextRound();break
  }
})
home()
