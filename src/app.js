import {questions,topics,matches} from './questions.js'
import {modes,targets,config,lengthFor,topicName,timeName,makeDeck,points,predictions} from './rules.js'
import {icon,decorations} from './icons.js'
import {attachInk} from './ink.js'
import {plan,illustration,animate,byShape} from './painter.js'
import {loadBrain,pixels} from './brain.js'
import {prepareSketch} from './ai/vision.js'
import {requestAI,localKimi,loadAccount,signIn,errorText,hasTrial,trialBalance} from './ai/cloud.js?v=3'

const $=sel=>document.querySelector(sel)
const app=$('#app'), modal=$('#panel')
const storageKey='doodle-duet:v1'
let prefs={...config}, records=[]
const levels={guess:1,draw:1,cloud_guess:1,cloud_draw:1}
try {
  const saved=JSON.parse(localStorage.getItem(storageKey))
  if(saved){
    prefs={...config,...saved.prefs}
    if(![0,1,2].includes(prefs.mode)||![0,15,30,45,60,90].includes(prefs.time))throw Error()
    prefs.cats=topics.filter(t=>prefs.cats.includes(t))
    records=(saved.records||[]).filter(x=>typeof x.date==='string'&&/^[0-9./-]+$/.test(x.date)&&[x.level,x.good,x.mode,x.score].every(Number.isInteger))
    for(const key of Object.keys(levels)){
      const value=saved.levels?.[key]
      if(Number.isInteger(value)&&value>=1&&value<=targets.length)levels[key]=value
    }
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
    if(round?.drawing&&!round.free&&!round.finished)detect()
  }).catch(()=>{
    pending=null
    if(round?.drawing&&!round.free&&!round.finished)notice('网络较慢，继续使用本地轮廓匹配')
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
  ['topics','题目范围',provider&&customTopic?'自定主题':topicName(prefs.cats)],
  ['time','每题时长',timeName(prefs.time)]
].map(([id,label,value])=>`<button data-act="${id}">${icon(id,32)}<span><small>${label}</small><b>${value}</b></span>${icon('down',19)}</button>`).join('')
let provider=hasTrial?'trial':null, customTopic='', recent=[]
let balance, balanceVersion=0, balanceDay
const today=()=>Math.floor((Date.now()+28800000)/86400000)
const exhausted=()=>provider==='trial'&&balanceDay===today()&&balance===0

function trialLabel(){
  if(exhausted())return '今日全站体验已用完'
  if(balance===null)return '免费服务暂时无法连接'
  if(balanceDay!==today())return '全站每天免费体验 5 次'
  return '今日全站剩余 '+balance+' / 5 次'
}
function setBalance(left){
  balanceVersion++
  balance=left
  balanceDay=today()
  const label=$('#trial-count')
  if(label)label.textContent=trialLabel()
}
async function refreshBalance(){
  if(provider!=='trial')return
  const version=++balanceVersion
  const left=await trialBalance()
  if(version===balanceVersion&&provider==='trial')setBalance(left)
}
function trialPanel(){
  // If a drawing just failed, keep it and its time budget during the choice.
  const r=round
  const holdDrawing=r?.free&&!r.busy&&!r.paused&&!r.finished&&!r.review
  if(holdDrawing){
    tick()
    if(r.finished)return
    r.ink.flush()
    clearInterval(r.clock)
    r.paused=true
  }
  const empty=exhausted()
  panel(empty?'今天的免费次数用完啦':'Kimi 免费体验',`
    <p>${empty?'北京时间零点自动恢复。':trialLabel()+'。'}全站每天共享 5 次，出题、识图或语义判分各用 1 次。标准答案和别名在本机核对。请求发出后取消或失败也可能扣次。</p>
    <p>按玩法，主题、近期题名、提交的线稿、先前猜错的词或需判分的文字会发给 Kimi。</p>
    <div class="privacy"><b>使用自己的 Puter 账户</b><p>连接后可继续用大模型，将使用你自己的额度，可能需要付费。${holdDrawing?'当前画作会保留，切换后请再次提交。':''}</p></div>
    <p class="connection-error" role="status"></p>
    <button class="primary full" data-act="loadPuter">连接 Puter</button>
    <button class="plain full" data-act="classic">${game?'结束本局，':''}玩经典题库</button>`,
    holdDrawing?resumeClock:undefined)
}

let localAvailable=false
localKimi().then(ok=>{
  localAvailable=ok
  if(ok&&modal.open&&$('[data-act=loadPuter]:not(:disabled)'))connectPanel()
})
function aiSwitch(){
  return `<div class="engine" role="group" aria-label="选择画猜方式">
    <button data-act="classic" aria-pressed="${!provider}">经典题库</button>
    <button data-act="cloud" aria-pressed="${!!provider}"><svg width="18" height="18" viewBox="0 0 24 24" fill="#ffe48a" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="m9 4 2.8 6.2L18 13l-6.2 2.8L9 22l-2.8-6.2L0 13l6.2-2.8ZM19 1l1.3 3.7L24 6l-3.7 1.3L19 11l-1.3-3.7L14 6l3.7-1.3Z"/></svg>大模型自由玩</button>
    </div>`
}
function switchTo(next){
  const resumeGame=game&&provider==='trial'&&next==='puter'
  provider=next
  closePanel(!!resumeGame)
  if(resumeGame){
    if($('.loading')){
      $('.loading h2').textContent='已切换到你的 Puter 账户'
      $('.loading p').textContent='继续本局将使用你的账户额度。'
      $('.loading [data-act=cloud]').hidden=true
      const retry=$('.loading [data-act=retry]')
      retry.textContent='继续本局'
      retry.hidden=false
    }else notice('已切换到自己的 Puter 账户，请重新提交')
    return
  }
  home()
}
function connectPanel(){
  if(hasTrial&&!provider)return switchTo('trial')
  if(provider==='trial')return trialPanel()
  if(provider){
    panel('大模型已开启',`<p>本页通过 ${provider==='kimi'?'本机服务':'Puter'} 连接 Kimi K3.1 Pro。每次出题、看图或语义判分都可能使用账户额度。</p>
    <p>切回经典题库，后续画作只在本机识别。</p>
    ${hasTrial?'<button class="plain full" data-act="trial">切回全站免费体验</button>':''}<button class="primary full" data-act="classic">切回经典题库</button>`)
    return
  }
  panel('大模型自由玩',`<div class="guide">
    <h3>AI 画我猜</h3><p>现场出题和绘图。可以自定主题，也可以让 AI 自由发挥。</p>
    <h3>我画 AI 猜</h3><p>不用抽题，想画什么都行。提交后，AI 只看你的画来猜。</p></div>
    <div class="privacy"><b>${localAvailable?'本机连接 Kimi K3.1 Pro':'使用自己的 Puter 账户'}</b>
    <p>${localAvailable?'由本机服务调用 Kimi，使用本机配置的 API 额度。':'连接后将加载 Puter 并通过它调用 Kimi，可能需要登录或付费，使用你的账户额度。'}根据玩法，主题、近期题名、提交的线稿、猜错的词或需判分的文字会发给服务方。等待模型时暂停倒计时。</p></div>
    <p class="connection-error" role="status"></p>
    <button class="primary full" data-act="${localAvailable?'enableLocal':'loadPuter'}">${localAvailable?'启用 Kimi':'连接 Puter'}</button>
    <button class="plain full" data-act="close">继续玩经典题库</button>`)
}
async function connectAccount(btn,login){
  btn.disabled=true
  btn.textContent=login?'等待授权…':'连接中…'
  const err=$('.connection-error')
  err.textContent=''
  try{
    if(login)await signIn()
    else{
      const sdk=await loadAccount()
      if(!sdk.auth.isSignedIn()){
        btn.dataset.act='signin'
        btn.textContent='登录 Puter 并启用'
        btn.disabled=false
        return
      }
    }
    if(btn.isConnected&&modal.open)switchTo('puter')
  }catch(e){
    err.textContent=errorText(e)
    btn.disabled=false
    btn.textContent=login?'重新登录':'重试连接'
  }
}
function cleanup(){
  round?.request?.abort()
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
      ${aiSwitch()}
      <section class="roles" aria-label="选择角色">
        ${role('guess','robot','AI 画我猜',provider?'现场出题，打字猜画':'看 AI 画画，打字作答')}
        ${role('draw','cat','我画 AI 猜',provider?'随手画，让大模型猜':'按题作画，考考 AI')}
      </section>
      <section class="settings" aria-label="游戏设置">${settings()}</section>
      ${provider==='trial'?`<button class="trial-note" data-act="cloud"><span id="trial-count" aria-live="polite">${trialLabel()}</span><span>额度说明</span></button>`:
        provider==='puter'?'<button class="trial-note" data-act="cloud">正在使用自己的 Puter 额度</button>':''}
    </main>`
  scrollTo(0,0)
  refreshBalance()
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
  panel('题目范围',`<p>${provider?'可多选或自定主题。范围只用于 AI 出题，自由画时由你做主。':'经典题库共 '+questions.length+' 题。切换到大模型可自由出题。'}</p>
    <div class="chips">${['不限范围',...topics].map(t=>`<button data-act="toggleTopic" data-val="${t}">${t}</button>`).join('')}</div>
    ${provider?'<label class="custom-topic">或输入任意主题<input id="custom" maxlength="16" placeholder="例如  海底世界" autocomplete="off"></label><small id="topic-error" role="status"></small>':''}
    <button class="primary full" data-act="apply">确定</button>`)
  if(provider){
    $('#custom').value=customTopic
    $('#custom').oninput=()=>{draft=[];markTopics()}
  }
  markTopics()
}
function markTopics() {
  modal.querySelectorAll('.chips button').forEach((b,i)=>b.setAttribute('aria-pressed',!$('#custom')?.value.trim()&&(i?draft.includes(b.dataset.val):!draft.length)))
}
function pickTime(){
  panel('每题时长',`<div class="chips times">${[15,30,45,60,90,0].map(t=>`<button data-act="setTime" data-val="${t}" aria-pressed="${t===prefs.time}" ${!t&&prefs.mode===2?'disabled':''}>${timeName(t)}</button>`).join('')}</div>
    <p>${prefs.mode===2?'倒计时模式需选择时长。':'选择不限时，可以慢慢画、慢慢猜。'}</p>`)
}
function historyPanel(){
  panel('我的战绩',records.length?`<div class="summary"><span>已完成 <b>${records.length}</b> 局</span><span>最高分 <b>${Math.max(...records.map(r=>r.score))}</b></span></div>
    <p>本机最近 50 局</p>${records.map(r=>`<div class="row"><span><b>${r.role==='guess'?'AI 画我猜':'我画 AI 猜'}</b><small>${r.cloud?'大模型 · ':''}${r.date} · ${r.mode===0?'第 '+r.level+' 关':modes[r.mode]} · ${r.good}/${lengthFor(r.mode)} 题</small></span><b>${r.score} 分</b></div>`).join('')}`:
    '<div class="empty">'+icon('cup',58)+'<h3>第一座奖杯等你来拿</h3><p>完成一局后，这里会记录你的成绩。</p></div><button class="primary full" data-act="close">去玩一局</button>')
}
function help(){
  panel('怎么玩？',`<div class="guide">
  <h3>AI 画我猜</h3><p>观察逐笔出现的线条，在输入框中写下你的答案。每题提交一次。大模型可以现场创作，并判断不同说法是否同义。</p>
  <h3>我画 AI 猜</h3><p>经典题库按题作画，抬笔就会更新猜测。大模型模式可随意画，点「让 AI 猜」才会提交本次画布。由你确认它猜得对不对，也能再添几笔。</p>
  <h3>揭晓和计分</h3><p>答对、答错、跳过或超时都会上色。答对得 100 分，连对每次多得 10 分，最高加 50 分。使用提示少得 30 分。倒计时模式每剩 1 秒再加 2 分。</p>
  <p>闯关模式共有 5 关，每关 5 题。经典题库和大模型按角色分别保存进度。计分模式共 10 题，倒计时模式共 5 题。</p>
  <small>经典题库在本机运行。大模型会联网，提交的画作和需判分的答案会发送给模型服务方。${hasTrial?'全站每日共享 5 次免费调用，切换到 Puter 才使用个人额度。':'本机 Kimi 或 Puter 会使用相应账户额度。'}战绩保存在本机。</small></div>
  <button class="primary full" data-act="close">知道了</button>`)
}

function start(role,level=1){
  closePanel(false)
  if(!provider&&!brain)prepare()
  const last=round?.q?.name||game?.deck.at(-1)?.name
  const deck=provider?Array.from({length:lengthFor(prefs.mode)},()=>null):makeDeck(prefs,last)
  game={role,level,deck,index:0,good:0,streak:0,score:0,results:[]}
  nextRound()
}

const progressKey=role=>provider?'cloud_'+role:role
function selectRole(role){
  if(exhausted())return trialPanel()
  const unlocked=levels[progressKey(role)]
  if(prefs.mode!==0||unlocked===1)return start(role)
  panel('选择关卡',`<div class="chips stages">${targets.map((n,i)=>`<button data-act="level" data-role="${role}" data-val="${i+1}" ${i>=unlocked?'disabled':''}>第 ${i+1} 关<small>答对 ${n} 题</small></button>`).join('')}</div>`)
}
const getTitle=()=>prefs.mode===0?'第 '+game.level+' 关':modes[prefs.mode]
const inkTools=()=>`<div class="tools">${['pen','bold','eraser','undo','redo','clear'].map((t,i)=>button(t,['画笔','粗笔','橡皮擦','撤销','重做','清空'][i],t,i===0?'active':'')).join('')}</div>`
async function ask(r,input){
  const controller=r.request=new AbortController()
  let timer
  const interrupted=new Promise((_,reject)=>{
    controller.signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true})
    timer=setTimeout(()=>{reject(Error('timeout'));controller.abort()},90000)
  })
  try{
    return await Promise.race([requestAI(provider,input,controller.signal,setBalance),interrupted])
  }finally{
    clearTimeout(timer)
    if(r.request===controller)r.request=null
  }
}
async function nextRound(){
  cleanup()
  const g=game,drawing=g.role==='draw'
  const free=!!provider&&drawing
  const r=round={drawing,free,remaining:prefs.time*1000,guesses:[],rejected:[],hint:false,finished:false}
  if(exhausted()||provider&&!drawing){
    r.busy=true
    app.classList.add('in-game')
    app.innerHTML=`${decorations}<main class="summary-page loading">
      <img src="./assets/robot.svg" alt=""><h2>AI 正在构思新题…</h2>
      <p role="status">出题可能需要几十秒，画好后才开始计时</p><div class="loader"></div>
      <button class="primary full" data-act="retry" hidden>重新出题</button>
      <button class="plain full" data-act="cloud" hidden>使用自己的额度或玩经典题库</button>
      <button class="plain full" data-act="home">返回首页</button></main>`
    try{
      if(exhausted())throw Error('daily')
      const next=await ask(r,{kind:'question',topics:customTopic?[customTopic]:prefs.cats,avoid:recent,level:g.level})
      if(round!==r)return
      if([next.name,...next.aliases].some(name=>next.category.includes(name)))next.category='猜画'
      recent=[next.name,...recent.filter(name=>!matches(next,name))].slice(0,18)
      g.deck[g.index]=next
      r.busy=false
    }catch(e){
      if(round!==r)return
      const empty=exhausted()
      $('.loading h2').textContent=empty?'免费体验已用完':'这张画没准备好'
      $('.loading p').textContent=empty?errorText(Error('daily')):
        provider==='trial'&&e instanceof TypeError?'这次没能连上免费服务。可稍后重试，或切换玩法。':errorText(e)
      $('.loader').remove()
      $('[data-act=retry]').hidden=empty
      if(provider==='trial'){
        const alt=$('.loading [data-act=cloud]')
        alt.hidden=false
        if(empty)alt.className='primary full'
      }
      return
    }
  }
  const q=r.q=free?{name:'自由画',category:'随心画',hint:'',parts:[]}:g.deck[g.index]
  if(!drawing&&!brain&&!provider)notice('模型加载中，本题使用原版线稿')
  const paths=drawing?null:!provider&&brain?plan(q,brain):q.parts
  app.classList.add('in-game')
  app.innerHTML=`${decorations}<main class="game">
    <div class="game-head">${button('exit','退出本局','back')}<strong>${getTitle()} <span>·</span> ${g.index+1} / ${g.deck.length}</strong>
      <b id="score">${icon('star',25)} ${g.score}</b>${soundBtn()}${button('pause','暂停')}</div>
    <section class="board">
      <div class="board-top"><span class="tag">${q.category}</span>
        <b>${free?'想画什么都行':drawing?'请画出「'+q.name+'」':'猜猜这是什么？'}</b>
        <span id="timer">${icon('time',21)}<span>${prefs.time?prefs.time+'s':'∞'}</span></span>
      </div>
      <div class="meter"><i></i></div>
      <div class="page ${drawing?'manual':''}">${drawing?'<canvas aria-label="黑白画板" width="900" height="640"></canvas><span id="start-draw">在这里画一画</span>':illustration(q,paths,true)}</div>
      <div id="board-foot">${drawing?inkTools():'<span class="thinking">AI 正在画画…</span>'}</div>
    </section>
    <div id="controls"></div>
  </main>`
  if(drawing) {
    drawControls(r)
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
  if(document.hidden)pause('pause')
}
function answerControls(value=''){
  const r=round
  $('#controls').innerHTML=`
    <div class="action-row secondary">
    <button data-act="hint">${icon('bulb',20)}${r.hint?'查看提示':'提示'}</button>
    <button data-act="skip">跳过${icon('skip',17)}</button></div>
    <form id="answer"><input required maxlength="24" enterkeyhint="done" placeholder="输入你的答案…" aria-label="你的答案" autocomplete="off" autocorrect="off" spellcheck="false"><button type="submit" class="primary">提交 ${icon('arrow',21)}</button></form>`
  const input=$('#answer input')
  input.value=value
  $('#answer').onsubmit=e=>{
    e.preventDefault()
    const str=input.value.trim()
    if(!str){input.focus();return}
    if(!provider||matches(r.q,str))finish('answer',str)
    else if(exhausted()){
      finish('answer',str)
      notice('免费次数已用完，本题按答案和别名判分')
    }
    else judgeAnswer(str)
  }
  if(matchMedia('(pointer:fine)').matches)input.focus({preventScroll:true})
}
function drawControls(r){
  $('#controls').innerHTML=`<div class="live" aria-live="polite"></div>
    <div class="action-row">${r.free?'':'<button data-act="hint">'+icon('bulb',20)+'看示例</button>'}
    <button data-act="skip">跳过${icon('skip',19)}</button>
    <button class="primary" data-act="submit">${r.free?'让 AI 猜':'画好了'} ${icon('arrow',21)}</button></div>`
}
function hold(r,status){
  tick()
  if(r.finished||r.busy||r.review||r.paused)return false
  clearInterval(r.clock)
  r.frozen=r.busy=true
  r.painter?.pause()
  $('.page').inert=true
  $('#board-foot').inert=true
  $('[data-act=pause]').disabled=true
  $('#controls').innerHTML=`<div class="live thinking" role="status">${status}</div><button class="plain" data-act="cancelRequest">取消等待</button>`
  return true
}
function unfreeze(r){
  r.frozen=r.busy=false
  $('.page').inert=false
  $('#board-foot').inert=false
  $('[data-act=pause]').disabled=false
  r.painter?.resume()
  resumeClock()
  if(document.hidden)pause('pause')
}
async function judgeAnswer(str){
  const r=round
  if(!hold(r,'正在判断是否同义…'))return
  try{
    const verdict=await ask(r,{kind:'judge',name:r.q.name,answer:str})
    if(r!==round)return
    r.busy=false
    $('.page').inert=false
    $('#board-foot').inert=false
    finish('answer',str,verdict.correct)
  }catch(e){
    if(r!==round)return
    if(e.message==='daily'){
      r.busy=false
      $('.page').inert=false
      $('#board-foot').inert=false
      finish('answer',str)
      notice('免费次数已用完，本题按答案和别名判分')
      return
    }
    answerControls(str)
    unfreeze(r)
    if(e.message!=='cancelled')notice(errorText(e))
  }
}
async function guessFreely(){
  const r=round
  if(!r?.free||r.busy||r.review||r.finished||r.paused)return
  r.ink.flush()
  const image=prepareSketch($('canvas'))
  if(!image){notice('再画几笔，让 AI 看得更清楚吧');return}
  if(!hold(r,'AI 正在看你的画…'))return
  try{
    const result=await ask(r,{kind:'guess',image,rejected:r.rejected})
    if(r!==round)return
    r.busy=false
    r.review=result
    $('#board-foot').inert=false
    $('#board-foot').textContent='我猜是「'+result.guess+'」'
    $('#controls').innerHTML=`<p class="hint-text" role="status"></p>
    <div class="action-row verdict">
    <button data-act="confirmGuess" data-val="no">没猜中</button>
    <button data-act="revise">${icon('pen',17)}再添几笔</button>
    <button class="primary" data-act="confirmGuess" data-val="yes">${icon('check',20)}猜对了</button></div>`
    $('.hint-text').textContent=result.reason||'猜对了吗？'
  }catch(e){
    if(r!==round)return
    drawControls(r)
    unfreeze(r)
    detect()
    if(e.message!=='cancelled'){
      $('.live').textContent=errorText(e)+' 画作已保留。'
      if(provider==='trial'&&!modal.open)trialPanel()
    }
  }
}
function revise(){
  const r=round
  r.rejected=[r.review.guess,...r.rejected].slice(0,5)
  r.review=null
  $('#board-foot').innerHTML=inkTools()
  r.ink.setTool('pen')
  drawControls(r)
  unfreeze(r)
  detect()
}
function detect(){
  const r=round
  if(!r||r.finished||r.busy||r.review||!r.ink)return
  if(r.free){
    $('.live').textContent=!r.ink.hasInk()?'不抽题，随手画点什么吧':r.rejected.length?'补充细节，AI 会避开刚才的猜测':'画好后提交，AI 只看画面来猜'
    $('[data-act=submit]').disabled=!r.ink.hasInk()
  }else{
    const img=r.ink.hasInk()?pixels($('canvas')):null
    const pool=questions.filter(q=>!prefs.cats.length||prefs.cats.includes(q.category))
    r.guesses=img?predictions(brain?brain(img):byShape(img,pool),prefs.cats):[]
    const prefix=brain?'AI 猜是：':'轮廓匹配：'
    $('.live').textContent=r.guesses.length?prefix+r.guesses.join('、'):brain?'AI 正在等你落笔…':'可以先画，模型加载前使用轮廓匹配'
    $('[data-act=submit]').disabled=!r.guesses.length
  }
  $('[data-act=undo]').disabled=!r.ink.canUndo()
  $('[data-act=redo]').disabled=!r.ink.canRedo()
  $('[data-act=clear]').disabled=!r.ink.hasInk()
}

function tick(){
  const r=round
  if(!r||r.finished||r.paused||r.busy||r.review||!prefs.time)return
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
  if(!r||r.finished||r.paused||r.busy||r.review)return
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
function finish(reason,answer='',correct){
  const r=round,g=game
  if(!r||r.finished||r.paused||r.busy)return
  if(prefs.time&&!r.frozen){
    r.remaining=Math.max(0,r.ends-Date.now())
    if(!r.remaining)reason='timeout'
  }
  r.ink?.flush()
  r.finished=true
  clearInterval(r.clock)
  const q=r.q
  const ok=reason==='answer'&&(correct??(r.drawing?r.guesses.includes(q.name):matches(q,answer)))
  const gain=points({ok,hint:r.hint,remaining:r.remaining,mode:prefs.mode,streak:g.streak})
  g.score+=gain
  g.streak=ok?g.streak+1:0
  if(ok)g.good++
  g.results.push({name:q.name,ok})
  sound(ok?'ok':'no')
  const last=g.index===g.deck.length-1
  if(last){
    const key=progressKey(g.role)
    if(prefs.mode===0&&g.good>=targets[g.level-1])levels[key]=Math.min(targets.length,Math.max(levels[key],g.level+1))
    records.unshift({cloud:!!provider,date:new Date().toLocaleDateString('zh-CN',{year:'numeric',month:'numeric',day:'numeric'}).replace(/[^0-9./-]/g,''),role:g.role,mode:prefs.mode,level:g.level,good:g.good,score:g.score})
    records.length=Math.min(records.length,50)
    save()
  }
  if(r.drawing){
    $('#start-draw')?.remove()
    const colors=r.free?r.review?.palette||[]:q.parts.map(x=>x[1])
    const palette=colors.filter(c=>{
      if(!/^#[0-9a-f]{6}$/i.test(c))return false
      const rgb=c.slice(1).match(/../g).map(v=>parseInt(v,16))
      return Math.max(...rgb)-Math.min(...rgb)>48
    })
    const canvas=$('canvas')
    r.ink.reveal(palette)
    if(r.free){
      $('.page').inert=false
      if(!r.ink.hasInk())$('.page').innerHTML='<img class="empty-ink" src="./assets/cat.svg" alt="">'
    }else if(!r.ink.hasInk()){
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
  $('#board-foot').innerHTML=r.free?(r.review?`<span>AI 猜的是 <b>${r.review.guess}</b></span>`:'自由画'):`<span>答案是 <b>${q.name}</b></span>`
  $('#controls').innerHTML=`<p class="detail"></p><p class="hint-text"></p>
    <button class="primary next" data-act="next">${last?'查看成绩':'下一题'} ${icon('arrow',24)}</button>`
  $('.detail').textContent=r.drawing&&r.guesses.length?'AI 猜了'+r.guesses.join('、'):!ok&&answer?'你猜的是「'+answer+'」':''
  $('.hint-text').textContent=r.free?(r.review?.reason||'下一题也可以随心画。'):q.hint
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
  if(!document.hidden&&!game&&!modal.open)refreshBalance()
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
    case 'cloud':connectPanel();break
    case 'trial':switchTo('trial');break
    case 'classic':if(provider)switchTo(null);break
    case 'loadPuter':connectAccount(btn,false);break
    case 'signin':connectAccount(btn,true);break
    case 'enableLocal':switchTo('kimi');break
    case 'retry':nextRound();break
    case 'mode':pickMode();break
    case 'topics':pickTopics();break
    case 'time':pickTime();break
    case 'setMode':prefs.mode=+val;if(prefs.mode===2&&!prefs.time)prefs.time=30;updatePrefs();break
    case 'setTime':prefs.time=+val;updatePrefs();break
    case 'toggleTopic':
      if($('#custom'))$('#custom').value=''
      if(val==='不限范围')draft=[]
      else if(draft.includes(val))draft=draft.filter(t=>t!==val)
      else draft.push(val)
      markTopics();break
    case 'apply':{
      const topic=$('#custom')?.value.trim()||''
      if(topic&&!/^[\p{L}\p{N} ·-]{1,16}$/u.test(topic)){
        $('#topic-error').textContent='主题请使用汉字、字母或数字。'
        break
      }
      customTopic=topic
      prefs.cats=topic||draft.length===topics.length?[]:draft
      updatePrefs();break
    }
    case 'history':historyPanel();break
    case 'help':help();break
    case 'guess':case 'draw':selectRole(act);break
    case 'level':start(role,+val);break
    case 'again':start(game.role,+val);break
    case 'exit':if(round?.finished||round?.busy||round?.review)home();else pause('exit');break
    case 'hint':case 'pause':pause(act);break
    case 'skip':finish('skip');break
    case 'submit':if(round.free)guessFreely();else finish('answer');break
    case 'confirmGuess':{
      const r=round
      r.q.name=val==='yes'?r.review.guess:'自由画'
      finish('answer','',val==='yes')
      break
    }
    case 'revise':revise();break
    case 'cancelRequest':round?.request?.abort();break
    case 'pen':case 'bold':case 'eraser':
      $('.tools .active').classList.remove('active')
      btn.classList.add('active');round.ink.setTool(act);break
    case 'undo':case 'redo':case 'clear':round.ink[act]();break
    case 'next':if(++game.index>=game.deck.length)summary();else nextRound();break
  }
})
home()
