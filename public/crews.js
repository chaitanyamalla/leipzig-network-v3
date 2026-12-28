"use strict";
// Vehicle-local metres: +x forward, -y kerb, +z up. All visible crews share
// four solid batches and one contact-shadow batch. No individual scene graph nodes or animation timers.
function prepareCrews(L,inst){
  const mat=new THREE.MeshLambertMaterial(),glow=new THREE.MeshBasicMaterial();
  const box=inst(new THREE.BoxBufferGeometry(1,1,1),mat,380,true);
  const ball=inst(new THREE.SphereBufferGeometry(.5,8,6),mat,320,true);
  const rod=inst(new THREE.CylinderBufferGeometry(.5,.5,1,8).rotateX(Math.PI/2),mat,420,true);
  const fire=inst(new THREE.ConeBufferGeometry(.5,1,7).rotateX(Math.PI/2),glow,120,true);
  const shade=inst(new THREE.CircleBufferGeometry(.5,12),new THREE.MeshBasicMaterial({
    transparent:true,opacity:.22,depthWrite:false,side:THREE.DoubleSide
  }),42,true);
  const batches=[box,ball,rod,fire,shade];
  const base=new THREE.Matrix4(),frame=new THREE.Matrix4(),part=new THREE.Matrix4();
  const pos=new THREE.Vector3(),scale=new THREE.Vector3(),q=new THREE.Quaternion();
  const axis=new THREE.Vector3(0,0,1),delta=new THREE.Vector3(),euler=new THREE.Euler();
  const ink=0x172131,boot=0x191c24,silver=0xbbcbd0,lemon=0xffea37,white=0xf5f6ef;
  const colors=[0xf3371b,0x1d2b40,0xff6611,0xffc600,0x209acb],sides=[-1,1];
  let scenes=0,phone=false;
  const mix=(a,b,f)=>a+(b-a)*f;
  const ramp=(v,a,b)=>clamp((v-a)/(b-a),0,1);
  function ease(t,a,b){
    const f=ramp(t,a,b);return f*f*(3-2*f);
  }
  function place(x=0,y=0,z=0,yaw=0,tilt=0){
    q.setFromEuler(euler.set(0,tilt,yaw,"ZYX"));
    frame.compose(pos.set(x,y,z),q,scale.set(1,1,1)).premultiply(base);
  }
  function emit(mesh,col,x,y,z,w,d,h){
    const i=mesh.count;
    if(i>=mesh.instanceColor.count)return;
    part.compose(pos.set(x,y,z),q,scale.set(w,d,h)).premultiply(frame);
    mesh.setMatrixAt(i,part);
    mesh.instanceColor.setXYZ(i,(col>>16)/255,((col>>8)&255)/255,(col&255)/255);
    mesh.count++;
  }
  function block(col,x,y,z,w,d,h,pitch=0){
    q.setFromAxisAngle(yAxis,pitch);emit(box,col,x,y,z,w,d,h);
  }
  const yAxis=new THREE.Vector3(0,1,0);
  function oval(col,x,y,z,w,d,h){
    q.identity();emit(ball,col,x,y,z,w,d,h);
  }
  function tube(col,x,y,z,X,Y,Z,r){
    delta.set(X-x,Y-y,Z-z);
    const len=delta.length();if(len<.001)return;
    q.setFromUnitVectors(axis,delta.multiplyScalar(1/len));
    emit(rod,col,(X+x)/2,(Y+y)/2,(Z+z)/2,r,r,len);
  }
  function shadow(x,y,w,d){
    q.identity();emit(shade,0x0d1525,x,y,.033,w,d,1);
  }
  function parcel(x,y,z){
    block(0xbc7e42,x,y,z,.35,.44,.28);
    block(0xefd094,x,y,z,.354,.068,.285);
    block(white,x+.07,y+.09,z+.143,.14,.08,.008);
  }
  // Two linked segments per limb. A planted foot travels backwards in the
  // walker's frame and lifts for its return stroke. Hand targets follow tools.
  function worker(k,x,y,yaw,dist,walk,hand,bend=0,partner=false){
    place(x,y,0,yaw);
    shadow(-.052,0,.84,.52);
    const stride=dist*5.25,step=Math.sin(stride)*walk;
    const skin=partner?0xae6943:0xe9a775,coat=colors[k],pants=k===2?coat:ink;
    const hip=.9-.37*bend-.038*Math.abs(step);
    const lean=.26*bend+.035*walk,shoulder=hip+.49-.12*bend;
    oval(pants,0,0,hip,.32,.4,.24);
    oval(coat,lean*.52,0,(hip+shoulder)/2,.36,.48,.64-.1*bend);
    block(coat,lean*.5,0,(hip+shoulder)*.5,.29,.39,.5-.1*bend,lean*1.6);
    block(ink,.02,0,hip+.04,.32,.42,.072);
    const trim=k===1?lemon:k===3?0xdd1719:white;
    if(k<4)block(trim,lean*.75,0,shoulder-.14,.355,.454,.069,lean*1.6);
    if(k<3)block(silver,lean*.25,0,hip+.13,.37,.45,.055,lean*1.6);
    if(k===0){
      block(white,lean*.7-.186,0,shoulder-.065,.022,.085,.23);
      block(white,lean*.7-.188,0,shoulder-.065,.024,.22,.077);
    }
    const head=shoulder+.235;
    oval(skin,lean,0,head,.252,.232,.31);
    oval(0x402c27,lean-.048,0,head+.04,.21,.24,.25);
    oval(skin,lean+.124,0,head-.016,.055,.05,.058);
    for(const s of sides)oval(ink,lean+.114,.047*s,head+.022,.023,.02,.026);
    if(k!==0){
      const hat=k===1?0xffefb5:k===4?ink:coat;
      oval(hat,lean,0,head+.112,k===1?.36:.28,k===1?.34:.27,k===1?.26:.15);
      oval(hat,lean+(k===1?0:.097),0,head+.083,.39,k===1?.38:.23,.04);
      if(k===1){
        block(0x34485a,lean+.126,0,head+.023,.053,.231,.089);
        tube(0xf8bd20,-.22,0,hip,-.22,0,shoulder+.05,.19);
        for(const s of sides)block(boot,lean+.15,s*.147,shoulder-.12,.048,.045,.36);
      }
    }
    for(const s of sides){
      const fy=s*(.11+.045*bend),fx=s*.275*step-.06*bend;
      const foot=.108+.127*walk*Math.max(0,s*Math.cos(stride));
      const kneeX=fx*.5+.086+.215*bend+.075*(foot>.13),kneeZ=(hip+foot)*.5;
      tube(pants,0,s*.105,hip,kneeX,fy,kneeZ,.175);
      tube(pants,kneeX,fy,kneeZ,fx,fy,foot,.148);
      if(k<3)tube(trim,mix(fx,kneeX,.32),fy,mix(foot,kneeZ,.32),mix(fx,kneeX,.49),fy,mix(foot,kneeZ,.49),.157);
      oval(boot,fx+.052,fy,foot-.035,.283,.166,.152);
      const hx=hand?hand[0]:lean-.235*step*s,hy=hand?s*hand[1]:s*.255,hz=hand?hand[2]:hip-.05;
      const ex=(lean+hx)*.5-(hand?.085:.045),ey=.277*s,ez=(shoulder+hz)*.5-(hand?.116:0);
      tube(coat,lean,.2*s,shoulder,ex,ey,ez,.15);
      tube(k<3?coat:skin,ex,ey,ez,hx,hy,hz,.112);
      if(k<3)tube(trim,mix(ex,hx,.52),mix(ey,hy,.52),mix(ez,hz,.52),mix(ex,hx,.74),mix(ey,hy,.74),mix(ez,hz,.74),.121);
      oval(k===0?0x37aee5:k<3?boot:skin,hx,hy,hz,.14,.111,.135);
    }
  }
  // Short acceleration ramps, then a steady pace measured in metres per second.
  function stride(f){
    return f<.1?f*f/.18:f>.9?1-(1-f)*(1-f)/.18:(f-.05)/.9;
  }
  function ambulance(seconds,drop,curb){
    // Pickup and handover traverse the same path in opposite directions.
    const distance=Math.hypot(1.9,curb+.65);
    const travel=distance/1.45+.32;
    const time=drop?seconds:10-seconds;
    const start=drop?.45:10-2.8-travel-1.6;
    const moving=ramp(time,start,start+2.8+travel);
    const out=stride(ramp(time,start,start+2.8)),away=stride(ramp(time,start+2.8,start+2.8+travel));
    const f=time<start+2.8?.04+.28*out:.32+.46*away+.22*ramp(time,start+2.8+travel,start+4.4+travel);
    const x=mix(-2.51,-4.88,out)-1.9*away,y=-.12-away*(curb+.65);
    // Fold the scissor legs at the scene, raise the cot together,
    // then retract the wheels against the ambulance loading deck.
    const low=ease(f,.79,.96),deck=1-out;
    const yaw=.86*ease(f,.29,.54),lift=.19*deck-.395*low;
    const wheelZ=.112-lift+.71*deck;
    place(x,y,0,yaw);shadow(0,0,2.1,.81);
    place(x,y,lift,yaw);
    for(const s of sides){
      tube(silver,-1.12,s*.305,.87,1.12,s*.305,.87,.045);
      tube(lemon,-.94,s*.296,.69,.94,s*.296,.69,.05);
      for(const end of sides){
        tube(silver,-end*.58,s*.26,.67,end*.66,s*.26,.02+wheelZ,.048);
        tube(boot,end*.66,s*.26-.045,wheelZ,end*.66,s*.26+.045,wheelZ,.204);
        tube(silver,end*.86,s*.305,.7,end*.86,s*.305,.89,.036);
      }
    }
    block(0x164460,0,0,.733,1.93,.62,.135);
    block(white,-.69,0,.853,.45,.51,.128,-.12);
    const rise=.036*low;
    oval(0xd89367,-.708,0,1.03+rise,.31,.267,.26);
    oval(0x51332b,-.79,0,1.027+rise,.195,.27,.25);
    for(const s of sides)oval(ink,-.697,s*.053,1.155+rise,.016,.034,.014);
    oval(0x1f93ba,.163,0,.91+rise*.33,1.55,.593,.376);
    for(const p of [-.25,.48])block(ink,p,0,1.069+rise*.4,.078,.405,.036);
    for(const s of sides){
      const off=1.36*s,px=x+off*Math.cos(yaw),py=y+off*Math.sin(yaw);
      // The leading medic moves alongside the cot as it slides on board.
      const shift=s>0?1-ease(f,.29,.55):0;
      worker(0,px-shift*(1.44+.84*deck),py-shift*1.41,s<0?yaw:Math.PI+yaw-shift*1.55,
        (drop?1:-1)*s*(2.37*out+away*distance),Math.min(1,12*moving,12*(1-moving)),
        [.31,.265,.88+lift],low*.85,s>0);
    }
    place(-3.34,0,0);
    block(0x142538,0,0,1.64,.075,1.74,1.62);
    for(const s of sides){
      block(white,-.448,s*.935,1.69,.96,.082,1.77);
      block(0xe82c19,-.448,s*.935,1.38,.965,.088,.24);
      block(ink,-.45,s*.935,2.088,.61,.094,.54);
    }
    return [x-1.07*deck,y];
  }
  function engine(t,seconds,curb){
    const deploy=ease(t,0,.07)*(1-ease(t,.93,1));
    const x=-1.85+1.86*deploy,y=-1.62-(curb-2.04)*deploy;
    const tx=5.36,ty=-curb+.13,a=Math.atan2(ty-y,tx-x);
    const extinguish=ease(t,.42,.81),burn=1-extinguish;
    const water=ease(t,.06,.085)*(1-ease(t,.81,.88));
    const sway=.15*Math.sin(seconds*1.35);
    const walk=Math.sin(Math.PI*deploy);
    worker(1,x,y,a,deploy*2.7,walk,[.51,.113,1.21+sway],.27);
    worker(1,x-1.24,y-.32,a,deploy*2.8+.6,walk,[.41,.138,1.03],.43,true);
    place();
    let px=-3.7,py=-1.13,pz=.72;
    for(let i=1;i<=16;i++){
      const u=i/16,xx=mix(-3.7,x-1.02,u)-Math.sin(u*Math.PI)*.74;
      const yy=mix(-1.13,y-.32,u)-Math.sin(u*2*Math.PI)*.42;
      const zz=.076+.65*(1-ramp(u,0,.24))+.951*ease(u,.56,1);
      tube(0xf4cb35,px,py,pz,xx,yy,zz,.079);
      px=xx;py=yy;pz=zz;
    }
    const nx=x+.8*Math.cos(a),ny=y+.8*Math.sin(a),nz=1.28+sway;
    tube(lemon,px,py,pz,nx-.36,ny,nz-.08,.078);
    tube(ink,nx-.5,ny,nz-.12,nx,ny,nz,.112);
    tube(silver,nx-.15,ny,nz-.035,nx,ny,nz,.14);
    // Small roadside container fire. The stream describes a ballistic arc.
    block(0x33474a,tx,ty,.57,1.42,.84,.96);
    block(ink,tx,ty,1.07,1.54,.92,.11);
    for(const s of sides)for(const e of sides)oval(boot,tx+s*.535,ty+e*.29,.113,.22,.123,.22);
    if(burn>.008)for(let i=0;i<11;i++){
      const wave=seconds*6+i*1.89,h=burn*(1.46+.47*Math.sin(wave)+.31*Math.sin(wave*1.6));
      const X=tx+.57*Math.sin(i*3.82),Y=ty+.34*Math.cos(i*2.22);
      q.setFromAxisAngle(yAxis,.24*Math.sin(wave));
      emit(fire,i%2?0xff6815:0xffb415,X,Y,1.08+h*.48,.59*burn,.55*burn,h);
      emit(fire,0xffed63,X,Y-.1,1.05+h*.25,.49*burn,.48*burn,h*.56);
    }
    const smoke=1-ease(t,.76,.93);
    if(smoke>.01)for(let i=0;i<7;i++){
      const f=(i/7+seconds*.37)%1,r=(.52+1.15*f)*(1-f*f)*smoke;
      oval(burn>.32?0x525861:0xc2ced0,tx+f*f*1.5+.24*Math.sin(i),ty+.23*Math.cos(i),1.24+burn*.78+3.46*f,r,r,r*1.17);
    }
    if(water>.01){
      const X=tx+.5*Math.sin(seconds*1.51),Y=ty+.25*Math.cos(seconds*2);
      px=nx;py=ny;pz=nz;
      for(let i=1;i<=14;i++){
        const u=i/14*water,xx=mix(nx,X,u),yy=mix(ny,Y,u),zz=mix(nz,1.15,u)+u*(1-u)*3.34;
        tube(0x9fe5ff,px,py,pz,xx,yy,zz,.062+.039*u);
        px=xx;py=yy;pz=zz;
      }
      for(let i=0;i<(phone?12:24);i++){
        const f=(seconds*2.09+i*.381)%1;
        oval(0xd8f6ff,px+f*.79*Math.cos(i*2),py+f*.69*Math.sin(i*2),pz+f*(1.93-2.69*f),.073,.072,.126);
      }
    }
    return [2.81,-curb+.3];
  }
  function waste(t,curb){
    const roll=ease(t,.06,.34)-ease(t,.69,.97);
    const up=ease(t,.36,.53)-ease(t,.575,.68);
    const tip=ease(t,.445,.545)-ease(t,.565,.64);
    const x=-5.04+.36*roll,y=mix(-curb-.35,-.19,roll);
    const tilt=tip*2.29;
    // Rotate about the pickup bar near the rim, leaving the wheels free.
    const z=1.02+up*1.23;
    place();shadow(x,y,.8,.69);
    place(x,y,z,0,tilt);
    block(0x286b55,0,0,-.415,.66,.6,.81);
    block(0x194336,0,0,-.82,.565,.57,.125);
    block(0x102c2c,0,0,.005,.68,.615,.042);
    block(0x9cdad0,-.334,0,-.32,.012,.235,.159);
    for(const s of sides){
      tube(boot,-.174,s*.244,-.884,-.174,s*.331,-.884,.232);
      tube(silver,-.39,s*.235,0,-.32,s*.235,-.18,.038);
    }
    tube(boot,-.39,-.27,0,-.39,.27,0,.046);
    const flap=tip*1.67;
    block(0x3a966e,.34-.35*Math.cos(flap),0,.064+.35*Math.sin(flap),.72,.647,.075,flap);
    place();
    if(roll>.96)for(const s of sides)tube(silver,-4.28,s*.41,.72,x+.22,y+s*.31,z-.09,.074);
    if(tip>.72)for(let i=0;i<3;i++){
      const f=(t*31+i/3)%1;
      oval(i===1?0x5c81a1:0x454451,-4.18+.19*f,y+i*.185-.2,2.52-f*.94,.31,.25,.29);
    }
    const move=Math.sin(Math.PI*roll);
    const reach=1-ease(up,0,.42);
    worker(2,x-.89-.22*(1-reach),y,0,roll*curb,move,[.18+.31*reach,.233,.94+.15*reach],.18);
    worker(2,-4.03,-1.69,Math.PI-.81,0,0,[.38,.22,1.22+.16*up],.13,true);
    return [-4.3,-1.32];
  }
  function delivery(seconds,duration,c,X,Y,a,door){
    // Ground coordinates preserve the facade position even when the van
    // uses a different lateral lane offset after a tile reload.
    const p=maplibregl.MercatorCoordinate.fromLngLat({lng:door[0]/C_KX,lat:door[1]/C_KY});
    const G=CITYLOOK.traffic.G,dx=(p.x-G.x)/G.m-X,dy=(G.y-p.y)/G.m-Y;
    const x=dx*Math.cos(a)+dy*Math.sin(a),y=dy*Math.cos(a)-dx*Math.sin(a);
    let angle=door[2]-a;
    if(Math.cos(angle)<0)angle+=Math.PI;
    const sx=Math.sin(angle),cy=Math.cos(angle);
    // The local positive y axis points out from the wall.
    place(x,y,0,angle);
    block(0x31363d,0,.065,1.135,1.42,.16,2.27);
    block(0x724b34,0,.155,1.101,1.13,.061,2.155);
    block(0x263e50,0,.198,1.623,.905,.044,.742);
    block(0xa6c0c6,-.21,.223,1.628,.412,.012,.67);
    block(0xc8b392,.386,.215,1.032,.17,.07,.045);
    block(silver,.735,.105,1.31,.158,.158,.24);
    block(0xa4a4a1,0,.28,.078,1.57,.52,.153);
    const ex=x-1.14*sx,ey=y+1.14*cy;
    const dist=Math.hypot(ex+1.03,ey+1.73),heading=Math.atan2(ey+1.73,ex+1.03);
    // Use the actual parked position. Spare time is spent at the door.
    const leg=Math.min((duration-2.6)/2,dist/1.72+.35);
    const t=seconds<leg+.4?.035+.381*ramp(seconds,.4,.4+leg):
      seconds>duration-leg-.4?.626+.341*ramp(seconds,duration-leg-.4,duration-.4):
      .416+.21*ramp(seconds,leg+.4,duration-leg-.4);
    const out=stride(ramp(t,.035,.416)),back=stride(ramp(t,.626,.967)),u=out-back;
    const unload=ease(t,.44,.536),stand=ease(t,.54,.619);
    const px=mix(-1.03,ex,u),py=mix(-1.73,ey,u);
    const approach=angle-Math.PI/2;
    const turn=Math.atan2(Math.sin(approach-heading),Math.cos(approach-heading));
    const yaw=heading+turn*ease(t,.32,.412)+(Math.PI-turn)*ease(t,.585,.646);
    const moving=Math.min(1,Math.sin(Math.PI*u)*3.2);
    const ph=1.025-.735*unload;
    worker(c.fleet,px,py,yaw,(out+back)*dist,moving,t<.54?[.424,.237,ph]:null,unload-stand);
    if(t<.536){place(px,py,0,yaw);parcel(.429,0,ph)}
    else {place(x,y,0,angle);parcel(0,.71,.29)}
    return [px,py];
  }
  return {
    begin(small){
      phone=small;scenes=0;
      for(const m of batches)m.count=0;
    },
    draw(c,x,y,a,z,gx,gy,k){
      if(!c.parked||c.leg>c.unit.last)return;
      const X=gx+x*k,Y=gy+y*k,focus=fleetWatch?.unit===c.unit;
      if(scenes>=(phone?2:5)||(!focus&&VIEW.ppm(X,Y)<(phone?9:6)))return;
      const {i,left}=Dispatch.sample(c.unit);
      if(!left||i!==c.leg)return;
      const duration=c.unit.stops.get(i),elapsed=duration-left,t=elapsed/duration;
      const curb=clamp(c.ln.hw-c.lane-(c.shift||0)+1.16,2.5,5);
      base.makeRotationZ(a).scale(scale.setScalar(k)).setPosition(X,Y,z*k);
      const kind=c.fleet;
      let target;
      if(kind===0)target=ambulance(elapsed,i===c.unit.last,curb);
      if(kind===1)target=engine(t,elapsed,curb);
      if(kind===2)target=waste(t,curb);
      if(kind>=3){
        const door=c.unit.jobs.find(j=>j[0]===i)?.[2];
        if(!door)return;
        target=delivery(elapsed,duration,c,x,y,a,door);
      }
      scenes++;
      if(focus){
        const [u,v]=target;
        c.crew=[x+u*Math.cos(a)-v*Math.sin(a),y+u*Math.sin(a)+v*Math.cos(a)];
      }
    },
    finish(){for(const m of batches)sendInstances(m,m.count)},
    get count(){return scenes},
    batches
  };
}
