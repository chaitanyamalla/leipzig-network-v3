"use strict";
// Distant vehicles need no timers or 3D objects. Each has a stable phase
// on a cyclic base → neighbourhood → base route, evaluated on the replay clock.
const Dispatch={
  lines:[],units:[],loaded:false,lastSync:-Infinity,
  init(data){
    this.lines=data.lines;
    this.units=data.units.map(([base,zone,num,route],index)=>{
      const [k,name,osm,lon,lat]=data.sites[base];
      const times=new Float64Array(route.length+1);
      for(let j=0;j<route.length;j++){
        const [,,,,metres,speed]=data.lines[route[j]];
        const v=k<2?Math.min(18,speed*1.35):k===2?Math.min(6,speed):speed*.8;
        times[j+1]=times[j]+metres/v+(k<2?.18:k===2?2.5:1.35);
      }
      const id=["RTW","FW","SR","DHL","AMZ"][k]+"-"+String(num).padStart(2,"0");
      return {id,index,k,name,osm,lon,lat,zone:data.zones[zone],route,times,period:times[route.length],
        offset:times[route.length]*((num*.61803398875+k*.139)%1)};
    });
    try{
      const saved=JSON.parse(sessionStorage.getItem("lnr-fleet")||"null");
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
      sessionStorage.setItem("lnr-fleet",JSON.stringify({at:Date.now(),offsets}));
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
    return {i:lo,f:(time-u.times[lo])/(u.times[lo+1]-u.times[lo])};
  },
  location(u,t=this.clock()){
    const {i,f}=this.sample(u,t);
    const [,,lng,lat,len,,shape]=this.lines[u.route[i]];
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
    const at=u.times[i]+f*(u.times[i+1]-u.times[i]);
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
      const {i,f}=this.sample(u,now),q=this.lane(u,i);
      if(!q)continue;
      const line=this.lines[u.route[i]];
      if(fleetWatch?.id!==u.id&&Math.hypot(line[2]*C_KX-cx,line[3]*C_KY-cy)>radius+line[4])continue;
      let c;
      if(old&&!jump&&(!state.playing||state.speed===1)&&old.leg===i&&old.ln===q.ln&&!old.retired)c=old;
      else{
        const s=(q.dir>0?f:1-f)*q.ln.len;
        c={...q,s,unit:u,watchId:u.id,fleet:u.k,seed:900000+u.index,extra:FLEET[u.k].half-2.2,
          pending:false,go:old?.go??1,shift:jump?0:old?.shift||0};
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
