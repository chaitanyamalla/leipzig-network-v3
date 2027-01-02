"use strict";
// Metres from the axle-line centre. Share the traffic simulation and its
// instance budget. Each model gets one paint atlas for both sides.
const FLEET=[
  {name:["Ambulance","Rettungswagen"],half:3.26,w:1.10,h:2.86,paint:"#f6f7ed",ink:"#eb3023",text:"RETTUNGSDIENST"},
  {name:["Fire engine","Feuerwehr"],half:3.98,w:1.21,h:3.05,paint:"#df241d",ink:"#fffceb",text:"FEUERWEHR"},
  {name:["Garbage truck","Müllauto"],half:4.28,w:1.21,h:3.23,paint:"#ff7018",ink:"#ffffff",text:"STADTREINIGUNG"},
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
    box(metal,.025,.115,.26,front-.177,s*(w+.06),roof-.72);
    box(black,.065,.24,.055,front-.05,s*w,roof-.84);
    box(metal,cab-.36,.16,.09,l-cab/2,s*(cw+.02),.39);
    for(const pos of [tail+.35,split-.32])box(C.amber,.135,.045,.066,pos,s*(w+.026),.84);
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
      for(const z of [1.01,h-.26])box(metal,.06,.18,.07,-l-.03,s*(w-.15),z);
      box(red,.05,.22,.07,-l-.02,s*(w-.19),h-.09);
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
      // Rear-loader hydraulic rails, polished pistons and hopper hinges.
      const rail=s*(w-.19);
      box(black,2.1,.145,.12,tail+.83,rail,h+.05);
      box(metal,.86,.085,.085,tail-.09,rail,h+.05);
      box(body,.25,.24,.21,tail+.03,rail,h+.09);
      box(metal,.24,.24,.24,tail-.43,rail,h-.03);
      box(red,.1,.23,.15,-l+.055,s*(w-.18),2.85);
    }
    box(metal,.35,1.75,.2,-l+.05,0,.71);
    box(body,1.13,2*w,.39,-l+.67,0,2.89);
  }else{
    for(const y of [-.78,-.59,.59,.78])box(body,span-.34,.048,.045,mid,y,h+.018);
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
    const mat=withFog(new THREE.MeshLambertMaterial({vertexColors:true,map:fleetPaint(k)}),roadFinish,"fleet");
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
function drawFleet(layer,c,x,y,a,z,put){
  const k=c.fleet,f=FLEET[k],{mesh}=layer.fleet[k];
  if(mesh.count>=32)return;
  put(mesh,mesh.count++,x,y,a,z);
  fleetHits.push({car:c,mesh,index:mesh.count-1});
  if(k>2||k<2&&c.returning)return;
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
function fleetView(g,x,y,a,z,crew=-1){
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
  if(crew>=0){
    // For pickups and bin work, look past the back bumper. Deliveries
    // are best seen looking across the street towards the facade.
    const offsets=crew>=3?[159,197,135,220,110]:crew===1?[100,78,115,62,90]:[47,67,86,109];
    const spread=crew===1?2.45:crew>=3?.28:.95;
    for(const pitch of crew===1?[25,18,10]:[46,34,21,12])for(const offset of offsets){
      const bearing=offset-a*180/Math.PI;
      if(![-spread,0,spread].some(t=>blocked(t*Math.cos(a),t*Math.sin(a),bearing*Math.PI/180,pitch)))return {bearing,pitch};
    }
    return {bearing:90-a*180/Math.PI,pitch:6};
  }
  for(const pitch of [56,40,26])for(const offset of [150,30,202,-22]){
    const bearing=offset-a*180/Math.PI;
    if(![-2,0,2].some(t=>blocked(t*Math.cos(a),t*Math.sin(a),bearing*Math.PI/180,pitch)))return {bearing,pitch};
  }
  return {bearing:150-a*180/Math.PI,pitch:19};
}
// Pick against the actual rendered instances, including height on ramps.
// Only project the body on a tap, keeping the per-frame work small.
const fleetHits=[];
let fleetClick=null;
function fleetAt(point){
  if(map.getZoom()<15.5||!fleetHits.length)return null;
  const canvas=map.getCanvas(),matrix=new THREE.Matrix4(),v=new THREE.Vector3();
  let selected=null,best=Infinity;
  for(const {car,mesh,index} of fleetHits){
    mesh.getMatrixAt(index,matrix);
    matrix.premultiply(cityStreetsLayer.camera.projectionMatrix);
    const f=FLEET[car.fleet];
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const x of [-f.half,f.half])for(const y of [-f.w,f.w])for(const z of [.2,f.h]){
      v.set(x,y,z).applyMatrix4(matrix);
      if(v.z>1||v.z< -1)continue;
      const px=(1+v.x)*canvas.clientWidth/2,py=(1-v.y)*canvas.clientHeight/2;
      x0=Math.min(x0,px);x1=Math.max(x1,px);y0=Math.min(y0,py);y1=Math.max(y1,py);
    }
    const dx=Math.abs(point.x-(x0+x1)/2),dy=Math.abs(point.y-(y0+y1)/2);
    if(dx>Math.max(16,(x1-x0)/2)||dy>Math.max(16,(y1-y0)/2))continue;
    const d=Math.hypot(dx,dy);
    if(d<best){best=d;selected=car}
  }
  return selected;
}
function fleetCentre(g,x,y){
  return new maplibregl.MercatorCoordinate(g.x+x*g.m,g.y-y*g.m).toLngLat();
}
const fleetBar=document.createElement("section");
fleetBar.id="fleetBar";fleetBar.hidden=true;
fleetBar.innerHTML='<header><button type="button" id="fleetFold" aria-controls="fleetBase fleetViews"><b></b> <span>⌄</span></button><button type="button" id="fleetStop"></button></header><div id="fleetJob"><div id="fleetTask"></div><button type="button" id="watchJob"></button></div><button id="fleetBase" type="button"></button><nav id="fleetViews"></nav>';
document.body.append(fleetBar);
function foldFleet(fold){
  fleetBar.classList.toggle("brief",fold);
  $("fleetFold").setAttribute("aria-expanded",String(!fold));
  $("fleetFold").querySelector("span").textContent=fold?"▾":"▴";
}
$("fleetFold").onclick=()=>foldFleet(!fleetBar.classList.contains("brief"));
const fleetViews=[["Orbit","Frei"],["Chase","Hinten"],["Side","Seite"],["Above","Oben"]];
const fleetButtons=fleetViews.map((names,i)=>{
  const b=document.createElement("button");
  b.onclick=()=>setFleetView(i);
  fleetBar.querySelector("nav").append(b);
  return b;
});
// Offer an explicit replay seek, leaving the clock untouched when a crew
// is already working. Fall back to the last run before midnight.
function jobTime(u){
  const now=Dispatch.clock(),phase=((now+u.offset)%u.period+u.period)%u.period;
  let next=Infinity,last=-Infinity;
  for(const [i,d] of u.jobs){
    if(i>u.last)break;
    const start=(u.times[i]+u.times[i+1]-d)/2;
    const at=state.t+(start-phase+u.period)%u.period;
    if(at+d<86400)next=Math.min(next,at);
    last=Math.max(last,at-u.period);
  }
  return Number.isFinite(next)?next:last;
}
function jobButton(w){
  const btn=$("watchJob"),u=w.unit,{i,left}=Dispatch.sample(u);
  const label=left&&i<=u.last?(LANG==="de"?"Team ansehen":"View crew"):
    (LANG==="de"?"Zum Halt ":"Replay ")+fmt(jobTime(u)).slice(0,5)+" ▶";
  if(btn.textContent!==label)btn.textContent=label;
}
$("watchJob").onclick=()=>{
  const w=fleetWatch,u=w.unit,{i,left}=Dispatch.sample(u);
  if(!left||i>u.last){
    stopLive();state.t=jobTime(u)+.45;
    state.speed=1;$("speed").value="1";state.playing=true;$("play").textContent="❚❚";
    $("slider").value=state.t;drawHistogram();Dispatch.lastSync=-Infinity;
  }
  if(innerWidth<=700||innerHeight<=500)foldFleet(true);
  w.mode=4;w.crewAngle=null;w.needView=false;w.second=null;FZ.target=null;
  const [lng,lat,a]=Dispatch.location(u);
  w.heading=90-a*180/Math.PI;
  fleetLabels();
  map.easeTo({center:[lng,lat],bearing:w.heading+(w.k>=3?69:-43),
    zoom:w.k===1?20.29:21.42,pitch:w.k>=3?46:50,duration:450});
  repaint();
};
function fleetLabels(){
  if(!fleetWatch)return;
  const de=LANG==="de"?1:0;
  fleetBar.querySelector("b").textContent=FLEET[fleetWatch.k].name[de]+" · "+fleetWatch.id;
  $("fleetFold").title=de?"Kameras und Standort":"Camera views and base";
  const unit=fleetWatch.unit;
  $("fleetTask").textContent=Dispatch.status(unit);jobButton(fleetWatch);
  $("fleetBase").textContent=unit.id+" · "+unit.name+" ↔ "+unit.zone+"  ↗";
  $("fleetBase").title=de?"Standort anzeigen":"Show base";
  $("fleetStop").textContent=de?"Beenden ×":"Stop following ×";
  fleetButtons.forEach((b,i)=>{
    b.textContent=fleetViews[i][de];b.setAttribute("aria-pressed",String(i===fleetWatch.mode));
  });
  const rect=$("head").getBoundingClientRect();
  fleetBar.style.top=rect.bottom+8+"px";
  fleetBar.style.left=rect.left+"px";
}
function manualFleetCamera(){
  if(!fleetWatch||fleetWatch.mode===0)return;
  fleetWatch.mode=0;fleetLabels();
}
function setFleetView(mode){
  if(!fleetWatch)return;
  fleetWatch.mode=mode;fleetLabels();
  if(!mode)return;
  FZ.target=null;
  map.easeTo({bearing:mode===3?0:fleetWatch.heading+(mode===2?90:0),
    pitch:[0,65,56,0][mode],zoom:[0,20,20.2,19.5][mode],duration:340});
}
function stopFleet(){
  fleetWatch=null;fleetBar.hidden=true;document.body.classList.remove("serviceFollow");
  camZoomMode();
}
$("fleetStop").onclick=stopFleet;
$("langBtn").addEventListener("click",fleetLabels);
window.addEventListener("resize",fleetLabels);
document.addEventListener("keydown",e=>{if(fleetWatch&&e.key==="Escape")stopFleet()});
let basePin;
$("fleetBase").onclick=()=>{
  const u=fleetWatch.unit;
  stopFleet();
  basePin?.remove();
  const pin=document.createElement("button");
  pin.id="fleetPin";pin.type="button";
  pin.textContent=u.name;
  const back=document.createElement("span");
  back.textContent=(LANG==="de"?"Zurück zu ":"Return to ")+u.id+" →";
  pin.append(back);
  pin.onclick=e=>{e.stopPropagation();followUnit(u)};
  basePin=new maplibregl.Marker({element:pin,anchor:"bottom"}).setLngLat([u.lon,u.lat]).addTo(map);
  map.easeTo({center:[u.lon,u.lat],zoom:17.65,pitch:40,bearing:0,duration:750});
};
map.on("click",()=>basePin?.remove());
function followFleet(car){followUnit(car.unit)}
function followUnit(unit){
  basePin?.remove();
  if(fleetWatch?.id===unit.id)return;
  deselect();
  const T=CITYLOOK.traffic,c=unit.local;
  if(c&&c.pending){c.pending=false;Dispatch.forceSync=true}
  let [lng,lat,a]=Dispatch.location(unit);
  let center=[lng,lat],view={pitch:46,bearing:150-a*180/Math.PI};
  if(c&&!c.pending&&!c.retired&&Math.abs(Dispatch.clock()-Dispatch.lastSync)<2){
    const p=streetCarPose(c);
    center=fleetCentre(T.G,p[0],p[1]);a=p[2];
    view=fleetView(T.G,...p);
  }
  fleetWatch={unit,id:unit.id,k:unit.k,mode:0,heading:90-a*180/Math.PI,needView:!c};
  document.body.classList.add("serviceFollow");foldFleet(innerWidth<=700||innerHeight<=500);
  fleetBar.hidden=false;fleetLabels();camZoomMode();
  map.easeTo({center,zoom:20.55,...view,duration:520});
}
function spotFleet(k){
  const center=map.getCenter();
  let best=Infinity,unit;
  for(const u of Dispatch.units)if(u.k===k){
    const [lng,lat]=Dispatch.location(u);
    const d=center.distanceTo({lng,lat});
    if(d<best){best=d;unit=u}
  }
  if(!unit)return false;
  followUnit(unit);return true;
}
function trackFleet(dt){
  const second=Math.floor(state.t);
  if(fleetWatch.second!==second){
    fleetWatch.second=second;
    jobButton(fleetWatch);
    const status=Dispatch.status(fleetWatch.unit);
    if($("fleetTask").textContent!==status)$("fleetTask").textContent=status;
  }
  const w=fleetWatch;
  if(state.follow||EX.on){stopFleet();return}
  if(map.isMoving()){w.frame=null;return}
  const T=CITYLOOK.traffic,c=w.unit.local;
  if(!c||c.pending||c.retired||Math.abs(Dispatch.clock()-Dispatch.lastSync)>2){
    w.frame=null;
    const [lng,lat]=Dispatch.location(w.unit);
    if(map.getCenter().distanceTo({lng,lat})>.2||FZ.target!==null)
      map.jumpTo({center:[lng,lat],...camZoomStep(dt)});
    return;
  }
  // Share one sample with the WebGL pass. MapLibre can render more
  // than once per tick and the simulation advances inside that pass.
  const pose=streetCarPose(c),prev=w.frame;
  if(prev&&prev.g===T.G&&prev.leg===c.leg){
    const p=prev.pose,d=Math.hypot(pose[0]-p[0],pose[1]-p[1]);
    if(d<5){
      const turn=pose[2]-p[2];
      pose[2]=p[2]+Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*13));
      if(c.parked&&prev.parked&&d<.03)pose.splice(0,4,...p);
    }
  }
  w.frame={g:T.G,leg:c.leg,pose,parked:c.parked};
  const [x,y,a,z]=pose;
  w.heading=90-a*180/Math.PI;
  if(w.needView){
    w.needView=false;
    if(w.mode===0&&!FZ.ptrs.size)map.jumpTo(fleetView(T.G,x,y,a,z));
  }
  const view=camZoomStep(dt);
  if(w.mode===1||w.mode===2){
    const delta=((w.heading+(w.mode===2?90:0)-map.getBearing()+540)%360+360)%360-180;
    if(Math.abs(delta)>.05)view.bearing=map.getBearing()+delta*Math.min(1,dt*6);
  }
  let fx=x,fy=y;
  if(w.mode===4&&c.crew&&c.parked){
    const target=c.crew;
    const prev=w.focus;
    const mix=prev&&w.crewAngle===String(c.leg)?1-Math.exp(-dt*5):1;
    fx=target[0]+((prev?.[0]??target[0])-target[0])*(1-mix);
    fy=target[1]+((prev?.[1]??target[1])-target[1])*(1-mix);
    w.focus=[fx,fy];
    const angleKey=String(c.leg);
    if(w.crewAngle!==angleKey&&(!w.crewAngle||!SURVEY.pending)){
      w.crewAngle=angleKey;
      Object.assign(view,fleetView(T.G,fx,fy,a,z,w.k));
    }
  }
  if(w.mode===4&&w.crewAngle&&!c.parked){
    w.mode=0;w.crewAngle=null;fleetLabels();
    map.easeTo({center:fleetCentre(T.G,x,y),...fleetView(T.G,x,y,a,z),zoom:20.55,duration:450});
    return;
  }
  const center=fleetCentre(T.G,fx,fy);
  // Spherical distance rounds centimetre-scale motion to zero. Compare
  // local metres directly, especially when easing away from a stop.
  if(!Object.keys(view).length){
    const o=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
    if(Math.hypot((o.x-T.G.x)/T.G.m-fx,(T.G.y-o.y)/T.G.m-fy)<.001)return;
  }
  map.jumpTo({center,...view});
}
