'use strict';
(()=>{
 let town,chosen,key,contactKey;
 const people=n=>n+(n===1?' person':' people');
 const count=rows=>rows.reduce((n,r)=>n+r.count,0);
 const open=()=>db.cases.filter(r=>r.stage!==4);
 const allowed=()=>!$('#officials').hidden&&civic.authorized();
 const closed=()=>$('#dispatchFilter').selectedIndex===1;
 const make=(label,active,click)=>{
   const b=document.createElement('button');
   b.textContent=label;b.setAttribute('aria-pressed',active);b.onclick=click;
   return b
 };
 function focusTown(z,id){
   town=z;chosen=id;$('#dispatchFilter').selectedIndex=0;
   place(z);render(true);
   if(innerWidth<900)$('#dispatchZone').scrollIntoView({block:'center'})
 }
 function tab(rescue){
   $('#dispatch').hidden=!rescue;$('#repairs').hidden=rescue;
   $('#dispatchTab').setAttribute('aria-pressed',rescue);
   $('#worksTab').setAttribute('aria-pressed',!rescue);
   if(rescue)render(true)
 }
 $('#dispatchTab').onclick=()=>tab(true);
 $('#worksTab').onclick=()=>tab(false);
 $('#dispatchFilter').onchange=()=>{chosen=null;render(true)};
 window.startDispatch=()=>{town=$('#town').textContent;chosen=null;$('#dispatchFilter').selectedIndex=0;tab(true)};
 function clearMessage(){
   $('#recipient').value=$('#instruction').value=$('#draft').textContent=$('#draftStatus').textContent='';
   $('#compose').hidden=true
 }
 window.endDispatch=()=>{clearMessage();contactKey=chosen=key=null;$('#operationsDetail').replaceChildren()};
 function draw(){
   if(!allowed()||$('#dispatch').hidden)return;
   const canvas=$('#zoneMap canvas'),metrics=size(canvas);if(!metrics)return;
   const [w,h,c]=metrics;
   const project=([x,y])=>[(x-77.2)/9.8*w,(19.85-y)/8.15*h];
   c.fillStyle='#e2f1f6';c.fillRect(0,0,w,h);
   if(land){
     const coast=new Path2D();
     for(const ring of land){
       ring.forEach((p,i)=>i?coast.lineTo(...project(p)):coast.moveTo(...project(p)));coast.closePath()
     }
     c.fillStyle='#bfdccb';c.fill(coast);c.strokeStyle='#528f79';c.stroke(coast)
   }
   c.strokeStyle='#164a4312';c.beginPath();
   for(let x=0;x<w;x+=38){c.moveTo(x,0);c.lineTo(x,h)}
   for(let y=0;y<h;y+=38){c.moveTo(0,y);c.lineTo(w,y)}
   c.stroke();c.fillStyle='#476c7b';c.font='italic 13px Georgia';c.fillText('Bay of Bengal',w*.59,h*.77);
   $('#markers').replaceChildren(...zones.map((z,i)=>{
     const [x,y]=project(places[z]),n=open().filter(r=>r.zone===z).length;
     const pin=make(z+'  ·  '+n,z===town,()=>focusTown(z));
     pin.style.left=x+'px';pin.style.top=y+'px';pin.className=i<2?'west':'east';return pin
   }))
 }
 new ResizeObserver(()=>{if(db)draw()}).observe($('#zoneMap'));
 function render(force=false){
   if(!allowed()||$('#dispatch').hidden)return;
   if(!db){$('#opsSummary').textContent='Waiting for drill data…';return}
   if(town!==$('#town').textContent){town=$('#town').textContent;chosen=null}
   const signature=()=>[town,chosen,online,!!land,closed(),...db.cases.map(r=>r.id+'-'+r.version)].join();
   if(!force&&signature()===key)return;

   const rows=open(),busy=team=>rows.find(r=>r.team===team);
   $('#opsSummary').textContent=(online?'':'Offline · ')+people(count(rows))+' · '+rows.length+' open groups · '+db.teams.filter(t=>!busy(t)).length+' of '+db.teams.length+' teams available · '+(browserDrill?'This browser only':'Local drill network');
   draw();
   $('#zoneRows').replaceChildren(...zones.map(z=>{
     const local=rows.filter(r=>r.zone===z);
     const b=make(z,z===town,()=>focusTown(z));
     const waiting=local.filter(r=>!r.team).length;
     const info=document.createElement('small');info.textContent=people(count(local))+' · '+waiting+(waiting===1?' unassigned group':' unassigned groups');b.append(info);return b
   }));
   const list=db.cases.filter(r=>r.zone===town&&(r.stage===4)===closed());
   const active=list.find(r=>r.id===chosen)||list[0];
   chosen=active?.id;
   key=signature();
   $('#roster').replaceChildren(...db.teams.map(t=>{
     const r=busy(t);
     const b=make(t+'  ·  '+(r?r.zone+' / '+caseArea(r)+' ↗':'Available'),!!r&&chosen===r.id,()=>focusTown(r.zone,r.id));
     b.disabled=!r;return b
   }));
   $('#dispatchZone').textContent=town;
   $('#groups').replaceChildren(...list.map(r=>{
     const b=make(caseArea(r)+' · '+r.need,r===active,()=>{chosen=r.id;render(true)});
     const info=document.createElement('small');info.textContent=r.count+(r.count===1?' person':' people')+' · '+r.floor+' · '+(r.team||db.states[r.stage]);b.append(info);return b
   }));
   const panel=$('#operationsDetail');
   if(active){
     detail(active,true);
     if(active.stage>0&&active.stage<4&&!db.teams.some(t=>!busy(t))){
       const p=document.createElement('p');p.textContent='All teams are assigned. Review deployments before assigning another group.';panel.append(p)
     }
   }else panel.textContent='No '+(closed()?'closed':'open')+' groups in this zone.';
   const next=active?.team&&!closed()&&online?active.id+active.team:'';
   if(contactKey!==next)clearMessage();
   contactKey=next;
   if(next){
     $('#compose').hidden=false;
     const [lon,lat]=places[town];
     const message='SOLUM DRILL ONLY — Do not deploy.\n'+active.team+' · '+caseArea(active)+' · '+town+'\nGroup of '+active.count+' · '+active.floor+' · '+active.need+'\nApproximate town centre only, not a pickup point.\nhttps://www.google.com/maps/search/?api=1&query='+lat+','+lon+'\nPlease acknowledge this practice assignment.';
     const update=()=>$('#draft').textContent=message+'\n'+$('#instruction').value.trim();
     $('#instruction').oninput=update;update()
   }
 }
 window.updateDispatch=render;
 function share(wa){
   const number=$('#recipient').value.replace(/[\s()-]/g,'');
   if(!/^\+[1-9]\d{7,14}$/.test(number)){
     $('#draftStatus').textContent='Enter a mobile number with its country code, starting with +.';$('#recipient').focus();return
   }
   const msg=encodeURIComponent($('#draft').textContent);
   $('#draftStatus').textContent='Review and send in your messaging app. Delivery is not tracked.';
   if(wa)window.open('https://wa.me/'+number.slice(1)+'?text='+msg,'_blank','noopener,noreferrer');
   else location.href='sms:'+number+(/iPhone|iPad/i.test(navigator.userAgent)?'&':'?')+'body='+msg
 }
 $('#waDraft').onclick=()=>share(true);$('#smsDraft').onclick=()=>share(false);
 $('#copyDraft').onclick=async()=>{
   try{await navigator.clipboard.writeText($('#draft').textContent);$('#draftStatus').textContent='Copied drill message.'}
   catch{$('#draftStatus').textContent='Select the message above and copy it manually.'}
 }
})();
