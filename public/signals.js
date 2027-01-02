/* Stop-line direction and signal sites are derived from the street plan.
   The controller below is illustrative and uses the replay clock. */
"use strict";
function signalPhase(angle,time,slot=36,cycle=72){
  const t=((time+(Math.abs(Math.cos(angle))>.7071?slot:0))%cycle+cycle)%cycle;
  return t<slot-7?2:t<slot-4?1:t<cycle-1?0:3;
}
function controllerPhase(s){
  if(s.rescuePhase!==undefined)return s.rescuePhase;
  return s.offset===undefined?signalPhase(s.angle,state.t):signalPhase(Math.PI/2,state.t+s.offset,s.slot,s.cycle);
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
function trafficSignals(chunks,T){
  T.signals=chunks.flatMap(ch=>ch.extra.signals||[]);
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
