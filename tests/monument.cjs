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
   await page.goto(url+'?view=monument&lang=en',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>state.data&&BRIDGES.O&&GARDEN.grid&&LANDS.meshes.has('volki')&&SURVEY.stats.loaded>3);
   const shot=async n=>{
     await page.waitForTimeout(2300);
     if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+n+width+'.jpg',quality:94,timeout:60000});
     console.log(n,width,await page.evaluate(()=>[map.getZoom(),SURVEY.stats.failed]));
   };
   await shot('monument');
   const result=await page.evaluate(()=>{
     const m=LANDS.meshes.get('volki'),valid=mesh=>mesh.geometry.attributes.position.array.every(Number.isFinite);
     const z=(x,y)=>exGround(...GARDEN.ll(x,y),130.1,null);
     // Catch clipping or a stray road cutting a trench through an avenue.
     for(const [name,path] of Object.entries(GARDEN.ways)){
       if(name==='pool')continue;
       let previous=null;
       for(let i=1;i<path.length;i++){
         const [x,y]=path[i-1],dx=path[i][0]-x,dy=path[i][1]-y;
         const n=Math.ceil(Math.hypot(dx,dy)*4);
         for(let j=0;j<=n;j++){
           const h=GARDEN.terrain(x+dx*j/n,y+dy*j/n);
           if(!Number.isFinite(h)||h<(name==='rear'?11:3)||(previous!==null&&Math.abs(h-previous)>.1))
             throw Error(name+' walkway has a break at '+i+' / '+j);
           previous=h;
         }
       }
     }
     const heights=[];
     for(let i=0;i<=152;i++)heights.push(z(0,75-i*.25));
     for(let i=0;i<=144;i++)heights.push(z(i*.25,40.5));
     const jumps=heights.slice(1).map((h,i)=>Math.abs(h-heights[i]));
     return {valid:valid(m)&&valid(m.children[0]),jump:Math.max(...jumps),levels:[z(0,74),z(0,54),z(34,40)],wet:GARDEN.blocked(...GARDEN.ll(0,122),.4)};
   });
   console.log(result);
   assert(result.valid&&result.jump<.16&&result.wet);
   assert.deepEqual(result.levels,[.32,4.14,11.72]);
   await page.selectOption('#camera','terrace');
   await page.waitForFunction(()=>!map.isMoving()&&distM(map.getCenter().toArray(),CAMERAS.terrace.center)<1);
   await shot('terrace');
   if(width>600){
     await page.evaluate(()=>{map.jumpTo({center:GARDEN.ll(-49,104),pitch:55,bearing:148,zoom:18.3})});
     await shot('avenue');
     await page.evaluate(()=>{
       map.jumpTo({center:GARDEN.ll(0,74.55),pitch:60,bearing:130.1,zoom:19});
       startExplore("walk");EX.camBrg=EX.heading=130.1;EX.look.pitch=19;
     });
     await shot('foot');
     const walk=await page.evaluate(()=>{
       EX.keys.up=1;
       for(let i=0;i<320;i++)exStep(.04);
       EX.keys.up=0;EX.speed=0;
       return [...GARDEN.xy(EX.lon,EX.lat),exZ()];
     });
     console.log('walked to',walk);
     assert(walk[1]<56&&Math.abs(walk[2]-4.14)<.03);
     const climb=await page.evaluate(()=>{
       [EX.lon,EX.lat]=GARDEN.ll(14,40.5);
       EX.camBrg=EX.heading=40.1;EX.look.brg=0;EX.look.pitch=6;EX.keys.up=1;
       for(let i=0;i<292;i++)exStep(.04);
       EX.keys.up=0;EX.speed=0;
       return [...GARDEN.xy(EX.lon,EX.lat),exZ()];
     });
     console.log('upper walk',climb);
     assert(climb[0]>32&&Math.abs(climb[2]-11.72)<.03);
     await shot('upper');
     await page.evaluate(()=>{stopExplore();goToSight(SIGHTS.find(s=>s.id==='volki'))});
     await shot('pool');
     assert(await page.evaluate(()=>!GARDEN.blocked(EX.lon,EX.lat,.36)));
   }
   assert.deepEqual(errors.slice(0,4),[]);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
