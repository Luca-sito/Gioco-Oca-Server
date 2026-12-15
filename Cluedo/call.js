(() => {
  let stream,view,timer,busy=false;const peers=new Map(),seen=new Set(),pending=new Map();
  const send=(to,type,value=null)=>Rooms.signal('POST',{to,type,value});
  const media=document.createElement('div'); media.id='callMedia';document.body.append(media);
  function drop(id){const pc=peers.get(id);if(pc){pc.close();peers.delete(id);}document.getElementById('cam-'+id)?.remove();}
  function peer(id){
    if(peers.has(id))return peers.get(id);
    const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});peers.set(id,pc);
    stream.getTracks().forEach(t=>pc.addTrack(t,stream));
    pc.onicecandidate=e=>{if(e.candidate)send(id,'ice',e.candidate.toJSON()).catch(()=>{});};
    pc.ontrack=e=>{let el=document.getElementById('cam-'+id);if(!el){el=document.createElement('video');el.id='cam-'+id;el.playsInline=true;el.autoplay=true;el.controls=true;media.append(el);}el.srcObject=e.streams[0];el.play().catch(()=>{});};
    return pc;
  }
  async function offer(id){const pc=peer(id);if(pc.signalingState!=='stable')return;await pc.setLocalDescription(await pc.createOffer());await send(id,'offer',pc.localDescription.toJSON());}
  async function pump(){if(busy||!stream)return;busy=true;try{for(const m of await Rooms.signal('GET')){if(seen.has(m.id))continue;seen.add(m.id);
    if(m.type==='bye'){drop(m.from);continue;}
    if(m.type==='hello'){if(view.me<m.from)await offer(m.from);else if(!peers.has(m.from))await send(m.from,'hello');continue;}
    const pc=peer(m.from);
    if(m.type==='ice'){if(pc.remoteDescription)await pc.addIceCandidate(m.value);else{const q=pending.get(m.from)||[];q.push(m.value);pending.set(m.from,q);}continue;}
    await pc.setRemoteDescription(m.value);for(const c of pending.get(m.from)||[])await pc.addIceCandidate(c);pending.delete(m.from);
    if(m.type==='offer'){await pc.setLocalDescription(await pc.createAnswer());await send(m.from,'answer',pc.localDescription.toJSON());}
  }}catch{}finally{busy=false;}}
  function stop(){clearInterval(timer);stream?.getTracks().forEach(t=>t.stop());stream=null;for(const id of peers.keys()){send(id,'bye').catch(()=>{});drop(id);}media.replaceChildren();pending.clear();}
  window.CallRoom={active:()=>!!stream,video:()=>!!stream?.getVideoTracks().length,open(v,modal){view=v;modal('Chiamata del tavolo','<p id="callInfo">'+(stream?'Chiamata attiva.':'Il microfono si attiva quando entri nella chiamata. Su computer puoi attivare anche la videocamera.')+'</p><button id="callToggle" class="primary">'+(stream?'Esci dalla chiamata':'Entra con microfono')+'</button>'+(!stream&&!matchMedia('(pointer:coarse)').matches?' <button id="withVideo" class="secondary">Entra con video</button>':''));
    async function join(video){try{if(!navigator.mediaDevices)throw Error('Per la chiamata apri il gioco tramite HTTPS.');stream=await navigator.mediaDevices.getUserMedia({audio:true,video});const old=await Rooms.signal('GET');old.forEach(m=>seen.add(m.id));for(const p of v.seats)if(p.id!==v.me)await send(p.id,'hello');timer=setInterval(pump,1300);window.CallRoom.open(v,modal);}catch(e){stop();document.getElementById('callInfo').textContent=e.message;}}
    document.getElementById('callToggle').onclick=()=>{if(stream){stop();window.CallRoom.open(v,modal);}else join(false);};const video=document.getElementById('withVideo');if(video)video.onclick=()=>join(true);
  },stop};window.addEventListener('pagehide',stop);
})();