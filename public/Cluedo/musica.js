(() => {
  "use strict";
  // Only Giochi Società supplies the signed-in menu and its consent-aware player.
  let current, loading, panel, observer;
  const voices=new Set();
  function resource(file) {
    return new Promise((resolve,reject)=>{
      const css=file.endsWith(".css");
      const el=document.createElement(css?"link":"script");
      const url=new URL("/"+file,location.origin).href;
      if(css){el.rel="stylesheet";el.href=url;}
      else el.src=url;
      el.onload=()=>resolve();
      el.onerror=()=>{el.remove();reject(new Error(file));};
      document.head.append(el);
    });
  }
  async function load(){
    panel=document.createElement("div");
    panel.id="musica-youtube";
    panel.hidden=true;
    panel.style.position="fixed";
    document.body.append(panel);
    await resource("musica-youtube.css");
    if(!window.CookieYouTube)await resource("cookie-youtube.js");
    if(typeof window.CookieYouTube?.leggi!=="function")return;
    await resource("musica-youtube.js");
    const label=panel.querySelector('label[for="cerca-musica-youtube"]');
    if(label)Object.assign(label.style,{position:"absolute",width:"1px",height:"1px",clipPath:"inset(50%)",overflow:"hidden"});
  }
  function observeCall(){
    const call=document.getElementById("callMedia");
    if(!call)return;
    const sync=()=>{
      const active=new Set(call.querySelectorAll("audio,video"));
      for(const voice of voices)if(!active.has(voice)){
        window.MusicaYouTube.rimuoviVoce(voice);
        voices.delete(voice);
      }
      for(const voice of active)if(!voices.has(voice)){
        window.MusicaYouTube.registraVoce(voice);
        voices.add(voice);
      }
    };
    observer=new MutationObserver(sync);
    observer.observe(call,{childList:true,subtree:true});
    sync();
  }
  function hide(){
    current=null;
    observer?.disconnect();
    observer=null;
    if(!panel)return;
    panel.hidden=true;
    for(const voice of voices)window.MusicaYouTube?.rimuoviVoce(voice);
    voices.clear();
    // The existing player aborts any search, destroys its iframe and clears results.
    try {window.MusicaYouTube?.avvia({playerYouTube:false},location.origin);}
    finally {panel.querySelector("#player-musica-youtube")?.replaceChildren();}
  }
  async function activate(ticket){
    const live=()=>ticket===current && window.Rooms.getView()?.code===ticket.code && !!window.Rooms.getView()?.game;
    if(!(await window.Rooms.profile())?.name || !live())return false;
    const response=await fetch("/api/me-menu",{credentials:"same-origin",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
    if(!response.ok || !live())return false;
    const account=await response.json();
    if(!account.uid || account.preferenze?.playerYouTube!==true || !live())return false;
    await (loading ||= load());
    if(!live() || !window.MusicaYouTube)return false;
    window.MusicaYouTube.avvia(account.preferenze,location.origin);
    if(account.preferenze.abbassaMusicaConVoci)observeCall();
    return true;
  }
  function show(){
    const v=window.Rooms?.getView();
    if(!v?.game || v.local || window.CLUEDO_ASSETS || !/^https?:$/.test(location.protocol)){
      hide();
      return Promise.resolve(false);
    }
    if(current?.code===v.code)return current.ready;
    hide();
    const ticket=current={code:v.code};
    ticket.ready=activate(ticket).catch(()=>false);
    return ticket.ready;
  }
  window.MusicaTavolo={show,hide};
})();
