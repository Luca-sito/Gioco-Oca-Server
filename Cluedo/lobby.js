(() => {
  "use strict";
  if(new URLSearchParams(location.hash.slice(1)).has('auth_token'))history.replaceState(null,"",location.pathname+location.search);
  const root=document.getElementById("lobby"), $=s=>root.querySelector(s);
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const A=k=>window.CLUEDO_ASSETS?.["assets/"+k]||"assets/"+k;
  const local=location.protocol==="file:"||!!window.CLUEDO_ASSETS;
  const full={scarlett:"Signorina Scarlett",mustard:"Colonnello Mustard",white:"Signora White",green:"Reverendo Green",peacock:"Signora Peacock",plum:"Professor Plum"};
  const ids=Object.keys(full), short=id=>full[id].split(" ").at(-1);
  const invite=()=>new URL(location.href).searchParams.get("invito");
  const paths={
    players:'M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M9 10a4 4 0 1 1 0-8 4 4 0 1 1 0 8M16 3a4 4 0 0 1 0 7m2 4a5 5 0 0 1 4 5v2',
    clock:'M12 22a9 9 0 1 0 0-18 9 9 0 1 0 0 18M12 8v5l3 2M10 1h4',
    lock:'M4 10h16v11H4zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
    call:'M9 5a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6',
    cup:'M7 3h10v6a5 5 0 1 1-10 0zM7 5H2a6 6 0 0 0 6 6M17 5h5a6 6 0 0 1-6 6M12 14v6m-5 1h10',
    book:'M12 6q-4-3-10-2v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15',
    arrow:'m9 6 6 6-6 6', plus:'M5 12h14M12 5v14',down:'m6 9 6 6 6-6',
    dice:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2M7 7h.5M7 17h.5M17 7h.5M17 17h.5M12 12h.5',
    chat:'M3 4h18v13H9l-6 4V4ZM7 9h10M7 13h6',sound:'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14',
    shuffle:'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3',
    search:'M10 18a8 8 0 1 0 0-16 8 8 0 1 0 0 16m6-2 6 6'
  };
  const icon=id=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[id]+'"/></svg>';
  const pic=(url,cls="",alt="")=>'<img class="'+cls+'" src="'+A(url)+'" alt="'+esc(alt)+'" draggable="false">';
  const card=(id,alt="")=>pic('cards/'+id+'.webp','face',alt);
  const btn=(name,action,cls="",ic="")=>'<button type="button" class="'+cls+'" data-do="'+action+'">'+(ic?icon(ic):'')+name+'</button>';
  const select=(id,options,value)=>'<select id="'+id+'">'+options.map(([k,v])=>'<option value="'+k+'" '+(value===k?'selected':'')+'>'+v+'</option>').join('')+'</select>';
  const field=(title,ic,id,values,value)=>'<label class="gs-field">'+title+'<span>'+icon(ic)+select(id,values,value)+icon("down")+'</span></label>';
  const heading=(name,ic="")=>'<h2>'+(ic?icon(ic):'')+name+'</h2>';
  let refresh, heartbeat, hooks, waiting, joining, profile='', guest='', errorTimer, activity, lastChat=null,mode="fun", sound=true;
  const preferences={num:3,seconds:0,visibility:'public',call:0};
  let roster=ids.slice(), guests=ids.map(()=>"");
  function warn(text){const e=$('.gs-alert');if(!e)return;e.textContent=text;clearTimeout(errorTimer);errorTimer=setTimeout(()=>e.textContent='',4600);}
  function stop(){clearInterval(refresh);clearInterval(heartbeat);activity=null;delete root.dataset.vista;Presenze.stop();}
  function cover(){
    return '<div class="gs-hero">'+pic('board.jpg','estate')+'<div>'+pic('logo.png','wordmark','Cluedo')+'<span>Il mistero di Casa Tudor</span></div><div class="mini-fan">'+['mustard','peacock','scarlett'].map(id=>card(id)).join('')+'</div></div>';
  }
  function options(){
    const saved=local?LocalTable.hasSave():Rooms.hasPause();
    const settings=field('Numero giocatori','players','num',[3,4,5,6].map(n=>[n,n+' giocatori']),preferences.num)+
      field('Tempo di mossa','clock','seconds',[[0,'Senza limite'],[15,'15 secondi'],[30,'30 secondi'],[60,'1 minuto'],[90,'1 minuto e 30'],[120,'2 minuti']],preferences.seconds);
    return heading('Opzioni di gioco')+'<div class="gs-settings">'+
      '<div class="gs-label">Modalità partita</div><div class="gs-switch">'+['ranked','fun'].map((m,i)=>'<button data-mode="'+m+'" aria-pressed="'+(mode===m)+'">'+(i?'Divertimento':'Classifica')+'</button>').join('')+'</div>'+
      settings+(local?'':field('Tipo partita','lock','visibility',[['public','Pubblica'],['private','Privata · solo su invito']],preferences.visibility)+
      field('Chiamata del tavolo','call','call',[[0,'Disattivata'],[1,'Attivata']],preferences.call))+
      '<label class="gs-toggle">'+icon('sound')+'Suoni dei dadi e delle carte<input id="sound" type="checkbox" '+(sound?'checked':'')+'></label>'+
      (local?'<div class="gs-inset">'+icon('players')+'<div><strong>Un solo dispositivo</strong>Passatevi lo schermo a turno. Le carte vengono coperte prima di cambiare giocatore.</div></div>':people([]))+
      (saved?btn('Riprendi la partita',local?'resume':'rejoin','gs-resume'):'')+
      btn('Crea partita',local?'deal':'create','gs-create','plus')+
      btn('Regolamento','rules','gs-light','book')+'</div>';
  }
  function pair(id){
    return '<span class="coppia">'+card(id)+pic(id+'.png','pedina', 'Pedina di '+full[id])+'</span>';
  }
  function people(used){
    return '<fieldset class="gs-people"><legend>Scegli personaggio e pedina</legend><div>'+ids.map(id=>'<label class="character" title="'+full[id]+'"><input type="radio" name="personaggio" value="'+id+'" aria-label="'+full[id]+'" '+(used.includes(id)?'disabled':id===ids.find(x=>!used.includes(x))?'checked':'')+'>'+pair(id)+'</label>').join('')+'</div><output id="choice">'+full[ids.find(x=>!used.includes(x))]+'</output></fieldset>';
  }
  function ranks(wins){
    const map=new Map();for(const n of wins)map.set(n,(map.get(n)||0)+1);
    $('#ranking').innerHTML=[...map].sort((a,b)=>b[1]-a[1]).slice(0,12).map(([name,n],i)=>'<div class="leader"><b>'+(i+1)+'</b><strong>'+esc(name)+'</strong><span>'+n+(n===1?' vittoria':' vittorie')+'</span></div>').join('')||
      '<div class="gs-empty">'+icon('cup')+'<b>Classifica di Cluedo</b><span>Qui appariranno i vincitori delle partite in modalità Classifica.</span></div>';
  }
  function guide(){
    return heading("Come si gioca","book")+'<div class="gs-guide">'+['Obiettivo del gioco','Preparazione','Lancio e movimento','Passaggi segreti','Ipotesi','Convocazioni','Risposte private','Accusa finale','Accusa errata'].map((s,i)=>'<button data-rule="'+i+'"><span>'+String(i+1).padStart(2,'0')+'</span>'+s+icon("arrow")+'</button>').join("")+'</div>';
  }
  function localCenter(){
    return '<section class="gs-setup"><div class="gs-title"><h3>Giocatori al tavolo</h3>'+btn("Mescola pedine","mix","gs-light","shuffle")+'</div><p>Inserite i nomi in senso orario e scegliete un personaggio a testa.</p><div id="seating"></div></section>'+
      heading("Carte del gioco")+'<div class="gs-collection">'+[['Sospettati','scarlett',6],['Armi','candeliere',6],['Stanze','ballo',9]].map(([label,id,n],i)=>'<button data-collection="'+i+'">'+card(id)+'<strong>'+label+'<small>'+n+' carte</small></strong>'+icon("arrow")+'</button>').join('')+'</div>';
  }
  function seats(){
    const n=preferences.num;
    $('#seating').innerHTML=roster.slice(0,n).map((id,i)=>'<div class="gs-player"><span class="gs-counter">'+(i+1)+'</span><div class="gs-photo">'+card(id,full[id])+pic(id+'.png','gs-pawn')+'</div>'+
      '<div><input aria-label="Nome giocatore '+(i+1)+'" id="person'+i+'" maxlength="24" placeholder="Giocatore '+(i+1)+'" value="'+esc(guests[i])+'"><label aria-label="Personaggio '+(i+1)+'">'+select('pawn'+i,ids.map(x=>[x,short(x)]),id)+'</label></div></div>').join('');
    $('#seating').dataset.count=n;
  }
  function startShared(){
    const players=roster.slice(0,preferences.num).map((id,i)=>({id,name:guests[i].trim()||short(id)}));
    if(new Set(players.map(p=>p.name.toLowerCase())).size!==players.length)throw Error('Scegliete nomi diversi per distinguere i giocatori.');
    if(LocalTable.hasSave()&&!confirm('Iniziare una nuova partita e sostituire quella salvata?'))return;
    LocalTable.start(players,sound,preferences.seconds,mode);
  }
  function chatPanel(privateRoom=false){
    return '<section class="gs-chat">'+heading(privateRoom?'Chat del tavolo':'Chat')+
      '<div id="messages" role="log" aria-live="polite"></div><form id="gs-send"><button type="button" data-do="emoji" aria-label="Aggiungi una faccina" aria-expanded="false">😊</button><div class="emoji-list" hidden>'+['😀','😃','😄','😁','😂','😊','😉','😎','😍','😢','😡','😱','👍','👎','❤️','🔥','🎲','🏆','🎉','👋'].map(x=>'<button type="button" data-face="'+x+'">'+x+'</button>').join('')+'</div><input id="chatInput" autocomplete="off" aria-label="Messaggio" maxlength="300" placeholder="Scrivi un messaggio"><button>Invia</button></form></section>';
  }
  async function social(message){
    const key=activity;
    if(!key)return;
    const data=await Rooms.social(guest,message);
    if(activity!==key)return;
    const box=$('#messages'), list=$('#onlineList');
    if(box)renderMessages(box,data.messages);
    if(list){
      Presenze.render(data);
      badge("online",data.users?.length??data.people.length);
      const newest=data.messages.at(-1)?.at||0;
      if(lastChat===null || root.dataset.vista==='chat' || !mobile())lastChat=newest;
      badge("towardChat",data.messages.filter(m=>m.at>lastChat && m.name!==(profile||guest)).length);
    }
  }
  function renderMessages(box,items){
    const html=items.map(m=>'<p>'+Presenze.name(m.name)+': '+esc(m.text)+'</p>').join('');
    if(box.dataset.last===html)return;
    const bottom=!box.dataset.last||box.scrollHeight-box.scrollTop-box.clientHeight<45;
    box.dataset.last=html;box.innerHTML=html;if(bottom)box.scrollTop=box.scrollHeight;
  }
  function bindChat(scope,send,err){
    const form=scope.querySelector('#gs-send'),input=scope.querySelector('#chatInput');
    const trigger=form.querySelector('button'),picker=form.querySelector('.emoji-list');
    const toggle=show=>{picker.hidden=!show;trigger.setAttribute('aria-expanded',String(show));};
    trigger.onclick=()=>toggle(picker.hidden);
    picker.onclick=e=>{
      const face=e.target.closest('button')?.dataset.face;
      if(!face)return;
      if(input.value.length+face.length<=300)input.setRangeText(face,input.selectionStart,input.selectionEnd,"end");
      toggle(false);input.focus();
    };
    input.onfocus=()=>toggle(false);
    form.onsubmit=async e=>{e.preventDefault();const msg=input.value.trim();if(!msg||form.dataset.busy)return;form.dataset.busy='1';try{await send(msg);input.value='';input.focus();}catch(ex){err(ex.message);}finally{delete form.dataset.busy;}};
  }
  function pollChat(){
    activity={};bindChat(root,social,warn);
    const refreshChat=()=>{if(!document.hidden)social().catch(()=>{});};
    refreshChat();heartbeat=setInterval(refreshChat,3500);
  }
  function tableCard(r,mine){
    const partita={modalita:r.visibility==="private"?"privata":"pubblica",tempo:r.seconds||0,mediaAttiva:r.call,
      classificata:r.mode==="ranked",numGiocatoriAttuali:r.count,maxGiocatori:r.capacity};
    const people=(r.seats||[]).map(s=>'<div class="mini-giocatore">'+pic(s.id+'.png','avatar-partita-mini',full[s.id])+esc(s.name)+'</div>').join('');
    const action=mine?'<button class="btn-riprendi-scheda" data-restore="'+esc(r.code)+'">Riprendi</button>':'<button data-room="'+esc(r.id)+'">Entra</button>';
    return SchedePartita.disegna({partita,creatore:esc(r.host),cellulare:mobile(),giocatori:people,azioni:action});
  }
  async function listing(){
    const box=$('#tables');if(!box)return;
    try{
      const data=await Rooms.list();if(!box.isConnected)return;
      const mine=(data.mine||[]).map(r=>tableCard(r,true)).join('');
      const html=mine+data.rooms.map(r=>tableCard(r,false)).join('')||'<p>Nessuna partita disponibile</p>';
      if(box.dataset.last!==html){box.innerHTML=html;box.dataset.last=html;}
      Presenze.top(data);
    }catch(error){if(box.isConnected)box.textContent=error.message;}
  }
  function setTheme(dark){
    root.classList.toggle("gs-dark",dark);
    const label=$('.gs-gear [data-do=theme] span');
    if(label)label.textContent=dark?'Scuro':'Chiaro';
  }
  function gear(show){
    const box=$('.gs-gear');if(!box)return;
    box.hidden=!show;
    for(const b of root.querySelectorAll('[data-do=gear]'))b.setAttribute("aria-expanded",String(!!show));
  }
  const mobile=()=>matchMedia('(max-width:725px)').matches;
  function badge(action,n){
    const tag=$('#menuMobile [data-do="'+action+'"] .counter');
    if(tag){tag.hidden=!n;tag.textContent=n;}
  }
  function mobilePage(view){
    if(local || !mobile())return;
    if(view)root.dataset.vista=view;else delete root.dataset.vista;
    gear(false);
    if(view==='chat'){
      const box=$('#messages');box.scrollTop=box.scrollHeight;
      lastChat=null;badge('towardChat',0);
    }
    const panel=$('.gs-'+(view==='crea'?'options':'extra'));if(panel)panel.scrollTop=0;
    window.scrollTo(0,0);
  }
  function nav(){
    const items=local?[['Giocatori','seating','personemenugioco.png'],['Carte','collection','book']]:
      [['Tavoli','tables','personemenugioco.png'],['Online','online','amicionline.png'],['Chat','towardChat','chatonline.png']];
    const link=([label,action,file])=>btn((file.endsWith('.png')?pic(file):icon(file))+label,action);
    $('.gs-options h2').insertAdjacentHTML('beforeend','<button class="btn-lobby-menu" type="button" data-do="gear" aria-label="Menu della lobby" aria-expanded="false">'+pic('hamburgerbuttonmenugioco.png')+'</button>');
    root.insertAdjacentHTML('beforeend','<section hidden class="gs-gear"><header>Menu della lobby<button data-do="closeGear" aria-label="Chiudi menu">×</button></header>'+
      btn('Opzioni di gioco','options','','dice')+items.map(link).join('')+btn('Classifica','leaders','','cup')+btn('Regolamento','rules','','book')+btn('Tema <span></span>','theme','','shuffle')+'</section>'+
      '<nav id="menuMobile" aria-label="Lobby">'+[['Crea','options','creatavolo.png'],...items,['Opzioni','gear','impostazioni.png']].map(link).join('')+'</nav>');
    if(!local){
      $('#menuMobile [data-do=tables]').remove();
      for(const act of ['online','towardChat'])$('#menuMobile [data-do="'+act+'"]').insertAdjacentHTML('beforeend','<span class="counter" hidden></span>');
      for(const selector of ['.gs-options>h2','.gs-extra>h2:first-child','.gs-chat>h2']){
        $(selector).insertAdjacentHTML('beforeend','<button type="button" class="chiudi-vista" aria-label="Chiudi" data-do="tables">✕</button>');
      }
    }
    let dark=false;try{dark=localStorage.getItem('tema')==='scuro';}catch{}
    setTheme(dark);
  }
  function jump(sel,view){if(!local&&mobile()){mobilePage(view);return;}$(sel)?.scrollIntoView({block:'start'});}
  function closeEmoji(){
    const pop=$('.emoji-list');
    if(pop){pop.hidden=true;$('[data-do=emoji]').setAttribute('aria-expanded','false');}
  }
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape' || root.hidden || document.querySelector('dialog[open]'))return;
    if($('.emoji-list:not([hidden])'))closeEmoji();
    else if($('.gs-gear:not([hidden])'))gear(false);
    else mobilePage();
  });
  function lobby(h){
    stop();hooks=h;waiting=null;joining=null;
    const onlinePanel=(invite()?'<div class="invited">Hai ricevuto un invito.'+btn('Entra su invito','invite','gs-create')+'</div>':'')+'<div id="partite"><div id="tables">Caricamento…</div></div>'+chatPanel();
    root.innerHTML='<div class="gs-layout '+(local?'gs-local':'gs-online')+'"><section class="gs-col gs-options">'+options()+'</section>'+
      '<section class="gs-col gs-main">'+heading('CLUEDO')+(local?cover()+localCenter():onlinePanel)+'</section>'+
      '<section class="gs-col gs-extra">'+(local?heading('Top giocatori','cup')+'<div id="ranking"></div>'+guide():Presenze.colonna())+'</section></div><p role="alert" class="gs-alert"></p>';
    delete root.dataset.vista;
    nav();
    if(local){seats();ranks(LocalTable.winners());}
    else{
      const create=$('[data-do=create]');create.disabled=true;
      const accept=$('[data-do=invite]');if(accept)accept.disabled=true;
      Rooms.profile().then(p=>{
        if(!create.isConnected||waiting||joining)return;
        profile=p.name||'';guest='';
        if(!profile){
          // The separate LAN demo has no accounts. The hosted profile requires authentication.
          try{guest=sessionStorage.getItem('cluedo.lan.guest');}catch{}
          if(!guest)guest="Ospite "+crypto.getRandomValues(new Uint16Array(1))[0].toString(16).toUpperCase();
          try{sessionStorage.setItem('cluedo.lan.guest',guest);}catch{}
        }
        Presenze.setup(profile);create.disabled=false;if(accept)accept.disabled=false;pollChat();listing();refresh=setInterval(listing,3200);
      }).catch(e=>warn(e.message));
    }
    window.scrollTo(0,0);
  }
  function player(){
    return {...(guest?{name:guest}:{}),id:$('input[name=personaggio]:checked')?.value};
  }
  async function joinScreen(code){
    const data=await Rooms.availability(code);
    if(data.mine)return Rooms.restore(code);
    if(data.started||data.count>=data.capacity)throw Error('La partita è già iniziata o il tavolo è pieno.');
    stop();joining=code;
    root.innerHTML='<section class="gs-col gs-join">'+heading('Unisciti alla partita')+cover()+'<div class="gs-settings"><strong>'+data.count+' di '+data.capacity+' posti occupati</strong>'+people(data.used)+btn('Entra al tavolo','join','gs-create')+btn("Indietro","home","gs-light")+'</div></section><p role="alert" class="gs-alert"></p>';window.scrollTo(0,0);
  }
  function wait(v,h){
    const draft=$('#chatInput')?.value||'';
    hooks=h;stop();waiting=v;
    root.innerHTML='<section class="gs-col gs-wait">'+heading("Sala d’attesa")+'<div class="gs-wait-info"><h3>Tavolo di '+esc(v.seats[0].name)+'</h3><span>'+v.seats.length+' di '+v.capacity+' posti occupati · '+(v.seconds?v.seconds+' secondi per mossa':'Senza limite di tempo')+'</span>'+
      '<div class="gs-all">'+Array.from({length:v.capacity},(_,i)=>v.seats[i]?'<div>'+pair(v.seats[i].id)+'<b>'+esc(v.seats[i].name)+(v.seats[i].id===v.me?' (tu)':'')+'</b><small>'+short(v.seats[i].id)+'</small></div>':'<div>'+Deal.backHTML()+'<span>Posto libero</span></div>').join('')+'</div>'+
      '<p>'+(v.seats.length===v.capacity?(v.host?'Il tavolo è al completo.':'In attesa che la partita inizi.'):'In attesa degli altri giocatori…')+'</p>'+
      '<div class="gs-row">'+(v.host&&v.seats.length===v.capacity?btn('Inizia la partita','start','gs-create'):'')+btn('Invita','share')+btn("Regolamento","rules","gs-light")+btn('Lascia il tavolo','leave','gs-light')+'</div><output id="inviteBox"></output></div>'+chatPanel(true)+'</section><p class="gs-alert" role="alert"></p>';
    $('#chatInput').value=draft;pollChat();
  }
  const actions={
    gear:()=>gear($('.gs-gear').hidden),closeGear:()=>gear(false),
    theme:()=>{const dark=!root.classList.contains('gs-dark');setTheme(dark);try{localStorage.setItem('tema',dark?'scuro':'chiaro');}catch{}},
    options:()=>jump('.gs-options','crea'),tables:()=>jump('#partite'),online:()=>jump('.gs-extra h2:last-of-type','online'),towardChat:()=>jump('.gs-chat','chat'),
    seating:()=>jump('.gs-setup'),collection:()=>jump('.gs-collection'),leaders:()=>jump('.gs-extra','online'),
    rules:()=>hooks.rules(),home:()=>lobby(hooks),rejoin:()=>Rooms.rejoin(),resume:()=>LocalTable.resume(),
    deal:startShared,mix:()=>{for(let i=5;i>0;i--){const j=Math.floor(Math.random()*(i+1));[roster[i],roster[j]]=[roster[j],roster[i]];}seats();},
    create:()=>Rooms.create({...player(),capacity:preferences.num,seconds:preferences.seconds,mode,visibility:preferences.visibility,call:!!preferences.call,sound}),
    invite:()=>joinScreen(invite()),join:()=>Rooms.join(joining,player()),
    start:()=>Rooms.act('start'),leave:()=>{if(invite())history.replaceState(null,"",location.pathname);return Rooms.act('leave');},
    share:async()=>{const u=new URL(location.href);u.search='';u.hash='';u.searchParams.set('invito',waiting.code);
      const box=$('#inviteBox');box.innerHTML='<input aria-label="Link di invito" readonly value="'+esc(u.href)+'">';
      box.firstChild.select();try{await navigator.clipboard.writeText(u.href);box.append(" Link copiato");}catch{box.append(" Copia il link e invialo agli altri giocatori.");}}
  };
  root.oninput=e=>{const el=e.target;if(el.id.startsWith('person'))guests[+el.id.slice(6)]=el.value;};
  root.onchange=e=>{
    const el=e.target;
    if(Object.hasOwn(preferences,el.id))preferences[el.id]=el.id==='visibility'?el.value:+el.value;
    if(el.id==='sound')sound=el.checked;
    if(el.id==='num'&&local)seats();
    if(el.name==='personaggio')$('#choice').textContent=full[el.value];
    if(el.id.startsWith('pawn')){const i=+el.id.slice(4),j=roster.indexOf(el.value);[roster[i],roster[j]]=[roster[j],roster[i]];seats();}
  };
  root.onclick=async e=>{
    if(!e.target.closest('#gs-send'))closeEmoji();
    if(!e.target.closest('[data-do=gear],[data-do=theme]'))gear(false);
    const b=e.target.closest('button');if(!b||b.disabled)return;
    const d=b.dataset;
    if(d.mode){mode=d.mode;for(const m of root.querySelectorAll('[data-mode]'))m.setAttribute('aria-pressed',m===b);return;}
    if(d.rule!==undefined){hooks.rules(+d.rule);return;}
    if(d.collection!==undefined){hooks.collection(+d.collection);return;}
    if(!d.room&&!d.restore&&!actions[d.do])return;
    b.disabled=true;
    try{
      if(d.room)await joinScreen(d.room);
      else if(d.restore)await Rooms.restore(d.restore);
      else await actions[d.do]();
    }catch(e){warn(e.message);}finally{b.disabled=false;}
  };
  window.Lobby={show:lobby,wait,stop,chatPanel,bindChat,renderMessages};
})();
