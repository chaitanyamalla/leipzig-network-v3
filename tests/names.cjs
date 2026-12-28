const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{
 const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];
 p.on("pageerror",e=>errors.push(e.message));
 await p.goto((process.env.URL||'http://127.0.0.1:4187/')+'?lang=en&view=ring');
 await p.waitForFunction(()=>replayReady&&document.querySelector('#streetNames strong')?.textContent);
 console.log(await p.locator('#streetNames').innerText());
 assert.match(await p.locator('#streetNames strong').innerText(),/Georgiring/);
 for(const light of ['day','night']){
   await p.evaluate(light=>{state.light=light;atmDirty=true;repaint()},light);
   await p.waitForTimeout(700);
   assert.ok(await p.locator('#streetNames span:visible').count()<=2);
   assert.ok(await p.locator('#streetNames strong').evaluate(el=>el.offsetHeight<=19));
   if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/names'+light+'.jpg'});
 }
 await p.click('#layersBtn');await p.uncheck('#optStreetNames');
 assert.ok(await p.locator('#streetNames').isHidden());
 await p.check('#optStreetNames');
 assert.ok(await p.locator('#streetNames').isVisible());
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})()
