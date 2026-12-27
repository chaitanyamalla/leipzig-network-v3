/* Close-up trackwork. All instances follow the same sampled deck profiles
   and floating origin as the street bed. Distances are in local metres. */
"use strict";
function railDetail(layer,o,m0){
  const D=CITYLOOK.s,G=D.G,small=phoneish();
  const active=G && (map.getZoom()>=17.45||POV.on) && !LITE.on;
  if(!active){if(layer.trackwork)layer.trackwork.visible=false;return}
  if(!layer.trackwork){
    const group=layer.trackwork=new THREE.Group();
    group.matrixAutoUpdate=false;layer.scene.add(group);
    const pool=(color,count)=>{
      const mesh=new THREE.InstancedMesh(new THREE.BoxBufferGeometry(1,1,1),
        new THREE.MeshLambertMaterial({color}),small?count/2:count);
      mesh.frustumCulled=false;mesh.count=0;mesh.renderOrder=1;group.add(mesh);
      return mesh;
    };
    group.ties=pool(0x958c7c,5600);
    group.web=pool(0x674336,4600);
    group.head=pool(0xced3d7,4600);
    group.fix=pool(0x453c35,5200);
  }
  const group=layer.trackwork;
  group.visible=true;
  const scale=G.m/m0;
  group.matrix.makeScale(scale,scale,scale).setPosition((G.x-o.x)/m0,-(G.y-o.y)/m0,0);
  const c=POV.on?mercOrigin(POV.lon,POV.lat):o;
  const x=(c.x-G.x)/G.m,y=(G.y-c.y)/G.m;
  if(group.origin===G && Math.hypot(x-group.x,y-group.y)<14 && performance.now()-group.at<1000)return;
  group.origin=G;group.x=x;group.y=y;group.at=performance.now();
  group.children.forEach(m=>m.count=0);
  const radius=small?96:158, spans=[];
  for(const ch of D.chunks.values()){
    if(!ch.mesh.visible||!ch.extra?.rails)continue;
    for(const {pts,train,u} of ch.extra.rails){
      let along=u;
      for(let i=1;i<pts.length;i++){
        const a=pts[i-1],b=pts[i],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy);
        if(l<.03)continue;
        const proj=clamp(((x-a[0])*dx+(y-a[1])*dy)/(l*l),0,1);
        const d=Math.hypot(x-a[0]-proj*dx,y-a[1]-proj*dy);
        if(d<radius)spans.push({a,b,l,d,ux:dx/l,uy:dy/l,along,train});
        along+=l;
      }
    }
  }
  const mat=new THREE.Matrix4();
  spans.sort((a,b)=>a.d-b.d);
  for(const {a,b,l,d,ux,uy,along,train} of spans){
    const grade=(b[2]-a[2])/l;
    function put(mesh,u,v,h,len,width,height){
      if(mesh.count>=mesh.instanceMatrix.count)return;
      mat.set(ux*len,-uy*width,0,a[0]+u*ux-v*uy,
              uy*len, ux*width,0,a[1]+u*uy+v*ux,
              grade*len,0,height,a[2]+grade*u+h,0,0,0,1);
      mesh.setMatrixAt(mesh.count++,mat);
    }
    const half=train?.7175:.729;
    for(const v of [-half,half]){
      put(group.web,l/2,v,train?.242:.154,l+.018,train?.065:.125,train?.118:.04);
      put(group.head,l/2,v,train?.306:.183,l+.018,.074,train?.044:.02);
    }
    if(!train)continue;
    for(let u=((.13-along)%.65+.65)%.65;u<l;u+=.65){
      put(group.ties,u,0,.175,.245,2.52,.083);
      if(d<67)for(const v of [-half,half])put(group.fix,u,v,.226,.185,.33,.045);
    }
  }
  for(const mesh of group.children)sendInstances(mesh,mesh.count);
}
