"use strict";
// Two local, fictional sides. Each possession is a short scripted sequence.
// Coordinates are metres on the pitch, in the landmark's own frame.
window.Match=(()=>{
  const strip=document.createElement("section");
  strip.id="matchStrip";strip.hidden=true;
  strip.innerHTML='<span class="home">West</span><strong></strong><span class="away">Ost</span><small></small><button class="view"></button><button class="exit">×</button>';
  document.body.append(strip);
  const score=strip.querySelector("strong"),status=strip.querySelector("small"),view=strip.querySelector(".view");
  const formation=[[-49,0],[-31,-23],[-34,-8],[-34,8],[-30,23],[-12,-14],[-16,2],[-8,16],[-1,-23],[-1,0],[-1,24]];
  // time, player in possession, x, y, height of incoming pass
  const play=[[0,9,0,0,0],[1,6,-9,3,0],[3,6,-4,4,0],[4.4,5,0,-13,.5],
    [6.8,5,9,-14,0],[8.2,8,19,-24,.25],[11.3,8,33,-22,0],[13.2,7,27,6,2.4],
    [15.2,7,33,9,0],[16.4,10,40,18,.5],[18.6,10,44,13,0],[19.85,9,41,1,1.3],
    [21.4,9,45,-1,0],[22,-1,53.35,2.35,.76],[22.75,-1,53.6,2.54,.18],[24,-1,53.6,2.54,0]];
  let full=false,box,origin,bearing,target,tracking=false,lastFrame=0;
  function locationAt(x,y){
    const [u,v]=box.u;
    return new maplibregl.MercatorCoordinate(origin.x+(box.c[0]+u*x-v*y)*origin.m,
      origin.y-(box.c[1]+u*y+v*x)*origin.m).toLngLat();
  }
  function track(dt,ts){
    if(strip.hidden||!tracking||full||!target||map.isMoving()||ts-lastFrame<40)return;
    const c=map.getCenter(),d=c.distanceTo(target);
    if(d<.08)return;
    const f=1-Math.exp(-Math.min((ts-lastFrame)/1000,.13)*3.8);
    lastFrame=ts;
    map.jumpTo({center:[lerp(c.lng,target.lng,f),lerp(c.lat,target.lat,f)]});
  }
  map.on("dragstart",()=>{if(!strip.hidden){tracking=false;view.textContent=L2("Follow","Folgen")}});

  map.on("moveend",()=>{
    if(!strip.hidden&&!map.isMoving()&&box&&
       (map.getZoom()<=16.3||map.getCenter().distanceTo(locationAt(0,0))>390))close();
  });
  function geometry(){
    const L=LANDS.data?.arena;
    if(!L)return false;
    if(!box){
      box=boxOf(L.b.p[0][0]);
      origin=mercOrigin(...L.o);
      bearing=-Math.atan2(box.u[1],box.u[0])*180/Math.PI;
    }
    return true;
  }
  function focus(){
    if(!geometry())return;
    const center=full||!target?locationAt(0,0):target;tracking=true;
    const portrait=innerWidth<innerHeight;
    const factor=Math.min(innerWidth/(portrait?100:156),innerHeight/(portrait?184:121));
    map.easeTo({center,bearing:bearing+(portrait?90:0),pitch:full?9:32,zoom:Math.log2(48900*factor)+(full?0:1.55),duration:640});
    view.textContent=full?L2("Closer","Näher"):L2("Wide","Total");
  }
  function open(){
    if(!geometry()){exToast(L2("Stadium loading","Stadion lädt"));return}
    if(EX.on)stopExplore();
    deselect();map.stop();full=false;strip.hidden=false;document.body.classList.add("matchOn");
    strip.querySelector(".exit").ariaLabel=L2("Leave match","Spiel verlassen");
    if(state.speed!==1){state.speed=1;$("speed").value="1"}
    if(!state.playing)$("play").click();
    focus();
  }
  function close(){
    if(strip.hidden)return;
    strip.hidden=true;target=null;tracking=false;
    document.body.classList.remove("matchOn");
    LANDS.meshes.get("arena")?.geometry.setDrawRange(0,Infinity);
    repaint();
  }
  strip.querySelector(".exit").onclick=close;
  view.onclick=()=>{full=tracking?!full:false;focus()};
  window.addEventListener("keydown",e=>{if(e.key==="Escape")close()});
  window.addEventListener("citysearch",close);
  $("camera").addEventListener("change",close);
  window.addEventListener("resize",()=>{if(!strip.hidden)focus()});
  function setup(M){
    const group=new THREE.Group();
    group.position.set(...box.c,2.25);group.rotation.z=-bearing*Math.PI/180;
    M.add(group);
    const mat=new THREE.MeshLambertMaterial();
    const marker=new THREE.Mesh(new THREE.RingBufferGeometry(.88,1.08,24),
      new THREE.MeshBasicMaterial({color:0xffdd37,side:THREE.DoubleSide}));
    marker.frustumCulled=false;group.add(marker);
    function batch(g,n){
      const m=new THREE.InstancedMesh(g,mat,n);
      m.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(3*n),3);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.frustumCulled=false;group.add(m);return m;
    }
    const body=batch(new THREE.BoxBufferGeometry(1,1,1),270);
    const round=batch(new THREE.SphereBufferGeometry(.5,8,6),70);
    const m=new THREE.Matrix4(),v=new THREE.Vector3(),s=new THREE.Vector3(),q=new THREE.Quaternion(),e=new THREE.Euler();
    function piece(mesh,x,y,z,w,d,h,col,yaw=0,tilt=0){
      const i=mesh.count++;
      q.setFromEuler(e.set(0,tilt,yaw,"ZYX"));
      mesh.setMatrixAt(i,m.compose(v.set(x,y,z),q,s.set(w,d,h)));
      mesh.instanceColor.setXYZ(i,(col>>16)/255,((col>>8)&255)/255,(col&255)/255);
    }
    function player(x,y,yaw,kit,skin,phase,speed,keeper){
      const c=Math.cos(yaw),r=Math.sin(yaw),stride=Math.sin(phase)*speed;
      const bob=Math.abs(stride)*.07,shorts=kit===0xf1373a?0xffffff:0x172845;
      piece(round,x,y,.01,.95,.65,.025,0x366438,yaw);
      piece(body,x,y,1.29+bob,.36,.56,.67,kit,yaw,.12);
      piece(body,x,y,.91+bob,.32,.49,.25,shorts,yaw);
      piece(round,x+.074*c,y+.074*r,1.78+bob,.356,.342,.394,skin);
      piece(round,x+.061*c,y+.061*r,1.904+bob,.36,.35,.19,0x362727);
      for(const side of [-1,1]){
        const a=stride*side*.66,leg=Math.sin(a);
        const limb=(u,b,z,w,h,color,angle)=>piece(body,x+u*c-b*r,y+u*r+b*c,z,w,w,h,color,yaw,angle);
        limb(leg*.19,.14*side,.69+bob,.184,.42,shorts,-a);
        limb(leg*.56,.14*side,.32+bob,.129,.48,kit,-a);
        limb(leg*.74+.062,.14*side,.092+bob,.174,.26,0x171b27,Math.PI/2);
        limb(-.22*leg,.332*side,1.33+bob,.151,.44,kit,a);
        limb(-.39*leg+.084,.362*side,1.085+bob,.115,.296,keeper?0xffffff:skin,a-.55);
      }
    }
    return {group,body,round,piece,player,marker};
  }
  const lerp=(a,b,t)=>a+(b-a)*t;
  function draw(M,x,y){
    if(M.noRoof)M.geometry.setDrawRange(0,strip.hidden?Infinity:M.noRoof);
    const near=map.getZoom()>16.3&&Math.hypot(x,y)<440;
    if(!near){if(M.game)M.game.group.visible=false;return}
    if(!geometry())return;
    const game=M.game??=setup(M),{body,round,piece,player}=game;
    game.group.visible=true;
    game.marker.visible=!strip.hidden;
    const stamp=Math.floor(state.t*(phoneish()?20:30));
    if(stamp===game.stamp&&(strip.hidden||target))return;
    game.stamp=stamp;body.count=round.count=0;
    const t=state.t%24,attack=Math.floor(state.t/24)%4,dir=attack%2?-1:1,wing=attack<2?1:-1;
    const goal=attack!==1;
    let j=0;while(play[j+1][0]<=t)j++;
    const a=play[j],b=play[j+1],f=(t-a[0])/(b[0]-a[0]);
    const px=k=>!goal&&k[1]===-1?48.8:k[2];
    const bx=lerp(px(a),px(b),f),by=lerp(a[3],b[3],f);
    const z=.2+4*f*(1-f)*b[4];
    const flow=Math.min(1,t/19)*Math.min(1,(24-t)/2.3);
    for(const team of [1,-1])for(let n=0;n<11;n++){
      const home=team===dir;
      let [X,Y]=formation[n];
      if(n===0){
        X*=team;Y=clamp(by*.21,-2.8,2.8);
        if(team<0&&t>21.3)Y=lerp(Y,goal?-1.5:2.35,Math.min(1,(t-21.3)*2.1));
      }else{
        X=X*team+(team===1?38:10)*flow;
        Y+=Math.sin(t*.83+n)*1.82+by*.12;
        if(team===1){
          // Run into space before the pass arrives, then rejoin formation.
          let weight=0,target;
          for(const k of play)if(k[1]===n){
            const w=Math.max(0,1-Math.abs(t-k[0])/4);
            if(w>weight){weight=w;target=k}
          }
          if(a[1]===n&&b[1]===n){X=bx-.53;Y=by}
          else if(target){X=lerp(X,target[2]-.53,weight);Y=lerp(Y,target[3],weight)}
        }
      }
      const yaw=Math.atan2(wing*(by-Y),dir*(bx-X));
      const kit=!n?(home?0xffbe13:0x38d295):home?0xf1373a:0x1862f0;
      player(X*dir,Y*wing,yaw,kit,[0xba7354,0x76442e,0xf2bc91][n%3],t*9.4+n*1.52,n?(.42+.45*flow):.2,!n);
    }
    game.marker.position.set(bx*dir,by*wing,.06);
    piece(round,bx*dir,by*wing,.035,.61,.51,.035,0x293d32);
    piece(round,bx*dir,by*wing,z+.1,.51,.51,.51,0xffffff);
    for(const m of [body,round]){m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true}
    if(!strip.hidden){
      target=locationAt(dir*bx*.96,wing*by*.92);
      const n=attack+(t>=22?1:0),value=Math.ceil(n/2)+" – "+(n>=4?1:0);
      if(score.textContent!==value)score.textContent=value;
      const msg=t>21.96?(goal?L2("Goal!","Tor!"):L2("Save","Parade")):L2("Sim","Sim")+" · "+Math.floor((attack*24+t)*90/96)+"′";
      if(status.textContent!==msg)status.textContent=msg;
    }
  }
  return {open,close,draw,track};
})();
