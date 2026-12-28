const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]});
 try{
 const p=await browser.newPage({viewport:{width:1140,height:770}});
 const errors=[];
 p.on("pageerror",e=>errors.push(e.message));
 p.on("console",m=>{if(/^(streets-3d|city-3d|tick |3d layer|THREE.WebGLProgram)/.test(m.text()))errors.push(m.text().slice(0,200))});
 await p.goto((process.env.URL||'http://127.0.0.1:4183/')+'?lang=de&view=ring');
 await p.waitForFunction(()=>replayReady&&CITYLOOK.traffic.cars.length>100&&cityStreetsLayer.fleet);
 await p.waitForTimeout(1700);
 await p.evaluate(()=>{stopLive();state.playing=false;spotFleet(0)});
 await p.waitForFunction(()=>fleetWatch?.unit.local&&!map.isMoving()&&cityStreetsLayer.fleet[0].mesh.count>0);await p.waitForTimeout(550);
 await p.locator('#fleetStop').click();
 await p.mouse.click(570,370);
 await p.waitForFunction(()=>fleetWatch?.k===0);
 await p.waitForTimeout(800);
 await p.mouse.wheel(0,400);
 await p.waitForFunction(()=>map.getZoom()<20);
 await p.evaluate(()=>{
   window.testWatch=fleetWatch.id;
   const T=CITYLOOK.traffic;
   refreshTraffic(T.G);
   state.playing=true;
 });
 await p.waitForTimeout(11400);
 const r=await p.evaluate(()=>{
   const T=CITYLOOK.traffic,c=T.cars.find(c=>c.watchId===window.testWatch);
   return [fleetWatch?.id===window.testWatch,c?.fleet,map.getZoom(),FZ.on,c&&map.getCenter().distanceTo(fleetCentre(T.G,...streetCarPose(c)))];
 });
 console.log('desktop follow',r,errors.slice(0,3));
 assert(r[0]&&r[1]===0&&r[2]<20&&r[3]&&r[4]<6);
 await p.keyboard.press('Escape');
 assert(await p.evaluate(()=>!fleetWatch&&!FZ.on&&map.dragPan.isEnabled()));
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})()
