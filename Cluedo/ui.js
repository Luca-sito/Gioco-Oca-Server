(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const people = ["scarlett","mustard","white","green","peacock","plum"];
  const weapons = ["candeliere","chiave","corda","pugnale","rivoltella","tubo"];
  const rooms = Object.keys(Board.rooms);
  const names = {...Object.fromEntries(rooms.map(id => [id,Board.rooms[id].name])),
    scarlett:"Signorina Scarlett",mustard:"Colonnello Mustard",white:"Signora White",green:"Reverendo Green",
    peacock:"Signora Peacock",plum:"Professor Plum",candeliere:"Candeliere",chiave:"Chiave inglese",corda:"Corda",
    pugnale:"Pugnale",rivoltella:"Rivoltella",tubo:"Tubo di piombo"};
  const groups = {Sospettati:people,Armi:weapons,Stanze:rooms};
  const short = id => names[id].split(" ").pop();
  const asset = path => window.CLUEDO_ASSETS?.[path] || path;
  const photo = id => asset("assets/"+id+".png");
  const card = id => asset("assets/cards/"+id+".webp");
  const esc = value => String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let view, game, me, dealing=false, noticeTimer, modalType="", activeDeal="",phaseKey="";
  const body=$("modalBody"),dialog=$("modal");
  let effects=true, soundCode="", animating=false, pending=null,epoch=0;
  const act=async(action,...args)=>{if(animating)return false;try{return view?.local?LocalTable.act(action,...args):await Rooms.act(action,...args);}catch(e){notify(e.message);return false;}};
  function notify(message) {
    $("notice").textContent=message; clearTimeout(noticeTimer);
    noticeTimer=setTimeout(()=>$("notice").textContent="",3500);
  }
  function modal(title, html, type="regular") {

    modalType=type; dialog.classList.toggle("zoomed",type==="zoom");
    $("modalTitle").textContent=title; body.innerHTML=html;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=0; $("close").focus({preventScroll:true});
  }
  function close() { if (dialog.open) dialog.close(); body.replaceChildren(); modalType=""; }
  dialog.addEventListener("close",()=>{if(!dialog.open){body.replaceChildren();modalType="";}});
  $("close").onclick=close;
  const img = (url,alt="")=>'<img src="'+url+'" alt="'+esc(alt)+'" draggable="false">';
  const portrait = id => '<span class="portrait">'+img(card(id))+'</span>';
  const button = (action,label,style="primary wide")=>'<button type="button" class="'+style+'" data-action="'+action+'">'+label+'</button>';
  function cardGrid(ids, action) {
    return '<div class="card-grid">'+ids.map(id=>'<button type="button" data-'+action+'="'+id+'">'+img(card(id),names[id])+'<span>'+names[id]+'</span></button>').join("")+'</div>';
  }
  function location(id) {
    if(Board.rooms[id]) return Board.rooms[id].name;
    if(Object.values(Board.starts).includes(id)) return "Casella di partenza";
    return "Corridoio";
  }
  function destLabel(id) {
    if(Board.rooms[id]) return Board.rooms[id].name;
    const n=Board.nodes[id];return "Casella "+String.fromCharCode(65+n.col)+(n.row+1);
  }
  function layoutBoard(surface,isZoom=false) {
    const pos = game?.positions || Board.starts;
    const placed = {};
    for(const [id,loc] of Object.entries(pos)) (placed[loc] ||= []).push({id,type:"pawn"});
    if(game) for(const [id,loc] of Object.entries(game.weapons)) (placed[loc] ||= []).push({id,type:"weapon"});
    const holder=surface.querySelector("[data-pieces],#pieces");
    const targets=surface.querySelector("[data-targets],#targets");
    const pieces=[];
    for(const [loc,items] of Object.entries(placed)) {
      const point=Board.nodes[loc];
      items.forEach(({id,type},i)=>{
        const cols=Math.min(3,items.length), rowsHere=Math.ceil(items.length/cols);
        const colsHere=Math.min(cols,items.length-Math.floor(i/cols)*cols);
        const dx=Board.rooms[loc]?(i%cols-(colsHere-1)/2)*4.1:0;
        const dy=Board.rooms[loc]?(Math.floor(i/cols)-(rowsHere-1)/2)*3.9:0;
        pieces.push('<img data-piece="'+id+'" src="'+photo(id)+'" class="'+type+(game?.players[game.turn].id===id?" active":"")+'" style="left:'+
          (point.x+dx)+'%;top:'+(point.y+dy)+'%" alt="'+esc(names[id]+" · "+location(loc))+'">');
      });
    }
    if(game) pieces.push('<img data-piece="busta" class="envelope" style="left:50%;top:57.6%" src="'+photo("busta")+'" alt="Busta del delitto">');
    holder.innerHTML=pieces.join("");
    targets.innerHTML=(game?.phase==="move" && game.players[game.turn].id===view.me?game.moves:[]).map(id=>{
      const n=Board.nodes[id],room=Board.rooms[id];return '<button type="button" class="point'+(room?" room":"")+'" data-dest="'+id+'" aria-label="Raggiungi '+destLabel(id)+'" title="'+destLabel(id)+'" style="left:'+n.x+'%;top:'+n.y+'%">'+(room?"⌖":"")+'</button>';
    }).join("");
    Percorso.clear(surface);
    targets.onpointerover=targets.onfocusin=e=>{
      const dest=e.target.closest('[data-dest]')?.dataset.dest;
      if(dest && !animating)preview(surface,dest);
    };
    targets.onpointerout=targets.onfocusout=()=>Percorso.clear(surface);
    targets.onclick=event=>{const dest=event.target.closest("[data-dest]")?.dataset.dest;if(dest && game.players[game.turn].id===view.me){if(isZoom)close();act("move",dest);}};
  }
  function pathFor(g,to){
    const id=g.players[g.turn].id;
    return Percorso.find(g.positions[id],to,g.dice[0]+g.dice[1],g.positions,id);
  }
  function preview(surface,dest){
    if(game.phase==="move")Percorso.preview(surface,pathFor(game,dest));
  }
  $('side').onpointerover=$('side').onfocusin=e=>{
    if(e.target.dataset.target&&!animating)preview($('board'),e.target.dataset.target);
  };
  $('side').onpointerout=$('side').onfocusout=()=>Percorso.clear($('board'));
  function zoom() {
    const magnification=window.matchMedia("(max-width:650px)").matches?170:100;
    modal("Tabellone di Casa Tudor",'<label class="zoom-level">Ingrandimento <input id="zoomSlider" type="range" min="100" max="260" step="10" value="'+magnification+'"><output id="zoomValue">'+magnification+'%</output></label><div class="zoom-scroll"><div id="largeBoard" class="board" style="width:'+magnification+'%">'+img(asset("assets/board.jpg"),"Tabellone di Casa Tudor")+'<div data-pieces></div><div data-targets></div></div></div>',"zoom");
    layoutBoard($("largeBoard"),true);
    $("zoomSlider").oninput=e=>{$("largeBoard").style.width=e.target.value+"%";$("zoomValue").textContent=e.target.value+"%";};
  }
  function rules(section=0) {
    modal("Regolamento",Rulebook.sections.map((entry,i)=>'<details '+(i===section?"open":"")+'><summary>'+esc(entry.title)+'</summary><p>'+esc(entry.text)+'</p></details>').join("")+
      '<div class="sources">'+Rulebook.sources.map(source=>'<a href="'+esc(source.url)+'" target="_blank" rel="noopener noreferrer">'+esc(source.title)+'</a>').join("")+'</div>',"rules");
  }
  function collection(index){
    const title=Object.keys(groups)[index];
    modal(title,cardGrid(groups[title],"inspect"),"collection");
    body.onclick=e=>{
      const id=e.target.closest("[data-inspect]")?.dataset.inspect;
      if(id){
        body.onclick=null;
        modal(names[id],'<img class="big-card" src="'+card(id)+'" alt="'+names[id]+'"><button id="toCards" class="secondary wide">Torna alle carte</button>');
        $('toCards').onclick=()=>collection(index);
      }
    };
  }
  function notebook(){
    const id=game.players.findIndex(p=>p.id===view.me);
    const bookKey="cluedo.foglio."+view.code+"."+view.me;
    if(!view.local)try{
      const saved=JSON.parse(localStorage.getItem(bookKey));
      if(saved)game.players[id].notebook={...saved,marks:{...saved.marks,...game.players[id].notebook?.marks}};
    }catch{}
    const snapshot=game;
    modal("Il mio foglietto",'<div class="notebook-bg">'+Notebook.html(snapshot,id)+'</div>',"sheet");
    Notebook.bind(snapshot,id,()=>{if(view.local){LocalTable.save();return;}try{localStorage.setItem(bookKey,JSON.stringify(snapshot.players[id].notebook));}catch{notify("Il browser non ha potuto salvare il foglietto.");}});
  }
  function form(kind){
    const room=game.positions[view.me];
    const select=(id,title,ids)=>'<label>'+title+'<select id="'+id+'" required><option value="">Scegli…</option>'+ids.map(i=>'<option value="'+i+'">'+names[i]+'</option>').join('')+'</select></label>';
    modal(kind==='suggest'?'Formula un’ipotesi':'Accusa finale','<form id="deduce"><div class="preview-trio"></div><div class="fields">'+select('who','Sospettato',people)+select('what','Arma',weapons)+(kind==='accuse'?select('where','Stanza',rooms):'<p>Stanza · '+names[room]+'</p>')+'</div>'+(kind==='accuse'?'<p>Hai un solo tentativo per risolvere il caso.</p>':'')+'<button class="primary wide">'+(kind==='suggest'?'Formula l’ipotesi':'Conferma l’accusa')+'</button></form>',"turn");
    const preview=()=>{
      const values=[$('who').value,$('what').value,kind==='accuse'?$('where').value:room];
      document.querySelector('.preview-trio').innerHTML=values.map((id,i)=>'<div>'+(id?img(card(id),names[id]):Deal.backHTML())+'<small>'+['Chi?','Con quale arma?','Dove?'][i]+'</small></div>').join('');
    };
    $('deduce').onchange=preview;preview();
    $('deduce').onsubmit=async e=>{e.preventDefault();const args=[$('who').value,$('what').value];if(kind==='accuse')args.push($('where').value);if(await act(kind,...args))close();};
  }
  function controls(){
    const p=game.players[game.turn],mine=p.id===view.me,r=game.response,phase=game.phase;
    if(dealing)return '<p>Distribuzione delle carte…</p>'+(view.local?button('skip','Salta animazione','secondary wide'):'');
    if(['won','unsolved'].includes(phase))return '<p>'+esc(game.winner?game.players.find(s=>s.id===game.winner).name+' ha risolto il caso.':'Caso irrisolto.')+'</p>'+button('envelope','Apri la busta')+button('home','Torna in lobby','secondary wide');
    if(phase==='refute'){
      if(game.players[r.by].id!==view.me)return '<p>Risponde '+esc(game.players[r.by].name)+'.</p>';
      return '<p>È il tuo turno di rispondere all’ipotesi.</p>'+(r.choices.length?button('refute','Per me non può essere'):button('pass','Per me può essere'));
    }
    if(!mine)return '<p>'+esc(p.name)+(phase==='wrong'?' ha sbagliato l’accusa.':' sta indagando.')+'</p>'+(me.out?'<p>Continua a rispondere alle ipotesi degli altri giocatori.</p>':'');
    let html='';
    if(phase==='start'){
      const to=Board.passages[game.positions[p.id]];
      if(p.summoned)html+='<p>Sei stato chiamato qui. Puoi formulare subito un’ipotesi.</p>';
      html+=button('roll','Lancia i dadi');
      if(to)html+=button('passage','Passaggio per '+names[to],'secondary wide');
    }
    if(phase==='move'){
      html+='<p>Scegli una casella illuminata sul tabellone.</p>';
      for(const id of game.moves.filter(id=>Board.rooms[id]))html+='<button type="button" class="primary wide" data-target="'+id+'">Entra · '+names[id]+'</button>';
      html+=button('zoom','Ingrandisci','secondary wide');
    }
    if(phase==='done'&&game.log.at(-1)?.includes('percorso libero'))html+='<p>Non ci sono passaggi liberi.</p>';
    if(phase==='room')html+='<p>Sei qui · '+names[game.positions[p.id]]+'</p>';
    if(phase==='wrong')html+='<p>Accusa errata. Guarda la soluzione in privato. Continuerai a rispondere alle ipotesi.</p>';
    if(phase==='room'||(phase==='start'&&p.summoned))html+=button('suggest','Formula un’ipotesi');
    if(['room','start','done','unrefuted'].includes(phase))html+=button('accuse','Accusa finale','secondary wide');
    if(phase==='unrefuted')html='<p>Nessuno ha smentito l’ipotesi.</p>'+html;
    if(phase==='shown')html+=button('seen','Guarda la carta');
    if(phase==='wrong')html+=button('envelope','Controlla la busta');
    if(['room','done','shown','wrong','unrefuted'].includes(phase))html+=button('end','Termina il turno','secondary wide');
    return html;
  }
  function tabletop(){
    const p=game.players[game.turn];me=game.players.find(x=>x.id===view.me) || p;
    const stamp=game.round+'-'+p.id+'-'+game.phase+'-'+game.response?.by;
    if(stamp!==phaseKey && ['turn','zoom'].includes(modalType))close();phaseKey=stamp;
    Comandi.update(view,dealing);
    $('roomName').textContent=view.local?'Casa Tudor · Partita locale':'Tavolo di '+view.seats[0].name;
    $('turnLocation').textContent=location(game.positions[p.id]);
    $('last').innerHTML=game.log.length?game.log.slice(-3).map(line=>'<p>'+esc(line)+'</p>').join(''):'<p>La busta al centro del tabellone contiene la soluzione.</p>';
    $('identity').hidden=dealing;
    $('identity').innerHTML=dealing?'':'<div class="turn-kicker">Il tuo personaggio</div><div class="profile-photo">'+img(card(me.id),names[me.id])+'</div><strong>'+names[me.id]+'</strong><span>'+location(game.positions[me.id])+'</span>';
    $('deck').hidden=!dealing;
    $('deckCount').hidden=!dealing;
    $('round').textContent='GIRO '+game.round+' · '+(dealing?'PREPARAZIONE':p===me?'IL TUO TURNO':'DI TURNO');
    $('turnName').textContent=p.name+(p.name===short(p.id)?'':' · '+short(p.id));
    $('seats').innerHTML=game.players.map(s=>'<div class="seat'+(s===p?' current':'')+'" data-seat="'+s.id+'">'+img(photo(s.id))+'<span>'+esc(s.name)+(s.id===view.me?' · tu':'')+(s.out?' · fuori gara':'')+'<small>'+short(s.id)+' · '+s.count+' carte</small></span></div>').join('');
    $('side').innerHTML=(game.dice.length?'<div class="dice">'+game.dice.map(d=>img(photo('d'+d),'Dado '+d)).join('')+'<b>'+game.dice.reduce((a,b)=>a+b,0)+'</b></div>':'')+(['refute','unrefuted','shown'].includes(game.phase)&&game.question?'<p>Ipotesi di '+esc(p.name)+'<br><strong>'+game.question.map(id=>names[id]).join(' · ')+'</strong></p>':'')+controls();
    $('handDock').innerHTML=(dealing?'':me.hand.map(id=>'<button data-hand="'+id+'" aria-label="'+names[id]+'">'+img(card(id),names[id])+'</button>').join('')+'<small>'+names[me.id]+' · La tua mano</small>');
    $('sheetDock').disabled=dealing;layoutBoard($('board'));tick();
  }
  function tick(){if(view?.game)$('turnTimer').textContent=view.deadline?'Tempo di mossa · '+Math.max(0,Math.ceil((view.deadline-Date.now())/1000))+' s':'';}
  function update(v,error){
    // Never reveal the result, targets or next phase while the dice or pawn are moving.
    if(animating && v?.game && view?.code===v.code && !v.locked){
      pending=v;return;
    }
    if(animating){epoch++;TudorDice.cancel();Percorso.cancel();animating=false;pending=null;unlockTable();}
    if(!dealing && game && v?.game && v.code===view.code && !v.locked && !view.locked && !document.hidden){
      const next=v.game, p=game.players[game.turn];
      const sameTurn=game.round===next.round && game.turn===next.turn;
      if(sameTurn && next.rollStamp && next.rollStamp!==game.rollStamp && next.dice.length){
        return animate(v,"dice",p.id);
      }
      if(sameTurn && game.phase==="move" && game.positions[p.id]!==next.positions[p.id]){
        const path=pathFor(game,next.positions[p.id]);
        if(path.length>1)return animate(v,"pawn",p.id,path);
      }
    }
    draw(v,error);
  }
  function unlockTable(){
    $("board").removeAttribute("aria-busy");$("table").classList.remove("in-motion");
    $("zoom").disabled=false;
  }
  async function animate(next,kind,id,path){
    const token=++epoch;
    animating=true;
    const board=$("board");
    if(modalType==="zoom"||modalType==="turn")close();
    $("zoom").disabled=true;
    $("table").classList.add("in-motion");board.setAttribute("aria-busy","true");
    Percorso.clear(board);$("targets").replaceChildren();
    $("side").innerHTML='<p class="motion-note">'+(kind==="dice"?'Lancio dei dadi…':'Movimento della pedina…')+'</p>';
    if(view.deadline)view.deadline=next.deadline;
    try{
      if(kind==="dice"){
        const seed=[next.code,next.game.round,id,next.game.rollStamp].join('/');
        await TudorDice.play({dice:next.game.dice,surface:board,sound:effects,seed});
      }else await Percorso.play(board,id,path,effects);
    }catch(error){console.warn(error);}
    finally{
      if(token===epoch){
        unlockTable();animating=false;
        const latest=pending;pending=null;draw(next);
        if(latest)update(latest);
      }
    }
  }
  function draw(v,error){
    view=v;game=v?.game;const hooks={rules,collection};
    if(v?.code!==soundCode){soundCode=v?.code;effects=v?.sound!==false;}
    const deal=game && activeDeal!==v.code && Date.now()<v.dealUntil;
    const locked=!!v?.locked&&!deal&&!dealing;
    $('lobby').hidden=!!game;$('table').hidden=!game||locked;$('cover').hidden=!locked;
    $('cover').replaceChildren();
    if(!game){Comandi.end();if(dealing){Deal.cancel();dealing=false;}if(!v || !dialog.open || modalType!=='rules')close();me=null;phaseKey="";$('handDock').replaceChildren();if(!v)Lobby.show(hooks);else Lobby.wait(v,hooks);if(error)notify(error);return;}
    Lobby.stop();
    if(locked){
      Comandi.update(v,true);close();me=null;phaseKey="";$('handDock').replaceChildren();$('side').replaceChildren();
      $('cover').innerHTML='<div>'+img(card(v.next))+'<small>PASSA IL DISPOSITIVO A</small><h1>'+esc(v.locked)+'</h1><p>'+names[v.next]+' · '+(game.phase==='refute'?'Rispondi all’ipotesi':game.phase==='shown'?'Guarda la carta in privato':'Tocca a te')+'</p><p>Apri la mano quando gli altri non possono vedere lo schermo.</p>'+button('ready','Mostra le mie carte','go')+button('home','Torna al menu','back')+'</div>';
      window.scrollTo(0,0);return;
    }
    if(deal){
      close();window.scrollTo(0,0);
      activeDeal=v.code;dealing=true;tabletop();
      Deal.play({deck:$('deck'),targets:[...$('seats').children],players:game.players,sound:v.sound,remaining:$('deckCount'),onFinish:()=>{
        const finish=()=>{dealing=false;if(!game)return;if(v.local)LocalTable.dealt();else tabletop();};
        if(!v.local&&Date.now()<v.dealUntil)setTimeout(finish,v.dealUntil-Date.now());else finish();
      }});
    }else if(!dealing)tabletop();
    if(v.volatile)notify("Il browser non consente il salvataggio. Mantieni aperta questa pagina.");
  }
  const actions={
    rules,zoom,notebook,ready:()=>LocalTable.ready(),skip:()=>Deal.finish(),roll:()=>act('roll'),passage:()=>act('passage'),pass:()=>act('pass'),end:()=>act('end'),
    suggest:()=>form('suggest'),accuse:()=>form('accuse'),
    refute:()=>modal('Per me non può essere','<p>Scegli una sola carta. La vedrà soltanto '+esc(game.players[game.turn].name)+'.</p>'+cardGrid(game.response.choices,'show'),'turn'),
    seen:()=>{const id=game.response?.card;if(id)modal('La carta mostrata','<img class="big-card" src="'+card(id)+'" alt="'+names[id]+'"><p>'+names[id]+'</p>','turn');},
    envelope:()=>modal('La busta del delitto','<div class="mini-gallery">'+game.solution.map(id=>'<figure>'+img(card(id),names[id])+'<figcaption>'+names[id]+'</figcaption></figure>').join('')+'</div>'),
    diary:()=>modal('Diario dell’indagine','<ol>'+game.log.map(l=>'<li>'+esc(l)+'</li>').join('')+'</ol>'),
    disconnect:()=>modal("Vuoi tornare al menu?","<p>Il posto rimarrà tuo. Gli altri dovranno aspettarti quando toccherà a te. Per rientrare, seleziona «Riprendi la partita» in questa scheda.</p>"+button("pause","Torna al menu","secondary wide")),
    pause:()=>{close();CallRoom.stop();Rooms.pause();update(null);},
    home:()=>{close();if(view.local){LocalTable.exit();return;}CallRoom.stop();Rooms.forget();if(new URL(window.location.href).searchParams.has("invito"))history.replaceState(null,"",window.location.pathname);update(null);},call:()=>window.CallRoom.open(view,modal)
  };
  document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
    if(b.dataset.action && actions[b.dataset.action])actions[b.dataset.action]();
    if(b.dataset.target)await act("move",b.dataset.target);
    if(b.dataset.hand)modal(names[b.dataset.hand],'<img class="big-card" src="'+card(b.dataset.hand)+'" alt="'+names[b.dataset.hand]+'">');
    if(b.dataset.show && await act('show',b.dataset.show))close();
  });
  $('logo').src=photo('logo');$('boardPhoto').src=asset('assets/board.jpg');$('sheetThumb').src=asset('assets/foglietto.jpg');$('deck').innerHTML=Deal.backHTML();
  Comandi.setup({getSound:()=>effects,sound:()=>{effects=!effects;},notify,call:actions.call,
    leave:()=>view.local||['won','unsolved'].includes(game.phase)?actions.home():actions.disconnect()});
  $('zoom').onclick=zoom;$('sheetDock').onclick=notebook;
  LocalTable.setup(update);
  Rooms.setup(update,ok=>{$('netStatus').textContent=ok?'':'Riconnessione…';});
  update(null);if(!window.CLUEDO_ASSETS&&window.location.protocol!=='file:'&&Rooms.hasSession())Rooms.resume().catch(e=>notify(e.message)); setInterval(tick,500);
})();
