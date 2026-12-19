(() => {
  "use strict";
  // A die is the Minkowski sum of a small cube and a sphere. Coordinates
  // are in die widths. The play surface is z=0 and +y is away from us.
  const R=.136, B=.5-R, RATE=180, DT=1/RATE, INERTIA=6.38;
  const abs=Math.abs, sqrt=Math.sqrt, max=Math.max, min=Math.min;
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const add=(a,b,k=1)=>[a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]];
  const scale=(a,k)=>a.map(x=>x*k);
  const unit=a=>scale(a,1/sqrt(dot(a,a)));
  const normalise=q=>scale(q,1/sqrt(dot(q,q)+q[3]*q[3]));
  const up=[0,0,1];
  function rng(seed) {
    let n=2166136261;
    for(const c of String(seed))n=Math.imul(n^c.charCodeAt(0),16777619);
    return (lo,hi)=>{
      n=n+0x6d2b79f5|0;
      let t=Math.imul(n^n>>>15,n|1);
      t^=t+Math.imul(t^t>>>7,t|61);
      return lo+(hi-lo)*((t^t>>>14)>>>0)/4294967296;
    };
  }
  function frame([x,y,z,w]){
    return [
      [1-2*(y*y+z*z),2*(x*y+w*z),2*(x*z-w*y)],
      [2*(x*y-w*z),1-2*(x*x+z*z),2*(y*z+w*x)],
      [2*(x*z+w*y),2*(y*z-w*x),1-2*(x*x+y*y)]
    ];
  }
  function advance(d){
    const [x,y,z,w]=d.q,[a,b,c]=d.spin,h=DT/2;
    d.q=normalise([x+h*(w*a+b*z-c*y),y+h*(w*b+c*x-a*z),
                   z+h*(w*c+a*y-b*x),w-h*(a*x+b*y+c*z)]);
    d.f=frame(d.q);
    d.v=scale(d.v,.999);
    d.spin=scale(d.spin,.9984);
    d.v[2]-=36*DT;
    d.p=add(d.p,d.v,DT);
  }
  function radius(d,n){
    return R+B*(abs(dot(d.f[0],n))+abs(dot(d.f[1],n))+abs(dot(d.f[2],n)));
  }
  function support(d,n){
    let out=scale(n,R);
    for(const axis of d.f){
      const k=dot(axis,n);
      if(abs(k)>.003)out=add(out,axis,k>0?B:-B);
    }
    return out;
  }
  function kick(d,r,n,k){
    d.v=add(d.v,n,k);
    d.spin=add(d.spin,cross(r,n),k*INERTIA);
  }
  function invMass(r,n){
    const t=cross(r,n);return 1+INERTIA*dot(t,t);
  }
  // Resolve the relative velocity of the contact points, including friction.
  function impact(a,b,ra,rb,n,restitution,friction){
    const velocity=()=>{
      const u=add(a.v,cross(a.spin,ra));
      return b?add(u,add(b.v,cross(b.spin,rb)),-1):u;
    };
    const mass=v=>invMass(ra,v)+(b?invMass(rb,v):0);
    const approach=-dot(velocity(),n);
    if(approach<=0)return 0;
    const k=approach*(1+(approach>1.45?restitution:0))/mass(n);
    kick(a,ra,n,k);
    if(b)kick(b,rb,n,-k);
    const u=velocity(), tangent=add(u,n,-dot(u,n));
    const slip=sqrt(dot(tangent,tangent));
    if(slip>.0001){
      const dir=scale(tangent,1/slip);
      const f=min(friction*k,slip/mass(dir));
      kick(a,ra,dir,-f);
      if(b)kick(b,rb,dir,f);
    }
    return approach;
  }
  function floor(d){
    const depth=radius(d,up)-d.p[2];
    if(depth<0)return 0;
    d.p[2]+=depth;
    const h=d.p[2]-R;
    let speed=0;
    // The lower corners can touch together. Iterate contacts to avoid jitter.
    const corners=[];
    for(const x of [-B,B])for(const y of [-B,B])for(const z of [-B,B]){
      const f=d.f;
      const dz=x*f[0][2]+y*f[1][2]+z*f[2][2];
      if(dz+h>.006)continue;
      corners.push([x*f[0][0]+y*f[1][0]+z*f[2][0],x*f[0][1]+y*f[1][1]+z*f[2][1],dz-R]);
    }
    for(let i=0;i<3;i++)for(const r of corners)
      speed=max(speed,impact(d,null,r,null,up,i?0:.57,.415));
    d.spin=scale(d.spin,corners.length>=3?.89:.987);
    return speed;
  }
  function collide(a,b){
    const delta=add(a.p,b.p,-1);
    if(dot(delta,delta)>2.38)return 0;
    let depth=Infinity,n;
    const axes=[...a.f,...b.f];
    for(const x of a.f)for(const y of b.f){
      const v=cross(x,y);
      if(dot(v,v)>.00001)axes.push(unit(v));
    }
    for(const axis of axes){
      const gap=dot(delta,axis);
      const overlap=radius(a,axis)+radius(b,axis)-abs(gap);
      if(overlap<=0)return 0;
      if(overlap<depth){depth=overlap;n=gap>0?axis:scale(axis,-1);}
    }
    a.p=add(a.p,n,depth/2);
    b.p=add(b.p,n,-depth/2);
    const pa=add(a.p,support(a,scale(n,-1))),pb=add(b.p,support(b,n));
    const point=scale(add(pa,pb),.5);
    return impact(a,b,add(point,a.p,-1),add(point,b.p,-1),n,.64,.27);
  }
  // The result comes from the game. Choose one of the 24 proper rotations
  // of the markings BEFORE drawing the throw. No swapping faces in flight.
  function markings(f,result){
    let i=0;
    for(let j=1;j<3;j++)if(abs(f[j][2])>abs(f[i][2]))i=j;
    const sides=[1,2,3], table=[];
    const first=min(result,7-result)-1;
    for(let j=0;j<3;j++)table[(i+j)%3]=sides[(first+j)%3];
    if((f[i][2]<0)!==(result>3)){
      table[i]=7-table[i];table[(i+1)%3]=7-table[(i+1)%3];
    }
    return table;
  }
  function simulate(random){
    const drift=random(-1.3,1.3);
    const pair=[-1,1].map(s=>({
      p:[s*random(.86,1.12),random(-2.56,-2.16),random(1.7,2.4)],
      v:[drift-s*random(1.35,2.75),random(5.2,7.8),random(.5,3.8)],
      q:normalise([random(-1,1),random(-1,1),random(-1,1),random(-1,1)]),
      spin:[random(-18,-9),s*random(6,15),random(-14,14)]
    }));
    const history=[],sounds=[],last=[-1,-1,-1];
    let stable=0;
    for(let tick=0;tick<2*RATE;tick++){
      const time=tick*DT;
      for(const d of pair)advance(d);
      const hits=[0,0,collide(pair[0],pair[1])];
      for(let i=0;i<2;i++){
        const d=pair[i];
        if(abs(d.p[0])>3.32||abs(d.p[1])>3.42)return null;
        hits[i]=floor(d);
      }
      for(let i=0;i<3;i++)if(hits[i]>1.22 && time-last[i]>.043){
        sounds.push({time,force:hits[i],x:pair[i%2].p[0],pair:i===2});
        last[i]=time;
      }
      history.push(pair.map(d=>({p:d.p,q:d.q})));
      if(pair.every(d=>d.p[2]<.506 && dot(d.spin,d.spin)<.07 && dot(d.v,d.v)<.02))stable++;
      else stable=0;
      if(stable>=6)break;
    }
    if(!stable)return null;
    const distance=add(pair[0].p,pair[1].p,-1);
    return {pair,history,sounds,distance:sqrt(dot(distance,distance))};
  }
  function plan(seed,dice){
    const random=rng(seed);
    let best=null,high=-Infinity;
    for(let i=0;i<16;i++){
      const run=simulate(random);
      if(!run)continue;
      const score=(run.sounds.some(s=>s.pair)?1.5:0)-abs(run.distance-2)*.55-
        run.pair.reduce((s,d)=>s+dot(d.p,d.p)*.11,0)-abs(run.history.length/RATE-1.18);
      if(score>high){high=score;best=run;}
      if(score>.18)break;
    }
    // A validated second launch if all attempts escaped the playing area.
    if(!best)best=simulate(rng(4));
    best.faces=best.pair.map((d,i)=>markings(d.f,dice[i]));
    return best;
  }

  // Perspective camera and a small software renderer. This keeps the same
  // rounded edges, inset pips and reflections on phones and without WebGL.
  const S=.245,C=sqrt(1-S*S),EYE=19;
  const camera=[0,-S*EYE,C*EYE];
  function project(p){
    const k=EYE/(EYE+S*p[1]-C*p[2]);
    return [p[0]*k,-(p[1]*C+p[2]*S)*k,k];
  }
  const sq=x=>x*x;
  const soft=x=>1/(1+x*x);
  function paintDie(canvas,body,faces,scalePx){
    const {p,f}=body,[sx,sy,zoom]=project(p);
    const origin=add(camera,p,-1);
    const ox=dot(f[0],origin),oy=dot(f[1],origin),oz=dot(f[2],origin);
    const [[a,b,c],[d,e,g],[h,j,k]]=f;
    const half=Math.ceil(.85*zoom*scalePx),w=half*2;
    const ctx=canvas.getContext("2d");
    const bitmap=ctx.createImageData(w,w),rgba=bitmap.data;
    const step=1/(scalePx*EYE);
    const vx=(camera[0]-p[0])/(EYE/zoom),vy=(camera[1]-p[1])/(EYE/zoom),vz=(camera[2]-p[2])/(EYE/zoom);
    for(let row=0;row<w;row++){
      const v=-sy/EYE+(half-.5-row)*step;
      const wy=S+v*C,wz=-C+v*S;
      const r0=wy*b+wz*c,r1=wy*e+wz*g,r2=wy*j+wz*k;
      for(let col=0;col<w;col++){
        const wx=sx/EYE+(col-half+.5)*step;
        const dx=r0+a*wx, dy=r1+d*wx, dz=r2+h*wx;
        const ix=1/(dx||1e-10),iy=1/(dy||1e-10),iz=1/(dz||1e-10);
        let t=max(-ox*ix-.5*abs(ix),-oy*iy-.5*abs(iy),-oz*iz-.5*abs(iz));
        const end=min(-ox*ix+.5*abs(ix),-oy*iy+.5*abs(iy),-oz*iz+.5*abs(iz));
        if(t>end)continue;
        // Intersect the convex fillets by Newton iteration, seeded with
        // the nearer hit on the outer cube. Flat areas hit in one step.
        let x,y,z,lx,ly,lz,hit=false;
        for(let i=0;i<7&&t<=end;i++){
          x=ox+t*dx; y=oy+t*dy; z=oz+t*dz;
          lx=x>B?x-B:x<-B?x+B:0;
          ly=y>B?y-B:y<-B?y+B:0;
          lz=z>B?z-B:z<-B?z+B:0;
          const err=lx*lx+ly*ly+lz*lz-R*R;
          if(err<.000035){hit=true;break;}
          const rate=-(lx*dx+ly*dy+lz*dz);
          if(rate<=0)break;
          t+=err/(2*rate);
        }
        if(!hit)continue;
        let number=0,px,py;
        if(!ly&&!lz){number=lx>0?faces[0]:7-faces[0];px=y;py=z;}
        else if(!lx&&!lz){number=ly>0?faces[1]:7-faces[1];px=z;py=x;}
        else if(!lx&&!ly){number=lz>0?faces[2]:7-faces[2];px=x;py=y;}
        const nx=(a*lx+d*ly+h*lz)/R,ny=(b*lx+e*ly+j*lz)/R,nz=(c*lx+g*ly+k*lz)/R;
        const light=max(0,-.409*nx+.474*ny+.779*nz);
        const eye=min(1,max(0,nx*vx+ny*vy+nz*vz));
        const rx=2*eye*nx-vx,ry=2*eye*ny-vy,rz=2*eye*nz-vz;
        const edge=sq(1-eye);
        const back=max(0,.68*nx-.68*ny+.28*nz);
        const ambient=min(1,max(0,(p[2]+c*x+g*y+k*z)*3));
        // Two softbox reflections and a warm, narrow rim near grazing angles.
        const panel=soft(4*(rx+.48))*soft(10*(ry-.39))*max(0,rz);
        const strip=soft(16*(rx-.82))*soft(2.7*(ry+.08))*max(0,rz);
        const rim=soft(10*(rz+.29))*max(0,-rx+.42*ry);
        const shade=6+20*light+7*back+8*edge+max(0,nz)*4;
        const sweep=soft(15*(rz-.34))*max(0,.82*ry-.62*rx);
        const glint=(96+edge*66)*panel+145*strip+58*rim+55*edge*edge+79*sweep;
        const ao=.54+.46*ambient;
        let red=(shade+glint+3*back)*ao,green=(shade*1.07+glint*1.02)*ao,blue=(shade*1.17+glint*.99+5*light)*ao;
        if(number){
          const u=px<-.122?-1:px>.122?1:0, v=py<-.122?-1:py>.122?1:0;
          const spot=(!u&&!v&&number%2) || (number===6&&u) ||
            (u&&v&&(number>=4||(number>=2&&u===v)));
          if(spot){
            const du=px-.245*u,dv=py-.245*v;
            const size=number===1?.101:number===6?.078:.084;
            const dist=sqrt(du*du+dv*dv)/size;
            if(dist<1.17){
              const lip=du/size-dv/size;
              if(dist>=1){
                const shine=(lip+.7)*25+glint*.27;
                red=9+shine;green=11+shine;blue=14+shine;
              }else{
                const porcelain=(123+88*light+30*eye+glint*.23+lip*20-35*sq(dist)*sq(dist))*ao;
                red=porcelain*1.015;green=porcelain*1.01;blue=porcelain*.957;
              }
            }
          }
        }
        const idx=(row*w+col)*4;
        rgba[idx]=red;rgba[idx+1]=green;rgba[idx+2]=blue;rgba[idx+3]=255;
      }
    }
    ctx.putImageData(bitmap,0,0);
    return {sx,sy,w};
  }
  function shadow(ctx,d,scalePx){
    const p=d.p;
    const altitude=max(0,p[2]-.5);
    const [x,y]=project([p[0]+p[2]*.38,p[1]-p[2]*.32,0]);
    ctx.save();
    ctx.translate(x*scalePx,y*scalePx);
    const size=scalePx*(1.15+altitude*.39);
    ctx.scale(size,size*.81);
    const shade=ctx.createRadialGradient(0,0,.1,0,0,1);
    const strength=.8/(1+altitude*1.32);
    shade.addColorStop(0,"rgba(3,5,4,"+strength+")");
    shade.addColorStop(.46,"rgba(3,5,4,"+strength*.8+")");
    shade.addColorStop(.72,"rgba(3,5,4,"+strength*.23+")");
    shade.addColorStop(1,"rgba(3,5,4,0)");
    ctx.fillStyle=shade;ctx.fillRect(-1,-1,2,2);
    ctx.restore();
    if(altitude<.37){
      const [x,y]=project([p[0],p[1],0]);
      const axis=d.f.find(v=>abs(v[2])<.6);
      ctx.save();
      ctx.translate(x*scalePx,y*scalePx);
      ctx.rotate(Math.atan2(-axis[1],axis[0]));
      ctx.shadowBlur=scalePx*(.12+altitude);
      ctx.shadowColor="#020604";ctx.fillStyle="#040504";
      ctx.globalAlpha=.76*(1-altitude/.37);
      ctx.beginPath();ctx.roundRect(-scalePx*.51,-scalePx*.5,scalePx*1.02,scalePx,scalePx*.17);ctx.fill();
      ctx.restore();
    }
  }
  function renderer(canvas,run){
    const ctx=canvas.getContext("2d");
    const stamp=document.createElement("canvas");
    stamp.width=stamp.height=360;
    const scalePx=canvas.width/8.85;
    const n=run.history.length-1;
    const tint=ctx.createRadialGradient(0,0,0,0,0,canvas.width*.72);
    tint.addColorStop(0,"rgba(4,8,7,.21)");
    tint.addColorStop(1,"rgba(4,8,7,.44)");
    return (progress)=>{
      const step=min(n,progress*n),i=Math.floor(step),alpha=step-i;
      const bodies=run.history[i].map((d,j)=>{
        const next=run.history[min(n,i+1)][j];
        const p=add(d.p,add(next.p,d.p,-1),alpha);
        const q=normalise(d.q.map((v,k)=>v+alpha*(next.q[k]-v)));
        return {p,f:frame(q),j};
      });
      const px=canvas.width/2;
      ctx.setTransform(1,0,0,1,px,px);
      ctx.clearRect(-px,-px,2*px,2*px);
      ctx.fillStyle=tint;ctx.fillRect(-px,-px,2*px,2*px);
      for(const d of bodies)shadow(ctx,d,scalePx);
      bodies.sort((u,v)=>project(u.p)[2]-project(v.p)[2]);
      for(const d of bodies){
        const res=min(scalePx,progress>=1?158:103);
        const {sx,sy,w}=paintDie(stamp,d,run.faces[d.j],res);
        const size=w*scalePx/res;
        ctx.drawImage(stamp,0,0,w,w,sx*scalePx-size/2,sy*scalePx-size/2,size,size);
      }
    };
  }

  let audio,active;
  function unlock(){
    const Context=window.AudioContext||window.webkitAudioContext;
    try{
      if(!Context)return;
      audio ||= new Context();
      if(audio.state==="suspended")audio.resume().catch(()=>{});
    }catch{}
  }
  document.addEventListener("pointerdown",unlock,{once:true});
  document.addEventListener("keydown",unlock,{once:true});
  // Generate short impulses with a resonant board tail, relative to the
  // actual contact times. Plastic-to-plastic hits have a much higher pitch.
  function clatter(run,duration){
    if(!audio||audio.state==="closed")return null;
    const sr=audio.sampleRate;
    const track=audio.createBuffer(2,Math.ceil(sr*(duration+.16)),sr);
    const left=track.getChannelData(0),right=track.getChannelData(1);
    const random=rng(7742);
    for(const sound of run.sounds){
      const offset=Math.floor(sr*duration*sound.time*RATE/(run.history.length-1));
      const amplitude=.44*min(1.05,Math.pow(sound.force/13,.84));
      const pitch=random(.92,1.08)*(sound.pair?1.52:1);
      const pan=sound.x/7;
      let noise=0;
      for(let j=0;j<sr*.12;j++){
        const t=j/sr,angle=t*2*Math.PI*pitch;
        const x=random(-1,1);
        const snap=(x-noise*.52)*Math.exp(-t*355);
        noise=x;
        const ping=(Math.sin(angle*2130)*.49+Math.sin(angle*3370)*.29)*Math.exp(-t*163);
        const wood=sound.pair?0:(Math.sin(angle*376)*.38+Math.sin(angle*715)*.17)*Math.exp(-t*75)+Math.sin(angle*174)*.18*Math.exp(-t*45);
        const sample=(snap+ping+wood)*amplitude;
        left[offset+j]+=sample*(1-pan);
        right[offset+j]+=sample*(1+pan);
      }
    }
    for(let i=0;i<track.length;i++){
      left[i]=Math.tanh(left[i]);right[i]=Math.tanh(right[i]);
    }
    const source=audio.createBufferSource();
    source.buffer=track;source.connect(audio.destination);
    source.onended=()=>source.disconnect();
    source.start(audio.currentTime+.015);
    return source;
  }
  function cancel(){active?.();}
  function play({dice,surface,sound=true,seed=Date.now()}){
    cancel();
    if(!surface||!Array.isArray(dice)||dice.length!==2||!dice.every(x=>Number.isInteger(x)&&x>=1&&x<=6)||document.hidden)
      return Promise.resolve();
    if(sound)unlock();
    return new Promise(resolve=>{
      const canvas=document.createElement("canvas");
      canvas.className="tudor-dice";
      canvas.setAttribute("aria-hidden","true");
      canvas.width=canvas.height=Math.round(min(1360,max(560,surface.clientWidth*max(1.45,devicePixelRatio||1))));
      canvas.style.cssText="position:absolute;inset:0;width:100%;height:100%;z-index:30;pointer-events:auto;display:block;opacity:0;";
      let animation,timer,clip,ended=false;
      const hidden=()=>{if(document.hidden)finish();};
      function finish(){
        if(ended)return;
        ended=true;cancelAnimationFrame(animation);clearTimeout(timer);
        document.removeEventListener("visibilitychange",hidden);
        try{clip?.stop();}catch{}
        canvas.remove();active=null;resolve();
      }
      active=finish;
      try{
        const run=plan(seed,dice);
        const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
        const duration=min(1890,max(1350,run.history.length/RATE*1340));
        surface.append(canvas);
        const draw=renderer(canvas,run);
        document.addEventListener("visibilitychange",hidden);
        draw(reduced?1:0);
        if(reduced){canvas.style.opacity="1";timer=setTimeout(finish,260);return;}
        const started=performance.now();
        if(sound)try{clip=clatter(run,duration/1000);}catch{}
        function tick(time){
          if(!canvas.isConnected||ended){finish();return;}
          try{
            const elapsed=max(0,time-started);
            if(elapsed<duration)draw(elapsed/duration);
            else if(!canvas.dataset.settled){
              draw(1);canvas.dataset.settled="true";
            }
            canvas.style.opacity=String(max(0,min(1,elapsed/74,(duration+730-elapsed)/185)));
            if(elapsed>=duration+730)finish();
            else animation=requestAnimationFrame(tick);
          }catch{finish();}
        }
        animation=requestAnimationFrame(tick);
        timer=setTimeout(finish,duration+1000);
      }catch{finish();}
    });
  }
  window.TudorDice={play,cancel,unlock};
})();
