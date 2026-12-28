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
 await p.waitForFunction(()=>ARCH.places.length>100);
 const report=await p.evaluate(()=>{
   stopLive();state.playing=false;
   let count=0;
   for(const u of Dispatch.units){
     if(u.k===0&&(!u.hospital||u.jobs.length!==3))throw Error(u.id);
     for(const [i,d] of u.jobs){
       const start=u.times[i]+(u.times[i+1]-u.times[i]-d)/2-u.offset;
       const a=Dispatch.sample(u,start+1),b=Dispatch.sample(u,start+d-1),c=Dispatch.sample(u,start+d+.1);
       if(a.f!==.5||b.f!==.5||c.f<=.5||!a.left||c.left)throw Error(u.id);
       count++;
     }
   }
   // Drive the local clock through arrival, a stationary interval and departure.
   for(const u of Dispatch.units){
     for(const [i,d] of u.jobs){
       const offset=u.offset;
       const c={unit:u,leg:i,ln:{len:60},dir:1,s:30,go:1};
       Dispatch.record(c,120);
       for(const now of [120.1,120+d-.1]){
         Dispatch.service(c,now);Dispatch.record(c,now);
         if(!c.parked||urgentCar(c))throw Error("Dwell "+u.id);
       }
       Dispatch.service(c,120+d+.1);
       if(c.parked||c.stopGap!==Infinity)throw Error("Departure "+u.id);
       u.offset=offset;
     }
   }
   const u=Dispatch.units[0],[i,d]=u.jobs[0];
   state.t=36000;
   u.offset=(u.times[i]+u.times[i+1]-d)/2-Dispatch.clock()%u.period+2;
   return [count,Dispatch.status(u)];
 });
 console.log(report);
 assert(report[1].includes("Picking up"));
 await p.locator('#tabs3 button').nth(2).click();
 assert(await p.locator('.atlasPlace').count()>5);
 if(process.env.SHOTS)await p.screenshot({path:'/tmp/explore.jpg'});
 await p.fill('#atlasQ','Peterskirche');
 assert((await p.locator('.atlasPlace').first().textContent()).includes('Peterskirche'));
 await p.click('#searchBtn');
 for(const [q,expected] of [['ramp','Tram ramp'],['Karl-Heine-Kanal','Karl-Heine-Kanal'],['Zeppelinbrücke','Zeppelinbrücke'],['Augustusplatz 9a','Augustusplatz 9a']]){
   await p.fill('#searchInput',q);
   await p.waitForFunction(v=>document.querySelector('#searchList .t1')?.textContent.includes(v),expected,{timeout:6000});
 }
 await p.keyboard.press('Enter');
 await p.waitForFunction(()=>!map.isMoving());
 const point=await p.evaluate(()=>map.getCenter().toArray());
 console.log(point,errors);
 const xy=require('../public/search/1.json').Augustusplatz['9a'];
 assert(Math.hypot(point[0]-xy[0],point[1]-xy[1])<.00002);
 await p.evaluate(()=>followUnit(Dispatch.units[0]));
 await p.waitForFunction(()=>!map.isMoving()&&fleetWatch.unit.local?.parked);
 if(process.env.SHOTS)await p.screenshot({path:'/tmp/mission.jpg'});
 await p.evaluate(()=>{state.t+=66;repaint()});
 await p.waitForFunction(()=>document.querySelector('#fleetTask').textContent.includes("Transporting"));
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})()
