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
 const line=(curve,width=1.15,opacity=.85)=>`<path d="${curve}" stroke-width="${width}" opacity="${opacity}"/>`;
 const edge=curve=>line(curve,1.95,1);
 const detail=curve=>d<.08?'':line(curve,1.12,.92*d);
 const mirror=part=>part+`<g transform="scale(-1 1)">${part}</g>`;
 function front(){
  // Landmarks on one half of the torso, from the collar to the iliac crest.
  const neck=15+4*s, cap=68+18*s, bicep=68+22*a, pit=45+10*c;
  const hollow=30+22*w, belly=31+24*w+8*p, hip=37+16*h;
  const elbow=71+9*a, inner=54+7*s-5*a;
  const outline=edge(`M${neck} 9 Q${neck} 21 ${neck+8} 24
   C${neck+20} 30 ${cap-18} 30 ${cap-10} 37
   Q${cap+2} 45 ${cap} 64
   C${cap} 75 ${bicep+7} 85 ${elbow} 113
   C${elbow-1} 124 ${elbow+10} 131 ${elbow+8} 152 Q${elbow+7} 167 79 193
   M64 193 C63 170 ${inner-2} 154 ${inner+1} 132
   C${inner+3} 116 ${pit-3*a} 110 ${pit} 74
   M${pit} 74 C${pit+1} 97 ${hollow} 100 ${hollow} 122
   C${hollow} 139 ${belly} 149 ${belly} 160
   C${belly} 169 ${hip-3+5*p} 172 ${hip} 178 Q${hip*.55} 187 0 188`);
  const chest=line(`M5 39 Q20 34 30 35 T${cap-15} 39
   M${pit-7} 41 Q${pit-1} 47 ${pit} 62
   M${pit} 66 C${pit-4} ${80+10*c} 10 ${92+6*c} 3 ${79+3*c}`,1.36,.86)
   +line(`M${pit-18} 75 q2.5 2 5 0 M${neck-3} 19 Q13 27 8 32`,1,.64)
   +line(`M${cap-4} 62 Q${pit+8} 58 ${pit+2} 80 M${pit+5} 82 Q${pit+2} 102 ${inner+5} 117
    M${inner+7} 124 Q${elbow-3} 129 ${elbow} 158`,1.18,.35+.62*a);
  const abdomen=detail(`M${pit-7} 86 Q${pit-13} 89 25 101
   M${pit-20} 103 Q29 106 25 112 M${hollow-2} 123 Q24 142 27 154
   M${belly-1} 153 C${belly-4} 166 15 173 10 185
   M4 95 Q16 90 21 97 Q24 101 20 107 M18 108 Q9 106 4 109
   M21 112 Q23 120 19 124 M17 126 Q10 123 4 127
   M20 130 Q20 139 17 142 M14 144 Q9 141 5 143 M16 148 Q16 158 9 165`)
   +line(`M${belly-4} 151 Q${belly-2} 164 ${hip-11} 170 M${hip-18} 172 Q19 176 9 177`,1.1,p*.68);
  return mirror(outline+chest+abdomen)+line('M-2 148q2 -2 4 0q0 4 -2 4',1.35)+
   line('M0 51V75 M0 95Q-1 118 0 139',1,.74*d);
 }
 function side(){
  // Open arm position leaves the lower back and abdominal contour visible.
  const chest=29+17*c, rib=25+5*c+5*p, belly=23+17*w+17*p;
  const back=25+10*s, flank=22+12*w+6*p, hip=25+15*h;
  const cap=26+9*s, arm=16+11*a;
  // Meet the inside arm curve at its cubic midpoint to avoid crossing lines.
  const joinX=(3*arm-165)/8;
  return edge(`M12 9 Q10 23 19 30 C${chest-6} 41 ${chest+1} 62 ${chest} 75
   C${chest} 83 ${rib} 86 ${rib} 96
   C${rib+2*p} 112 ${belly} 127 ${belly} 149
   Q${belly} 163 ${belly-5*p} 180
   Q3 190 ${-hip} 177 Q${-flank-3} 175 ${-flank} 159
   C${-flank+13} 137 ${-back+7} 120 ${joinX} 96.375
   M-15 9 Q-15 21 -25 32 Q${-cap-9} 43 ${-cap-7} 60`)
   +edge(`M${-cap-7} 60 C${-cap-11} 76 ${-arm-29} 97 -54 114
    Q-65 129 -67 148 L-74 192
    M-59 192 Q-50 166 -41 146 Q-36 135 -34 122
    C-23 104 ${arm-22} 87 4 70`)
   +line(`M-25 33 Q3 25 6 56 Q4 75 -17 76 M-19 79 Q-21 96 -38 114
    M-38 120 Q-55 140 -56 159`,1.24,.55+.42*a)
   +line(`M4 69 Q10 91 ${chest-4} 82 M${chest-4} 75 l3 1`,1.35)
   +line(`M${belly-1} 147 l-2 2 2 1 M${belly-8} 165 Q19 180 3 172
    M${-flank+4} 157 Q-20 147 -7 160`,1.15,.84*p)
   +detail(`M4 87 Q10 95 21 96 M-3 98 Q4 105 14 106 M-6 109 Q0 115 12 118
    M${rib-4} 108 q-6 -2 -11 1 M${belly-2} 126 q-8 -3 -13 1
    M${belly-3} 143 q-7 -3 -12 0 M-19 147 Q-4 153 ${belly-13} 178
    M-12 116 Q-4 124 -4 144`);
 }
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-104 0 208 206" fill="none" stroke="#ff414e" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${id==='goal'?'Goal':'Recorded'} build, ${view} view">${view==='front'?front():side()}</svg>`;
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
