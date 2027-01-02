// Exercise the actual streaming decoder, including chunk and ordinal identities.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const C_KX=111320*Math.cos(51.34*Math.PI/180), C_KY=110540;
const survey=vm.runInNewContext(fs.readFileSync('public/survey.js','utf8')+';SURVEY',{
  location:{search:''},fetch:()=>new Promise(()=>{}),C_KX,C_KY
});
const index=require('../public/survey/index.json');
let count=0;
for(const name of index.files){
  const buf=fs.readFileSync('public/survey/'+name+'.bin');
  const chunks=survey.decode(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length));
  for(const list of chunks.values())count+=list.length;
  if(name==='716_4728'||name==='716_4729')survey.swap(name,chunks);
}
assert.equal(count,index.solids);
// Karl-Tauchnitz-Straße 7, 23, 25 and 35. Keep the hip roof at 35.
for(const [key,i,kind] of [['2866,18914',21,2],['2865,18913',23,2],['2865,18913',6,2],['2866,18912',10,3]]){
  const {pts,faces}=survey.chunks.get(key)[i],edges=new Map();
  assert(faces.some(f=>f.kind===kind));
  assert(faces.every(f=>f.kind===1||f.kind===kind));
  for(const {idx} of faces)for(let j=0;j<idx.length;j+=3){
    const [a,b,c]=idx.subarray(j,j+3);
    for(const [u,v] of [[a,b],[b,c],[c,a]]){
      if(!pts[u][2]&&!pts[v][2])continue;
      const edge=Math.min(u,v)+','+Math.max(u,v);
      edges.set(edge,(edges.get(edge)||0)+1);
    }
  }
  for(const [edge,n] of edges)assert.equal(n,2,key+' '+i+' edge '+edge);
  const a=pts.find(p=>p[2]>0);
  assert(a);
}
// A 3 m horizontal run with a 4 m rise needs 5 m of roof tiles.
const p=[[0,0,0],[6,0,0],[6,3,4],[0,3,4]];
const uv=survey.roofFrame(p,[0,1,2,0,2,3]);
assert.equal(uv(p[1])[1],0);
assert.equal(Math.abs(uv(p[2])[1]),5);
assert.equal(Math.abs(uv(p[1])[0]),6);
console.log(count,'solids decoded, measured roof seams and tile scale passed');
