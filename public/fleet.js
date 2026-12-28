"use strict";
// Metres from the axle-line centre. Share the traffic simulation and its
// instance budget. Each model gets one paint atlas for both sides.
const FLEET=[
  {name:["Ambulance","Rettungswagen"],half:3.26,w:1.10,h:2.86,paint:"#f6f7ed",ink:"#eb3023",text:"RETTUNGSDIENST"},
  {name:["Fire engine","Feuerwehr"],half:3.98,w:1.21,h:3.05,paint:"#df241d",ink:"#fffceb",text:"FEUERWEHR"},
  {name:["Bin lorry","Müllauto"],half:4.28,w:1.21,h:3.23,paint:"#ff7018",ink:"#ffffff",text:"STADTREINIGUNG"},
  {name:["DHL","DHL"],half:3.25,w:1.03,h:2.66,paint:"#ffcf00",ink:"#d40511",text:"DHL"},
  {name:["Amazon","Amazon"],half:3.10,w:1.02,h:2.58,paint:"#354860",ink:"#ffffff",text:"amazon"}
];
function fleetPaint(k){
  const c=document.createElement("canvas");c.width=512;c.height=256;
  const g=c.getContext("2d"),f=FLEET[k];
  g.fillStyle=f.paint;g.fillRect(0,0,512,256);
  g.textAlign="center";g.fillStyle=f.ink;
  g.font=["900 42px Arial","900 53px Arial","bold 36px Arial","italic 1000 125px Arial","bold 90px Arial"][k];
  g.fillText(f.text,256,[155,105,143,168,135][k]);
  if(k===0){
    g.fillRect(244,16,24,80);g.fillRect(216,44,80,24);
    g.fillRect(0,179,512,59);g.fillStyle="#fff";g.font="bold 46px Arial";g.fillText("LEIPZIG   112",256,226);
  }else if(k===1){
    g.fillStyle="#fbea39";g.fillRect(0,126,512,12);
    g.font="bold 56px Arial";g.fillText("LEIPZIG   112",256,206);
  }else if(k===2){
    g.font="bold 36px Arial";g.fillText("LEIPZIG",256,189);
    g.fillStyle="#fffcbd";g.fillRect(0,217,512,11);
  }else if(k===3){
    for(let i=0;i<3;i++)for(const x of [0,404])g.fillRect(x,109+i*15,108,8);
  }else{
    g.strokeStyle=g.fillStyle="#32bff2";g.lineWidth=12;g.lineCap="round";
    g.beginPath();g.moveTo(132,158);g.quadraticCurveTo(228,225,370,157);g.stroke();
    g.beginPath();g.moveTo(336,147);g.lineTo(390,140);g.lineTo(370,188);g.fill();
  }
  g.fillStyle="#fff";g.fillRect(0,0,18,18);
  const t=new THREE.CanvasTexture(c);t.anisotropy=2;return t;
}
function fleetShape(k){
  const {half:l,w,h,paint}=FLEET[k],truck=k===1||k===2,fire=k===1,bin=k===2;
  const body=hexRGB(paint),white=hexRGB("#f4f4ef"),black=hexRGB("#1b2029"),metal=hexRGB("#a7b2b9"),
    windowTint=hexRGB("#22374a"),hi=hexRGB("#f6ed4c"),red=hexRGB("#ed3320"),blue=hexRGB("#1268ed");
  const parts=[],panels=[];
  const box=(c,...a)=>parts.push([G3.box(...a),c]);
  const r=truck?.47:.36, cab=fire?3.16:truck?2.16:2.12,split=l-cab;
  const tail=bin?-l+1.16:-l+.06,mid=(split+tail)/2,span=split-tail;
  const roof=truck?2.83:2.32,front=truck?l-.06:l-.69,cw=w-.085;
  box(black,l*2-.08,w*1.72,.29,0,0,r+.04);
  box(body,cab-.04,2*cw,1.02,l-cab/2,0,r+.51);
  box(body,front-split,2*cw,roof-1.28,(front+split)/2,0,(roof+1.28)/2);
  // Raked cab glass and painted roof brow.
  const wind=G3.box(.07,2*cw-.12,truck?1.06:.92,0,0,0).rotateY(truck?-.085:-.38)
    .translate(front+.03,0,roof-(truck?.72:.58));
  parts.push([wind,windowTint]);
  box(body,front-split+.05,2*cw+.015,.13,(front+split)/2,0,roof);
  box(black,.1,1.16,.52,l-.01,0,1.02);
  for(let i=0;i<3;i++)box(metal,.04,1.1,.035,l+.05,0,.87+i*.14);
  box(truck?white:black,.16,2*cw,.22,l-.04,0,.52);
  box(white,.025,.5,.13,l+.06,0,.54);
  box(body,span,2*w,h-.78,mid,0,(h+.78)/2);
  box(metal,span,.035,.075,mid,w-.01,h);
  box(black,.18,w*2,.2,-l+.07,0,.48);
  for(const s of [-1,1]){
    const side=s*(cw+.012);
    box(windowTint,front-split-.18,.04,truck?.98:.78,(front+split)/2,side,roof-(truck?.72:.58));
    box(body,.095,.07,1.09,front-(fire?1.5:.9),side,roof-.58);
    box(black,.24,.14,.33,front-.05,s*(w+.06),roof-.72);
    box(black,.2,.04,.055,split+.25,side,1.23);
    box(white,.09,.38,.2,l+.01,s*(cw-.24),.83);
    box(red,.09,.28,.19,-l+.015,s*(w-.24),.77);
    box(metal,span,.045,.055,mid,s*w,h-.04);
    box(black,span,.05,.12,mid,s*w,.81);
    const wheels=bin?[l-1.07,-1.34,-2.61]:[l-(truck?1.26:1),-l+(truck?1.57:1.18)];
    for(const x of wheels){
      parts.push([G3.wheel(r,.26,x,s*(w-.13),r,12),black],
        [G3.wheel(r*.57,.035,x,s*(w+.006),r,10),metal],
        [G3.wheel(r*.25,.045,x,s*(w+.024),r,8),black]);
    }
    if(fire){
      for(let j=0;j<3;j++){
        const x=tail+(j+.5)*span/3;
        box(metal,span/3-.08,.05,1.13,x,s*w,1.47);
        for(let n=0;n<6;n++)box(black,span/3-.12,.015,.017,x,s*(w+.033),1.04+n*.17);
      }
      box(hi,cab-.05,.05,.11,l-cab/2,side,1.15);
    }
    if(k===0){
      box(red,cab-.06,.055,.23,l-cab/2,side,1);
      box(hi,span,.06,.12,mid,s*w,.98);
    }
    const labelH=fire?.9:1.66;
    const panel=new THREE.PlaneGeometry(span-.07,labelH).rotateX(Math.PI/2).rotateZ(s>0?Math.PI:0)
      .translate(mid,s*(w+.025),fire?2.55:h-.93);
    panels.push(panel);
    if(!bin){
      box(fire?metal:body,.06,w-.09,h-1.02,-l+.03,s*w/2,(h+.94)/2);
      box(black,.07,.045,h-1.04,-l+.02,s*.028,(h+.94)/2);
      box(metal,.08,.23,.06,-l,s*.19,1.47);
      if(k<2)for(let i=0;i<5;i++)parts.push([G3.box(.05,.95,.14,0,0,0).rotateX(.48*s).translate(-l-.02,s*.49,1.22+i*.34),i%2?hi:red]);
    }
  }
  if(fire){
    for(const y of [-.85,-.16])box(metal,6.6,.09,.17,-.41,y,h+.12);
    for(let j=0;j<17;j++)box(white,.065,.69,.07,-3.51+j*.39,-.505,h+.13);
    box(black,3.8,.74,.24,-1.1,.55,h+.14);
    box(metal,3.72,.7,.07,-1.1,.55,h+.28);
  }else if(bin){
    box(black,1.12,2*w-.15,1.97,-l+.62,0,1.7);
    for(const s of [-1,1]){
      parts.push([G3.box(1.05,.19,2.38,0,0,0).rotateY(.18).translate(-l+.69,s*(w-.09),1.82),body]);
      box(white,.29,.06,1.48,-l+.56,s*w,1.73);
      for(let j=0;j<4;j++)box(red,.3,.085,.16,-l+.56,s*w,1.16+j*.38);
      box(metal,.18,.15,1.12,-l+.01,s*.68,1.18);
    }
    box(metal,.35,1.75,.2,-l+.05,0,.71);
    box(body,1.13,2*w,.39,-l+.67,0,2.89);
  }else{
    box(white,.93,.8,.125,split-.79,0,h+.075);
    for(let i=0;i<4;i++)box(metal,.055,.66,.025,split-.53-i*.17,0,h+.15);
  }
  if(k<3){
    box(black,.36,1.78,.08,front-.43,0,roof+.1);
    for(const s of [-1,1])box(bin?C.amber:blue,.31,.52,.17,front-.43,s*.61,roof+.21);
  }
  const geo=mergeParts([...parts,...panels.map(p=>[p,white])]);
  const uv=new Float32Array(geo.attributes.position.count*2);
  for(let i=0;i<uv.length;i+=2){uv[i]=.015;uv[i+1]=.97}
  panels.forEach((p,i)=>uv.set(p.toNonIndexed().attributes.uv.array,uv.length-24+i*12));
  geo.setAttribute("uv",new THREE.BufferAttribute(uv,2));
  return geo;
}
function prepareFleet(layer,inst){
  layer.fleet=FLEET.map((f,k)=>{
    const mat=withFog(new THREE.MeshLambertMaterial({vertexColors:true,map:fleetPaint(k)}),null,"fleet");
    const mesh=inst(fleetShape(k),mat,32);
    const lights=[];
    for(const s of [-1,1]){
      lights.push([G3.box(.08,.38,.2,f.half+.06,s*(f.w-.325),.83),C.lamp],
        [G3.box(.08,.28,.19,-f.half-.06,s*(f.w-.24),.77),[1,.025,.01]]);
    }
    const lamps=inst(mergeParts(lights),new THREE.MeshBasicMaterial({vertexColors:true}),1);
    lamps.instanceMatrix=mesh.instanceMatrix;
    return {mesh,lamps};
  });
  layer.beacons=inst(G3.box(.34,.55,.21,0,0,0),new THREE.MeshBasicMaterial(),96,true);
  layer.beaconTime=0;
}
function assignFleet(cars){
  const count=FLEET.map(()=>0);
  for(const c of cars)if(c.fleet!=null)count[c.fleet]++;
  const pool=cars.filter(c=>c.fleet==null&&c.ln.cls!=="motorway"&&c.ln.cls!=="service"&&c.ln.hw>=2.55);
  // Prefer wide continuous response routes. Avoid dispatching a large
  // vehicle directly into a short cul-de-sac, tight turn or service lane.
  function responseScore(c){
    let {ln,dir}=c,score=0,dist=dir>0?ln.len-c.s:c.s;
    const visited=new Set();
    for(let i=0;i<12&&ln&&!visited.has(ln);i++){
      visited.add(ln);
      if(ln.cls==="service"||ln.hw<2.6)break;
      score+=Math.min(dist,180)*(ln.hw>=3.65?1:.45);
      if(score>=420)break;
      const q=CITYLOOK.traffic.links.next(ln,dir,c.seed);
      if(!q||q.dot<.45)break;
      ln=q.ln;dir=q.dir;dist=ln.len;
    }
    return score;
  }
  // Keep the original identity through chunk rebuilds. Fill scarce roles first.
  for(const k of [0,1,2,3,4]){
    const target=Math.max(1,Math.floor(cars.length/(k>=3?61:k===0?135:190)));
    while(count[k]<target){
      let idx=-1,best=-Infinity;
      for(let j=0;j<pool.length;j++){
        const c=pool[j];
        if(c.ln.hw<(k===1||k===2?3.05:2.55)||cars.some(m=>m.fleet!=null&&m.ln===c.ln))continue;
        const score=k<2?responseScore(c)-j*1.35:0;
        if(score>best){idx=j;best=score}
        if(k>=2||best>390||j>=40)break;
      }
      if(idx<0)break;
      const [c]=pool.splice(idx,1);
      c.fleet=k;c.extra=FLEET[k].half-2.2;
      if(k===2)c.v=Math.min(c.v,8.5);
      count[k]++;
    }
  }
}
function drawFleet(layer,c,x,y,a,z,put){
  const k=c.fleet,f=FLEET[k],{mesh}=layer.fleet[k];
  if(mesh.count>=32)return;
  put(mesh,mesh.count++,x,y,a,z);
  if(k>2)return;
  const truck=k!==0,d=f.half-(truck?.49:1.12),h=truck?3.04:2.53;
  const phase=(layer.beaconTime+c.seed%19*.07)%1.3;
  const s=phase<.65?1:-1;
  if(phase%.65>.24)return;
  const i=layer.beacons.count++;
  put(layer.beacons,i,x+d*Math.cos(a)-s*.61*Math.sin(a),y+d*Math.sin(a)+s*.61*Math.cos(a),a,z+h);
  layer.beacons.instanceColor.setXYZ(i,...(k===2?[1,.66,.03]:[.12,.66,1]));
}
function finishFleet(layer){
  for(const {mesh,lamps} of layer.fleet){
    sendInstances(mesh,mesh.count);
    lamps.count=mesh.count;lamps.visible=mesh.visible&&atm.lightsOn;
  }
  sendInstances(layer.beacons,layer.beacons.count);
}
// Pick a side with a clear view of the vehicle. Only run this ray test on
// request, using the already decoded city survey around the selected car.
function fleetView(g,x,y,a,z){
  const [X,Y]=localKX(g,x,y),models=[];
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
    const key=(Math.floor(X/300)+i)+","+(Math.floor(Y/300)+j);
    for(const s of SURVEY.chunks.get(key)||[]){
      if(s.x0<X+50&&s.x1>X-50&&s.y0<Y+50&&s.y1>Y-50)models.push(s);
    }
  }
  const ray=new THREE.Ray(),hit=new THREE.Vector3(),v=[0,1,2].map(()=>new THREE.Vector3());
  function blocked(dx,dy,angle,pitch){
    ray.origin.set(X+dx,Y+dy,z+1.6);
    ray.direction.set(-Math.sin(angle),-Math.cos(angle),1/Math.tan(pitch*Math.PI/180)).normalize();
    for(const m of models)for(const {idx} of m.faces){
      for(let i=0;i<idx.length;i+=3){
        for(let n=0;n<3;n++)v[n].fromArray(m.pts[idx[i+n]]);
        if(ray.intersectTriangle(v[0],v[1],v[2],false,hit)&&hit.distanceTo(ray.origin)<52)return true;
      }
    }
    return false;
  }
  for(const pitch of [56,40,26])for(const offset of [150,30,202,-22]){
    const bearing=offset-a*180/Math.PI;
    if(![-2,0,2].some(t=>blocked(t*Math.cos(a),t*Math.sin(a),bearing*Math.PI/180,pitch)))return {bearing,pitch};
  }
  return {bearing:150-a*180/Math.PI,pitch:19};
}
let fleetWatch=null;
for(const event of ["pointerdown","wheel","keydown"])document.addEventListener(event,()=>{fleetWatch=null},{passive:true,capture:true});
function fleetCentre(g,x,y){
  return new maplibregl.MercatorCoordinate(g.x+x*g.m,g.y-y*g.m).toLngLat();
}
function spotFleet(k){
  const T=CITYLOOK.traffic;
  if(!T.G||map.getZoom()<15.5)return false;
  let best=Infinity,car,pose;
  for(const c of T.cars)if(!c.pending&&c.fleet===k){
    const p=streetCarPose(c),d=Math.hypot(p[0]-T.cx,p[1]-T.cy);
    if(d<best){best=d;car=c;pose=p}
  }
  if(!car)return false;
  const [x,y,a,z]=pose,g=T.G,d=state.playing?3:0;
  const center=fleetCentre(g,x+d*Math.cos(a),y+d*Math.sin(a));
  map.easeTo({center,zoom:20.55,...fleetView(g,x,y,a,z),duration:620});
  fleetWatch={origin:car.origin.ln.r,slot:car.slot,k,until:performance.now()+10620,x,y};
  return true;
}
function trackFleet(ts){
  const w=fleetWatch;
  if(ts>w.until||state.follow||EX.on){fleetWatch=null;return}
  if(map.isMoving()||!state.playing)return;
  const T=CITYLOOK.traffic,c=T.cars.find(c=>c.fleet===w.k&&c.origin.ln.r===w.origin&&c.slot===w.slot);
  if(!c){fleetWatch=null;return}
  const [x,y]=streetCarPose(c),distance=Math.hypot(x-w.x,y-w.y);
  if(distance>15){fleetWatch=null;return}
  if(distance<.03)return;
  map.jumpTo({center:fleetCentre(T.G,x,y)});
  w.x=x;w.y=y;
}
