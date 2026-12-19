import {webcrypto as crypto,randomUUID} from "node:crypto";

const SUSPECTS = ["scarlett", "mustard", "white", "green", "peacock", "plum"];
const CLOCKS = [0, 15, 30, 60, 90, 120];
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const END = new Set(["won", "unsolved"]);
const encoder = new TextEncoder();

class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(result, status = 200) {
  return new Response(JSON.stringify(result), {
    status, headers: {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store"}
  });
}

function code() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), x => ALPHABET[x % ALPHABET.length]).join("");
}

function hex(buffer) {
  return Array.from(new Uint8Array(buffer), x => x.toString(16).padStart(2, "0")).join("");
}

async function hash(token) {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(token)));
}

async function payload(request) {
  if (Number(request.headers.get("Content-Length")) > 24000) throw new Problem(413, "Richiesta troppo grande.");
  const text = await request.text();
  if (text.length > 24000) throw new Problem(413, "Richiesta troppo grande.");
  let parsed;
  try { parsed = JSON.parse(text); }
  catch { throw new Problem(400,"Dati della richiesta non validi."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Problem(400,"Dati della richiesta non validi.");
  return parsed;
}

function playerName(value) {
  const name = typeof value === "string" ? value.trim().normalize("NFC") : "";
  if (!name || name.length > 40 || /[<>\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)) {
    throw new Problem(400,"Inserisci un nome valido da 1 a 40 caratteri.");
  }
  return name;
}

const comparable = name => name.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/\s+/g," ").trim().toLowerCase();

async function newSeat(body, account) {
  if (!SUSPECTS.includes(body.id)) throw new Problem(400,"Scegli un personaggio.");
  const name = playerName(account ? account.name : body.name);
  if (!comparable(name)) throw new Problem(400,"Inserisci un nome visibile.");
  const token = hex(crypto.getRandomValues(new Uint8Array(24)));
  return {seat:{id:body.id, name, key:await hash(token), account:account?.key,uid:account?.uid}, token};
}

function lobbySeats(data) {
  return data.seats.map(({id, name}) => ({id, name}));
}

function tableSummary(data){
  return {host:data.seats[0].name,count:data.seats.length,capacity:data.capacity,seconds:data.seconds,
    mode:data.mode,seats:lobbySeats(data),call:!!data.call,started:!!data.game};
}

function standings(rows){
  const players=new Map();
  for(const {data} of rows){
    if(data.mode!=="ranked" || !END.has(data.game?.phase))continue;
    for(const seat of data.seats){
      // Rows arrive newest first. An account keeps its score after a rename.
      const key=seat.account||"guest:"+comparable(seat.name);
      if(!players.has(key))players.set(key,{name:seat.name,wins:0,played:0});
      const stats=players.get(key);
      stats.played++;
      if(data.game.winner===seat.id)stats.wins++;
    }
  }
  return [...players.values()].sort((a,b)=>b.wins-a.wins||b.played-a.played||a.name.localeCompare(b.name,"it")).slice(0,3);
}

// The site's block lookup has its own invalidated cache. Only coalesce concurrent
// lookups here, so a change of preferences takes effect on the next poll.
const checksByFunction=new WeakMap();
async function blocked(account,uid){
  if(!account?.check || !uid || account.uid===uid)return false;
  let pending=checksByFunction.get(account.check);
  if(!pending)checksByFunction.set(account.check,pending=new Map());
  const pair=JSON.stringify([account.uid,uid].sort());
  if(!pending.has(pair)){
    const check=Promise.resolve().then(()=>account.check(account.uid,uid))
      .catch(()=>{throw new Problem(503,"Verifica delle preferenze non disponibile. Riprova.");})
      .finally(()=>pending.delete(pair));
    pending.set(pair,check);
  }
  return pending.get(pair);
}
async function cannotJoin(account,seats){
  if(!account?.check)return false;
  return (await Promise.all(seats.map(s=>blocked(account,s.uid)))).some(Boolean);
}

// Short-lived messages and presence are separate from the game store and revisions.
const channelsByRepo = new WeakMap();
const ONLINE_MS=25_000, CHAT_MS=15*60_000;
function onlineUsers(repo,account,now){
  const active=new Map();
  for(const room of channelsByRepo.get(repo).values()){
    for(const p of room.people.values()){
      if(p.at<=now-ONLINE_MS || !!p.uid!==!!account)continue;
      const key=p.uid||p.visitor||comparable(p.name);
      const prior=active.get(key);
      if(!prior || prior.at<p.at || (prior.at===p.at && room.playing)){
        active.set(key,{name:p.name,device:p.device,playing:!!room.playing,uid:p.uid,at:p.at});
      }
    }
  }
  return [...active.values()];
}
function channel(repo, key, now) {
  let channels=channelsByRepo.get(repo);
  if(!channels)channelsByRepo.set(repo,channels=new Map());
  for(const [id,room] of channels)if(room.lastActivity<now-CHAT_MS)channels.delete(id);
  const room=channels.get(key) || {people:new Map(),messages:[]};
  channels.delete(key);
  if(channels.size>=256)channels.delete(channels.keys().next().value);
  channels.set(key,room);
  room.lastActivity=now;
  room.messages=room.messages.filter(m=>m.at>now-CHAT_MS);
  for(const [id,p] of room.people)if(p.at<=now-ONLINE_MS)room.people.delete(id);
  return room;
}

async function social(request,repo,account,roomCode=""){
  if(request.method!=="POST")throw new Problem(405,"Metodo non consentito.");
  const body=await payload(request);
  let name,key,allowed,playing=false;
  const visitor=typeof body.visitor==="string" && /^[a-f0-9]{32}$/.test(body.visitor)?body.visitor:null;
  if(roomCode){
    const {data}=await loadRoom(repo,roomCode);
    const id=await member(request,data,account);
    touchLobby(repo,roomCode,data);
    const seat=data.seats.find(s=>s.id===id);
    name=account?.name??seat.name;
    key=seat.key;
    playing=!!data.game && !END.has(data.game.phase);
    allowed=new Set(data.seats.map(s=>s.key));
  }else if(account){
    name=account.name;
    key=account.key;
  }else{
    name=body.name==null || (typeof body.name==="string" && !body.name.trim()) ? "" : playerName(body.name);
    if(!comparable(name))name="";
    key=visitor||comparable(name);
  }
  const now=Date.now();
  const room=channel(repo,roomCode || (account?"site":"lan"),now);
  room.playing=playing;
  if(allowed)for(const id of room.people.keys())if(!allowed.has(id))room.people.delete(id);
  const person=room.people.get(key)||{sent:[]};
  if(name){
    if(!room.people.has(key) && room.people.size>=512)throw new Problem(503,"La chat è al completo.");
    person.name=name;
    person.uid=account?.uid;
    person.visitor=visitor;
    person.device=["desktop","mobile","tablet"].includes(body.device)?body.device:"desktop";
    person.at=now;
    room.people.set(key,person);
  }else room.people.delete(key);
  if(Object.hasOwn(body,"message")){
    if(!name)throw new Problem(400,"Inserisci il tuo nome prima di scrivere.");
    const text=typeof body.message==="string"?body.message.trim().normalize("NFC"):"";
    if(!comparable(text) || Array.from(text).length>300 || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(text)){
      throw new Problem(400,"Inserisci un messaggio da 1 a 300 caratteri.");
    }
    person.sent=person.sent.filter(at=>at>now-10000);
    if(person.sent.at(-1)>now-800 || person.sent.length>=5 || room.messages.filter(m=>m.at>now-5000).length>=30)
      throw new Problem(429,"Troppi messaggi. Attendi qualche secondo.");
    person.sent.push(now);
    if(account?.log){
      try{
        await account.log({uid:account.uid,nome:name,testo:text,ambito:roomCode?"partita":"lobby",
          stanza:"Cluedo",partitaId:roomCode||null});
      }catch{throw new Problem(503,"Invio del messaggio non riuscito. Riprova.");}
    }
    room.messages.push({name,text,at:now,uid:account?.uid});
    if(room.messages.length>60)room.messages.shift();
  }
  const people=[...room.people.values()], messages=[...room.messages];
  const users=roomCode?[]:onlineUsers(repo,account,now);
  const uids=[...new Set([...people,...messages,...users].map(m=>m.uid).filter(Boolean))];
  const hidden=new Set();
  await Promise.all(uids.map(async uid=>{if(await blocked(account,uid))hidden.add(uid);}));
  return json({people:[...new Set(people.filter(p=>!hidden.has(p.uid)).map(p=>p.name))],
    ...(roomCode?{}:{users:users.filter(p=>!hidden.has(p.uid)).map(({name,device,playing})=>({name,device,playing}))}),
    messages:messages.filter(m=>!hidden.has(m.uid)).map(({name,text,at})=>({name,text,at}))});
}

function publicGame(source, viewer, notebook) {
  if (!source) return null;
  const viewerIndex = source.players.findIndex(p => p.id === viewer);
  const current = source.players[source.turn];
  const response = source.response;
  const canReadCard = viewerIndex === source.turn || viewerIndex === response?.by;
  return {
    turn:source.turn, round:source.round, phase:source.phase, winner:source.winner,
    players:source.players.map(({id, name, out, summoned, hand}) => ({
      id, name, out, summoned, count:hand.length, hand:id === viewer ? hand : [],
      ...(id === viewer && notebook ? {notebook} : {})
    })),
    positions:source.positions, weapons:source.weapons, dice:source.dice, moves:source.moves, rollStamp:source.rollStamp || 0,
    question:source.question ?? null,
    response:response ? {by:response.by, choices:viewerIndex === response.by ? response.choices : [],
      card:canReadCard ? response.card : null} : null,
    solution:END.has(source.phase) || (source.phase === "wrong" && current.id === viewer) ? source.solution : [],
    log:source.log
  };
}

function view(roomCode, rev, data, id) {
  return {
    code:roomCode, rev, host:data.host === id, me:id, capacity:data.capacity,
    mode:data.mode, visibility:data.visibility, call:data.call, seconds:data.seconds, sound:data.sound, seats:lobbySeats(data),
    game:publicGame(data.game,id,data.notebooks[id]),
    deadline:data.deadline,dealUntil:data.dealUntil
  };
}

function resetClock(data, now) {
  data.deadline = data.seconds > 0 && data.game && !END.has(data.game.phase) && data.game.phase !== "refute"
    ? Math.max(now,data.dealUntil) + data.seconds * 1000 : 0;
}

function checkClock(data, now, Game) {
  if (!data.deadline || now < data.deadline) return false;
  const game=data.game;
  const id = game.players[game.turn].id;
  game.log.push("Tempo scaduto per " + data.seats.find(s=>s.id===id).name + ".");
  if (!["done","shown","unrefuted","wrong"].includes(game.phase)) game.phase = "done";
  game.players[game.turn].summoned = false;
  Game.end(game);
  resetClock(data,now);
  return true;
}

const lobbyPresence=new WeakMap();
const startup=Date.now(), lobbyTTL=2*60*60*1000;
function touchLobby(repo,roomCode,data){
  const room=channelsByRepo.get(repo)?.get(roomCode);
  if(room){
    room.playing=!!data.game&&!END.has(data.game.phase);
    for(const key of room.people.keys())if(!data.seats.some(s=>s.key===key))room.people.delete(key);
  }
  let seen=lobbyPresence.get(repo);
  if(!seen)lobbyPresence.set(repo,seen=new Map());
  if(data.game || data.closed)seen.delete(roomCode);
  else seen.set(roomCode,Date.now());
}
function staleRoom(repo,row){
  if(row.data.game)return false;
  const seen=lobbyPresence.get(repo);
  const last=Math.max(row.data.lobbyAt??startup,seen?.get(row.code)??0);
  if(!row.data.closed && Date.now()-last<lobbyTTL)return false;
  seen?.delete(row.code);
  return true;
}
async function loadRoom(repo, roomCode) {
  const row = await repo.get(roomCode);
  if (!row || row.data.closed) throw new Problem(404,"La stanza non è disponibile.");
  if(staleRoom(repo,row)){
    await repo.purge?.([row]);
    throw new Problem(410,"La sala d’attesa è scaduta.");
  }
  return row;
}

async function loadCurrent(repo, roomCode, Game) {
  for (let i=0;i<5;i++) {
    const {rev,data}=await loadRoom(repo,roomCode);
    if (!checkClock(data,Date.now(),Game)) return {rev,data};
    if (await repo.update(roomCode,rev,data)) return {rev:rev+1,data};
  }
  throw new Problem(409,"Il tavolo è cambiato. Aggiorna la stanza.");
}

async function member(request,data,account) {
  const token = request.headers.get("X-Cluedo-Seat");
  const key = /^[0-9a-f]{48}$/.test(token) && await hash(token);
  const seat = key && data.seats.find(s => s.key === key && s.account === account?.key);
  if (!seat) throw new Problem(403,"Questa sessione non ha un posto al tavolo.");
  return seat.id;
}

async function createRoom(repo,body,account) {
  const {capacity,seconds,sound}=body;
  if (!Number.isInteger(capacity) || capacity<3 || capacity>6 || !CLOCKS.includes(seconds) || typeof sound!=="boolean") {
    throw new Problem(400,"Controlla giocatori, tempo e suono della lobby.");
  }
  const {seat,token}=await newSeat(body,account);
  const data={visibility:body.visibility==="private"?"private":"public",mode:body.mode==="ranked"?"ranked":"fun",call:body.call===true,capacity,seconds,sound,host:seat.id,seats:[seat],game:null,notebooks:{},deadline:0,dealUntil:0,closed:false};
  data.lobbyAt=Date.now();
  for (let i=0;i<5;i++) {
    const roomCode=code();
    if(await repo.create(roomCode,data)) return json({code:roomCode, token, view:view(roomCode,1,data,seat.id)},201);
  }
  throw new Problem(503,"Creazione temporaneamente non disponibile.");
}

async function joinRoom(repo,roomCode,body,account) {
  const {seat,token}=await newSeat(body,account);
  for (let i=0;i<5;i++) {
    const {rev,data}=await loadRoom(repo,roomCode);
    if(data.game || data.seats.length >= data.capacity) throw new Problem(409,"La stanza è piena o la partita è già iniziata.");
    if (account && data.seats.some(s=>s.account===account.key)) throw new Problem(409,"Hai già un posto a questo tavolo.");
    if (data.seats.some(s=>s.id===seat.id)) throw new Problem(409,"Questo personaggio è già occupato. Scegline un altro.");
    if (data.seats.some(s=>comparable(s.name)===comparable(seat.name))) throw new Problem(409,"Questo nome è già al tavolo. Scegli un altro nome.");
    if (await cannotJoin(account,data.seats))throw new Problem(403,"Questo tavolo non è disponibile.");
    data.seats.push(seat);
    data.lobbyAt=Date.now();
    if(await repo.update(roomCode,rev,data)) return json({code:roomCode,token,view:view(roomCode,rev+1,data,seat.id)});
  }
  throw new Problem(409,"La lobby è cambiata. Aggiorna la scelta.");
}

function saveNotebook(data,id,args,Board) {
  const book=args[0];
  if (!book || typeof book !== "object" || Array.isArray(book)) throw new Problem(400,"Taccuino non valido.");
  const content = book.notes ?? "";
  if(typeof content!=="string" || content.length>4000) throw new Problem(400,"Gli appunti possono contenere fino a 4.000 caratteri.");
  const marks = {};
  const cards=[...SUSPECTS,"corda","pugnale","rivoltella","tubo","candeliere","chiave",...Object.keys(Board.rooms)];
  for(const [key,value] of Object.entries(book.marks || {})){
    const [card,column,...extra] = key.split("-");
    if(extra.length || !cards.includes(card) || !/^[0-5]$/.test(column) || Number(column)>=data.game.players.length ||
      !Number.isInteger(value) || value<0 || value>3) throw new Problem(400,"Segno del taccuino non valido.");
    marks[key]=value;
  }
  data.notebooks[id]={notes:content,marks};
}

function applyAction(data, id, action, args, Board, Game) {
  const game=data.game;
  if ((action==="start" || action==="leave") && args.length!==0 || action==="notebook" && args.length!==1)
    throw new Problem(400,"Parametri non validi.");
  if(action==="leave") {
    if(game) throw new Problem(409,"Si può lasciare la lobby prima della distribuzione.");
    data.seats=data.seats.filter(s=>s.id!==id);
    if(data.host===id) data.host=data.seats[0]?.id || null;
    data.closed=!data.seats.length;
    return;
  }
  if(action==="start"){
    if(id!==data.host) throw new Problem(403,"Solo chi ha creato la stanza può iniziare.");
    if(game || data.seats.length!==data.capacity) throw new Problem(409,"La lobby deve essere al completo.");
    data.game=Game.newGame(data.seats.map(s=>s.id));
    for(const player of data.game.players) player.name=data.seats.find(s=>s.id===player.id).name;
    data.dealUntil=Date.now()+5000;
    resetClock(data,Date.now());
    return;
  }
  if(!game) throw new Problem(409,"La partita deve ancora iniziare.");
  if(action==="notebook"){saveNotebook(data,id,args,Board);return;}
  if(Date.now()<data.dealUntil) throw new Problem(409,"La distribuzione delle carte è in corso.");
  if(END.has(game.phase)) throw new Problem(409,"La partita è terminata.");
  const lengths={roll:0, move:1, passage:0, suggest:2, pass:0, show:1, accuse:3, end:0};
  if(!Object.hasOwn(lengths,action) || args.length!==lengths[action] || args.some(a=>typeof a!=="string" || a.length>40)) {
    throw new Problem(400,"Azione o parametri non validi.");
  }
  const actor=(action==="show" || action==="pass") ? game.players[game.response?.by] : game.players[game.turn];
  if(actor?.id!==id) throw new Problem(403,"Questa azione spetta a un altro detective.");
  if(!Game[action](game,...args)) throw new Problem(409,"Questa azione non è disponibile.");
  if(data.deadline>0 && action==="roll")data.deadline+=2900;
  if(data.deadline>0 && action==="move")data.deadline+=1700;
  if(action==="show"){
    const book=data.notebooks[game.players[game.turn].id] ||= {notes:"",marks:{}};
    book.marks[args[0]+"-"+game.response.by]=3;
  }
  if(game.phase==="refute" || END.has(game.phase)) data.deadline=0;
  else if(action==="end" || action==="show" || action==="pass") resetClock(data,Date.now());
}

// The optional identity comes exclusively from the site's verified session, never from JSON/headers.
export async function handleApi(request, repo, Board, Game, identity = null) {
  try {
    if (identity !== null && (typeof identity?.uid !== "string" || !identity.uid.trim()))
      throw new Problem(401,"Accedi al tuo account per giocare.");
    const account = identity === null ? null : {key:await hash("cluedo.uid/"+identity.uid),name:playerName(identity.nickname),
      uid:identity.uid,check:identity.sonoBloccatiTraLoro,log:identity.registraLogChat};
    const path = new URL(request.url).pathname.replace(/\/$/,"");
    if (path === "/api/profile" && request.method === "GET") return json({name:account?.name ?? ""});
    if (path === "/api/rooms/social") return await social(request,repo,account);
    if(path==="/api/rooms" && request.method==="GET"){
      const all=await repo.list();
      const stale=all.filter(row=>staleRoom(repo,row));
      if(stale.length)await repo.purge?.(stale);
      const rows=all.filter(r=>!stale.includes(r));
      const mine=account?rows.filter(r=>!r.data.closed&&!END.has(r.data.game?.phase)&&r.data.seats.some(s=>s.account===account.key)).map(r=>({
        code:r.code,id:r.data.seats.find(s=>s.account===account.key).id,visibility:r.data.visibility,...tableSummary(r.data)
      })):[];
      const open=rows.filter(r=>!mine.some(m=>m.code===r.code)&&!r.data.closed && !r.data.game && r.data.visibility==="public" && r.data.seats.length<r.data.capacity);
      const hidden=await Promise.all(open.map(r=>cannotJoin(account,r.data.seats)));
      return json({mine,top:standings(rows),rooms:open.filter((r,i)=>!hidden[i]).map(r=>({id:r.code,...tableSummary(r.data)})),
        winners:rows.filter(r=>r.data.mode==="ranked" && r.data.game?.winner).map(r=>r.data.seats.find(s=>s.id===r.data.game.winner)?.name).filter(Boolean)});
    }
    if(path==="/api/rooms" && request.method==="POST") return await createRoom(repo,await payload(request),account);
    const match = /^\/api\/rooms\/([A-Z0-9]{24})(?:\/(join|availability|action|signal|restore|social))?$/i.exec(path);
    if(!match) throw new Problem(404,"Risorsa non trovata.");
    const roomCode=match[1].toUpperCase();
    const command=match[2]?.toLowerCase() || "";
    if(command==="social")return await social(request,repo,account,roomCode);
    if(command==="join" && request.method==="POST") return await joinRoom(repo,roomCode,await payload(request),account);
    if(command==="availability" && request.method==="GET"){
      const {data}=await loadRoom(repo,roomCode);
      return json({mine:!!account&&data.seats.some(s=>s.account===account.key),used:data.seats.map(s=>s.id),capacity:data.capacity,count:data.seats.length,started:!!data.game});
    }
    if(command==="restore" && request.method==="POST"){
      if(!account)throw new Problem(403,"Il rientro richiede l’account del sito.");
      const {rev,data}=await loadCurrent(repo,roomCode,Game);
      const seat=data.seats.find(s=>s.account===account.key);
      if(!seat)throw new Problem(403,"Non hai un posto a questo tavolo.");
      const token=hex(crypto.getRandomValues(new Uint8Array(24)));
      seat.key=await hash(token);
      if(!data.game)data.lobbyAt=Date.now();
      if(!await repo.update(roomCode,rev,data))throw new Problem(409,"Il tavolo è cambiato. Riprova.");
      return json({code:roomCode,token,view:view(roomCode,rev+1,data,seat.id)});
    }
    if(command==="signal"){
      const msg=request.method==="POST"?await payload(request):null;
      for(let retry=0;retry<6;retry++){
        const {data,rev}=await loadRoom(repo,roomCode);const from=await member(request,data,account);
        if(!data.game || !data.call)throw new Problem(403,"Chiamata disattivata.");
        const list=(data.signals||[]).filter(x=>x.ts>Date.now()-120000);
        if(request.method==="GET")return json(list.filter(x=>x.to===from));
        if(!msg || !data.seats.some(s=>s.id===msg.to) || from===msg.to || !["hello","bye","offer","answer","ice"].includes(msg.type))throw new Problem(400,"Segnale non valido.");
        list.push({id:randomUUID(),ts:Date.now(),from,to:msg.to,type:msg.type,value:msg.value});
        data.signals=list.slice(-240);
        if(await repo.update(roomCode,rev,data))return json({ok:true});
      }
      throw new Problem(409,"Riprova.");
    }
    if(!((command==="" && request.method==="GET") || (command==="action" && request.method==="POST"))) {
      throw new Problem(405,"Metodo non consentito.");
    }
    const {rev,data}=await loadCurrent(repo,roomCode,Game);
    const id=await member(request,data,account);
    touchLobby(repo,roomCode,data);
    if(command==="") return json(view(roomCode,rev,data,id));
    const body=await payload(request);
    if(body.rev!==rev) throw new Problem(409,"La stanza è cambiata. Aggiorna il tavolo e riprova.");
    if(typeof body.action!=="string" || !Array.isArray(body.args)) throw new Problem(400,"Azione non valida.");
    applyAction(data,id,body.action,body.args,Board,Game);
    if(!data.game)data.lobbyAt=Date.now();
    if(!await repo.update(roomCode,rev,data)) throw new Problem(409,"Un altro detective ha aggiornato il tavolo.");
    touchLobby(repo,roomCode,data);
    if(body.action==="leave") return json({code:roomCode,rev:rev+1,left:true});
    return json(view(roomCode,rev+1,data,id));
  } catch (error) {
    if(error instanceof Problem) return json({error:error.message},error.status);
    throw error;
  }
}
