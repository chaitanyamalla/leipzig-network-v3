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
 await p.evaluate(()=>{stopLive();state.playing=false;state.t=41000;state.light="day";atmDirty=true;repaint()});
 for(const k of [1,2,0,3,4]){
   await p.evaluate(k=>followUnit(Dispatch.units.find(u=>u.k===k)),k);
   await p.waitForFunction(()=>fleetWatch&&!map.isMoving());
   await p.click("#watchJob");
   await p.waitForFunction(()=>fleetWatch?.unit.local?.crew&&!map.isMoving(),null,{timeout:20000});
   await p.evaluate(k=>{
     state.playing=false;const u=fleetWatch.unit;
     const [i,d]=u.jobs[0];
     state.t=41000;u.offset=(u.times[i]+u.times[i+1]-d)/2-Dispatch.clock()%u.period+d*[.41,.295,.533,.43,.225][k];
     Dispatch.lastSync=-Infinity;repaint();
   },k);
   await p.waitForFunction(()=>fleetWatch?.unit.local?.crew&&!map.isMoving(),null,{timeout:16000}).catch(async e=>{
     console.log("missing",k,errors,await p.evaluate(()=>[fleetWatch.mode,Dispatch.status(fleetWatch.unit),map.getCenter(),fleetWatch.unit.local?.parked,cityStreetsLayer.crews?.count]));throw e});
   await p.waitForTimeout(1000);
   const report=await p.evaluate(()=>{
     const layer=cityStreetsLayer.crews;
     return [layer.count,layer.batches.map(m=>m.count),layer.batches.every(m=>m.instanceMatrix.array.every(Number.isFinite)),fleetWatch.mode,map.getZoom(),map.getBearing(),map.getPitch()];
   });
   console.log(k,report,errors.slice(0,2));
   assert(report[0]>=1&&report[0]<=2&&report[1][1]>9&&report[2]&&report[3]===4);
   if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/crew'+k+'.jpg',quality:94});
   await p.evaluate(()=>{
     const m=cityStreetsLayer.crews.batches[1];
     window.lastPose=Array.from(m.instanceMatrix.array.slice(0,m.count*16));
     state.t+=1.35;repaint();
   });
   await p.waitForFunction(()=>lastPose.some((x,i)=>Math.abs(cityStreetsLayer.crews.batches[1].instanceMatrix.array[i]-x)>.003));
   await p.click('#fleetStop');
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})()
