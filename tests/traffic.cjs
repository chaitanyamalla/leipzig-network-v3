const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{
 for(const width of [980,390]){
  const p=await browser.newPage({viewport:{width,height:760},isMobile:width===390,hasTouch:width===390});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto((process.env.URL||'http://127.0.0.1:4183/')+'?view=ring');
  await p.waitForFunction(()=>CITYLOOK.traffic.cars.length>10&&BRIDGES.O);
  await p.waitForTimeout(3800);
  const report=await p.evaluate(()=>{
    const T=CITYLOOK.traffic, lengths=[];
    let joined=0,bad=0,maxJump=0,turns=0;
    for(const c of T.cars){if(c.unit)continue;
      let {ln,dir,lane}=c, length=ln.len;
      const seen=new Set([ln]);
      while(seen.size<30){
        const q=T.links.next(ln,dir,c.seed);
        if(!q||seen.has(q.ln))break;
        if(q.dot<.84)turns++;
        const car={ln,dir,lane,seed:c.seed,s:dir>0?ln.len:0};
        const end=streetCarPose(car);
        const start=streetCarPose({...q,entry:car.exit,s:q.dir>0?0:q.ln.len});
        maxJump=Math.max(maxJump,Math.hypot(...[0,1,3].map(i=>end[i]-start[i])));
        if(q.ln.oneway&&q.dir<0)bad++;
        seen.add(q.ln);length+=q.ln.len;
        ({ln,dir,lane}=q);
      }
      if(seen.size>1)joined++;
      lengths.push(length);
    }
    const sample=T.cars.find(c=>!c.unit&&T.links.next(c.ln,c.dir));
    const q=T.links.next(sample.ln,sample.dir,sample.seed);
    const probe={...sample,mates:[],s:sample.dir>0?sample.ln.len+.25:-.25};
    advanceLane(probe);
    const crossed=probe.ln===q.ln&&probe.dir===q.dir&&probe.mates.includes(probe)&&
      Math.abs((probe.dir>0?probe.s:probe.ln.len-probe.s)-.25)<1e-6;
    const before=T.cars.map(c=>c.s);
    refreshTraffic(T.G);
    return {turns,crossed,cars:T.cars.length,joined,bad,maxJump,longest:Math.round(Math.max(...lengths)),
      preserved:T.cars.every((c,i)=>c.s===before[i]),seams:[...CITYLOOK.s.chunks.values()].reduce((s,c)=>s+(c.extra?.seams||0),0)};
  });
  console.log(width,report,errors.slice(0,2));
  assert(report.turns>0&&report.crossed&&report.seams>0&&report.joined>report.cars/2&&report.longest>300&&report.preserved&&!report.bad&&report.maxJump<.1);
  assert.deepEqual(errors,[]);
  await p.close();
 }
 }finally{await browser.close()}
})()
