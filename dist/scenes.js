'use strict';
const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
// A visitor can choose motion for this site independently of the OS.
const systemMotion=matchMedia('(prefers-reduced-motion: reduce)');
const reduced=new EventTarget();
let motionChoice='system';
try{motionChoice=localStorage.getItem('solum-motion')||'system'}catch{}
function chooseMotion(choice,remember=false){
  motionChoice=['on','off'].includes(choice)?choice:'system';
  if(remember)try{localStorage.setItem('solum-motion',motionChoice)}catch{}
  reduced.matches=motionChoice==='system'?systemMotion.matches:motionChoice==='off';
  document.documentElement.dataset.motion=reduced.matches?'off':'on';

  $('#enableMotion').hidden=motionChoice!=='system'||!reduced.matches;

  reduced.dispatchEvent(new Event('change'))
}
systemMotion.addEventListener('change',()=>chooseMotion(motionChoice));
chooseMotion(motionChoice);

const TAU=2*Math.PI;
function size(el){
  const w=el.clientWidth,h=el.clientHeight,d=Math.min(2,devicePixelRatio||1);
  if(!w||!h)return;
  el.width=Math.round(w*d);el.height=Math.round(h*d);
  const c=el.getContext('2d');c.scale(d,d);return [w,h,c];
}
function path(c,points,fill,stroke,width=1){
  c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
  if(fill){c.closePath();c.fillStyle=fill;c.fill()}
  if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
}
function dot(c,x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,TAU);c.fill()}
function label(c,x,y,text,col='#effcf8',font='bold 13px Manrope'){
  c.font=font;c.lineJoin='round';c.lineWidth=4;c.strokeStyle='#042b24e0';c.strokeText(text,x,y);c.fillStyle=col;c.fillText(text,x,y)
}
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
const relief=new Image(), spiral=new Image();
relief.onload=spiral.onload=()=>{if(typeof storm!=='undefined'&&storm)updateMap()};
relief.src='terrain.webp';spiral.src='spiral.webp';
const places={Tekkali:[84.23,18.61],Visakhapatnam:[83.3,17.69],Chennai:[80.27,13.08],Nellore:[79.99,14.44]};
const cities={...places,Kolkata:[88.36,22.57],Bhubaneswar:[85.82,20.30],Hyderabad:[78.49,17.39],Kochi:[76.27,9.93],Mumbai:[72.88,19.08],Delhi:[77.21,28.61],Kakinada:[82.24,16.99],Puducherry:[79.81,11.93],Madurai:[78.1,9.93],Paradip:[86.6,20.3]};
let cloudLayers,scene,spin=0,lastDraw=0;
function drawAtlas(land,track,index,target,zoom,india,tilted){
  const metrics=size($('#ocean'));if(!metrics)return;
  const [w,h,ctx]=metrics,phone=w<=760;
  const back=document.createElement('canvas');back.width=ctx.canvas.width;back.height=ctx.canvas.height;
  const c=back.getContext('2d');c.scale(back.width/w,back.height/h);
  const top=phone?h-375:0,H=h-top,mid=phone?w*.52:w*.69,cy=top+H*.52;
  const p=track[index],lon=india?80:p[1],lat=india?21:p[2],k=tilted?.68:1;
  const scale=(india?Math.min((phone?w:w*.60)/36,H*.83/(35*k)):Math.min(H/7.6,(phone?w:w*.60)/10))*zoom;
  const project=([x,y])=>[mid+(x-lon)*scale*Math.cos(lat*Math.PI/180),cy-(y-lat)*scale*k];
  let [ex,ey]=project(p.slice(1));
  const bg=c.createRadialGradient(mid,cy,0,mid,cy,w*.64);
  bg.addColorStop(0,'#358b70');bg.addColorStop(.48,'#175743');bg.addColorStop(1,'#042b24');c.fillStyle=bg;c.fillRect(0,0,w,h);
  c.save();c.beginPath();c.rect(0,top,w,H);c.clip();
  const landPath=new Path2D();
  for(const ring of land){
    ring.forEach((pt,i)=>{const [x,y]=project(pt);i?landPath.lineTo(x,y):landPath.moveTo(x,y)});landPath.closePath()
  }
  c.shadowColor='#6dd9b766';c.shadowBlur=24;c.fillStyle='#2b6955';c.fill(landPath);c.shadowBlur=0;
  c.save();c.clip(landPath);
  if(relief.naturalWidth){
    c.drawImage(relief,0,top,w,H);c.globalCompositeOperation='color';c.fillStyle='#65d5b1';c.fillRect(0,top,w,H);
    c.globalCompositeOperation='source-over'
  }
  c.restore();c.strokeStyle='#b5f2df';c.lineWidth=1.2;c.stroke(landPath);
  for(let n=-90;n<=150;n+=india?5:1){
    let [x,y]=project([n,n]);path(c,[[x,top],[x,h]],null,'#d8f8ee15');path(c,[[0,y],[w,y]],null,'#d8f8ee15')
  }
  const wind=rng(248);
  for(let i=0;i<1300;i++){
    const x=wind()*w,y=top+wind()*H,d=Math.hypot(x-ex,(y-ey)/k);
    const a=Math.atan2((y-ey)/k,x-ex)+1.97+Math.sin(x/80)*.12;
    const l=3+wind()*13;
    path(c,[[x,y],[x+Math.cos(a)*l,y+Math.sin(a)*l*k]],null,'#e0faf224',.8)
  }
  c.restore();
  const radius=india?42:Math.min(H*.63,w*(phone?.59:.317))*Math.sqrt(zoom);
  const fade=c.createLinearGradient(phone?0:0,phone?top:0,phone?0:w,phone?top+70:0);
  fade.addColorStop(0,'#042b24');fade.addColorStop(phone?.1:.22,'#042b24fb');fade.addColorStop(phone?1:.51,'#042b2400');
  const coords=track.map(o=>project(o.slice(1)));
  scene=()=>{
    ctx.drawImage(back,0,0,w,h);
    ctx.save();ctx.beginPath();ctx.rect(0,top,w,H);ctx.clip();
    ctx.save();ctx.translate(ex,ey);ctx.scale(1,k);
    for(let n=1;n<=3;n++){
      ctx.beginPath();ctx.arc(0,0,radius*n*.26,0,TAU);ctx.strokeStyle='#d2f7eb29';ctx.lineWidth=1;ctx.stroke()
    }
    ctx.restore();
    if(spiral.naturalWidth){
      const layers=tilted?7:1;
      for(let i=0;i<layers;i++){
        ctx.save();ctx.translate(ex,ey-radius*.022*i);ctx.scale(1,k);ctx.rotate(-spin);
        ctx.globalAlpha=tilted?.39:1;
        const r=radius*(1-i*.054);ctx.drawImage(spiral,-r,-r,2*r,2*r);ctx.restore()
      }
    }
    ctx.lineCap='round';ctx.lineJoin='round';
    path(ctx,coords.slice(0,index+1),null,'#0e2d2388',5);
    path(ctx,coords.slice(0,index+1),null,'#ffffff',2.3);
    ctx.setLineDash([6,7]);path(ctx,coords.slice(index),null,'#fff1b5',2);ctx.setLineDash([]);
    coords.forEach(([x,y],i)=>{if(i%2===0&&i!==index)dot(ctx,x,y,2.8,i<index?'#ffffff':'#ffe998')});
    dot(ctx,ex,ey,11,'#fcb453');dot(ctx,ex,ey,6,'#0b2a20');
    const boxes=[];
    for(const name of [target,...Object.keys(cities).filter(n=>n!==target)]){
      const [x,y]=project(cities[name]);const focus=name===target;
      if(x<(phone?10:w*.395)||x>w-12||y<top+28||y>h-34||(!focus&&Math.hypot(x-ex,y-ey)<40))continue;
      const len=name.length*(focus?8:7)+10;
      const left=x<ex&&x-len>(phone?5:w*.395)||x+len>w;
      const tx=left?x-len:x+10,ty=y-9;
      if(boxes.some(([a,b,l])=>Math.abs(b-ty)<25&&tx<a+l&&a<tx+len))continue;
      boxes.push([tx,ty,len]);
      if(focus){dot(ctx,x,y,13,'#82f6d436');dot(ctx,x,y,8,'#042b24')}
      dot(ctx,x,y,focus?4.8:2.7,focus?'#c7ffde':'#c0e8db');
      label(ctx,tx,ty,name,focus?'#b8ffd9':'#d4f3e9',focus?'bold 15px Manrope':'600 12px Manrope')
    }

    ctx.restore();ctx.fillStyle=fade;ctx.fillRect(0,0,w,h)
  };scene()
}
function renderFrame(t){
  if(!document.hidden&&!$('#atlas').hidden&&$('#ocean').getBoundingClientRect().bottom>0&&!reduced.matches&&scene&&t-lastDraw>=40){
    spin+=Math.min(t-lastDraw,60)*.000047;lastDraw=t;scene()
  }
  requestAnimationFrame(renderFrame)
}
requestAnimationFrame(renderFrame);

// Orthographic projection of an invented neighbourhood. Elevation is in metres.
function drawCity(depth,rotation,flat,reports,selected){
  const dim=size($('#city'));if(!dim)return;
  const [w,h,c]=dim,angle=Math.PI*(.19+rotation/2),co=Math.cos(angle),si=Math.sin(angle);
  const scale=Math.min(w/16,(h-74)/(rotation%2?9.3:8.7)),k=flat?.74:.54;
  const project=(x,y,z=0)=>[w*.5+(x*co-y*si)*scale,h*.54+(x*si+y*co)*scale*k-(flat?0:z*scale*.25)];
  function rect(x,y,a,b,z){return [[x-a,y-b],[x+a,y-b],[x+a,y+b],[x-a,y+b]].map(([u,v])=>project(u,v,z))}
  function box(x,y,a,b,z,color,side){
    const top=rect(x,y,a,b,z),base=rect(x,y,a,b,0);
    for(let j=0;j<4;j++){const n=(j+1)%4;
      if(top[n][0]<top[j][0])path(c,[base[j],base[n],top[n],top[j]],side[j%2], '#0b2e2344')
    }
    path(c,top,color,'#effcf842',.7)
  }
  const base=c.createLinearGradient(0,0,0,h);base.addColorStop(0,'#f6fbf9');base.addColorStop(1,'#eaf3f0');c.fillStyle=base;c.fillRect(0,0,w,h);
  for(let n=-16;n<=16;n++){
    path(c,[project(n,-16),project(n,16)],null,'#12573b10');path(c,[project(-16,n),project(16,n)],null,'#12573b10')
  }
  path(c,rect(0,0,5.8,4.7,0),'#3b6d5d','#a1cdbf');
  let blocks=[],rand=rng(113);
  for(let i=0;i<6;i++){
    const x=(i%3-1)*3.65,y=(i<3?-1:1)*2.05;
    path(c,rect(x,y,1.5,1.71,0),'#539480','#80bca9');
    blocks.push({x,y,z:9.6,a:.88,b:.78,i});
    for(let n of [-1,1])for(let j of [-1,0,1])blocks.push({x:x+j*.93,y:y+1.26*n,z:1+rand()*3.3,a:.36,b:.31,i:-1})
  }
  for(let n of [-1,1])path(c,[project(n*1.82,-4.7),project(n*1.82,4.7)],null,'#fff8');
  path(c,[project(-5.8,0),project(5.8,0)],null,'#fff8');
  if(depth){
    const surface=rect(0,0,5.8,4.7,depth);
    path(c,surface,'rgba(42,160,251,'+(.28+depth*.13)+')','#64d9ff');
    c.save();c.clip();
    for(let j=0;j<360;j++){
      const [u,v]=project(rand()*12-6,rand()*10-5,depth);
      path(c,[[u,v],[u+rand()*scale*.5,v-.65]],null,'#bbf3ff52',.75)
    }
    c.restore()
  }
  const pins=$('#pins');pins.replaceChildren();
  blocks.sort((a,b)=>project(a.x,a.y)[1]-project(b.x,b.y)[1]).forEach(({x,y,z,a,b,i})=>{
    if(depth>z)return;
    const name='ABCDEF'[i],on=selected===name;
    box(x,y,a,b,z-depth,i<0?'#7dbaa7':on?'#d5f8ed':'#dff9f1',on?['#62deb7','#41bd96']:['#4f907b','#7ebda9']);
    if(i<0)return;
    if(!flat)for(let f=3.2;f<z;f+=3.2)if(f>depth)path(c,rect(x,y,a,b,f-depth).filter((v,j,a)=>v[1]>project(x,y,f-depth)[1]-scale*.47),null,'#1a453780');
    const signals=reports.filter(r=>r.block===name&&r.stage!==4);
    if(!flat){
      for(let f=0;f<3;f++){
        const height=1.7+3.2*f-depth;
        if(height<=0)continue;
        const ring=rect(x,y,a,b,height);
        const lit=signals.some(r=>r.floor===['Ground','First','Second'][f]);
        ring.forEach(([u,v],j)=>{
          const [endX,endY]=ring[(j+1)%4];if(endX>=u)return;
          for(let n=1;n<=4;n++){
            const t=n/5;
            const px=u+(endX-u)*t,py=v+(endY-v)*t;
            path(c,[[px,py],[px+(endX-u)*.09,py+(endY-v)*.09]],null,lit?'#ffda86':'#26574799',scale*.073)
          }
        })
      }
    }
    if(signals.some(r=>r.floor==='Roof'))path(c,rect(x,y,a,b,z-depth),null,'#ffc268',2.5);
    let [left,top]=project(x,y,z-depth);
    const pin=document.createElement('button'),count=reports.filter(r=>r.block===name&&r.stage!==4).length;
    pin.className='pin'+(on?' on':'');pin.textContent=count;pin.title=caseArea({zone,block:name});pin.setAttribute('aria-label',pin.title+', '+count+' open reports');
    pin.style.left=left+'px';pin.style.top=(top+5)+'px';pin.onclick=()=>chooseBlock(name);pins.append(pin)
  })
}
