// Sweep every simulated controller, including turns split across chunk edges.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const state={t:0};
const {plan,phase,order}=vm.runInNewContext(
  ['junctions','signals','priority'].map(n=>fs.readFileSync('public/'+n+'.js','utf8')).join('\n')+
  '\n;({plan:SIGNAL_TIMES,phase:controllerPhase,order:orderApproaches})',{state});
const groups=new Map();
for(const chunk of Object.values(plan))for(const [offset,slot,cycle,id] of Object.values(chunk)){
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push({offset,slot,cycle,id});
}
assert.equal(groups.size,383);
for(const sites of groups.values()){
  const counts=sites.map(()=>0);
  for(state.t=0;state.t<sites[0].cycle;state.t+=.5){
    let green=0;
    sites.forEach((s,i)=>{if(phase(s)===2){counts[i]++;green++}});
    assert(green<=1,'simultaneous greens at controller '+sites[0].id);
  }
  assert(counts.every(n=>n>0));
}
function request(cls,u,v,seed){
  return {x:0,y:0,z:0,left:9,hold:8,radius:5,controlled:false,
    c:{ln:{cls},box:{u,v},seed}};
}
const east=request('minor',1,0,1),north=request('minor',0,1,2);
for(const queue of [[east,north],[north,east]]){
  order(queue);
  assert.equal(queue[0],north);
}
east.c.ln.cls='primary';
const queue=[north,east];
order(queue);assert.equal(queue[0],east);
console.log(groups.size,'controllers passed. Right-hand and priority-road ordering passed.');
