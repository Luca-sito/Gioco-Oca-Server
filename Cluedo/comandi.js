(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const asset=k=>window.CLUEDO_ASSETS?.["assets/"+k]||"assets/"+k;
  for(const image of document.querySelectorAll('[data-common-icon]'))image.src=asset(image.dataset.commonIcon);
  let current, api, channel, poll=0, items=[],reading=0, locked=false;
  const opened=name=>!$('pannello-'+name).classList.contains('nascosto');
  function panel(name,open){
    $('pannello-'+name).classList.toggle('nascosto',!open);
    $('btn-'+name).setAttribute("aria-expanded",String(open));
    if(open && name==='chat'){
      render();$('chat-messaggi').scrollTop=$('chat-messaggi').scrollHeight;
      if(!matchMedia('(pointer:coarse)').matches)$('chat-input').focus();
    }
  }
  function shut(){
    MenuPartita.chiudi();panel('giocatori',false);panel('chat',false);
  }
  function toggle(name){
    const was=opened(name);shut();panel(name,!was);
  }
  function render(){
    if(!current)return;
    const chat=$('chat-messaggi');
    const end=items.at(-1)?.at||0;
    if(opened("chat"))reading=Math.max(reading,end);
    const count=items.filter(m=>m.at>reading && m.name!==current.seats.find(p=>p.id===current.me)?.name).length;
    $('badge-chat-partita').textContent=count;
    $('badge-chat-partita').style.display=count?'flex':'none';
    const html=items.map(m=>'<p><b>'+esc(m.name)+'</b> '+esc(m.text)+'</p>').join('')||
      '<p class="chat-info">'+(current.local?'I messaggi sono visibili a chi si passa questo dispositivo.':'I messaggi sono visibili solo ai partecipanti al tavolo.')+'</p>';
    if(chat.dataset.last!==html){
      const bottom=chat.scrollHeight-chat.scrollTop-chat.clientHeight<48;
      chat.innerHTML=html;chat.dataset.last=html;
      if(bottom)chat.scrollTop=chat.scrollHeight;
    }
  }
  async function refresh(text){
    const id=channel;
    if(!id||!current||locked)return;
    try{
      const data=current.local ? LocalTable.messages(text) : await Rooms.social("",text);
      if(id!==channel||!data)return;
      items=data.messages;render();$('chat-errore').textContent='';return true;
    }catch(error){if(id===channel)$('chat-errore').textContent=error.message;return false;}
  }
  function end(){
    shut();clearInterval(poll);channel=null;current=null;items=[];reading=0;
    $('chat-messaggi').replaceChildren();$('chat-messaggi').dataset.last='';
    $('chat-input').value='';$('chat-errore').textContent='';
    $('badge-chat-partita').style.display='none';$('lista-giocatori').replaceChildren();
    MusicaTavolo.hide();
  }
  function settings(){
    MenuPartita.impostaInterruttore('btn-toggle-suoni',api.getSound());
    MenuPartita.aggiornaSchermoIntero();
    const available=current?.call;
    $('btn-stato-media').disabled=!available;
    MenuPartita.impostaVideochiamata(CallRoom.active(),matchMedia('(pointer:coarse)').matches||CallRoom.active()&&!CallRoom.video(),false);
    if(!available)$('stato-menu-video').textContent='Disattivata';
    $('gs-exit-label').textContent=current?.local?'Salva e torna alla lobby':'Abbandona partita';
  }
  function update(v,blocked){
    if(!v?.game){end();return;}
    if(channel!==v.code){end();channel=v.code;current=v;if(!v.local){
      MusicaTavolo.show();
      poll=setInterval(()=>{if(!document.hidden)refresh();},2900);
    }}
    const changed=current?.me!==v.me;
    current=v;locked=!!blocked;
    if(changed||locked){shut();$('chat-input').value='';}
    for(const id of ['btn-menu','btn-chat','btn-giocatori'])$(id).disabled=locked;
    if(locked)return;
    const g=v.game;
    $('riga-turno').textContent='Giocatori · Giro '+g.round;
    $('lista-giocatori').innerHTML=g.players.map((p,i)=>{
      const where=Board.rooms[g.positions[p.id]]?.name || (Board.starts[p.id]===g.positions[p.id]?'Partenza':'Corridoio');
      return '<div class="giocatore-card '+(i===g.turn?'attivo':'')+'"><img alt="" src="'+asset(p.id+'.png')+'"><div><b>'+esc(p.name)+(p.id===v.me?' · tu':'')+'</b><small>'+where+' · '+p.count+' carte'+(p.out?' · Fuori gara':'')+'</small></div></div>';
    }).join('');
    settings();refresh();
  }
  function setup(callbacks){
    api=callbacks;
    MenuPartita.inizializza(()=>{panel('chat',false);panel('giocatori',false);settings();});
    $('btn-toggle-suoni').onclick=()=>{api.sound();settings();};
    $('btn-toggle-fullscreen').onclick=async()=>{
      try{
        const el=document.documentElement;
        if(document.fullscreenElement||document.webkitFullscreenElement)await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
        else await (el.requestFullscreen||el.webkitRequestFullscreen).call(el);
        settings();
      }catch{api.notify('La finestra attuale non supporta la modalità a tutto schermo.');}
    };
    document.addEventListener('fullscreenchange',MenuPartita.aggiornaSchermoIntero);
    $('btn-stato-media').onclick=()=>{shut();if(current?.call)api.call();};
    $('gs-exit').onclick=()=>{shut();api.leave();};
    $('pannello-menu').addEventListener('click',e=>{if(e.target.closest('[data-action]'))shut();});
    $('btn-chat').onclick=$('menu-show-chat').onclick=()=>toggle('chat');
    $('btn-giocatori').onclick=$('menu-show-players').onclick=()=>toggle('giocatori');
    document.addEventListener('click',e=>{
      if(!current)return;
      if(e.target.closest('[data-dismiss]')){shut();return;}
      if(!e.target.closest('#chat-wrapper,#menu-wrapper,#giocatori-wrapper,#pannello-giocatori'))shut();
    });
    document.addEventListener('keydown',e=>{if(e.key==='Escape')shut();});
    $('chat-input-riga').onsubmit=async e=>{
      e.preventDefault();const el=$('chat-input'),val=el.value.trim();
      if(!val||el.disabled)return;el.disabled=true;
      try{if(await refresh(val))el.value='';}finally{el.disabled=false;if(opened('chat'))el.focus();}
    };
  }
  window.Comandi={setup,update,end,shut};
})();
