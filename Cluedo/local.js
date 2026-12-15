(() => {
  "use strict";
  // A single screen passed clockwise. The cover must also appear on a reload.
  const key = "tudor.shared.v1";
  let state, viewer, update, animation, memory, timer=0, deadline=0;
  const rankKey='cluedo.risultati.v1';
  function winners(){try{return JSON.parse(localStorage.getItem(rankKey))||[];}catch{return [];}}
  function resetClock(extra=0){
    clearTimeout(timer);deadline=0;
    if(!state?.seconds || animation || !viewer || finished(state.game))return;
    const g=state.game;
    if(who(g).id!==viewer || ["refute","shown","wrong"].includes(g.phase))return;
    deadline=Date.now()+state.seconds*1000+extra;
    timer=setTimeout(()=>{
      if(!state || state.game!==g)return;
      const p=g.players[g.turn];p.summoned=false;
      g.log.push("Tempo scaduto per "+p.name+".");g.phase="done";
      Game.end(g);viewer=null;deadline=0;save();present();
    },state.seconds*1000+extra);
  }
  const finished = g => ["won", "unsolved"].includes(g.phase);
  const who = g => g.players[g.phase === "refute" ? g.response.by : g.turn];
  function read() {
    try { return memory || JSON.parse(localStorage.getItem(key)); } catch { return memory; }
  }
  function save() {
    memory = finished(state.game) ? null : state;
    try {
      if (memory) localStorage.setItem(key,JSON.stringify(state));
      else localStorage.removeItem(key);
    } catch { state.volatile = true; }
  }
  function present() {
    const {game:g,code,sound,volatile} = state;
    const final = finished(g), active = who(g);
    const locked = !final && viewer !== active.id;
    const me = locked ? null : active.id;
    const visible = {
      players: g.players.map(({id,name,hand,out,summoned,notebook})=>({
        id,name,out,summoned,count:hand.length,hand:id===me?hand:[],notebook:id===me?notebook:null
      })),
      round:g.round, turn:g.turn, phase:g.phase, positions:{...g.positions}, weapons:{...g.weapons}, dice:[...g.dice], moves:[...g.moves],rollStamp:g.rollStamp||0,
      log:[...g.log], winner:g.winner, question:g.question,
      response:g.response && {by:g.response.by,choices:g.players[g.response.by].id===me?g.response.choices:[],
          card:g.players[g.turn].id===me?g.response.card:null},
      solution:final || (g.phase==="wrong" && me===g.players[g.turn].id) ? g.solution : []
    };
    update({local:true,code,sound,deadline,mode:state.mode,seconds:state.seconds,volatile,me, game:visible,locked:locked?active.name:null,
      next:active.id, seats:g.players.map(({id,name})=>({id,name})),dealUntil:animation?Date.now()+4500:0});
  }
  window.LocalTable = {
    setup(callback){update=callback;},
    hasSave(){return !!read()?.game;},
    messages(text){
      if(!state||!viewer)return {messages:[]};
      const items=state.messages ||= [];
      if(text?.trim()){
        const name=state.game.players.find(p=>p.id===viewer).name;
        items.push({name,text:text.trim().slice(0,300),at:Date.now()});
        if(items.length>60)items.shift();
        save();
      }
      return {messages:items};
    },
    winners,
    start(seats,sound,seconds=0,mode="fun") {
      const game = Game.newGame(seats.map(p=>p.id));
      for(const player of game.players){
        Object.assign(player,seats.find(s=>s.id===player.id),{notebook:{marks:{},notes:""}});
      }
      viewer=null;animation=true;
      state={code:"local-"+Date.now(),sound,game,seconds,mode};resetClock();
      save();present();
    },
    resume(){const old=read();if(old){state=old;viewer=null;animation=false;present();}},
    ready(){viewer=who(state.game).id;resetClock();present();},
    dealt(){if(state){animation=false;present();}},
    act(action,...args){
      if(!state || animation || finished(state.game))return false;
      const g = state.game;
      if(viewer!==who(g).id || !Game[action](g,...args))return false;
      if (action==="show") g.players[g.turn].notebook.marks[args[0]+"-"+g.response.by]=3;
      if(action==="end")viewer=null;
      if(g.winner && state.mode==="ranked")try{
        localStorage.setItem(rankKey,JSON.stringify([...winners(),g.players.find(p=>p.id===g.winner).name]));
      }catch{}
      if(action==="roll" || action==="move"){
        const remaining=deadline?Math.max(0,deadline-Date.now()):0;
        const seconds=state.seconds;
        if(seconds){state.seconds=Math.max(.01,remaining/1000);resetClock(action==="roll"?2900:1700);state.seconds=seconds;}
      }else if(action!=="passage") resetClock();
      save();present();return true;
    },
    save, exit(){clearTimeout(timer);deadline=0;state=null;viewer=null;animation=false;update(null);}
  };
})();
