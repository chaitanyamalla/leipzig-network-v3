"use strict";
// One street-space irradiance texture shared by all pavement and rail passes.
// Vehicles and fixtures use metres in CITYLOOK.s.G, independent of screen tilt.
const NIGHT={
  cars:[],transit:[],bridges:[], frame:-1,
  uniforms:{uRoadGlow:{value:null},uGlowFrame:{value:new THREE.Vector4()}},
  init(){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=phoneish()?384:640;
    this.ctx=canvas.getContext('2d',{alpha:false});
    const tex=this.uniforms.uRoadGlow.value=new THREE.CanvasTexture(canvas);
    tex.generateMipmaps=false;tex.minFilter=THREE.LinearFilter;
    const sprite=(lamp)=>{
      const s=document.createElement('canvas');s.width=128;s.height=64;
      const ctx=s.getContext('2d');
      const pixels=ctx.createImageData(128,64);
      for(let j=0;j<64;j++)for(let i=0;i<128;i++){
        const x=(i+.5)/128,y=(j+.5)/32-1;
        const beam=t=>Math.exp(-((y-t)**2)/(.035+.28*x*x));
        const v=lamp?Math.max(0,1-Math.hypot(2*x-1,y))**1.8:
          (beam(.16)+beam(-.16))*.67*Math.min(1,x*15)*(1-x)**1.5;
        pixels.data.set(lamp?[255,185,96,185*v]:[226,239,255,215*v],4*(128*j+i));
      }
      ctx.putImageData(pixels,0,0);return s;
    };
    this.lamp=sprite(true);this.beam=sprite(false);
  },
  fixtures(G,T){
    if(!BRIDGES.O||!BRIDGES.recessed)return;
    const B=BRIDGES.O,k=B.m/G.m,ox=(B.x-G.x)/G.m,oy=(G.y-B.y)/G.m;
    this.bridges=[];
    for(const it of BRIDGES.recessed){
      if(it.b!==21||it.k==='rail'||it.w<4)continue;
      const [a,b]=it.xy,dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
      if(len<9)continue;
      const n=Math.ceil(len/28);
      for(let i=0;i<n;i++)for(const side of [-1,1]){
        const t=(i+.5)/n,w=side*(it.w/2-.28);
        const x=ox+k*(a[0]+dx*t-dy*w/len),y=oy+k*(a[1]+dy*t+dx*w/len);
        if(Math.hypot(x-T.cx,y-T.cy)>450)continue;
        const z=it.p[0][2]*(1-t)+it.p[1][2]*t;
        this.bridges.push([x,y,Math.atan2(dy,dx)-side*Math.PI/2,z,it.d]);
      }
    }
    this.bridges.sort((a,b)=>Math.hypot(a[0]-T.cx,a[1]-T.cy)-Math.hypot(b[0]-T.cx,b[1]-T.cy));
    this.bridges.length=Math.min(48,this.bridges.length);
    T.lamps.unshift(...this.bridges.map(([x,y,a,z])=>[x,y,a,z,1]));
    if(T.lamps.length>400)T.lamps.length=400;
  },
  paint(T,z){
    const U=this.uniforms.uGlowFrame.value;
    if(!atm.lightsOn||z<15.9){U.w=0;return;}
    if(!this.ctx)this.init();
    const now=performance.now();
    if(U.w&&now-this.frame<32&&Math.abs(T.cx-U.x)<20&&Math.abs(T.cy-U.y)<20)return;
    this.frame=now;
    const ctx=this.ctx,N=ctx.canvas.width,size=clamp(280*2**(18-z),150,520),k=N/size;
    U.set(T.cx,T.cy,1/size,Math.max(.35,atm.night));
    ctx.resetTransform();ctx.globalCompositeOperation='source-over';ctx.fillStyle='#000';ctx.fillRect(0,0,N,N);
    ctx.globalCompositeOperation='lighter';
    const project=(x,y,a,sprite,len,w,offset)=>{
      x-=T.cx;y-=T.cy;
      if(Math.max(Math.abs(x),Math.abs(y))>size/2+len)return;
      const c=Math.cos(a)*k,s=Math.sin(a)*k;
      ctx.setTransform(c,-s,-s,-c,N/2+x*k,N/2-y*k);
      ctx.drawImage(sprite,offset,-w/2,len,w);
    };
    for(const [x,y,a] of T.lamps)project(x,y,a,this.lamp,22,25,-8);
    for(const [x,y,a] of this.cars)project(x,y,a,this.beam,17,8,1.8);
    for(const [x,y,a] of this.transit)project(x,y,a,this.beam,25,10,0);
    this.uniforms.uRoadGlow.value.needsUpdate=true;
  }
};

// Mirror a compact set of riverside window columns and actual bridge bulbs.
// Intersect the ray to each virtual light with its local water plane. Break
// the reflected image into ripples in metres so it stays put during a pan.
function createGlints(L,base){
  const u=L.u;
  u.uLights={value:0};
  const mat=new THREE.ShaderMaterial({...base,uniforms:u,transparent:true,
    side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
    vertexShader:`
    uniform vec3 uCam;
    varying vec2 coord,world;
    varying float power;
    void main(){
      vec4 source=instanceMatrix[3];
      float depth=instanceMatrix[0].x;
      power=instanceMatrix[1].y;
      vec2 delta=source.xy-uCam.xy;
      float dist=max(.01,length(delta));
      vec2 dir=delta/dist;
      float t=clamp((uCam.z+depth)/max(.1,uCam.z+2.*depth+source.z),0.,1.);
      coord=uv*2.-1.;
      float extent=clamp((source.z+depth)*.75,3.,13.);
      world=uCam.xy+delta*t+dir*coord.y*extent+vec2(-dir.y,dir.x)*coord.x*2.35;
      gl_Position=projectionMatrix*vec4(world,-depth,1.);
    }`,
    fragmentShader:`
    uniform float uLights,uT;
    uniform vec2 uOff;
    varying vec2 coord,world;
    varying float power;
    ${WATER_NOISE}
    void main(){
      vec2 q=world+uOff;
      float ripple=wn(q*vec2(2.4,4.2)+vec2(.55,-.7)*uT);
      float bend=wn(q*1.6+uT*.35)-.5;
      float x=abs(coord.x+bend*.48);
      float envelope=pow(1.-abs(coord.y),1.6)*(1.-smoothstep(.0,.82,x));
      float flash=smoothstep(.35,.76,ripple);
      float shine=(.08+flash*.83)*envelope*(.4+exp(-x*6.));
      gl_FragColor=vec4(vec3(1.,.66,.29)*shine*uLights*power,1.);
    }`});
  L.glints=new THREE.InstancedMesh(new THREE.PlaneBufferGeometry(1,1),mat,160);
  L.glints.count=0;L.glints.frustumCulled=false;L.glints.renderOrder=3.5;
  L.scene.add(L.glints);
  L.glintMatrix=new THREE.Matrix4();
}
function updateGlints(L,o,m0,gx,gy,k){
  const mesh=L.glints,G=CITYLOOK.s.G;
  mesh.visible=atm.lightsOn&&!atm.snow&&map.getZoom()>15.5;
  if(!mesh.visible)return;
  L.u.uLights.value=Math.max(.22,atm.night);
  let count=0;
  const add=(x,y,h,d,strength)=>{
    if(count>=mesh.instanceMatrix.count)return;
    mesh.setMatrixAt(count++,L.glintMatrix.makeScale(d,strength,1).setPosition(x,y,h));
  };
  if(G)for(const [x,y,a,z,d] of NIGHT.bridges){
    add((G.x-o.x)/m0+(x+1.25*Math.cos(a))*G.m/m0,(o.y-G.y)/m0+(y+1.25*Math.sin(a))*G.m/m0,z+6.38,d,1.3);
  }
  const key=[WATER.key,SURVEY.stats.loaded,Math.round(gx/70),Math.round(gy/70)].join();
  if(key!==L.windowKey){
    L.windowKey=key;
    const windows=[],seen=new Set();
    for(const [x,y,d] of WATER.banks){
      if(Math.abs(x*k+gx)>240||Math.abs(y*k+gy)>240)continue;
      const [X,Y]=localKX(WATER.G,x,y);
      let nearest=null,r=33;
      for(const b of SURVEY.chunks.get(Math.floor(X/300)+","+Math.floor(Y/300))||[]){
        if(b.height<6)continue;
        const u=clamp(X,b.x0,b.x1),v=clamp(Y,b.y0,b.y1),distance=Math.hypot(u-X,v-Y);
        if(distance<r){nearest=[u,v,b.height];r=distance;}
      }
      if(!nearest)continue;
      const [u,v,h]=nearest,id=Math.round(u/5)+','+Math.round(v/5);
      if(seen.has(id))continue;
      seen.add(id);
      const [px,py]=mercLocal(WATER.G,u/C_KX,v/C_KY);
      windows.push([px,py,Math.min(18,h)*(.33+.44*hash2(Math.round(x),Math.round(y),91)),d]);
    }
    L.windows=windows.sort((a,b)=>Math.hypot(a[0]*k+gx,a[1]*k+gy)-Math.hypot(b[0]*k+gx,b[1]*k+gy)).slice(0,phoneish()?50:100);
  }
  for(const [x,y,h,d] of L.windows)add(x*k+gx,y*k+gy,h,d,.72);
  sendInstances(mesh,count);
}

// Small emissive lenses on the moving fleet. Reuse the car transforms,
// including the simplified models at distance. Parked cars stay dark.
function carLights(L){
  const lamps=L.carM.map((cars,i)=>{
    const K=CAR_KIND[KINDS3[i%3]],parts=[];
    for(const s of [-1,1]){
      parts.push([G3.box(.12,.31,.14,K.len-.03,s*(K.y-.3),i%3===2?.74:.66),[1,.98,.89]]);
      parts.push([G3.box(.12,.26,.15,-K.len+.02,s*(K.y-.25),.78),[1,.045,.02]]);
    }
    const mesh=new THREE.InstancedMesh(mergeParts(parts),new THREE.MeshBasicMaterial({vertexColors:true}),1);
    mesh.instanceMatrix=cars.instanceMatrix;mesh.frustumCulled=false;mesh.visible=false;
    L.scene.add(mesh);return mesh;
  });
  return lamps;
}

// Camera-facing halo, depth tested at the fixture to avoid lighting through walls.
function lampHalo(inst){
  return inst(new THREE.PlaneBufferGeometry(1,1),new THREE.ShaderMaterial({
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,
    uniforms:{screen:{value:new THREE.Vector2()}},
    vertexShader:`
      uniform vec2 screen;
      varying vec2 offset;
      void main(){
        vec4 c=projectionMatrix*modelMatrix*instanceMatrix*vec4(1.25,0.,6.28,1.);
        offset=uv*2.-1.;
        c.xy+=offset*min(1.8*screen.y,26.*c.w)/screen;
        gl_Position=c;
      }`,
    fragmentShader:`
      varying vec2 offset;
      void main(){
        float d=length(offset);
        gl_FragColor=vec4(vec3(1.,.79,.49)*(exp(-d*d*110.)+.32*exp(-d*4.5)),1.);
      }`
  }),400);
}
