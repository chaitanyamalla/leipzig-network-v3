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
 p.on('console',m=>{if(/landmark arena|WebGL: INVALID|^tick/.test(m.text()))errors.push(m.text().slice(0,120))});
 const shot=async n=>{await p.waitForTimeout(380);if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/roam'+n+'.jpg',quality:94})};
 const tab=i=>p.locator('#tabs3 button').nth(i).click({timeout:4000});
 await p.evaluate(()=>{stopLive();state.t=43200;state.light="day";atmDirty=true;repaint()});
 for(let i=0;i<4;i++){await tab(i);await shot(i);assert.ok(await p.locator("#networkPanel").evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.offsetHeight<=innerHeight*.5+1))}
 await p.click('#networkPanel .size3');
 assert.ok(await p.locator('#networkPanel').evaluate(el=>el.offsetHeight>innerHeight*.5));
 await tab(2);
 await p.locator('.startPace button').nth(1).click({timeout:3000});
 await p.waitForFunction(()=>EX.on&&EX.run);
 await p.click('#exGo',{timeout:3000});await p.waitForFunction(()=>EX.speed===7.2&&EX.auto,null,{timeout:3500});await shot('run');
 console.log('run',await p.evaluate(()=>[EX.speed,EX.auto,EX.run,EX.mode]),errors);
 await p.click('#exWalk');await p.waitForFunction(()=>EX.speed===2.8&&EX.auto,null,{timeout:3500});await shot('walk');
 await p.click('#exGo');assert.equal(await p.evaluate(()=>EX.speed===0&&!EX.auto),true);
 await p.click('#exMore');await p.click('#exEye');await shot('eye');
 assert.ok(await p.evaluate(()=>EX.eyes&&Number.isFinite(POV.z)));
 await p.click('#exMore');await p.click('#exEye');
 await p.click('#exSwap');await p.click('#exMore');await shot('tools');
 assert.ok(await p.evaluate(()=>EX.mode==='car'&&!EX.eyes));
 await p.click('#exEye');await shot('driver');await p.click('#exMore');
 await p.click('#exStyle');await shot('garage');
 await p.click('#exExit');await tab(2);await p.click('#kickoff');
 await p.waitForFunction(()=>LANDS.meshes.get('arena')?.game?.group.visible&&!map.isMoving(),null,{timeout:10000}).catch(async e=>{console.log('missing',errors,await p.evaluate(()=>[map.getZoom(),map.getCenter(),LANDS.ready]));throw e});
 await p.waitForTimeout(1500);await shot('arena');
 const mark=()=>p.evaluate(()=>LANDS.meshes.get('arena').game.marker.position.toArray());
 const initial=await mark();
 await p.waitForFunction(pos=>LANDS.meshes.get('arena').game.marker.position.distanceTo(new THREE.Vector3(...pos))>.1,initial);
 assert.deepEqual(await p.evaluate(()=>{const g=LANDS.meshes.get("arena").game;return [g.body.count,g.round.count]}),[264,68]);
 console.log("ball",await p.evaluate(()=>{
   const M=LANDS.meshes.get('arena'),v=M.game.marker.getWorldPosition(new THREE.Vector3());
   return [state.t,map.getCenter(),v.toArray(),v.applyMatrix4(cityBuildingsLayer.camera.projectionMatrix).toArray()];
 }));
 await p.click("#matchStrip .view");await p.waitForTimeout(900);await shot("bowl");
 console.log('stadium',await p.evaluate(()=>[map.getZoom(),map.getBearing(),LANDS.meshes.get('arena').game.body.count]),errors);
 await p.click('#matchStrip .exit');
 await p.evaluate(()=>spotFleet(4));
 await p.waitForFunction(()=>fleetWatch?.unit.local&&!map.isMoving());
 await shot('fleet');assert.ok(await p.locator('#fleetBar').evaluate(el=>el.offsetHeight<=84));await p.click('#fleetFold');await shot('camera');
 await p.click('#fleetStop');
 await p.evaluate(()=>{const trip=state.data.trips.find(t=>positionNow(t));select(trip);$("followBtn").click()});
 await shot('transit');await p.click('#cardClose');
 await p.setViewportSize({width:320,height:667});
 await p.click("#langBtn");await tab(3);await shot("small");
 await p.locator(".tripTicket").first().click();await p.waitForTimeout(1000);await shot("cab");
 assert.ok(await p.evaluate(()=>{
   const r=$("speed").getBoundingClientRect();
   return r.right<=innerWidth&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===$("speed");
 }));
 await p.click("#exLabel button");await shot("ride");await p.click("#exExit");
 await p.setViewportSize({width:844,height:390});
 await tab(2);await shot('wide');await p.locator('.startPace button').first().click();await shot('wideWalk');
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})()
