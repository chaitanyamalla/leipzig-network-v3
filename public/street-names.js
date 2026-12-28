"use strict";
(()=>{
  const toggle=$("optStreetNames"),root=document.createElement("div");
  root.id="streetNames";document.body.append(root);
  const tags=Array.from({length:4},()=>root.appendChild(document.createElement("span")));
  const here=root.appendChild(document.createElement("strong"));
  let data,pending=false,last=0,previous=-1;
  try{toggle.checked=localStorage.getItem("lnr-streets")!=="off"}catch{}
  function update(){
    const title=LANG==="de"?"Straßennamen":"Street names";
    if($("streetTitle").textContent!==title)$("streetTitle").textContent=title;
    if(!toggle.checked||map.getZoom()<15.5||document.body.classList.contains("matchOn")){
      if(!root.hidden)root.hidden=true;
      return;
    }
    if(!data){
      if(!pending){
        pending=true;
        fetch("street-names.json").then(r=>r.json()).then(d=>{data=d;update()}).catch(()=>setTimeout(()=>pending=false,30000));
      }
      return;
    }
    const [names,grid]=data,center=map.getCenter();
    const x=(EX.on?EX.lon:center.lng)*C_KX-860000,y=(EX.on?EX.lat:center.lat)*C_KY-5675000;
    const compact=EX.on||fleetWatch||state.follow;
    const near=new Map(),h=Math.floor(x/200),l=Math.floor(y/200);
    for(let i=h-1;i<=h+1;i++)for(let j=l-1;j<=l+1;j++){
      const rows=grid[i*1000+j];if(!rows)continue;
      for(let n=0;n<rows.length;n+=5){
        const id=rows[n]>>2,rank=rows[n]%4;
        const u=rows[n+1]+200*i,v=rows[n+2]+200*j,a=rows[n+3],b=rows[n+4];
        const f=clamp(((x-u)*a+(y-v)*b)/(a*a+b*b||1),0,1);
        const X=u+a*f,Y=v+b*f,d=Math.hypot(X-x,Y-y);
        if(d>(compact?55:145)||d>= (near.get(id)?.d??Infinity))continue;
        near.set(id,{id,d,X,Y,score:d+(rank===3?4:0)-(id===previous?3:0)});
      }
    }
    const sorted=[...near.values()].sort((a,b)=>a.score-b.score);
    if(root.hidden)root.hidden=false;
    const first=sorted[0];
    previous=first&&first.d<48?first.id:-1;
    here.hidden=previous<0;
    if(!here.hidden){
      const text=(first.d>14?(LANG==="de"?"Nähe ":"Near "):"")+names[previous];
      if(here.textContent!==text)here.textContent=text;
    }
    const rects=[];
    if(!compact)for(const r of sorted){
      if(r.id===previous)continue;
      const {x:px,y:py}=map.project([(r.X+860000)/C_KX,(r.Y+5675000)/C_KY]);
      const w=names[r.id].length*3.6+10;
      if(px<w+8||px>innerWidth-w-42||py<113||py>innerHeight-157||
        Math.hypot(px-innerWidth/2,py-innerHeight/2)<88||
        rects.some(([x,y,a])=>Math.abs(x-px)<a+w+12&&Math.abs(y-py)<85))continue;
      const label=tags[rects.length];if(label.textContent!==names[r.id])label.textContent=names[r.id];
      label.style.left=px+"px";label.style.top=py+"px";rects.push([px,py,w]);
      if(rects.length>=(innerWidth<701||innerHeight<=500?2:4))break;
    }
    tags.forEach((tag,i)=>tag.hidden=i>=rects.length);
  }
  toggle.onchange=()=>{
    try{localStorage.setItem("lnr-streets",toggle.checked?"on":"off")}catch{}
    update();
  };
  map.on("render",()=>{const t=performance.now();if(t-last>240){last=t;update()}});
  map.on("moveend",()=>{if(!EX.on&&!state.follow&&!fleetWatch)update()});
  update();
})();
