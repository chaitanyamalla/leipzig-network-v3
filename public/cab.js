/* The display is attached to the leading car in 3D. Distance and speed
   are inferred from the same time-distance curve as the replay. */
"use strict";
function cabDisplay(L,I,V,end,veh){
  if(!L.desk){
    const cv=document.createElement("canvas");
    cv.width=920;cv.height=258;
    const texture=new THREE.CanvasTexture(cv);
    const screen=new THREE.Mesh(new THREE.PlaneBufferGeometry(.86,.241),
      new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide}));
    screen.frustumCulled=false;screen.matrixAutoUpdate=false;screen.renderOrder=14;
    L.scene.add(screen);L.desk=screen;
  }
  const screen=L.desk,tx=screen.material.map;
  const bus=veh.type===3;
  screen.visible=true;
  screen.matrix.copy(I.matrix)
    .multiply(new THREE.Matrix4().makeTranslation(end+(bus?.15:.46),bus?.30:0,V.floor+1.04))
    .multiply(new THREE.Matrix4().makeRotationZ(-Math.PI/2))
    .multiply(new THREE.Matrix4().makeRotationX(1.25));
  const scale=Math.min(.91,.97*innerWidth/innerHeight);
  screen.matrix.scale(new THREE.Vector3(scale,scale,1));
  const pos=veh.pos;
  const clock=transitTime(veh.trip),rate=transitHolds.get(veh.trip)?.rate??1;
  const before=positionAt(veh.trip,clock-.4*rate),after=positionAt(veh.trip,clock+.4*rate);
  const speed=before&&after&&!pos.atStop?Math.round(distM([before.lon,before.lat],[after.lon,after.lat])*4.5):0;
  const remaining=Math.max(0,Math.round(pos.seg.total-pos.dist));
  const key=[veh.trip.id,speed,remaining,Math.floor(state.t),LANG,pos.next].join("/");
  if(screen.last===key)return;
  screen.last=key;
  const ctx=tx.image.getContext("2d");
  ctx.fillStyle="#101b24";ctx.fillRect(0,0,920,258);
  function label(msg,x,y,px,col,w){
    ctx.fillStyle=col;ctx.font="bold "+px+"px system-ui";ctx.fillText(msg,x,y,w);
  }
  ctx.lineWidth=13;ctx.lineCap="round";
  for(const [color,f] of [["#344453",1],["#50e5cc",Math.max(.001,Math.min(1,speed/(veh.type===2?140:70)))]]){
    ctx.strokeStyle=color;ctx.beginPath();ctx.arc(136,144,105,.79*Math.PI,(.79+1.42*f)*Math.PI);ctx.stroke();
  }
  ctx.textAlign="center";label(speed,136,164,85,"white",158);label("km/h",136,207,24,"#a4c4db",130);
  ctx.textAlign="left";
  label(routeOf(veh.trip).name+"   "+veh.trip.headsign,283,55,36,"#fbd447",588);
  label(pos.atStop||pos.next||"—",283,123,49,"white",593);
  ctx.fillStyle="#334554";ctx.fillRect(283,151,590,7);
  ctx.fillStyle="#50e5cc";ctx.fillRect(283,151,590*clamp(pos.dist/pos.seg.total,0,1),7);
  label(pos.atStop?L2("Stopped","Halt"):remaining+" m",283,220,36,"#50e5cc",280);
  label(fmt(state.t),673,220,39,"#ccdeef",213);
  tx.needsUpdate=true;
}
