const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{
 const p=await b.newPage({viewport:{width:390,height:790},isMobile:true,hasTouch:true});
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(/^(city-3d|3d layer|streets-3d|tick |THREE.WebGLProgram)/.test(m.text()))errors.push(m.text().slice(0,200))})
 await p.goto((process.env.URL||'http://127.0.0.1:4187/')+'?lang=de',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>replayReady&&PLACES.ready);
 await p.evaluate(()=>{stopLive();state.playing=false;state.speed=5;state.t=54145;updateAtmosphere();map.jumpTo({center:[12.3769,51.34435],zoom:17.2,pitch:49,bearing:85})});
 await p.waitForFunction(()=>CITYLOOK.traffic.signals?.filter(s=>s.key).length===6&&BRIDGES.O&&SNAP.ready);
 await p.waitForTimeout(1800);

 const report=await p.evaluate(()=>{
 const T=CITYLOOK.traffic;
 const m=maplibregl.MercatorCoordinate.fromLngLat([12.3769,51.3448]),x=(m.x-T.G.x)/T.G.m,y=(T.G.y-m.y)/T.G.m;
 const gates=T.signals.filter(s=>s.key),stats={};
 let closed=0,entered=0,hits=0,stuck=0,conflicts=0,red=0,passed=0,trams=0;
 const t0=performance.now();
 for(let j=0;j<3500;j++){
   state.t=54145+j*.125;
   if(j%8===0)renderVehicles(performance.now(),.1);
   Dispatch.sync(T);
   trafficBoxes(T.G,T);
   if(railSweep.get(obstacleKey(x,y-50))?.some(b=>!b[2].sec&&Math.hypot(b[0]-x,b[1]-y+50)<10)){
     if(gates.some(s=>!s.railRed))throw Error('rail approach did not close');
     trams++;
   }
   planStreetTraffic(T);
   if(gates.filter(s=>controllerPhase(s)===2).length>1)throw Error('two greens');
   if(gates.some(s=>s.railRed)){
     if(gates.some(s=>controllerPhase(s)!==0))throw Error('rail phase');
     closed++;
   }
   const moving=new Set();
   for(const c of T.cars){
     const gate=c.ln.gateSignal;
     const key=gate?.key;
     if(gate){
       const data=stats[key]||=( {count:0,red:0,entered:0} );
       data.count++;
       if(controllerPhase(gate)===0)data.red++;
       if(c.clearing>0&&c.crossing?.controller===gate.controller&&!c.lastClear){
         entered++;data.entered++;
         if(controllerPhase(gate)===0&&!urgentCar(c))red++;
       }
     }
     c.lastClear=c.clearing>0&&c.crossing?.controller==='ring-north';
     const before=c.ln;
     moveStreetCar(c,.125);
     if(c.unit&&!c.pending&&!c.retired)Dispatch.record(c,Dispatch.clock());
     if(c.pending||!c.box)continue;
     const {x:X,y:Y}=c.box;
     if(!c.ln.ringInside&&!c.ln.ringExit&&(Math.abs(X-x)>42||Math.abs(Y-y+48)>32))continue;
     if(c.ln.ringExit&&before!==c.ln)passed++;
     if(c.ln.ringInside){
       moving.add(c.ln.r.guide||c.seed);
       if(c.go<.01)stuck++;
     }
     if(railConflict(c.box))hits++;
   }
   if(moving.size>1)conflicts++;
 }
 return {gates:gates.length,guides:[...T.links.active.values()].filter(q=>q.curve).length,
   stats,trams,closed,entered,passed,red,hits,stuck,conflicts,ms:(performance.now()-t0)/3500};
 });
 console.log(report);
 assert.equal(report.gates,6);assert.equal(report.guides,6);
 assert(report.trams>0&&report.closed>0&&report.closed<3500);
 assert(report.entered>5&&report.passed>5);
 for(const k of ['red','hits','stuck','conflicts'])assert.equal(report[k],0,k);
 // Start with a standing queue. Several vehicles can use the same
 // green. When it turns red the tail must wait behind the line.
 const queue=await p.evaluate(()=>{
   const T=CITYLOOK.traffic;
   const ln=[...T.links.active.values()].find(q=>q.gateSignal?.key==='415:0');
   const signal=ln.gateSignal;
   for(const l of T.links.active.values())for(const list of Object.values(l.flow))list.length=0;
   for(const s of T.signals)s.railRed=false;
   TBOX.clear();railSweep.clear();
   const lane=freeLane(ln,1,T.G),mates=ln.flow[1];
   const cars=Array.from({length:7},(_,i)=>({ln,dir:1,lane,k:0,seed:i,mates,v:12,
     s:ln.len-10-i*7.2,go:0}));
   mates.push(...cars);T.cars=cars;
   const entries=[],departures=[];
   for(let j=-24;j<208;j++){
     state.t=signal.cycle-signal.offset+j/8;
     planStreetTraffic(T);
     for(const c of cars){
       if(c.clearing>0&&!c.admitted){
         c.admitted=true;entries.push([j/8,controllerPhase(signal)]);
       }
       const prev=c.ln;
       moveStreetCar(c,.125);
       if(c.ln.ringExit&&c.ln!==prev)departures.push(j/8);
     }
   }
   T.cars=[];
   return {entries,departures};
 });
 console.log(queue);
 assert(queue.entries.length>=5&&queue.entries.length<7&&queue.departures.length===queue.entries.length);
 for(const [,phase] of queue.entries)assert(phase===1||phase===2);
 // Give a real moving trip a perpendicular emergency approach 38 m
 // ahead. The cab must brake, remain still and then resume without a jump.
 const priority=await p.evaluate(()=>{
   const T=CITYLOOK.traffic,G=T.G;
   const loc=(lon,lat)=>{
     const q=maplibregl.MercatorCoordinate.fromLngLat({lng:lon,lat});
     return [(q.x-G.x)/G.m,(G.y-q.y)/G.m];
   };
   const result=[];
   for(const type of [0,3])for(const fleet of [0,1]){
     state.t=54145;
     let trip,pos;
     for(const q of state.data.trips){
       if(routeOf(q).type!==type)continue;
       const start=positionAt(q,state.t),end=start&&positionAt(q,state.t+9);
       if(end&&end.si===start.si&&end.dist-start.dist>55&&
          Math.abs(start.lon-12.3769)<.055&&Math.abs(start.lat-51.34435)<.04){
         trip=q;pos=start;break;
       }
     }
     if(!trip)throw Error('Missing moving trip '+type);
     const v={id:trip.id,type,trip,...pos},nose=LAYOUT[type].nose;
     backNow.delete(v.id);transitHolds.clear();
     const point=d=>{const p=pointOnTrip(v,nose+d);return loc(p.lon,p.lat)};
     const [x,y]=point(38),[a,b]=point(34),angle=Math.atan2(y-b,x-a)+Math.PI/2;
     const at=d=>[x+d*Math.cos(angle),y+d*Math.sin(angle),0];
     const ln={next:{1:[]},len:170,pts:[at(-80),at(90)]};
     const car={fleet,ln,s:42,lane:0,dir:1};
     T.cars=[car];state.vehicles=[v];
     T.priorityTime=state.t;
     let stopped=0,last=pos.dist,delay;
     for(let i=1;i<=140;i++){
       state.t=54145+i*.1;
       if(i===101)car.s=116;
       stepTransitPriority(T,loc);
       const now=positionNow(trip);
       if(now.dist<last-.001||now.dist>last+4)throw Error('transit position jump');
       if(i<=100&&Math.abs(now.dist-last)<.001)stopped++;
       last=now.dist;
       if(i===100)delay=state.t-transitTime(trip);
     }
     result.push({type,fleet,stopped,delay,resumed:state.t-transitTime(trip)<delay});
   }
   T.cars=[];state.vehicles=[];
   return result;
 });
 console.log(priority);
 for(const q of priority)assert(q.stopped>10&&q.resumed);
 assert.deepEqual(errors,[]);
 }finally{await b.close()}
})()
