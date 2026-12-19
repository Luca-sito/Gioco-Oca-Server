import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import {handleApi} from './server.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
// Keep the existing room databases outside the web root after moving the game.
const privateRoot=fileURLToPath(new URL('../../../Cluedo/',import.meta.url));
// Keep the two shared browser scripts isolated from the surrounding Express process.
const context={window:{}};
for (const filename of ['board.js','engine.js']) {
  runInNewContext(await fs.readFile(path.join(root,filename),'utf8'),context,{filename});
}
const {Board:board,Game:game}=context.window;

async function privatePath(file) {
  if(file===':memory:')return file;
  const dir=path.dirname(path.resolve(file));
  const check=folder=>{
    if(folder.split(path.sep).some(part=>part.toLowerCase()==='public'))
      throw Error('CLUEDO_DB deve essere esterno alla cartella public.');
  };
  check(dir);
  await fs.mkdir(dir,{recursive:true,mode:0o700});
  const real=await fs.realpath(dir);
  check(real);
  const target=path.join(real,path.basename(file));
  try{
    const stat=await fs.lstat(target);
    if(!stat.isFile())throw Error('CLUEDO_DB deve essere un file regolare.');
  }catch(e){if(e.code!=='ENOENT')throw e;}
  return target;
}

function sqliteStore(DatabaseSync,file){
  const db=new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY,rev INTEGER NOT NULL,data TEXT NOT NULL)');
  const decode=row=>row?{...row,data:JSON.parse(row.data)}:null;
  const remove=db.prepare('DELETE FROM rooms WHERE code=? AND rev=?');
  return {
    list:()=>db.prepare('SELECT * FROM rooms ORDER BY rowid DESC').all().map(decode),
    get:c=>decode(db.prepare('SELECT * FROM rooms WHERE code=?').get(c)),
    create:(c,d)=>!!db.prepare('INSERT OR IGNORE INTO rooms VALUES(?,1,?)').run(c,JSON.stringify(d)).changes,
    update:(c,r,d)=>d.closed&&!d.game ? !!remove.run(c,r).changes :
      !!db.prepare('UPDATE rooms SET rev=rev+1,data=? WHERE code=? AND rev=?').run(JSON.stringify(d),c,r).changes,
    purge:stale=>{for(const {code,rev,data} of stale)if(!data.game)remove.run(code,rev);}
  };
}

// Single Node process only. Serialize all writes, fsync a private file, and then
// atomically replace the last complete snapshot before publishing it to readers.
async function jsonStore(file){
  let records=new Map(), queue=Promise.resolve();
  if(file!==':memory:'){
    try {
      const saved=JSON.parse(await fs.readFile(file,'utf8'));
      if(saved.version!==1||!Array.isArray(saved.rooms))throw Error('Archivio Cluedo non valido.');
      for(const row of saved.rooms){
        if(!/^[A-Z0-9]{24}$/.test(row?.code)||records.has(row.code)||!Number.isSafeInteger(row.rev)||!Array.isArray(row.data?.seats))
          throw Error('Record Cluedo non valido.');
        records.set(row.code,row);
      }
    }catch(error){if(error.code!=='ENOENT')throw error;}
  }
  async function save(next){
    if(file===':memory:')return;
    const temp=file+'.'+randomUUID()+'.tmp';
    const handle=await fs.open(temp,'wx',0o600);
    try{
      try{
        await handle.writeFile(JSON.stringify({version:1,rooms:[...next.values()]}),'utf8');
        await handle.sync();
      }finally{await handle.close();}
      await fs.rename(temp,file);
    }catch(error){await fs.unlink(temp).catch(()=>{});throw error;}
  }
  function write(change){
    const pending=queue.then(async()=>{
      const next=new Map(records);
      if(!change(next))return false;
      await save(next);
      records=next;
      return true;
    });
    queue=pending.catch(()=>{});
    return pending;
  }
  return {
    async list(){await queue;return structuredClone([...records.values()].reverse());},
    async get(c){await queue;return structuredClone(records.get(c)??null);},
    create:(c,d)=>write(next=>{
      if(next.has(c))return false;
      next.set(c,{code:c,rev:1,data:structuredClone(d)});return true;
    }),
    update:(c,r,d)=>write(next=>{
      if(next.get(c)?.rev!==r)return false;
      if(d.closed&&!d.game)next.delete(c);
      else next.set(c,{code:c,rev:r+1,data:structuredClone(d)});
      return true;
    }),
    purge:stale=>write(next=>{
      for(const {code,rev} of stale){
        const row=next.get(code);
        if(row?.rev===rev&&!row.data.game)next.delete(code);
      }
      return next.size!==records.size;
    })
  };
}

async function openStore(){
  const type=(process.env.CLUEDO_STORE||'auto').toLowerCase();
  if(!['auto','sqlite','json'].includes(type))throw Error('CLUEDO_STORE deve essere auto, sqlite o json.');
  const configured=process.env.CLUEDO_DB;
  if(type!=='json' && !(type==='auto'&&/\.json$/i.test(configured||''))){
    let DatabaseSync;
    try{({DatabaseSync}=await import('node:sqlite'));}
    catch(error){if(type==='sqlite'||error.code!=='ERR_UNKNOWN_BUILTIN_MODULE')throw error;}
    if(DatabaseSync)return sqliteStore(DatabaseSync,await privatePath(configured||path.join(privateRoot,'cluedo.sqlite')));
  }
  const file=configured||path.join(privateRoot,'data','rooms.json');
  // Never reuse a SQLite file as JSON, even on a downgrade to Node 18 or 20.
  return jsonStore(await privatePath(/\.(sqlite3?|db)$/i.test(file)?file+'.json':file));
}
const repo=await openStore();
const allowed=new Set(['index.html','board.js','engine.js','deal.js','rooms.js','local.js','rules.js','lobby.js','notebook.js','ui.js','call.js','style.css','lobby.css',
  'dice.js','sala.css','presenze.css','presenze.js','schede-partita.js','schede-partita.css','lobby-sito.css','partita.css','percorso.js',
  'musica.js','comandi.js','comandi.css','menu-partita.css','menu-partita.js','chat-lobby.css','chat-lobby.js','bandiere-chat.woff2','top-giocatori.css','top-giocatori.js']);
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'};
export async function cluedoHandler(req,res,identity=null){
  try{
    const url=new URL(req.url,'http://localhost');
    const original=new URL(req.originalUrl||req.url,'http://localhost');
    if(/^\/Cluedo$/i.test(original.pathname)){
      res.writeHead(308,{Location:'/Cluedo/'+original.search});res.end();return;
    }
    url.pathname=url.pathname.replace(/^\/Cluedo(?=\/|$)/i,'')||'/';
    if(url.pathname.startsWith('/api/')){
      const fail=(status,error)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({error}));};
      if(req.app && (!identity || typeof identity!=='object'))return fail(401,'Accedi al tuo account per giocare.');
      if(!['GET','POST'].includes(req.method))return fail(405,'Metodo non consentito.');
      if(req.method==='POST' && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return fail(415,'Invia una richiesta JSON.');
      if(req.headers['sec-fetch-site']==='cross-site')return fail(403,'Apri il tavolo dal sito di gioco.');
      const headers=new Headers();
      if(req.headers['x-cluedo-seat'])headers.set('X-Cluedo-Seat',req.headers['x-cluedo-seat']);
      let chunks=[],size=0;
      if(req.method==='POST')for await(const chunk of req){size+=chunk.length;if(size>24000)return fail(413,'Richiesta troppo grande.');chunks.push(chunk);}
      const response=await handleApi(new Request(url.href,{method:req.method,headers,...(size?{body:Buffer.concat(chunks),duplex:'half'}:{})}),repo,board,game,identity);
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());return;
    }
    const name=url.pathname.slice(1)||'index.html';
    if(!allowed.has(name)&&!/^assets\/(cards\/)?[a-z0-9_-]+\.(jpg|png|webp)$/.test(name)){res.writeHead(404);res.end();return;}
    const bytes=await fs.readFile(path.join(root,name));res.writeHead(200,{'Content-Type':mime[path.extname(name)]});res.end(bytes);
  }catch{res.writeHead(500);res.end('Servizio temporaneamente non disponibile');}
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT||8876), host=process.env.HOST||'0.0.0.0';http.createServer(cluedoHandler).listen(port,host,()=>{
 console.log('Lobby: http://localhost:'+port+'/Cluedo/');
 if(host==='0.0.0.0')for(const list of Object.values(os.networkInterfaces()))for(const ip of list||[])if(ip.family==='IPv4'&&!ip.internal)console.log('Rete locale: http://'+ip.address+':'+port+'/Cluedo/');
 });
}
