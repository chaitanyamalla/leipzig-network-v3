const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{
 const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 let calls=0;
 await p.route('**/api/feedback',async route=>{
   assert.equal(route.request().method(),'POST');
   assert.equal(route.request().postDataJSON().text,'Map test');
   await route.fulfill({status:++calls===1?502:200,json:{ok:calls===2}});
 });
 await p.goto(process.env.URL+'?lang=en',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>replayReady);
 await p.locator('#fbMap button').click();
 await p.fill('#adCard textarea','Map test');
 for(const [width,height] of [[390,844],[360,596],[320,340],[740,320],[390,844]]){
   await p.setViewportSize({width,height});
   await p.waitForTimeout(300);
   const r=await p.locator('#adCard').boundingBox();
   assert(r.x>=0 && r.y>=0 && r.x+r.width<=width && r.y+r.height<=height,JSON.stringify(r));
   assert(await p.locator('#adCard').evaluate(el=>el.scrollWidth<=el.clientWidth));
   await p.locator('#adCard .go').scrollIntoViewIfNeeded();
   await p.locator('#adCard .go').click({trial:true,timeout:3000});
 }
 await p.click('#adCard .go');
 await p.waitForSelector('#adCard .msg a');
 assert.equal(await p.inputValue('#adCard textarea'),'Map test');
 await p.click('#adCard .go');
 await p.getByText('Thank you! Message sent.').waitFor();
 assert.equal(calls,2);
 }finally{await b.close()}
})()
