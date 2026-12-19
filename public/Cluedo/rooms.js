(() => {
  "use strict";
  const base=new URL("api/rooms",new URL("./",location.href));
  const storageKey="cluedo.seat.v2:"+base.pathname;
  const device=typeof navigator==="undefined"?"desktop":/iPad|Android(?!.*Mobile)/i.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1)?"tablet":/iPhone|iPod|Android.*Mobile/i.test(navigator.userAgent)?"mobile":"desktop";
  const visitor=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
  let session=null, paused=null, view=null, onUpdate=null, onNetwork=null, pollTimer=0, polling=false, working=false;
  try { session=JSON.parse(sessionStorage.getItem(storageKey));paused=JSON.parse(sessionStorage.getItem(storageKey+".paused")); } catch {}
  function persist(next) {
    session=next;
    try {if(next)sessionStorage.setItem(storageKey,JSON.stringify(next));else sessionStorage.removeItem(storageKey);}catch{}
  }
  async function request(suffix,method="GET",payload,token,url=base.href) {
    const headers={"Accept":"application/json"};
    if(token)headers["X-Cluedo-Seat"]=token;
    if(payload)headers["Content-Type"]="application/json";
    let response;
    try {response=await fetch(url+suffix,{method,headers,body:payload?JSON.stringify(payload):undefined,cache:"no-store",credentials:"same-origin",signal:AbortSignal.timeout(12000)});}
    catch {throw Error("Connessione alla stanza interrotta. Riprova tra poco.");}
    let data;try{data=await response.json();}catch{throw Error("Il servizio delle stanze non è disponibile su questo indirizzo.");}
    if(!response.ok){const err=Error(typeof data.error==="string"?data.error:(data.errore||data.message||"Operazione non riuscita."));err.status=response.status;throw err;}
    return data;
  }
  function deliver(v) {
    if(!v || !session || v.code!==session.code)return;
    if(view && v.rev<view.rev)return;
    const changed=!view || v.rev!==view.rev;
    view=v;onNetwork?.(true);if(changed)onUpdate?.(v);
  }
  function wake(ms=950){clearTimeout(pollTimer);if(session)pollTimer=setTimeout(poll,ms);}
  async function poll() {
    if(!session || polling || working){wake();return;}
    const old=session;
    polling=true;
    try {const v=await request("/"+old.code,"GET",null,old.token);if(session===old)deliver(v);}
    catch(err){
      if(session===old && [401,403,404,410].includes(err.status)){forget();onUpdate?.(null,err.message);}
      else onNetwork?.(false);
    } finally {polling=false;wake(document.hidden?3800:950);}
  }
  function forget(){clearTimeout(pollTimer);persist(null);view=null;}
  function keep(ticket){
    paused=ticket;
    try{if(ticket)sessionStorage.setItem(storageKey+".paused",JSON.stringify(ticket));else sessionStorage.removeItem(storageKey+".paused");}catch{}
  }
  async function enter(suffix,data){
    const r=await request(suffix,"POST",data);
    if(!r.code||!r.token||!r.view)throw Error("Il server non ha confermato il posto.");
    if(paused?.code===r.code)keep(null);view=null;persist({code:r.code,token:r.token});deliver(r.view);wake();return r.view;
  }
  async function act(action,...args){
    if(!session||!view||working)return false;
    const old=session;working=true;
    try {
      const v=await request("/"+old.code+"/action","POST",{action,args,rev:view.rev},old.token);
      if(action==="leave"){forget();onUpdate?.(null);return true;}
      if(session===old)deliver(v);return true;
    } catch(err) {
      if(err.status===409 && session===old){try{deliver(await request("/"+old.code,"GET",null,old.token));}catch{}}
      throw err;
    }finally{working=false;wake();}
  }
  window.Rooms={
    setup(update,net){onUpdate=update;onNetwork=net;},
    profile:()=>request("","GET",null,null,new URL("profile",base).href),
    async social(name="",message){
      const current=session;
      const data=await request((current?"/"+current.code:"")+"/social","POST",{name,message,visitor,device},current?.token);
      if(current!==session)throw Error("La stanza è cambiata.");
      return data;
    },
    pause(){keep(session);forget();},
    hasPause:()=>!!paused,
    async rejoin(){
      if(!paused)return;
      const old=paused;
      try{
        const v=await request("/"+old.code,"GET",null,old.token);
        persist(old);keep(null);view=null;deliver(v);wake();
      }catch(e){if([403,404,410].includes(e.status))keep(null);throw e;}
    },
    restore:code=>enter("/"+encodeURIComponent(code.toUpperCase())+"/restore",{}),
    hasSession:()=>!!session, getView:()=>view,
    async resume(){if(!session)return;const old=session;try{deliver(await request("/"+old.code,"GET",null,old.token));}
      catch(err){if([401,403,404,410].includes(err.status))forget();throw err;}finally{wake();}},
    signal:(method,msg)=>request("/"+session.code+"/signal",method,msg,session.token),
    list:()=>request(""),create:data=>enter("",data),join:(code,data)=>enter("/"+encodeURIComponent(code.toUpperCase())+"/join",data),
    availability:code=>request("/"+encodeURIComponent(code.toUpperCase())+"/availability"),act,forget
  };
  document.addEventListener("visibilitychange",()=>{if(!document.hidden && session)wake(10);});
})();
