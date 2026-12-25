// Only use a public Supabase publishable key here. Never put secrets in web/.
const provider={url:'',publishableKey:''};
const checkAccess=(()=>{
  const configured=!!(provider.url&&provider.publishableKey);
  const desks={'#rescue':'Rescue Desk','#report':'Rescue Desk','#resolve':'Resolve','#land':'Report'};
  const modal=document.createElement('dialog');
  modal.id='access';
  modal.setAttribute('aria-labelledby','accessTitle');
  modal.innerHTML=`
    <button type="button" id="closeAccess" aria-label="Close">×</button>
    <div class="signal" aria-hidden="true"><i></i><i></i><i></i><img src="mark.svg" alt=""></div>
    <div class="accessBody">
      <small id="destination"></small><h2 id="accessTitle">Sign in to SOLUM</h2>
      <p>One sign-in for Rescue Desk, Resolve and Report.</p>
      <button id="google" class="line"><b>G</b> Continue with Google</button>
      <form id="phoneAuth">
        <label>Mobile number<input type="tel" autocomplete="tel" required pattern="[+][1-9][0-9]{7,14}" value="+91"></label>
        <label hidden>Verification code<input type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" pattern="[0-9]{6,8}"></label>
        <button class="primary">Send code</button>
        <button type="button" id="changePhone" hidden>Change number</button>
      </form>
      <p id="authStatus" role="status"></p>
      <button id="practice" class="primary">Continue in demo mode →</button>
    </div>`;
  document.body.append(modal);
  const pick=q=>modal.querySelector(q);
  const google=pick('#google'),form=pick('form'),message=pick('#authStatus'),practice=pick('#practice');
  const [phone,code,submit,change]=form.elements;
  const logout=document.getElementById('logout');
  let client,ready=false,target='',previous='#atlas',busy=false;
  const callback=location.origin+location.pathname;
  function session(active){
    ready=active;logout.hidden=!active;
    logout.textContent=configured?'Sign out':'Leave demo mode';
  }
  function enter(){
    session(true);modal.close();
    if(target)location.hash=target;
    target='';
  }
  function step(verify){
    code.parentElement.hidden=change.hidden=!verify;
    phone.readOnly=code.required=verify;
    submit.textContent=verify?'Verify code':'Send code';
    code.value='';message.textContent='';
    if(verify)code.focus();
  }
  function reset(){phone.value='+91';step(false)}
  change.onclick=()=>{reset();phone.focus()};
  pick('#closeAccess').onclick=()=>modal.close();
  modal.addEventListener('close',()=>{if(configured)reset()});
  practice.hidden=configured;
  if(!configured){
    try{session(localStorage.getItem('solum-drill-demoAccess')==='true')}catch{session(false)}
    google.disabled=phone.disabled=submit.disabled=true;
    phone.value='';phone.placeholder='+91  ••••• •••••';
    message.textContent='Google and SMS are offline in this drill. Explore all three desks without sharing personal details.';
    practice.onclick=()=>{save('demoAccess',true);enter()};
  }
  async function run(task){
    if(busy)return;
    busy=google.disabled=submit.disabled=change.disabled=true;
    message.textContent='Connecting…';
    try{await task()}
    catch{message.textContent='Could not connect. Check your details and try again.'}
    finally{busy=google.disabled=submit.disabled=change.disabled=false}
  }
  if(configured){
    run(async()=>{
      const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
      client=createClient(provider.url,provider.publishableKey,{auth:{flowType:'pkce'}});
      const {data,error}=await client.auth.getSession();
      if(error)throw error;
      message.textContent='';
      if(data.session){
        const {data:user,error}=await client.auth.getUser();
        if(error||!user.user)throw error;
        const saved=sessionStorage.getItem('solumReturn');
        if(new URLSearchParams(location.search).has('code')||saved){
          sessionStorage.removeItem('solumReturn');
          history.replaceState(null,'',callback+location.hash);
          if(Object.hasOwn(desks,saved))target=saved;
        }
        enter()
      }
      client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){session(false);route()}});
    });
    google.onclick=()=>run(async()=>{
      sessionStorage.setItem('solumReturn',target);
      const {error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:callback}});
      if(error)throw error;
    });
    form.onsubmit=e=>{
      e.preventDefault();
      run(async()=>{
        if(!code.required){
          const {error}=await client.auth.signInWithOtp({phone:phone.value});
          if(error)throw error;
          step(true);message.textContent='Enter the code sent by SMS.';
        }else{
          const {data,error}=await client.auth.verifyOtp({phone:phone.value,token:code.value,type:'sms'});
          if(error||!data.session)throw error;
          enter()
        }
      })
    }
  }else form.onsubmit=e=>e.preventDefault();
  logout.onclick=async()=>{
    if(client){
      const {error}=await client.auth.signOut({scope:'local'});
      if(error){toast('Could not sign out. Please retry.');return}
    }
    save('demoAccess',false);session(false);leaveOffice();location.hash='atlas'
  };
  window.verifyOfficial=async role=>{
    if(!configured)return false;
    const {data,error}=await client.auth.getUser();
    return !error&&data.user?.app_metadata?.solum_role===role
  };
  return ()=>{
    const hash=location.hash;
    if(!Object.hasOwn(desks,hash)){previous=hash==='#news'?'#news':'#atlas';target='';return}
    if(ready)return;
    target=hash;history.replaceState(null,'',previous);
    pick('#destination').textContent=desks[target];
    requestAnimationFrame(()=>{if(target&&!ready&&!modal.open)modal.showModal()})
  }
})();
