const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{
 for(const width of [980,390]){
 const p=await browser.newPage({viewport:{width,height:760},isMobile:width===390,hasTouch:width===390});
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(/WebGL: INVALID|^water-3d|^3d layer|^streets-3d|^city-3d|THREE.WebGLProgram/.test(m.text())){if(!errors.length)console.log(m.text().slice(0,500));errors.push(m.text().slice(0,120))}});
 await p.goto((process.env.URL||'http://127.0.0.1:4183/')+'?view=elster&light=night',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>typeof state!=='undefined'&&state.data&&BRIDGES.O&&replayReady);
 for(const key of ['elster','ring']){
 await p.evaluate(k=>{map.jumpTo(CAMERAS[k])},key);
 await p.waitForTimeout(3300);
 const result=await p.evaluate(()=>[state.light,NIGHT.cars.length,NIGHT.transit.length,CITYLOOK.traffic.lamps.length,NIGHT.bridges.length,waterLayer.glints?.count,NIGHT.uniforms.uGlowFrame.value.w]);
 console.log(width,key,result);
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/night'+width+key+'.jpg',quality:92});
 assert(result[6]>0&&result[3]>0);
 if(key==='elster')assert(result[4]>0&&result[5]>result[4]);
 }
 if(width===980){
   for(const type of [0,3]){
     await p.evaluate(type=>{
       stopLive();state.playing=false;state.t=12*3600;renderVehicles(performance.now(),0);
       const pos=ONROAD.list.filter(q=>routeOf(q).type===type).map(q=>positionNow(q)).filter(Boolean)
         .sort((a,b)=>distM([a.lon,a.lat],[12.38,51.342])-distM([b.lon,b.lat],[12.38,51.342]))[0];
       map.jumpTo({center:[pos.lon,pos.lat],zoom:19.1,pitch:55,bearing:pos.bearing||0});
       lastVehRender=0;repaint();
     },type);
     await p.waitForTimeout(2800);
     const beams=await p.evaluate(()=>NIGHT.transit.length);
     console.log('mode',type,'beams',beams);
     assert(beams>0);
     if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/beam'+type+'.jpg',quality:92});
   }
 }
 if(width===390){
 await p.evaluate(()=>{stopLive();state.playing=false;state.t=42117;saveReplay()});
 await p.reload({waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>typeof state!=='undefined'&&state.data&&replayReady);
 const r=await p.evaluate(()=>[state.light,state.playing,state.t,distM(map.getCenter().toArray(),CAMERAS.ring.center)]);
 console.log('restored',r);
 assert(r[0]==='night'&&!r[1]&&r[2]===42117&&r[3]<2);
 }
 assert.deepEqual(errors.slice(0,3),[]);
 await p.close();
 }
 }finally{await browser.close()}
})()
