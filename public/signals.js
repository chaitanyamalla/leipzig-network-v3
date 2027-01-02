/* Stop-line direction and signal sites are derived from the street plan.
   The controller below is illustrative and uses the replay clock. */
"use strict";
function signalPhase(angle,time,slot=36,cycle=72){
  const t=((time+(Math.abs(Math.cos(angle))>.7071?slot:0))%cycle+cycle)%cycle;
  return t<slot-7?2:t<slot-4?1:t<cycle-1?0:3;
}
function controllerPhase(s){
  if(s.railRed||s.interlock)return 0;
  if(s.rescuePhase!==undefined)return s.rescuePhase;
  const t=typeof CITYLOOK==="undefined"?state.t:CITYLOOK.traffic.stepTime??state.t;
  return s.offset===undefined?signalPhase(s.angle,t):signalPhase(Math.PI/2,t+s.offset,s.slot,s.cycle);
}
// A single tram or surface train closes every approach belonging to
// the crossing. Inspect only nearby rail segments, including the tail.
function updateRailSignals(T,loc){
  const closed=new Set(),blocked=new Set();
  const hub=loc(12.3769,51.34435);
  for(const s of T.signals||[]){
    const id=s.controller??s;
    if(blocked.has(id))continue;
    const x=s.key?hub[0]:s.cx+14*s.ux,y=s.key?hub[1]:s.cy+14*s.uy;
    const radius=s.key?17:10;
    const cell=railSweep.get(obstacleKey(x,y));
    if(cell)for(const [a,b,train] of cell){
      if(train.sec<=8&&Math.abs(train.z)<1.65&&(a-x)**2+(b-y)**2<radius*radius){
        closed.add(id);
        if(!train.yielding){blocked.add(id);break}
      }
    }
  }
  for(const s of T.signals||[]){
    s.railRed=closed.has(s.controller??s);
    s.railBlocked=blocked.has(s.controller??s);
  }
}
function signalPole(wide){
  const dark=[.08,.09,.10],metal=[.38,.42,.43],p=[];
  const height=wide?6.65:3.71;
  p.push([new THREE.CylinderGeometry(.065,.098,height,9).rotateX(Math.PI/2).translate(0,0,height/2),metal]);
  p.push([new THREE.CylinderGeometry(.143,.15,.4,10).rotateX(Math.PI/2).translate(0,0,.2),dark]);
  function housing(y,z){
    p.push([G3.box(.26,.39,1.08,-.14,y,z),dark],
           [G3.box(.035,.43,1.12,-.05,y,z),[.65,.68,.67]]);
    for(let i=0;i<3;i++){
      const h=z+.34-i*.34;
      p.push([G3.disc(.151,.04,-.282,y,h,18),[.035,.04,.05]],[G3.box(.25,.32,.029,-.365,y,h+.15),dark]);
    }
  }
  housing(0,3.09);
  if(wide){
    p.push([G3.box(.14,4.35,.15,0,2.1,6.53),metal],[G3.box(.12,.12,.43,0,4.1,6.33),metal]);
    housing(4.1,5.91);
  }
  return mergeParts(p);
}
function prepareSignals(L,inst,solid){
  L.signals=[false,true].map(w=>inst(signalPole(w),solid,180));
  L.lenses=inst(G3.disc(.121,.034,-.315,0,0,18),new THREE.MeshBasicMaterial(),720,true);
}
function drawSignals(L,T,put,gx,gy,k,on){
  let lights=0;
  const count=[0,0],rgb=[[1,.095,.044],[1,.68,.035],[.063,1,.48]];
  if(on)for(const p of T.signals||[]){
    const i=p.wide?1:0;
    if(count[i]>=180||lights>714||!VIEW.sees(gx+p.x*k,gy+p.y*k,7,3))continue;
    put(L.signals[i],count[i]++,p.x,p.y,p.angle,.13);
    const phase=controllerPhase(p);
    for(let h=0;h<=i;h++)for(let j=0;j<3;j++){
      const active=phase===j||phase===3&&j<2;
      if(!active)continue;
      put(L.lenses,lights,p.x-p.uy*h*4.1,p.y+p.ux*h*4.1,p.angle,3.22+2.82*h+.34-j*.34);
      L.lenses.instanceColor.setXYZ(lights++,...rgb[j]);
    }
  }
  L.signals.forEach((m,i)=>sendInstances(m,count[i]));
  sendInstances(L.lenses,lights);
}
// Gerberstraße / Am Hallischen Tor: the two Ring carriageways and
// the central tram reservation are one intersection, not separate nodes.
// Keys are stable street-run IDs. Distances are measured back from the
// downstream end of each run, before the first crossing or turn.
const halleschesTor={
  approaches:{"399:0":4,"327:3":16,"356:0":17,"415:0":3,"358:0":6,"328:0":17},
  exits:new Set(["365:0","403:0","434:1","327:2","407:0","400:0","404:0"]),
  // Only connect continuous movements through the offset nodes. The
  // generic nearest-edge choice can send a through car back over the rails.
  routes:{
    "415:0":"408:0","408:0":"406:0","406:0":"405:0","405:0":"327:0",
    "327:0":"327:1","327:1":"327:2","327:3":"383:0","383:0":"392:0","392:0":"392:1",
    "392:1":"434:0","434:0":"434:1","399:0":"398:0","398:0":"397:0",
    "397:0":"395:0","395:0":"395:1","395:1":"403:0",
    "356:0":"356:1","356:1":"384:0","384:0":"384:1","384:1":"365:0",
    "358:0":"402:0","402:0":"388:0","388:0":"388:1","388:1":"394:0",
    "394:0":"434:0","328:0":"384:1"
  }
};
// One shared lane per movement. The entry and exit use the actual lane
// offsets. The sampled cubic has a distance table, so drivers advance in
// metres and can share a path without sharing speed or following distance.
function ringGuides(active,G){
  const lanes=new Map();
  for(const ln of active.values())if(ln.r.uid?.startsWith("717_4729:"))lanes.set(ln.r.uid.slice(9),ln);
  for(const key in halleschesTor.approaches){
    const from=lanes.get(key);
    if(!from)continue;
    from.guide=null;
    let end=key;
    for(let i=0;i<16&&halleschesTor.routes[end];i++)end=halleschesTor.routes[end];
    const to=lanes.get(end);
    if(!to||!to.ringExit)continue;
    const shift=freeLane(to,1,G)??0;
    const a=lanePose(from,1,freeLane(from,1,G)??0,from.len),b=lanePose(to,1,shift,0);
    const dot=Math.cos(a[2]-b[2]),h=Math.hypot(b[0]-a[0],b[1]-a[1])*(dot<.8?.46:.34);
    const curve={a,b,u:[a[0]+h*Math.cos(a[2]),a[1]+h*Math.sin(a[2])],
      v:[b[0]-h*Math.cos(b[2]),b[1]-h*Math.sin(b[2])]};
    const pts=[],dist=[0];
    for(let i=0;i<=32;i++){
      const p=curvePose(curve,i/32);
      pts.push([p[0],p[1],p[3]]);
      if(i)dist.push(dist[i-1]+Math.hypot(p[0]-pts[i-1][0],p[1]-pts[i-1][1]));
    }
    const r=from.r.sharedRun??={guide:key};
    const out={ln:to,dir:1,lane:shift,dot:1};
    const ln={r,pts,len:dist[32],cls:dot<.8?"minor":from.cls,hw:from.hw,
      flow:{1:[]},oneway:true,ringInside:true,curve,dist,next:{1:[out]}};
    active.set(r,ln);
    from.guide={ln,dir:1,lane:0,dot};
  }
}
function guidePoint(ln,s){
  const d=ln.dist;
  let i=0,j=d.length-1;
  while(j-i>1){const k=(i+j)>>1;if(d[k]<=s)i=k;else j=k}
  return curvePose(ln.curve,(i+clamp((s-d[i])/(d[j]-d[i]||1),0,1))/(d.length-1));
}
function linkRingSignals(chunks,T){
  const prefix="717_4729:",plan=halleschesTor,keys=Object.keys(plan.approaches);
  const runs=new Map();
  for(const ch of chunks)for(const l of Array.isArray(ch.extra)?ch.extra:[]){
    const uid=l.r?.uid;
    if(uid?.startsWith(prefix))runs.set(uid.slice(prefix.length),l);
  }
  if(!keys.some(k=>runs.has(k)))return;
  // Replace the three isolated pole controllers on these approaches.
  T.signals=T.signals.filter(s=>![157,164,166].includes(s.controller));
  for(const [key,ln] of runs){
    ln.ringExit=plan.exits.has(key);
    ln.ringNext=plan.routes[key]&&prefix+plan.routes[key];
    ln.ringInside=!!ln.ringNext&&!(key in plan.approaches);
    if(!(key in plan.approaches))continue;
    const back=plan.approaches[key],slot=18;
    const [cx,cy,angle]=lanePoint(ln,ln.len-back,0);
    const ux=Math.cos(angle),uy=Math.sin(angle),side=ln.hw+.8;
    const gate={x:cx+uy*side,y:cy-ux*side,cx,cy,ux,uy,width:2*ln.hw,wide:ln.hw>4,
      angle,controller:"ring-north",offset:-keys.indexOf(key)*slot,cycle:slot*keys.length,slot,back,key};
    ln.gateSignal=gate;
    T.signals.push(gate);
  }
}
function trafficSignals(chunks,T){
  T.signals=chunks.flatMap(ch=>ch.extra.signals||[]);
  linkRingSignals(chunks,T);
  const grid=new Map();
  for(const s of T.signals){
    const i=Math.floor(s.cx/40),j=Math.floor(s.cy/40);
    for(let x=i-1;x<=i+1;x++)for(let y=j-1;y<=j+1;y++){
      const key=x+','+y;
      if(!grid.has(key))grid.set(key,[]);
      grid.get(key).push(s);
    }
  }
  T.signalGrid=grid;
}
function mustBrake(s,d,speed){
  const phase=controllerPhase(s);
  return phase!==2&&!(phase===1&&speed>1&&d-3.1<speed*.45+speed*speed/7);
}
// Associate the incoming stop line with the node, including cars just
// past the paint. A second stop bar farther down the road is independent.
function approachSignal(b,left){
  const list=CITYLOOK.traffic.signalGrid?.get(Math.floor(b.x/40)+','+Math.floor(b.y/40));
  let best,score=Infinity;
  if(list)for(const s of list){
    if(s.key)continue;
    if(b.u*s.ux+b.v*s.uy<.85)continue;
    const dx=s.cx-b.x,dy=s.cy-b.y,d=dx*s.ux+dy*s.uy;
    const side=Math.abs(dx*s.uy-dy*s.ux);
    if(side>s.width/2+.5||d>left+1||d<left-32)continue;
    const error=Math.abs(left-d-14)+side;
    if(error<score){score=error;best={s,distance:d}}
  }
  return best;
}
function signalLimit(x,y,ux,uy,speed=0,ignore){
  const list=CITYLOOK.traffic.signalGrid?.get(Math.floor(x/40)+','+Math.floor(y/40));
  let limit=Infinity;
  if(list)for(const s of list){
    if(s.key)continue; // Exact lane distance handled by the junction gate.
    if((ignore!==undefined&&s.controller===ignore)||ux*s.ux+uy*s.uy<.85)continue;
    const dx=s.cx-x,dy=s.cy-y,d=dx*s.ux+dy*s.uy;
    if(d<1.6||d>39||Math.abs(dx*s.uy-dy*s.ux)>s.width/2+.24)continue;
    if(mustBrake(s,d,speed))limit=Math.min(limit,Math.max(0,d-3.1));
  }
  return limit;
}
// Pick a parallel lane centre for ambient one-way traffic. Cache one
// lateral offset per road run so that cars do not weave at tile seams.
function guideGrid(chunks){
  const grid=new Map();
  for(const ch of chunks)for(const path of ch.extra.guides||[]){
    for(let i=1;i<path.length;i++){
      const [x,y]=path[i-1],dx=path[i][0]-x,dy=path[i][1]-y,len=Math.hypot(dx,dy);
      if(len<.1)continue;
      const key=Math.floor((x+dx*.5)/30)+','+Math.floor((y+dy*.5)/30);
      if(!grid.has(key))grid.set(key,[]);
      grid.get(key).push({x,y,len,ux:dx/len,uy:dy/len});
    }
  }
  return grid;
}
function guideLane(ln,grid){
  if(!grid||ln.bridge)return null;
  const offsets=[];
  for(let d=5;d<ln.len;d+=12){
    const [x,y,angle]=lanePoint(ln,d,0),ux=Math.cos(angle),uy=Math.sin(angle);
    const i=Math.floor(x/30),j=Math.floor(y/30);
    let best=Infinity,offset;
    for(let m=i-1;m<=i+1;m++)for(let n=j-1;n<=j+1;n++){
      for(const g of grid.get(m+','+n)||[]){
        if(g.ux*ux+g.uy*uy<.96)continue;
        const along=(x-g.x)*g.ux+(y-g.y)*g.uy;
        if(along<-.6||along>g.len+.6)continue;
        const side=(x-g.x)*-g.uy+(y-g.y)*g.ux;
        if(Math.abs(side)>Math.min(3.5,ln.hw-1.05))continue;
        const score=Math.abs(side-1.45);
        if(score<best){best=score;offset=side}
      }
    }
    if(offset!==undefined)offsets.push(offset);
  }
  if(!offsets.length)return null;
  offsets.sort((a,b)=>a-b);
  return offsets[offsets.length>>1];
}
