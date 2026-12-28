const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2});
 page.on('pageerror',e=>console.log(e.message));
 page.on('console',m=>{if(/3d layer|^water-3d|^tick |^city-3d/.test(m.text()))console.log(m.text().slice(0,120))});
 await page.goto((process.env.URL||'http://127.0.0.1:4186/')+'?view=canal',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>replayReady&&BRIDGES.O);
 const result=await page.evaluate(()=>{
   window.testMarker=1;
   let hidden=false;
   Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
   for(let i=0;i<5;i++){
     hidden=true;document.dispatchEvent(new Event('visibilitychange'));
     if(frameId!==null)return false;
     hidden=false;document.dispatchEvent(new Event('visibilitychange'));
     const id=frameId;queueFrame();if(!id||id!==frameId)return false;
   }
   delete document.hidden;
   return true;
 });
 assert(result);
 await page.evaluate(()=>{
   const ext=map.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context');
   ext.loseContext();setTimeout(()=>ext.restoreContext(),1200);
 });
 await page.waitForTimeout(4500);
 console.log(await page.evaluate(()=>[window.testMarker,graphicsLost,frameId,map.getZoom(),map.getLayer('vehicles-3d')?.id]));
 assert(await page.evaluate(()=>window.testMarker&&!graphicsLost&&frameId&&map.getLayer('vehicles-3d')?.id));
 }finally{await browser.close()}
})()
