const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{
 const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true});
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(/^(streets-3d|city-3d|tick |3d layer|THREE.WebGLProgram)/.test(m.text()))errors.push(m.text().slice(0,150))});
 await p.goto((process.env.URL||'http://127.0.0.1:4183/')+'?lang=en',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>replayReady&&CITYLOOK.traffic.cars.length>0&&map.isStyleLoaded());
 await p.waitForTimeout(1700);
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/tourphone.jpg',quality:94});
 for(let i=0;i<4;i++){
   assert.equal(await p.locator('#tabTour small').textContent(),(i+1)+' / 4');
   assert(await p.locator('#tabs3 button').nth(i).evaluate(b=>b.classList.contains('tourFocus')));
   await p.locator('#tabTour button').last().click();
 }
 assert(await p.locator('#tabTour').isHidden());
 const result=await p.evaluate(()=>{
   const ratio=map.getPixelRatio(),cap=screenRatio(),pixels=map.getCanvas().width*map.getCanvas().height;
   const light=state.light;
   stopLive();state.playing=false;
   state.t=0;updateAtmosphere();const night=atm.night;
   state.t=43200;updateAtmosphere();
   const day=atm.day;
   const s=CITYLOOK.traffic.signals[0],phase=[];
   for(const t of [0,s.slot-7,s.slot-3,s.cycle-1]){
     state.t=s.cycle*2+t-s.offset;
     phase.push(signalLimit(s.cx-12*s.ux,s.cy-12*s.uy,s.ux,s.uy,2));
   }
   state.t=43200;
   return {ratio,cap,pixels,light,night,day,phase,overflow:document.body.scrollWidth>innerWidth};
 });
 console.log(result,errors.slice(0,2));
 assert(result.ratio>1&&result.pixels<=1050000&&!result.overflow);
 assert(result.light==='auto'&&result.night>.95&&result.day>.95);
 assert(result.phase[0]===Infinity&&result.phase.slice(1).every(d=>d<10));
 await p.reload({waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>replayReady);
 assert(await p.locator('#tabTour').isHidden());
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})()
