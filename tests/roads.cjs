const assert=require('node:assert/strict');
const {chromium}=require("playwright");
const url=process.env.URL||'http://127.0.0.1:4183/';
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
 const errors=[];
 try{
  for(const width of [1360,390]){
   const page=await browser.newPage({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600});
   page.on('pageerror',e=>errors.push(e.message));
   page.on('console',m=>{if(/city-3d|^streets-3d|WebGL: INVALID|^vehicles-3d|^3d layer|^THREE.WebGLProgram/.test(m.text()))errors.push(m.text().slice(0,200))});
   await page.goto(url+'?view=ring&lang=en',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>STREETS.paint && CITYLOOK.traffic.signals?.length && cityStreetsLayer.lenses.count && TREES.real && vehicleLayer.trees.leafy.count);
   // The fallback trees remain on screen until the next chunk upload.
   await page.waitForFunction(()=>TREES.list.filter(t=>t.family<8).length>100);
   const report=await page.evaluate(()=>{
     const here=CITYLOOK.s.chunks.get("2870,18918");
     const phase=[0,29,33,71].map(t=>signalPhase(Math.PI/2,t));
     const inventory=TREES.list.filter(t=>t.family<8).length;
     const junction=here.extra.signals.find(p=>p.width>11&&p.width<14);
     const times=[0,junction.slot].map(t=>{
       const prev=state.t;state.t=junction.cycle+t-junction.offset;
       const s=junction,limit=signalLimit(s.cx-9*s.ux,s.cy-9*s.uy,s.ux,s.uy);
       state.t=prev;return Number.isFinite(limit)?Math.round(limit):null;
     });
     return {inventory,phase,times,signs:here.extra.signals.length,arrows:STREETS.paint["2870,18918"][1].filter(([ty])=>ty>=9&&ty<=15).length};
   });
   console.log(width,report);
   assert.deepEqual(report.phase,[2,1,0,3]);
   assert(report.inventory>100 && report.signs>0 && report.arrows>=4);
   assert(report.times.includes(null)&&report.times.includes(6));
   await page.waitForTimeout(2800);
   const shot=async n=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+n+width+'.jpg',quality:94})};
   await shot('ring');
   if(width>600){
     for(const name of ['crossing','augustus','cycle']){
       await page.selectOption('#camera',name);
       await page.waitForFunction(name=>!map.isMoving()&&distM(map.getCenter().toArray(),CAMERAS[name].center)<1,name);
       assert.equal(new URL(page.url()).searchParams.get('view'),name);
       await page.waitForTimeout(2000);await shot(name);
     }
   }
   await page.close();
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
