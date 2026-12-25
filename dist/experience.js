'use strict';
const localeOptions=opt(localeCodes,Object.values(languages));
for(const id of ['locale','lang','spoken'])$('#'+id).innerHTML=localeOptions;
const plans={
 prepare:['Ask about supplies or warnings','Supplies','Warnings','Rescue Desk'],
 rescue:['Find a case or request help','Open requests','Shelter','Medical support'],
 resolve:['Find repairs by place, issue or ID','Waterlogging','Roads','Raise a complaint'],
 land:['Ask about floods or cyclone history','Flood','Cyclone','Site']
};
const current=()=>$('.view:not([hidden])');
const includesAny=(value,words)=>words.some(k=>value.includes(k.toLowerCase()));
const knows=(value,...keys)=>includesAny(value,keys.flatMap(k=>glossary.get(k)||[k]));
const norm=s=>s.toLowerCase().replace(/[–—-]/g,'').trim();
function guideFor(mode,query,box){
 const q=norm(query),panel=box.querySelector('.answer');
 if(readerRoot)hideVoice();
 all('.guideMedia video').forEach(v=>v.pause());
 panel.replaceChildren();
 function write(s,action,literal=false){
   const item=document.createElement(action?'button':'p');
   if(literal)item.dataset.literal='';
   item.textContent=s;
   if(action){item.type='button';item.onclick=action}
   panel.append(item);
 }
 const addHelp=()=>write('EMERGENCY SOS',()=>$('#help').click());
 const checklist=()=>{write('Essentials checklist',()=>$('#guide').scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'}))};
 if(!q){panel.hidden=true;return}
 panel.hidden=false;
 if(mode==='prepare'){
   if(knows(q,'Rescue Desk','help','sos','rescue')){write('Use Rescue Desk to practise requesting assistance.');write('Open Rescue Desk',()=>location.hash='rescue')}
   else if(knows(q,'Evacuation','evacuate','shelter','Shelter','leave'))write('If told to evacuate, go to the shelter designated by local authorities.');
   else if(knows(q,'medicines','medicine','child','baby','family','elder','Medical support','Pack medicines and any special food your family needs.'))write('Pack medicines and any special food your family needs.');
   else if(knows(q,'radio','battery','torch','light','power','Power'))write('Check your torch, radio and batteries.');
   else if(knows(q,'Warnings','alert','weather','news','imd')){write('Historical replay. Check official warnings.');write('Local bulletin',()=>location.hash='news')}
   else if(knows(q,'Supplies','supply','supplies','kit','food','water','torch','prepare','cyclone','storm','flood','emergency','battery','radio','Prepare','Cyclone','Flood')){write('Store drinking water and dry food.');write('Pack medicines and any special food your family needs.');checklist()}
   else{write('No matches');write('Local bulletin',()=>location.hash='news')}
 }else if(mode==='rescue'){
   if(knows(q,'Shelter','Food, shelter and contacts','food','meal','water supply','ఆహారం','உணவு','खाना','ഭക്ഷണം','ಆಹಾರ','খাবার','अन्न')){
     write('Food, shelter and contacts',()=>{const panel=$('.relief');panel.open=true;panel.scrollIntoView({block:'center'})});
     write('Fictional locations for this drill only. Do not travel here.')
   }else if(knows(q,'EMERGENCY SOS','help','sos','rescue me','medical','Medical support','Evacuation','Rising water','Mobility support')){
     const need=needs.find(n=>knows(q,n))||(q.includes('medical')?needs[0]:null);
     if(need)$('#need').value=need;
     addHelp();write('Training only · No emergency dispatch')
   }else{
     const hits=(db?.cases||[]).filter(r=>r.zone===zone&&(knows(q,'Open requests')?r.stage!==4:[caseArea(r),r.need,r.floor,db.states[r.stage]].some(x=>[x,localize(x)].some(v=>norm(v).includes(q)))));
     if(hits.length)write(hits.length===1?'One matching drill request.':hits.length+' matching drill requests.');
     for(const r of hits.slice(0,6))write(caseArea(r)+' · '+building(r)+' · '+r.need+' · '+db.states[r.stage],()=>{choose(r);$('#detail').scrollIntoView({block:'center'})});
     if(!hits.length){write('No matches');addHelp()}
   }
 }else{
   if(knows(q,'Cyclone','history','storm','track','hazard')||tracks.some(s=>norm(s[1])===q)){
     write('Storm archive',()=>location.hash='archive');
   }else if(knows(q,'Site','Flood','water','depth','build','wetland','marsh','plot','risk','land','construction','safe')){
     all('.plot').forEach(el=>write(el.querySelector('h3').textContent+' · '+word('Simulated depth')+' '+el.querySelector('strong').textContent));
     write('Zero depth does not mean safe.');write('Check wetlands, drainage and soil. Only local review can establish suitability.')
   }else{write('No matches');write('Storm archive',()=>location.hash='archive')}
 }
 const output=panel.textContent;
 const topic=output.includes('No matches')?null:
    output.includes('Store drinking')?0:
    /radio|warnings/.test(output)?1:
    /shelter|evacuate/i.test(output)?2:
    /medicines/.test(output)||knows(q,'medical','Medical support')?3:null;
 const copy=document.createElement('div');
 copy.className='answerCopy';
 const head=document.createElement('div');
 head.className='kicker';
 head.textContent='SOLUM guide';
 head.append(listenButton.cloneNode(true));
 copy.append(head,...panel.childNodes);
 panel.append(copy);
 panel.classList.toggle('illustrated',topic!==null);
 if(topic!==null)panel.append(guideMedia(topic,topic===0));
}
for(const [mode,[prompt,...options]] of Object.entries(plans)){
 if(mode==='resolve'||mode==='land')continue;
 const page=$('#'+mode),heading=page.querySelector('.heading,.planAnchor'),box=document.createElement('div');
 box.className='assistant';
 box.innerHTML='<form role="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><input type="search" maxlength="140" required autocomplete="off"><button class="primary">Search</button></form><div class="suggest"></div><div class="answer" role="status" hidden></div>';
 const field=box.querySelector('input'),results=box.querySelector('.answer');
 field.placeholder=prompt;field.setAttribute('aria-label',prompt);
 for(const text of options){
   const b=document.createElement('button');b.textContent=text;
   b.onclick=()=>{
     if(text==='EMERGENCY SOS')return $('#help').click();
     if(text==='Raise a complaint')return $('#raise').click();
     if(text==='Rescue Desk'){location.hash='rescue';return}
     field.dataset.suggestion=text;field.value=word(text);guideFor(mode,field.value,box)
   };box.querySelector('.suggest').append(b)
 }
 field.oninput=()=>{delete field.dataset.suggestion;results.hidden=true};
 const title=heading.querySelector('h2');
 function focusSearch(active){
   if(!title||page.hidden||page.classList.contains('searching')===active)return;
   const start=title.getBoundingClientRect(),from=box.getBoundingClientRect();
   page.classList.toggle('searching',active);
   if(reduced.matches||innerWidth<761)return;
   const end=title.getBoundingClientRect(),to=box.getBoundingClientRect();
   const settings={duration:440,easing:'cubic-bezier(.21,.8,.24,1)'};
   title.getAnimations().forEach(a=>a.cancel());
   title.animate([{transform:'translateY('+(start.bottom-end.bottom)+'px) scale('+start.height/Math.max(1,end.height)+')'},{transform:'none'}],settings);
   box.animate([{transform:'translateY('+(from.top-to.top)+'px)'},{transform:'none'}],settings);
 }
 field.onfocus=()=>focusSearch(true);
 box.addEventListener('focusout',()=>requestAnimationFrame(()=>{if(!box.contains(document.activeElement))focusSearch(false)}));

 field.onkeydown=e=>{if(e.key==='Escape'){results.hidden=true;field.blur()}};
 box.querySelector('form').onsubmit=e=>{e.preventDefault();guideFor(mode,field.value,box)};
 heading.after(box);
}
function invalidateResults(){all('.answer').forEach(a=>a.hidden=true)}
$('#works').addEventListener('submit',invalidateResults);
$('#progress').addEventListener('click',invalidateResults);
$('#zone').addEventListener('change',invalidateResults);
$('#siteZone').addEventListener('change',invalidateResults);
$('#locationBox').addEventListener('close',invalidateResults);
$('#request').addEventListener('submit',invalidateResults);
const audioPanel=$('#player'),speech=window.speechSynthesis;
let queueText=[],reading=false,paused=false,runId=0,activeLine,voiceList=[],readerRoot;
function phase(state){
 reading=state==='Pause'||state==='Resume';paused=state==='Resume';
 $('#say').textContent=state;document.body.classList.toggle('talking',reading&&!paused)
}
function halt(){
 runId++;activeLine?.classList.remove('reading');activeLine=null;
 if(reading)speech?.cancel();phase('Play');$('#speechStatus').textContent=''
}
function voices(){
 const lang=$('#spoken').value;
 voiceList=(speech?.getVoices()||[]).filter(v=>v.lang.toLowerCase().split(/[-_]/)[0]===lang).sort((a,b)=>Number(b.localService)-Number(a.localService));
 const select=$('#voices'),name=select.selectedOptions[0]?.textContent;
 select.replaceChildren(...voiceList.map((v,i)=>new Option(v.name,String(i))));
 const old=voiceList.findIndex(v=>v.name===name);if(old>=0)select.selectedIndex=old;
 select.hidden=!voiceList.length;
 $('#say').disabled=$('#repeat').disabled=!voiceList.length;
 if(!reading)$('#speechStatus').textContent=voiceList.length?'':'No voice. Install a device voice or choose another language.'
}
function utter(i,token){
 if(token!==runId)return;
 activeLine?.classList.remove('reading');
 if(!queueText[i])return halt();
 const [line,text]=queueText[i];
 activeLine=line;line.classList.add('reading');
 $('#speechStatus').textContent=text;$('#speechStatus').setAttribute('lang',$('#spoken').value);
 const u=new SpeechSynthesisUtterance(text);
 u.voice=voiceList[+$('#voices').value];u.lang=u.voice?.lang||$('#spoken').value+'-IN';u.rate=parseFloat($('#rate').value);
 u.onend=()=>utter(i+1,token);
 u.onerror=()=>{if(token===runId){halt();$('#speechStatus').textContent='No voice. Install a device voice or choose another language.'}};
 speech.speak(u)
}
function speak(){
 halt();if(!voiceList.length)return voices();
 const lang=$('#spoken').value,root=readerRoot;
 if(!root?.getClientRects().length)return hideVoice();
 const lines=root.querySelectorAll('#planTitle,p');
 queueText=[];
 for(const el of lines){
   if(el.closest('#player')||!el.getClientRects().length||el.closest('[hidden]')||el.closest('details:not([open])')&&!el.matches('summary')||el.parentElement.closest('.plot,.timestamp,.incident'))continue;
   const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
   let node,parts=[];
   while(node=walker.nextNode()){
     if(node.parentElement.closest('select,svg'))continue;
     const src=originals.get(node)?.text?.source||node.data;
     parts.push(node.parentElement.closest('[data-literal]')?src:localize(src,lang))
   }
   const full=parts.join(' ').replace(/\s+/g,' ').trim();
   if(full)for(const phrase of full.split(/(?<=[.!?।])\s+/u))queueText.push([el,phrase])
 }
 if(!queueText.length)return;
 phase('Pause');utter(0,runId)
}
function hideVoice(){
 halt();audioPanel.hidden=true;all('.audioTrigger').forEach(b=>b.setAttribute('aria-expanded','false'));
 document.body.append(audioPanel);readerRoot=null
}
const listenButton=$('#plan .audioTrigger');
document.addEventListener('click',e=>{
 const button=e.target.closest('.audioTrigger');
 const output=button?.closest('#plan,.answer');
 if(!output)return;
 const same=readerRoot===output;
 hideVoice();
 if(same)return;
 readerRoot=output;
 audioPanel.hidden=false;
 button.setAttribute('aria-expanded','true');
 voices();
 speak()
});
const watchOutput=new MutationObserver(()=>{
 if(readerRoot&&!readerRoot.getClientRects().length)hideVoice()
});
all('.answer,#prepare,#plan').forEach(el=>watchOutput.observe(el,{attributes:true,attributeFilter:['hidden','class']}));
document.addEventListener('click',e=>{
 if(readerRoot&&e.target.closest('nav,#help,#local,#locale'))hideVoice()
},true);

function guideMedia(index,video=false){
 const labels=['Emergency bag, water and food','Radio, phone and torch','A family arriving at a shelter','Medical kit and supplies'];
 const frame=document.createElement('figure');
 frame.className='guideMedia';
 const image=new Image();
 image.src='guide'+index+'.jpg';
 image.alt=labels[index];
 frame.append(image);
 if(video){
   const play=document.createElement('button');
   play.type='button';play.textContent='▶  Watch the visual guide · 12 s';
   play.onclick=()=>{
     const clip=document.createElement('video');
     clip.controls=true;clip.playsInline=true;clip.muted=true;
     clip.setAttribute('aria-label',labels.join(', '));
     clip.poster=image.src;clip.src='visual.mp4';
     clip.onerror=()=>frame.replaceChildren(image,play);
     frame.replaceChildren(clip);
     clip.play().catch(()=>{});
     clip.focus({preventScroll:true});
   };
   frame.append(play);
 }
 return frame
}
const planBox=$('#plan'),planCopy=document.createElement('div');
planCopy.className='planCopy';
planCopy.append(...planBox.childNodes);
planBox.append(planCopy,guideMedia(0,true));
window.addEventListener('hashchange',()=>all('.guideMedia video').forEach(v=>v.pause()));
$('#hideVoice').onclick=hideVoice;
$('#say').onclick=()=>{
 if(!reading)return speak();
 if(paused){speech.resume();phase('Pause')}else{speech.pause();phase('Resume')}
};
$('#repeat').onclick=speak;$('#silence').onclick=halt;
$('#spoken').onchange=()=>{halt();voices()};
$('#voices').onchange=halt;$('#rate').onchange=()=>{if(reading&&!paused)speak()};
speech?.addEventListener('voiceschanged',voices);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!audioPanel.hidden){e.preventDefault();hideVoice()}});
document.addEventListener('click',e=>{if(e.target.closest('main')&&!e.target.closest('#player,.audioTrigger')&&reading)hideVoice()},true);
function switchLanguage(lang){
 halt();language=lang;save('locale',lang);document.documentElement.lang=lang;
 $('#locale').value=$('#lang').value=$('#spoken').value=lang;$('#code').textContent=lang.toUpperCase();
 translate();
 all('input[data-suggestion]').forEach(input=>input.value=word(input.dataset.suggestion));
 renderLanguage(document.body);voices();
 document.title='SOLUM · '+word('Exercise only');
 if(storm){updateMap();$('#first').textContent=day(storm[3][0][0]);$('#last').textContent=day(storm[3].at(-1)[0])}
 if(!reduced.matches)current()?.animate([{opacity:.65},{opacity:1}],{duration:260})
}
$('#locale').onchange=$('#lang').onchange=e=>switchLanguage(e.target.value);
switchLanguage(language);
function motion(){
 if(reduced.matches)return;
 const page=current(),heading=page.querySelector('.heading h2'),ease='cubic-bezier(.17,.8,.25,1)';
 if(heading){
   if(page.matches('#rescue,#resolve,#land')){
     page.querySelectorAll(':scope > :not(.heading,.civicTop,[hidden]),.heading > button,.heading > label').forEach((el,i)=>{
       el.animate([{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}],
         {duration:510,delay:220+Math.min(i,4)*55,easing:ease,fill:'backwards'})
     });
     return
   }
   const group=page.querySelector('.assistant');
   if(!page.matches('#rescue,#resolve,#land'))heading.animate([{clipPath:'inset(0 0 94% 0)',transform:'translateY(18%) scale(1.02)'},{clipPath:'inset(-12% -8% -15% -8%)',transform:'none'}],{duration:680,easing:ease});
   group?.animate([{clipPath:'inset(0 78% 60% 0 round 40px)',opacity:.3},{clipPath:'inset(-8% -4% -8% -4% round 0)',opacity:1}],{duration:740,delay:260,easing:ease,fill:'backwards'})
 }
 page.querySelectorAll('.stats>div,.hero h1,.paper,.queue,.cityPanel,.suggest button,.timeline').forEach((el,i)=>el.animate([{transform:'translateY(13px)',opacity:.45},{transform:'none',opacity:1}],{duration:480,delay:Math.min(i,6)*44,easing:ease,fill:'backwards'}))
}
window.addEventListener('hashchange',()=>{document.body.classList.remove('premiere');hideVoice();invalidateResults();all('.searching').forEach(p=>p.classList.remove('searching'));motion()});
let introTimer;
function intro(){
 if(reduced.matches||current().id!=='atlas')return;
 clearTimeout(introTimer);
 const layer=$('#unveil');
 document.body.classList.remove('premiere');
 layer.replaceChildren(...Array.from('SOLUM',(ch,i)=>{
   const span=document.createElement('span');if(ch==='O')span.innerHTML='<img src="mark.svg" alt="">';else span.textContent=ch;span.style.animationDelay=i*75+'ms';return span
 }));
 void layer.offsetWidth;
 document.body.classList.add('premiere');
 introTimer=setTimeout(()=>document.body.classList.remove('premiere'),1900)
}
function replayIntro(){

 window.scrollTo(0,0);
 if(current().id==='atlas')intro();
 else{window.addEventListener('hashchange',intro,{once:true});location.hash='atlas'}
}
$('#enableMotion').onclick=()=>{chooseMotion('on',true);replayIntro()};


reduced.addEventListener('change',()=>{
 if(reduced.matches){
   document.body.classList.remove('premiere');
   document.getAnimations().forEach(a=>a.cancel())
 }else motion()
});
if(!reduced.matches&&!localRead('seen-motion-v2',false)&&current().id==='atlas'){
 save('seen-motion-v2',true);intro()
}
{
 const watch=new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{
   if(!isIntersecting||reduced.matches)return;watch.unobserve(target);
   target.animate([{opacity:.4,transform:'translateY(16px)'},{opacity:1,transform:'none'}],{duration:490,easing:'ease-out'})
 }));
 all('.light,.light h2,.sources,.study,#chart,.relief').forEach(el=>watch.observe(el))
}
motion();
// Animate the presentation of the new observation without interpolating measured values.
const readings=new Map();
new MutationObserver(records=>{
 if(reduced.matches||current().id!=='atlas')return;
 for(const {target} of records){
   if(readings.get(target)===target.textContent)continue;
   readings.set(target,target.textContent);
   target.animate([{opacity:.65,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:270,easing:'ease-out'})
 }
}).observe($('.stats'),{subtree:true,childList:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&reading)halt()});
