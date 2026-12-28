const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]});
 try{
 const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
 const errors=[];
 p.on("pageerror",e=>errors.push(e.message));
 p.on("console",m=>{if(/^(streets-3d|city-3d|tick |3d layer|THREE.WebGLProgram|WebGL: INVALID)/.test(m.text()))errors.push(m.text().slice(0,200))});
 await p.goto((process.env.URL||'http://127.0.0.1:4183/')+'?lang=en&view=ring',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>replayReady&&CITYLOOK.traffic.cars.length>90&&cityStreetsLayer.fleet);
 await p.waitForTimeout(1700);
 console.log('fleet',await p.evaluate(()=>FLEET.map((_,k)=>CITYLOOK.traffic.cars.filter(c=>c.fleet===k).length)),errors.slice(0,2));
 await p.evaluate(()=>{stopLive();state.playing=false;state.light="day";atmDirty=true;repaint()});
 for(let k=0;k<5;k++){
   await p.locator('#tabs3 button').nth(2).click();
   await p.locator("#allFleet").click();
   await p.locator('#fleetFinder button').nth(k).click();
   await p.waitForFunction(k=>fleetWatch?.k===k&&fleetWatch.unit.local&&!map.isMoving()&&cityStreetsLayer.fleet[k].mesh.count>0,k,{timeout:15000}).catch(async e=>{
     console.log(await p.evaluate(()=>{const u=fleetWatch?.unit;return [u?.id,u?.local?.pending,u&&Dispatch.location(u),map.getCenter(),u&&Dispatch.lines[u.route[Dispatch.sample(u).i]][0],Dispatch.lanes.size]}),errors.slice(0,3));throw e});await p.waitForTimeout(600);
   const report=await p.evaluate(k=>[map.getZoom(),cityStreetsLayer.fleet[k].mesh.count,CITYLOOK.traffic.cars.filter(c=>c.fleet===k).length],k);
   console.log(k,report,errors.slice(0,2));
   if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/fleet'+k+'.jpg',quality:94});
   assert(report[1]>0);
   await p.locator('#fleetStop').click();
   await p.touchscreen.tap(195,410);
   assert.equal(await p.evaluate(()=>fleetWatch?.k),k);
   await p.waitForTimeout(600);
 }
 await p.evaluate(()=>{state.playing=true;state.light="night";atmDirty=true;repaint()});
 await p.waitForFunction(()=>cityStreetsLayer.fleet.some(f=>f.lamps.visible));
 await p.waitForTimeout(1000);
 assert(await p.evaluate(()=>fleetWatch?.k===4));
 if(await p.locator("#fleetBar.brief").count())await p.click("#fleetFold");
 await p.locator('#fleetBar nav button').nth(1).click();
 await p.waitForTimeout(700);
 const oldZoom=await p.evaluate(()=>map.getZoom());
 await p.locator('.maplibregl-ctrl-zoom-out').click();
 await p.waitForFunction(z=>map.getZoom()<z-.4,oldZoom);
 const beforePinch=await p.evaluate(()=>{
   const box=map.getCanvasContainer();
   function pointer(type,id,x){box.dispatchEvent(new PointerEvent(type,{pointerType:"touch",pointerId:id,clientX:x,clientY:440,bubbles:true}))}
   const z=map.getZoom();
   pointer("pointerdown",31,150);pointer("pointerdown",32,240);
   pointer("pointermove",31,110);pointer("pointermove",32,280);
   pointer("pointerup",31,110);pointer("pointerup",32,280);
   return z;
 });
 await p.waitForFunction(z=>fleetWatch&&map.getZoom()>z+.4,beforePinch);
 await p.locator('#fleetBar nav button').nth(2).click();
 await p.waitForTimeout(650);
 await p.mouse.move(160,400);await p.mouse.down();await p.mouse.move(240,450,{steps:5});await p.mouse.up();
 assert(await p.evaluate(()=>fleetWatch?.mode===0));
 await p.locator('#fleetBar nav button').nth(3).click();
 await p.waitForTimeout(650);
 assert(await p.evaluate(()=>fleetWatch?.mode===3&&map.getPitch()<1));
 await p.locator('#fleetStop').click();
 assert(await p.evaluate(()=>fleetWatch===null));
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})()
