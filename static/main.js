import {icon as i} from './icons.js'
import {mountMap} from './map.js'
import * as account from './identity.js'

const $=s=>document.querySelector(s)
const main=$('#main'), modal=$('dialog')
const tabs={overview:'Overview',simulator:'Simulator',log:'Event log',policies:'Policies'}
const scenarios={
  burst:['Brute force','Repeated failures on one account'],
  spray:['Password spraying','One source, multiple accounts'],
  travel:['Unusual location','Rapid sign-ins from distant cities']
}
const statuses=['Allowed','Failed','Suspicious','Blocked']
const intervals={1:'Last hour',6:'Last 6 hours',24:'Last 24 hours',0:'All activity'}
const format=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'})
const date=t=>new Date(t*1000).toLocaleDateString('en-GB',{month:'short',day:'numeric'})
const clock=t=>format.format(t*1000)
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
let lab, offset=0, hours=24, scenario='burst', status='All', query='', page=0
let busy=false, stopMap, stopBigMap, noticeTimeout, playback
const tab=()=>Object.hasOwn(tabs,location.hash.slice(1))?location.hash.slice(1):'overview'
const now=()=>Math.floor(Date.now()/1000+offset)
const current=()=>lab.events.filter(e=>!hours||e.time>=now()-hours*3600).reverse()
const activeLocks=()=>Object.entries(lab.locks).filter(([,until])=>until>now())
const badge=s=>`<span class="badge ${s}"><b></b>${s}</span>`
const empty=t=>`<div class="empty">${i('activity',25)}<span>${t}</span></div>`
const action=(key,label,ic='',style='btn')=>`<button type="button" class="${style}" data-action="${key}">${ic?i(ic,16):''}${label}</button>`
const iconBtn=(key,ic,label)=>`<button type="button" class="square" aria-label="${label}" title="${label}" data-action="${key}">${i(ic)}</button>`
const options=(entries,value)=>Object.entries(entries).map(([k,v])=>`<option value="${k}" ${String(value)===k?'selected':''}>${v}</option>`).join('')
const select=(id,labels,value,title,prefix='')=>`<label class="select">${prefix?i(prefix,16):''}<select id="${id}" aria-label="${title}">${options(labels,value)}</select>${i('down',15)}</label>`
function toast(message){
  clearTimeout(noticeTimeout)
  $('#notice').textContent=message
  $('#notice').classList.add('show')
  noticeTimeout=setTimeout(()=>$('#notice').classList.remove('show'),3700)
}
function dialog(title,html,style=''){
  clearInterval(playback)
  stopBigMap?.()
  modal.className=style
  modal.innerHTML=`<div class="dialog-head"><h2 id="dialogTitle">${title}</h2>${iconBtn('close','close','Close')}</div>${html}<p id="error" role="alert"></p>`
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
modal.addEventListener('close',()=>{clearInterval(playback);stopBigMap?.()})
modal.addEventListener('click',e=>{
  if(e.target===modal){
    const b=modal.getBoundingClientRect()
    if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)modal.close()
  }
})
async function request(key='state',body={},after){
  if(busy)return
  busy=true
  document.body.setAttribute('aria-busy','true')
  try{
    const response=await fetch('/api/'+key,{
      method:key==='state'?'GET':'POST',
      headers:{'Content-Type':'application/json','X-Zero-Trace':'lab',...await account.authorization()},
      body:key==='state'?undefined:JSON.stringify(body)
    })
    const json=await response.json()
    if(!response.ok)throw new Error(json.error||'Could not update your lab.')
    lab=json
    offset=lab.now-Date.now()/1000
    if(modal.open)modal.close()
    if(['reset','signin','signout'].includes(key)){page=0;query='';status='All'}
    render()
    after?.()
  }catch(e){
    const message=e.message||'Could not reach the server.'
    if(!lab)main.innerHTML=`<section class="panel content"><h2>Lab unavailable</h2><p>${esc(message)}</p><div class="row">${action('retry','Reconnect','reset')}${account.signedIn()?action('logout','Return to guest lab'):''}</div></section>`
    if(modal.open)$('#error').textContent=message
    else toast(message)
  }finally{
    busy=false
    document.body.removeAttribute('aria-busy')
  }
}

function title(text,controls=''){
  return `<div class="title"><h1>${text}</h1><div class="row">${controls}</div></div>`
}
const reportTools=()=>select('period',intervals,hours,'Time range','clock')+action('export','Export CSV','export')
function metrics(events){
  const cards=[
    ['Login attempts','activity','All','#baf76a'],
    ['Failed logins','key','Failed','#82c4ff'],
    ['Suspicious','alert','Suspicious','#ffbe63'],
    ['Blocked','block','Blocked','#ff776c']
  ]
  return '<section class="metrics">'+cards.map(([label,ic,key,color],index)=>{
    const selected=events.filter(e=>key==='All'||e.status===key)
    const duration=hours?hours*3600:Math.max(600,now()-(events.at(-1)?.time??now()))
    const bins=Array(32).fill(0)
    for(const e of selected) bins[Math.min(31,Math.max(0,31-Math.floor((now()-e.time)*32/duration)))]++
    const max=Math.max(1,...bins)
    const d=bins.map((n,x)=>[x*4,37-n/max*32].join(',')).join(' L')
    return `<button class="panel metric" data-filter="${key}" style="--accent:${color}" title="View ${label.toLowerCase()} in the event log">
      <span class="metric-title">${i(ic,17)}${label}</span>
      <span class="metric-bottom"><strong>${selected.length.toLocaleString()}</strong>
      <svg viewBox="0 0 124 44" preserveAspectRatio="none" aria-hidden="true">
       <defs><linearGradient id="c${index}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".23"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
       <path d="M${d} V44 H0Z" fill="url(#c${index})"/><path d="M${d}" fill="none" stroke="${color}" stroke-linejoin="round" stroke-width="1.65"/>
      </svg></span></button>`
  }).join('')+'</section>'
}
function mapPanel(big=false){
  return `<div class="map-panel ${big?'big':'panel'}">
    ${big?'':`<div class="panel-head"><h2>Threat map</h2><div class="row"><span class="live"><b></b>Simulated</span>${iconBtn('expand','expand','Expand map')}</div></div>`}
    <div class="map"><canvas aria-label="Map of simulated origins. Inspect activity in the event log."></canvas><span class="map-tip" hidden></span>
     <div class="zoom"><button aria-label="Zoom in" data-zoom="1">${i('plus',15)}</button><button aria-label="Zoom out" data-zoom="-1">${i('minus',15)}</button></div>
    </div>
    <div class="legend"><span><b></b>Allowed</span><span><b></b>Failed / suspicious</span><span><b></b>Blocked</span></div>
  </div>`
}
function simulation(){
  return `<section class="panel simulation">
    <div class="panel-head"><h2>Attack simulator</h2>${iconBtn('guide','info','About simulations')}</div>
    <div class="choices" role="group" aria-label="Scenario">
    ${Object.entries(scenarios).map(([key,[name,sub]])=>`<button class="choice" data-scenario="${key}" aria-pressed="${scenario===key}">
      <span class="sym">${i(key,20)}</span><span><strong>${name}</strong><small>${sub}</small></span><span class="radio"></span>
    </button>`).join('')}</div>
    ${action('run','Run simulation','play','btn primary wide')}
  </section>`
}
function filtered(){
  return current().filter(e=>(status==='All'||status===e.status)&&
    [e.user,e.ip,e.city,e.rule,e.status,scenarios[e.scenario]?.[0]||'Login'].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
}
const size=12
function table(full=false){
  const rows=full?filtered():current()
  const pages=Math.max(1,Math.ceil(rows.length/size))
  if(full)page=Math.min(page,pages-1)
  const events=full?rows.slice(page*size,(page+1)*size):rows.slice(0,6)
  if(!events.length)return empty(full?'No events match these filters.':'No events in this time range. Run a simulation to begin.')
  return `<div class="table-box"><table>
    <thead><tr><th>Time</th><th>Account</th><th>Source IP</th><th>Location</th><th>Event</th><th>Status</th><th></th></tr></thead>
    <tbody>${events.map(e=>`<tr data-event="${e.id}">
      <td class="mono" title="${date(e.time)}">${clock(e.time)}${full?`<small>${date(e.time)}</small>`:''}</td>
      <td><button class="account" data-event="${e.id}" aria-label="Inspect ${e.user} at ${clock(e.time)}"><span>${e.user[0].toUpperCase()}</span>${e.user}</button></td>
      <td class="mono">${e.ip}</td><td>${e.city}</td><td>${e.rule}</td>
      <td>${badge(e.status)}</td><td>${i('right',15)}</td></tr>`).join('')}
    </tbody></table></div>
    ${full?`<div class="pager"><span>${rows.length} events · Page ${page+1} of ${pages}</span><div class="row">
    <button class="square" data-action="prev" aria-label="Previous page" ${page===0?'disabled':''}>${i('left')}</button>
    <button class="square" data-action="next" aria-label="Next page" ${page>=pages-1?'disabled':''}>${i('right')}</button></div></div>`:''}`
}
function overview(){
  const events=current()
  return title('Security overview',reportTools())+metrics(events)+
    (activeLocks().length?locks():'')+
    `<div class="split">${mapPanel()}${simulation()}</div>
    <section class="panel ledger"><div class="panel-head"><h2>Recent events</h2><a href="#log" class="link" data-filter="All">View all ${i('arrow',16)}</a></div>${table()}</section>`
}
function ledger(){
  return title('Event log',reportTools())+`<section class="panel ledger">
    <div class="filters"><label class="search">${i('search')}<input id="search" aria-label="Search events" placeholder="Search account, IP, city or event" value="${esc(query)}"></label>
    ${select('status',Object.fromEntries(['All',...statuses].map(s=>[s,s==='All'?'All statuses':s])),status,'Filter status')}
    ${action('clear','Clear filters','','link')}</div><div id="results">${table(true)}</div></section>
    <p class="note">Showing up to 600 recent events in your local time. Select a row to inspect the rule and replay a scenario.</p>`
}
function locks(){
  return `<section class="panel content locks"><div class="panel-head"><h2>Active locks</h2>${i('burst')}</div>
    <div id="locks">${lockItems()}</div></section>`
}
function lockItems(){
  return activeLocks().map(([key,until])=>`<div class="lock"><span>${key}</span><strong class="mono" data-until="${until}">${until-now()}s</strong><button class="link" data-unlock="${key}">Unlock</button></div>`).join('')||'<p>No active locks in this lab.</p>'
}
function simulator(){
  const p=lab.policy, latest=lab.events.filter(e=>e.scenario==='manual').at(-1)
  const attempts=lab.failures['Account / demo']?.filter(([t])=>t>now()-p.window).length||0
  return title('Simulator',action('guide','Lab guide','book'))+`<div class="split lab">
  ${simulation()}
  <section class="panel content practice">
    <div class="panel-head"><h2>Manual login test</h2>${i('key')}</div>
    <p>Choose a login outcome for <strong>demo</strong> in Singapore. Try a valid login during a lockout to see the server reject it.</p>
    <div class="counter"><span>Recent failures</span><strong id="attempts">${attempts} / ${p.limit}</strong></div>
    <div class="row buttons">${action('invalid','Failed login','block')}${action('valid','Valid login','check')}</div>
    <div id="manual-result" aria-live="polite">${latest?badge(latest.status)+'<p>'+latest.why+'</p>':'<p>Waiting for your first test.</p>'}</div>
  </section></div>
  ${locks()}<section class="panel ledger"><div class="panel-head"><h2>Recent events</h2><a class="link" data-filter="All" href="#log">View all ${i('arrow',16)}</a></div>${table()}</section>`
}
function policies(){
  const p=lab.policy
  const field=(id,label,help,entries)=>`<div class="field"><div><strong>${label}</strong><small>${help}</small></div>${select(id,entries,p[id],label)}</div>`
  return title('Policies',action('guide','Lab guide','book'))+`<div class="split settings">
    <section class="panel content">
    <h2>Detection rules</h2><p>Changes affect the demo only. Saving clears running failure counts. Existing locks keep their timers.</p>
    ${field('limit','Failure threshold','Failures per account or distinct accounts per source.',{3:3,4:4,5:5,6:6,7:7,8:8})}
    ${field('window','Observation window','Count only failures within this rolling interval.',{60:'1 minute',300:'5 minutes',600:'10 minutes'})}
    ${field('duration','Lock duration','How long to reject further logins.',{30:'30 seconds',60:'1 minute',120:'2 minutes',300:'5 minutes'})}
    <label class="field"><span><strong>Location change check</strong><small>Flag a new city within ten minutes of sign-in.</small></span><input type="checkbox" id="locations" ${p.locations?'checked':''}></label>
    ${action('save','Save policies','check','btn primary')}</section>
    <div>${locks()}<section class="panel content"><h2>Lab history</h2><p>Clear events, counters and locks, or restore 24 hours of example activity. Your saved rules stay in place.</p>
    <div class="stack">${action('reset','Restore sample data','reset')}${action('erase','Clear history','','btn danger')}</div></section></div></div>`
}
function render(){
  stopMap?.()
  const active=tab()
  $('nav').innerHTML=Object.entries(tabs).map(([key,label])=>`<a href="#${key}" ${active===key?'aria-current="page"':''}>${i(key,17)}${label}</a>`).join('')
  const profileButton=account.enabled()
    ? (lab.provider?`<button class="profile" data-action="identity" aria-label="Your account"><span>${esc(lab.name[0].toUpperCase())}</span>${i('down',14)}</button>`:
       action('identity',account.pending()?'Verify email':'Sign in','','btn access'))
    : lab.guest_only
    ? '<button class="link" data-action="temporary">Guest demo</button>'
    : `<button class="profile" data-action="profile" aria-label="Profile and sign in" title="${lab.name||'Guest session'}"><span>${lab.name?lab.name[0].toUpperCase():i('user',17)}</span>${i('down',14)}</button>`
  $('#tools').innerHTML=`<button data-action="guide" class="help" aria-label="Lab guide">${i('book',17)}<span>Lab guide</span></button>`+profileButton
  main.innerHTML=({overview,simulator,log:ledger,policies})[active]()
  if(lab.guest_only||lab.provider&&!lab.persistent)main.insertAdjacentHTML('beforeend','<p class="note">Temporary lab history. Export your events before leaving. History may reset when the server sleeps or restarts.</p>')
  if(active==='overview')stopMap=mountMap($('.map-panel'),current())
  document.title=tabs[active]+' — ZERO TRACE'
}

function inspect(id){
  const e=lab.events.find(e=>e.id===id)
  if(!e)return
  const pairs=[['Time',date(e.time)+' · '+clock(e.time)],['Account',e.user],['Source',e.city+' · '+e.ip],
               ['Risk',e.risk],['Origin',e.sample?'Sample history':e.run?'Simulation':'Manual test']]
  dialog('Event details',`<div class="detail">${badge(e.status)} <strong>${e.rule}</strong></div>
    <p>${e.why}</p><dl>${pairs.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${e.run?`<button class="btn wide" data-replay="${e.run}">${i('play',15)}Replay scenario</button>`:''}`)
}
function replay(run){
  const events=lab.events.filter(e=>e.run===run)
  if(!events.length)return
  const last=events.at(-1)
  dialog(scenarios[last.scenario][0],`<p>Recorded simulation · ${events.length} events</p>
    <div class="timeline">${events.map((e,k)=>`<div class="step"><span class="mono">0${k+1}</span><div><strong>${e.rule}</strong><small>${e.user} · ${e.city}</small></div>${badge(e.status)}</div>`).join('')}</div>
    <div id="conclusion"><p>${events.find(e=>e.rule.endsWith('locked'))?.why||last.why}</p>
    <div class="row">${action('close','Done','check','btn primary')}<a href="#log" class="btn" data-filter="All">Event log ${i('arrow',16)}</a></div></div>`)
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
  const steps=[...modal.querySelectorAll('.step'),$('#conclusion')]
  steps.slice(1).forEach(el=>el.classList.add('waiting'))
  let pos=1
  playback=setInterval(()=>{
    steps[pos++].classList.remove('waiting')
    if(pos===steps.length)clearInterval(playback)
  },300)
}
function guide(){
  dialog('Lab guide',`<p>ZERO TRACE tests login defenses using fictional accounts, reserved example addresses and simulated cities. Scenarios never contact another service.</p>
    <h3>1 &nbsp; Run a scenario</h3><p>Brute force tests one account. Password spraying tests failures across several accounts from one source. Each ends with a valid demo outcome to check the lock.</p>
    <h3>2 &nbsp; Read the decision</h3><p>Open an event to see the rule. Failed, suspicious, blocked and allowed are separate final decisions. A blocked event includes the attempt that triggers a lock. The map shows the highest priority result for each city, with lines to the demo server in Bengaluru.</p>
    <h3>3 &nbsp; Change one variable</h3><p>In Policies, switch off the location check. Replay the unusual location scenario by running it again and compare the last decision. A changed location can also mean travel or a VPN.</p>
    <h3>4 &nbsp; Test recovery</h3><p>Use the Simulator to trigger a lock, wait for expiry, then try a valid login. Clear or restore sample history in Policies. Export filtered records from Event log.</p>
    ${action('close','Got it','','btn primary wide')}`)
}
let working=false
function showAccount(mode='signin'){
  if(!account.enabled())return
  if(lab.provider){
    dialog('Your account',`<h3 class="email">${esc(lab.name)}</h3><p>Signed in with ${lab.provider==='google.com'?'Google':'email and password'}. ${lab.persistent?'Your lab is saved in Firestore.':'Your login is saved in Firebase. Lab history may reset when the server sleeps.'}</p>${action('logout','Sign out','','btn wide')}`)
    return
  }
  if(account.pending()){
    dialog('Verify your email',`<p>Open the verification link in your email, then return here to continue. Check your spam folder if needed.</p>
      <div class="stack">${action('verified','I verified my email','check','btn primary wide')}${action('resend','Resend verification email')}${action('logout','Use another account','','link center')}</div>`)
    return
  }
  const register=mode==='register',reset=mode==='reset'
  const google=`<button class="btn wide google" data-action="google"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.75h3.56c2.09-1.92 3.28-4.74 3.28-8.08Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.67l-3.56-2.75c-.98.66-2.23 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9Z"/><path fill="#EA4335" d="M12 5.36c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.55 10.55 0 0 0 12 1a11 11 0 0 0-9.82 6.05l3.66 2.84C6.71 7.29 9.14 5.36 12 5.36Z"/></svg>Continue with Google</button>`
  dialog(reset?'Reset password':register?'Create an account':'Sign in to ZERO TRACE',`
    <p>${reset?'Enter the email you use to sign in.':account.configured()?'Open your private cloud lab. Guest activity stays separate.':'Open your own lab. Your Firebase account persists, but demo history is temporary.'}</p>
    ${reset?'':google+'<div class="or">or use email</div>'}
    <form id="firebase-form" data-mode="${mode}" method="post">
      <label>Email<input type="email" name="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"></label>
      ${reset?'':`<label>Password<input type="password" name="password" required minlength="${register?12:1}" maxlength="128" placeholder="${register?'At least 12 characters':'Enter your password'}" autocomplete="${register?'new-password':'current-password'}"></label>`}
      ${register||reset?'':action('forgot','Forgot password?','','link forgot')}
      <button class="btn primary wide">${reset?'Send reset link':register?'Create account':'Sign in'}</button>
    </form>
    ${action(register||reset?'identity':'join',register||reset?'Back to sign in':'Create an account','','link center')}
    <p id="account-message" role="status"></p>`)
}
async function identify(mode,fields){
  if(working||busy)return
  working=true
  const message=$('#account-message')
  if(message)message.textContent='Please wait…'
  if($('#error'))$('#error').textContent=''
  try{
    await account.authenticate(mode,fields)
    if(mode==='reset'||mode==='resend'){
      if(mode==='resend')showAccount()
      const el=$('#account-message')||$('#error')
      if(el)el.textContent=mode==='reset'?'If this email has an account, check your inbox for a reset link.':'Verification email sent.'
      return
    }
    if(account.pending()){showAccount();return}
    // Drop the previous identity's data, including open dialogs and filters.
    modal.close()
    lab=null
    page=0;query='';status='All';hours=24
    stopMap?.()
    main.innerHTML='<p>Opening your lab…</p>'
    $('#tools').innerHTML=''
    await request('state',{},()=>toast(mode==='logout'?'Signed out.':'Signed in.'))
  }catch(e){
    if(message)message.textContent=''
    if(account.pending()&&mode==='register')showAccount()
    if(modal.open)$('#error').textContent=account.friendly(e)
    else toast(account.friendly(e))
  }finally{working=false}
}
function profile(register=false){
  if(lab.name){
    dialog('Your profile',`<h3>${lab.name}</h3><p>Your lab is saved on this server. Sign out to start a new guest session.</p>${action('signout','Sign out','','btn wide')}`)
    return
  }
  dialog(register?'Save your lab':'Sign in',`<p>${register?'Create a profile to keep this guest lab. Use a unique password and a nickname. There is no password recovery.':'You are using a guest lab. Signing in opens your saved lab and replaces this guest session.'}</p>
    <form id="auth" data-mode="${register?'register':'signin'}">
      <label>Username<input required name="name" pattern="[A-Za-z0-9_]{3,24}" minlength="3" maxlength="24" placeholder="Letters, digits or underscores" autocomplete="username"></label>
      <label>Password<input required name="password" type="password" minlength="12" maxlength="128" placeholder="At least 12 characters" autocomplete="${register?'new':'current'}-password"></label>
      <button class="btn primary wide">${register?'Create profile':'Sign in'}</button></form>
      ${action(register?'profile':'register',register?'Already registered? Sign in':'Create a profile','','link center')}`)
}
function csv(){
  const rows=tab()==='log'?filtered():current()
  if(!rows.length){toast('No matching events to export.');return}
  const columns=['time','user','ip','city','scenario','status','risk','rule','why','sample','run','id']
  const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"'
  const lines=rows.map(e=>columns.map(k=>quote(k==='time'?new Date(e.time*1000).toISOString():e[k])).join(','))
  const url=URL.createObjectURL(new Blob(['\uFEFF'+[columns.join(','),...lines].join('\r\n')],{type:'text/csv;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url
  link.download='zero-trace-'+new Date().toISOString().slice(0,10)+'.csv'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),5000)
}
const confirmReset=seed=>dialog(seed?'Restore sample data?':'Clear history?',`<p>This permanently removes your lab’s current activity and locks. ${seed?'A fresh set of example events will appear.':''} Your policies stay the same.</p><div class="row">${action('close','Cancel')}${action(seed?'doReset':'doErase',seed?'Restore':'Clear','','btn danger')}</div>`)
const refreshTable=()=>$('#results').innerHTML=table(true)
const actions={
  identity:()=>showAccount(),join:()=>showAccount('register'),forgot:()=>showAccount('reset'),
  google:()=>identify('google'),logout:()=>identify('logout'),verified:()=>identify('check'),resend:()=>identify('resend'),
  temporary:()=>dialog('Temporary guest session','<p>This hosted demo uses temporary storage. History and policies can reset when the server sleeps or restarts. Export a CSV to keep your results. The local edition supports saved profiles.</p>'),
  retry:()=>boot(), close:()=>modal.close(),guide,export:csv,
  profile:()=>profile(),register:()=>profile(true),signout:()=>request('signout'),
  run:()=>request('run',{scenario},()=>replay(lab.events.at(-1).run)),
  invalid:()=>request('manual',{valid:false}),valid:()=>request('manual',{valid:true}),
  reset:()=>confirmReset(true),erase:()=>confirmReset(false),
  doReset:()=>request('reset',{seed:true},()=>toast('Sample data restored.')),
  doErase:()=>request('reset',{seed:false},()=>toast('History cleared.')),
  prev:()=>{page--;refreshTable()},next:()=>{page++;refreshTable()},
  clear:()=>{page=0;hours=0;query='';status='All';render()},
  expand:()=>{
    dialog('Threat map',mapPanel(true),'expanded')
    stopBigMap=mountMap(modal.querySelector('.map-panel'),current())
  },
  save:()=>request('policy',{policy:{
    limit:+$('#limit').value,window:+$('#window').value,duration:+$('#duration').value,
    locations:$('#locations').checked
  }},()=>toast('Policies saved.'))
}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action],[data-scenario],[data-event],[data-replay],[data-unlock],[data-filter]')
  if(!el)return
  const d=el.dataset
  if(d.action)actions[d.action]()
  if(d.event)inspect(d.event)
  if(d.replay)replay(d.replay)
  if(d.scenario){
    scenario=d.scenario
    document.querySelectorAll('.choice').forEach(b=>b.setAttribute('aria-pressed',b===el))
  }
  if(d.filter){
    if(modal.open)modal.close()
    status=d.filter;query='';page=0
    if(tab()==='log')render()
    else location.hash='log'
  }
  if(d.unlock)request('unlock',{key:d.unlock},()=>toast('Lock removed.'))
})
document.addEventListener('submit',e=>{
  if(e.target.id==='firebase-form'){
    e.preventDefault()
    identify(e.target.dataset.mode,Object.fromEntries(new FormData(e.target)))
    return
  }
  if(e.target.id!=='auth')return
  e.preventDefault()
  request(e.target.dataset.mode,Object.fromEntries(new FormData(e.target)),()=>toast('Your profile is open.'))
})
document.addEventListener('input',e=>{
  if(e.target.id==='search'){page=0;query=e.target.value;refreshTable()}
})
document.addEventListener('change',e=>{
  if(e.target.id==='period'){hours=+e.target.value;page=0;render()}
  if(e.target.id==='status'){status=e.target.value;page=0;refreshTable()}
})
window.addEventListener('hashchange',()=>{
  if(modal.open)modal.close()
  page=0
  if(lab)render()
  window.scrollTo(0,0)
})
setInterval(()=>{
  if(!lab)return
  const timers=document.querySelectorAll('[data-until]')
  timers.forEach(t=>t.textContent=Math.max(0,+t.dataset.until-now())+'s')
  if($('#locks')&&timers.length!==activeLocks().length){
    if(tab()==='overview'&&!activeLocks().length) $('.locks').remove()
    else $('#locks').innerHTML=lockItems()
  }
  if($('#attempts')){
    const count=lab.failures['Account / demo']?.filter(([t])=>t>now()-lab.policy.window).length||0
    $('#attempts').textContent=count+' / '+lab.policy.limit
  }
},1000)
async function boot(){
  try{await account.prepare()}
  catch{
    main.innerHTML=`<section class="panel content"><h2>Could not load sign-in</h2><p>Check your internet connection and try again.</p>${action('retry','Retry','reset')}</section>`
    return
  }
  await request()
}
boot()
