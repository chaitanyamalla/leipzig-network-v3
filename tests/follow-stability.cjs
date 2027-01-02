const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]});
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    p.on("console",m=>{if(/^(streets-3d|city-3d|tick |THREE.WebGLProgram)/.test(m.text()))errors.push(m.text().slice(0,200))});
    await p.goto((process.env.URL||'http://127.0.0.1:4187/')+'?lang=de&view=ring',{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>replayReady&&Dispatch.loaded&&Dispatch.lanes?.size>100);
    await p.evaluate(()=>{
      stopLive();state.light="day";atmDirty=true;state.speed=1;
      map.on('render',()=>{
        const w=fleetWatch;
        if(!w?.frame||map.isMoving()||!window.samples)return;
        const hit=fleetHits.find(h=>h.car.unit===w.unit);
        if(!hit)return;
        const m=hit.mesh.instanceMatrix.array,i=hit.index*16;
        samples.push([Math.hypot(m[i+12],m[i+13]),hit.car.go,hit.car.parked]);
      });
    });
    for(const k of [0,2])for(const parked of [true,false]){
      await p.evaluate(({k,parked})=>{
        stopFleet();state.playing=false;state.t=41000;
        const u=Dispatch.units.find(u=>u.k===k);
        const [i,d]=u.jobs[0];
        const l=u.route.findIndex((id,j)=>j<i&&Dispatch.lines[id][4]>60&&!u.stops.has(j));
        const start=parked?(u.times[i]+u.times[i+1]-d)/2+1:u.times[l]+1;
        u.offset=start-Dispatch.clock()%u.period;
        Dispatch.lastSync=-Infinity;
        followUnit(u);repaint();
      },{k,parked});
      await p.waitForFunction(parked=>fleetWatch?.frame?.parked===parked&&!map.isMoving(),parked);
      await p.evaluate(()=>{window.samples=[];state.playing=true;repaint()});
      await p.waitForFunction(()=>samples.length>=10);
      const samples=await p.evaluate(()=>window.samples);
      const max=Math.max(...samples.map(s=>s[0]));
      console.log(k,parked?'stop':'travel',samples.length,'frames, max offset in metres',max);
      assert(max<.05);
      assert(parked?samples.every(s=>s[2]):samples.some(s=>s[1]>.05));
      if(process.env.SHOTS&&!parked)await p.screenshot({path:process.env.SHOTS+'/drive'+k+'.jpg',quality:92});
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})();
