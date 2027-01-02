"use strict";
// Ambient traffic and scheduled transit share the same local metre frame.
const urgentCar=c=>!c.parked&&!c.returning&&(c.fleet===0||c.fleet===1);
// A response affects only the conflicting trips. Keep a local timetable
// delay, so pausing or drawing another frame cannot move a held vehicle.
// Recover gradually after release, including when leaving street view.
const transitHolds=new Map();
function transitTime(trip){
  const h=transitHolds.get(trip);
  return !h||state.t<h.at?state.t:state.t-Math.max(0,h.delay-.15*(state.t-h.at));
}
function rescuePaths(T){
  const paths=[];
  for(const c of T.cars){
    if(!urgentCar(c)||c.pending||c.retired)continue;
    const points=[],a=streetCarPose(c);
    // Keep the rear of a passing fire engine protected as well.
    points.push([a[0]-4*Math.cos(a[2]),a[1]-4*Math.sin(a[2]),a[2],a[3]],a);
    let q=c,s=c.s;
    for(let i=0;i<12;i++){
      const left=q.dir>0?q.ln.len-s:s;
      const length=Math.min(left,78-(points.length-2)*3);
      for(let d=3;d<=length;d+=3)points.push(lanePose(q.ln,q.dir,q.lane,s+q.dir*d));
      if(left>length||points.length>=28)break;
      points.push(lanePose(q.ln,q.dir,q.lane,q.dir>0?q.ln.len:0));
      q=c.unit?Dispatch.next(c,q.leg):T.links.next(q.ln,q.dir,c.seed);
      if(!q)break;
      s=q.dir>0?0:q.ln.len;
    }
    paths.push({a,points});
  }
  return paths;
}
// Distance available to brake before a crossing. Test the actual route
// ahead of the cab. Parallel streets and grade-separated paths do not yield.
function transitClearance(v,paths,loc){
  const nose=LAYOUT[v.type].nose;
  for(let d=0;d<=66;d+=3){
    const p=pointOnTrip(v,nose+d),[x,y]=loc(p.lon,p.lat);
    let z;
    for(const {points} of paths)for(const a of points){
      if((x-a[0])**2+(y-a[1])**2>20)continue;
      z??=tripZ(v,nose+d,p,v.bearing,v.type===0?"tram":"road");
      if(Math.abs(z-a[3])>1.6)continue;
      const before=pointOnTrip(v,nose+d-2),[bx,by]=loc(before.lon,before.lat);
      const along=Math.abs((x-bx)*Math.cos(a[2])+(y-by)*Math.sin(a[2]));
      if(along>.92*Math.hypot(x-bx,y-by))continue;
      // A cab already in the conflict area must finish passing first.
      return d<6?Infinity:Math.max(0,d-12);
    }
  }
  return Infinity;
}
function stepTransitPriority(T,loc){
  const dt=state.t-T.priorityTime;
  T.priorityTime=state.t;
  if(dt<0||dt>2||T.priorityData!==state.data){
    transitHolds.clear();T.priorityData=state.data;
  }
  if(dt===0)return;
  for(const [trip,h] of transitHolds){
    h.limit=Infinity;h.rate=1;
    if(state.t-h.at>h.delay/.15)transitHolds.delete(trip);
  }
  const paths=rescuePaths(T);
  if(!paths.length)return;
  for(const vehicle of state.vehicles||[]){
    if(vehicle.type!==0&&vehicle.type!==3)continue;
    const {trip,id}=vehicle;
    const [x,y]=loc(vehicle.lon,vehicle.lat);
    if(!paths.some(({a})=>Math.abs(x-a[0])<185&&Math.abs(y-a[1])<185))continue;
    const h=transitHolds.get(trip);
    const delta=dt>0&&dt<=2?dt:0;
    const delay=h?Math.max(0,h.delay-.15*Math.max(0,state.t-delta-h.at)):0;
    const time=state.t-delta-delay;
    const pos=positionAt(trip,time)||(time<trip.stops[0][1]&&positionAt(trip,time+86400));
    if(!pos||pos.tunnel)continue;
    const limit=transitClearance({...vehicle,...pos,back:backNow.get(id)||0},paths,loc);
    if(!Number.isFinite(limit))continue;
    const rate=Math.min(1,Math.sqrt(limit/26),limit/(24*delta||1));
    transitHolds.set(trip,{at:state.t,delay:delay+delta*(1-rate),limit,rate});
  }
}
function streetBody(c){
  const f=FLEET[c.fleet];
  return {l:f?f.half+.11:[2.1,2.38,2.47][c.k],w:f?f.w+.06:[.92,.94,.98][c.k]};
}
function vehicleBox(c,p){
  return {x:p[0],y:p[1],z:p[3],u:Math.cos(p[2]),v:Math.sin(p[2]),l:c.body.l,w:c.body.w};
}
// Separating axes of two oriented vehicle footprints. Different road levels
// do not interfere. An extra margin keeps bumpers visibly apart.
function footprintsMeet(a,b){
  const x=b.x-a.x,y=b.y-a.y;
  if(Math.abs(x)>10||Math.abs(y)>10||Math.abs(a.z-b.z)>1.65)return false;
  const cos=Math.abs(a.u*b.u+a.v*b.v),sin=Math.abs(a.u*b.v-a.v*b.u);
  return Math.abs(x*a.u+y*a.v)<a.l+cos*b.l+sin*b.w+.24&&
    Math.abs(y*a.u-x*a.v)<a.w+sin*b.l+cos*b.w+.09&&
    Math.abs(x*b.u+y*b.v)<b.l+cos*a.l+sin*a.w+.24&&
    Math.abs(y*b.u-x*b.v)<b.w+sin*a.l+cos*a.w+.09;
}
const ROAD_SPACE=new Map();
function reserveSpace(c,b){
  const key=Math.floor(b.x/12)*65536+Math.floor(b.y/12);
  if(!ROAD_SPACE.has(key))ROAD_SPACE.set(key,[]);
  ROAD_SPACE.get(key).push(c);
  c.spaceKey=key;c.box=b;
}
// A blocked response must clear the whole queue, including blockers beyond
// the turn. Keep the exception local to the responder and ordinary cars.
function rescuePass(a,b){
  return (a.escape>0&&!urgentCar(b))||(b.escape>0&&!urgentCar(a));
}
function releaseRescue(T,e){
  if(e.blockedTime>=1.2&&!e.escape){
    e.escape=14;
    e.wait=0;
  }
  if(e.escape>0&&e.escape<=1){
    // End only once the rear bumper is clear. Never remove an overlapping
    // vehicle from the scene as the responder returns to normal driving.
    const overlap=T.cars.some(m=>!m.pending&&!urgentCar(m)&&footprintsMeet(e.box,m.box));
    e.escape=overlap?3:0;
    e.blockedTime=0;
  }
}
function spaceBlocker(c,b){
  const key=Math.floor(b.x/12)*65536+Math.floor(b.y/12);
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
    const list=ROAD_SPACE.get(key+65536*i+j);
    if(list)for(const m of list)if(m!==c&&footprintsMeet(b,m.box)&&!rescuePass(c,m))return m;
  }
  return false;
}
function occupiedSpace(c,b){return !!spaceBlocker(c,b)}
// A turn can be obstructed after entry (e.g. traffic streamed into a
// neighbouring tile). Let one driver ease back rather than abandon the
// crossing reservation or drive through the other vehicle.
function yieldCorner(c,m){
  if(!m||m.parked||m.pending||m.go*m.v>.3||c.blockedTime<1.6||m.blockedTime<1.6)return;
  const a=c.box,b=m.box;
  if(Math.abs(a.u*b.u+a.v*b.v)>.83||(!c.clearing&&!m.clearing))return;
  if(c.back>0||m.back>0||c.giveTime>0||m.giveTime>0)return;
  // A vehicle already on the receiving lane must finish its turn.
  // Reversing it towards the approaching vehicle just repeats the jam.
  const behind=(q,r)=>{
    if(q.ln===r.ln)return q.dir===r.dir&&(r.s-q.s)*q.dir>0;
    const out=nextStreet(q);
    return out?.ln===r.ln&&out.dir===r.dir;
  };
  const followers=behind(c,m)?[c]:behind(m,c)?[m]:[c,m];
  const candidates=followers.filter(q=>!urgentCar(q)&&!q.parked&&!(q.stopGap<5));
  const remaining=q=>q.dir>0?q.ln.len-q.s:q.s;
  candidates.sort((x,y)=>remaining(y)-remaining(x));
  for(const q of candidates){
    const room=Math.min(3,(q.dir>0?q.s:q.ln.len-q.s)-.1);
    if(room<.4)continue;
    const pose=streetCarPose({...q,s:q.s-q.dir*.35});
    if(railConflict(vehicleBox(q,pose),4)||occupiedSpace(q,vehicleBox(q,pose))||boxHit(pose[0],pose[1],q.body.l,q.body.w,true))continue;
    q.back=room;q.giveTime=2;q.clearing=0;q.queueTime=0;
    return;
  }
}
// Reserve short connectors (split carriageways, tram islands, offset
// junctions) as one movement. Waiting inside one would block both crossings.
function crossingPath(T,req,q){
  const c=req.c;
  if(!q)return;
  const linked=!!req.signal?.s.key;
  const budget=linked?125:req.controlled?46:38;
  let length=0;
  while(q&&!q.ln.gateSignal&&(linked?!q.ln.ringExit:q.ln.len<=(req.controlled?24:19))&&
        length+q.ln.len<=budget&&(req.chain?.length||0)<(linked?15:5)){
    const choices=T.links.choices(q.ln,q.dir);
    const next=c.unit?Dispatch.next(c,q.leg):T.links.next(q.ln,q.dir,c.seed);
    if(!next||next.ln===c.ln)break;
    length+=q.ln.len;
    if(req.controlled||choices.length>1||q.ln.junction?.[q.dir]||next.dot<.86){
      const p=q.dir>0?q.ln.pts.at(-1):q.ln.pts[0];
      const radius=Math.min(9,Math.max(4,...choices.map(v=>v.ln.hw+1)));
      (req.chain??=[]).push({x:p[0],y:p[1],z:p[2],radius,from:q,to:next});
      req.extend=length+Math.max(0,radius-req.radius);
    }
    q=next;
  }
}
function crosses(a,b){
  if(a.controller!==undefined&&a.controller===b.controller){
    return !a.line||a.line!==b.line;
  }
  const nearby=(p,q)=>Math.abs(p.z-q.z)<1.65&&Math.hypot(p.x-q.x,p.y-q.y)<Math.max(p.radius,q.radius)+2.5;
  if(nearby(a,b)){
    // Opposing through lanes can proceed together when both swept
    // footprints stay on separate lines all the way through the node.
    if(a.through&&b.through&&!a.chain&&!b.chain){
      const u=a.through,v=b.through;
      if(u.u*v.u+u.v*v.v<-.998&&Math.abs((u.x-v.x)*u.v-(u.y-v.y)*u.u)>u.w+v.w+.9)return false;
    }
    return true;
  }
  if(a.chain)for(const p of a.chain){
    if(nearby(p,b))return true;
    if(b.chain)for(const q of b.chain)if(nearby(p,q))return true;
  }
  if(b.chain)for(const q of b.chain)if(nearby(a,q))return true;
  return false;
}
// The leader can still be in the turn or over the exit seam. Following
// distance is enforced by driveCar and by the per-step footprint check.
function movingLeader(c,m,line){
  return line&&m.crossing?.line===line&&m.v*m.go>2&&
    (m.ln!==c.ln||m.dir===c.dir&&(m.s-c.s)*c.dir>0);
}
function turnFree(c,from,to,line){
  const curve=junctionCurve(from,to);
  for(let i=0;i<=6;i++){
    const b=vehicleBox(c,curvePose(curve,i/6));
    const m=spaceBlocker(c,b);
    if(railConflict(b,8)||m&&!movingLeader(c,m,line)||boxHit(b.x,b.y,b.l,b.w,true))return false;
  }
  return true;
}
function trafficExitFree(T,c,q,req){
  const left=c.dir>0?c.ln.len-c.s:c.s;
  if(left<req.hold+6&&q){
    if(!turnFree(c,c,q,req.line))return false;
    if(req.chain)for(const item of req.chain)if(!turnFree(c,item.from,item.to,req.line))return false;
  }
  // Look beyond short centreline fragments for enough room for the entire
  // vehicle, even when the next junction is just a few metres away.
  let distance=0;
  let needed=Math.max(10+2*c.body.l,req.radius+2*c.body.l+4)+(req.extend||0);
  for(let i=0;q&&i<16&&distance<needed;i++){
    if(q.ln.gateSignal&&distance+q.ln.len-q.ln.gateSignal.back<needed)return false;
    for(const m of q.ln.flow[q.dir]){
      if(m===c||m.pending||rescuePass(c,m))continue;
      const gap=distance+(q.dir>0?m.s:q.ln.len-m.s)-m.body.l;
      if(movingLeader(c,m,req.line)&&gap+left>6){
        // Keep one spare car length at the exit for each leader.
        needed+=2*m.body.l+2;
        continue;
      }
      if(gap<needed&&(!urgentCar(c)||(!c.onTramLane&&(!m.yielding||q.ln.hw<3.6))))return false;
    }
    const p=lanePose(q.ln,q.dir,q.lane,q.dir>0?0:q.ln.len);
    const ux=Math.cos(p[2]),uy=Math.sin(p[2]);
    if(!urgentCar(c)&&distance+signalLimit(p[0],p[1],ux,uy,0,req.signal?.s.controller)<needed-3)return false;
    for(let d=2;d<Math.min(q.ln.len,needed-distance);d+=3){
      const pose=lanePose(q.ln,q.dir,q.lane,q.dir>0?d:q.ln.len-d);
      if(boxHit(pose[0],pose[1],1.6,c.body.w,true))return false;
      if(left<req.hold+6&&railConflict(vehicleBox(c,pose),req.signal?.s.key?14:8))return false;
      // A neighbouring or merging queue may occupy this exit even if
      // its cars belong to another lane object.
      if(left<req.hold+3&&d>5){
        const m=spaceBlocker(c,vehicleBox(c,pose));
        if(m&&!movingLeader(c,m,req.line))return false;
      }
    }
    distance+=q.ln.len;
    if(distance<needed)q=c.unit?Dispatch.next(c,q.leg):T.links.next(q.ln,q.dir,c.seed);
  }
  return true;
}
// Look for embedded tram rails only. Test the actual surveyed roadway
// polygons between lane and track, rejecting medians and raised sections.
const roadMasks=new WeakMap();
function pavedAt(x,y){
  const i=Math.floor(x/300),j=Math.floor(y/300);
  const tile=STREETS.polys.get(i+","+j);
  if(!tile?.r)return false;
  let surfaces=roadMasks.get(tile);
  if(!surfaces){
    surfaces=[];
    for(const [kind,polys] of tile.r){
      if(kind!=="a"&&kind!=="s")continue;
      for(const rings of polys)surfaces.push(rings.map(q=>{
        const pts=[];let a=0,b=0;
        for(let n=0;n<q.length;n+=2){
          a+=q[n];b+=q[n+1];pts.push([a/20,b/20]);
        }
        return pts;
      }));
    }
    roadMasks.set(tile,surfaces);
  }
  x-=i*300;y-=j*300;
  return surfaces.some(r=>pointInRing(x,y,r[0])&&!r.some((hole,k)=>k&&pointInRing(x,y,hole)));
}
function tramPass(T,c){
  if(c.ln.bridge||!c.ln.r?.done||c.clearing>0)return null;
  const [x,y,a,z]=unshiftedCarPose(c),u=Math.cos(a),v=Math.sin(a);
  if(Math.abs(z)>.2)return null;
  const [X,Y]=localKX(T.G,x,y);
  const candidates=[];
  // Positive offsets are left of the current lane, in driving direction.
  for(const s of CITYLOOK.s.seg?.get(Math.floor(X/SEG_CELL)+","+Math.floor(Y/SEG_CELL))||[]){
    if(s.r.kind!=="tram"||Math.abs(s.dx*u+s.dy*v)<.975)continue;
    const t=Math.max(0,Math.min(s.L,(X-s.ax)*s.dx+(Y-s.ay)*s.dy));
    const dx=s.ax+s.dx*t-X,dy=s.ay+s.dy*t-Y,off=dy*u-dx*v;
    if(Math.abs(dx*u+dy*v)>1||off<1.6||off>5.3)continue;
    candidates.push(off);
  }
  for(const off of candidates.sort((a,b)=>a-b)){
    const railAt=d=>railConflict({x:x+u*d-v*off,y:y+v*d+u*off,z,u,v,l:2.5,w:c.body.w+.35},6);
    let ok=true;
    for(let d=-5;d<=23;d+=4){
      const tx=X+u*d-v*off,ty=Y+v*d+u*off;
      if(!segAt(tx,ty,-.5,(r,s)=>r.kind==="tram"&&Math.abs(s.dx*u+s.dy*v)>.96)
        ||boxHit(x+u*d-v*off,y+v*d+u*off,3,c.body.w+.5,true)){
        ok=false;break;
      }
      for(let lateral=0;lateral<=off+c.body.w+.3;lateral+=.65){
        if(!pavedAt(X+u*d-v*lateral,Y+v*d+u*lateral)){ok=false;break}
      }
      if(!ok)break;
    }
    if(!ok)continue;
    // Keep an approach buffer behind and in front of the passing section.
    for(let d=-32;d<=52;d+=4){
      if(railAt(d)||boxHit(x+u*d-v*off,y+v*d+u*off,3,c.body.w+.35,true)){ok=false;break}
    }
    if(ok)return -off;
  }
  return null;
}
function emergencyCorridor(T,e){
  const a=e.box;
  e.onTramLane=false;
  // Do not keep an entire corridor stopped while waiting for transit.
  if(e.blockedTime>2)return;
  // Give approaching traffic an early warning. Do not send drivers across
  // the kerb if a road is too narrow for passing.
  let narrow=false,blocked=false;
  for(const c of T.cars){
    if(c.pending||urgentCar(c)||c.clearing>0)continue;
    const b=c.box,dx=b.x-a.x,dy=b.y-a.y;
    if(Math.abs(dx)>76||Math.abs(dy)>76||Math.abs(b.z-a.z)>1.6)continue;
    const along=dx*a.u+dy*a.v,side=dy*a.u-dx*a.v,dot=b.u*a.u+b.v*a.v;
    if(along< -10||along>75||Math.abs(side)>6||Math.abs(dot)<.8)continue;
    if(dot>.9&&along>-9&&along<38&&Math.abs(side)<3.7)blocked=true;
    const room=c.ln.hw-c.body.w-.14;
    const edge=c.ln.oneway&&c.lane<0?-room:room;
    const shift=edge-c.lane;
    const width=Math.min(c.ln.hw,e.ln.hw);
    if(width<c.body.w+e.body.w+.35||(!c.ln.oneway&&width<c.body.w*2+e.body.w+.25)){
      if(dot>.9&&along>0&&Math.abs(side)<2){
        narrow=true;c.targetShift=Math.max(0,shift);
      }
      continue;
    }
    // Use the middle of wide streets. On two-way streets opposing traffic
    // moves to its own right as well.

    c.targetShift=shift;c.yielding=true;
    e.targetShift=-e.lane;
  }
  if(blocked){
    const shift=tramPass(T,e);
    if(shift!==null){
      e.targetShift=shift;
      e.onTramLane=true;
    }
  }
  // With no passing space, release the queue instead. Suppress conflicting
  // phases on the same simulated controller while the approach clears.
  for(const s of T.signals||[]){
    const dx=s.cx-a.x,dy=s.cy-a.y,along=dx*a.u+dy*a.v;
    if(along< -6||along>70||Math.abs(dx*a.v-dy*a.u)>s.width/2+2||a.u*s.ux+a.v*s.uy<.85)continue;
    if(s.rescuePhase!==undefined)continue;
    for(const other of T.signals){
      if(s.controller!==undefined?other.controller!==s.controller:
         Math.hypot(s.cx+s.ux*14-other.cx-other.ux*14,s.cy+s.uy*14-other.cy-other.uy*14)>26)continue;
      other.rescuePhase=other===s?(narrow||s.controller!==undefined?2:controllerPhase(s)):0;
    }
  }
}
// Classes approximate signed priority routes. At equal rank in this
// east/north frame a positive cross product means arrival from the right.
const approachRank={motorway:5,trunk:4,primary:3,secondary:2,tertiary:1,minor:0,service:-1};
function orderApproaches(candidates){
  const close=[];
  for(const a of candidates){
    a.yields=0;
    if(a.controlled||a.left>a.hold+6||a.left<a.hold-.5||urgentCar(a.c))continue;
    for(const b of close){
      if(Math.abs(a.x-b.x)>10||Math.abs(a.y-b.y)>10||!crosses(a,b))continue;
      const p=a.c.box,q=b.c.box;
      const side=p.u*q.v-p.v*q.u;
      if(Math.abs(side)<.35)continue;
      const rank=(approachRank[a.c.ln.cls]??0)-(approachRank[b.c.ln.cls]??0);
      if(rank<0||(!rank&&side>0))a.yields++;
      else b.yields++;
    }
    close.push(a);
  }
  // Votes, then waiting time, give a stable tie break for a four-way cycle.
  candidates.sort((a,b)=>Number(b.left<b.hold-.5)-Number(a.left<a.hold-.5)||
    Number(urgentCar(b.c))-Number(urgentCar(a.c))||
    Number(b.controlled)-Number(a.controlled)||a.yields-b.yields||
    (b.c.queueTime||0)-(a.c.queueTime||0)||a.left-b.left||a.c.seed-b.c.seed);
}
function planStreetTraffic(T){
  ROAD_SPACE.clear();
  const now=Dispatch.clock();
  for(const s of T.signals||[]){s.rescuePhase=undefined;s.interlock=false}
  const candidates=[],active=[],urgent=[];
  // Existing traffic takes precedence over a newly streamed or recycled car.
  for(const c of T.cars){
    if(c.unit)Dispatch.service(c,now);
    c.body=streetBody(c);c.targetShift=0;c.yielding=false;c.gate=Infinity;
    if(c.pending)continue;
    const b=vehicleBox(c,streetCarPose(c));
    if(occupiedSpace(c,b)){c.pending=true;continue}
    reserveSpace(c,b);
  }
  for(const c of T.cars){
    if(c.retired)continue;
    if(c.pending){
      const b=vehicleBox(c,streetCarPose(c));
      if(occupiedSpace(c,b)||railConflict(b,4))continue;
      reserveSpace(c,b);c.pending=false;c.go=urgentCar(c)?1:0;
    }
    if(c.stopGap<14)c.targetShift=Dispatch.pullOver(c,c.unit);
    if(c.parked){c.clearing=0;c.blockedTime=0;continue}
    if(c.back>0||c.giveTime>0)continue;
    if(urgentCar(c))urgent.push(c);
    if(c.ln.gateSignal&&c.clearing>0&&c.crossing?.controller!==c.ln.gateSignal.controller)c.clearing=0;
    if(c.clearing>0){
      if(c.crossing?.controller!==undefined||!(c.blockedTime>2)||c.crossing&&Math.hypot(c.box.x-c.crossing.x,c.box.y-c.crossing.y)<c.crossing.radius)active.push({...c.crossing,responder:urgentCar(c)});
      continue;
    }
    const left=c.dir>0?c.ln.len-c.s:c.s;
    if(left>(urgentCar(c)?70:c.ln.gateSignal?55:36))continue;
    const opts=T.links.choices(c.ln,c.dir);
    if(!opts.length)continue;
    if(!c.ln.gateSignal&&opts.length===1&&opts[0].dot>.86&&!c.ln.junction?.[c.dir]){
      // A short approach stub cannot hold a waiting car beyond the bend.
      const q=opts[0];
      if(q.ln.len>14)continue;
      const after=T.links.choices(q.ln,q.dir);
      if(after.length<2&&!q.ln.junction?.[q.dir])continue;
    }
    const p=c.dir>0?c.ln.pts.at(-1):c.ln.pts[0];
    const radius=Math.min(9,Math.max(4,...opts.map(q=>q.ln.hw+1)));
    const b=c.box;
    const pole=c.ln.gateSignal;
    const signal=pole?{s:pole,distance:left-pole.back}:approachSignal(b,left);
    const hold=Math.max(radius+c.body.l+1,signal?left-signal.distance+c.body.l+1:0);
    candidates.push({c,left,x:p[0],y:p[1],z:p[2],radius,hold,controlled:!!signal,signal,controller:signal?.s.controller});
  }
  for(const e of urgent){emergencyCorridor(T,e);releaseRescue(T,e)}
  // Do not invite another approach until the rear of the last vehicle
  // has cleared all islands, even if the nominal clock has changed.
  for(const r of active)if(r.controller!==undefined)
    for(const s of T.signals||[])if(s.controller===r.controller&&s.offset!==r.offset)s.interlock=true;
  orderApproaches(candidates);
  for(const req of candidates){
    const {c,left,x,y,z,hold}=req,b=c.box;
    req.responder=urgentCar(c);
    const q=nextStreet(c);
    if(q&&req.controlled)req.line=q.ln.curve?q.ln.r:junctionCurve(c,q);
    if(left<hold+6||req.responder){
      crossingPath(T,req,q);
      if(q?.dot>.998&&Math.abs(q.lane-c.lane)<.3){
        const p=lanePose(q.ln,q.dir,q.lane,q.dir>0?0:q.ln.len);
        if(Math.cos(p[2])*b.u+Math.sin(p[2])*b.v>.998&&Math.abs((p[0]-b.x)*b.v-(p[1]-b.y)*b.u)<.35)
          req.through={x:p[0],y:p[1],u:b.u,v:b.v,w:b.w};
      }
    }
    const conflict=active.some(r=>(!c.escape||r.responder||
      req.controller!==undefined&&req.controller===r.controller&&r.offset!==req.signal.s.offset)&&crosses(req,r));
    const inside=left<hold-.5;
    // A tram stopped short specifically to yield must not also lock
    // out its responder. Actual footprints remain reserved in either case.
    const red=req.signal&&req.signal.distance>=1.6&&(req.responder
      ?req.signal.s.railBlocked
      :mustBrake(req.signal.s,req.signal.distance-(c.extra||0),c.v*(c.go??1)));
    if(red){
      c.gate=Math.max(0,left-hold);
      continue;
    }
    if(!inside&&(conflict||!trafficExitFree(T,c,q,req))){
      c.gate=Math.max(0,left-hold);
      continue;
    }
    if(left<hold+1.5){
      c.clearing=left+req.radius+c.body.l+1+(req.extend||0);
      c.crossing={x,y,z,radius:req.radius,through:req.through,controller:req.controller,offset:req.signal?.s.offset,line:req.line,
        chain:req.chain?.map(({x,y,z,radius})=>({x,y,z,radius}))};
      active.push(req);
    }else if(!(c.blockedTime>2)&&(urgentCar(c)||left<hold+5))active.push(req);
  }
}
function moveStreetCar(c,dt){
  if(c.pending)return false;
  if(dt<=0||c.parked)return true;
  if(c.back>0||c.giveTime>0){
    c.go=0;
    if(c.back>0){
      const d=Math.min(dt*1.35,c.back),s=c.s-c.dir*d;
      const p=streetCarPose({...c,s}),b=vehicleBox(c,p);
      if(railConflict(b,4)||occupiedSpace(c,b)||boxHit(b.x,b.y,b.l,b.w,true))c.back=0;
      else{c.s=s;c.back-=d;reserveSpace(c,b)}
    }else c.giveTime-=dt;
    return true;
  }
  // Count low forward progress, including rejected moves. A short pulse of
  // acceleration against a blocker must not restart the timeout.
  c.blockedTime=c.go*c.v<1.6?(c.blockedTime||0)+dt:0;
  // A pair of ordinary vehicles can wedge on short, intersecting links.
  // Reuse the normal end-of-route reset only for traffic outside the view.
  if(c.outside&&c.clearing>0&&c.blockedTime>8&&!urgentCar(c)&&c.origin){
    advanceLane(c,true);
    c.pending=true;c.shift=0;c.clearing=0;c.queueTime=0;c.blockedTime=0;c.wait=0;
    return false;
  }
  const oldS=c.s,oldShift=c.shift||0;
  const clear=driveCar(c,dt),travel=Math.abs(c.s-oldS);
  const target=oldShift+clamp(c.targetShift-oldShift,-dt*1.6,dt*1.6);
  const steps=Math.max(1,Math.ceil(travel/1.2));
  let pose,b;
  // Validate intermediate positions as well, including the receiving lane.
  for(let i=1;i<=steps;i++){
    c.s=oldS+c.dir*travel*i/steps;c.shift=oldShift+(target-oldShift)*i/steps;
    const left=c.dir>0?c.ln.len-c.s:c.s;
    if(left<0){
      const q=nextStreet(c);
      if(!q){
        advanceLane(c);c.escape=0;c.blockedTime=0;c.pending=true;c.shift=0;c.clearing=0;c.queueTime=0;
        return false;
      }
      pose=streetCarPose({...c,...q,entry:c.exit||junctionCurve(c,q),exit:null,s:q.dir>0?-left:q.ln.len+left});
    }else pose=streetCarPose(c);
    b=vehicleBox(c,pose);
    if(railConflict(b)&&!railConflict(c.box)){
      c.s=oldS;c.shift=oldShift;c.go=0;
      return clear;
    }
    const blocker=spaceBlocker(c,b);
    if(blocker){
      c.s=oldS;c.shift=oldShift;c.go=0;
      yieldCorner(c,blocker);
      return clear;
    }
  }
  if(Math.floor(b.x/12)*65536+Math.floor(b.y/12)!==c.spaceKey)reserveSpace(c,b);
  else c.box=b;
  if(c.escape>0)c.escape=Math.max(.1,c.escape-travel);
  c.queueTime=c.gate<1?(c.queueTime||0)+dt:0;
  c.clearing=Math.max(0,(c.clearing||0)-travel);
  advanceLane(c);
  return clear;
}
