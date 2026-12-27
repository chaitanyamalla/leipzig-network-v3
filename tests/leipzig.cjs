const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=process.env.URL||'http://127.0.0.1:4183/';
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
 try{
  for(const width of [1360,390]){
   const page=await browser.newPage({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600});
   const errors=[];
   page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,160))});
   page.on('console',m=>{if(/city-3d|^streets-3d|WebGL: INVALID|^vehicles-3d|^3d layer|^THREE.WebGLProgram|^landmark /.test(m.text()))errors.push(m.text().slice(0,120))});
   await page.goto(url+'?sight=w36232476&lang=en',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>state.data&&BRIDGES.O&&STOPS3D.walkable?.length&&ARCH.places.length&&SURVEY.stats.loaded>3);
   const report=await page.evaluate(()=>{
    let ramps=0;
    for(const s of STOPS3D.walkable){
      const {lo,hi,run}=s.slope;
      for(const [bit,t,dir] of [[1,lo,1],[2,hi,-1]])if(s.ends&bit){
        if(Math.abs(stopElevation(s,t)-s.z-.03)>1e-4||Math.abs(stopElevation(s,t+dir*run)-s.H-.03)>1e-4)throw Error('Ramp seam');
        ramps++;
      }
    }
    const match=ARCH.places.find(a=>a[0]==='w36232476');
    return [ramps,distM(map.getCenter().toArray(),match.slice(3,5)),Object.keys(PLACES.ends).length,ARCH.places.length];
   });
   console.log(width,report);
   assert(report[0]>100&&report[1]<2&&report[2]>150&&report[3]>3000);
   const shot=async n=>{
     await page.waitForTimeout(3000);
     if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+n+width+'.jpg',quality:94,timeout:60000});
     console.log(n,await page.evaluate(()=>[map.getZoom(),SURVEY.stats.failed]));
   };
   await shot('palace');
   await page.locator('#tabs3 button').nth(2).click();
   await page.locator('#openAtlas').click();
   await page.fill('#atlasQ','Peterskirche');
   await page.locator('.atlasPlace').first().click();
   await page.waitForFunction(()=>!map.isMoving()&&distM(map.getCenter().toArray(),[12.375884,51.330631])<2);
   assert.equal(new URL(page.url()).searchParams.get('sight'),'w40860490');
   await shot('peters');
   for(const name of width>600?['ramp','lift','walkway','messe','region']:['lift','region']){
     await page.selectOption('#camera',name);
     await page.waitForFunction(name=>!map.isMoving()&&distM(map.getCenter().toArray(),CAMERAS[name].center)<1,name);
     assert(!new URL(page.url()).searchParams.has('sight'));
     await shot(name);
   }
   const inside=await page.evaluate(()=>{
    if(!map.getLayer('city-shade'))return false;
    for(const center of [[12,51.34],[12.8,51.34],[12.37,51.55],[12.36,51.1],[12.24,51.435],[13.4,52.52]]){
      map.jumpTo({center,zoom:3});
      if(distM(map.getCenter().toArray(),CAMERAS.region.center)>1)return false;
      map.jumpTo({center,zoom:12});
      if(!inRing(...map.getCenter().toArray(),limits)||map.getZoom()<map.getMinZoom()-.01)return false;
    }
    return true;
   });
   assert(inside);
   console.log(width,'outside jumps constrained');
   if(width<600){
     const mobile=await page.context().newCDPSession(page);
     const touch=(type,x,y)=>mobile.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
     await touch('touchStart',280,325);
     for(let i=1;i<=8;i++)await touch('touchMove',280-i*28,325+i*26);
     await touch('touchEnd');
   }else{
     await page.mouse.move(width*.65,350);
     await page.mouse.down();
     await page.mouse.move(70,520,{steps:10});
     await page.mouse.up();
   }
   await page.waitForFunction(()=>!map.isMoving());
   assert(await page.evaluate(()=>inRing(...map.getCenter().toArray(),limits)));
   assert.deepEqual(errors.slice(0,5),[]);
   await page.evaluate(()=>{map.jumpTo(CAMERAS.centre)});
   assert(await page.evaluate(()=>distM(map.getCenter().toArray(),CAMERAS.centre.center)<1));
   console.log(width,'gesture and recovery passed');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
