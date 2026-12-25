'use strict';
(()=>{
 const form=$('#survey'),site=$('#locality'),lat=$('#lat'),lon=$('#lon'),canvas=$('#siteMap'),result=$('#assessmentResult');
 const presets={...cities,Tekkali:[84.19647,18.56597],Vijayawada:[80.648,16.506],Tirupati:[79.42,13.63],Srikakulam:[83.89,18.30],Coimbatore:[76.96,11.02],Bengaluru:[77.59,12.97],Wayanad:[76.08,11.61],Bhuj:[69.67,23.25],Latur:[76.56,18.4]};
 const full=z=>z+(['Tekkali','Visakhapatnam','Nellore','Vijayawada','Tirupati','Srikakulam','Kakinada'].includes(z)?', Andhra Pradesh':['Chennai','Madurai','Coimbatore'].includes(z)?', Tamil Nadu':'');
 const advice=['Review plot levels, drainage paths and foundation options for the house.','Review access for emergency vehicles, shared drainage and structural loads.','Review service access, stormwater capacity and occupancy requirements.','Check accessible evacuation routes, emergency access and backup services.','Check irrigation rights, seasonal drainage and permitted agricultural uses.'];
 const link=(label,url)=>'<a target="_blank" rel="noopener" href="'+url+'">'+label+' ↗</a>';
 $('#placeList').replaceChildren(...Object.keys(presets).map(z=>new Option(full(z),full(z))));
 const sourceLink=key=>link(...landEvidence.sources[key]);
 function renderRows({town,rows,extra},area){
   const available=rows.filter(r=>r.source).length;
   const missing=extra.requested?'Unavailable':'Not requested';
   const stats=[
     ['Plot area',Number(area).toLocaleString('en-IN',{maximumFractionDigits:4})+' m²','User entry · '+(area*10.76391).toLocaleString('en-IN',{maximumFractionDigits:1})+' ft²'],
     ['Surface elevation',extra.height||missing,'90 m grid · '+sourceLink('height')],
     ['2025 precipitation',extra.rain||missing,'~25 km grid · '+sourceLink('rain')]
   ];
   const scope=town?'Regional references for '+town+' · Pin within 5 km of the town point.':'No town reference within 5 km. Regional profiles are unavailable here.';
   $('#findings').innerHTML='<div class="evidenceStats">'+stats.map(([title,value,label])=>'<div><small>'+title+'</small><strong>'+value+'</strong><small>'+label+'</small></div>').join('')+'</div><h3>What the records show</h3><p>'+scope+' '+available+' of 7 checks have background data. Town matching does not confirm jurisdiction.</p>';
   $('#layerList').innerHTML='<table><thead><tr><th>Assessment</th><th>Published context</th><th>Missing plot evidence</th></tr></thead><tbody>'+rows.map(r=>'<tr><th scope="row">'+r.label+'</th><td>'+r.finding+(r.source?'<br>'+sourceLink(r.source):'')+'</td><td><span>'+r.status+'</span><br>'+r.step+(r.portal?'<br>'+sourceLink(r.portal):'')+'</td></tr>').join('')+'</tbody></table>';
 }
 let pending;
 let broad=false,point=null,report=null,failed=false;
 const invalidate=()=>{
   pending?.abort();pending=null;$('#createLand').disabled=false;$('#loadEvidence').textContent='';
   result.hidden=true;report=null;
   const file=$('#pdfFile');
   if(file.hasAttribute('href'))URL.revokeObjectURL(file.href);
   file.removeAttribute('href')
 };
 const projectPoint=()=>[lon.valueAsNumber,lat.valueAsNumber];
 function draw(){
   const metrics=size(canvas);if(!metrics)return;
   const [w,h,c]=metrics;
   c.fillStyle='#073b37';c.fillRect(0,0,w,h);
   if(!point||!land){c.fillStyle='white';c.font='15px sans-serif';c.fillText(!point?'Enter site coordinates':failed?'Map unavailable':'Loading map…',18,h/2);return}
   const [x0,y0]=broad?[82,22]:point,k=broad?Math.min(w/35,h/35):Math.min(w,h)/6,dx=k*Math.cos(y0*Math.PI/180);
   const xy=([x,y])=>[w/2+(x-x0)*dx,h/2-(y-y0)*k];
   const shore=new Path2D();
   for(const ring of land){
     ring.forEach((pt,i)=>{const [x,y]=xy(pt);if(i)shore.lineTo(x,y);else shore.moveTo(x,y)});shore.closePath()
   }
   c.fillStyle='#29705a';c.fill(shore);c.strokeStyle='#90ccae';c.lineWidth=1.2;c.stroke(shore);
   const step=broad?5:1;
   for(let n=0;n<140;n+=step){
     const [x,y]=xy([n,n]);path(c,[[x,0],[x,h]],null,'#e4fff31a');path(c,[[0,y],[w,y]],null,'#e4fff31a')
   }
   const [px,py]=xy(point);
   c.font='600 12px sans-serif';c.textAlign='center';
   const used=[[px,py-10]];
   for(const [name,pos] of Object.entries(presets)){
     const [x,y]=xy(pos);
     if(x<45||x>w-45||y<24||y>h-20||used.some(([a,b])=>Math.abs(x-a)<94&&Math.abs(y-b)<38))continue;
     used.push([x,y]);c.fillStyle='#e2fff3';c.fillRect(x-2,y-2,4,4);c.fillText(name,x,y-7)
   }
   for(const [rad,col] of [[20,'#baffe544'],[10,'white'],[6,'#035842']]){c.fillStyle=col;c.beginPath();c.arc(px,py,rad,0,TAU);c.fill()}
   c.fillStyle='#052f26';c.fillRect(px-21,py-38,42,21);c.fillStyle='white';c.fillText('Site',px,py-23);
   c.textAlign='left';c.fillText('N ↑',12,22);
 }
 new ResizeObserver(draw).observe(canvas);
 $('#extent').onclick=()=>{broad=!broad;$('#extent').textContent=broad?'Site view':'India view';draw()};
 const replay=s=>{if(s){selectStorm(s);location.hash='atlas'}};
 function refresh(){

   const valid=lat.value&&lon.value&&lat.validity.valid&&lon.validity.valid;
   point=valid?projectPoint():null;
   $('#mapName').textContent=point?site.value.split(',')[0]||'Selected site':'Site location';
   $('#streetMap').hidden=!point;


   if(point){
     const [x,y]=point;
     $('#streetMap').href='https://www.openstreetmap.org/?mlat='+y+'&mlon='+x+'#map=16/'+y+'/'+x;
     canvas.setAttribute('aria-label','Regional map centred on '+y+', '+x);
   }
   draw()
 }
 window.refreshLand=refresh;
 window.landUnavailable=()=>{failed=true;refresh()};
 function setPoint(z){
   [lon.value,lat.value]=presets[z];
   $('#pointInfo').textContent='Town reference point. Replace with your exact plot coordinates if known.';
   invalidate();refresh()
 }
 window.pickLand=z=>{site.value=full(z);setPoint(z)};
 window.pickLand($('#town').textContent);
 site.oninput=()=>{
   const z=Object.keys(presets).find(n=>[n,full(n)].some(v=>v.toLowerCase()===site.value.trim().toLowerCase()));
   if(z)setPoint(z);
   else{lat.value=lon.value='';$('#pointInfo').textContent='Custom locality. Enter both coordinates to locate your site.';refresh()}
 };
 lat.oninput=lon.oninput=()=>{$('#pointInfo').textContent='User-entered coordinates. Confirm the pin matches your site.';refresh()};
 form.addEventListener('input',invalidate);
 form.onsubmit=async e=>{
   e.preventDefault();if(!point||pending)return;
   const use=$('#purpose'),name=site.value.trim(),area=$('#square').value;
   const meta=[use.selectedOptions[0].textContent,area+' m²',lat.value+', '+lon.value,new Date().toLocaleDateString('en-IN',{dateStyle:'medium'})].join(' · ');
   const note=advice[use.selectedIndex]+' The entered area of '+area+' m² is unverified.';
   $('#landTitle').textContent=name;$('#reportMeta').textContent=meta;$('#useTitle').textContent='Planning for '+use.selectedOptions[0].textContent.toLowerCase();$('#useText').textContent=note;
   invalidate();
   let extra={};
   if($('#gridData').checked){
     const task=pending=new AbortController();
     $('#createLand').disabled=true;
     $('#loadEvidence').textContent='Checking published grids…';
     const cancel=setTimeout(()=>task.abort(),8500);
     extra=await landEvidence.lookup(point,task.signal);
     clearTimeout(cancel);
     if(task!==pending)return;
     pending=null;$('#createLand').disabled=false;
     $('#loadEvidence').textContent=extra.height&&extra.rain?'Grid data received.':'Some grid data could not be retrieved. You can retry.';
   }
   const data=landEvidence.assess(point,presets,extra);
   renderRows(data,area);
   report={name,meta,note,...data};result.hidden=false;
   try{saveAssessment(report,canvas);$('#pdfFile').hidden=false}
   catch(error){$('#pdfFile').hidden=true;toast('Use Print to save a PDF.');console.error(error)}
   result.focus({preventScroll:true});result.scrollIntoView({behavior:reduced.matches?'instant':'smooth'});
 };
 $('#printFile').onclick=()=>window.print();

})();

// Render two self-contained A4 pages locally. Canvas preserves local-script glyphs.
function saveAssessment({name,meta,note,rows,town,extra},map){
 const page=document.createElement('canvas');page.width=1240;page.height=1754;
 const c=page.getContext('2d'),pages=[];c.scale(2,2);
 const green='#08533d',ink='#10382e';
 function text(str,x,y,pt=12,bold=false,color=ink,max=540){
   c.fillStyle=color;c.font=(bold?'700 ':'400 ')+pt+'px Manrope,sans-serif';c.fillText(str,x,y,max)
 }
 function head(n,title){
   c.fillStyle='white';c.fillRect(0,0,620,877);c.fillStyle=green;c.fillRect(0,0,620,64);
   text('SOLUM',36,40,22,true,'white');text('LAND REPORT   /   0'+n,450,39,12,true,'white');
   text(title,36,105,24,true);text(meta,36,129,12);
   text('Preliminary checklist only   ·   No parcel survey, safety determination or building approval.',36,849,11,true,green)
 }
 function finish(){pages.push(Uint8Array.from(atob(page.toDataURL('image/jpeg',.92).split(',')[1]),x=>x.charCodeAt(0)))}
 head(1,name);
 text('Published context and missing plot records',36,166,17,true,green);
 rows.forEach(({label,status,step,finding,source},i)=>{
   const y=196+i*76;c.fillStyle='#e8f5ee';c.fillRect(34,y-16,549,23);
   text(label,40,y,13,true);text(status,405,y,11,true,green,170);
   text(finding,40,y+22,11);text(step,40,y+40,11,true,ink);
   if(source)text(landEvidence.sources[source][0],40,y+55,10,false,green)
 });
 text('Planning considerations',36,735,17,true);
 text(note.split('. ')[0]+'.',36,761);text(note.split('. ')[1]||'',36,781);
 text('Collect dated records and review findings with local authorities and qualified professionals.',36,812,11);finish();
 head(2,'Site map · '+name);
 const ratio=Math.min(254/map.width,165/map.height);
 c.drawImage(map,36,154,map.width*ratio,map.height*ratio);
 text('Site reference',307,173,15,true,green,264);
 text(name,307,202,12,true,ink,266);
 text('Regional map · Natural Earth coastline',307,230,11,false,ink,267);
 text('Confirm the pin against a plot survey.',307,252,11,false,ink,267);
 const missing=extra.requested?'Unavailable':'Not requested';
 text(town?'Within 5 km of the '+town+' reference point. Jurisdiction unverified.':'No town reference within 5 km.',36,350,12,true);
 text('Surface elevation · 90 m grid     '+(extra.height||missing),36,377);
 text('2025 precipitation · ~25 km grid     '+(extra.rain||missing),36,398);
 text('Regional and grid data cannot establish flood depth, setbacks or site safety.',36,424,11,true);
 text('Sources and verification portals',36,462,16,true,green);
 const keys=[...new Set([...rows.flatMap(r=>[r.source,r.portal]),...(extra.requested?['height','rain']:[])].filter(Boolean))];
 const annotations=[];
 keys.forEach((key,i)=>{
   const [label,url]=landEvidence.sources[key],y=492+i*23;
   text(label,36,y,10,true,green,250);text(new URL(url).hostname+' ↗',300,y,10,false,green,270);
   const bottom=Math.floor((877-y-5)*842/877);
   annotations.push('<< /Type /Annot /Subtype /Link /Rect [34 '+bottom+' 560 '+(bottom+19)+'] /Border [0 0 0] /A << /S /URI /URI ('+url+') >> >>')
 });
 text('Sources link to background data and portals. No parcel records were retrieved.',36,817,10);
 finish();
 const encode=s=>new TextEncoder().encode(s),parts=[],offset=[0];let length=0;
 function append(a){const bytes=typeof a==='string'?encode(a):a;parts.push(bytes);length+=bytes.length}
 function object(id,...body){offset[id]=length;append(id+' 0 obj\n');body.forEach(append);append('\nendobj\n')}
 append('%PDF-1.4\n');
 object(1,'<< /Type /Catalog /Pages 2 0 R >>');
 object(2,'<< /Type /Pages /Count 2 /Kids [3 0 R 6 0 R] >>');
 pages.forEach((data,i)=>{
   const id=3+i*3,cmd='q 595 0 0 842 0 0 cm /Image Do Q';
   object(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Image '+(id+1)+' 0 R >> >> '+(i===1?'/Annots ['+annotations.join(' ')+'] ':'')+'/Contents '+(id+2)+' 0 R >>');
   object(id+1,'<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+data.length+' >>\nstream\n',data,'\nendstream');
   object(id+2,'<< /Length '+cmd.length+' >>\nstream\n'+cmd+'\nendstream')
 });
 const start=length;
 append('xref\n0 9\n0000000000 65535 f \n'+offset.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 9 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF');
 const a=$('#pdfFile');a.href=URL.createObjectURL(new Blob(parts,{type:'application/pdf'}));a.download='SOLUM-'+name.replace(/[^\p{L}\p{M}0-9]+/gu,'-')+'.pdf';a.title='Two-page PDF · '+Math.ceil(length/1024)+' KB'
}
