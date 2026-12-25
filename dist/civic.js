'use strict';
const civic=(()=>{
 const phases=['Received','Assessment','Assigned','In progress','Resolved'];
 const kinds=['Power','Waterlogging','Roads','Network','Drainage','Other'];
 const teams=['Electricity response team','Water management team','Road clearance team','Telecom team','Drainage team','District coordination'];
 const glyphs=['M14 2 4 14h7l-1 8 10-12h-7z','M2 7q3-4 6 0t6 0t7 0M2 12q3-4 6 0t6 0t7 0M2 17q3-4 6 0t6 0t7 0','M12 2 5 11h3l-4 6h16l-4-6h3zM12 17v5','M3 7q9-8 18 0M6 11q6-6 12 0M9 15q3-3 6 0M12 15v6M8 21h8','M2 5h20M3 11q3-3 6 0t6 0t6 0M3 17q3-3 6 0t6 0t6 0','M12 6v7M12 17v1M12 2 2 21h20z'];
 const notices=['Power line damage reported. Check the utility provider’s clearance notice.','Waterlogging reported near homes. Check local access notices.','Road obstruction reported. Check traffic diversions.','Mobile network coverage may be disrupted.','Check local drainage updates.','Check notices from the responsible team.'];
 const seeds=[
 ['Power line damage','Critical',3,45,8,240000,6,'Isolation recorded. Replacement pole and cable crew assigned.','Electrical clearance linked to SLM-1043.','Electrical isolation confirmed','Replacement work in progress'],
 ['Waterlogging near homes','High',3,35,6,180000,5,'Pumping crew assigned to the residential lane.','Depends on SLM-1042 clearance.','Access reviewed','Pumping in progress'],
 ['Fallen tree blocking access','High',2,20,5,85000,3,'Road crew assigned to restore vehicle access.','Confirm clearance from the electricity team.','Road crew assigned','Clearance underway'],
 ['Damaged mobile network tower','Medium',1,10,4,300000,12,'Structural inspection requested.','Site inspection required.','Tower assessed','Repairs underway'],
 ['Blocked roadside drain','Medium',4,100,3,45000,2,'Debris removed and water flow checked.','Check recurring obstructions.','Drain inspected','Debris removed']];
 const town=()=>$('#town').textContent;
 const demo=!(provider.url&&provider.publishableKey);
 const key=()=> 'civic-v1-'+town();
 const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const rupees=v=>'₹'+v.toLocaleString('en-IN');
 const when=()=>new Date().toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'});
 const button=(el,fn)=>$(el).onclick=fn;
 const field=id=>$(id==='message'?'#workMessage':'#'+id);
 const numeric=id=>Number(field(id).value);
 const editor=['workers','hours','cost','team','urgency','message'];
 const form=$('#publish'),filter=$('#issueFilter');
 let area='',data,selected,role='',accessTown='';
 function load(){
   if(area===town())return;
   area=town();filter.value='';selected=null;
   const sites=area==='Chennai'?['Velachery Main Road','Ram Nagar · Velachery','Taramani Link Road','Pallikaranai','Vijaya Nagar']:['Station road','Market junction','School lane','Block D','Bus stand junction'];
   const records=seeds.map(([title,urgency,phase,percent,workers,cost,hours,message,dependency,checked,repair],i)=>({
     id:'SLM-'+(1042+i+zones.indexOf(area)*100),title,site:sites[i],kind:i,urgency,phase,percent,workers,cost,hours,message,dependency:dependency.replace(/SLM-(104[23])/g,(_,n)=>'SLM-'+(+n+zones.indexOf(area)*100)),checked,repair,team:teams[i],history:[]
   }));
   localRead('works',[]).forEach((r,i)=>{
     if(r.zone!==area||!r.user)return;
     const kind=Math.max(0,kinds.indexOf(r.type));
     records.unshift({id:'CW-'+pad(i+1),title:r.text,site:r.site,kind,team:teams[kind],urgency:'Medium',phase:[0,1,3,4][r.stage],percent:[0,10,50,100][r.stage],workers:0,cost:0,hours:0,message:r.text,user:true,history:r.log.slice(0,r.stage+1).map((date,j)=>({date,message:['Received','Inspection','Work underway','Completed'][j]}))})
   });
   data=localRead(key(),null)||{records,budget:1000000,capacity:24};
   $('#budget').value=data.budget;$('#capacity').value=data.capacity;
 }
 const persist=()=>save(key(),data);
 // Keep a second resident tab current during a two-window demonstration.
 window.addEventListener('storage',event=>{
   if(event.key!=='solum-drill-'+key()||!event.newValue)return;
   const fresh=localRead(key(),null);
   if(!fresh)return;
   if(role){
     leave();toast('Records changed in another tab. Reopen the workspace to review.');
   }
   const id=selected?.id;
   data=fresh;selected=data.records.find(r=>r.id===id);
   $('#budget').value=data.budget;$('#capacity').value=data.capacity;
   display()
 });
 const group=r=>r.phase===4?'done':r.phase===3?'active':'waiting';
 const badge=r=>'<span class="badge '+r.urgency+'">'+esc(r.urgency)+'</span>';
 const state=r=>'<span class="badge '+group(r)+'">'+phases[r.phase]+'</span>';
 const report=r=>'<span data-literal>'+esc(r.site)+' · '+esc(r.id)+'</span>';
 const bar=p=>'<div class="meter"><i style="width:'+p+'%"></i></div>';
 const info=(name,val)=>'<section><small>'+name+'</small><strong data-literal>'+esc(val)+'</strong></section>';
 const row=(title,detail)=>'<strong>'+esc(title)+'</strong><small>'+esc(detail)+'</small>';
 function display(){
   load();
   $('#placeTag').textContent=area+' · Local demo';
   const records=data.records;
   $('#workCounts').innerHTML=['Reported issues','In progress','Resolved','Awaiting next step'].map((v,i)=>{
     const n=i?records.filter(r=>group(r)===['','active','done','waiting'][i]).length:records.length;
     return '<section class="summaryTile"><span>'+v+'</span><b>'+String(n).padStart(2,'0')+'</b><small>Demo records</small></section>'
   }).join('');
   const visible=records.filter(r=>!filter.value||(filter.value==='mine'?r.user:group(r)===filter.value));
   if(!visible.includes(selected))selected=visible[0];
   const list=$('#issues');
   list.replaceChildren();
   if(!visible.length)list.textContent='No reports match this view.';
   for(const r of visible){
     const b=document.createElement('button');b.className='workRow';b.setAttribute('aria-pressed',r===selected);
     b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+glyphs[r.kind]+'"/></svg><span><strong data-literal>'+esc(r.title)+'</strong><small>'+report(r)+'</small>'+badge(r)+state(r)+'</span><span aria-hidden="true">→</span>';
     b.onclick=()=>{selected=r;list.querySelectorAll('button').forEach(el=>el.setAttribute('aria-pressed',el===b));detail(true)};
     list.append(b)
   }
   detail(false);
   if(role)workspace()
 }
 function detail(scroll){
   const r=selected,p=$('#progress');p.hidden=!r;if(!r)return;
   const milestones=['Citizen report received',r.checked||'Team assigned',r.repair||'Repair underway','Inspection and restoration'];
   const done=[1,1,2,2,4][r.phase];
   p.innerHTML='<section class="spread">'+state(r)+'<small>'+esc(r.id)+'</small></section><h3 data-literal>'+esc(r.title)+'</h3><p data-literal>'+esc(r.site)+' · '+esc(area)+'</p>'+
     '<section class="spread"><strong>Repair progress</strong><b>'+r.percent+'%</b></section>'+bar(r.percent)+'<p data-literal>'+esc(r.message)+'</p>'+
     '<section class="pairs">'+info('Responsible team',r.team)+info('Estimated work duration',r.hours?r.hours+' h · demo estimate':'Pending')+info('Crew allocation',r.workers?r.workers+' people':'Unassigned')+info('Data origin',r.user?'Local citizen report':'Sample record')+'</section>'+
     '<ol class="milestones">'+milestones.map((m,i)=>'<li class="'+(i<done?'passed':'')+'">'+row(m,i<done?'Recorded in demo':i===2&&r.phase===3?'In progress':'Pending')+'</li>').join('')+'</ol>'+
     '<aside>'+notices[r.kind]+'</aside>'+ (r.proof?'<button class="line" id="seeMedia">View attachment</button>':'')+
     (r.history.length?'<h4>Update history</h4>'+r.history.slice().reverse().map(h=>'<p data-literal>'+row(h.message,h.date)+'</p>').join(''):'')+'<small>Local demonstration only. No government work order has been issued.</small>';
   if(r.proof)button('#seeMedia',()=>preview(r));
   if(scroll){
     if(!reduced.matches)p.animate([{opacity:.3,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:390});
     if(innerWidth<861||p.getBoundingClientRect().top<document.querySelector('header').offsetHeight){p.focus({preventScroll:true});p.scrollIntoView({behavior:reduced.matches?'instant':'smooth',block:'start'})}
   }
 }
 filter.onchange=display;
 // Keep photos and video in the local browser, separate from the small report records.
 function attachment(id,file){
   return new Promise((resolve,reject)=>{
     const req=indexedDB.open('solum-evidence',1);
     req.onupgradeneeded=()=>req.result.createObjectStore('files');
     req.onerror=()=>reject(req.error);
     req.onsuccess=()=>{
       const db=req.result,tx=db.transaction('files',file?'readwrite':'readonly'),store=tx.objectStore('files');
       const op=file?store.put(file,id):store.get(id);
       tx.oncomplete=()=>{db.close();resolve(op.result)};
       tx.onabort=()=>{db.close();reject(tx.error)}
     }
   })
 }
 async function preview(r){
   try{
     const file=await attachment(r.proof);if(!file)throw Error();
     const box=document.createElement('dialog'),media=document.createElement(file.type.startsWith('image')?'img':'video');
     media.src=URL.createObjectURL(file);media.controls=true;media.alt='Complaint attachment';
     box.innerHTML='<button class="line">Close</button>';box.firstChild.onclick=()=>box.close();box.append(media);document.body.append(box);
     box.onclose=()=>{URL.revokeObjectURL(media.src);box.remove()};box.showModal()
   }catch{toast('Attachment unavailable on this device')}
 }
 $('#kind').innerHTML=opt(kinds);
 $('#raise').onclick=$('#raiseMore').onclick=()=>{accessTown=area;$('#proofError').textContent='';modal('#complaint')};
 $('#works').onsubmit=async e=>{
   e.preventDefault();
   const kind=$('#kind').selectedIndex,file=$('#proof').files[0],error=$('#proofError');
   if(file&&(file.size>5242880||!['image/jpeg','image/png','image/webp','video/mp4','video/webm'].includes(file.type))){error.textContent='Choose a JPG, PNG, WebP, MP4 or WebM up to 5 MB.';return}
   const r={id:'SLM-'+(1047+zones.indexOf(area)*100+data.records.length-5),title:$('#fault').value.trim(),site:$('#street').value.trim(),kind,phase:0,percent:0,workers:0,hours:0,cost:0,team:'Awaiting assignment',urgency:'Unrated',message:'Received for review.',user:true,history:[{date:when(),message:'Citizen report received'}]};
   if(file){
     r.proof=crypto.randomUUID();e.submitter.disabled=true;
     try{await attachment(r.proof,file)}catch{error.textContent='Unable to store this file. Remove it or try again.';return}finally{e.submitter.disabled=false}
   }
   if(area!==accessTown||!$('#complaint').open)return;
   data.records.unshift(r);
   if(!persist()){data.records.shift();error.textContent='Storage full. Report could not be saved.';return}
   $('#complaint').close();$('#works').reset();filter.value='';selected=r;display();$('#issues').scrollIntoView({block:'start'});toast('Saved locally · '+r.id)
 };
 $('#sampleLogin').hidden=!demo;
 $('#staffForm').onsubmit=async e=>{
   e.preventDefault();const chosen=$('#role').value;
   const ok=demo?$('#pin').value==='1042':await verifyOfficial(chosen).catch(()=>false);
   if(!ok){$('#loginError').textContent=demo?'Check the demo access code.':'This account has no verified access for that role.';return}
   if($('#officials').hidden)return;
   role=chosen;$('#officialLogin').hidden=true;$('#pin').value='';$('#loginError').textContent='';$('#roleName').textContent=$('#role').selectedOptions[0].textContent+' · Demo';
   $('#citizens').hidden=$('#raise').hidden=true;$('#office').hidden=false;
   workspace();window.startDispatch();window.scrollTo(0,0)
 };
 function leave(){
   role='';$('#office').hidden=true;$('#citizens').hidden=$('#raise').hidden=false;
   $('#officialLogin').hidden=false;$('#pin').value='';$('#loginError').textContent='';window.endDispatch?.();if(!$('#resolve').hidden)display()
 }
 button('#exitOffice',()=>{leave();window.scrollTo(0,0)});
 const task=()=>data.records.find(r=>r.id===$('#task').value);
 const openItems=()=>data.records.filter(r=>r.phase<4).sort((a,b)=>['Critical','High','Unrated','Medium','Low'].indexOf(a.urgency)-['Critical','High','Unrated','Medium','Low'].indexOf(b.urgency)||a.id.localeCompare(b.id));
 function workspace(){
   const items=openItems(),list=$('#priorities');
   list.replaceChildren();if(!items.length)list.textContent='All work is resolved.';
   items.forEach((r,i)=>{
     const b=document.createElement('button');b.className='priorityRow';
     b.innerHTML='<b>'+(i+1)+'</b><span data-literal>'+row(r.title,r.site+' · '+r.id)+'<small>'+esc(r.dependency||'Review impact and dependencies.')+'</small></span><span>'+badge(r)+'<small>'+r.workers+' crew</small></span>';
     b.onclick=()=>{choose(r);form.scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'});$('#phase').focus({preventScroll:true})};
     list.append(b)
   });
   $('#task').replaceChildren(...data.records.map(r=>new Option(r.id+' · '+r.title,r.id)));
   $('#historyLog').innerHTML=data.records.flatMap(r=>r.history.map(h=>({...h,id:r.id}))).sort((a,b)=>(b.time||0)-(a.time||0)).map(h=>'<p data-literal>'+row(h.id+' · '+h.message,h.date+' · '+(h.by||'Resident'))+'</p>').join('')||'No local updates yet.';
   $('#budget').readOnly=$('#capacity').readOnly=$('#cost').readOnly=role==='rescue';
   choose(selected||items[0]||data.records[0]);totals()
 }
 $('#phase').innerHTML=opt(phases.map((_,i)=>i),phases);
 function choose(r){
   $('#taskSite').textContent=r.site+' · '+area;
   $('#taskMedia').hidden=!r.proof;$('#taskMedia').onclick=()=>preview(r);
   $('#task').value=r.id;$('#phase').value=r.phase;$('#percent').value=r.percent;
   for(const k of editor)field(k).value=r[k];
   if(r.urgency==='Unrated')$('#urgency').value='Medium';
   $('#savedUpdate').textContent='';impact()
 }
 $('#task').onchange=()=>choose(task());
 $('#phase').onchange=()=>{const phase=numeric('phase');$('#percent').value=phase===4?100:phase===0?0:Math.min(99,Math.max(1,numeric('percent')));impact()};
 const sum=(items,k)=>items.reduce((a,r)=>a+r[k],0);
 function totals(){
   const items=openItems(),cost=sum(items,'cost'),crew=sum(items,'workers'),funds=data.budget-cost,spare=data.capacity-crew;
   $('#totals').innerHTML='<section class="spread">Estimated work cost <strong>'+rupees(cost)+'</strong></section>'+bar(data.budget?Math.min(100,cost/data.budget*100):cost?100:0)+'<section class="pairs">'+info(funds<0?'Funding gap':'Unallocated funds',rupees(Math.abs(funds)))+info('Crew needed / available',crew+' / '+data.capacity)+'</section><aside>'+(spare<0?(-spare)+' more crew needed.':spare+' crew available after allocation.')+(items.some(r=>!r.cost||!r.workers)?' Some reports still need estimates.':'')+'</aside>';
   impact()
 }
 function impact(){
   const others=openItems().filter(r=>r!==task()),active=numeric('phase')!==4;
   const balance=data.budget-sum(others,'cost')-(active?numeric('cost'):0),spare=data.capacity-sum(others,'workers')-(active?numeric('workers'):0);
   $('#impact').textContent='After update · '+(balance<0?rupees(-balance)+' over budget':rupees(balance)+' remaining')+' · '+(spare<0?(-spare)+' crew short':spare+' crew free');
   $('#impact').classList.toggle('short',balance<0||spare<0)
 }
 for(const k of ['budget','capacity'])field(k).oninput=()=>{
   if(!role||role==='rescue'||!field(k).checkValidity())return;
   data[k]=numeric(k);if(!persist())toast('Budget changes are temporary');totals()
 };
 form.oninput=()=>{$('#savedUpdate').textContent='';impact()};
 form.onsubmit=async e=>{
   e.preventDefault();const r=task(),phase=numeric('phase'),percent=numeric('percent'),out=$('#savedUpdate');
   if(!role||!r)return;
   if(!demo&&!(await verifyOfficial(role).catch(()=>false))){leave();return}
   if(!$('#workMessage').value.trim()||!$('#team').value.trim()){out.textContent='Enter a team and public update.';return}
   if((phase===4)!==(percent===100)||phase===0&&percent!==0){out.textContent='Use 100% for resolved work only and 0% for newly received reports.';return}
   const before={...r};
   for(const k of editor)if(k!=='cost'||role!=='rescue')r[k]=field(k).type==='number'?numeric(k):field(k).value.trim();
   r.phase=phase;r.percent=percent;r.history=[...r.history,{date:when(),time:Date.now(),message:phases[phase]+' · '+percent+'% · '+r.message,by:role==='rescue'?'Rescue team':'District officer'}];
   if(!persist()){Object.assign(r,before);out.textContent='Storage full. Update was not saved.';return}
   selected=r;filter.value='';display();out.textContent='Published locally · '+r.id;toast('Resident board updated')
 };
 button('#exportPlan',()=>{
   const rows=[['Area','Funds','Available crew','Open cost','Crew needed'],[area,data.budget,data.capacity,sum(openItems(),'cost'),sum(openItems(),'workers')],[],['ID','Issue','Site','Priority','Dependency','Team','Cost INR','Crew','Hours','Status','Progress %'],...openItems().map(r=>[r.id,r.title,r.site,r.urgency,r.dependency||'Review required',r.team,r.cost,r.workers,r.hours,phases[r.phase],r.percent])];
   const csv=rows.map(a=>a.map(x=>'"'+String(x).replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n');
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv'}));a.download='SOLUM-'+area+'-demo.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 });
 return {display,leave,authorized:()=>!!role}
})();
function showIssues(){civic.display()}
function leaveOffice(){civic.leave()}
translate();route();poll();setInterval(()=>{if(!document.hidden)poll()},2000);
