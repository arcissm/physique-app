"use strict";
const $=s=>document.querySelector(s);
const reader=true, demo=false, saving=false;
let sample=false;
let days, dates=[], today, day, current, key, timer, siteChoice=null;
let page='Today', metric='weight', span=28, request=0, updated='';
// Use only the Pages account serving this build. No caller-supplied host or path.
const owner=/^([a-z0-9-]+)\.github\.io$/i.exec(window.location?.hostname||'')?.[1];
const validToken=s=>/^github_pat_[A-Za-z0-9_]+$/.test(s);
async function protect(token,archiveKey){
 const vault=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const payload=await crypto.subtle.encrypt({name:'AES-GCM',iv},vault,new TextEncoder().encode(token));
 return {mode:'github',vault,iv,payload,archiveKey};
}
async function privateReport(access){
 if(!owner||access.vault.extractable!==false)throw Error();
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:access.iv},access.vault,access.payload);
 const token=new TextDecoder().decode(raw);
 if(!validToken(token))throw Error();
 const url='https://api.github.com/repos/'+owner+'/physique-data/contents/dashboard/current.json?ref=main';
 const response=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
  headers:{Accept:'application/vnd.github.raw+json',Authorization:'Bearer '+token}});
 if(!response.ok)throw Error();
 return response.json();
}
async function archiveReport(candidate){
 const result=await fetch('./journal.bin',{cache:'no-store',credentials:'omit',redirect:'error'});
 if(!result.ok)throw Error();
 const blob=new Uint8Array(await result.arrayBuffer());
 const version=blob.slice(0,9);
 if(new TextDecoder().decode(version)!=='PHYSIQUE1')throw Error();
 const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:blob.slice(9,21),additionalData:version},candidate,blob.slice(21));
 return JSON.parse(new TextDecoder().decode(decoded));
}
function connectionStatus(){
 if(sample)return 'Sample data · Fictional records';
 const live=key?.mode==='github';
 const setup=owner&&!live?btn('connect','Connect GitHub','Connect GitHub','link'):'';
 return (live?'Private main · ':'Frozen archive · ')+esc(updated)+' '+setup;
}
function accessHelp(){
 if(!owner)return '';
 const url='https://github.com/settings/personal-access-tokens/new?name=Physique%20Reader&target_name='+owner+'&contents=read';
 return `<details><summary>GitHub token help</summary>
 <p><a href="${url}" target="_blank" rel="noopener noreferrer" style="color:var(--accent)">Create a fine-grained token</a> for only <b>physique-data</b>. Give Contents read-only access. The token can read all files in that repository, including photos. Physique requests only the dashboard report.</p>
 <p>Use the token here only. Keep it out of chat. Your Physique key is checked locally against the encrypted archive.</p></details>`;
}

let remembered=false;
const peers=typeof BroadcastChannel==='function'?new BroadcastChannel('physique-lock'):null;
if(peers)peers.onmessage=e=>{if(e.data==='forget'){remembered=false;lock()}};
function deviceKey(action,value,id=request){
 return new Promise((resolve,reject)=>{
  const opening=indexedDB.open('physique-device',1);
  opening.onupgradeneeded=()=>opening.result.createObjectStore('keys');
  opening.onerror=()=>reject(opening.error);
  opening.onsuccess=()=>{
   const db=opening.result;
   try{
    if(id!==request)return resolve();
    const tx=db.transaction('keys',action==='read'?'readonly':'readwrite');
    tx.onabort=()=>reject(tx.error);
    const store=tx.objectStore('keys');
    const op=action==='read'?store.get('dashboard'):action==='save'?store.put(value,'dashboard'):store.delete('dashboard');
    tx.oncomplete=()=>resolve(op.result);
   }catch(error){reject(error)}
   finally{db.close()}
  };
 });
}
async function restore(){
 remembered=false;
 lock();
 const id=request;
 try{
  const saved=await deviceKey('read');
  if(id!==request||!saved)return;
  remembered=true;
  showForget();
  $('.login p[role]').textContent='Opening journal…';
  if(saved.mode==='github')return await refresh(saved);
  if(saved.extractable!==false||saved.algorithm.name!=='AES-GCM'||saved.algorithm.length!==256||
     saved.usages.length!==1||saved.usages[0]!=='decrypt')throw Error();
  await refresh(saved);
 }catch{
  if(id===request)$('.login p[role]').textContent='Device storage unavailable. Reconnect to open the journal.';
 }
}
async function forget(){
 if(sample||!remembered)return lock();
 if(!window.confirm('Forget this device? You’ll need to reconnect on this device.'))return;
 lock();
 const id=request;
 try{
  await deviceKey('delete');
  peers?.postMessage('forget');
  if(id===request){remembered=false;lock()}
 }catch{
  if(id===request)$('.login p[role]').textContent='Could not remove the saved key. This device may still unlock automatically.';
 }
}
function showForget(){
 $('.login').insertAdjacentHTML('beforeend',btn('logout','Forget this device','Forget this device','link'));
}
function lock(){
 stopPool();seenWater.clear();
 request++;sample=false;
 days=current=key=day=today=siteChoice=null;
 dates=[];page='Today';updated='';
 $('nav').innerHTML=$('#session').innerHTML=$('#message').textContent='';
 const password=(name,label)=>`<label>${label}<input type="password" name="${name}" autocapitalize="none" spellcheck="false" autocomplete="off" required></label>`;
 $('#app').innerHTML=`<form class="login" method="post">
  <h1>Physique</h1><p>Read-only dashboard</p>
  ${password('key','Physique encryption key')}
  ${owner?password('token','GitHub access token'):''}
  ${accessHelp()}
  <label class="trust"><input type="checkbox" name="remember">Remember this device</label>
  <p>Anyone using this unlocked device can open your journal if remembered. Scripts on this site can use saved access.</p>
  <button class="primary">Unlock</button><p role="alert"></p>
  <section class="try"><button type="button" class="link" data-do="sample">Explore sample data →</button><p>Fictional records. No key needed.</p></section></form>`;
 if(remembered)showForget();
 $('.login').onsubmit=async e=>{
  e.preventDefault();
  const fields=e.target.elements;
  const secret=fields.key.value.trim(), token=fields.token?.value.trim();
  const persist=fields.remember.checked;
  const id=++request;
  const status=$('.login p[role]');
  if(owner&&!validToken(token)){
   status.textContent='Enter a fine-grained GitHub access token.';
   return;
  }
  status.textContent='Checking Physique key…';
  let candidate;
  try{
   const raw=Uint8Array.from(atob(secret),c=>c.charCodeAt(0));
   if(raw.length!==32)throw Error();
   candidate=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
   raw.fill(0);
   if(owner)await archiveReport(candidate);
  }catch{
   if(id===request)status.textContent='Cannot unlock the archive. Check the Physique key and connection.';
   return;
  }
  if(id!==request)return;
  try{
   const access=owner?await protect(token,candidate):candidate;
   if(id!==request)return;
   status.textContent='Opening journal…';
   await refresh(access,persist?'save':'delete');
  }catch{if(id===request)status.textContent='Could not prepare device access.'}
 };
}
async function openSample(){
 if(current)return;
 const id=++request;
 try{
  const result=await fetch('./sample.json',{credentials:'omit',redirect:'error'});
  if(!result.ok)throw Error();
  const data=await result.json();
  if(id!==request)return;
  days=data.days;dates=Object.keys(days).sort();today=dates.at(-1);
  sample=true;updated='Sample data';load(today);
 }catch{if(id===request)toast('Sample unavailable. Try again when connected.')}
}
document.addEventListener('click',e=>{
 const action=e.target.closest('button')?.dataset.do;
 if(action==='sample')openSample();
 if(action==='connect'){
  lock();
  $('.login input[name=key]').focus();
  $('.login input[name=remember]').checked=remembered;
 }
});
async function refresh(candidate=key,action){
 if(!candidate)return;
 const id=++request;
 try{
  const data=await (candidate.mode==='github'?privateReport(candidate):archiveReport(candidate));
  const keys=Object.keys(data.days).sort();
  if(!keys.length||!Number.isFinite(Date.parse(data.generated))||
     keys.some(d=>!/^\d{4}-\d{2}-\d{2}$/.test(d)||data.days[d]?.selected?.day?.date!==d))throw Error();
  if(id!==request)return;
  let warning='';
  if(action&&(action==='save'||remembered)){
   try{
    await deviceKey(action,candidate,id);
    if(id!==request)return;
    remembered=action==='save';
    if(!remembered)peers?.postMessage('forget');
   }catch{
    if(id!==request)return;
    warning=remembered?'Could not update saved access. Previous key may remain.':'Storage unavailable. Unlocked for this session only.';
   }
  }
  const latest=day===today;
  key=candidate;days=data.days;dates=Object.keys(days).sort();today=dates.at(-1);
  updated=new Date(data.generated).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
  load(latest||!days[day]?today:day);
  if(warning) toast(warning);
 }catch{
  if(id!==request)return;
  if(current){
   updated='Refresh failed · '+updated.replace(/^Refresh failed · /,'');render();
  }
  else if(candidate.mode==='github')$('.login p[role]').textContent='Cannot read private main. Check the connection and token access to physique-data.';
  else $('.login p[role]').textContent='Cannot open snapshot. Check the key and connection.';
 }
}
function load(d){
 if(!days?.[d])return;
 day=d;current=days[d];render();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&key)refresh()});
window.addEventListener('pageshow',e=>{if(e.persisted)restore()});


const icons={
 Today:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 Body:'M2 16l6-7 5 4 8-9 M15 4h6v6',
 Journal:'M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h4',
 Coach:'M3 5h18v12H9l-5 4v-4H3z M7 9h10 M7 13h6',
 food:'M4 3v6q0 3 3 3t3-3V3M7 3v18M19 21V3q-5 3-5 10h5',
 exercise:'M7 7l10 10 M2 9l7-7 M15 22l7-7 M3 12l9-9 M12 21l9-9',
 observation:'M21 14A9 9 0 0 1 10 3 9 9 0 1 0 21 14Z',
 weight:'M4 3h16q2 0 2 2v14q0 2-2 2H4q-2 0-2-2V5q0-2 2-2M7 9q5-4 10 0M12 13l3-5',
 waist:'M2 7h20v10H2z M6 7v5 M10 7v3 M14 7v5 M18 7v3',
 left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',close:'M6 6l12 12M6 18L18 6',
 plus:'M5 12h14M12 5v14',refresh:'M20 11a8 8 0 1 0-2 7M20 4v7h-7',
 lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3'
};
const icon=n=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="${icons[n]}"/></svg>`;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=n=>n==null?'—':n.toLocaleString('en-US',{maximumFractionDigits:1});
const short=d=>new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
const shift=n=>new Date(Date.parse(day+'T12:00:00Z')+86400000*n).toISOString().slice(0,10);
const duration=m=>m==null?'—':Math.floor(m/60)+'h '+Math.round(m%60)+'m';
const btn=(a,label,body,cls='',dis=false)=>`<button type="button" data-do="${a}" class="${cls}" aria-label="${esc(label)}" ${dis?'disabled':''}>${body}</button>`;
const head=(name,title,extra='')=>`<div class="head"><h2>${icon(name)}${title}</h2>${extra}</div>`;
const stat=(label,val)=>`<div class="stat"><small>${label}</small><strong>${val}</strong></div>`;
function toast(t){clearTimeout(timer);$('#message').textContent=t;timer=setTimeout(()=>$('#message').textContent='',4500)}


// Segment weights estimate the split only. Logged kcal control the total arc.
const macros=[['protein_g','Protein','signal',4],['carbohydrates_g','Carbs','blue',4],['fat_g','Fat','ink',9]];
function energySplit(metrics){
 const {known_sum:kcal,target}=metrics.calories_kcal;
 if(!(kcal>0))return [];
 const parts=[...macros,['alcohol_g','Alcohol','alcohol',7]].map(([key,label,color,factor])=>
   ({label,color,energy:(metrics[key]?.known_sum??0)*factor})).filter(p=>p.energy>0);
 const accounted=parts.reduce((s,p)=>s+p.energy,0);
 // Preserve a visible residual when incomplete data or other energy sources matter.
 if(kcal>accounted && (accounted<kcal*.97 || macros.some(([key])=>metrics[key].missing_items))){
   parts.push({label:'Other',color:'other',energy:kcal-accounted});
 }
 const total=parts.reduce((s,p)=>s+p.energy,0);
 const filled=target>0?Math.min(1,kcal/target):1;
 let offset=0;
 for(const p of parts){
   p.share=100*p.energy/total;
   p.start=offset;
   p.length=filled*p.share;
   offset+=p.length;
 }
 return parts;
}
function waterLine(e){
 const suffix=e.amount===1?'glass':'glasses';
 return `<div class="line"><div class="data"><span class="badge" aria-hidden="true">💧</span><div><b>Water</b><small>${esc(e.accuracy)}</small></div></div><b class="amount">${num(e.amount)} ${suffix}</b></div>`;
}
const fluidGuide=12;
const seenWater=new Map();
let stopPool=()=>{};
function waterCount(entries){
 return entries.filter(e=>e.kind==='food'&&e.product_id==='plain-water-glass'&&e.unit==='serving')
  .reduce((sum,e)=>sum+e.amount,0);
}
function waterSummary(entries,compact=false){
 const n=waterCount(entries);
 return `<div class="water-log">
 <div class="row"><b>Water</b><strong>${num(n)} ${n===1?'glass':'glasses'} logged</strong></div>
 <button type="button" class="water-scene" aria-label="Replay water drop without adding a glass">
 <canvas width="960" height="384" aria-hidden="true"></canvas></button>
 ${compact?'':`<div class="row"><b>Daily fluid guide</b><b>${fluidGuide} standard glasses</b></div>
 <p>All drinks count toward this guide for adult men. The pool tracks plain water only. Glass sizes and sweat losses vary.</p>`}</div>`;
}
// Fixed drawing coordinates. The surface rises only after impact.
function drawPool(ctx,level,fall=-1,impact=-1){
 const tau=Math.PI*2, y=122-7*Math.min(fluidGuide,Math.max(0,level));
 const grad=(top,bottom,a,b)=>{
  const g=ctx.createLinearGradient(0,top,0,bottom);
  g.addColorStop(0,a);g.addColorStop(1,b);return g;
 };
 const oval=(x,h,w,r,color,stroke=false)=>{
  ctx.beginPath();ctx.ellipse(x,h,w,r,0,0,tau);
  if(stroke){ctx.strokeStyle=color;ctx.stroke()}else{ctx.fillStyle=color;ctx.fill()}
 };
 ctx.save();ctx.setTransform(3,0,0,3,0,0);
 ctx.fillStyle=grad(0,128,'#090f19','#123250');ctx.fillRect(0,0,320,128);
 const glow=ctx.createRadialGradient(160,y,0,160,y,116);
 glow.addColorStop(0,'#48cfff40');glow.addColorStop(1,'#2988f000');
 ctx.fillStyle=glow;ctx.fillRect(0,0,320,128);
 const t=Math.max(0,impact),splash=impact>=0&&impact<1;
 function surface(x){
  const d=Math.abs(x-160);
  return y+Math.sin(x*.047)*1.1+Math.cos(x*.086)*.6+
   (splash?Math.sin(d*.25-t*23)*Math.exp(-((d-166*t)**2)/840)*(1-t)**2*8:0);
 }
 ctx.beginPath();ctx.moveTo(0,130);
 for(let x=0;x<=320;x+=2)ctx.lineTo(x,surface(x));
 ctx.lineTo(320,130);ctx.closePath();
 ctx.fillStyle=grad(y-2,130,'#239fea','#072b75');ctx.fill();
 ctx.lineWidth=1.2;ctx.strokeStyle='#8aeaff';ctx.stroke();
 ctx.save();ctx.clip();
 for(let i=0;i<30;i++){
  const x=15+(i*97)%294;
  oval(x,y+3+(i*19)%83,3+(i%7),.45,'#b7efff42');
 }
 for(let i=0;i<7;i++)oval(160+Math.sin(i*5)*9,y+3+i*3,32-i*4,.8,'#bbf6ff60');
 if(splash){
  ctx.lineWidth=1;
  for(const delay of [0,.16]){
   const k=t-delay;
   if(k>0){ctx.globalAlpha=1-k;oval(160,y+4,154*k,15*k,'#deffff',true)}
  }
 }
 ctx.restore();
 for(let i=0;i<=fluidGuide;i++){
  const h=122-i*7,w=i%3?5:10;
  ctx.fillStyle=i<=level?'#c3f6ff':'#63829f';
  ctx.fillRect(7,h,w,1);ctx.fillRect(313-w,h,w,1);
 }
 if(splash){
  for(const sign of [-1,1])for(let i=0;i<3;i++){
   const k=t/(.43+i*.12);
   if(k<1)oval(160+sign*(4+k*(22+17*i)),y-4*k*(1-k)*(23-i*5),1.9-i*.35,2.3-i*.4,'#95ebff');
  }
 }
 if(fall>=0&&fall<1){
  ctx.translate(160,18+(y-33)*fall*fall);
  ctx.scale(1-.15*fall,1+.19*fall);
  ctx.beginPath();ctx.moveTo(0,-12);ctx.bezierCurveTo(3,-5,9,0,9,5);
  ctx.bezierCurveTo(9,17,-9,17,-9,5);ctx.bezierCurveTo(-9,0,-3,-5,0,-12);
  ctx.fillStyle=grad(-11,14,'#a8f5ff','#0870de');ctx.fill();
  ctx.strokeStyle='#89e8ff';ctx.lineWidth=.85;ctx.stroke();
  oval(-3,4,1.6,3,'#edffff');
 }
 ctx.restore();
}
function waterFrames(previous,count){
 const added=previous==null?Math.min(count,1):Math.max(0,count-previous);
 // Coalesce very large imports, keeping the count exact.
 return {added,steps:Math.min(12,Math.ceil(added))};
}
function mountPool(){
 stopPool();
 const button=$('.water-scene');
 if(!button)return;
 const ctx=button.querySelector('canvas').getContext('2d');
 if(!ctx)return;
 const count=waterCount(current.selected.day.entries), dateKey=page+day;
 const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
 let frame=0,observer,started=false;
 stopPool=()=>{observer?.disconnect();cancelAnimationFrame(frame);button.onclick=null};
 const still=()=>drawPool(ctx,count,0);
 function play(previous){
  cancelAnimationFrame(frame);
  const {added,steps}=waterFrames(previous,count);
  if(!steps||motion.matches){still();return}
  const period=steps>3?550:820;
  let start;
  function tick(now){
   start??=now;
   const elapsed=now-start, i=Math.floor(elapsed/period);
   if(i>=steps||motion.matches){still();return}
   const phase=elapsed/period-i,impact=(phase-.44)/.56;
   const rise=1-(1-Math.max(0,impact))**3;
   drawPool(ctx,count-added+added*(i+rise)/steps,phase/.44,impact);
   frame=requestAnimationFrame(tick);
  }
  drawPool(ctx,count-added,0);
  frame=requestAnimationFrame(tick);
 }
 function enter(){
  if(started)return;
  started=true;observer?.disconnect();
  const previous=seenWater.get(dateKey);
  seenWater.set(dateKey,count);
  play(previous);
 }
 still();
 button.disabled=motion.matches||count===0;
 button.onclick=()=>started?play(count-Math.min(1,count)):enter();
 if('IntersectionObserver' in window){
  observer=new IntersectionObserver(rows=>{if(rows.some(r=>r.intersectionRatio>=.35)&&button.isConnected)enter()},{threshold:.35});
  observer.observe(button);
 }else enter();
}
function nutrition(){
 const m=current.selected.nutrition.metrics, cal=m.calories_kcal;
 const frac=x=>x.target>0 && x.known_sum!=null?Math.min(1,x.known_sum/x.target):0;
 const parts=energySplit(m);
 const arcs=parts.map(p=>`<circle cx="100" cy="100" r="87" fill="none" stroke="var(--${p.color})" stroke-width="13" transform="rotate(-90 100 100)" pathLength="100" stroke-dasharray="${p.length} 100" stroke-dashoffset="${-p.start}"/>`).join('');
 const legend=parts.length?`<div class="energy-key" role="group" aria-label="Estimated share of logged calories">${parts.map(p=>`<span><i style="background:var(--${p.color})"></i>${p.label} <b>${num(p.share)}%</b></span>`).join('')}</div>`:'';
 const ring=`<div class="ring"><svg viewBox="0 0 200 200" aria-hidden="true">
 <circle cx="100" cy="100" r="97" fill="none" stroke="#615457"/>
 <circle cx="100" cy="100" r="87" fill="none" stroke="#33282b" stroke-width="13"/>
 ${arcs}
 <circle cx="100" cy="100" r="75" fill="none" stroke="#a69c99" stroke-width="5" pathLength="120" stroke-dasharray=".32 1.68"/>
 <path fill="var(--ink)" d="M96 1h8l-4 9zM96 199h8l-4-9zM1 96v8l9-4zM199 96v8l-9-4z"/>
 </svg><div class="center"><img src="./apple-touch-icon.png" alt="" width="30" height="30"><strong>${num(cal.known_sum)}</strong><small>${cal.target?'of '+num(cal.target)+' kcal':'kcal logged'}</small></div></div>`;
 const bars=macros.map(([key,name,color])=>{
  const x=m[key];return `<div class="${color}"><div class="row"><b>${name}</b><span>${num(x.known_sum)}<small>${x.target?' / '+num(x.target):''} g${x.missing_items?'*':''}</small></span></div><div class="track"><i style="width:${frac(x)*100}%;background:var(--${color})"></i></div></div>`;
 }).join('');
 const left=cal.remaining_from_logged, closed=current.selected.day.status==='complete';
 const partial=['calories_kcal','protein_g','carbohydrates_g','fat_g'].some(k=>m[k].missing_items);
 const caption=left==null?(cal.missing_items?'Some calories unknown':'No remaining estimate'):
   '<b>'+num(Math.abs(left))+' kcal</b> '+(left<0?'over target':'remaining');
 return `<section class="nutrition">
 ${head('food','Nutrition','<span class="pill">'+(closed?'Complete':'Open')+'</span>')}
 <div class="fuel">${ring}<div class="macros">${bars}</div></div>${legend}
 <div class="row foot"><span>${caption}</span><span>${partial?'* Partial totals':current.selected.nutrition.estimated_items+' estimated items'}</span></div>
 </section>`;
}
// Convert at the display boundary so dated readings and drawing controls stay metric.
const cmPerInch=2.54;
const displayValue=(value,unit)=>unit==='cm'?value/cmPerInch:value;
const displayUnit=unit=>unit==='cm'?'in':unit;
const reading=(value,unit)=>num(displayValue(value,unit))+' '+displayUnit(unit);
// Round only the grid. Keep the measured values at full precision.
function bodyScale(values){
 if(!values.length)return [0,1];
 const low=Math.max(0,Math.floor(Math.min(...values)-.1));
 const high=Math.ceil(Math.max(...values)+.1);
 const step=Math.max(1,Math.ceil((high-low)/4));
 return Array.from({length:1+Math.ceil((high-low)/step)},(_,i)=>low+i*step);
}
function graph(){
 const rows=current.series.slice(-span), unit=metric==='weight'?'kg':'in';
 const sites=[...new Set(rows.flatMap(r=>r.measurements.filter(m=>m.kind===metric).map(m=>m.conditions.site||'unspecified')))];
 const site=sites.includes(siteChoice)?siteChoice:sites.at(-1);
 const points=rows.map(r=>{const vals=r.measurements.filter(m=>m.kind===metric&&(m.conditions.site||'unspecified')===site).map(m=>displayValue(m.value,m.unit));return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null});
 const valid=points.filter(v=>v!=null), last=valid.at(-1), diff=valid.length>1?last-valid[0]:null;
 const scale=bodyScale(valid),low=scale[0],high=scale.at(-1);
 const x=i=>6+365*i/Math.max(1,points.length-1),y=v=>12+128*(high-v)/(high-low);
 const ticks=scale.map(v=>`<path d="M5 ${y(v)}H372" stroke="var(--line)" stroke-dasharray="3 4"/><text x="409" y="${4+y(v)}" text-anchor="end" fill="var(--sub)" font-size="11">${num(v)}</text>`).join('');
 // Keep calendar spacing across gaps, but draw only recorded measurements.
 const measured=points.flatMap((v,i)=>v==null?[]:[{x:x(i),y:y(v)}]);
 const path=measured.map((p,i)=>(i?'L':'M')+p.x+' '+p.y).join(' ');
 const area=measured.length>1?path+' L'+measured.at(-1).x+' 141 L'+measured[0].x+' 141 Z':'';
 const dots=measured.map((p,i)=>`<circle cx="${p.x}" cy="${p.y}" r="${i===measured.length-1?4.5:2.3}" fill="var(--accent)" stroke="var(--panel)" stroke-width="1"/>`).join('');
 const series=valid.length?`<div class="chart"><svg viewBox="0 0 414 154" preserveAspectRatio="none" aria-hidden="true">
 <defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".29"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>${ticks}
 <path d="${area}" fill="url(#fade)"/><path d="${path}" stroke="var(--signal)" stroke-width="2.6" vector-effect="non-scaling-stroke" fill="none" stroke-linejoin="round"/>${dots}</svg>
 <input id="cursor" type="range" aria-label="Inspect daily measurements" min="0" max="${span-1}" value="${span-1}"><output></output></div>
 <div class="axis">${[0,1,2,3].map(i=>short(rows[Math.round(i*(span-1)/3)].date)).map(s=>'<span>'+s+'</span>').join('')}</div>`:'<div class="empty">No measurements in this period</div>';
 const tabs=`<div class="seg">${['weight','waist'].map((k,i)=>btn(k,k,i?'Waist':'Weight',metric===k?'on':'')).join('')}</div>`;
 const range=`<div class="seg">${[7,14,28].map(n=>btn('range'+n,n+' days',n+'D',span===n?'on':'')).join('')}</div>`;
 return `<section class="chartcard">${head('Body','Body trend',tabs)}
 ${sites.length>1?'<select aria-label="Measurement site" id="sites" class="select">'+sites.map(n=>'<option '+(n===site?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select>':metric==='waist'&&site?'<small>'+esc(site)+'</small>':''}<div class="row"><span class="big">${num(last)} <span class="unit">${unit}</span></span><span class="change">${diff==null?'':(diff>0?'+':'')+num(diff)+' '+unit+' · '+span+' days'}</span></div>
 ${series}<div class="row foot"><span>${valid.length} days measured</span>${range}</div></section>`;
}
function inspect(){
 const picker=$('#sites');
 if(picker)picker.onchange=()=>{siteChoice=picker.value;render()};
 const slider=$('#cursor');if(!slider)return;
 const rows=current.series.slice(-span);
 const show=i=>{const r=rows[i], points=r.measurements.filter(m=>m.kind===metric&&(!picker||(m.conditions.site||'unspecified')===picker.value));
 const label=short(r.date)+' · '+(points.map(m=>reading(m.value,m.unit)).join(', ')||'No entry');
 slider.value=i;slider.setAttribute('aria-valuetext',label);$('output').textContent=label};
 slider.oninput=()=>show(+slider.value);
 slider.onpointermove=e=>{if(e.pointerType==='mouse')show(Math.round(Math.max(0,Math.min(1,(e.clientX-slider.getBoundingClientRect().left)/slider.clientWidth))*(span-1)))};
 slider.onpointerleave=()=>{$('output').textContent=''};
}
// Authored dialogue overrides local cues. An explicit [] means intentional silence.
const isNote=e=>e.kind==='observation'&&!e.recovery;
function remarks(note){return note.asides||[]}
function thread(note){
 const replies=remarks(note).map(({speaker,text})=>
  `<div class="reply ${speaker==='Red'?'ruby':'silver'}"><strong>${esc(speaker)}</strong><span>${esc(text)}</span></div>`).join('');
 return `<article class="thread"><small>Your note</small><blockquote>${esc(note.description)}</blockquote>${replies}</article>`;
}
function margins(){
 const notes=current.selected.day.entries.filter(isNote).reverse();
 for(const t of current.selected.answers?.threads||[]){
   const index=notes.findIndex(n=>t.events.includes(n.id)&&!n.asides?.length);
   const response={description:t.words.join(' '),asides:t.lines};
   if(index<0)notes.unshift(response);
   else notes[index]={...notes[index],asides:t.lines};
 }
 return `<section class="margins">${head('Journal','In the margins',reader?'':btn('note','Add note',icon('plus')+' Note','link'))}
 ${demo?'<small>Sample journal · New notes last until reload.</small>':''}
 ${notes.length?thread(notes[0]):'<p>No notes today. A rare moment of peace.</p>'}
 ${notes.length>1?'<details><summary>Earlier notes ('+(notes.length-1)+')</summary>'+notes.slice(1).map(thread).join('')+'</details>':''}</section>`;
}


function mealMacros(entry){
 if(entry.kind!=='food'||entry.product_id==='plain-water-glass')return '';
 return '<div class="meal-macros">'+macros.map(([key,label])=>{
  const value=entry.nutrition?.[key];
  return `<span>${label} <b>${value==null?'—':num(value)+' g'}</b></span>`;
 }).join('')+'</div>';
}
function journal(full=false){
 const list=current.selected.day.entries;
 const items=full?list.filter(e=>!isNote(e)):list.filter(e=>e.kind==='food');
 const lines=items.map(e=>{
  if(e.kind==='food'&&e.product_id==='plain-water-glass')return waterLine(e);
  const text=e.kind==='food'?(e.nutrition?.calories_kcal==null?'— kcal':num(e.nutrition.calories_kcal)+' kcal'):e.recovery?.sleep_minutes?duration(e.recovery.sleep_minutes):e.amount?reading(e.amount,e.unit):'';
  return `<div class="line"><div class="data"><span class="badge ${e.kind}">${icon(e.kind)}</span><div><b>${esc(e.description)}</b><small>${esc(e.accuracy)} · ${esc(e.source)}</small></div></div><b class="amount">${text}</b>${mealMacros(e)}</div>`
 }).join('');
 const action=full?(!reader&&!demo?btn('add','Add entry',icon('plus')+' Add','primary'):''):btn('Journal','Open journal','View journal '+icon('right'),'link');
 const done=current.selected.day.status==='complete';
 return `<section>${head('Journal',full?'Activity log':'Food log',action)}${full?waterSummary(list):''}<div>${lines||'<div class="empty">No entries yet</div>'}</div>
 ${full&&!reader&&!demo?'<div class="foot">'+btn('finish','Change food log status',done?'Reopen food log':'Mark food log complete','link')+'</div>':''}</section>`;
}
const reasons={
 incomplete_or_unbounded_intake:'Some days have missing calories or estimates without a range.',
 zero_intake_day_needs_review:'A complete day shows zero calories.',
 weight_insufficient:'Too few comparable weigh-ins.',
 waist_insufficient:'Too few comparable waist readings.',
 weight_multiple_series:'Weigh-ins use different conditions.',
 waist_multiple_series:'Waist readings use different conditions.',
 limited_weight_coverage:'The estimate needs eight weigh-in days spanning at least three weeks.',
 weight_changing:'Weight is still changing.',
 waist_changing:'Waist size is still changing.',
 logged_activity_shift:'The number of logged training days shifted between periods.'
};
function pace(label,row){
 const ready=row.status==='available';
 const rate=ready?displayValue(row.per_week,row.unit):0;
 const value=ready?(rate>0?'+':'')+rate.toFixed(2):'—';
 const context=ready?row.days+' days measured · '+short(row.first)+' – '+short(row.last):
   row.status==='multiple_series'?'Several sets of readings use different conditions.':'Waiting for comparable readings.';
 return `<div class="pace"><b>${label}</b><strong>${value} <small>${ready?esc(displayUnit(row.unit))+' / week':''}</small></strong><small>${context}</small></div>`;
}
function compositionPanel(c){
 if(!c)return '';
 const m=c.model;
 const range=(pair,unit)=>num(pair[0])+'–'+num(pair[1])+unit;
 return `<section class="report">${head('Body','Body composition')}
 ${c.ratio!=null?`<div class="row"><b>Waist / height</b><strong>${c.ratio.toFixed(3)}</strong></div>
 <small>${short(c.waist_date)} · ${esc(c.site)}</small>
 ${c.ratio_change!=null?'<p>First to last week, median ratio change '+(c.ratio_change>0?'+':'')+c.ratio_change.toFixed(3)+'</p>':''}`:''}
 ${c.possible_recomposition?'<p>Waist down, weight steady and matched lifts holding. This pattern is consistent with recomposition, but cannot confirm muscle gain.</p>':''}
 ${m?`<h3>Body fat · low confidence</h3>
 <div class="row"><strong>${range(m.fat_percent,'%')}</strong><small>${m.weight_days} weigh-in day(s) · through ${short(m.weight_date)}</small></div>
 <p>Based on BMI and age. This estimate can miss changes in muscle and fat at the same weight.</p>
 <details><summary>Model and mass estimates</summary>
 <p>Estimated fat mass ${range(m.fat_kg,' kg')}<br>Fat-free mass ${range(m.lean_kg,' kg')} (includes water and bone)</p>
 <p>The Deurenberg adult formula uses the last week’s median weight, height, approximate age and the profile equation setting. The range spans one study error either way. Your actual value may fall outside it. Photos and waist measurements stay separate.</p></details>`:''}
 </section>`;
}
function recommendations(rows){
 const states={proposed:'Proposed',accept:'Accepted · awaiting start',start:'In progress',
  due:'Ready to review',review:'Reviewed',decline:'Declined',supersede:'Replaced'};
 const labels={waist_cm:['Waist','in'],weight_kg:['Weight','kg'],sleep_hours:['Total sleep','h'],fatigue:['Fatigue','/ 10']};
 const heading=head('Coach','Recommendation history');
 if(!rows?.length)return `<section class="wide report">${heading}<p>No tracked changes yet. When you and Coach agree to try a change, its start date and results will appear here.</p></section>`;
 const cards=rows.map(p=>{
  const [metric,unit]=labels[p.metric];
  const amount=v=>(p.metric==='waist_cm'?v/2.54:v).toLocaleString('en-US',{maximumFractionDigits:3})+' '+unit;
  const outcome=o=>{
   const verdict={goal_met:'Goal met',goal_not_met:'Goal missed',inconclusive:'Inconclusive'}[o.status];
   const values=o.status==='inconclusive'?(o.reason==='different_measurement_conditions'?'Measurement conditions differ.':'Fewer than three recorded days in one or both periods.'):
    amount(o.before)+' → '+amount(o.after);
   return `<p><b>${verdict}</b> · ${values}</p><small>Days measured before and after · ${o.days.join(' / ')}</small>`;
  };
  return `<article class="trial">
   <div class="row"><b>${states[p.state]}</b><small>${short(p.proposed_on)}</small></div>
   <h3>${esc(p.change)}</h3>
   <p>${metric} · ${p.direction==='increase'?'increase':'decrease'} of at least ${amount(p.minimum_change)} over ${p.window_days} days</p>
   ${p.state==='start'?`<div class="meter"><i style="width:${100*p.elapsed/p.window_days}%"></i></div><small>Day ${p.elapsed} of ${p.window_days} · Review ${short(p.due)}</small>`:''}
   ${p.result?(p.original_result?'<h3>Updated after a correction</h3>':'')+outcome(p.result):''}
   ${p.next_review?'<p>'+esc(p.next_review)+'</p>':''}
   <details><summary>Reason and timeline</summary><p>${esc(p.rationale)}</p>
   <p>Proposed · ${esc(p.proposed_on)}${p.milestones.map(m=>'<br>'+({accept:'Accepted',start:'Started',decline:'Declined',review:'Reviewed',supersede:'Replaced'})[m.action]+' · '+esc(m.on)).join('')}</p>
   ${p.original_result?'<h3>Original review</h3>'+outcome(p.original_result):''}
   ${p.result?'<p>Compares daily averages in equal periods before and from the start date. Other changes may also explain the result.</p>':''}</details>
  </article>`;
 });
 const split=rows.findIndex(p=>['review','decline','supersede'].includes(p.state));
 const keep=split<0?cards.length:Math.max(1,split);
 return '<section class="wide report">'+heading+cards.slice(0,keep).join('')+
  (keep<cards.length?'<details><summary>Earlier changes ('+(cards.length-keep)+')</summary>'+cards.slice(keep).join('')+'</details>':'')+'</section>';
}
function patternPanel(e){
 const p=e.patterns;
 if(!p)return '';
 const ready=[],waiting=[];
 function pair(title,row,left,right,format){
  const [a,b]=row.counts;
  if(!row.averages){
   waiting.push(`<li>${title} · ${left} (${a}), ${right} (${b})</li>`);
   return;
  }
  const [x,y]=row.averages;
  ready.push(`<article><h3>${title}</h3><div class="stats">
   ${stat(left+' · '+a+' days',format(x))}${stat(right+' · '+b+' days',format(y))}</div></article>`);
 }
 const sleepPair=(title,row,format)=>{
  const cut=row.split==null?'median':duration(Math.round(row.split));
  pair(title,row,'Below '+cut,'At least '+cut,format);
 };
 pair('Average intake',p.weekend,'Weekday','Weekend',x=>num(Math.round(x))+' kcal');
 pair('Sleep the following night',p.drinks,'No alcohol','Alcohol',x=>duration(Math.round(x)));
 sleepPair('Fatigue by night sleep',p.sleep_fatigue,x=>num(x)+' / 10');
 const size=p.food_naps.split==null?'median':num(p.food_naps.split)+' kcal';
 pair('Days with naps by largest food entry',p.food_naps,'Below '+size,'At least '+size,x=>num(x)+'%');
 for(const lift of p.lifts)sleepPair(esc(lift.name)+' × '+lift.reps+' by night sleep',lift,x=>num(x)+' kg');
 const contexts=Object.entries(p.nap_contexts).map(([name,c])=>{
  function score(k,label){
   const {yes,no}=c[k];
   return yes+no?'<li>'+label+' · '+yes+' of '+(yes+no)+' rated naps</li>':'';
  }
  const ratings=score('ready_to_resume','Ready to resume')+score('refreshed','Refreshed')+score('task_easier','Task felt easier');
  const fatigue=c.fatigue==null?'':'<p>Same-day fatigue averaged '+num(c.fatigue)+' / 10 across '+c.fatigue_days+' rated days.</p>';
  return `<h3>${esc(name)} · ${c.naps} nap${c.naps===1?'':'s'}</h3>${ratings?'<ul>'+ratings+'</ul>':'<small>No outcomes reported.</small>'}${fatigue}`;
 }).join('');
 const [a,b]=p.blocks;
 const line=(title,values)=>`<div class="compare"><span>${title}</span><span>${values[0]}</span>→<b>${values[1]}</b></div>`;
 const training=a.waist_days?line('Waist (in/week)',p.blocks.map(v=>(v.waist_cm_week/2.54).toFixed(2)))+
  line('Waist readings (days)',[a.waist_days,b.waist_days])+line('Logged training days',[a.training_days,b.training_days]):'';
 const protein=a.protein_g!=null&&b.protein_g!=null&&e.lifts.length?line('Average protein',p.blocks.map(v=>num(v.protein_g)+' g'))+line('Protein days',[a.protein_days,b.protein_days])+
  e.lifts.map(l=>line(esc(l.name)+' × '+l.reps,[num(l.previous_kg)+' kg',num(l.current_kg)+' kg'])).join(''):'';
 return `<section class="wide report patterns">${head('Body','Patterns')}
 <small>Last 28 days · ${short(shift(-27))} – ${short(day)}</small>
 ${ready.join('')}
 ${training||protein?'<h3>First 14 days → last 14 days</h3>'+training+protein:''}
 ${contexts?'<details open><summary>How you felt after naps</summary>'+contexts+'</details>':''}
 ${!ready.length&&!training&&!protein?'<p>Waiting for enough comparable days.</p>':''}
 ${waiting.length?'<details><summary>Still gathering data ('+waiting.length+')</summary><p>Each group needs at least three days with both observations.</p><ul>'+waiting.join('')+'</ul></details>':''}
 <details><summary>How to read these comparisons</summary>
 <p>These are associations. Other factors can explain a difference. We use complete food logs and skip missing values. Alcohol is paired with sleep on the next wake date. A zero requires alcohol recorded for every item.</p>
 <p>Sleep and food groups split at the median for paired days. Naps require a reported nap or an explicit no. The largest entry may be a single item. Its timing relative to a nap is unknown.</p>
 <p>Training counts logged days. Waist trends need matching conditions. Protein averages need seven days per half and matching lifts. Lift comparisons use the same exercise and repetitions.</p></details></section>`;
}
function coachFocus(f,e){
 if(!f)return '';
 const metric=(name,unit)=>{
  const m=f.targets[name];
  const label=name==='protein_g'?'Protein':'Calories';
  return `<div class="focusMetric"><small>${label} · ${m.days} days</small><b>${m.days?num(m.actual)+' / '+num(m.target)+unit:'—'}</b></div>`;
 };
 const progress=(key,label)=>{
  const c=f.coverage[key],ready=c.status==='available';
  return `<div class="row"><b>${label}</b><span>${ready?'Trend ready':c.status==='multiple_series'?'Mixed conditions':c.days===0?'No readings':c.days===1?'One reading':c.days+' days · '+c.span+'d span'}</span></div>`;
 };
 const sleep=e.sleep.map(v=>v.sleep_hours);
 const recovery=sleep.every(v=>v.days>=3)?`Full-day sleep averaged ${num(sleep[0].average)} → ${num(sleep[1].average)} h across ${sleep[0].days} and ${sleep[1].days} complete days.`:'Full-day sleep needs at least three complete days in each half for comparison.';
 return `<section class="wide verdict focus">
 <div class="row"><b>Coach focus</b><small>Last 28 days</small></div>
 <h3>${esc(f.title)}</h3><p>${esc(f.detail)}</p>
 <div class="focusGrid">${metric('calories_kcal',' kcal')}${metric('protein_g',' g')}</div>
 <small>Daily average / goal on those dates. Only complete logs with the relevant nutrient and a goal count.</small>
 <details><summary>What supports this review?</summary>
 ${progress('waist','Waist')}${progress('weight','Weight')}
 <p>Counts use one comparable series per measurement. The span runs from its first day to its last.</p>
 <p>${f.lifts?f.maintained+' of '+f.lifts+' matched lift comparisons held or gained load.':'No matched lift comparisons yet. Training days still count.'}</p>
 <p>${recovery}</p>
 <p>${f.bounded} of 28 days have complete calorie totals with bounds for every estimate.</p>
 </details></section>`;
}

function coach(full=false){
 const r=current.review,e=r.evidence,cal=e.calibration;
 const status={observe:'Keep observing',review:'Review changes',hold:'Hold steady',compare:'Compare intake'};
 const messages=r.findings.map(f=>`<h3>${esc(f.message)}</h3><p>${esc(f.limitation)}</p>`);
 const first=messages[0]||'<h3>No clear change to flag yet.</h3><p>The review compares weight, waist and training across four weeks.</p>';
 if(!full)return `<section class="coach">${head('Coach','Coach',btn('Coach','Review evidence','See evidence '+icon('right'),'link'))}${r.focus?`<h3>${esc(r.focus.title)}</h3><p>${esc(r.focus.detail)}</p>`:first}</section>`;
 const advice=current.selected.answers?.coach;
 const assessment=advice?`<section class="wide">${head('Coach','Coach review')}<p>${esc(advice.assessment)}</p><h3>Recommendation</h3><p>${esc(advice.recommendation)}</p><small>Confidence · ${esc(advice.confidence)}</small></section>`:'';
 const periods=short(r.start)+' – '+short(shift(-14))+' vs '+short(r.split)+' – '+short(r.end);
 const comparison=(label,a,b)=>`<div class="compare"><span>${label}</span><span>${a}</span><span aria-hidden="true">→</span><b>${b}</b></div>`;
 const dates=`<small>${periods}</small>`;
 const coverage=e.intake.usable_days;
 const liftRows=e.lifts.map(l=>comparison(esc(l.name)+' × '+l.reps,num(l.previous_kg)+' kg',num(l.current_kg)+' kg')).join('');
 const nights=e.sleep.map(s=>s.night_minutes);
 return coachFocus(r.focus,e)+assessment+`<section class="wide verdict">
 <div class="row"><b>${r.focus?'Body trends':status[r.decision]}</b><small>${short(r.start)} – ${short(r.end)} · 28 days</small></div>
 ${r.focus && (!messages.length || r.focus.code==="review")?"":first}
 <div class="rates">${pace('Waist',e.body.waist)}${pace('Weight',e.body.weight)}</div>
 <div class="row coverage"><b>Intake coverage</b><span>${coverage} / 28 days</span></div>
 <div class="meter" aria-hidden="true"><i style="width:${coverage/28*100}%"></i></div>
 <p>Only complete days with calories for every food count toward the average.</p>
 ${messages.length>1?messages.slice(1).join(''):''}
 <details><summary>How the weekly changes are measured</summary><p>Each trend needs at least four days of comparable readings spanning two weeks or more, including one in the last week. We average same-day readings and use the median weekly change across pairs of days.</p></details>
 </section>
 <section class="report">${head('food','Calories')}
 <div class="stats">${stat('Daily average',num(e.intake.mean_kcal))}${stat('Est. maintenance',num(cal.maintenance_kcal))}</div>
 ${cal.logged_intake_bounds?`<p>Logged intake range · ${num(cal.logged_intake_bounds.low)}–${num(cal.logged_intake_bounds.high)} kcal/day. This reflects portion estimates only.</p>`:''}
 ${r.focus?.maintenance?`<p>Previous 28 days · ${num(r.focus.maintenance.previous)} kcal/day. Estimated change ${r.focus.maintenance.delta>0?'+':''}${num(r.focus.maintenance.delta)} kcal/day under matching conditions.</p>`:''}
 <p>Maintenance is the intake that would keep weight roughly stable.</p>
 ${e.loss_scenario?`<h3>During weight loss · low confidence</h3>
 <strong>${num(e.loss_scenario.low)}–${num(e.loss_scenario.high)} kcal/day</strong>
 <p>Possible daily expenditure over these four weeks at a loss of ${e.loss_scenario.weekly_loss_kg} kg/week. Your calorie target stays unchanged.</p>
 <details><summary>How this range works</summary><p>We add two scenarios for energy lost with weight (4,858 and 7,700 kcal/kg) to the low and high food estimates. Fluid shifts and missed food can put actual expenditure outside this range.</p></details>`:''}
 ${cal.maintenance_kcal==null?'<h3>Why there’s no estimate yet</h3><ul>'+cal.reasons.map(k=>'<li>'+esc(reasons[k]||'More comparable records are needed.')+'</li>').join('')+'</ul>':'<p>Weight, waist and logged training were steady enough to use average intake as a provisional estimate.</p>'}
 </section>
 ${recommendations(current.recommendations)}
 ${compositionPanel(e.composition)}
 ${patternPanel(e)}
 <section class="report">${head('exercise','Training & strength')}${dates}
 ${comparison('Training days',...e.training.map(t=>t.logged_days))}
 ${comparison('Fatigue / 10',...e.fatigue.map(t=>num(t.average)))}
 ${liftRows||'<p>No matching lifts yet. Workout names count toward training days. Strength comparisons need the same lift and rep count on two days in each period.</p>'}
 <p>Training days count logged sessions by date. A dash means no rating was recorded.</p></section>
 <section class="report">${head('observation','Sleep & naps')}${dates}
 ${comparison('Avg. night',...nights.map(n=>duration(n.average)))}
 ${comparison('Nights logged',...nights.map(n=>n.days))}
 ${comparison('Naps logged',...e.sleep.map(s=>s.naps_logged))}
 <p>Night averages exclude naps and nights with no recorded duration.</p>
 ${Object.entries(e.sleep[1].outcomes_by_context||{}).map(([k,v])=>{
  const count=v.ready_to_resume.yes+v.ready_to_resume.no;
  return '<p>Last 14 days · '+esc(k)+' · '+v.naps+' naps. '+(count?'Ready to resume after '+v.ready_to_resume.yes+' of '+count+' rated naps.':'No readiness ratings.')+'</p>';
 }).join('')}</section>`;
}
function recovery(){
 const s=current.selected.sleep, t=current.selected.training;
 const nap=s.known_nap_minutes??s.nap_minutes;
 const known=s.known_sleep_minutes??(s.night_minutes!=null||nap!=null?(s.night_minutes??0)+(nap??0):s.sleep_hours==null?null:s.sleep_hours*60);
 const complete=s.complete_sleep_hours;
 return `<section>${head('observation','Recovery & training')}<div class="stats">
 ${stat('Night sleep',duration(s.night_minutes))}${stat('Known nap time',duration(nap))}
 ${stat('Known sleep',duration(known))}${stat('Full day',complete==null?'—':duration(complete*60))}
 ${stat('Naps logged',num(s.nap_count))}${stat('Sessions logged',num(t.sessions))}</div>
 ${complete==null?'<p>Known sleep adds reported durations. A full day needs the night and a complete nap log.</p>':''}</section>`;
}
// Both views share a fixed drawing scale and neutral stance. Units are illustration coordinates.
let figureView='front', clothed=true, showStart=false;
function portrait(shape,id,view){
 const {shoulders:s,chest:c,arms:a,definition:d,projection:p,waist:w,hips:h}=shape;
 const line=(curve,width=1.65,opacity=1)=>`<path d="${curve}" stroke-width="${width}" opacity="${opacity}"/>`;
 const edge=curve=>line(curve,2.7);
 const detail=curve=>d<.08?'':line(curve,1.7,d);
 const mirror=part=>part+`<g transform="scale(-1 1)">${part}</g>`;
 function front(){
  const shoulder=85+15*s, armpit=56+5*c, arm=12+10*a;
  const waist=46+31*w, belly=49+22*w+5*p, hip=58+12*h;
  const head=edge('M0 59 C18 59 31 71 26 101 Q34 91 30 109 Q29 116 25 115 Q23 130 8 137 Q4 138 0 138 M23 122 L23 148')
   +line('M0 73 Q25 68 25 85 M27 104 L25 110 M23 148 Q22 160 11 166 M0 147 Q11 147 17 137',1.7,p);
  const body=edge(`M23 148 Q43 158 ${shoulder-32} 170
   C${shoulder-6} 174 ${shoulder+4} 196 ${shoulder} 224
   C${shoulder+9} 250 ${shoulder+3+arm*.3} 260 ${shoulder+9} 274
   C${shoulder+20+arm*.35} 310 100 346 106 374
   L108 403 L102 421 Q88 433 82 429 Q79 427 91 418 L93 402
   Q89 401 89 412 Q83 419 81 411 Q80 393 90 377
   C91 344 ${shoulder-arm-5} 336 ${shoulder-arm} 283
   Q${shoulder-arm-10} 274 ${armpit} 225
   C${armpit-2} 241 ${waist-3} 262 ${waist-3} 279
   C${waist-3} 296 ${belly+5} 307 ${hip-2} 337`)
   +line(`M${armpit+2} 207 C${armpit+12} 242 37 ${252+9*c} 3 ${232-7*c}
    M41 230 a2.5 1.6 0 1 0 5 0 a2.5 1.6 0 1 0 -5 0
    M${shoulder-arm} 283 q6 5 10 -5 M91 418 l-7 6 M99 403 l-4 16 -11 8 M104 405 l-5 15
    M${belly-3} 329 Q${belly-9} 340 38 345`)
   +detail(`M4 179 Q13 170 40 171 M2 172 L15 142
    M0 207 V225 M${shoulder-28} 170 C${shoulder-52} 175 ${armpit+16} 201 ${armpit} 223
    M${armpit+3} 220 Q76 221 82 235 M${shoulder-3} 222 q-9 26 -3 43
    M${shoulder-arm} 283 q12 18 3 48 M${armpit-3} 244 L45 269
    M48 257 l-7 15 M46 276 L39 287 M1 238 V250 M2 258 V291
    M3 248 C13 247 26 260 33 249 M4 270 Q31 278 32 264
    M3 292 Q25 300 31 282 M34 282 L22 329 M${hip-3} 315 Q38 318 26 341`);
  const legs=edge(`M67 ${clothed?475:469} Q58 506 61 523 C84 572 60 590 61 650 M13 ${clothed?478:469} C16 512 28 513 26 537 Q23 572 32 588 Q43 620 41 651`)
   +line('M16 494 Q28 520 40 500 M49 501 Q61 510 48 516 M55 518 Q49 541 34 523 M38 555 L45 594')
   +detail('M60 485 Q52 498 53 535 M32 537 Q43 557 46 603');
  const shoes=edge('M40 653 Q50 630 62 649 L74 679 Q87 701 67 699 L49 699 Q32 700 40 653 Z')
   +line('M40 657 Q52 646 66 656 M42 662 Q54 654 67 662 M43 667 Q55 659 69 667 M45 673 Q56 666 70 673 M43 681 Q57 673 74 680 M39 688 Q51 699 57 690 Q73 698 78 690');
  const bare=edge('M61 650 Q65 666 77 680 Q83 689 74 690 Q68 696 59 695 Q41 702 42 689 L41 651')
   +line('M55 696 l-2 -9 M63 694 l-3 -8 M70 692 l-4 -7 M45 658 Q51 665 60 658');
  const lower=clothed?edge(`M0 356 Q33 356 ${hip-2} 337 L${hip} 348 Q73 369 75 472 Q42 488 8 476 L0 418 M0 364 Q32 365 ${hip} 348`)+shoes:
   edge(`M${hip-2} 337 C${hip+13} 372 78 427 67 469 M0 400 C6 405 9 451 13 469`)
   +line(`M${hip-7} 350 Q32 365 15 387 M59 398 Q62 426 51 454`)
   +detail('M13 398 Q34 426 29 474 M48 390 Q42 437 37 455')+bare;
  return mirror(head+body+lower+legs)+line('M-3 317 a3 2 0 1 0 6 0 a3 2 0 1 0 -6 0');
 }
 function side(){
  const chest=38+10*c, back=-42-17*s, belly=23+36*w+32*p, hip=34+19*h;
  const reach=12+27*a, elbow=7+19*a;
  const head=edge('M-23 123 C-62 60 28 41 34 85 L37 96 Q35 100 42 109 Q44 115 37 115 L38 122 L36 125 Q40 142 23 138 Q13 153 18 171 M-23 123 Q-20 139 -29 150')
   +line('M31 77 Q8 70 12 88 L5 100 L0 101 C-5 88 -18 102 -6 114 Q-3 117 0 115 M-23 123 Q-16 120 -12 111 M23 138 Q6 132 2 123')
   +line('M23 138 Q18 157 2 132',2,p)+detail('M-13 145 L7 171 M-1 124 L10 162');
  const torso=edge(`M-29 150 Q${back-12} 192 ${back} 224 Q${back+2} 236 -43 254
   M-39 288 C-40 304 ${-hip-10} 321 ${-hip} 338
   M18 171 C30 189 ${chest+15} 211 ${chest} 234
   C${chest+6} 255 ${belly+19} 311 ${hip+3} 354`)
   +line(`M${chest} 234 Q${chest-13} 244 ${reach-2} 233 M${chest-9} 227 a2 1.5 0 1 0 4 0 a2 1.5 0 1 0 -4 0`)
   +detail(`M${chest+4} 247 Q${chest} 259 21 250 M${belly+8} 269 Q26 279 22 266
    M${belly+9} 292 Q30 302 23 290 M20 312 Q33 313 ${hip-4} 337 M${reach-3} 191 Q${reach+3} 205 ${reach-4} 216`);
  const arm=edge(`M-21 168 C${reach-8} 160 ${reach+9} 207 ${reach-13} 229
    Q${reach-18} 262 ${-19+elbow} 281 C${-9+elbow} 302 0 338 22 381
    Q35 399 30 419 Q26 434 20 430 Q14 437 11 430 Q4 434 6 425 Q-1 429 2 417 Q-3 399 -1 381
    Q-32 327 -34 295 C-39 288 -43 263 -44 248 Q${-47-10*a} 220 ${-44-4*a} 208`)
   +line('M-27 276 q0 12 7 21 M6 425 l3 -16 M11 430 q7 -7 5 -24 M20 430 q7 -11 4 -24')
   +detail('M-48 209 Q-47 168 -21 168 M-44 208 Q-13 220 -13 246 M-43 234 Q-27 246 -35 271 M-33 285 Q-9 304 -8 328 M-27 296 Q-24 324 -14 350');
  const legs=edge('M-41 473 Q-39 485 -36 505 C-35 524 -61 549 -47 587 Q-40 614 -41 655 M16 479 Q13 496 10 510 C-19 550 2 548 -9 601 Q-14 633 -10 646')
   +line('M12 489 L-6 506 M-7 509 L-5 531 M-31 499 Q-27 515 -31 524')
   +detail('M-13 538 C-10 578 -29 573 -31 612 M-46 570 Q-44 586 -37 590');
  const lower=clothed?edge(`M${-hip} 338 L${-hip-3} 346 Q-74 377 -46 421 L-45 474 L-18 473 L26 481 Q51 384 ${hip+3} 354
    M${-hip} 338 L-25 342 M12 345 L${hip+3} 354 M${-hip-3} 346 L-21 352 M16 354 L${hip+4} 363`)
   +line('M-18 473 L-11 390 M-46 421 l6 -13')
   +edge('M-41 655 Q-31 676 -10 646 Q-5 638 0 655 Q20 673 47 676 C67 684 35 706 -13 696 Q-57 701 -50 682 L-45 657 Z')
   +line('M-49 682 Q-33 690 -21 685 Q38 700 52 683 M-46 665 L-26 678 Q-8 657 1 661 M-2 654 l-5 8 M5 659 l-5 8 M12 664 l-5 8 M21 668 l-5 8 M29 672 l-5 8'):
   edge(`M${-hip} 338 C${-hip-31} 401 -40 399 -41 473 M${hip+3} 354 C${hip-7} 370 33 438 16 479
    M-41 655 Q-57 692 -34 692 L43 692 Q58 689 43 682 Q1 672 -10 646`)
   +line('M-47 406 Q-35 410 -23 403 M21 395 Q28 414 16 448 M-10 655 Q-21 659 -15 669 M34 680 l-3 8')
   +detail('M-31 411 Q-26 438 -28 458 M8 411 Q11 449 4 471');
  return head+torso+arm+legs+lower;
 }
 const title=id==='goal'?'Goal':id==='start'?'Starting':'Recorded';
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-133 39 266 678" fill="none" stroke="#ff414e" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${title} ${clothed?'clothed':'unclothed'} build, ${view} view">${view==='front'?front():side()}</svg>`;
}

function physiques(){
 const f=current.figures;
 if(!f)return '';
 const base=f.baseline,history=showStart&&base;
 const label=day===today?'Current':'As of '+short(day);
 const tabs=['front','side'].map(v=>`<button type="button" data-do="pose-${v}" aria-pressed="${v===figureView}" class="${v===figureView?'on':''}">${v==='side'?'Side':'Front'}</button>`).join('');
 const panel=(title,shape,id)=>`<figure><figcaption>${title}</figcaption>${portrait(shape,id,figureView)}</figure>`;
 const stats=[['waist','Abdomen','cm'],['hips','Hips','cm'],['weight','Weight','kg']].map(([k,label,unit])=>{
  const r=f.readings[k],initial=base?.readings[k];
  const change=history&&initial&&r?`<small>Start · ${reading(initial.value,unit)}</small>`:'';
  return r?`<div><small>${label}</small><b>${reading(r.value,unit)}</b><small>${short(r.date)}</small>${change}</div>`:'';
 }).join('');
 return `<section class="wide physiques">${head('Body','Physique','<div class="seg">'+tabs+'</div>')}
 <div class="seg attire" role="group" aria-label="Clothing">${['Clothed','Unclothed'].map((label,i)=>`<button type="button" data-do="dress-${i}" aria-pressed="${clothed===!i}" class="${clothed===!i?'on':''}">${label}</button>`).join('')}</div>
 ${base?`<div class="seg attire" role="group" aria-label="Compare builds">${['Current vs goal','Start vs current'].map((text,i)=>`<button type="button" data-do="build-${i}" aria-pressed="${showStart===!!i}" class="${showStart===!!i?'on':''}">${text}</button>`).join('')}</div>`:''}
 <div class="pair">${history?panel('Start · '+short(base.date),base.shape,'start')+panel(label,f.shape,'recorded'):panel(label,f.shape,'recorded')+panel('Goal',f.goal,'goal')}</div>
 <div class="readings">${stats}</div>
 <p>Illustration based on ${short(f.study)} proportions and the latest measurements through ${short(day)}. The goal stays fixed.</p></section>`;
}
function body(){
 const e=current.review.evidence.body;
 const entries=current.series.slice(-span).flatMap(r=>r.measurements.map(m=>({...m,date:r.date}))).reverse();
 const readings=Object.values(current.selected.answers?.measurements||{});
 const extra=readings.map(r=>`<div class="line"><span>${r.form==='fast'?'Fasting':'Hips'}</span><b>${num(r.value)} ${esc(r.unit)}</b></div>`).join('');
 return physiques()+graph()+`<section>${head('waist','Weekly change')}<small>Comparable readings over 28 days</small>
 ${['weight','waist'].map(k=>`<div class="line"><span>${k==='weight'?'Weight':'Abdomen'}<br><small>${esc(e[k].conditions?.site||e[k].status.replaceAll('_',' '))}</small></span><b>${e[k].per_week==null?'—':displayValue(e[k].per_week,e[k].unit).toFixed(2)+' '+displayUnit(e[k].unit)+' / wk'}</b></div>`).join('')}
 <p>The chart shows daily averages. Weekly rates use readings taken under matching conditions.</p></section>
 <section class="wide">${head('weight','Measurements')}<div>${extra}${entries.map(m=>`<div class="line"><span>${short(m.date)} · ${esc(m.conditions.site||m.kind)}</span><b>${reading(m.value,m.unit)}</b></div>`).join('')||(extra?'':'<p>No readings yet.</p>')}</div></section>`
}
// Earned training days in the loaded journal, through the selected date.
function trainingCase(){
 const earned=[];
 for(const date of dates){
  if(date>day)break;
  const sessions=days[date].selected.day.entries.filter(e=>e.kind==='exercise');
  if(sessions.length)earned.push({date,sessions});
 }
 if(!earned.length)return '';
 earned.reverse();
 const marks={
  climb:['#9cd8ff','M2 19 10 5l4 7 2-3 6 10H2Z M7 11l3 2 3-2'],
  power:['#ff936e','M14 2 4 14h7l-1 8 10-13h-7Z'],
  bars:['#ffd480','M3 5h18 M5 5v15 M19 5v15 M9 5v5m6-5v5 M9 10l3 4 3-4 M12 14v4m-3 3 3-3 3 3'],
  lift:['#d4b6ff','M2 12h20 M5 7v10 M8 5v14 M16 5v14 M19 7v10'],
  star:['#87e3c6','M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z']
 };
 const badge=({date,sessions},i)=>{
  const title=sessions.map(e=>e.description||'Workout').join(' · ');
  const [tone,path]=/calisthen/i.test(title)?marks.bars:/crossfit|emom/i.test(title)?marks.power:
    /walk|incline|treadmill|hik/i.test(title)?marks.climb:/strength|lift/i.test(title)?marks.lift:marks.star;
  return `<button type="button" class="earned" style="--metal:${tone}" aria-label="${esc(short(date)+' · '+title)}" aria-pressed="${i===0}">
   <svg viewBox="0 0 60 66" aria-hidden="true">
    <path fill="currentColor" d="M11 2h14l10 20H21zM35 2h14L39 22H25z"/>
    <path fill="#17151a" opacity=".6" d="M16 2h4l10 20h-4zM40 2h4L34 22h-4z"/>
    <path fill="currentColor" d="M30 12 53 25v26L30 64 7 51V25Z"/>
    <path fill="#101016" opacity=".32" d="M7 25l23 13V64L7 51zm46 0v26L30 64V38z"/>
    <path fill="#19191e" d="M30 17 49 28v20L30 59 11 48V28Z"/>
    <path fill="currentColor" opacity=".13" d="M30 17 49 28v20L30 59 11 48V28Z"/>
    <path transform="translate(17 25) scale(1.08)" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" fill="none" d="${path}"/>
   </svg><span>${esc(short(date))}</span></button>`;
 };
 const group=(from,to)=>'<div class="medals">'+earned.slice(from,to).map((r,i)=>badge(r,from+i)).join('')+'</div>';
 return `<section class="training-case" aria-label="Workout collection">
 <div class="row"><h2>Training medals</h2><small>${earned.length} ${earned.length===1?'day':'days'}</small></div>
 <div class="medal-period">${esc(short(dates[0]))} – ${esc(short(day))}</div>
 ${group(0,5)}
 ${earned.length>5?'<details><summary>Earlier medals ('+(earned.length-5)+')</summary>'+group(5)+'</details>':''}
 <div class="medal-info" aria-live="polite"></div></section>`;
}
function mountTrainingCase(){
 const card=$('.training-case');
 if(!card)return;
 const buttons=card.querySelectorAll('.earned');
 const select=button=>{
  for(const b of buttons)b.setAttribute('aria-pressed',String(b===button));
  card.querySelector('.medal-info').textContent=button.getAttribute('aria-label');
 };
 for(const button of buttons)button.onclick=()=>select(button);
 const older=card.querySelector('details');
 if(older)older.ontoggle=()=>{if(!older.open&&older.querySelector('[aria-pressed=true]'))select(buttons[0])};
 select(buttons[0]);
}
function layout(){
 const stack=content=>'<div class="stack">'+content+'</div>';
 if(page==='Body')return body();
 if(page==='Coach')return coach(true);
 if(page==='Journal')return stack(trainingCase()+margins()+journal(true))+stack(recovery());
 const water=`<section class="water-card" aria-label="Water">${waterSummary(current.selected.day.entries,true)}</section>`;
 return stack(nutrition()+water)+graph();
}
function render(){
 $('nav').innerHTML=['Today','Body','Journal','Coach'].map(n=>btn(n,n,icon(n)+n,n===page?'on':'')).join('');
 $('#session').innerHTML=reader&&sample?btn('logout','Exit sample','Exit sample','link'):(demo?'<span class="demo">Sample data</span>':btn('refresh','Refresh',icon('refresh'))+(reader&&remembered?btn('logout','Forget this device','Forget device','link'):btn('logout','Lock journal',icon('lock'))));
 $('#app').innerHTML=`<div class="title"><h1>${page==='Today'&&(reader||day!==today)?'Daily':page}</h1><div class="controls">
 ${btn('prev','Previous day',icon('left'),'',(reader||demo)&&day===dates[0])}<input aria-label="Journal date" type="date" value="${day}" max="${today}" min="${dates[0]||'1900-01-01'}">${btn('next','Next day',icon('right'),'',day===today)}</div></div>
 ${reader?'<p class="snapshot">Read only · '+connectionStatus()+'</p>':''}<div class="grid">${layout()}</div>`;
 $('.controls input').onchange=e=>load(e.target.value);
 inspect();
 mountTrainingCase();
 mountPool();
}


document.addEventListener('click',async e=>{
 const action=e.target.closest('button')?.dataset.do;if(!action||saving)return;
 if(['Today','Body','Journal','Coach'].includes(action)){page=action;render();scrollTo(0,0)}
 if(['weight','waist'].includes(action)){metric=action;siteChoice=null;render()}
 if(action.startsWith('range')){span=Number(action.slice(5));render()}
 if(action==='build-0'||action==='build-1'){showStart=action==='build-1';render()}
 if(action==='dress-0'||action==='dress-1'){clothed=action==='dress-0';render()}
 if(action==='pose-side'||action==='pose-front'){figureView=action.slice(5);render()}
 if(action==='prev'||action==='next')load(shift(action==='prev'?-1:1));
 if(action==='logout')await (reader?forget():lock());
 if(action==='refresh')await refresh();

});
restore();
