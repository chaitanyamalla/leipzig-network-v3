const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=process.env.URL||'http://127.0.0.1:4183/';
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
 try{
  for(const width of [1360,390]){
   const page=await browser.newPage({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('console',m=>{if(/city-3d|^streets-3d|WebGL: INVALID|^vehicles-3d|^3d layer|THREE.WebGLProgram|^landmark |^water-3d|^Monument terrain/.test(m.text())){if(!errors.length)console.log(m.text().slice(0,400));errors.push(m.text().slice(0,120))}});
   await page.goto(url+'?view=canal&lang=en',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>state.data&&BRIDGES.O&&WATER.data&&WATER.life&&SURVEY.stats.loaded>2);
   for(const name of width>500?['canal','elster','viaduct','bogen','zeppelin']:['canal','elster']){
     if(name!=="canal"){
       await page.locator('#tabs3 button').nth(2).click();
       const key=await page.evaluate(n=>document.querySelector('#camera option[value="'+n+'"]').textContent,name);
       await page.locator('.places3').getByRole('button',{name:key,exact:true}).first().click();
       await page.waitForFunction(()=>!map.isMoving());
       assert.equal(new URL(page.url()).searchParams.get('view'),name);
     }
     await page.waitForTimeout(2100);
     if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+name+width+'.jpg',quality:94,timeout:60000});
     const data=await page.evaluate(()=>{
       const {lng,lat}=map.getCenter();
       return {depth:channelDepth(lng,lat),count:BRIDGES.shade?.length,triangles:waterLayer.surf.geometry.attributes.position.count/3,
         valid:[waterLayer.bank,waterLayer.surf,waterLayer.mask,waterLayer.spans].every(m=>m.geometry.attributes.position.array.every(Number.isFinite)),
         deck:onDeck(lng,lat),errors:SURVEY.stats.failed};
     });
     console.log(name,width,data);
     assert(data.valid&&data.count>=380&&data.triangles>0);
     assert(data.deck&&data.depth>2&&data.depth<12);
     assert.equal(data.errors,0);
   }
   const survey=await page.evaluate(()=>{
     const piers=BRIDGES.items.filter(it=>it.b===22);
     const arches=BRIDGES.items.filter(it=>it.form==="arch");
     const clearances=BRIDGES.items.filter(it=>it.b===21).map(it=>it.d+Math.min(...it.p.map(p=>p[2])));
     return {...BRIDGES.waterStats,piers:piers.length,arches:arches.length,min:Math.min(...clearances)};
   });
   console.log(survey);
   assert(survey.piers>=26&&survey.arches>=26&&survey.min>1&&survey.sampled>=290);
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
