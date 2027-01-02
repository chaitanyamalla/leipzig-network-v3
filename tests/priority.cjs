const assert=require("node:assert/strict"),{chromium}=require("playwright");
(async()=>{
 const browser=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]});
 try{
 const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];
 p.on("pageerror",e=>errors.push(e.message));
 p.on("console",m=>{if(/^(streets-3d|city-3d|tick |3d layer|THREE.WebGLProgram)/.test(m.text()))errors.push(m.text().slice(0,200))});
 await p.goto((process.env.URL||'http://127.0.0.1:4183/')+'?view='+(process.env.VIEW||'ring'));
 await p.waitForFunction(()=>CITYLOOK.traffic.cars.length>12&&BRIDGES.O);
 await p.waitForTimeout(2000);
 const report=await p.evaluate(()=>{
   const T=CITYLOOK.traffic;
   function step(dt){
     planStreetTraffic(T);
     for(const c of T.cars)moveStreetCar(c,dt);
   }
   const jams=[];let passes=0,longest=0,bumps=0,stuck=0,active=0,passed=0,yields=0;
   const urgent=Dispatch.units.filter(u=>u.k<2),metrics=urgent.map(u=>[u.id,0,0]);
   // Advance road traffic without freezing a timetable vehicle in its path.
   TBOX.clear();railSweep.clear();
   for(const s of T.signals)s.railRed=s.railBlocked=false;
   const start=performance.now();
   let frozen=0;
   for(let j=0;j<1200;j++){
     state.t+=.1;Dispatch.sync(T);step(.1);
     for(const c of T.cars)if(c.unit&&!c.pending&&!c.retired)Dispatch.record(c,Dispatch.clock());
     urgent.forEach((u,i)=>{const c=u.local;if(c&&!c.pending&&urgentCar(c)){metrics[i][1]+=c.go*c.v*.1;if(c.go<.02)metrics[i][2]++;c.slow=c.go*c.v<1?(c.slow||0)+1:0;frozen=Math.max(frozen,c.slow)}else if(c)c.slow=0});
     for(const c of T.cars){
       if(c.pending)continue;
       if(j===1199)active++;
       if(c.yielding&&Math.abs(c.shift)>.3)yields++;
       if(c.clearing>0&&c.go<.01){
         if(c.still===20&&jams.length<4){
           const b=c.box;
           jams.push([j,c.clearing.toFixed(2),c.ln.cls,Math.round(c.s),Math.round(c.ln.len),
             Math.hypot(b.x-c.crossing.x,b.y-c.crossing.y).toFixed(2),
             [4,7,10].map(d=>boxHit(b.x+b.u*d,b.y+b.v*d,1.2,1.1,true)),
             T.cars.filter(m=>m!==c&&!m.pending&&Math.hypot(m.box.x-b.x,m.box.y-b.y)<9).map(m=>[Math.round(m.box.x-b.x),Math.round(m.box.y-b.y),m.go.toFixed(1),m.gate,Math.round(m.clearing)])]);
         }
         stuck++;c.still=(c.still||0)+1;longest=Math.max(longest,c.still);
       }else c.still=0;
       if(c.clearing>0&&c.go>.2)passed++;
     }
     if(j%5===0){
       const visible=T.cars.filter(c=>!c.pending);
       for(let i=0;i<visible.length;i++)for(let m=0;m<i;m++)if(footprintsMeet(visible[i].box,visible[m].box)){
         if(rescuePass(visible[i],visible[m]))passes++;else bumps++;
       }
     }
   }
   const ms=(performance.now()-start)/1200;
   TBOX.clear();T.signals=[];T.signalGrid=new Map();
   const lane=(x,y,a,b)=>({pts:[[x,y,0],[a,b,0]],len:Math.hypot(a-x,b-y),hw:4,cls:"primary",flow:{1:[]},junction:{1:true}});
   const west=lane(-100,0,0,0),east=lane(0,0,160,0),south=lane(0,-100,0,0),north=lane(0,0,0,160);
   function car(ln,s,fleet){
     const c={ln,dir:1,s,lane:1.6,v:10,k:0,seed:s,fleet,extra:fleet==null?0:FLEET[fleet].half-2.2,mates:ln.flow[1]};
     c.mates.push(c);return c;
   }
   T.links={next(ln){const out=ln===west?east:ln===south?north:null;return out&&{ln:out,dir:1,lane:1.6,dot:1}},
     choices(ln){return this.next(ln)?[this.next(ln)]:[]}};
   // A minor road with green wins over the primary road. Change the
   // light immediately after commitment. The first driver must clear.
   const saved=state.t;
   south.cls="minor";
   const redCar=car(west,75),greenCar=car(south,75);
   T.cars=[redCar,greenCar];
   trafficSignals([{extra:{signals:[
     {cx:-14,cy:0,ux:1,uy:0,width:8,offset:36,controller:1},
     {cx:0,cy:-14,ux:0,uy:1,width:8,offset:0,controller:1}]}}],T);
   state.t=0;
   for(let j=0;j<20;j++)step(.1);
   const stayed=redCar.ln===west&&redCar.s<=83&&greenCar.clearing>0;
   state.t=36;
   for(let j=0;j<50;j++){
     step(.1);
     if(greenCar.clearing>0&&greenCar.go<=.01)throw Error('stopped on phase change');
     if(footprintsMeet(redCar.box,greenCar.box))throw Error('crossing collision');
   }
   if(!stayed||greenCar.ln!==north||redCar.ln!==east)throw Error('signal order');
   state.t=saved;
   trafficSignals([],T);south.cls='primary';
   for(const ln of [west,south,east,north])ln.flow[1]=[];
   const a=car(west,75),b=car(south,75),block=car(east,5);
   T.cars=[a,b,block];block.go=0;
   for(let i=0;i<40;i++){planStreetTraffic(T);moveStreetCar(a,.1);moveStreetCar(b,.1)}
   const blocked=a.ln===west&&a.s<93&&b.ln===north;
   east.flow[1].length=0;
   T.cars=[a,b];
   for(let i=0;i<50;i++)step(.1);
   const released=a.ln===east;
   // A blocked exit beyond two consecutive tram islands. Neither island
   // has room to store a queue. The side street must be able to clear.
   const links=T.links;
   const approach=lane(-100,0,0,0),island=lane(0,0,12,0),split=lane(12,0,19,0),out=lane(19,0,200,0);
   const side=lane(19,-100,19,0),crossRoad=lane(19,0,19,200);
   const opposite=lane(100,50,0,50),reverse=lane(0,50,-100,50);
   const forward=lane(-100,50,0,50),straight=lane(0,50,100,50);
   const routes=new Map([[approach,island],[island,split],[split,out],[side,crossRoad],[opposite,reverse],[forward,straight]]);
   T.links={next(ln){return routes.has(ln)?{ln:routes.get(ln),dir:1,lane:1.6,dot:1}:null},
     choices(ln){return this.next(ln)?[this.next(ln)]:[]}};
   const van=car(approach,78,3),tailCar=car(out,6),sideLead=car(side,79);
   tailCar.go=0;
   T.cars=[van,tailCar,sideLead];
   for(let j=0;j<50;j++){planStreetTraffic(T);moveStreetCar(van,.1);moveStreetCar(sideLead,.1)}
   const waited=van.ln===approach&&van.s<93&&sideLead.ln===crossRoad;
   out.flow[1]=[];T.cars=[van];
   let reserved=false,stoppedInside=false;
   for(let j=0;j<95;j++){
     step(.1);
     if(van.crossing?.chain?.length===2)reserved=true;
     if((van.ln===island||van.ln===split)&&van.go===0)stoppedInside=true;
   }
   const linked=waited&&reserved&&!stoppedInside&&van.ln===out;
   const pair=[car(opposite,92),car(forward,92)];
   T.cars=pair;planStreetTraffic(T);
   const parallel=pair.every(c=>c.clearing>0);
   T.links=links;
   // Two overlapping turn reservations on a streamed, unsignalled junction.
   for(const ln of [west,south,east,north])ln.flow[1]=[];
   // An oblique side street merges into the through road.
   south.pts=[[60,-80,0],[0,0,0]];north.pts=[[0,0,0],[-180,240,0]];
   east.pts[1][0]=300;east.len=north.len=300;
   const lead=car(west,99),sideCar=car(south,94.5);
   const lineup=[car(west,90),car(west,82),car(west,74),car(west,66)];
   T.cars=[lead,sideCar,...lineup];
   for(const c of [lead,sideCar]){
     c.go=0;c.clearing=12;c.crossing={x:0,y:0,z:0,radius:5};
   }
   let backed=false;
   for(let j=0;j<275;j++){
     step(.1);
     if(T.cars.some(c=>c.back>0))backed=true;
     for(let i=0;i<T.cars.length;i++)for(let m=0;m<i;m++)
       if(footprintsMeet(T.cars[i].box,T.cars[m].box))bumps++;
   }
   const drained=lead.ln===east&&sideCar.ln===north&&lineup.every(c=>c.ln===east);
   const positions=T.cars.map(c=>[c.s,c.go,c.clearing,c.blockedTime]);
   const rescue=[];
   for(const kind of [0,1]){
     east.flow[1].length=0;west.flow[1].length=0;
     const e=car(west,40,kind),m=car(west,69),n=car(west,78);
     T.cars=[e,m,n];m.go=n.go=0;
     state.t=42;
     trafficSignals([{extra:{signals:[{cx:-19,cy:0,ux:1,uy:0,width:8,offset:0,angle:0}]}}],T);
     let min=100,side=0;
     for(let i=0;i<60;i++){
       step(.1);min=Math.min(min,e.v*e.go);side=Math.max(side,m.shift);
       if(footprintsMeet(e.box,m.box)||footprintsMeet(e.box,n.box))bumps++;
     }
     rescue.push({kind,min,side,passed:e.ln===east,stopped:n.ln===west});
   }
   // A controlled road section with embedded parallel tram rails.
   const g=T.G,[X,Y]=localKX(g,0,0),I=Math.floor(X/300),J=Math.floor(Y/300);
   CITYLOOK.s.seg=new Map();
   STREETS.polys=new Map();
   for(let i=I-1;i<=I+1;i++)for(let j=J-1;j<=J+1;j++)
     STREETS.polys.set(i+","+j,{r:[["a",[[[0,0,6000,0,0,6000,-6000,0]]]]]});
   const rail={kind:"tram",w:2.5,ln:[[(X-90)/C_KX,(Y+1)/C_KY],[(X+90)/C_KX,(Y+1)/C_KY]]};
   segAdd(CITYLOOK.s,rail);
   const main=lane(-100,0,100,0);
   main.r={done:true};main.hw=3.1;
   const engine=car(main,100,1),queue=car(main,121);
   T.cars=[engine,queue];T.signals=[];T.signalGrid=new Map();
   planStreetTraffic(T);
   const bypass=engine.onTramLane;
   for(let i=0;i<15;i++)step(.1);
   const moved=engine.shift< -2;
   rail.kind="rail";
   const avoidsRail=tramPass(T,engine)===null;
   rail.kind="tram";
   TBOX.set(obstacleKey(20,1),[[20,1,1,0,8,1.4]]);
   const avoidsTram=tramPass(T,engine)===null;
   TBOX.clear();STREETS.polys.clear();
   const avoidsMedian=tramPass(T,engine)===null;
   main.flow[1].length=0;main.hw=2.8;
   const ambulance=car(main,60,0),jam=car(main,68);
   jam.go=0;T.cars=[ambulance,jam];
   let fallback=false;
   for(let i=0;i<70;i++){
     planStreetTraffic(T);moveStreetCar(ambulance,.1);
     if(rescuePass(ambulance,jam))fallback=true;
   }
   const escaped=fallback&&ambulance.s>jam.s+8&&!ambulance.escape;
   // Jam starts beyond the receiving stop line, out of immediate bumper range.
   west.flow[1]=[];east.flow[1]=[];
   const fire=car(west,72,1),tail=car(east,9),head=car(east,16);
   tail.go=head.go=0;T.cars=[fire,tail,head];
   for(let j=0;j<110;j++){planStreetTraffic(T);moveStreetCar(fire,.1)}
   const cleared=fire.ln===east&&fire.s>24;
   // A stationary tram prevents passage, but must not hold signal priority.
   west.flow[1]=[];east.flow[1]=[];
   const waiting=car(west,68,0);
   waiting.go=0;T.cars=[waiting];
   const cross={cx:-6,cy:-14,ux:0,uy:1,width:8,angle:Math.PI/2,offset:0};
   trafficSignals([{extra:{signals:[cross,{cx:-20,cy:0,ux:1,uy:0,width:8,angle:0,offset:36}]}}],T);
   TBOX.set(obstacleKey(-26,-1.6),[[-26,-1.6,1,0,3,1.3]]);
   for(let j=0;j<35;j++)step(.1);
   const unlock=cross.rescuePhase===undefined&&waiting.s===68;
   TBOX.clear();
   for(let j=0;j<30;j++)step(.1);
   const resumed=waiting.s>75;
   return {linked,parallel,backed,drained,positions,unlock,resumed,frozen,cleared,jams:JSON.stringify(jams),escaped,passes,bypass,moved,avoidsRail,avoidsTram,avoidsMedian,active,longest,bumps,passed,stuck,yields,metrics,ms,blocked,released,rescue};
 });
 console.log(report,errors.slice(0,2));
 assert.deepEqual(errors,[]);
 assert(report.linked&&report.parallel&&report.backed&&report.drained&&report.unlock&&report.resumed&&report.frozen<30&&report.cleared&&report.escaped&&report.bypass&&report.moved&&report.avoidsRail&&report.avoidsTram&&report.avoidsMedian);
 assert(report.bumps===0&&report.blocked&&report.released&&report.active>10&&report.passed>0);
 assert(report.rescue.every(r=>r.min>0&&r.side>.4&&r.passed&&r.stopped));
 }finally{await browser.close()}
})()
