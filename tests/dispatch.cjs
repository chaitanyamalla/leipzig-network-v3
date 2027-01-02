const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]});
 try{
 const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
 const errors=[];
 p.on("pageerror",e=>errors.push(e.message));
 p.on("console",m=>{if(/^(streets-3d|city-3d|tick |3d layer|THREE.WebGLProgram)/.test(m.text()))errors.push(m.text().slice(0,200))});
 await p.goto((process.env.URL||'http://127.0.0.1:4183/')+'?lang=en&view=ring');
 await p.waitForFunction(()=>replayReady&&Dispatch.loaded&&Dispatch.lanes?.size>100);
 const report=await p.evaluate(()=>{
   stopLive();state.playing=false;state.speed=1;state.t=36000;
   const all=Dispatch.units;
   let maxGap=0,legs=0,maxBase=0;
   for(const u of all){
     const t=-u.offset,[x,y]=Dispatch.location(u,t);
     maxBase=Math.max(maxBase,distM([x,y],[u.lon,u.lat]));
     for(let i=0;i<u.route.length;i++){
       const [,,lng,lat,,,shape]=Dispatch.lines[u.route[i]];
       const [,,a,b]=Dispatch.lines[u.route[(i+1)%u.route.length]];
       maxGap=Math.max(maxGap,Math.hypot((a-lng)*C_KX-shape.at(-2)/10,(b-lat)*C_KY-shape.at(-1)/10));
       legs++;
     }
   }
   return {counts:FLEET.map((_,k)=>all.filter(u=>u.k===k).length),sites:new Set(all.map(u=>u.osm)).size,ids:new Set(all.map(u=>u.id)).size,maxBase,maxGap,legs};
 });
 console.log(report);
 assert.deepEqual(report.counts,[12,6,8,16,16]);
 assert(report.ids===58&&report.sites===19&&report.maxBase<115&&report.maxGap<3.25);
 await p.locator('#tabs3 button').nth(2).click();
 const buttons=await p.evaluate(()=>['allFleet','cards3'].map(id=>{
   const el=document.getElementById(id),style=getComputedStyle(el);
   return [el.offsetWidth,el.offsetHeight,style.color,style.backgroundColor];
 }));
 assert.deepEqual(buttons[0],buttons[1]);
 await p.locator('#cards3').click();
 assert.equal(await p.locator('#body3 .station3').count(),14);
 await p.locator('#body3 .actions3 button').first().click();
 await p.locator('#allFleet').click();
 assert.equal(await p.locator('.fleetRow').count(),58);
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/directory.jpg',quality:94});
 await p.locator('.fleetRow').first().click();
 await p.waitForFunction(()=>fleetWatch?.unit.local&&!map.isMoving()&&fleetHits.some(h=>h.car.watchId===fleetWatch.id));
 const before=await p.evaluate(()=>{
   const u=fleetWatch.unit,pt=Dispatch.location(u);stopFleet();
   const target=pt[0]<12.38?CAMERAS.walkway:CAMERAS.leutzsch;
   map.jumpTo(target);return pt;
 });
 await p.waitForFunction(()=>!Dispatch.units[0].local);
 const off=await p.evaluate(()=>{
   const u=Dispatch.units[0];
   state.t+=180;repaint();
   return {id:u.id,point:Dispatch.location(u),near:Dispatch.units.filter(u=>u.local).length};
 });
 console.log('off camera',before,off);
 assert(off.near<30&&off.id==='RTW-01');
 await p.evaluate(()=>followUnit(Dispatch.units[0]));
 await p.waitForFunction(()=>fleetWatch?.unit.local&&!map.isMoving()&&fleetHits.some(h=>h.car.watchId===fleetWatch.id));
 await p.waitForTimeout(500);
 const result=await p.evaluate(({before,off})=>{
   const u=fleetWatch.unit,T=CITYLOOK.traffic,c=u.local,centre=fleetCentre(T.G,...streetCarPose(c));
   return {id:c.watchId,distance:distM(before,off.point),error:centre.distanceTo({lng:off.point[0],lat:off.point[1]})};
 },{before,off});
 console.log('reacquired',result,errors.slice(0,2));
 assert(result.id==='RTW-01'&&result.distance>100&&result.error<9);
 if(await p.locator("#fleetBar.brief").count())await p.click("#fleetFold");
 await p.locator('#fleetBase').click();
 await p.waitForFunction(()=>!map.isMoving()&&document.getElementById('fleetPin'));
 assert(await p.evaluate(()=>{const u=Dispatch.units[0];return map.getCenter().distanceTo({lng:u.lon,lat:u.lat})<2}));
 await p.locator('#fleetPin').click();
 await p.waitForFunction(()=>fleetWatch?.id==='RTW-01'&&!map.isMoving());
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})()
