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
  let refresh, heartbeat, hooks, waiting, joining, profile='', lastName='', errorTimer, activity, lastChat='',mode="fun", sound=true;
  const preferences={num:3,seconds:0,visibility:'public',call:0};
  let roster=ids.slice(), guests=ids.map(()=>"");
  function warn(text){const e=$('.gs-alert');if(!e)return;e.textContent=text;clearTimeout(errorTimer);errorTimer=setTimeout(()=>e.textContent='',4600);}
  function stop(){clearInterval(refresh);clearInterval(heartbeat);activity=null;}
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
      (local?'<div class="gs-inset">'+icon('players')+'<div><strong>Un solo dispositivo</strong>Passatevi lo schermo a turno. Le carte vengono coperte prima di cambiare giocatore.</div></div>':nick()+people([]))+
      (saved?btn('Riprendi la partita',local?'resume':'rejoin','gs-resume'):'')+
      btn('Crea partita',local?'deal':'create','gs-create','plus')+
      btn('Regolamento','rules','gs-light','book')+'</div>';
  }
  function nick(){return '<label class="gs-field">Nome al tavolo<input id="nick" maxlength="40" placeholder="Il tuo nome" autocomplete="nickname" value="'+esc(profile||lastName)+'" '+(profile?'readonly':'')+'></label>';}
  function people(used){
    return '<fieldset class="gs-people"><legend>Scegli il tuo personaggio</legend><div>'+ids.map(id=>'<label class="character" title="'+full[id]+'"><input type="radio" name="personaggio" value="'+id+'" aria-label="'+full[id]+'" '+(used.includes(id)?'disabled':id===ids.find(x=>!used.includes(x))?'checked':'')+'>'+card(id)+'</label>').join('')+'</div><output id="choice">'+full[ids.find(x=>!used.includes(x))]+'</output></fieldset>';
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
    return '<section class="gs-chat">'+heading(privateRoom?'Chat del tavolo':'Chat','chat')+
      '<div id="messages" role="log" aria-live="polite"></div><form id="gs-send"><button type="button" data-do="emoji" aria-label="Aggiungi una faccina">☺</button><input id="chatInput" autocomplete="off" aria-label="Messaggio" maxlength="300" placeholder="Scrivi un messaggio"><button>Invia</button></form></section>';
  }
  async function social(message){
    const key=activity;
    if(!key)return;
    const name=profile||$('#nick')?.value.trim()||lastName;
    if(message&&!waiting&&!name){$('#nick')?.focus();throw Error('Inserisci il nome al tavolo per scrivere in chat.');}
    const data=await Rooms.social(name,message);
    if(activity!==key)return;
    const box=$('#messages'), list=$('#onlineList');
    if(box)renderMessages(box,data.messages);
    if(list){
      $('#onlineCount').textContent=data.people.length;
      list.innerHTML=data.people.map(n=>'<div class="gs-presence"><i></i>'+esc(n)+'</div>').join('')||'<p>Nessun giocatore presente</p>';
    }
  }
  function renderMessages(box,items){
    const html=items.map(m=>'<p><time>'+new Date(m.at).toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'})+'</time><b>'+esc(m.name)+'</b> '+esc(m.text)+'</p>').join('')||'<div class="empty-message">Ancora nessun messaggio.</div>';
    if(box.dataset.last===html)return;
    const bottom=!box.dataset.last||box.scrollHeight-box.scrollTop-box.clientHeight<45;
    box.dataset.last=html;box.innerHTML=html;if(bottom)box.scrollTop=box.scrollHeight;
  }
  function bindChat(scope,send,err){
    const form=scope.querySelector('#gs-send'),input=scope.querySelector('#chatInput');
    form.querySelector('button').onclick=()=>{input.value=(input.value+'😊').slice(0,300);input.focus();};
    form.onsubmit=async e=>{e.preventDefault();const msg=input.value.trim();if(!msg||form.dataset.busy)return;form.dataset.busy='1';try{await send(msg);input.value='';input.focus();}catch(ex){err(ex.message);}finally{delete form.dataset.busy;}};
  }
  function pollChat(){
    activity={};bindChat(root,social,warn);
    const refreshChat=()=>{if(!document.hidden)social().catch(()=>{});};
    refreshChat();heartbeat=setInterval(refreshChat,3500);
    $('#nick')?.addEventListener('change',refreshChat);
  }
  async function listing(){
    const box=$('#tables');if(!box)return;
    try{
      const data=await Rooms.list();if(!box.isConnected)return;
      const mine=(data.mine||[]).map(r=>'<div class="gs-listing"><div><strong>Tavolo di '+esc(r.host)+'</strong><small>Il tuo posto · '+full[r.id]+'</small></div><button data-restore="'+esc(r.code)+'">Rientra</button></div>').join('');
      const html=mine+data.rooms.map(r=>'<div class="gs-listing"><div><strong>Tavolo di '+esc(r.host)+'</strong><small>'+r.count+' / '+r.capacity+' giocatori · '+(r.seconds?r.seconds+' s':'Senza limite')+' · '+(r.mode==='ranked'?'Classifica':'Divertimento')+(r.call?' · Chiamata attiva':'')+'</small><div class="mini-seats">'+(r.seats||[]).map(s=>pic(s.id+'.png','',s.name)+esc(s.name)).join(' ')+'</div></div><button data-room="'+esc(r.id)+'">Entra</button></div>').join('')||'<div class="gs-empty">'+icon('players')+'<b>Nessuna partita disponibile</b><span>Crea un tavolo o apri un invito per iniziare.</span></div>';
      if(box.dataset.last!==html){box.innerHTML=html;box.dataset.last=html;}
      ranks(data.winners);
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
  function nav(){
    const items=local?[['Giocatori','seating','personemenugioco.png'],['Carte','collection','book']]:
      [['Tavoli','tables','personemenugioco.png'],['Online','online','amicionline.png'],['Chat','towardChat','chatonline.png']];
    const link=([label,action,file])=>btn((file.endsWith('.png')?pic(file):icon(file))+label,action);
    $('.gs-options h2').insertAdjacentHTML('beforeend','<button class="btn-lobby-menu" type="button" data-do="gear" aria-label="Menu della lobby" aria-expanded="false">'+pic('hamburgerbuttonmenugioco.png')+'</button>');
    root.insertAdjacentHTML('beforeend','<section hidden class="gs-gear"><header>Menu della lobby<button data-do="closeGear" aria-label="Chiudi menu">×</button></header>'+
      btn('Opzioni di gioco','options','','dice')+items.map(link).join('')+btn('Classifica','leaders','','cup')+btn('Regolamento','rules','','book')+btn('Tema <span></span>','theme','','shuffle')+'</section>'+
      '<nav id="menuMobile" aria-label="Lobby">'+[['Crea','options','creatavolo.png'],...items,['Opzioni','gear','impostazioni.png']].map(link).join('')+'</nav>');
    let dark=false;try{dark=localStorage.getItem('tema')==='scuro';}catch{}
    setTheme(dark);
  }
  function jump(sel){$(sel)?.scrollIntoView({block:'start'});}
  document.addEventListener('keydown',e=>{if(e.key==='Escape')gear(false);});
  function lobby(h){
    stop();hooks=h;waiting=null;joining=null;
    const onlinePanel=(invite()?'<div class="invited">Hai ricevuto un invito.'+btn('Entra su invito','invite','gs-create')+'</div>':'')+'<div id="tables">Cerco i tavoli…</div>'+chatPanel();
    root.innerHTML='<div class="gs-layout '+(local?'gs-local':'gs-online')+'"><section class="gs-col gs-options">'+options()+'</section>'+
      '<section class="gs-col gs-main">'+heading('CLUEDO')+cover()+(local?localCenter():onlinePanel)+'</section>'+
      '<section class="gs-col gs-extra">'+heading('Top giocatori','cup')+'<div id="ranking"></div>'+(local?guide():heading('Giocatori online <b id="onlineCount">0</b>','players')+'<div id="onlineList"></div>')+'</section></div><p role="alert" class="gs-alert"></p>';
    if(!local && $('.invited') && matchMedia('(max-width:725px)').matches)$('.gs-settings').prepend($('.invited'));
    nav();
    if(local){seats();ranks(LocalTable.winners());}
    else{
      const input=$('#nick');
      Rooms.profile().then(p=>{if(!input.isConnected)return;profile=p.name||'';if(profile){input.value=profile;input.readOnly=true;}pollChat();}).catch(e=>warn(e.message));
      listing();refresh=setInterval(listing,3200);
    }
    window.scrollTo(0,0);
  }
  function player(){
    const name=$('#nick').value.trim();if(!name){$('#nick').focus();throw Error('Inserisci il tuo nome.');}
    lastName=name;return {name,id:$('input[name=personaggio]:checked')?.value};
  }
  async function joinScreen(code){
    const data=await Rooms.availability(code);
    if(data.mine)return Rooms.restore(code);
    if(data.started||data.count>=data.capacity)throw Error('La partita è già iniziata o il tavolo è pieno.');
    lastName=$('#nick')?.value.trim()||lastName;
    stop();joining=code;
    root.innerHTML='<section class="gs-col gs-join">'+heading('Unisciti alla partita')+cover()+'<div class="gs-settings"><strong>'+data.count+' di '+data.capacity+' posti occupati</strong>'+nick()+people(data.used)+btn('Entra al tavolo','join','gs-create')+btn("Indietro","home","gs-light")+'</div></section><p role="alert" class="gs-alert"></p>';window.scrollTo(0,0);
  }
  function wait(v,h){
    const draft=$('#chatInput')?.value||'';
    hooks=h;stop();waiting=v;
    root.innerHTML='<section class="gs-col gs-wait">'+heading("Sala d’attesa")+'<div class="gs-wait-info"><h3>Tavolo di '+esc(v.seats[0].name)+'</h3><span>'+v.seats.length+' di '+v.capacity+' posti occupati · '+(v.seconds?v.seconds+' secondi per mossa':'Senza limite di tempo')+'</span>'+
      '<div class="gs-all">'+Array.from({length:v.capacity},(_,i)=>v.seats[i]?'<div>'+card(v.seats[i].id)+'<b>'+esc(v.seats[i].name)+(v.seats[i].id===v.me?' (tu)':'')+'</b><small>'+short(v.seats[i].id)+'</small></div>':'<div>'+Deal.backHTML()+'<span>Posto libero</span></div>').join('')+'</div>'+
      '<p>'+(v.seats.length===v.capacity?(v.host?'Il tavolo è al completo.':'In attesa che la partita inizi.'):'In attesa degli altri giocatori…')+'</p>'+
      '<div class="gs-row">'+(v.host&&v.seats.length===v.capacity?btn('Inizia la partita','start','gs-create'):'')+btn('Invita','share')+btn("Regolamento","rules","gs-light")+btn('Lascia il tavolo','leave','gs-light')+'</div><output id="inviteBox"></output></div>'+chatPanel(true)+'</section><p class="gs-alert" role="alert"></p>';
    $('#chatInput').value=draft;pollChat();
  }
  const actions={
    gear:()=>gear($('.gs-gear').hidden),closeGear:()=>gear(false),
    theme:()=>{const dark=!root.classList.contains('gs-dark');setTheme(dark);try{localStorage.setItem('tema',dark?'scuro':'chiaro');}catch{}},
    options:()=>jump('.gs-options'),tables:()=>jump('#tables'),online:()=>jump('.gs-extra h2:last-of-type'),towardChat:()=>jump('.gs-chat'),
    seating:()=>jump('.gs-setup'),collection:()=>jump('.gs-collection'),leaders:()=>jump('.gs-extra'),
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
