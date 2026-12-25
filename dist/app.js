'use strict';
const zones=Object.keys(places),names=['Tekkali · AP','Visakhapatnam · AP','Chennai · TN','Nellore · AP'];
const examples={Titli:['Tekkali','North Andhra coast'],Hudhud:['Visakhapatnam','Visakhapatnam'],Vardah:['Chennai','Tamil Nadu coast'],Michaung:['Nellore','Chennai to Andhra']};
const needs=['Medical support','Rising water','Mobility support','Evacuation'],floors=['Ground','First','Second','Roof'];
const opt=(values,labels=values)=>values.map((v,i)=>`<option value="${v}">${labels[i]}</option>`).join('');
const pad=n=>String(n).padStart(3,"0");
function localRead(key,fallback){try{return JSON.parse(localStorage.getItem('solum-drill-'+key))??fallback}catch{return fallback}}
function save(key,val){try{localStorage.setItem('solum-drill-'+key,JSON.stringify(val));return true}catch{return false}}
let toastTimer;
function toast(text){$('#toast').textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').textContent='',4000)}
let land,tracks=[],storm,index=0,target='Tekkali',zoom=1,india=false,tilted=false,playing,page=0,filtered=[],decade=null;
function dateAt(minutes,opts){return new Date((minutes+330)*60000).toLocaleString(document.documentElement.lang==='en'?'en-GB':document.documentElement.lang+'-IN',{...opts,timeZone:'UTC'})}
const day=m=>dateAt(m,{day:'numeric',month:'short'}),instant=m=>dateAt(m,{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})+' IST';
function distance(pt,place){return greatCircle(pt,places[place])}
function greatCircle(pt,[lon,lat]){
  const rad=Math.PI/180;
  return 12742*Math.asin(Math.sqrt(Math.sin((lat-pt[2])*rad/2)**2+Math.cos(lat*rad)*Math.cos(pt[2]*rad)*Math.sin((lon-pt[1])*rad/2)**2))
}
function updateMap(){
  if(!storm||$('#atlas').hidden)return;
  const pts=storm[3],p=pts[index],dist=Math.round(distance(p,target));
  $('#wind').innerHTML=p[3]!=null?Math.round(p[3]*1.852)+' <span>km/h</span>':'—';
  $('#pressure').innerHTML=p[4]!=null?p[4]+' <span>hPa</span>':'—';
  $('#time').textContent=instant(p[0]);$('#position').textContent=p[2].toFixed(1)+'° N   ·   '+p[1].toFixed(1)+'° E';
  $('#clock').value=index;$('#clock').setAttribute('aria-valuetext',instant(p[0]));
  $('#prev').disabled=!index;$('#next').disabled=index===pts.length-1;
  $('#fit').textContent=india?'Focus':'India';$('#tilt').setAttribute('aria-pressed',tilted);$('#twoD').setAttribute('aria-pressed',!tilted);
  $('#watch').textContent=target+'  ·  '+dist.toLocaleString('en-IN')+' km from storm centre';
  drawAtlas(land,pts,index,target,zoom,india,tilted)
}
function stop(){
  clearInterval(playing);playing=null;$('#play').textContent='▶';$('#play').setAttribute('aria-label','Play history')
}
function selectStorm(s){
  stop();storm=s;const [sid,name,year,pts]=s;
  target=examples[name]?.[0]||zones.slice().sort((a,b)=>Math.min(...pts.map(p=>distance(p,a)))-Math.min(...pts.map(p=>distance(p,b))))[0];
  index=pts.findIndex(p=>p[0]===Date.UTC(2018,9,10,6)/60000);
  if(name!=='Titli'||index<0)index=pts.reduce((best,p,i)=>p[3]>pts[best][3]?i:best,Math.floor(pts.length*.45));
  zoom=1;india=false;
  $('#year').textContent=year;
  $('#storm').textContent=name;$('#storm').className=name.length>7?'long':'';
  $('#atlas h1').firstChild.textContent=name==='Unnamed'?'System':'Cyclone';
  $('#summary').textContent=(target==='Chennai'?'Tamil Nadu':'Andhra Pradesh')+' · Historical replay. Check official warnings.';
  if(!examples[name])$('#summary').textContent='Historical replay in the North Indian Ocean. This is not a forecast.';
  $('#atlas .kicker').childNodes[1].textContent=examples[name]?' Severe cyclone drill ':' Archive replay ';
  $('#clock').max=pts.length-1;$('#first').textContent=day(pts[0][0]);$('#last').textContent=day(pts.at(-1)[0]);
  $('#clock').disabled=$('#play').disabled=pts.length<2;
  all('.replay').forEach(el=>el.classList.toggle('current',el.dataset.storm===name));
  updateMap();window.invalidatePlan?.()
}
$('#start').onclick=()=>{place(target);selected=null};
$('#clock').oninput=e=>{stop();index=+e.target.value;updateMap()};
$('#prev').onclick=()=>{stop();index--;updateMap()};
$('#next').onclick=()=>{stop();index++;updateMap()};
$('#play').onclick=()=>{
  if(playing)return stop();
  if(index>=storm[3].length-1)index=0;
  $('#play').textContent='Ⅱ';$('#play').setAttribute('aria-label','Pause history');
  updateMap();playing=setInterval(()=>{index++;updateMap();if(index>=storm[3].length-1)stop()},reduced.matches?1600:900)
};
$('#zoomIn').onclick=()=>{zoom=Math.min(zoom*1.3,3);updateMap()};
$('#zoomOut').onclick=()=>{zoom=Math.max(zoom/1.3,.5);updateMap()};
$('#tilt').onclick=()=>{tilted=true;updateMap()};$('#twoD').onclick=()=>{tilted=false;updateMap()};
$('#fit').onclick=()=>{india=!india;zoom=1;updateMap()};
function shortcuts(){
  for(const [name,[cityName,txt]] of Object.entries(examples)){
    const s=tracks.find(t=>t[1]===name),pts=s[3],xs=pts.map(p=>p[1]),ys=pts.map(p=>p[2]);
    const x=Math.min(...xs),y=Math.max(...ys),k=52/Math.max(Math.max(...xs)-x,y-Math.min(...ys));
    const line=pts.map(p=>[6+(p[1]-x)*k,6+(y-p[2])*k]);
    const b=document.createElement('button');b.className='replay';b.dataset.storm=name;
    b.innerHTML=`<b>${name}</b><small>${s[2]} · ${cityName}</small><svg viewBox="0 0 64 64" aria-hidden="true"><polyline fill="none" stroke="#237956" stroke-width="2" points="${line.join(' ')}"/><circle cx="${line.at(-1)[0]}" cy="${line.at(-1)[1]}" r="4" fill="#034231"/></svg>`;
    b.onclick=()=>{place(cityName);window.scrollTo(0,0)};$('#shortcuts').append(b)
  }
}
function historyChart(){
  const counts=Object.fromEntries(Array.from({length:19},(_,i)=>[1840+i*10,0]));
  for(let s of tracks){const d=Math.floor(s[2]/10)*10;counts[d]=(counts[d]||0)+1}
  const max=Math.max(...Object.values(counts));
  for(let [d,n] of Object.entries(counts)){
    const b=document.createElement('button');b.style.height=n/max*100+'%';b.title=d+'s · '+n+(n===1?' track':' tracks');b.setAttribute('aria-label',b.title);
    b.innerHTML='<span>'+d+'</span>';b.onclick=()=>{decade=decade===+d?null:+d;$('#season').value='';filter()};$('#chart').append(b)
  }
  $('#season').innerHTML+=opt([...new Set(tracks.map(s=>s[2]))].sort((a,b)=>b-a));filter()
}
function filter(){
  const q=$('#find').value.trim().toLowerCase(),year=+$('#season').value;
  filtered=tracks.filter(s=>(!decade||Math.floor(s[2]/10)*10===decade)&&(!year||s[2]===year)&&s.slice(0,3).join(' ').toLowerCase().includes(q)).reverse();
  all('#chart button').forEach(b=>b.classList.toggle('active',+b.textContent===decade));
  page=0;records()
}
function records(){
  $('#matches').textContent=(decade?decade+'s · ':'')+filtered.length+(filtered.length===1?' track':' tracks');
  $('#rows').replaceChildren();
  for(const s of filtered.slice(page*10,page*10+10)){
    const b=document.createElement('button');b.className='record';
    b.innerHTML=`<b>${s[2]}</b><b>${s[1]}</b><small>${s[0]}</small><span>${s[3].length} positions</span><b>Replay</b>`;
    b.onclick=()=>{selectStorm(s);location.hash='atlas'};$('#rows').append(b)
  }
  $('#pageNo').textContent=filtered.length?(page+1)+' / '+Math.ceil(filtered.length/10):'No matches';
  $('#backPage').disabled=!page;$('#more').disabled=(page+1)*10>=filtered.length
}
$('#find').oninput=filter;$('#season').onchange=()=>{decade=null;filter()};
$('#more').onclick=()=>{page++;records()};$('#backPage').onclick=()=>{page--;records()};
all('.zones').forEach(s=>s.innerHTML=opt(zones,names));
let zone='Tekkali',selected=null,rotation=0,flat=false,allAreas=false,db,online=false,clockOffset=0,fetching=false,acting=false,signature='',lastPoll=0;
function setZone(z){
  zone=z;all('.zones').forEach(s=>s.value=z);selected=null;allAreas=false;signature='';rotation=0
}
$('#zone').onchange=e=>place(e.target.value);
$('#allZones').onclick=()=>{allAreas=!allAreas;selected=null;signature='';desk()};
$('#rotate').onclick=()=>{rotation=(rotation+1)%4;paintCity()};
$('#flat').onclick=()=>{flat=!flat;$('#flat').textContent=flat?'3D':'2D';paintCity()};
$('#depth').oninput=paintCity;
function paintCity(){
  if($('#rescue').hidden)return;
  const depth=+$('#depth').value/10;$('#depthLabel').textContent=depth.toFixed(1)+' m';
  const rows=db?.cases||[];
  drawCity(depth,rotation,flat,rows.filter(r=>r.zone===zone),rows.find(r=>r.id===selected)?.block)
}
function chooseBlock(name){
  const matches=(db?.cases||[]).filter(r=>r.zone===zone&&r.block===name&&r.stage!==4);
  if(!db)return toast('No server data yet.');
  if(!matches.length)return toast('No open drill reports in '+caseArea({zone,block:name}));
  choose(matches[(matches.findIndex(r=>r.id===selected)+1)%matches.length]);
}
function choose(r){
  if(zone!==r.zone){zone=r.zone;all('.zones').forEach(s=>s.value=zone)}
  selected=r.id;signature='';desk();if(innerWidth<=900)$('#detail').scrollIntoView({block:'center'})
}
const stamp=t=>new Date(t*1000).toLocaleTimeString('en-IN',{hour12:false,timeZone:'Asia/Kolkata'});
function incident(r){
  const b=document.createElement('button');b.className='incident'+(selected===r.id?' active':'');b.onclick=()=>choose(r);
  b.innerHTML='<small class="tag">'+r.zone+' · '+db.states[r.stage]+'</small><b>'+caseArea(r)+' · '+r.count+(r.count===1?' person':' people')+'</b><span>'+building(r)+' · '+r.need+(r.team?' · '+r.team:'')+'</span>';return b
}
function desk(){
  if($('#rescue').hidden)return;
  if(!db){$('#counts').textContent='Waiting for the server. The queue is unavailable.';return}
  const rows=db.cases.filter(r=>allAreas||r.zone===zone);
  const active=rows.filter(r=>r.stage!==4),closed=rows.filter(r=>r.stage===4);
  const total=db.cases.filter(r=>r.stage!==4).length;
  const layoutKey=()=>[zone,allAreas,online,selected,...db.cases.map(r=>r.id+'.'+r.version),...active.map(r=>r.id)].join();
  const nextSignature=layoutKey();
  const people=db.cases.filter(r=>r.zone===zone&&r.stage!==4).reduce((n,r)=>n+r.count,0);
  $('#total').textContent=zone+' · '+people+(people===1?' person':' people')+' in open requests · simulated';
  const mine=db.cases.find(r=>localRead('ids',[]).includes(r.id)&&r.zone===zone);
  $('#mine').textContent=mine?'Your latest request · '+caseArea(mine)+' · '+mine.floor+' · '+db.states[mine.stage]+(mine.stage===0?' · Waiting for dispatcher acknowledgement':''):'';
  $('#counts').textContent=active.length+' here · '+total+' open overall';
  if(signature!==nextSignature){
    const current=rows.find(r=>r.id===selected)||active[0]||closed[0];selected=current?.id;
    if(allAreas&&current&&current.zone!==zone){zone=current.zone;$('#zone').value=zone}
    signature=layoutKey();
    $('#allZones').textContent=allAreas?'Local only':'All areas';
    $('#list').replaceChildren(...active.map(incident));if(!active.length)$('#list').textContent='No open reports in this view.';
    $('#closedCount').textContent='Confirmed ('+closed.length+')';$('#closed').replaceChildren(...closed.map(incident));
    const detailKey=current?[current.id,current.version,online,siblingsKey(current)].join():'empty';
    if($('#detail').dataset.key!==detailKey){detail(current);$('#detail').dataset.key=detailKey}
    paintCity()
  }
}
function siblingsKey(r){return db.cases.filter(q=>q.zone===r.zone&&q.block===r.block&&q.stage!==4).map(q=>q.id).join('-')}
function detail(r,official=false){
  const root=$(official?'#operationsDetail':'#detail');if(!r){root.textContent='Select another area to inspect a report.';return}
  const siblings=db.cases.filter(q=>r.block&&q.id!==r.id&&q.block===r.block&&q.zone===r.zone&&q.stage!==4);
  let controls='';
  const button=(a,title)=>`<button class="primary" data-act="${a}">${title}</button>`;
  if(!official)controls='';
  else if(!db.operator)controls='Read-only · use the laptop console for drill actions.';
  else if(!online)controls='Offline · actions paused until the server reconnects.';
  else if(r.stage===0)controls=button('ack','Acknowledge');
  else if(r.stage===4)controls=button('reopen','Reopen case');
  else{
    if(r.stage===2)controls=button('accept','Simulate team acceptance');
    if(r.stage===3)controls='<select aria-label="Confirmed outcome" id="outcome"><option value="">Choose outcome</option><option value="Rescue confirmed">Rescue confirmed</option><option value="Handover confirmed">Handover confirmed</option></select>'+button('confirm','Confirm outcome');
    controls+=`<select id="rescueTeam" aria-label="Team"><option value="">Select team</option>${opt(db.teams.filter(t=>t!==r.team&&!db.cases.some(q=>q.team===t&&q.stage!==4)))}</select><button class="line" data-act="assign">${r.team?'Reassign':'Assign'}</button>`
  }
  const landmark=landmarks.get(caseArea(r));
  root.innerHTML='<div class="row"><h3>'+caseArea(r)+'</h3><span class="tag">'+db.states[r.stage]+'</span></div>'+
    '<p>'+r.zone+' · '+building(r)+' · '+r.count+(r.count===1?' person':' people')+' · '+r.need+(r.team?' · '+r.team:'')+'</p>'+
    (landmark?'<p class="caption">Area landmark · '+landmark+' (reference only)</p>':'')+
    '<p class="caption">Simulated request and building details. No actual incident reported here.</p>'+
    (siblings.length?'<p class="warn">'+(siblings.length+1)+' separate requests in this locality</p>':'')+
    '<div class="flex">'+controls+'</div>';
  root.querySelectorAll('[data-act]').forEach(b=>b.onclick=async()=>{
    if(!official||!civic.authorized()||$('#officials').hidden)return;
    if(acting)return;
    const action=b.dataset.act,team=$('#rescueTeam')?.value,outcome=$('#outcome')?.value;
    if((action==='assign'&&!team)||(action==='confirm'&&!outcome))return toast('Choose a value first.');
    acting=true;b.disabled=true;
    try{await send('action',{id:r.id,version:r.version,action,team,outcome})}
    catch(e){toast(e.message)}
    finally{acting=false;b.disabled=false;await poll()}
  })
}
const translations={
 en:['Emergency SOS','Training only. Use a sample location. This cannot dispatch help. For real emergencies in India call 112.','Area','Block','Floor','People','Assistance needed','Send drill request',floors,needs,['Received','Acknowledged','Assigned','Accepted','Confirmed'],'Saved offline · not delivered','Retry','Exercise only','Connected','Disconnected','No receipt yet. Check the connection.'],
};
let tr=translations.en,flushing=false;
// Letters remain private storage keys for existing reports.
const localities={
 Tekkali:['Talagam','Ravivalasa','Bannuvada','Vemulada','K. Kotturu','Chakipalli'],
 Visakhapatnam:['Dwaraka Nagar','Akkayyapalem','Railway New Colony','Dondaparthy','Santhi Puram','Tatichetlapalem'],
 Chennai:['Adyar','Mylapore','Besant Nagar','Anna Nagar','Velachery','Thiruvanmiyur'],
 Nellore:['Magunta Layout','Vedayapalem','Dargamitta','Stonehousepet','Balaji Nagar','Santhapet']
};
const landmarks=new Map([
 ['K. Kotturu','Aditya Institute of Technology and Management'],
 ['Dwaraka Nagar','Dwaraka Bus Station'],
 ['Anna Nagar','Anna Nagar Tower Metro Station, 2nd Avenue'],
 ['Santhapet','Nellore Railway Station']
]);
function caseArea(r){return r.block&&localities[r.zone]?.['ABCDEF'.indexOf(r.block)]||r.zone}
function building(r){
 const kind=['Apartment','House','Apartment','Apartment','Shop','House'][r.id-1];
 return (kind?kind+' · ':'')+r.floor+(r.floor==='Roof'?'':' floor')
}
function localityOptions(){
 $('#localityPick').innerHTML=opt(['',...'ABCDEF'],['Town only',...localities[$('#area').value]])
}
$('#area').onchange=localityOptions;
function translate(){
  const lang=$('#lang').value;tr=translations.en;$('#report').lang=lang||'en';
  ['reportTitle','notice','lzone',null,'lfloor','lcount','lneed','submit'].forEach((id,i)=>{if(id)$('#'+id).textContent=tr[i]});
  $('#reportBadge').textContent=tr[13];
  for(const [id,values,i] of [['floor',floors,8],['need',needs,9]]){
    const el=$('#'+id),v=el.value;el.innerHTML=opt(values,tr[i]);if(v)el.value=v
  }
  connection();receipts()
}

function connection(){
  all('.sync').forEach(el=>{
    const lang=el.closest('#report')?tr:translations.en;
    el.textContent=browserDrill?'Browser drill only':online?'● '+lang[14]:'○ '+lang[15]+(lastPoll?' · '+stamp(lastPoll)+' IST':'');
    el.classList.toggle('warn',!online)
  })
}
async function send(api,data){
  if(browserDrill)return simulate(api,data);
  let r;
  try{r=await fetch('/api/'+api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(6000)})}
  catch{throw Error('Server unreachable. Check status before retrying.')}
  const result=await r.json();if(!r.ok)throw Error(result.error);return result
}
let receiptText='';
function receipts(){
  const queue=localRead('outbox',[]),ids=localRead('ids',[]);
  const pending=queue.filter(r=>zones.includes(r.zone)&&['',...'ABCDEF'].includes(r.block)&&Number.isInteger(r.count)).map(r=>`<div class="receipt"><b class="warn">${tr[11]}</b><span>${r.zone} · ${r.floor} · ${r.count}</span><button class="link retry">${tr[12]}</button></div>`).join('');
  const done=ids.filter(Number.isInteger).slice(0,6).map(id=>{
    const r=db?.cases.find(q=>q.id===id);
    return `<div class="receipt"><b>${r?caseArea(r):'Request'} · ${r?tr[10][r.stage]:'—'}</b><span>${r?r.zone+' · '+tr[8][floors.indexOf(r.floor)]:''}</span></div>`
  }).join('');
  if(receiptText===pending+done)return;
  receiptText=pending+done;$('#receipts').innerHTML=receiptText;
  all('.retry').forEach(b=>b.onclick=flush)
}
async function flush(){
  if(flushing)return;
  flushing=true;
  try{
    for(const item of localRead('outbox',[])){
      const {id}=await send('report',item);
      if(!save('ids',[id,...localRead('ids',[]).filter(x=>x!==id)]))throw Error();
      save('outbox',localRead('outbox',[]).filter(r=>r.token!==item.token));
      $('#message').textContent='';receipts()
    }
  }catch{$('#message').textContent=tr[16]}
  finally{flushing=false}
}
$('#request').onsubmit=async e=>{
  e.preventDefault();
  const data={zone:$('#area').value,block:$('#localityPick').value,floor:$('#floor').value,count:+$('#people').value,need:$('#need').value};
  if(!validCount(data.count)){$('#message').textContent='Choose 1–6 people.';return}
  const pending=localRead('outbox',[]);
  // New submissions are distinct even when the household details match.
  const token=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  if(!save('outbox',[...pending,{...data,token}])){$('#message').textContent='Storage unavailable. Request not sent.';return}
  $('#submit').disabled=true;receipts();await flush();await poll();$('#submit').disabled=false;if(!localRead('outbox',[]).length&&db){
    place(data.zone);selected=localRead('ids',[])[0];signature='';desk();$('#report').close();window.scrollTo(0,0);toast('Drill request saved · No emergency dispatch')
  }
};
async function poll(){
  if(fetching)return;fetching=true;
  try{
    let state;
    if(browserDrill)state=simulation();
    else{
      const response=await fetch('/api/state',{cache:'no-store',signal:AbortSignal.timeout(4500)});
      if(!response.ok)throw Error();
      state=await response.json()
    }
    if(db&&state.cases[0]?.id>db.cases[0]?.id&&!$('#rescue').hidden)toast('New drill report · '+state.cases[0].zone+' · '+caseArea(state.cases[0]));
    if(db&&state.cases.some((r,i)=>db.cases[i]?.id!==r.id||db.cases[i]?.version!==r.version)){
      const result=$('#rescue .answer');if(result)result.hidden=true
    }
    db=state;online=true;lastPoll=state.now;clockOffset=state.now-Date.now()/1000;

    if(localRead('outbox',[]).length)flush()
  }catch{online=false}
  finally{fetching=false;connection();desk();receipts();window.updateDispatch?.()}
}
$('#siteZone').onchange=e=>place(e.target.value);
$('#about').onclick=()=>$('#notes').showModal();all('.source').forEach(b=>b.onclick=$('#about').onclick);$('#dismiss').onclick=()=>$('#notes').close();
function route(){
  checkAccess();
  const view=['atlas','rescue','resolve','archive','land','news','officials'].includes(location.hash.slice(1))?location.hash.slice(1):'atlas';
  const animate=window.deskTransition?.(view);
  all('dialog[open]').forEach(d=>d.close());
  all('nav a').forEach(a=>a.hidden=a.hash==='#'+view);
  if(view!=='officials')leaveOffice();
  if(view==='resolve'||view==='officials')showIssues();
  if(view==='news'||view==='atlas')$('.logo').href='#'+view;
  if(view==='news')$('#district').textContent=$('#town').textContent+' · Exercise day, 10 am IST';
  if(view==='land'||view==='officials')loadArchive();
  if(location.hash==='#report'){location.replace('#rescue');setTimeout(()=>$('#help').click(),50)}
  stop();all('.view').forEach(s=>s.hidden=s.id!==view);
  all('nav a').forEach(a=>{a.classList.toggle('active',a.hash==='#'+view);if(a.classList.contains('active'))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  if(view==='rescue'){if(zone!==$('#town').textContent)setZone($('#town').textContent);signature='';desk();paintCity()}
  if(view==='atlas'||view==='archive')loadArchive();
  if(view==='atlas')updateMap();
  if(view==='land'){window.refreshLand?.()}
  window.scrollTo(0,0);$('#main').focus({preventScroll:true});animate?.()
}
window.addEventListener('hashchange',route);
window.addEventListener('online',poll);
window.addEventListener('resize',()=>{updateMap();paintCity()});
let loading=false;
// The hosted exercise is isolated from the optional Python training server.
const browserDrill=true;
const now=()=>Math.floor(Date.now()/1000);
function simulation(){
 let cases=localRead('training',null);
 if(!cases){
   cases=[[0,'B','Second',4,0],[0,'B','Roof',2,1],[0,'E','First',3,2],[2,'D','Roof',5,3],[1,'A','Ground',2,3],[3,'F','First',1,1]].map(([i,block,floor,count,n],j)=>({id:j+1,zone:zones[i],block,floor,count,need:needs[n],stage:0,updated:now(),version:1,events:[[now(),'Received in drill']]})).reverse();
   save('training',cases)
 }
 return {cases,now:now(),limit:90,operator:true,teams:['Boat 01','Boat 02','Medic 01'],states:translations.en[10]}
}
function validCount(n){return Number.isInteger(n)&&n>=1&&n<=6}
function simulate(api,data){
 const {cases,states}=simulation();
 if(api==='report'){
   if(!validCount(data.count))throw Error('Choose 1–6 people.');
   const prior=cases.find(r=>r.token===data.token);
   if(prior)return prior;
   cases.unshift({...data,id:cases[0].id+1,stage:0,version:1,events:[[now(),'Received in browser drill']],updated:now()})
 }else{
   const r=cases.find(v=>v.id===data.id);
   if(r.version!==data.version)throw Error('Review the latest update first.');
   if(data.action==='assign'&&cases.some(q=>q.team===data.team&&q.stage!==4))throw Error('Team already deployed.');
   r.stage={ack:1,assign:2,accept:3,confirm:4,reopen:0}[data.action];
   if(data.action==='assign')r.team=data.team;
   if(!r.stage)r.team='';
   r.version++;r.updated=now();r.events.push([now(),(data.outcome||states[r.stage])+' '+(r.team||'')])
 }
 if(!save('training',cases))throw Error('Storage unavailable');
 return cases[0]
}
function modal(id){
 const d=$(id),source=document.activeElement?.getBoundingClientRect();
 d.showModal();
 if(reduced.matches)return;
 const end=d.getBoundingClientRect();
 if(source?.width&&source.width<end.width&&source.height<130){
   const x=source.x+source.width/2-end.x-end.width/2;
   const y=source.y+source.height/2-end.y-end.height/2;
   d.animate([
     {transform:'translate('+x+'px,'+y+'px) scale('+source.width/end.width+','+source.height/end.height+')',borderRadius:'90px',opacity:.4},
     {transform:'none',borderRadius:'20px',opacity:1}
   ],{duration:590,easing:'cubic-bezier(.21,.8,.24,1)'});
   for(const el of d.children)el.animate([{opacity:0},{opacity:1}],{duration:360,delay:170,fill:'backwards'})
 }else d.animate([{opacity:0,transform:'translateY(15px)'},{opacity:1,transform:'none'}],{duration:350})

}
all('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
all('dialog a').forEach(a=>a.addEventListener('click',()=>a.closest('dialog').close()));

$('#local').onclick=()=>modal('#locationBox');

$('#help').onclick=()=>{$('#area').value=zone;localityOptions();modal('#report')};

function localStorm(){
 if(tracks.length)selectStorm(tracks.find(t=>t[1]===Object.keys(examples)[zones.indexOf($('#town').textContent)]))
}
let manual=false;
function place(z){
 setZone(z);$('#town').textContent=z;window.pickLand?.(z);$('#district').textContent=z+' · Exercise day, 10 am IST';
 localStorm();window.invalidatePlan?.();desk();showIssues();$('#locationBox').close()
}
zones.forEach((z,i)=>{
 const b=document.createElement('button');b.textContent=names[i];b.onclick=()=>{manual=true;place(z)};$('#towns').append(b)
});
function locate(auto=false){
 const msg=m=>{if(!auto)$('#geo').textContent=m;else if(m.startsWith('Outside'))toast(m)};
 if(!navigator.geolocation)return msg('Choose your nearest town below.');
 msg('Checking location…');
 navigator.geolocation.getCurrentPosition(({coords:c})=>{
   if(auto&&(manual||document.querySelector('dialog[open]')))return;
   const near=zones.map(z=>[z,distance([0,c.longitude,c.latitude],z)]).sort((a,b)=>a[1]-b[1])[0];
   if(near[1]>65)return msg('Outside drill coverage. Select an example town below.');
   msg('Nearest drill area · '+near[0]);place(near[0])
 },()=>msg('Location unavailable. Choose a town below.'),{timeout:7000})
}
$('#gps').onclick=()=>locate();
navigator.permissions?.query({name:'geolocation'}).then(p=>{if(p.state==='granted')locate(true)}).catch(()=>{});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll();else stop()});
function loadArchive(){
  if(loading||storm)return;
  loading=true;
  $('#archive').inert=true;
$('#atlas .tools').inert=$('#atlas .zoom').inert=$('.timeline').inert=$('#compare').disabled=true;
Promise.all(['land','tracks'].map(file=>fetch(file+'.json').then(r=>r.json()))).then(data=>{
  $('#atlas .tools').inert=$('#atlas .zoom').inert=$('.timeline').inert=$('#compare').disabled=false;[land,tracks]=data;shortcuts();historyChart();localStorm();window.refreshLand?.();$('#atlas').inert=false;$('#archive').inert=false
}).catch(e=>{loading=false;console.error(e);window.landUnavailable?.();$('#matches').textContent=$('#summary').textContent='Start the included Python server and reload the page to access the bundled archive.'})

}

// This is a geographic archive lookup. Later observations never train a model.
$('#closeCompare').onclick=()=>$('#nearby').close();
$('#compare').onclick=()=>{
  stop();
  const p=storm[3][index],near=[];
  for(const s of tracks){
    if(s[2]>=storm[2])continue;
    let best=301,idx=-1;
    s[3].forEach((q,j)=>{
      if(Math.abs(q[2]-p[2])>3||Math.abs(q[1]-p[1])>4)return;
      const km=greatCircle(q,p.slice(1));if(km<best){idx=j;best=km}
    });
    if(best<=300)near.push({s,idx,best})
  }
  near.sort((a,b)=>a.best-b.best);
  $('#how').textContent=near.length+' earlier systems have a position within 300 km of '+storm[1]+' at '+instant(p[0])+'. Showing up to five nearest matches from seasons before '+storm[2]+'.';
  $('#similar').replaceChildren();
  for(const {s,idx,best} of near.slice(0,5)){
    const b=document.createElement('button');b.className='incident';
    b.innerHTML='<b>'+s[1]+' · '+s[2]+'</b><span>'+instant(s[3][idx][0])+' · '+best.toFixed(1)+' km away</span>';
    b.onclick=()=>{$('#nearby').close();selectStorm(s);index=idx;updateMap()};$('#similar').append(b)
  }
  $('#nearby').showModal()
}
