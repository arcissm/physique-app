"use strict";
const $=s=>document.querySelector(s);
const reader=true, demo=false, saving=false;
let sample=false;
let days, dates=[], today, day, current, key, timer, siteChoice=null;
let page='Today', metric='weight', span=28, request=0, updated='';
// Only the authenticated, decrypt-only CryptoKey is persisted. No journal cache.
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
  if(saved.extractable!==false||saved.algorithm.name!=='AES-GCM'||saved.algorithm.length!==256||
     saved.usages.length!==1||saved.usages[0]!=='decrypt')throw Error();
  await refresh(saved);
 }catch{
  if(id===request)$('.login p[role]').textContent='Device storage unavailable. Use your recovery key.';
 }
}
async function forget(){
 if(sample||!remembered)return lock();
 if(!window.confirm('Forget this device? You’ll need your recovery key to open Physique again.'))return;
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
 request++;sample=false;
 days=current=key=day=today=siteChoice=null;
 dates=[];page='Today';updated='';
 $('nav').innerHTML=$('#session').innerHTML=$('#message').textContent='';
 $('#app').innerHTML='<form class="login"><h1>Physique</h1><p>Read-only dashboard</p><label>Dashboard key<input type="password" name="key" autocapitalize="none" spellcheck="false" autocomplete="current-password" required></label><label class="trust"><input type="checkbox" name="remember">Remember this device</label><p>Anyone using this unlocked device can open your journal if remembered. Keep your key in a password manager for recovery.</p><button class="primary">Unlock</button><p role="alert"></p><section class="try"><button type="button" class="link" data-do="sample">Explore sample data →</button><p>Fictional records. No key needed.</p></section></form>';
 if(remembered)showForget();
 $('.login').onsubmit=async e=>{
  e.preventDefault();
  const secret=e.target.elements.key.value.trim();
  const persist=e.target.elements.remember.checked;
  e.target.elements.key.value="";
  const id=++request;
  try{
   const raw=Uint8Array.from(atob(secret),c=>c.charCodeAt(0));
   if(raw.length!==32)throw Error();
   const candidate=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
   if(id===request)await refresh(candidate,persist?"save":"delete");
  }catch{if(id===request)$('.login p[role]').textContent='Invalid dashboard key.'}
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
 if(e.target.closest('button')?.dataset.do==='sample')openSample();
});
async function refresh(candidate=key,action){
 if(!candidate)return;
 const id=++request;
 try{
  const result=await fetch('./journal.bin',{cache:'no-store',credentials:'omit',redirect:'error'});
  if(result.status===404&&!current&&id===request){
   $('.login p[role]').textContent='No encrypted snapshot has been published yet.';
   return;
  }
  if(!result.ok)throw Error();
  const blob=new Uint8Array(await result.arrayBuffer());
  const version=blob.slice(0,9);
  if(new TextDecoder().decode(version)!=='PHYSIQUE1')throw Error();
  const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:blob.slice(9,21),additionalData:version},candidate,blob.slice(21));
  const data=JSON.parse(new TextDecoder().decode(decoded));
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
  if(current){updated='Refresh failed · '+updated.replace(/^Refresh failed · /,'');render()}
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
 fire:'M12 2c1 6-5 7-4 12-2-1-2-3-2-4-6 11 9 16 13 7 2-5-2-10-3-11 1 4-1 5-1 5 0-5-3-9-3-9Z',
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


function nutrition(){
 const m=current.selected.nutrition.metrics, cal=m.calories_kcal;
 const frac=x=>x.target>0 && x.known_sum!=null?Math.min(1,x.known_sum/x.target):0;
 const ring=`<div class="ring"><svg viewBox="0 0 200 200" aria-hidden="true">
 <circle cx="100" cy="100" r="97" fill="none" stroke="#615457"/>
 <circle cx="100" cy="100" r="87" fill="none" stroke="#33282b" stroke-width="10"/>
 <circle cx="100" cy="100" r="87" fill="none" stroke="var(--signal)" stroke-width="10" transform="rotate(-90 100 100)" pathLength="100" stroke-dasharray="${frac(cal)*100} 100"/>
 <circle cx="100" cy="100" r="75" fill="none" stroke="#a69c99" stroke-width="5" pathLength="120" stroke-dasharray=".32 1.68"/>
 <path fill="var(--ink)" d="M96 1h8l-4 9zM96 199h8l-4-9zM1 96v8l9-4zM199 96v8l-9-4z"/>
 </svg><div class="center">${icon('fire')}<strong>${num(cal.known_sum)}</strong><small>${cal.target?'of '+num(cal.target)+' kcal':'kcal logged'}</small></div></div>`;
 const bars=[['protein_g','Protein','signal'],['carbohydrates_g','Carbs','blue'],['fat_g','Fat','ink']].map(([key,name,color])=>{
  const x=m[key];return `<div class="${color}"><div class="row"><b>${name}</b><span>${num(x.known_sum)}<small>${x.target?' / '+num(x.target):''} g${x.missing_items?'*':''}</small></span></div><div class="track"><i style="width:${frac(x)*100}%;background:var(--${color})"></i></div></div>`;
 }).join('');
 const left=cal.remaining_from_logged, closed=current.selected.day.status==='complete';
 const partial=['calories_kcal','protein_g','carbohydrates_g','fat_g'].some(k=>m[k].missing_items);
 const caption=left==null?(cal.missing_items?'Some calories unknown':'No remaining estimate'):
   '<b>'+num(Math.abs(left))+' kcal</b> '+(left<0?'over target':'remaining');
 return `<section class="nutrition">
 ${head('food','Nutrition','<span class="pill">'+(closed?'Complete':'Open')+'</span>')}
 <div class="fuel">${ring}<div class="macros">${bars}</div></div>
 <div class="row foot"><span>${caption}</span><span>${partial?'* Partial totals':current.selected.nutrition.estimated_items+' estimated items'}</span></div>
 </section>`;
}
function graph(){
 const rows=current.series.slice(-span), unit=metric==='weight'?'kg':'cm';
 const sites=[...new Set(rows.flatMap(r=>r.measurements.filter(m=>m.kind===metric).map(m=>m.conditions.site||'unspecified')))];
 const site=sites.includes(siteChoice)?siteChoice:sites.at(-1);
 const points=rows.map(r=>{const vals=r.measurements.filter(m=>m.kind===metric&&(m.conditions.site||'unspecified')===site).map(m=>m.value);return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null});
 const valid=points.filter(v=>v!=null), last=valid.at(-1), diff=valid.length>1?last-valid[0]:null;
 const low=Math.floor((Math.min(...valid)-.1)*2)/2, high=Math.ceil((Math.max(...valid)+.1)*2)/2;
 const x=i=>6+365*i/(points.length-1),y=v=>12+128*(high-v)/(high-low);
 const ticks=[0,.5,1].map(p=>`<path d="M5 ${12+p*128}H372" stroke="var(--line)" stroke-dasharray="3 4"/><text x="409" y="${16+p*128}" text-anchor="end" fill="var(--sub)" font-size="11">${num(high-p*(high-low))}</text>`).join('');
 let path='',area='';
 points.forEach((v,i)=>{
  if(v==null)return;
  if(points[i-1]==null){path+=' M';area+=' M'+x(i)+' 141 L'}else{path+=' L';area+=' L'}
  path+=x(i)+' '+y(v);area+=x(i)+' '+y(v);
  if(points[i+1]==null)area+=' L'+x(i)+' 141 Z';
 });
 const dots=points.map((v,i)=>v==null?'':`<circle cx="${x(i)}" cy="${y(v)}" r="${points.slice(i+1).some(p=>p!=null)?2.3:4.5}" fill="var(--accent)" stroke="var(--panel)" stroke-width="1"/>`).join('');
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
 const label=short(r.date)+' · '+(points.map(m=>num(m.value)+' '+m.unit).join(', ')||'No entry');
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
 return `<section class="margins">${head('Journal','In the margins',reader?'':btn('note','Add note',icon('plus')+' Note','link'))}
 ${demo?'<small>Sample journal · New notes last until reload.</small>':''}
 ${notes.length?thread(notes[0]):'<p>No notes today. A rare moment of peace.</p>'}
 ${notes.length>1?'<details><summary>Earlier notes ('+(notes.length-1)+')</summary>'+notes.slice(1).map(thread).join('')+'</details>':''}</section>`;
}


function journal(full=false){
 const list=current.selected.day.entries;
 const items=full?list.filter(e=>!isNote(e)):list.filter(e=>e.kind==='food');
 const lines=items.map(e=>{
  const text=e.kind==='food'?num(e.nutrition?.calories_kcal)+' kcal':e.recovery?.sleep_minutes?duration(e.recovery.sleep_minutes):e.amount?num(e.amount)+' '+e.unit:'';
  return `<div class="line"><div class="data"><span class="badge ${e.kind}">${icon(e.kind)}</span><div><b>${esc(e.description)}</b><small>${esc(e.accuracy)} · ${esc(e.source)}</small></div></div><b class="amount">${text}</b></div>`
 }).join('');
 const action=full?(!reader&&!demo?btn('add','Add entry',icon('plus')+' Add','primary'):''):btn('Journal','Open journal','View journal '+icon('right'),'link');
 const done=current.selected.day.status==='complete';
 return `<section>${head('Journal',full?'Activity log':'Food log',action)}<div>${lines||'<div class="empty">No entries yet</div>'}</div>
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
 const rate=ready?row.per_week:0;
 const value=ready?(rate>0?'+':'')+rate.toFixed(2):'—';
 const context=ready?row.days+' days measured · '+short(row.first)+' – '+short(row.last):
   row.status==='multiple_series'?'Several sets of readings use different conditions.':'Waiting for comparable readings.';
 return `<div class="pace"><b>${label}</b><strong>${value} <small>${ready?esc(row.unit)+' / week':''}</small></strong><small>${context}</small></div>`;
}
function coach(full=false){
 const r=current.review,e=r.evidence,cal=e.calibration;
 const status={observe:'Keep observing',review:'Review changes',hold:'Hold steady',compare:'Compare intake'};
 const messages=r.findings.map(f=>`<h3>${esc(f.message)}</h3><p>${esc(f.limitation)}</p>`);
 const first=messages[0]||'<h3>No clear change to flag yet.</h3><p>The review compares weight, waist and training across four weeks.</p>';
 if(!full)return `<section class="coach">${head('Coach','Coach',btn('Coach','Review evidence','See evidence '+icon('right'),'link'))}${first}</section>`;
 const periods=short(r.start)+' – '+short(shift(-14))+' vs '+short(r.split)+' – '+short(r.end);
 const comparison=(label,a,b)=>`<div class="compare"><span>${label}</span><span>${a}</span><span aria-hidden="true">→</span><b>${b}</b></div>`;
 const dates=`<small>${periods}</small>`;
 const coverage=e.intake.usable_days;
 const liftRows=e.lifts.map(l=>comparison(esc(l.name)+' × '+l.reps,num(l.previous_kg)+' kg',num(l.current_kg)+' kg')).join('');
 const nights=e.sleep.map(s=>s.night_minutes);
 return `<section class="wide verdict">
 <div class="row"><b>${status[r.decision]}</b><small>${short(r.start)} – ${short(r.end)} · 28 days</small></div>
 ${first}
 <div class="rates">${pace('Waist',e.body.waist)}${pace('Weight',e.body.weight)}</div>
 <div class="row coverage"><b>Intake coverage</b><span>${coverage} / 28 days</span></div>
 <div class="meter" aria-hidden="true"><i style="width:${coverage/28*100}%"></i></div>
 <p>Only complete days with calories for every food count toward the average.</p>
 ${messages.length>1?messages.slice(1).join(''):''}
 <details><summary>How the weekly changes are measured</summary><p>Each trend needs at least four days of comparable readings spanning two weeks or more, including one in the last week. We average same-day readings and use the median weekly change across pairs of days.</p></details>
 </section>
 <section class="report">${head('food','Calories')}
 <div class="stats">${stat('Daily average',num(e.intake.mean_kcal))}${stat('Est. maintenance',num(cal.maintenance_kcal))}</div>
 <p>Both are in kcal per day. Maintenance is the intake that would keep weight roughly stable.</p>
 ${cal.maintenance_kcal==null?'<h3>Why there’s no estimate yet</h3><ul>'+cal.reasons.map(k=>'<li>'+esc(reasons[k]||'More comparable records are needed.')+'</li>').join('')+'</ul>':'<p>Weight, waist and logged training were steady enough to use average intake as a provisional estimate.</p>'}
 </section>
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
 return `<section>${head('observation','Recovery & training')}<div class="stats">${stat('Night sleep',duration(s.night_minutes))}${stat('Naps logged',num(s.nap_count))}${stat('Total sleep',s.sleep_hours==null?'—':duration(s.sleep_hours*60))}${stat('Sessions logged',num(t.sessions))}</div></section>`;
}
// Both views share a fixed drawing scale and neutral stance. Units are illustration coordinates.
let figureView='front';
function portrait(shape,id,view){
 const {shoulders:s,chest:c,arms:a,definition:d,projection:p,waist:w,hips:h}=shape;
 const W=33+25*w,H=40+15*h,C=46+11*c,S=55+11*s,A=12+11*a;
 const tint=id==='goal'?'#ff4955':'#babdcb';
 const paint=name=>'url(#'+id+'-'+name+')';
 const path=(line,fill,opacity=1,edge='none',width=.8)=>
  `<path d="${line}" fill="${fill}" opacity="${opacity}" stroke="${edge}" stroke-width="${width}" stroke-linejoin="round"/>`;
 const ink='#100f16',light='#fff3dc',rim='#fb4552',skin=paint('bronze'),shade=paint('shadow');
 const mirror=part=>part+'<g transform="scale(-1 1)">'+part+'</g>';
 const gradient=(name,colors)=>`<linearGradient id="${id}-${name}">${colors.map((color,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${color}"/>`).join('')}</linearGradient>`;
 const defs=`<defs>${gradient('bronze',['#663039','#ae8274','#dbb59a','#ebc6a8','#997164','#422530'])}
 ${gradient('shadow',['#311e27','#795048','#b78872','#5c3737'])}
 ${gradient('fabric',['#0c0d13','#393743','#1d1c24','#101017','#40323a','#09090f'])}
 <radialGradient id="${id}-halo"><stop stop-color="#9b1c2d"/><stop offset="1" stop-color="#170e13"/></radialGradient></defs>`;
 const stand=`<rect x="-108" width="216" height="290" fill="${paint('halo')}"/>
 <circle cy="109" r="91" fill="none" stroke="#f44a52" stroke-opacity=".4" stroke-width=".6"/>`+
 mirror(path('M2 16H40L89 65V270M2 21H38L85 68V270M2 26H36L81 71V270','none',.28,'#ff8585',.65))+
 [88,130,188,216].map(y=>path('M-104 '+y+'H104','none',.22,tint,.7)).join('');
 function front(){
  const arm=`M${C-10} 91 Q${S+A-1} 71 ${S+A} 108 C${S+A+1} 119 ${S+A-2} 120 ${S+A+1} 131 Q${S+A+6} 143 ${S+15} 166 C${S+23} 184 83 207 82 228 L87 247 L84 261 L76 264 L68 257 L69 244 Q64 252 63 244 L69 225 Q${S-5} 194 ${S-5} 177 L${S-5} 164 Q${S-A-9} 144 ${C-1} 116Z`;
  const limb=path(arm,skin,1,ink)+
   path(`M${S+A-3} 111Q${S+4} 85 ${C-6} 105Q${S} 72 ${S+A-3} 111`,light,.48)+
   path(`M${C} 118Q${S-9} 104 ${S+A-1} 120 Q${S} 114 ${S-3} 135 L${C} 129Z`,ink,.48)+
   path(`M${S+A-4} 123Q${S-10} 129 ${S+4} 160Q${S+17} 152 ${S+A-4} 123`,light,.21+.25*a)+
   path(`M${S+12} 155Q${S-3} 186 78 221L72 217Q${S-4} 177 ${S+12} 155`,ink,.47)+
   path('M69 226L79 230 73 243 75 259 68 255 70 240 64 247Z',ink,.53)+
   path('M84 244L80 258M80 243L77 257M75 244L74 255','none',.52,ink);
  const outline=`L16 52 Q15 69 24 73 L${S-4} 84 Q${S-14} 98 ${C} 118 C${C+3} 137 ${W-8} 149 ${W-4*p} 169 S${W+9*p} 197 ${H-2} 217 L${H} 244`;
  const torso=path(`M0 51${outline} H${-H} L${2-H} 217 C${-W-9*p} 197 ${8-W} 189 ${4*p-W} 169 S${-C-3} 137 ${-C} 118 Q${14-S} 98 ${4-S} 84 L-24 73 Q-15 69 -16 52Z`,skin,1,ink);
  const muscle=path(`M15 61L8 87 25 78 43 84 13 83 3 90Z`,ink,.32)+
   path(`M2 95Q24 82 ${C-6} 94L${C} 115Q${C-8} 132 7 128Q-1 120 2 95`,light,.22)+
   path(`M1 109Q1 129 17 126Q${C-6} 126 ${C-3} 109Q${C} 129 23 133L4 130Z`,ink,.22+.52*c)+
   path(`M${C-2} 113Q${C-16} 139 ${W-9} 170L${W-2} 153Q${W-4} 167 ${W-1} 175Q${W-17} 154 ${C-2} 113`,ink,.20+.23*d)+
   path(`M${C-18} 121q3 -2 6 0q-2 4 -6 0`,ink,.55)+
   [0,1,2].map(i=>`<g transform="translate(0 ${134+i*17}) scale(${1-i*.065} 1)">`+
    path('M2 2Q19 -4 22 7L19 12 3 11Z',light,.44*d)+
    path('M1 3L3 11Q17 10 22 14L5 14 0 18Z M26 5L38 -3 28 10Z',ink,.55*d)+'</g>').join('')+
   path(`M${W-1} 183 Q${W-9} 202 5 222 Q${W-18} 200 ${W-1} 183`,ink,.04+.65*d)+
   path(`M${W-2} 174Q${W+3} 202 4 209Q${W-6} 198 ${W-2} 174`,ink,.16*p)+
   path(`M${W+2} 186Q${W+7} 206 33 210Q${W} 203 ${W+2} 186`,ink,.47*p);
  const head=path('M-21 34Q-25 7 0 7Q25 7 21 34L24 32 21 45 18 46 16 55 6 64H-6L-16 55 -18 46 -21 45 -24 32Z',shade,1,ink)+
   path('M-21 33Q-26 6 0 6Q25 6 21 33L16 22 0 19 -16 22Z',ink)+
   path('M-17 29L0 33 18 27 13 42 5 46 11 50 4 58 -4 58 -13 47 -17 45Z',ink,.74)+
   path('M-17 26L-12 36 -16 38 -18 32ZM1 32L4 45 -2 44Z M-10 51L-5 57H4L-5 60Z M-14 31L-4 35 -11 34Z M6 35L15 31 11 34Z',light,.43);
  const shorts=path(`M${-H} 210 Q0 222 ${H} 210 L${H+8} 290H${-H-8}Z`,paint('fabric'),1,ink)+
   path(`M${-H} 211 Q0 223 ${H} 211 L${H} 222 Q0 234 ${-H} 222Z`,ink,1,'#756063')+
   mirror(path(`M${H-5} 224L${H} 290H${H-4}L${H-9} 225Z`,rim,.85)+path('M0 252L3 290H0ZM0 242L38 229 12 243 33 241 5 249Z',ink,.66)+path('M0 224L5 244','none',1,'#b0a49b',1.2));
  return mirror(limb)+torso+mirror(muscle)+path('M-2 185Q0 182 2 185L0 190Z',ink,.66)+head+shorts;
 }
 function side(){
  const B=26+15*w+17*p,T=32+15*c,R=26+10*w+6*p,G=36+12*h;
  const contour=`M-13 41 Q-12 63 -24 75 Q-45 90 -36 130 C-32 149 -24 164 -30 182 Q${-R-6} 200 ${-R} 217 L${B-6} 222 C${B+1} 207 ${B+3} 188 ${B-1} 175 C${B-4} 161 ${T-10} 141 ${T-6} 130 C${T+7} 124 ${T} 95 23 82 Q11 76 14 55Z`;
  const trunk=path(contour,skin,1,ink)+
   `<clipPath id="${id}-torso"><path d="${contour}"/></clipPath><g clip-path="url(#${id}-torso)">`+
   path(`M15 84 Q${T} 98 ${T-2} 122 Q32 131 8 128 Q26 111 15 84`,light,.28)+
   path(`M0 109Q11 132 ${T-3} 125Q${T-7} 137 5 129Z`,ink,.32+.44*c)+
   path(`M${T-4} 119l3 1 -2 3 -3 -1Z`,ink,.66)+
   path(`M${B-4} 176 Q${B+2} 200 ${B-9} 212 Q8 216 -29 207 Q${B-9} 213 ${B-4} 176`,ink,.13+.19*p)+
   path(`M${B} 185l-3 1 3 4Z`,ink,.6)+
   path(`M-25 170Q-9 181 -4 200 Q-25 185 ${-R} 206Z`,ink,p*.23)+
   path(`M-6 193L${B-6} 216Q11 213 -6 193 M9 139L28 145 12 149 25 159 6 155Z`,ink,.36*d)+
   [0,1,2].map(i=>path(`M12 ${133+i*16} l16 3 2 10 -10 -1Z`,light,.43*d)).join('')+'</g>';
  const skull=path('M-16 49Q-40 6 4 7Q26 7 24 31L23 34 29 42 24 44 23 51 21 60 15 61 1 57 -5 50Z',skin,1,ink)+
   path('M-17 50Q-29 31 -20 16 Q-9 -1 17 10Q25 14 25 21L6 20 1 35 -7 32 -8 43Z',ink)+
   path('M24 32L10 30 19 38 22 35ZM2 42L13 50 23 48 20 53 20 58 10 55Z',ink,.68)+
   path('M-2 37Q-9 29 -6 41L-2 43Z',shade);
  const pants=path(`M${-R} 209 Q0 219 ${B-4} 210 L${B-2} 233 44 290H-39Q${-G-10} 248 ${-R} 209`,paint('fabric'),1,ink)+
   path(`M${-R} 209Q0 219 ${B-4} 210L${B-3} 222Q0 231 ${-R-3} 221Z`,ink,1,'#716069')+
   path('M-11 226L-14 290H-10L-7 226Z',rim)+path('M-4 231L23 237 -5 243 24 242 0 266Z',ink,.6);
  const x=11+12*a,y=13+14*s;
  const limb=path(`M-28 126 Q${-y-19} 82 -9 83 C${y} 84 ${y-4} 111 ${x-4} 122 Q${x+1} 144 2 166 C6 183 -7 201 -6 225L1 242 -1 249 -6 244 -5 257 -12 262 -23 256 -26 242 -22 225 Q-31 181 -25 167 Q${-x-17} 140 -28 126`,skin,1,ink)+
   path(`M-29 113Q-26 78 0 87Q${y-3} 94 8 110Q-10 98 -29 113`,light,.41)+
   path(`M-28 114Q-7 104 ${x-5} 118L-7 121 -22 141 -18 119Z`,ink,.3+.19*s)+
   path(`M${x-6} 119Q${x+1} 149 -2 158Q-12 127 ${x-6} 119`,light,.37*a)+
   path('M-25 130L-16 148 -22 164 -12 153 -5 163 -21 168Z M-4 168L-12 194 -11 220 -17 195Z',ink,.38)+
   path('M-22 235L-18 253 -11 257M-18 238L-14 250 -8 254M-12 228L-6 243','none',.48,ink);
  return trunk+skull+pants+limb;
 }
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-104 0 208 290" role="img" aria-label="${id==='goal'?'Goal':'Recorded'} build, ${view} view">${defs+stand+(view==='front'?front():side())}</svg>`;
}
function physiques(){
 const f=current.figures;
 if(!f)return '';
 const tabs=['front','side'].map(v=>`<button type="button" data-do="pose-${v}" aria-pressed="${v===figureView}" class="${v===figureView?'on':''}">${v==='side'?'Side':'Front'}</button>`).join('');
 const panel=(title,shape,id)=>`<figure><figcaption>${title}</figcaption>${portrait(shape,id,figureView)}</figure>`;
 const stats=[['waist','Abdomen','cm'],['hips','Hips','cm'],['weight','Weight','kg']].map(([k,label,unit])=>{
  const r=f.readings[k];
  return r?`<div><small>${label}</small><b>${num(r.value)} ${unit}</b><small>${short(r.date)}</small></div>`:'';
 }).join('');
 return `<section class="wide physiques">${head('Body','Physique','<div class="seg">'+tabs+'</div>')}
 <div class="pair">${panel(day===today?'Current':'As of '+short(day),f.shape,'recorded')}${panel('Goal',f.goal,'goal')}</div>
 <div class="readings">${stats}</div>
 <p>Illustration based on ${short(f.study)} proportions and the latest measurements through ${short(day)}. The goal stays fixed.</p></section>`;
}
function body(){
 const e=current.review.evidence.body;
 const entries=current.series.slice(-span).flatMap(r=>r.measurements.map(m=>({...m,date:r.date}))).reverse();
 return physiques()+graph()+`<section>${head('waist','Weekly change')}<small>Comparable readings over 28 days</small>
 ${['weight','waist'].map(k=>`<div class="line"><span>${k==='weight'?'Weight':'Abdomen'}<br><small>${esc(e[k].conditions?.site||e[k].status.replaceAll('_',' '))}</small></span><b>${e[k].per_week==null?'—':num(e[k].per_week)+' '+e[k].unit+' / wk'}</b></div>`).join('')}
 <p>The chart shows daily averages. Weekly rates use readings taken under matching conditions.</p></section>
 <section class="wide">${head('weight','Measurements')}<div>${entries.map(m=>`<div class="line"><span>${short(m.date)} · ${esc(m.conditions.site||m.kind)}</span><b>${num(m.value)} ${m.unit}</b></div>`).join('')||'<p>No readings yet.</p>'}</div></section>`
}
function layout(){
 const stack=content=>'<div class="stack">'+content+'</div>';
 if(page==='Body')return body();
 if(page==='Coach')return coach(true)+margins();
 if(page==='Journal')return stack(margins()+journal(true))+stack(nutrition()+recovery());
 return nutrition()+graph()+stack(journal()+recovery())+stack(margins()+coach());
}
function render(){
 $('nav').innerHTML=['Today','Body','Journal','Coach'].map(n=>btn(n,n,icon(n)+n,n===page?'on':'')).join('');
 $('#session').innerHTML=reader&&sample?btn('logout','Exit sample','Exit sample','link'):(demo?'<span class="demo">Sample data</span>':btn('refresh','Refresh',icon('refresh'))+(reader&&remembered?btn('logout','Forget this device','Forget device','link'):btn('logout','Lock journal',icon('lock'))));
 $('#app').innerHTML=`<div class="title"><h1>${page==='Today'&&(reader||day!==today)?'Daily':page}</h1><div class="controls">
 ${btn('prev','Previous day',icon('left'),'',(reader||demo)&&day===dates[0])}<input aria-label="Journal date" type="date" value="${day}" max="${today}" min="${dates[0]||'1900-01-01'}">${btn('next','Next day',icon('right'),'',day===today)}</div></div>
 ${reader?'<p class="snapshot">Read only · '+(sample?'Sample data · Fictional records':'Updated '+esc(updated))+'</p>':''}<div class="grid">${layout()}</div>`;
 $('.controls input').onchange=e=>load(e.target.value);
 inspect();
}


document.addEventListener('click',async e=>{
 const action=e.target.closest('button')?.dataset.do;if(!action||saving)return;
 if(['Today','Body','Journal','Coach'].includes(action)){page=action;render();scrollTo(0,0)}
 if(['weight','waist'].includes(action)){metric=action;siteChoice=null;render()}
 if(action.startsWith('range')){span=Number(action.slice(5));render()}
 if(action==='pose-side'||action==='pose-front'){figureView=action.slice(5);render()}
 if(action==='prev'||action==='next')load(shift(action==='prev'?-1:1));
 if(action==='logout')await (reader?forget():lock());
 if(action==='refresh')await refresh();

});
restore();
