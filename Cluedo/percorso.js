(() => {
  "use strict";
  const {nodes, rooms, edges} = window.Board;
  const valid = id => typeof id === "string" && Object.hasOwn(nodes,id);
  let cacheKey, routes, active, audio;

  // Match Board.reachable: enter a room at any step, or use every step on
  // the corridor. Compute all routes once per roll, including hover previews.
  function find(from, to, steps, positions = {}, playerId) {
    if (!valid(from) || !valid(to) || !Number.isInteger(steps) || steps < 1 || steps > 12) return [];
    const occupied = Object.entries(positions ?? {}).filter(([id,at]) =>
      id !== playerId && valid(at) && !rooms[at]).map(([,at]) => at);
    const key = [from,steps,...occupied].join(",");
    if (key !== cacheKey) {
      cacheKey = key;
      routes = new Map();
      const path = [from], used = new Set([from,...occupied]);
      function walk(at, left, previous, turns) {
        for (const next of edges[at]) {
          if (used.has(next)) continue;
          const a = nodes[at], b = nodes[next];
          const axis = Math.abs(b.x-a.x) > Math.abs(b.y-a.y) ? 1 : 2;
          const bends = turns + Number(previous !== 0 && previous !== axis);
          path.push(next);
          if (rooms[next] || left === 1) {
            const old = routes.get(next);
            if (!old || path.length < old.path.length ||
                (path.length === old.path.length && bends < old.turns)) {
              routes.set(next,{path:path.slice(),turns:bends});
            }
          } else {
            used.add(next);
            walk(next,left-1,axis,bends);
            used.delete(next);
          }
          path.pop();
        }
      }
      walk(from,steps,0,0);
    }
    return routes.get(to)?.path.slice() || [];
  }

  function clear(surface) {
    surface?.querySelector("[data-percorso]")?.remove();
  }
  // Meet a door squarely even when it is off-centre relative to the room.
  // These are waypoints within a single hop, not extra cells.
  function threshold(room, tile) {
    const dx = room.x-tile.x, dy = room.y-tile.y;
    return Math.abs(dx) > Math.abs(dy)
      ? {x:tile.x+Math.sign(dx)*3.2, y:tile.y}
      : {x:tile.x, y:tile.y+Math.sign(dy)*3.2};
  }
  function makeSteps(path, start) {
    return path.slice(1).map((id,i) => {
      const a = !i && start ? start : nodes[path[i]], b = nodes[id];
      const middle = rooms[id] ? threshold(b,a) :
        rooms[path[i]] ? threshold(nodes[path[i]],b) : null;
      const weight = middle ? 1.65 : 1;
      return {a, b, middle, weight};
    });
  }
  function draw(surface, hops, lastId) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.dataset.percorso = "";
    svg.setAttribute("viewBox","0 0 100 100");
    svg.setAttribute("aria-hidden","true");
    svg.setAttribute("preserveAspectRatio","none");
    svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:6";
    const path = [hops[0].a,...hops.flatMap(({middle,b})=>middle?[middle,b]:[b])]
      .map(p => p.x.toFixed(3)+","+p.y.toFixed(3)).join(" ");
    const circle = (p,r,stroke,width,fill) => '<circle cx="'+p.x+'" cy="'+p.y+'" r="'+r+
      '" stroke="'+stroke+'" stroke-width="'+width+'" fill="'+fill+'"/>';
    const end = nodes[lastId], radius = rooms[lastId] ? 3.55 : 1.72;
    svg.innerHTML = '<g stroke-linecap="round" stroke-linejoin="round" fill="none">'+
      '<polyline points="'+path+'" stroke="#33230c" opacity=".8" stroke-width=".92"/>'+
      '<polyline points="'+path+'" stroke="#ffbb27" stroke-width=".63"/>'+
      '<polyline points="'+path+'" stroke="#fff9cd" stroke-width=".29"/>'+
      hops.slice(0,-1).map(({b})=>circle(b,.63,"#9a5707",.19,"#fffde0")).join("")+
      circle(end,radius,"#432600",.75,"none")+circle(end,radius,"#ffdf67",.44,"none")+'</g>';
    svg.style.filter = "drop-shadow(0 0 3px #ffae0077)";
    surface.append(svg);
    return svg;
  }
  function preview(surface,path) {
    if (!surface || active?.surface === surface) return;
    if (!Array.isArray(path) || path.length < 2 || !path.every(valid)) return clear(surface);
    const key = path.join(",");
    if (surface.querySelector("[data-percorso]")?.dataset.percorso === key) return;
    clear(surface);
    draw(surface,makeSteps(path),path.at(-1)).dataset.percorso = key;
  }

  function unlock() {
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      audio ||= new Context();
      if (audio.state === "suspended") audio.resume().catch(()=>{});
    } catch {}
  }
  if (typeof document !== "undefined") {
    for (const event of ["pointerdown","keydown"]) document.addEventListener(event,unlock,{once:true});
  }
  function tap(final) {
    if (audio?.state !== "running") return;
    const t = audio.currentTime;
    // Two short, inharmonic resonances imitate the base touching the board.
    for (const [frequency,volume,duration] of [[475,.058,.053],[1240,.022,.025]]) {
      const osc = audio.createOscillator(), gain = audio.createGain();
      const pitch = frequency * (.93 + .14 * Math.random());
      osc.frequency.setValueAtTime(pitch,t);
      osc.frequency.exponentialRampToValueAtTime(pitch*.66,t+duration);
      gain.gain.setValueAtTime(.0001,t);
      gain.gain.linearRampToValueAtTime(volume * (final?1.2:1),t+.002);
      gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
      osc.connect(gain).connect(audio.destination);
      osc.onended=()=>{osc.disconnect();gain.disconnect();};
      osc.start(t);
      osc.stop(t+duration+.001);
    }
  }

  function cancel() { active?.finish(false); }

  function play(surface, playerId, path, sound = true) {
    cancel();
    clear(surface);
    const pawn = surface && Array.from(surface.querySelectorAll("[data-piece]"))
      .find(el=>el.dataset.piece===playerId);
    if (!pawn || !Array.isArray(path) || path.length < 2 || !path.every(valid)) return Promise.resolve();
    const origin = nodes[path[0]];
    const start = {
      x:pawn.style.left.endsWith("%") ? parseFloat(pawn.style.left) : origin.x,
      y:pawn.style.top.endsWith("%") ? parseFloat(pawn.style.top) : origin.y
    };
    const lastId = path.at(-1), end = nodes[lastId], hops = makeSteps(path,start);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const saved = pawn.style.cssText;
    pawn.style.transition = "none";
    if (reduced || document.hidden) {
      pawn.style.left = end.x+"%";
      pawn.style.top = end.y+"%";
      return Promise.resolve();
    }
    if (sound) unlock();
    const thread = draw(surface,hops,lastId);
    thread.style.zIndex = "3";
    const shadow = document.createElement("span");
    shadow.setAttribute("aria-hidden","true");
    shadow.style.cssText = "position:absolute;width:3.75%;height:1.55%;z-index:7;pointer-events:none;"+
      "background:radial-gradient(ellipse,#000c,transparent 71%);border-radius:50%;transform:translate(-50%,-50%)";
    surface.append(shadow);
    pawn.style.zIndex = "8";
    pawn.style.transformOrigin = "50% 82%";
    const total = hops.reduce((n,h)=>n+h.weight,0);
    const ms = Math.min(205,1600/total);
    const lerp = (a,b,f) => a+(b-a)*f;
    return new Promise(resolve => {
      let frame, timeout, index=0, elapsed=0, done=false;
      const startTime = performance.now();
      function finish(commit) {
        if (done) return;
        done=true;
        cancelAnimationFrame(frame);
        clearTimeout(timeout);
        document.removeEventListener("visibilitychange",visibility);
        shadow.remove();
        thread.remove();
        pawn.style.cssText = saved;
        if (commit) {
          pawn.style.transition = "none";
          pawn.style.left=end.x+"%";
          pawn.style.top=end.y+"%";
        }
        active=null;
        resolve();
      }
      function visibility() { if (document.hidden) finish(true); }
      function tick(now) {
        if (!surface.isConnected || !surface.contains(pawn)) return finish(false);
        const progress = Math.max(0,now-startTime)/ms;
        const before=index;
        while (index<hops.length && progress>=elapsed+hops[index].weight) elapsed+=hops[index++].weight;
        if (index!==before && sound) tap(index===hops.length);
        if (index===hops.length) return finish(true);
        const {a,b,middle,weight} = hops[index];
        const t = (progress-elapsed)/weight;
        let u = t*t*(3-2*t);
        let p=a,q=b;
        if (middle) {
          const split=rooms[path[index]] ? .72 : .28;
          if (u<split) {q=middle;u/=split;}
          else {p=middle;u=(u-split)/(1-split);}
        }
        const x=lerp(p.x,q.x,u), y=lerp(p.y,q.y,u);
        const lift = 4*t*(1-t), h=lift*(middle ? 2 : 1.28);
        const lean = Math.sign(b.x-a.x)*Math.sin(2*Math.PI*t)*5;
        pawn.style.left=x+"%";
        pawn.style.top=(y-h)+"%";
        pawn.style.transform="translate(-50%,-82%) rotate("+lean+"deg) scale("+(1+.085*lift)+")";
        shadow.style.left=(x+.17*h)+"%";
        shadow.style.top=(y+.13*h)+"%";
        shadow.style.opacity=String(1-.48*lift);
        thread.style.opacity=String(1-.82*progress/total);
        frame=requestAnimationFrame(tick);
      }
      active={surface,finish};
      document.addEventListener("visibilitychange",visibility);
      timeout=setTimeout(()=>finish(true),Math.min(1700,ms*total+100));
      tick(startTime);
    });
  }

  window.Percorso = {find,preview,clear,play,cancel};
})();
