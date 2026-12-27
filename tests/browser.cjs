const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const url=process.env.URL||"http://127.0.0.1:4183/";
(async()=>{
 const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
 const errors=[];
 try{
 for(const width of [390,1360]){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600});
  page.on("pageerror",error=>{console.log(error.message,error.stack.slice(0,350));errors.push(error.message)});
  page.on("console",m=>{if(/city-3d|^streets-3d|WebGL: INVALID|^vehicles-3d|^3d layer|^THREE.WebGLProgram/.test(m.text())){console.log(m.text().slice(0,180));errors.push(m.text())}});
  page.setDefaultTimeout(45000);
  await page.goto(url+'?lang='+(width<600?'en':'de'),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>state.data&&state.vehicles.length&&SURVEY.stats.loaded>2&&BRIDGES.O&&STREETS.polys.size);
  await page.waitForTimeout(3000);
  const shot=async label=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+label+width+'.jpg',quality:90})};
  console.log('ready',width,await page.evaluate(()=>[state.data.meta.date,state.data.trips.length,SURVEY.stats,document.body.scrollWidth]));
  await page.waitForFunction(()=>LANDS.meshes.get('hbf')?.hands?.length===2 && !!map.getLayer('aerial'));
  await page.waitForFunction(()=>vehicleLayer.trees.trunk.count>0 && !!TREES.real);
  assert(await page.evaluate(()=>vehicleLayer.trees.trunk.geometry.attributes.position.array.every(Number.isFinite)));
  await shot("main");
  assert.equal(await page.inputValue("#optTrees"),"light");
  await page.locator("#layersBtn").click();
  await page.waitForTimeout(500);await shot("layers");
  const checkCollision=()=>page.evaluate(sample=>{
    const saved=[EX.lon,EX.lat];
    [EX.lon,EX.lat]=sample;buildColliders();
    const found=COL.polys.some(p=>Math.abs(p.x0+p.x1)<.01 && Math.abs(p.y0+p.y1)<.01);
    [EX.lon,EX.lat]=saved;COL.stale=true;
    return found;
  },sample);
  const sample=await page.evaluate(()=>{
    const c=map.getCenter();
    const tree=TREES.list.find(t=>distM([t.lon,t.lat],[c.lng,c.lat])<140);
    return [tree.lon,tree.lat];
  });
  assert(await checkCollision());
  await page.selectOption("#optTrees","off");
  await page.waitForFunction(()=>!TREES.list.length&&Object.values(vehicleLayer.trees).every(m=>!m.visible));
  assert.equal(await checkCollision(),false);
  await page.selectOption("#optTrees","full");
  await page.waitForFunction(()=>vehicleLayer.trees.leafy.visible && TREES.list.length>0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('lnr-trees')),'full');
  await page.selectOption("#optTrees","light");
  await page.locator("#layersClose").click();
  for(const visibility of ['none','visible']){
    assert.equal(await page.evaluate(()=>{ $('optAir').click();return map.getLayoutProperty('aerial','visibility') }),visibility);
  }
  assert(await page.evaluate(()=>!map.getLayer("city-wall")&&!map.getLayer("outside-city")));
  await page.locator('#tabs3 button').nth(0).click();
  await page.locator('.lineGrid button').first().click();
  assert(await page.locator('#sequence .station3').count()>1);
  await page.locator('#tabs3 button').nth(1).click();
  await page.fill('#when3','10:00');await page.locator('#plan3 .primary3').click();
  await page.waitForSelector('#connections article');
  await shot("plan");
  await page.locator('#connections .primary3').first().click();
  await page.waitForFunction(()=>EX.ride&&POV.on);
  await page.waitForTimeout(650);await shot("ride");
  await page.evaluate(()=>{cleanView(true);cleanView(false)});
  assert(await page.evaluate(()=>!!EX.ride));
  await page.evaluate(()=>stopExplore());
  await page.locator('#tabs3 button').nth(2).click();
  await page.locator('#body3 .station3').first().click();
  await page.waitForFunction(()=>EX.on&&EX.sight);
  await page.evaluate(()=>stopExplore());
  for(const type of [2,3]){
    await page.evaluate(type=>{
      const t=state.data.trips.find(t=>routeOf(t).type===type&&t.stops[0][1]>25000&&t.stops[0][1]<60000&&(type!==2||t.stops.some(s=>s[4]==="Leipzig Markt")));
      stopLive();state.t=t.stops[type===2?t.stops.findIndex(s=>s[4]==="Leipzig Markt"):0][1]+1;
      select(t);$("rideBtn").click();
    },type);
    await page.waitForFunction(type=>EX.ride&&routeOf(EX.ride.trip).type===type&&POV.on&&(type!==2||POV.tunnel),type);
    await page.waitForTimeout(900);await shot(type===2?"tunnel":"bus");
    await page.evaluate(()=>stopExplore());
  }
  await page.locator('#tabs3 button').nth(3).click();
  await page.waitForSelector('.tripTicket');
  await page.waitForTimeout(500);
  assert(await page.locator('.tripTicket span').first().evaluate(s=>s.clientWidth>100));
  await shot("tickets");
  await page.locator('.tripTicket').first().click();
  await page.waitForFunction(()=>EX.ride?.seat==='front'&&POV.on);
  console.log("rides passed",width);
  await page.close();
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
