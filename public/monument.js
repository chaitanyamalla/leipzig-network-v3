"use strict";
// Local metres. +y points down the long axis of the See der Tränen,
// +x across the front. All structures and the walking surface share a datum.
const GARDEN={
  lon:12.413317,lat:51.312324,angle:49.9*Math.PI/180,
  low:.32,court:4.14,high:11.72,grid:null,ways:null,
  get c(){return Math.cos(this.angle)},get s(){return Math.sin(this.angle)},
  xy(lon,lat){
    const east=(lon-this.lon)*this.mx,north=(lat-this.lat)*this.my;
    return [east*this.c+north*this.s+2.1,north*this.c-east*this.s];
  },
  ll(x,y){return [this.lon+((x-2.1)*this.c-y*this.s)/this.mx,this.lat+((x-2.1)*this.s+y*this.c)/this.my]},
  local(lon,lat){
    if(!this.grid||Math.abs(lon-this.lon)>.0047||Math.abs(lat-this.lat)>.00265)return null;
    const p=this.xy(lon,lat);
    return Math.abs(p[0])<112&&p[1]>-176&&p[1]<302?p:null;
  },
  // Follow the same diagonal as the indexed terrain, including on steep banks.
  terrain(x,y){
    const a=(x+112)/2,b=(y+176)/2,i=Math.floor(a),j=Math.floor(b);
    if(i<0||i>=112||j<0||j>=239)return 0;
    const z=this.grid,k=j*113+i,u=a-i,v=b-j;
    return (u+v<=1?z[k]*(1-u-v)+z[k+1]*u+z[k+113]*v:
      z[k+114]*(u+v-1)+z[k+113]*(1-u)+z[k+1]*(1-v))*.01;
  },
  height(x,y){
    const a=Math.abs(x);
    if(a<=22.6&&y>=63&&y<=73)return this.low+(73-y)/10*(this.court-this.low);
    if(a<=33&&y>=36.4&&y<=44.5)return this.court+Math.min(1,Math.max(0,(a-18)/13))*(this.high-this.court);
    if(a<51.9&&y>44.5&&y<=63)return this.court;
    if(a<=18&&y>=35&&y<=44.5)return this.court;
    if(y>=73&&y<76.7&&a<34)return this.low;
    if(y>=76&&y<=244&&a<47&&this.poolDistance(x,y)<5.9)return this.low;
    if(x>=-8&&x<=12&&y>=242&&y<=260.4)return this.low;
    if(a<3&&y>260.4&&y<=283.6)return this.low-.03;
    if(a>=31&&a<61&&y>=36&&y<44.5)return this.high;
    for(const f of this.sideSteps){
      const dx=x-f.x,dy=y-f.y,u=dx*f.ux+dy*f.uy;
      if(u>=0&&u<=f.run&&Math.abs(dx*f.uy-dy*f.ux)<f.width/2+.18)
        return f.from+(f.to-f.from)*u/f.run;
    }
    const t=this.terrain(x,y);
    return t>0?t+.04:null;
  },
  at(lon,lat){
    const p=this.local(lon,lat);
    return p?this.height(...p):null;
  },
  poolDistance(x,y){
    const r=this.ways.pool;
    let d=Infinity;
    for(let i=1;i<r.length;i++)d=Math.min(d,segDist(x,y,...r[i-1],...r[i]));
    return d;
  },
  blocked(lon,lat,r){
    const p=this.local(lon,lat);
    if(!p)return false;
    const [x,y]=p;
    if(Math.abs(x)<54+r&&y<36.55+r&&y>-52-r)return true;
    if(Math.abs(x)>51.6-r&&Math.abs(x)<60.6+r&&y>44.5-r&&y<79.1+r)return true;
    if(y<75||y>238||Math.abs(x)>42)return false;
    return inRing(x,y,this.ways.pool)||this.poolDistance(x,y)<r+.36;
  },
  // Own the path surfaces within the park. The generic street renderer
  // would otherwise draw a flat ribbon through a flight of stairs.
  owns(lon,lat){
    const p=this.local(lon,lat);
    return p&&Math.abs(p[0])<87&&p[1]>-131&&p[1]<278;
  },
  sideSteps:[],
  async load(){
    this.my=40075016.68557849/360;this.mx=this.my*Math.cos(this.lat*Math.PI/180);
    const [data,ways]=await Promise.all([
      fetch("monument.bin").then(r=>r.arrayBuffer()),fetch("monument-paths.json").then(r=>r.json())
    ]);
    if(data.byteLength!==113*240*2)throw Error("Invalid garden elevation tile");
    this.ways=ways;this.grid=new Int16Array(data);
    for(const [x,y,X,Y,width,n,start,end] of [
      [-69,89,-69,79,3,29,7.53,this.high],[73.5,89,73,79,3,29,7.53,this.high],
      [-8,258,-24,258,4.6,27,this.low,this.court],[12,258,30,258,4.6,27,this.low,this.court]]){
      const run=Math.hypot(X-x,Y-y);
      this.sideSteps.push({x,y,ux:(X-x)/run,uy:(Y-y)/run,run,width,n,from:start,to:end});
    }
    TREES.chunks.clear();TREES.listKey="";COL.stale=true;
    WATER.dirty=true;CITYLOOK.s.ver++;
    map.triggerRepaint();
  },
  groundMesh(){
    const pos=[],col=[],indices=[],N=this.grid.length;
    for(let i=0;i<N;i++){
      const x=i%113*2-112,y=Math.floor(i/113)*2-176,h=this.grid[i]/100;
      pos.push((x-2.1)*this.c-y*this.s,(x-2.1)*this.s+y*this.c,h);
      const f=1+.022*Math.sin(x*.71+y*.09)+.035*Math.cos(x*.17-y*.13)+.03*hash2(i,41,97);
      col.push(.48*f,.635*f,.355*f);
      if(i%113===112||i>=N-113)continue;
      for(const [a,b,c] of [[i,i+1,i+113],[i+1,i+114,i+113]]){
        if(Math.max(this.grid[a],this.grid[b],this.grid[c])>0)indices.push(a,b,c);
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute("color",new THREE.Float32BufferAttribute(col,3));
    g.setIndex(indices);g.computeVertexNormals();
    // Feather the perimeter into the basemap where the DGM reaches street
    // level. Keep the raised lawns opaque and shade them with smooth normals.
    const lawn=withFog(new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,transparent:true}),sh=>{
      sh.vertexShader="varying vec3 vGarden;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvGarden=position;");
      sh.fragmentShader="varying vec3 vGarden;\n"+sh.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
        diffuseColor.a*=smoothstep(.015,.66,vGarden.z);
        vec2 cell=floor(vGarden.xy*7.);
        float leaf=fract(sin(dot(cell,vec2(54.13,71.73)))*21343.);
        diffuseColor.rgb*=.965+.062*leaf*(1.-smoothstep(.08,.38,length(fwidth(vGarden.xy))));
      `);
    },"monument-lawn");
    const mesh=new THREE.Mesh(g,lawn);
    mesh.matrixAutoUpdate=false;mesh.frustumCulled=false;
    return mesh;
  },
  // Mitred edges for the ring of paving and the stone lip.
  offset(r,i,d){
    const p=r[i],a=r[(i+r.length-1)%r.length],b=r[(i+1)%r.length];
    const normal=(a,b)=>{const l=Math.hypot(b[1]-a[1],b[0]-a[0]);return [(a[1]-b[1])/l,(b[0]-a[0])/l]};
    const u=normal(a,p),v=normal(p,b),t=d/Math.max(.5,1+u[0]*v[0]+u[1]*v[1]);
    return [p[0]+t*(u[0]+v[0]),p[1]+t*(u[1]+v[1])];
  },
  basin(K){
    const r=this.ways.pool.slice(0,-1);
    const bands=[[-.12,-.66,-.12,.15,[.42,.4,.36]],[-.12,.15,-.21,.17,[.65,.6,.51]],
      [-.21,.17,-.21,.4,[.57,.53,.46]],[-.21,.4,.53,.4,[.84,.8,.71]],
      [.53,.4,.53,.31,[.48,.46,.43]],[.53,.32,5.75,.32,[.81,.765,.675]],
      [5.75,.33,6.03,.33,[.64,.61,.55]],[6.03,.33,6.03,-.12,[.47,.45,.4]]];
    for(let i=0;i<r.length;i++){
      const j=(i+1)%r.length,L=Math.hypot(r[j][0]-r[i][0],r[j][1]-r[i][1]);
      const at=(d,z,t)=>{const a=this.offset(r,i,d),b=this.offset(r,j,d);return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,z]};
      for(const [a,h,b,k,color] of bands)
        K.quad(at(a,h,0),at(a,h,1),at(b,k,1),at(b,k,0),color);
      const n=Math.max(1,Math.round(L/1.76));
      for(let q=0;q<n;q++){
        const t=q/n,T=t+.032/L;
        K.quad(at(-.21,.409,t),at(-.21,.409,T),at(.53,.409,T),at(.53,.409,t),[.42,.41,.38]);
      }
    }
  },
  path(K,points,w,tone){
    // Sample both sides every metre. Share vertices at bends and also
    // sample the centre line to prevent cutting across the garden slopes.
    let prev=null;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],n=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1]));
      const edge=(i,d)=>{
        if(i>0&&i<points.length-1)return this.offset(points,i,d);
        const l=Math.hypot(b[0]-a[0],b[1]-a[1]);
        return [points[i][0]-(b[1]-a[1])*d/l,points[i][1]+(b[0]-a[0])*d/l];
      };
      for(let j=prev?1:0;j<=n;j++){
        const cross=[-w/2,-w/2+.18,0,w/2-.18,w/2].map(d=>{
          const u=edge(i-1,d),v=edge(i,d),x=u[0]+(v[0]-u[0])*j/n,y=u[1]+(v[1]-u[1])*j/n;
          return [x,y,this.terrain(x,y)+.087];
        });
        if(prev)for(let k=0;k<4;k++)K.quad(prev[k],cross[k],cross[k+1],prev[k+1],k===0||k===3?[.6,.57,.5]:tone);
        prev=cross;
      }
    }
  },
  flight(K,{x,y,ux,uy,width,run,n,from,to},rails){
    const w=width/2,at=(t,v,z)=>[x+ux*run*t-uy*v,y+uy*run*t+ux*v,z];
    const rise=(to-from)/n;
    for(let i=0;i<n;i++){
      const a=i/n,b=(i+1)/n,z=from+(i+1)*rise;
      K.quad(at(a,-w,z-rise),at(a,-w,z),at(a,w,z),at(a,w,z-rise),[.46,.425,.39]);
      K.quad(at(a,-w,z),at(b,-w,z),at(b,w,z),at(a,w,z),[.766,.726,.657]);
      K.quad(at(a-.012/run,-w,z-.024),at(a-.012/run,-w,z),at(a-.012/run,w,z),at(a-.012/run,w,z-.024),[.81,.764,.68]);
      K.quad(at(a,-w,z+.004),at(a+.035/run,-w,z+.004),at(a+.035/run,w,z+.004),at(a,w,z+.004),[.87,.835,.75]);
      for(const side of [-w,w]){
        const u=side>0?a:b,v=side>0?b:a;
        K.quad(at(u,side,z),at(v,side,z),at(v,side,from-.3),at(u,side,from-.3),[.56,.52,.45]);
      }
    }
    for(const v of rails){
      const metal=[.24,.245,.225];
      K.bar(at(0,v,from+1.02),at(1,v,to+1.02),.066,metal);
      const count=Math.ceil(run/1.65);
      for(let i=0;i<=count;i++){
        const t=i/count,h=from+(to-from)*t;
        K.bar(at(t,v,h-.02),at(t,v,h+1.02),.061,metal);
      }
    }
  },
  // Stone relief on the entrance axis. The shield, mantle folds and helmet
  // are simplified interpretations of the original carving.
  portal(K){
    const shade=[.43,.394,.353],mid=[.62,.566,.495],light=[.76,.7,.62];
    K.box(0,33.5,26,7,6,20,mid,7);
    K.box(0,36.8,27,1.3,19.65,20.44,light);
    K.box(0,36.95,29,1.3,6,6.8,light);
    K.arch(0,37.13,[-1,0],14,6.8,19.05,shade,.1,mid);
    K.box(0,38.2,6.6,2.4,6,7.23,mid,7,light);
    for(const s of [-1,1]){
      K.box(s*1.03,38.01,1.37,1.59,7.1,10.05,mid);
      K.box(s*1.03,38.7,1.45,1.48,7.16,7.82,light);
      K.bar([s*1.36,38.08,14.48],[s*2.19,38.54,12.85],1.22,light);
      K.bar([s*2.19,38.54,12.85],[s*1.68,39.12,11.44],.93,mid);
      for(let j=0;j<7;j++){
        const d=2.1+j*.73;
        K.bar([s*1.2,37.71,14.26-j*.29],[s*d,37.65,16.9-j*.34],.66,j%2?mid:light);
        K.bar([s*d,37.62,16.9-j*.34],[s*(d+.41),37.54,9.23-j*.29],.58,j%2?shade:mid);
      }
      for(let j=0;j<4;j++)K.box(s*(8+j*1.36),37.16,.62,.51,7.2,16.75-j*.75,mid);
    }
    K.lathe(0,38,[[2.08,8.35],[1.68,12.2],[2.34,14.84],[1.01,15.28]],10,mid,0,0,.57);
    K.lathe(0,38.15,[[.68,14.95],[.94,15.75],[.98,16.85],[.82,17.41]],10,light);
    K.lathe(0,38.04,[[1.31,16.71],[1.2,17.46],[.82,17.95],[0,18.27]],12,mid);
    K.box(0,39.09,.29,.26,15.81,17.36,light);
    K.box(0,39.06,1.82,.15,16.28,16.5,shade);
    for(const s of [-1,1]){
      K.tri([0,40.18,7.64],[s*2.02,39.36,12.78],[0,40.18,13.43],s<0?light:mid);
      K.tri([0,40.18,7.64],[0,40.18,13.43],[s*2.02,39.36,12.78],s<0?light:mid);
      K.bar([s*2.02,39.36,12.78],[0,40.18,7.64],.16,light);
    }
    K.bar([0,40.2,8.5],[0,40.2,13.34],.2,light);
    K.bar([-2.27,39.09,7.3],[-2.27,39.09,13.1],.22,light);
    K.box(-2.27,39.09,1.1,.28,11.23,11.52,light);
  },
  build(K){
    const dark=[.38,.35,.32],stone=[.644,.60,.535],rim=[.773,.732,.663],sand=[.804,.747,.624];
    const {court,low,high}=this;
    // The existing upper monument starts at local z=6. Seat that ring exactly
    // on the raised terrace. The walls below extend down through the hillside.
    for(let i=2;i<K.P.length;i+=3)K.P[i]+=high-6;
    K.at(-2.1*this.c,-2.1*this.s,this.angle);
    this.basin(K);

    for(const key of ['upperWest','upperEast','west','east','rear']){
      const p=this.ways[key].slice();
      if(key==='west')p.push([-46,54]);
      if(key==='east')p.unshift([46,54]);
      // Continue down to the flat paths approaching the park from the road.
      if(key==='upperEast')p.push([37,283],[37,300]);
      if(key==='upperWest')p.push([-31,287],[-31,300]);

      this.path(K,p,key==='rear'?3.5:3,sand);
    }
    this.path(K,[[37,283],[43,287],[52,289],[61,288],[76,282]],2.25,sand);
    this.path(K,[[31.5,258],[37.74,275.6]],2.5,sand);
    this.path(K,[[-31,257.75],[-31.05,280.46]],2.5,sand);
    for(const f of this.sideSteps)this.flight(K,f,f.n===27?[-2.15,2.15]:[]);
    // Entrance forecourt and long, low risers connecting to the reflecting pool.
    K.box(0,49.5,105,27,0,court,stone,7,[.766,.723,.647]);
    K.box(0,72,48,3,-.08,low-.012,rim);
    K.box(2,251.2,20,18.45,-.08,low-.009,sand);
    K.box(0,272,6,23.2,-.08,low-.03,sand);
    this.flight(K,{x:0,y:73,ux:0,uy:-1,width:45.2,run:10,n:28,from:low,to:court},[-21.9,-11,11,21.9]);
    for(let x=-42;x<=42;x+=3)K.box(x,49.5,.034,26.98,court,court+.008,[.54,.51,.47]);
    for(let y=37;y<63;y+=1.5)K.box(0,y,104,.027,court,court+.009,[.605,.56,.52]);
    // Granite base, central entrance and outer retaining walls. All caps
    // abut the terrace grade, including the two thin wings beside the pool.
    K.box(0,-8,108,88,-.2,high,stone,7,rim);
    K.box(0,-51.8,109,1.24,high-.35,high+.25,rim);
    K.box(0,35.9,36,1.2,court,high,stone,7);
    K.box(0,36.64,8,.35,court,10.48,dark);
    for(const sign of [-1,1]){
      K.box(sign*10.4,36.64,4.35,.35,court+1.85,9.25,[.31,.305,.29]);
      for(let j=0;j<5;j++)K.box(sign*(8.5+.96*j),36.86,.13,.14,court+1.82,9.35,rim);
      K.box(sign*10.4,36.8,5,.72,court+1.68,court+1.86,rim);
    }
    K.box(0,36.85,9,.72,10.48,10.95,rim);
    for(let j=-2;j<=2;j++)K.box(j*1.35,36.85,.075,.09,court,10.38,[.68,.64,.56]);
    K.box(0,37.03,7.88,.18,8.25,8.43,stone);
    K.box(0,36.8,36,1.62,high-.4,high,rim);
    for(const sign of [-1,1]){
      const box=(x,y,w,d,a,b,color,sid=0,cap=color)=>K.box(sign*x,y,w,d,a,b,color,sid,cap);
      box(4.39,36.8,.72,.74,court,10.51,rim);
      box(45.75,40.23,29.5,8.5,0,high,stone,7,rim);
      box(56.3,61.6,8.6,34.4,0,high,stone,7,rim);
      box(56.3,78.45,8.9,1.5,-.35,high+.11,stone,7);
      box(56.3,79.18,9.3,.82,court-.8,court+.49,dark);
      for(let j=0;j<4;j++)box(53.3+j*2,79.26,.51,.56,court+.44,high-.21,rim);
      box(52.05,61.5,.86,35.5,high-.25,high+.34,rim);
      box(56.3,78.8,9.3,1.18,high,high+.34,rim);
      box(52.1,61.8,.6,34.6,court-.42,court+.42,dark);
      for(let y=46;y<79;y+=6.2)box(51.96,y,.55,1,court,high-.26,[.68,.635,.55]);
      // Separate stair cheeks and landing piers at the top and bottom.
      this.flight(K,{x:sign*18,y:40.45,ux:sign,uy:0,width:8.1,run:13,n:44,from:court,to:high},[-3.72,3.72]);
      for(const y of [36.35,44.55])K.bar([sign*18,y,court+.31],[sign*31,y,high+.31],.53,stone);
      box(17.97,44.56,1,1,court,court+1.02,stone,7,rim);
      box(31.35,44.56,1,1,court,high+.81,stone,7,rim);
      for(const y of [63,73])box(22.91,y,.9,.95,0,(y===63?court:low)+.78,stone,7,rim);
      K.bar([sign*22.9,73,low+.24],[sign*22.9,63,court+.24],.55,rim);
      // The upper walk continues down the Linden stairs on each bank.
      const x=sign<0?-69:73;
      this.path(K,[[x,79],[x,40],[sign*60,40]],3,sand);
      for(const y of [48,61,73]){
        box(51.48,y,.9,2.7,court,court+.5,dark);
        box(51.46,y,1,2.75,court+.5,court+.61,rim);
      }
    }
  }
};
GARDEN.load().catch(e=>{
  console.warn("Monument terrain",e);
  GARDEN.failed=true;
  map.triggerRepaint();
});
