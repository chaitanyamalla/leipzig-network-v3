"use strict";
// Distant vehicles need no timers or 3D objects. Each has a stable phase
// on a cyclic base → neighbourhood → base route, evaluated on the replay clock.
const Dispatch={
  lines:[],units:[],loaded:false,lastSync:-Infinity,
  init(data){
    this.lines=data.lines;
    this.units=data.units.map(([base,zone,num,route,jobs,hospital],index)=>{
      const [k,name,osm,lon,lat]=data.sites[base];
      // Budget each stop once, including time to lift the stretcher or set down a box.
      // Keep depot layovers unchanged and use the same clock for distant units.
      jobs=jobs.map(([i,d,door],n)=>{
        if(n===jobs.length-1)return [i,d];
        if(k===0)return [i,10];
        if(!door)return [i,d];
        const [lon,lat]=this.point(data.lines[route[i]],.5);
        const metres=Math.hypot(door[0]-lon*C_KX,door[1]-lat*C_KY);
        return [i,Math.max(7,4+2*(metres-3)/1.65),door];
      });
      const stops=new Map(jobs),last=jobs.at(-2)[0];
      const times=new Float64Array(route.length+1);
      for(let j=0;j<route.length;j++){
        const [,,,,metres,speed]=data.lines[route[j]];
        const v=k<2&&j<=last?Math.min(18,speed*1.35):k===2?Math.min(6,speed):speed*.8;
        times[j+1]=times[j]+(stops.get(j)||0)+metres/v+(k<2?.18:k===2?2.5:1.35);
      }
      const id=["RTW","FW","SR","DHL","AMZ"][k]+"-"+String(num).padStart(2,"0");
      return {jobs,hospital,stops,last,id,index,k,name,osm,lon,lat,zone:data.zones[zone],route,times,period:times[route.length],
        offset:times[route.length]*((num*.61803398875+k*.139)%1)};
    });
    try{
      const saved=JSON.parse(sessionStorage.getItem("lnr-fleet-jobs")||"null");
      if(saved&&Date.now()-saved.at<86400000)for(const u of this.units){
        const off=saved.offsets?.[u.id];if(Number.isFinite(off))u.offset=off;
      }
    }catch{}
    this.loaded=true;
    repaint();
    window.dispatchEvent(new Event("fleetready"));
  },
  save(){
    if(!this.loaded)return;
    try{
      const offsets=Object.fromEntries(this.units.map(u=>[u.id,u.offset]));
      sessionStorage.setItem("lnr-fleet-jobs",JSON.stringify({at:Date.now(),offsets}));
    }catch{}
  },
  clock(){
    const date=state.data?.meta.date;
    if(this.date!==date){this.date=date;this.epoch=(Date.parse(date+"T00:00:00Z")||0)/1000}
    return (this.epoch||0)+state.t;
  },
  sample(u,t=this.clock()){
    const time=((t+u.offset)%u.period+u.period)%u.period;
    let lo=0,hi=u.route.length;
    while(hi-lo>1){
      const mid=(lo+hi)>>1;
      if(u.times[mid]<=time)lo=mid;else hi=mid;
    }
    const dwell=u.stops.get(lo)||0,travel=u.times[lo+1]-u.times[lo]-dwell;
    const elapsed=time-u.times[lo],since=elapsed-travel/2;
    const left=since>=0&&since<dwell?dwell-since:0;
    return {i:lo,left,f:left?.5:(elapsed-(since>=dwell?dwell:0))/travel};
  },
  status(u){
    const {i,f,left}=this.sample(u),de=LANG==="de";
    const j=u.jobs.findIndex(([leg])=>leg>i||leg===i&&f<=.5);
    const total=u.jobs.length-1;
    let label;
    if(j<0||j===total){
      label=left?(de?"Am Standort":"At base"):(de?"Rückfahrt":"Returning to base");
    }else if(!u.k&&j===1){
      label=(left?(de?"Übergabe":"Patient handover"):(de?"Transport":"Transporting patient"))+" · "+u.hospital;
    }else if(u.k<2){
      label=(left?(u.k?(de?"Brandbekämpfung":"Fighting fire"):(de?"Patientenaufnahme":"Picking up patient")):
        (de?"Einsatzfahrt":"Responding"))+" · "+u.zone;
    }else{
      const task=u.k===2?(de?"Tonnen leeren":"Collecting waste"):(de?"Paketzustellung":"Delivering parcels");
      label=(left?task:(de?"Nächster Halt":"Next stop"))+" "+(j+1)+"/"+total+" · "+u.zone;
    }
    return label+(left?" · "+Math.ceil(left)+"\u00a0s":"");
  },
  // Local traffic can delay arrival. Once parked, let the replay clock
  // advance through the dwell without overwriting it with lane distance.
  pullOver(c,u){
    return Math.max(0,Math.min(1.7,c.ln.hw-c.lane-FLEET[u.k].w-.15));
  },
  service(c,now){
    const u=c.unit,i=c.leg,dwell=u.stops.get(i);
    c.parked=false;c.stopGap=Infinity;
    c.returning=i>u.last;
    if(!dwell)return;
    const gap=(c.ln.len*.5-c.s)*c.dir;
    if(gap<-.001||c.doneLeg===i)return;
    c.stopGap=Math.max(0,gap);
    if(gap<.001){
      const sample=this.sample(u,now);
      if(sample.i===i&&!sample.left&&sample.f>=.5){
        c.doneLeg=i;c.stopGap=Infinity;c.returning=i>=u.last;
      }else{
        c.parked=true;c.go=0;c.escape=0;
      }
    }
  },
  location(u,t=this.clock()){
    const {i,f}=this.sample(u,t);
    return this.point(this.lines[u.route[i]],f);
  },
  point([,,lng,lat,len,,shape],f){
    let x=0,y=0,left=f*len;
    for(let n=0;n<shape.length;n+=2){
      const dx=shape[n]/10-x,dy=shape[n+1]/10-y,d=Math.hypot(dx,dy);
      if(left<=d||n+2===shape.length){
        const p=Math.min(1,left/(d||1));
        return [lng+(x+p*dx)/C_KX,lat+(y+p*dy)/C_KY,Math.atan2(dy,dx)];
      }
      x+=dx;y+=dy;left-=d;
    }
    return [lng,lat,0];
  },
  lane(u,i){
    const [id,dir,,,,speed]=this.lines[u.route[i]];
    const ln=this.lanes?.get(id);
    if(!ln||ln.oneway&&dir<0)return null;
    const lane=freeLane(ln,dir,CITYLOOK.traffic.G)??(ln.oneway?0:Math.min(1.65,ln.hw*.46));
    return {ln,dir,lane,leg:i,v:u.k===2?Math.min(8.5,speed):speed};
  },
  next(c,i=c.leg){
    const u=c.unit,q=this.lane(u,(i+1)%u.route.length);
    if(!q)return null;
    const ln=this.lanes.get(this.lines[u.route[i]][0]);
    if(!ln)return null;
    const dir=this.lines[u.route[i]][1];
    const a=lanePoint(ln,dir>0?ln.len:0,0)[2],b=lanePoint(q.ln,q.dir>0?0:q.ln.len,0)[2];
    q.dot=Math.cos(a-b)*dir*q.dir;
    return q;
  },
  record(c,t){
    const {unit:u,leg:i}=c;
    const f=Math.min(1,Math.max(0,c.dir>0?c.s/c.ln.len:1-c.s/c.ln.len));
    if(c.parked)return;
    const dwell=u.stops.get(i)||0;
    const passed=f>.500001||c.doneLeg===i;
    const at=u.times[i]+f*(u.times[i+1]-u.times[i]-dwell)+(passed?dwell:0);
    // Carry local delays into the off-camera schedule without retaining
    // the local lane graph. A scrub selects a new time on the same loop.
    u.offset=at-t%u.period;

  },
  sync(T,rebuild=false){
    if(!this.loaded||!T.G)return;
    const now=this.clock(),jump=Math.abs(now-this.lastSync)>1.5;
    if(!rebuild&&!jump&&Math.abs(now-this.lastSync)<.35&&!(this.forceSync))return;
    this.forceSync=false;
    this.lastSync=now;
    if(rebuild||this.links!==T.links){
      this.links=T.links;this.lanes=new Map();
      for(const ln of T.links.active.values())if(ln.r.uid)this.lanes.set(ln.r.uid,ln);
    }
    const kept=[],near=[];
    const mobile=phoneish(),cap=mobile?220:520;
    const [cx,cy]=localKX(T.G,T.cx,T.cy),radius=mobile?480:950;
    for(const c of T.cars){
      if(!c.unit){kept.push(c);continue}
      const i=c.mates.indexOf(c);if(i>=0)c.mates.splice(i,1);
    }
    for(const u of this.units){
      const old=u.local;
      u.local=null;
      // Between clock scrubs the local physics owns the active leg. A
      // schedule sample can roll over while braking just before a handoff.
      const sample=this.sample(u,now);
      const local=old&&!jump&&!old.pending&&!old.retired&&(!state.playing||state.speed===1)&&
        old.ln===this.lanes.get(this.lines[u.route[old.leg]][0]);
      const {f,left}=sample,i=local?old.leg:sample.i,q=this.lane(u,i);
      if(!q)continue;
      const line=this.lines[u.route[i]];
      if(fleetWatch?.id!==u.id&&Math.hypot(line[2]*C_KX-cx,line[3]*C_KY-cy)>radius+line[4])continue;
      let c;
      if(local)c=old;
      else{
        const s=(q.dir>0?f:1-f)*q.ln.len;
        c={...q,s,unit:u,watchId:u.id,fleet:u.k,seed:900000+u.index,extra:FLEET[u.k].half-2.2,
          pending:false,go:left?0:old?.go??1,shift:left?this.pullOver(q,u):jump?0:old?.shift||0};
        const prev=this.lane(u,(i+u.route.length-1)%u.route.length);
        if(prev)c.entry=junctionCurve(prev,{...q,dot:this.next({...prev,unit:u})?.dot??1});
      }
      c.mates=c.ln.flow[c.dir];c.mates.push(c);near.push(c);u.local=c;
    }
    if(fleetWatch)near.sort((a,b)=>Number(b.watchId===fleetWatch.id)-Number(a.watchId===fleetWatch.id));
    // Ordinary traffic is seeded closest first. Drop only the far end of
    // that list when local service vehicles need a slot.
    while(kept.length+near.length>cap){
      const car=kept.pop(),index=car.mates.indexOf(car);
      if(index>=0)car.mates.splice(index,1);
    }
    T.cars=near.concat(kept);
  }
};
function nextStreet(c){
  return c.unit?Dispatch.next(c):CITYLOOK.traffic.links.next(c.ln,c.dir,c.seed);
}
const fleetData=fetch("fleet-routes.json").then(r=>{
  if(!r.ok)throw Error(r.status);
  return r.json();
}).then(d=>Dispatch.init(d)).catch(e=>console.warn("Fleet routes unavailable",e));

window.addEventListener("pagehide",()=>Dispatch.save());
document.addEventListener("visibilitychange",()=>{if(document.hidden)Dispatch.save()});
