import {dailyKey, dailyPuzzle, judge, puzzles, tiers} from './engine.js';
import {depths} from './puzzle-data.js';

const $ = selector => document.querySelector(selector);
const game = $('#game'), panel = $('#panel'), body = $('#panelBody');
const prefix = 'fathom.v1.';
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(prefix + key)) ?? fallback; }
  catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(prefix + key, JSON.stringify(value)); } catch {}
}
const escape = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const byId = new Map(puzzles.map(p => [p.id, p]));
const packs = {
  'Around the world': ['Geography'],
  'Science expedition': ['Space','Chemistry','Anatomy','Measurement','Astronomy'],
  'Arts & play': ['Tabletop','Sport','Athletics','Music','Theatre','Mythology','Language']
};
const mine = '<svg aria-hidden="true" viewBox="0 0 20 20" shape-rendering="crispEdges"><path fill="#6d7f86" d="M9 0h2v3H9zM9 17h2v3H9zM0 9h3v2H0zM17 9h3v2h-3zM3 3h2v2H3zm12 0h2v2h-2zM3 15h2v2H3zm12 0h2v2h-2z"/><path fill="#2a3f4a" d="M7 3h6v1h2v2h1v2h1v4h-1v2h-1v2h-2v1H7v-1H5v-2H4v-2H3V8h1V6h1V4h2z"/><path fill="#4c6672" d="M7 5h4v1h2v1H8v1H6v2H5V7h1V6h1z"/><path fill="#ff6b57" class="fuse" d="M9 1h2v2H9z"/><path fill="#9fb3b9" d="M7 6h2v1H7z"/></svg>';
const settings = read('settings',{sound:false,still:false});
document.body.classList.toggle('still',settings.still);
let audio;
function tone(freq,end,dur,{type='sine',gain=.06,delay=0}={}){
  const t=audio.currentTime+delay, osc=audio.createOscillator(), vol=audio.createGain();
  osc.type=type;osc.frequency.setValueAtTime(freq,t);osc.frequency.exponentialRampToValueAtTime(end,t+dur);
  vol.gain.setValueAtTime(.0001,t);vol.gain.exponentialRampToValueAtTime(gain,t+.015);vol.gain.exponentialRampToValueAtTime(.0001,t+dur);
  osc.connect(vol).connect(audio.destination);osc.start(t);osc.stop(t+dur+.02);
}
function sfx(kind,level=0){
  if(!settings.sound)return;
  try{
    audio ??= new AudioContext();audio.resume().catch(()=>{});
    if(kind==='submit')tone(300,620,.09,{gain:.04});
    else if(kind==='reject'){tone(220,130,.16,{type:'square',gain:.025});tone(180,110,.18,{type:'square',gain:.02,delay:.08});}
    else if(kind==='miss')tone(260,90,.4,{type:'triangle',gain:.05});
    else if(kind==='hit'){
      const notes=[392,440,523,587,659,784,988].slice(0,2+level);
      notes.forEach((f,i)=>tone(f,f*1.01,.22,{type:'triangle',gain:.05,delay:i*.07}));
      if(level>=5)tone(70,45,1.1,{gain:.12,delay:.1});
    }
    else if(kind==='descend')tone(520,140,.35,{gain:.03});
  }catch{}
}
let run=null, timer, archivePage=0;
const total = r => r.results.reduce((sum,row)=>sum+row.depth,0);
const number = key => Math.max(1,Math.floor((Date.parse(key)-Date.UTC(2026,6,17))/86400000)+1);
const zoneOf=m=>m>=6000?'Hadal zone':m>=4000?'Abyssal zone':m>=1000?'Midnight zone':m>=200?'Twilight zone':m?'Sunlight zone':'Surface';
const RULER_MAX=7200, PX_PER_M=.118;
const landmarks=[
  {m:0,label:'Surface'},{m:40,label:'Recreational dive limit'},{m:200,label:'Twilight zone'},{m:332,label:'Deepest scuba dive'},{m:900,label:'Giant squid'},
  {m:1000,label:'Midnight zone'},{m:3800,label:'RMS Titanic'},{m:4000,label:'Abyssal zone'},{m:6000,label:'Hadal zone'},{m:7000,label:'700-point dive'}
];
let shown=0, rolling, rulerBuilt;
const calm=()=>settings.still||matchMedia('(prefers-reduced-motion: reduce)').matches;
function landmarkAt(m){return landmarks.find(l=>l.m===m);}
function buildDepthScale(){
  if(rulerBuilt)return;
  const strip=$('#depth-scale-strip');if(!strip)return;
  let html='';
  for(let m=0;m<=RULER_MAX;m+=50){
    const major=m%100===0, mark=landmarkAt(m);
    html+='<div class="depth-tick'+(major?' major':'')+'" style="top:'+(m*PX_PER_M)+'px">';
    if(major)html+='<span class="depth-tick__m">'+m+'</span>';
    if(mark)html+='<span class="depth-tick__landmark">'+escape(mark.label)+'</span>';
    html+='</div>';
  }
  strip.innerHTML=html;strip.style.height=(RULER_MAX*PX_PER_M+40)+'px';rulerBuilt=true;
}
function layoutDepthScale(){
  const scale=$('#depth-scale');if(!scale?.offsetParent)return;
  scale.style.setProperty('--cursor',Math.round(scale.clientHeight*.3)+'px');
}
function paintDepthScale(m){
  const scale=$('#depth-scale'), strip=$('#depth-scale-strip');
  if(!scale||!strip)return;
  const cursor=parseFloat(getComputedStyle(scale).getPropertyValue('--cursor'))||72;
  strip.style.transform='translate3d(0,'+(cursor-m*PX_PER_M)+'px,0)';
  document.documentElement.style.setProperty('--depth-m',String(Math.round(m)));
  document.dispatchEvent(new Event('fathom-depth'));
}
function paintDepth(m){
  $('#depth').textContent=String(Math.round(m)).padStart(4,'0')+' m';
  $('#score').textContent=Math.round(m/10)+' pts';
  $('#zone').textContent=zoneOf(m);
  document.documentElement.style.setProperty('--dark',Math.min(1,m/5600).toFixed(3));
  paintDepthScale(m);
}
function telemetry(m=0,animate=false) {
  cancelAnimationFrame(rolling);
  $('.telemetry').classList.remove('rolling');
  const from=shown;shown=m;
  if(!animate||calm()||from===m){paintDepth(m);return;}
  const began=performance.now(), span=Math.min(1600,500+Math.abs(m-from));
  $('.telemetry').classList.add('rolling');
  const step=now=>{
    const k=Math.min(1,(now-began)/span), eased=1-Math.pow(1-k,3);
    paintDepth(from+(m-from)*eased);
    if(k<1)rolling=requestAnimationFrame(step);
    else{$('.telemetry').classList.remove('rolling');if(zoneOf(from)!==zoneOf(m))banner(zoneOf(m));}
  };
  rolling=requestAnimationFrame(step);
}
function banner(text){
  const el=document.createElement('div');el.className='zone-banner';el.setAttribute('aria-hidden','true');
  el.innerHTML='<span>entering</span>'+escape(text);document.body.append(el);
  setTimeout(()=>el.remove(),2600);
}
function bubbles(origin,count=10){
  if(calm()||!origin)return;
  const box=origin.getBoundingClientRect();
  for(let i=0;i<count;i++){
    const b=document.createElement('i');b.className='bubble';
    const size=3+Math.round(Math.random()*5);
    b.style.cssText='left:'+(box.left+Math.random()*box.width)+'px;top:'+(box.top+box.height*.4)+'px;width:'+size+'px;height:'+size+'px;--drift:'+(Math.random()*30-15)+'px;animation-delay:'+(Math.random()*.15)+'s';
    document.body.append(b);setTimeout(()=>b.remove(),1400);
  }
}
function openPanel(title,html) {
  body.innerHTML='<h3 id="panelTitle">'+escape(title)+'</h3>'+html;
  if(!panel.open)panel.showModal();
}
function home() {
  clearInterval(timer);run=null;busy=false;document.body.classList.remove('playing','logged');
  $('#track').innerHTML='';$('#track').setAttribute('aria-label','Prompt progress');
  telemetry(0);
  const key=dailyKey(), saved=read('daily.'+key,null);
  const label=saved?.stage==='done'?'Dive results':saved?'Resume descent':'Begin descent';
  game.innerHTML='<a class="party" href="party.html">'+mine+'<span><small>Multiplayer</small><strong>Depth Charge</strong></span><em>↗</em></a>'+
    '<button class="launch" data-action="daily"><span>▼</span> '+label+' <span>▼</span></button>'+
    '<nav class="modes" aria-label="Dive modes"><span class="label">Dive #'+number(key)+'</span><button data-action="archive">Archive ↺</button><button data-action="themes">Themed packs</button><button data-action="unlimited">Unlimited ∞</button></nav>';
}
function save() {
  write(run.slot,run);
}
function start(mode,key,deck,name) {
  if(panel.open)panel.close();
  const slot=mode==='daily'?'daily.'+key:'practice.'+mode+'.'+name;
  const old=read(slot,null);
  run=old && old.ids?.length===7 && old.ids.every(id=>byId.has(id)) && (mode==='daily'||old.stage!=='done') ? old :
    {slot,mode,key,name,ids:deck.map(p=>p.id),results:[],stage:'question',deadline:Date.now()+25000,id:crypto.randomUUID?.()??String(Math.random())};
  busy=false;save();document.body.classList.add('playing');buildDepthScale();layoutDepthScale();renderDive();
  if(matchMedia('(max-width:650px)').matches)window.scrollTo(0,0);
}
function choice(action,label,value,small='') {
  return '<button class="choice" data-action="'+action+'" data-value="'+escape(value)+'">'+escape(label)+(small?'<small>'+escape(small)+'</small>':'')+'</button>';
}
function shuffle(list) {
  const copy=[...list];
  for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}
  return copy.slice(0,7);
}
function archive() {
  const today=Date.parse(dailyKey()), dates=[];
  for(let i=1;i<=7;i++){
    const key=dailyKey(today-(archivePage*7+i)*86400000);
    if(number(key)===1 && Date.parse(key)<Date.UTC(2026,6,17))break;
    const old=read('daily.'+key,null);
    dates.push(choice('date','Dive #'+number(key),key,key+(old?.stage==='done'?' · Completed':'')));
  }
  openPanel('Dive archive',dates.join('')+'<div class="actions">'+(archivePage?'<button class="secondary" data-action="newer">← Newer</button>':'')+(dates.length===7?'<button class="secondary" data-action="older">Older →</button>':'')+'</div>');
}
let busy=false;
const blurbs={Shallows:'Everyone\'s splashing about up here.','Too Clever':'Technically correct. The best kind of correct.',Reef:'A solid answer with some colour to it.',Twilight:'Light is fading. Nicely done.',Midnight:'Almost nobody comes down this far.',Abyssal:'You touched the sea floor. Legendary.'};
function settleRound(verdict,guess,reason){
  if(run?.stage!=='question')return;
  clearInterval(timer);busy=false;
  run.results.push({valid:verdict.valid,answer:verdict.answer,tier:verdict.tier,depth:verdict.depth,quip:verdict.quip||'',guess,reason:reason||verdict.reason||''});
  delete run.draft;run.stage='feedback';save();
  sfx(verdict.valid?'hit':'miss',Math.max(0,tiers.indexOf(verdict.tier)-1));
  renderDive(true);
}
async function judgeRemote(puzzle,guess){
  try{
    const r=await fetch('api/judge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({puzzleId:puzzle.id,guess,runId:run.id}),signal:AbortSignal.timeout(15000)});
    if(r.ok)return await r.json();
  }catch{}
  // Static hosting (GitHub Pages): same matcher, plus Wikidata lookups straight from the browser.
  const local=judge(puzzle,guess);
  if(local.valid||!puzzle.openCategory)return local;
  try{
    const {verifyOpenCategory}=await import('./open-category.js');
    const open=await verifyOpenCategory(puzzle,guess);
    if(open.valid){const tier=open.tier||'Reef';return {valid:true,answer:open.answer,tier,depth:depths[tiers.indexOf(tier)],source:'wikidata'};}
    if(open.unavailable)return {...local,reason:'Public records are out of reach right now, so only guidebook answers count.'};
    if(open.reason)return {...local,reason:open.reason};
  }catch{}
  return local;
}
async function submitGuess(guess,final=false){
  if(run?.stage!=='question'||busy)return;
  const puzzle=byId.get(run.ids[run.results.length]), form=game.querySelector('form');
  const submittingRun=run;
  busy=true;
  form.classList.add('busy');
  $('#guess').readOnly=true;
  form.querySelector('button').disabled=true;
  $('.message').textContent='Checking your answer…';
  bubbles(form);sfx('submit');
  const verdict=await judgeRemote(puzzle,guess);
  if(run!==submittingRun||run.stage!=='question')return;
  busy=false;form?.classList.remove('busy');
  const expired=Date.now()>=run.deadline;
  if(verdict.valid||final||expired)return settleRound(verdict,guess,verdict.valid?'':expired?'Time expired':'');
  // Wrong answers bounce back so the player can try again while time remains.
  const input=$('#guess'), msg=$('.message');
  input.readOnly=false;
  form.querySelector('button').disabled=false;
  sfx('reject');
  if(msg)msg.textContent=(verdict.reason?verdict.reason+' ':'“'+guess+'” sank without a trace. ')+'Try again.';
  if(input){input.focus({preventScroll:true});input.select();form.classList.remove('shake');void form.offsetWidth;form.classList.add('shake');}
}
function tick() {
  if(run?.stage!=='question')return;
  const ms=Math.max(0,run.deadline-Date.now());
  const time=$('#time'),bar=$('#bar');
  if(time){time.textContent=Math.ceil(ms/1000)+'s';bar.value=ms;bar.classList.toggle('low',ms<6000);}
  if(ms)return;
  if(busy)return;
  const typed=$('#guess')?.value.trim();
  if(typed)submitGuess(typed,true);else settleRound({valid:false,answer:'',tier:tiers[0],depth:0},'','Time expired');
}
function record() {
  write('history.'+run.id,{id:run.id,date:dailyKey(),depth:total(run),mode:run.mode});
}
function history() {
  try {return Object.keys(localStorage).filter(k=>k.startsWith(prefix+'history.')).map(k=>read(k.slice(prefix.length),null)).filter(Boolean);}
  catch{return [];}
}
function resultRow(row,index) {
  const puzzle=byId.get(run.ids[index]);
  const groups=tiers.slice(1).map(tier=>{
    const answers=puzzle.answers.filter(a=>a.tier===tier).map(a=>escape(a.answer));
    return answers.length?'<li><strong>'+escape(tier)+'</strong> '+answers.join(', ')+'</li>':'';
  }).join('');
  return '<details class="log-entry"><summary><span>'+String(index+1).padStart(2,'0')+' · '+escape(row.answer||row.guess||row.reason)+'</span><strong>'+row.depth+' m</strong></summary><h4>'+escape(puzzle.title)+'</h4><p>Guidebook answers by estimated rarity</p><ul>'+groups+'</ul></details>';
}
function renderDive(fresh=false) {
  clearInterval(timer);telemetry(total(run),fresh);
  const n=run.results.length, feedback=run.stage==='feedback';
  const roundIndex=feedback?n-1:n;
  $('#track').innerHTML=run.ids.map((_,i)=>'<i class="'+(i<n?(run.results[i].valid?'hit':'miss'):i===roundIndex?'current':'')+'"></i>').join('');
  $('#track').setAttribute('aria-label',n+' of '+run.ids.length+' prompts answered');
  document.body.classList.toggle('logged',run.stage==='done');
  if(run.stage==='done'){
    record();
    game.innerHTML='<section class="result"><span class="label">'+escape(run.name)+' · Dive complete</span><h3>'+total(run).toLocaleString()+' m below the surface</h3><p>'+total(run)/10+' / 700 points</p>'+run.results.map(resultRow).join('')+
      '<div class="actions"><button class="primary" data-action="share">Share dive</button><button class="secondary" data-action="unlimited">Dive again ∞</button><button class="secondary" data-action="home">Surface ↑</button></div><p class="message" role="status"></p></section>';
    game.querySelector('button').focus({preventScroll:true});return;
  }
  const puzzle=byId.get(run.ids[feedback?n-1:n]);
  let content;
  if(feedback){
    const r=run.results[n-1];
    const level=tiers.indexOf(r.tier);
    content='<div role="status" class="reveal'+(fresh?' fresh':'')+' tier-'+level+'"><span class="label stamp">'+escape(r.valid?r.tier:'Miss')+'</span><h3>'+escape(r.answer||r.reason||'Uncharted answer')+'</h3><p class="gain">'+(r.valid?'<b>+'+r.depth+' m</b> ':'')+escape(r.valid?(r.quip||blurbs[r.tier]||''):r.guess?'“'+r.guess+'” never made it onto the reef.'+(r.reason?' '+r.reason:''):r.reason==='Skipped'?'You passed on this prompt.':'The clock beat you to it.')+'</p>'+(r.valid&&fresh?'<i class="sonar" aria-hidden="true"></i>':'')+'</div><button class="primary" data-action="next">'+(n===7?'View dive results':'Next prompt ↓')+'</button>';
  }else{
    content='<progress id="bar" class="timer" max="25000" value="25000" aria-label="Time remaining"></progress><span class="label">'+escape(puzzle.theme)+'</span><h3 id="prompt">'+escape(puzzle.title)+'</h3><form><input type="text" id="guess" enterkeyhint="go" value="'+escape(run.draft||'')+'" aria-labelledby="prompt" maxlength="128" autocomplete="off" placeholder="Type an answer…" required><button>Submit ↓</button></form><p class="message" role="status" aria-live="polite"></p><button class="link" data-action="skip">Skip prompt →</button>';
  }
  game.innerHTML='<section class="round'+(fresh&&!feedback?' sink-in':'')+'"><div class="round-head"><span>'+escape(run.name)+' · '+(feedback?n:n+1)+'/7</span><span id="time"></span></div>'+content+'</section>';
  if(feedback){game.querySelector('.primary').focus({preventScroll:true});return;}
  $('#guess').focus({preventScroll:true});timer=setInterval(tick,125);tick();
}
async function share() {
  const blocks=['⬜','🟦','🟦','🟩','🟨','🟧','🟪'];
  const summary='Fathom · '+run.name+'\n'+total(run).toLocaleString()+' m · '+total(run)/10+' / 700 pts\n'+run.results.map(r=>blocks[tiers.indexOf(r.tier)]||'⬜').join('');
  try{await navigator.clipboard.writeText(summary);$('.message').textContent='Dive summary copied.';}
  catch{openPanel('Share your dive','<pre>'+escape(summary)+'</pre><p>Select and copy your dive summary.</p>');}
}
function action(name,value) {
  const key=dailyKey();
  switch(name){
    case 'home': if(panel.open)panel.close();home();break;
    case 'daily':case 'date': {const date=value||key;start('daily',date,dailyPuzzle(date),'Dive #'+number(date));break;}
    case 'unlimited':start('unlimited',key,shuffle(puzzles),'Unlimited');break;
    case 'archive':archivePage=0;archive();break;
    case 'older':archivePage++;archive();break;
    case 'newer':archivePage--;archive();break;
    case 'themes':openPanel('Themed packs',Object.keys(packs).map(pack=>choice('pack',pack,pack,packs[pack].slice(0,3).join(' · '))).join(''));break;
    case 'pack':start('theme',key,shuffle(puzzles.filter(p=>packs[value].includes(p.theme))),value);break;
    case 'next':if(run?.stage==='feedback'){run.stage=run.results.length===7?'done':'question';run.deadline=Date.now()+25000;save();sfx('descend');renderDive(true);}break;
    case 'skip':if(!busy)settleRound({valid:false,answer:'',tier:tiers[0],depth:0},'','Skipped');break;
    case 'share':share();break;
  }
}
document.addEventListener('click',e=>{const btn=e.target.closest('[data-action]');if(btn)action(btn.dataset.action,btn.dataset.value);});
game.addEventListener('input',e=>{
  if(e.target.id==='guess'&&run?.stage==='question'){
    run.draft=e.target.value;save();
  }
});
game.addEventListener('submit',e=>{e.preventDefault();const guess=$('#guess').value.trim();if(guess)submitGuess(guess);});
$('#how').onclick=()=>openPanel('How to play','<ol><li>You get seven prompts per dive and 25 seconds for each answer.</li><li>Type any answer that fits and press Enter. Wrong guesses bounce back, so keep trying until the clock runs out.</li><li>Each point takes you 10 metres deeper. Rarer answers earn up to 100 points per prompt. Rarity starts with guidebook estimates and adjusts as players answer.</li><li>Finish all seven to log your depth and share a spoiler-free result.</li></ol><p>Everyone gets the same daily dive. A new one surfaces at midnight UTC.</p>');
$('#stats').onclick=()=>{const rows=history();openPanel('Dive statistics', [['Completed dives',rows.length],['Deepest dive',Math.max(0,...rows.map(r=>r.depth))+' m'],['Total depth',rows.reduce((s,r)=>s+r.depth,0).toLocaleString()+' m']].map(([k,v])=>'<div class="answer-row"><span>'+k+'</span><strong>'+v+'</strong></div>').join(''));};
const soundButton=$('#sound');
function setSound(enabled){
  settings.sound=enabled;
  soundButton.setAttribute('aria-pressed',String(enabled));
  soundButton.title=enabled?'Mute dive sounds':'Enable dive sounds';
  write('settings',settings);
}
soundButton.setAttribute('aria-pressed',String(settings.sound));
soundButton.onclick=()=>{setSound(!settings.sound);sfx('submit');};
$('#settings').onclick=()=>openPanel('Settings',['sound','still'].map((k,i)=>'<label class="setting">'+['Dive sounds','Reduce motion'][i]+'<input type="checkbox" data-setting="'+k+'" '+(settings[k]?'checked':'')+'></label>').join(''));
panel.onchange=e=>{const k=e.target.dataset.setting;if(!k)return;settings[k]=e.target.checked;write('settings',settings);document.body.classList.toggle('still',settings.still);if(k==='sound'){setSound(settings.sound);sfx('hit',2);}};
$('#menu').onclick=()=>openPanel('Dive menu',choice('home','Surface','')+choice('daily','Today’s sounding','')+choice('archive','Archive','')+choice('themes','Themed packs','')+choice('unlimited','Unlimited','')+'<a class="choice" href="party.html">Depth Charge ↗</a>');
$('.close').onclick=()=>panel.close();
panel.addEventListener('click',e=>{if(e.target===panel && !body.contains(e.target)){const r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)panel.close();}});
window.addEventListener('pageshow',()=>{if(!run)home();else{buildDepthScale();layoutDepthScale();paintDepthScale(shown);tick();}});
window.addEventListener('resize',layoutDepthScale);
new ResizeObserver(layoutDepthScale).observe(document.body);
home();

// Ambient sea life behind the console: light rays, rising bubbles, a few fish.
(()=>{
  const sea=document.createElement('div');sea.className='ambient';sea.setAttribute('aria-hidden','true');
  const fishArt=c=>'<svg viewBox="0 0 12 7" shape-rendering="crispEdges"><path fill="'+c[0]+'" d="M2 1h6v1h2v1h2v1h-2v1H8v1H2V5H0V2h2z"/><path fill="'+c[1]+'" d="M3 4h5v1H3z"/><path fill="#0b2136" d="M8 2h1v1H8z"/></svg>';
  let html='<i class="ray" style="left:12%"></i><i class="ray"></i><i class="ray"></i>';
  const school=[['#4fb3a9','#9ee6cf'],['#e98a5d','#ffd0a0'],['#6b8fd6','#b9d0ff'],['#3f8f9e','#8ccfd6'],['#c26b8a','#f2b3c7']];
  school.forEach((c,i)=>{html+='<span class="swimmer'+(i%2?' back':'')+'" style="top:'+(12+i*17)+'%;width:'+(18+i%3*8)+'px;animation-duration:'+(28+i*9)+'s;animation-delay:-'+(i*7)+'s;opacity:'+(.35+.12*(i%3))+'">'+fishArt(c)+'</span>';});
  for(let i=0;i<14;i++)html+='<i class="rise" style="left:'+(4+Math.random()*92)+'%;animation-duration:'+(9+Math.random()*12)+'s;animation-delay:-'+(Math.random()*20)+'s;--sway:'+(Math.random()*40-20)+'px"></i>';
  sea.innerHTML=html;$('main').prepend(sea);
})();
