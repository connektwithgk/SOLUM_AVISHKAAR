'use strict';
(()=>{
  const nav=all('nav a');
  const pageTitle=id=>document.querySelector('#'+id+' .heading h2');
  const ease='cubic-bezier(.42,.04,.18,1)';
  const travel=new Set();
  function measure(el){
    if(!el)return;
    const r=el.getBoundingClientRect();
    return {x:r.left+r.width/2,y:r.top+r.height/2,width:r.width,bottom:r.bottom,top:r.top,font:parseFloat(getComputedStyle(el).fontSize)}
  }
  function move(el,from,returning=false){
    const to=measure(el);
    if(!from?.width||!to.width||from.bottom<0||from.top>innerHeight)return;
    const x=from.x-to.x,y=from.y-to.y;
    const scaleY=from.font/to.font,scaleX=Math.min(scaleY*1.3,Math.max(scaleY*.72,from.width/to.width));
    const start='translate('+x+'px,'+y+'px) scale('+scaleX+','+scaleY+')';
    const title=el.tagName==='H2';
    if(title){
      const eyebrow=el.closest('.heading').querySelector('.kicker');
      eyebrow?.animate([{opacity:0},{opacity:0,offset:.65},{opacity:1}],{duration:1000,easing:'linear'})
    }
    const frames=title?[
      {transform:start,transformOrigin:'center',color:'#fff',textShadow:'0 1px 4px #10372c88'},
      {transform:'translate('+x*.56+'px,'+y*.40+'px) scale('+(scaleY+(1-scaleY)*.36)+')',transformOrigin:'center',color:'#10503c',textShadow:'none',offset:.43},
      {transform:'none',transformOrigin:'center',color:'#102e25'}
    ]:[
      {transform:start,transformOrigin:'center',opacity:returning?.28:1},
      {transform:'none',transformOrigin:'center',opacity:1}
    ];
    if(returning){
      frames.splice(0,1,{transform:start,transformOrigin:'center',opacity:0},
        {transform:'translateY(12px) scale(1.25)',transformOrigin:'center',opacity:0,offset:.42});
    }
    const a=el.animate(frames,{duration:title?1050:returning?680:760,easing:ease});
    if(title)el.classList.add('inFlight');
    travel.add(a);a.onfinish=a.oncancel=()=>{travel.delete(a);el.classList.remove('inFlight')}
  }
  // Measure both sides of a route change. The old title returns to its slot.
  window.deskTransition=view=>{
    cancelScroll();
    const before=nav.map(a=>measure(a.hidden?pageTitle(a.hash.slice(1)):a));
    const wasHidden=nav.map(a=>a.hidden);
    travel.forEach(a=>a.cancel());travel.clear();
    return ()=>{
      updateMorph();
      if(reduced.matches)return;
      nav.forEach((a,i)=>{
        const el=a.hidden?pageTitle(view):a;
        if(!el||wasHidden[i]&&a.hidden)return;
        if(a.hidden)el.getAnimations().forEach(anim=>anim.cancel());
        move(el,before[i],wasHidden[i])
      })
    }
  };
  const atlas=$('#atlas'),section=$('#prepare'),button=$('#prepareAction');
  const form=section.querySelector('form'),field=form.querySelector('input');
  const narrow=matchMedia('(max-width:580px)');
  function fitPrompt(){
    field.placeholder=narrow.matches?'Ask about this drill':plans.prepare[0];
    renderLanguage(field)
  }
  narrow.addEventListener('change',fitPrompt);fitPrompt();
  const checks=all('#guide input[type=checkbox]');
  const cache=new Map();
  let activeKey='',plan,waiting=false;
  const getKey=()=>storm?'plan-v1-'+$('#town').textContent+'-'+storm[0]:'';
  function progress(){
    $('#packed').textContent=checks.filter(c=>c.checked).length+' / '+checks.length
  }
  function persist(){
    if(!plan)return;
    cache.set(activeKey,plan);save(activeKey,plan)
  }
  function renderPlan(){
    if(!plan||!storm)return;
    const town=$('#town').textContent,pts=storm[3],p=pts[plan.at];
    const km=Math.round(distance(p,town));
    const prior=plan.at?distance(pts[plan.at-1],town):null;
    $('#planYear').textContent=storm[1]+' · '+storm[2];
    $('#planTown').textContent=town;
    $('#planContext').textContent=instant(p[0])+' · '+km+' km from storm centre';
    const line=prior===null?'Historical replay. Check official warnings.':distance(p,town)<prior?
      'The storm moved closer in this replay. Check your supplies and keep a radio ready.':
      'The storm did not move closer in this replay. Wait for the official all-clear.';
    $('#planFocus').textContent=line;
    checks.forEach((c,i)=>c.checked=!!plan.checked[i]);progress();
    renderLanguage(section)
  }
  function generate(){
    if(!storm){waiting=true;return}
    const key=getKey();
    if(plan&&activeKey===key)return;
    activeKey=key;
    const saved=cache.get(key)||localRead(key,null);
    plan=Number.isInteger(saved?.at)&&storm[3][saved.at]&&Array.isArray(saved.checked)?saved:{at:index,checked:checks.map(()=>false)};
    persist();renderPlan();waiting=false
  }
  window.invalidatePlan=()=>{
    if(getKey()!==activeKey){
      activeKey='';plan=null;field.value='';delete field.dataset.suggestion;
      section.querySelector('.answer').hidden=true;
      checks.forEach(c=>c.checked=false);progress();
      if(waiting||(!atlas.hidden&&section.getBoundingClientRect().top<innerHeight))generate()
    }
  };
  checks.forEach((c,i)=>c.addEventListener('change',()=>{
    const value=c.checked;generate();if(!plan)return;
    plan.checked[i]=value;c.checked=value;persist();progress()
  }));
  $('#locale').addEventListener('change',renderPlan);
  $('#lang').addEventListener('change',renderPlan);
  // Keep the original button and search control in the layout. Only the
  // visual bridge between them floats, so scroll reversal needs no timers.
  const bridge=document.createElement('div');
  bridge.className='bridge';bridge.dataset.literal='';bridge.hidden=true;bridge.setAttribute('aria-hidden','true');
  bridge.innerHTML='<div class="from"></div><div class="to"><span></span><b></b></div>';
  const label=bridge.querySelector('.from'),dest=bridge.querySelector('.to');
  label.append(button.querySelector('svg').cloneNode(true));
  dest.prepend(form.querySelector('svg').cloneNode(true));
  document.body.append(bridge);
  const clamp=v=>Math.max(0,Math.min(1,v));
  const mix=(a,b,t)=>a+(b-a)*t;
  const head=$('header');
  const margin=()=>head.offsetHeight+14;
  function resetBridge(){
    bridge.hidden=true;button.classList.remove('bridging');form.classList.remove('bridging')
  }
  function updateMorph(){
    const top=margin();
    document.documentElement.style.setProperty('--dock',top+'px');
    if(atlas.hidden){resetBridge();return}
    const start=button.getBoundingClientRect(),end=form.getBoundingClientRect();
    if(end.top<innerHeight-60&&section.getBoundingClientRect().bottom>0)generate();
    const t=clamp(scrollY/Math.max(1,scrollY+end.top-top));
    section.classList.toggle('arrived',t>.72||reduced.matches||(!frame&&section.getBoundingClientRect().top<innerHeight*.66));
    if(reduced.matches||scrollY<1||end.top<=top+1||form.contains(document.activeElement)){
      resetBridge();return
    }
    const k=t*t*(3-2*t);
    const y=mix(start.top+scrollY,top,t);
    if(bridge.hidden||dest.querySelector('span').textContent!==field.placeholder){
      if(label.firstChild.nodeType===3)label.firstChild.data=button.firstChild.data;
      else label.prepend(button.firstChild.data);
      dest.querySelector('span').textContent=field.placeholder;
      dest.querySelector('b').textContent=form.querySelector('button').textContent
    }
    bridge.style.cssText='transform:translate3d('+mix(start.left,end.left,k)+'px,'+y+'px,0);width:'+mix(start.width,end.width,k)+'px;height:'+mix(start.height,end.height,k)+'px;--fill:'+k;
    label.style.opacity=clamp(1.32-t*3);dest.style.opacity=clamp((t-.36)*2.6);
    bridge.hidden=false;button.classList.add('bridging');form.classList.add('bridging')
  }
  let frame=0,tick=0;
  function schedule(){if(!tick)tick=requestAnimationFrame(()=>{tick=0;updateMorph()})}
  function cancelScroll(){cancelAnimationFrame(frame);frame=0}
  function openPlan(){
    cancelScroll();stop();generate();
    field.value='';delete field.dataset.suggestion;
    section.querySelector('.answer').hidden=true;
    document.body.classList.remove('premiere');
    const from=scrollY;let start;
    const duration=reduced.matches?0:1750;
    const step=now=>{
      start??=now;
      const t=duration&&!reduced.matches?clamp((now-start)/duration):1;
      const to=scrollY+form.getBoundingClientRect().top-margin();
      window.scrollTo({top:mix(from,to,t*t*(3-2*t)),behavior:'instant'});
      updateMorph();
      if(t<1)frame=requestAnimationFrame(step);
      else{
        $('#planTitle').focus({preventScroll:true});
        frame=requestAnimationFrame(()=>{
          frame=0;
          const diff=form.getBoundingClientRect().top-margin();
          if(Math.abs(diff)>1)window.scrollBy({top:diff,behavior:'instant'});
          updateMorph()
        });
      }
    };
    frame=requestAnimationFrame(step)
  }
  button.onclick=bridge.onclick=openPlan;
  // The moving surface can leave the pointer between down and up.
  bridge.addEventListener('pointerdown',e=>{
    if(e.isPrimary&&e.button===0)bridge.setPointerCapture(e.pointerId)
  });
  for(const event of ['wheel','touchstart','pointerdown','keydown'])window.addEventListener(event,cancelScroll,{passive:true});
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule);
  window.addEventListener('hashchange',()=>{if(location.hash==='#prepare')openPlan();else schedule()});
  form.addEventListener('focusin',()=>{
    resetBridge();
    if(form.getBoundingClientRect().top>margin()+1)form.scrollIntoView({block:'start',behavior:'instant'})
  });
  field.addEventListener('blur',schedule);
  reduced.addEventListener('change',()=>{travel.forEach(a=>a.cancel());schedule()});
  new ResizeObserver(schedule).observe(atlas);
  if(location.hash==='#prepare')openPlan();
  else schedule()
})();

(()=>{
  all('#plan>*').forEach((el,i)=>el.style.setProperty('--delay',100+i*95+'ms'));
  const targets='.pack label,#guide h3,.incident,.plot,.paper,.queue,.cityPanel,.answer p,.study,.replay,.summaryTile,.workPanel,#rows button,.official a';
  const observer=new IntersectionObserver(entries=>{
    let i=0;
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting)continue;
      observer.unobserve(target);
      if(reduced.matches||target.matches(':focus-within'))continue;
      target.animate([{opacity:.25,transform:'translateY(17px)'},{opacity:1,transform:'none'}],
        {duration:620,delay:Math.min(i++,5)*65,easing:'cubic-bezier(.18,.78,.24,1)',fill:'backwards'});
    }
  },{threshold:.04});
  function register(root){
    if(root.nodeType!==1)return;
    if(root.matches(targets))observer.observe(root);
    root.querySelectorAll(targets).forEach(el=>observer.observe(el))
  }
  register($('#main'));
  new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(register))).observe($('#main'),{childList:true,subtree:true});
})();
