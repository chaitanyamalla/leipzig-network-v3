"use strict";
// Architecture is batched into the measured building mesh. All distances in
// this file are metres. Detail follows individual wall planes, never a box
// enclosing the building. Applied ornament is an interpretation.
const ARCH={
  solids:{},objects:{},places:[],
  profiles:{
    peters:[5,'ac8e73','46505b'],church:[5,'c5ae91','535966'],
    gohlis:[6,'f1cd80','9d5b44'],palace:[6,'e0c197','795149'],
    schiller:[0,'eee5d1','97523d'],mendelssohn:[1,'dfc697','575158'],
    kongress:[6,'b16a4d','505965'],passage:[6,'d6c6ad','636260'],
    civic:[6,'c8b49b','66595a'],tower:[7,'ac7459','4b585c'],block:[1]
  },
  materials:{brick:'a65e48',stone:'bba992',limestone:'d9cbb4',plaster:'e4d7bb',concrete:'b6b4ae',
    red:'ab5240',grey:'726e6b',brown:'846047',black:'47464a',white:'ece8db',yellow:'edd298',green:'557d71'},
  rgb(s){
    const hex=this.materials[s]||s;
    return /^#?[a-f\d]{6}$/i.test(hex)?hex.replace('#','').match(/../g).map(v=>parseInt(v,16)/255):null;
  },
  surface([type,material,paint,tiles]){
    const [sid,wall,roof]=this.profiles[type];
    return {type,sid:material==='glass'?4:sid,wall:this.rgb(paint)||this.rgb(material)||this.rgb(wall),roof:this.rgb(tiles)||this.rgb(roof)};
  },
  // Local coordinates along the facade and along its outward normal.
  frame(p,ix){
    const a=p[ix[0]],b=p[ix[1]],c=p[ix[2]];
    const nx=(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]);
    const ny=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
    const n=Math.hypot(nx,ny);
    if(n<.01)return;
    const dx=-ny/n,dy=nx/n,along=q=>(q[0]-a[0])*dx+(q[1]-a[1])*dy;
    let min=0,max=0,base=Infinity,top=-Infinity;
    for(const i of ix){
      const u=along(p[i]);
      min=Math.min(min,u);max=Math.max(max,u);base=Math.min(base,p[i][2]);top=Math.max(top,p[i][2]);
    }
    let eave=top;
    for(const i of ix)if(p[i][2]>base+.65)eave=Math.min(eave,p[i][2]);
    return {base,eave,length:max-min,u:q=>along(q)-min,
      at:(u,z,d)=>[a[0]+(min+u)*dx+d*dy,a[1]+(min+u)*dy-d*dx,z]};
  },
  relief({base,eave:h,length:L,at},profile,wall,quad){
    if(L<2.1||h-base<3.1||base>1||profile.sid===4)return;
    const {type,sid}=profile,church=sid===5, palace=type==='gohlis'||type==='palace';
    const trim=palace?[.98,.93,.8]:wall.map(x=>Math.min(1,x*1.12+.015));
    const shade=wall.map(x=>x*.7),stone=[.45,.42,.4];
    // Front, return faces and projecting ledge.
    const band=(l,r,b,t,d,col,ends=false)=>{
      const A=at(l,b,d),B=at(r,b,d),C=at(r,t,d),D=at(l,t,d);
      quad(A,B,C,D,col);
      quad(D,C,at(r,t,0),at(l,t,0),trim);
      if(ends){
        quad(at(l,b,0),A,D,at(l,t,0),shade);
        quad(B,at(r,b,0),at(r,t,0),C,shade);
      }
    };
    band(0,L,base,base+.55,.075,stone);
    band(0,L,h-.46,h-.3,.105,shade);
    band(0,L,h-.3,h-.045,.21,trim);
    if(type==='block'&&h>5.8)band(0,L,3.55,3.8,.12,trim);
    if(type==='tower'){
      for(let z=4;z<h-1;z+=5)band(0,L,z,z+.24,.15,trim);
      return;
    }
    const spacing=church?4.6:sid===6?4:sid===0?3.2:2.7;
    const bays=Math.max(1,Math.round(L/spacing));
    if(church||palace||type==='kongress'||type==='schiller'){
      const timber=type==='schiller',w=church?.28:timber?.075:.16;
      for(let i=0;i<=bays;i++){
        const u=Math.min(L-w,Math.max(w,i*L/bays));
        band(u-w,u+w,.55,h-.34,church?.42:.125,timber?[.35,.24,.18]:trim,true);
        if(church&&h>8){
          band(u-w,u+w,.45,h*.41,.69,wall,true);
          band(u-w,u+w,h*.41,h*.43,.71,trim,true);
        }
      }
      if(timber)band(0,L,2.7,2.86,.13,[.35,.24,.18]);
    }
    if(church&&h>7){
      for(let i=0;i<bays;i++){
        const u=(i+.5)*L/bays,w=Math.min(.74,L/bays*.27);
        band(u-w,u+w,2.29,2.48,.21,trim,true);
        band(u-.053,u+.053,2.48,h-3,.07,trim);
        if(h>12)band(u-w,u+w,h-5,h-4.9,.09,trim);
      }
    }else if(type!=='block'&&L>4){
      const step=sid===6?5:sid===0?2.9:3.3;
      for(let z=.6+(sid===6?.18:.28)*step;z+2<h;z+=step){
        for(let i=0;i<bays;i++){
          const u=(i+.5)*L/bays,w=L/bays*.252;
          band(u-w,u+w,z-.14,z,.18,trim,true);
        }
      }
    }
  },
  // Fit to the central pavilion and tower summit in the Leipzig LoD2 solids.
  // The roof lantern, crest and Gothic finials are artist reconstructions.
  ornament(type,points,h,paint){
    const isPalace=type==='gohlis'&&h>20;
    if(!isPalace&&!(type==='peters'&&h>85))return;
    const [x,y]=points.reduce((a,b)=>a[2]>b[2]?a:b);
    const K=new Kit(),slate=[.235,.28,.32],gold=[.92,.68,.26],ivory=[.96,.89,.73],stone=[.69,.55,.42];
    if(isPalace){
      K.at(x,y,-.083);
      K.box(0,0,5.1,4.7,16,20.72,[.94,.76,.46]);
      K.box(0,0,5.5,5.1,20.55,20.94,ivory);
      for(const sign of [-1,1]){
        for(const u of [-2.3,2.3])K.box(u,sign*2.35,.35,.34,16,20.56,ivory);
        for(const u of [-.85,.85]){
          K.box(u,sign*2.37,1.3,.14,17.4,20.21,ivory);
          K.box(u,sign*2.46,.92,.07,17.6,20.02,slate);
          K.box(u,sign*2.51,.06,.05,17.6,20.02,ivory);
          K.box(u,sign*2.51,.96,.05,19.34,19.41,ivory);
        }
      }
      const bulb=[[3.69,20.9],[3.36,21.2],[2.16,21.55],[1.68,22.17],[1.62,22.8],[1.94,23.44],[2.04,23.97],[1.96,24.45],[1.66,24.98],[.85,25.64],[.38,26.36],[.12,27.34]];
      K.lathe(0,0,bulb,8,slate,0,Math.PI/8);
      for(let j=0;j<8;j++){
        const point=([r,z])=>[r*Math.cos(j*Math.PI/4+Math.PI/8),r*Math.sin(j*Math.PI/4+Math.PI/8),z];
        for(let i=1;i<bulb.length;i++)K.bar(point(bulb[i-1]),point(bulb[i]),.065,[.39,.46,.48]);
      }
      K.lathe(0,0,[[.09,27.3],[.28,27.54],[.18,27.76],[.04,27.84],[.025,29.3]],12,gold);
      K.box(.37,0,.78,.045,28.61,28.98,gold);
    }else{
      K.at(x,y,-.13);
      for(const a of [-4.48,4.48])for(const b of [-4.48,4.48]){
        K.box(a,b,1.21,1.21,39,45.2,stone);
        K.box(a,b,1.48,1.48,45,45.43,ivory);
        K.lathe(a,b,[[.87,45.43],[.73,46.21],[.84,46.5],[.13,52.6],[0,53.35]],8,stone);
      }
      for(let j=0;j<4;j++){
        const a=j*Math.PI/2-.13;
        K.at(x,y,a);
        K.bar([0,-5.27,49.8],[-4.5,-5.27,43.2],.32,stone);
        K.bar([0,-5.27,49.8],[4.5,-5.27,43.2],.32,stone);
        K.tri([-4.5,-5.22,43.1],[4.5,-5.22,43.1],[0,-5.22,49.8],stone);
        for(let i=-1;i<=1;i++)K.box(i*1.1,-5.31,.68,.09,43.55,47.78-1.6*Math.abs(i),slate);
      }
      K.cyl(0,0,.11,h-.7,h+1.6,gold);
      K.box(0,0,1.33,.16,h+.89,h+1.04,gold);
    }
    const flat=[0,0,0,0];
    for(let i=0;i<K.P.length;i+=9)
      paint(.3,K.P.slice(i,i+3),K.P.slice(i+3,i+6),K.P.slice(i+6,i+9),K.C.slice(i,i+3),flat,flat,flat);
  },
  objectsAt(key,toLocal,quad){
    const granite=[.56,.54,.51], bronze=[.29,.38,.34],gold=[.85,.65,.27],pale=[.81,.77,.68];
    for(const [type,lon,lat,r] of this.objects[key]||[]){
      const [x,y]=toLocal([lon,lat]);
      const turn=(sides,profile,color)=>{
        const pt=(i,[radius,z])=>[x+radius*Math.cos(2*Math.PI*i/sides+Math.PI/4),y+radius*Math.sin(2*Math.PI*i/sides+Math.PI/4),z];
        for(let i=0;i<sides;i++)for(let j=1;j<profile.length;j++){
          const a=profile[j-1],b=profile[j];
          quad(pt(i,a),pt(i+1,a),pt(i+1,b),pt(i,b),color);
        }
      };
      if(type==='stolperstein'){turn(4,[[.073,0],[.073,.056],[0,.056]],gold);continue}
      if(type==='fountain'){
        turn(24,[[r,-.1],[r,.41],[r-.18,.41],[r-.18,.26]],pale);
        turn(24,[[r-.17,.27],[0,.27]],[.27,.63,.74]);
        turn(12,[[.36,.27],[.18,.92],[.6,1.12],[.6,1.19],[0,1.19]],bronze);
        continue;
      }
      turn(4,[[.85,-.06],[.85,.17],[.68,.17],[.68,.34],[0,.34]],granite);
      if(type==='obelisk'||type==='pyramid')turn(4,[[.55,.34],[.55,.75],[.43,.79],[.23,3.45],[0,3.94]],pale);
      else turn(type==='stone'?8:4,[[.41,.34],[.37,type==='stone'?1.3:2],[0,type==='stone'?1.43:2]],granite);
    }
  }
};
ARCH.ready=fetch('heritage.json').then(r=>r.json()).then(data=>{
  Object.assign(ARCH,data);
  for(const k of new Set([...Object.keys(data.solids),...Object.keys(data.objects)]))
    SURVEY.versions.set(k,SURVEY.version(k)+1);
  map.triggerRepaint();
  return true;
}).catch(e=>{console.warn('Architecture index unavailable',e);return false});
