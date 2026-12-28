"use strict";
(()=>{
  const esc=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  const tr=(en,de)=>LANG==="de"?de:en;
  const {clock,arr,dep}=Journey;
  const icon=d=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" aria-hidden="true">'+d+'</svg>';
  const signs=[
    icon('<path d="M7 6h13M7 12h13M7 18h13M3 6h.1M3 12h.1M3 18h.1"/>'),
    icon('<circle cx="6" cy="18" r="3"/><circle cx="18" cy="6" r="3"/><path d="M9 18h7a3 3 0 1 0 0-6H8a3 3 0 1 1 0-6h7"/>'),
    icon('<circle cx="12" cy="12" r="9"/><path d="m16 8-2.6 5.4L8 16l2.6-5.4Z"/>')
  ];
  signs.push(icon('<path d="M3 5h18v14H3zM4 13h16M8 16h1M15 16h1M6 22l3-3m9 3-3-3"/>'));
  const pane=$("networkPanel"),tabs=Array.from($("tabs3").children);
  let page=-1,previous=null,network,from="Hauptbahnhof",to="Augustusplatz",when=null,filter="",selectedLine=null;
  const actions=[];
  const bind=(fn)=>'data-action="'+(actions.push(fn)-1)+'"';
  const btn=(title,fn,cls="")=>'<button type="button" class="'+cls+'" '+bind(fn)+'>'+title+'</button>';
  const badge=trip=>'<strong class="lineNo" style="background:'+colorOf(trip)+'">'+esc(routeOf(trip).name)+'</strong>';
  const locations={
    centre:[12.38057,51.34394,18.28,72,-14], skyline:[12.378,51.3405,15.4,59,-24],
    nord:[12.40096,51.36416,18.3,64,120], mdr:[12.3868,51.3208,18.4,58,-114],
    leutzsch:[12.3038,51.35393,17.9,59,-60], zeppelin:[12.3473,51.3397,18.1,62,-55],
    lindenau:[12.32153,51.33377,18,63,45],portal:[12.38703,51.35095,18.75,61,-140],
    canal:[12.32587,51.33149,19.83,75,64],
    elster:[12.34622,51.32961,19.73,69,-114],
    viaduct:[12.32249,51.33022,19.65,71,91],
    bogen:[12.33286,51.32862,19.51,64,102],
    ring:[12.38302,51.34255,19.45,68,17],
    crossing:[12.38328,51.34288,20.65,68,18],
    augustus:[12.38205,51.33936,19.7,68,-163],
    cycle:[12.38035,51.34415,19.65,50,-58],
    monument:[12.4120334,51.312975,16.59,54,130.1],
    terrace:[12.412638,51.3126567,18.64,53,106],
    messe:[12.389341,51.396269,19.65,60,41],
    lift:[12.303924,51.354508,20.05,57,38],
    walkway:[12.47905,51.34399,19.7,51,-42],
    ramp:[12.380978,51.343706,20.45,54,33],
    region:[12.387,51.34,overviewZoom(),0,0]
  };
  const names={monument:['Monument & pool','Völki & Wasserbecken'],terrace:['Entrance steps','Haupttreppe'],messe:['Platforms · Messe','Bahnsteige · Messe'],lift:['Lift · Leutzsch','Aufzug · Leutzsch'],walkway:['Footbridge · Engelsdorf','Fußbrücke · Engelsdorf'],ramp:['Tram ramp · Hbf','Rampe · Hbf'],crossing:['Signals · Wintergartenstr.','Ampeln · Wintergartenstr.'],augustus:['Augustusplatz'],cycle:['Bike lane · Hbf','Radstreifen · Hbf'],ring:['Georgiring · lanes','Georgiring · Spuren'],centre:['Station square','Bahnhofsvorplatz'],skyline:['City centre','Innenstadt'],nord:['Leipzig Nord'],mdr:['Leipzig MDR'],leutzsch:['Leipzig-Leutzsch'],zeppelin:['Zeppelinbrücke'],lindenau:['Leipzig-Lindenau'],portal:['City Tunnel · Nord'],region:['City limits','Stadtgrenze']};
  Object.assign(names,{
    canal:['Gießerbrücke'],elster:['Könneritzbrücke'],
    viaduct:['Canal railway bridge','Eisenbahnbrücke'],bogen:['Karl-Heine-Bogen']
  });
  for(const [id,[lng,lat,zoom,pitch,bearing]] of Object.entries(locations)){
    CAMERAS[id]={center:[lng,lat],zoom,pitch,bearing};
    if(id!=="centre")$("camera").add(new Option(id,id),id==="skyline"?1:undefined);
  }
  map.on("resize",()=>{
    CAMERAS.region.zoom=overviewZoom();
    if(map.getMinZoom()!==CAMERAS.region.zoom) map.setMinZoom(CAMERAS.region.zoom);
  });
  // Link directly to a named view without accepting arbitrary coordinates.
  const view=new URLSearchParams(location.search).get("view");
  if(view&&Object.hasOwn(CAMERAS,view)&&!window.__lnrResume){
    $("camera").value=view;
    map.jumpTo(CAMERAS[view]);
  }
  $("camera").addEventListener("change",()=>{
    const url=new URL(location.href);
    if($("camera").value==="sight")return;
    url.searchParams.delete("sight");
    url.searchParams.set("view",$("camera").value);
    history.replaceState(history.state,"",url);
  });
  function localize(){
    tabs.forEach((b,i)=>{
      b.innerHTML=signs[i]+[tr("Lines","Linien"),tr("Plan a trip","Fahrplan"),tr("Explore","Entdecken"),tr("Cab rides","Mitfahren")][i];
    });
    for(const o of $("camera").options)if(names[o.value])o.textContent=names[o.value][LANG==="de"?1:0]||names[o.value][0];
    $("coverage").textContent=tr("Timetable · Not GPS","Fahrplan · Kein GPS");
  }
  
  function close(){
    page=-1;pane.hidden=true;tabs.forEach(t=>t.setAttribute("aria-expanded","false"));
  }
  function update(){
    if(!state.data)return false;
    if(previous!==state.data){
      previous=state.data;network=Journey.index(previous);when=null;
    }
    return true;
  }
  function open(i){
    if(page===i){close();return}
    if(EX.on)stopExplore();
    deselect();
    for(const id of ["sky","layers","about","exMenu","adCard","searchPanel"])$(id).style.display="none";
    page=i;pane.hidden=false;selectedLine=null;
    tabs.forEach((t,j)=>t.setAttribute("aria-expanded",String(j===i)));
    if(i===1)when=clock(Math.ceil(state.t/60)*60);
    render();
  }
  function render(){
    if(page<0)return;
    actions.length=0;
    pane.innerHTML='<div class="top3"><h2>'+[tr("All lines","Alle Linien"),tr("Plan a trip","Verbindung suchen"),tr("Explore Leipzig","Leipzig entdecken"),tr("Cab rides","Mitfahren")][page]+'</h2>'+btn("×",close,"close3")+'</div><div id="body3"></div>';
    pane.querySelector(".close3").ariaLabel=tr("Close","Schließen");
    if(!update())return;
    [lines,plan,discover,rides][page]();
    pane.scrollTop=0;
  }
  function enable(trip){
    const id={0:"modeTram",3:"modeBus",2:"modeTrain"}[routeOf(trip).type];
    if($(id).classList.contains("off"))$(id).click();
  }
  function jump(trip,i,ride){
    if(!state.data.trips.includes(trip)){render();return}
    close();enable(trip);stopLive();
    state.t=clamp(trip.stops[i][1]+.1,0,86399);
    state.speed=ride?2:5;$("speed").value=String(state.speed);
    state.playing=true;$("play").textContent="❚❚";$("slider").value=state.t;
    lastVehRender=0;drawHistogram();repaint();
    if(ride){select(trip);$("rideBtn").click();if(EX.ride)EX.ride.seat="front"}
    else showVehicle(trip);
  }
  function rides(){
    const choices=[
      [0,/^Hauptbahnhof \(Steig/,tr("Station square","Bahnhofsvorplatz")],
      [2,/^Leipzig Markt$/,tr("City Tunnel","City-Tunnel")],
      [3,/^Markt$/,tr("Old town","Altstadt")],
      [0,/^Sportforum|^Waldplatz/,tr("Stadium district","Sportforum")],
      [2,/^Leipzig Nord$/,tr("Northern approach","Nordzufahrt")],
      [2,/^Leipzig-Leutzsch$/,tr("West Leipzig","Leipziger Westen")]
    ];
    let html='<p>'+tr("Pick a departure to set the replay clock and board. Change seats inside the vehicle.","Wähle eine Abfahrt zum Einsteigen. Die Uhr springt zur Abfahrt. Im Fahrzeug kannst du den Platz wechseln.")+'</p>';
    for(const [type,stop,title] of choices){
      let best,score=Infinity;
      for(const trip of state.data.trips){
        if(routeOf(trip).type!==type)continue;
        const i=trip.stops.findIndex(s=>stop.test(s[4]));
        if(i<0||i+1>=trip.stops.length||trip.stops[i+1].border)continue;
        const time=trip.stops[i][1],wait=(time-state.t+86400)%86400;
        if(time<0||time>86100||wait>=score)continue;
        best={trip,i};score=wait;
      }
      if(!best)continue;
      const {trip,i}=best;
      html+=btn(badge(trip)+'<span><b>'+title+'</b><small>'+esc(trip.stops[i][4])+' → '+esc(trip.stops[i+1][4])+'</small></span><time>'+clock(dep(trip.stops[i]))+' ›</time>',()=>jump(trip,i,true),'tripTicket');
    }
    $("body3").innerHTML=html;
  }
  function lines(){
    const area=$("body3");
    if(selectedLine){
      const line=network.lines.get(selectedLine);
      if(!line){selectedLine=null;return lines()}
      const candidates=line.trips.filter(t=>t.stops.at(-1)[0]>state.t&&t.stops[0][1]<86400);
      const opts=(candidates.length?candidates:line.trips).slice().sort((a,b)=>a.stops[0][1]-b.stops[0][1]);
      const shown=new Map();
      for(const t of opts)if(!shown.has(t.headsign))shown.set(t.headsign,t);
      area.innerHTML=btn("‹ "+tr("All lines","Alle Linien"),()=>{selectedLine=null;render()},"back3")+
        '<div class="lineHead">'+badge(opts[0])+'<select id="directions" aria-label="'+tr("Destination","Fahrziel")+'">'+Array.from(shown,([name])=>'<option>'+esc(name)+'</option>').join("")+'</select></div><div id="sequence"></div>';
      function sequence(){
        const t=Array.from(shown.values())[$("directions").selectedIndex];
        const i=Math.max(0,t.stops.findIndex(s=>!s.border&&s[1]>=0));
        $("sequence").innerHTML='<p>'+tr("Scheduled trip · Select a stop to visit it.","Fahrplanfahrt · Halt auf der Karte anzeigen.")+'</p>'+
          '<div class="actions3">'+btn(tr("Follow","Verfolgen"),()=>{if(positionNow(t)){close();enable(t);showVehicle(t)}else jump(t,i,false)})+
          btn(tr("Ride in cab","Mitfahren"),()=>jump(t,i,true),"primary3")+'</div>'+
          t.stops.map((s,k)=>s.border?"":btn('<time>'+clock(dep(s))+'</time><span>'+esc(s[4])+'</span>',()=>{
            close();enable(t);showRoute(t);const q=k?tripSeg(t,k-1).pts.at(-1):tripSeg(t,0).pts[0];
            map.flyTo({center:q,pitch:57,zoom:18.3,duration:950});
          },"station3")).join("");
      }
      $("directions").onchange=sequence;sequence();return;
    }
    area.innerHTML='<input id="lineFilter" aria-label="'+tr('Filter lines','Linien filtern')+'" placeholder="'+tr("Line or destination","Linie oder Ziel")+'" autocomplete="off"><div id="groups3"></div>';
    function show(){
      const groups=[];
      for(const type of [0,2,3]){
        const rows=Array.from(network.lines.values()).filter(l=>l.type===type&&(l.name.toLowerCase().includes(filter.toLowerCase())||l.trips.some(t=>t.headsign.toLowerCase().includes(filter.toLowerCase())))).sort((a,b)=>a.name.localeCompare(b.name,"de",{numeric:true}));
        if(rows.length)groups.push('<h3>'+modeName(type)+' · '+rows.length+'</h3><div class="lineGrid">'+rows.map(l=>btn(badge(l.trips[0]),()=>{selectedLine=l.id;render()})).join("")+'</div>');
      }
      $("groups3").innerHTML=groups.join("")||'<p>'+tr("No lines found.","Keine Linien gefunden.")+'</p>';
    }
    $("lineFilter").value=filter;$("lineFilter").oninput=e=>{filter=e.target.value;show()};show();
  }
  function plan(){
    const field=(id,label,value)=>'<label>'+label+'<input autocomplete="off" list="stops3" id="'+id+'" value="'+esc(value)+'" required></label>';
    $("body3").innerHTML='<form id="plan3">'+field("from3",tr("From","Von"),from)+field("to3",tr("To","Nach"),to)+
      '<datalist id="stops3">'+Array.from(network.stops.keys()).sort().map(k=>'<option value="'+esc(k)+'"></option>').join("")+'</datalist>'+
      '<div class="actions3"><input id="when3" type="time" required aria-label="'+tr("Departure","Abfahrt")+'" value="'+when+'">'+
      btn("⇅",()=>{const f=$("from3");[f.value,$("to3").value]=[$("to3").value,f.value]},"swap3")+
      '<button class="primary3">'+tr("Search","Suchen")+'</button></div></form><p>'+tr("Two-hour departure window · Up to one change. Allow extra time between platforms.","Abfahrten in zwei Stunden · Maximal ein Umstieg. Wege zwischen Bahnsteigen prüfen.")+'</p><div id="connections" aria-live="polite"></div>';
    $("plan3").onsubmit=e=>{
      e.preventDefault();from=$("from3").value.trim();to=$("to3").value.trim();when=$("when3").value;
      const [h,m]=when.split(":").map(Number);
      const results=Journey.search(network,from,to,h*3600+m*60);
      $("connections").innerHTML=results.map(legs=>'<article><b>'+clock(legs[0].start)+' → '+clock(legs.at(-1).end)+'</b><small>'+Math.ceil((legs.at(-1).end-legs[0].start)/60)+' min</small>'+
        legs.map(leg=>'<div class="leg3">'+badge(leg.trip)+'<div>'+esc(leg.a[4])+' → '+esc(leg.b[4])+'<p>'+clock(leg.start)+' · '+esc(leg.trip.headsign)+'</p></div></div><div class="actions3">'+btn(tr("Follow","Verfolgen"),()=>jump(leg.trip,leg.i,false))+btn(tr("Ride","Mitfahren"),()=>jump(leg.trip,leg.i,true),"primary3")+'</div>').join("")+'</article>').join("")||'<p>'+tr("No match. Choose two different stops from the suggestions or try an earlier time.","Kein Treffer. Bitte zwei verschiedene Halte aus der Liste oder eine frühere Zeit wählen.")+'</p>';
    };
    for(const id of ["from3","to3"])$(id).onfocus=e=>e.target.select();
    $("plan3").requestSubmit();
  }
  let collected=new Set();
  try{collected=new Set(JSON.parse(localStorage.getItem("netz3.photos")||"[]"))}catch{}
  window.collectPostcard=()=>{
    const p=EX.on?[EX.lon,EX.lat]:map.getCenter().toArray();
    const sight=SIGHTS.map(s=>({s,d:distM(s.at,p)})).sort((a,b)=>a.d-b.d)[0];
    if(sight.d>130||collected.has(sight.s.id))return;
    collected.add(sight.s.id);
    try{localStorage.setItem("netz3.photos",JSON.stringify([...collected]))}catch{}
    $("phNote").textContent=tr("Postcard collected","Postkarte gesammelt")+" · "+collected.size+"/"+SIGHTS.length;
  };
  function views(label,keys){
    return '<h3>'+label+'</h3><div class="places3">'+keys.map(k=>btn(names[k][LANG==="de"?1:0]||names[k][0],()=>{
      close();$("camera").value=k;$("camera").dispatchEvent(new Event("change"));
    })).join("")+'</div>';
  }
  const groups={
    all:['All places','Alle Orte'],icon:['Landmarks','Wahrzeichen'],culture:['Museums & culture','Museen & Kultur'],
    palace:['Castles & estates','Schlösser & Gutshöfe'],faith:['Sacred buildings','Sakralbauten'],
    history:['Heritage','Baugeschichte'],tower:['Towers','Türme'],art:['Art & memorials','Kunst & Denkmäler'],
    park:['Parks & gardens','Parks & Gärten'],water:['Fountains','Brunnen'],sight:['Attractions','Sehenswürdigkeiten']
  };
  const quality={custom:['Custom model','Einzelmodell'],survey:['Surveyed building','Vermessener Baukörper'],
    study:['Approximation','Näherungsmodell'],location:['Location only','Nur Standort']};
  const highlight=['w36232476','w40860490','w36232486','w239961680','w135015864','w32459480','w46922876','w191703248','n266385406','n266385844'];
  function showPlace([id,title,cat,x,y,size,kind],animate){
    if(animate){close();deselect()}
    const m=Math.max(24,size), width=map.getCanvas().clientWidth,height=map.getCanvas().clientHeight;
    const zoom=Math.min(20.3,Math.max(14.2,Math.log2(48900*Math.min(width*.68,height*(id==="w36232476"||id==="w40860490"?.46:.57))/m)));
    const camera={center:[x,y],zoom,pitch:cat==='park'?39:56,bearing:({w36232476:13,w40860490:6,w36232486:-30,w239961680:-139})[id]??-26};
    if(id==="volki")Object.assign(camera,CAMERAS.monument);
    if(animate)map.flyTo({...camera,duration:1450});else map.jumpTo(camera);
    const select=$("camera");
    $("sightOption")?.remove();
    const o=new Option(title,"sight");o.id="sightOption";
    select.add(o);select.value="sight";CAMERAS.sight=camera;
    const url=new URL(location.href);
    url.searchParams.delete("view");url.searchParams.set("sight",id);
    history.replaceState(history.state,"",url);
  }
  const link=new URLSearchParams(location.search).get("sight");
  ARCH.ready.then(()=>{
    const p=link&&ARCH.places.find(a=>a[0]===link);
    if(p&&!view&&!window.__lnrResume)showPlace(p,false);
    if(page===2&&$("openAtlas"))$("openAtlas").disabled=!ARCH.places.length;
  });
  const clean=s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replaceAll("ß","ss");
  function directory(){
    const body=$("body3");
    body.innerHTML='<div class="actions3">'+btn(tr("‹ Explore","‹ Entdecken"),render)+'</div><h3>'+tr("Leipzig landmarks","Leipziger Sehenswürdigkeiten")+'</h3>'+
      '<label>'+tr("Name or address","Name oder Adresse")+'<input type="search" id="atlasQ" placeholder="Peterskirche, Gohlis …"></label>'+
      '<label>'+tr("Category","Kategorie")+'<select id="atlasCat">'+Object.keys(groups).map(k=>'<option value="'+k+'">'+tr(...groups[k])+'</option>').join("")+'</select></label>'+
      '<p id="atlasCount" aria-live="polite"></p><div id="atlasList"></div>';
    pane.scrollTop=0;
    const q=$("atlasQ"),cat=$("atlasCat"),list=$("atlasList");
    const rank=p=>highlight.includes(p[0])?highlight.indexOf(p[0])-10:({custom:0,survey:1,study:2,location:3})[p[6]];
    const items=ARCH.places.slice().sort((a,b)=>rank(a)-rank(b)||a[1].localeCompare(b[1],"de"));
    let limit=30;
    function refresh(){
      const term=clean(q.value.trim());
      const rows=items.filter(p=>(cat.value==="all"||p[2]===cat.value)&&clean(p[1]).includes(term));
      $("atlasCount").textContent=rows.length+' '+tr("places · Facade details are estimates.","Orte · Fassadendetails sind geschätzt.");
      list.replaceChildren();
      for(const row of rows.slice(0,limit)){
        const b=document.createElement("button");
        b.type="button";b.className="atlasPlace";
        b.innerHTML='<span>'+esc(row[1])+'<small>'+tr(...groups[row[2]])+' · '+tr(...quality[row[6]])+'</small></span>›';
        b.onclick=()=>showPlace(row,true);list.append(b);
      }
      if(limit<rows.length){
        const more=document.createElement("button");more.textContent=tr("Show more","Mehr anzeigen");
        more.onclick=()=>{limit+=30;refresh()};list.append(more);
      }
    }
    q.oninput=cat.onchange=()=>{limit=30;refresh()};
    refresh();
  }
  function findService(k){
    close();
    if(!spotFleet(k))fleetData.then(()=>{if(!spotFleet(k))exToast(tr("Fleet data unavailable","Flottendaten nicht verfügbar"))});
  }
  function fleetDirectory(){
    actions.length=0;
    const body=$("body3");
    body.innerHTML='<div class="actions3">'+btn(tr("‹ Explore","‹ Entdecken"),render)+'</div>'+
      '<h3>'+tr("City fleet","Stadtflotte")+' · '+Dispatch.units.length+'</h3><p>'+
      tr("Simulated trips from mapped bases. Pick a vehicle to follow it across Leipzig.","Simulierte Fahrten ab kartierten Standorten. Wähle ein Fahrzeug und folge ihm durch Leipzig.")+'</p>'+
      FLEET.map((f,k)=>'<h3>'+tr(...f.name)+'</h3>'+Dispatch.units.filter(u=>u.k===k).map(u=>
        btn('<strong>'+u.id+'</strong><span>'+esc(u.name)+'<br><small>↔ '+esc(u.zone)+'</small></span> ›',()=>{close();followUnit(u)},"station3 fleetRow")).join("")).join("");
    pane.scrollTop=0;
  }
  window.addEventListener("fleetready",()=>{if(page===2&&$("fleetFinder"))render()});
  function discover(){
    $("body3").innerHTML='<div class="actions3">'+btn(tr("Walk here","Zu Fuß"),()=>{close();startExplore("walk")})+btn(tr("Drive here","Auto fahren"),()=>{close();startExplore("car")})+'</div>'+
      '<button id="openAtlas" '+bind(directory)+(ARCH.places.length?'':' disabled')+'>'+tr("Landmarks & historic buildings","Sehenswürdigkeiten & Baudenkmäler")+' ›</button>'+
      '<h3>'+tr("Spot a vehicle","Fahrzeug finden")+'</h3><div class="places3" id="fleetFinder">'+
      FLEET.map((f,k)=>btn(tr(...f.name),()=>findService(k))).join("")+'</div>'+
      (Dispatch.loaded?'<button id="allFleet" '+bind(fleetDirectory)+'>'+tr("City fleet","Stadtflotte")+' · '+Dispatch.units.length+' ›</button>':'')+
      views(tr("Tracks & crossings","Gleise & Brücken"),["nord","leutzsch","mdr","zeppelin","portal","region"])+
      views("Weiße Elster & Karl-Heine-Kanal",["canal","elster","viaduct","bogen"])+
      views("Völkerschlachtdenkmal",["monument","terrace"])+
      views(tr("Station access · estimated","Zugänge · geschätzt"),["ramp","lift","walkway","messe"])+
      views(tr("Streets","Straßen"),["ring","crossing","augustus","cycle"])+
      '<h3>'+tr("Postcards","Postkarten")+' · '+collected.size+' / '+SIGHTS.length+'</h3><p>'+tr("Choose a sight, then take a photo nearby. Your collection stays on this device.","Wähle ein Ziel und fotografiere es vor Ort. Die Sammlung bleibt auf diesem Gerät.")+'</p>'+
      SIGHTS.map((s,i)=>btn('<time>'+(collected.has(s.id)?"✓":String(i+1).padStart(2,"0"))+'</time><span>'+esc(s[LANG])+'</span> ›',()=>{close();goToSight(s)},"station3")).join("");
  }
  tabs.forEach((b,i)=>b.onclick=()=>open(i));
  pane.addEventListener("click",e=>{const b=e.target.closest("[data-action]");if(b)actions[+b.dataset.action]?.()});
  document.addEventListener("keydown",e=>{if(e.key==="Escape")close()});
  document.addEventListener("pointerdown",e=>{if(page>=0&&!pane.contains(e.target)&&!$("tabs3").contains(e.target))close()});
  $("langBtn").addEventListener("click",()=>{localize();render()});
  $("camera").addEventListener("change",()=>{if(fleetWatch||state.follow||state.selected||selectedStop)deselect()});
  window.onScheduleReady=()=>{if(page>=0)render()};
  localize();
  // A non-modal tour. The highlighted tabs remain usable throughout.
  const tour=document.createElement("aside"),seen="lnr.tabs.v1";
  tour.id="tabTour";tour.hidden=true;tour.setAttribute("aria-live","polite");
  document.body.append(tour);
  let step=-1;
  function endTour(){
    if(step<0)return;
    step=-1;tour.hidden=true;
    tabs.forEach(b=>b.classList.remove("tourFocus"));
    try{localStorage.setItem(seen,"1")}catch{}
  }
  function positionTour(){
    if(step<0)return;
    const rect=$("head").getBoundingClientRect(),tab=tabs[step].getBoundingClientRect();
    tour.style.left=rect.left+"px";tour.style.top=rect.bottom+12+"px";
    tour.style.width=rect.width+"px";
    tour.style.setProperty("--tip",(tab.left+tab.width/2-rect.left)+"px");
  }
  function showStep(i){
    if(i===4){endTour();tabs[3].focus({preventScroll:true});return}
    step=i;close();
    const messages=[
      tr("Pick a tram, bus or S-Bahn line to see its route and stops.","Wähle eine Straßenbahn-, Bus- oder S-Bahn-Linie, um Strecke und Haltestellen zu sehen."),
      tr("Enter two stops and a departure time to compare connections.","Gib Start, Ziel und Abfahrtszeit ein, um Verbindungen zu vergleichen."),
      tr("Visit a landmark, walk the streets or drive through Leipzig.","Besuche Sehenswürdigkeiten oder erkunde Leipzig zu Fuß oder mit dem Auto."),
      tr("Choose a vehicle to ride along. Drag the timeline to see Leipzig after dark.","Wähle ein Fahrzeug zum Mitfahren. Ziehe die Zeitleiste in den Abend, um Leipzig bei Nacht zu sehen.")
    ];
    tabs.forEach((b,j)=>b.classList.toggle("tourFocus",i===j));
    tour.innerHTML='<header><b>'+esc(tabs[i].textContent)+'</b><small>'+(i+1)+' / 4</small></header><p>'+messages[i]+'</p><footer><button>'+tr("Skip","Überspringen")+'</button><button '+(!i?'hidden':'')+'>'+tr("Back","Zurück")+'</button><button>'+(i===3?tr("Done","Fertig"):tr("Next","Weiter"))+' →</button></footer>';
    const [skip,back,next]=tour.querySelectorAll("button");
    skip.onclick=endTour;back.onclick=()=>showStep(i-1);next.onclick=()=>showStep(i+1);
    tour.hidden=false;positionTour();
    if(i)next.focus({preventScroll:true});
  }
  const restart=document.createElement("button");
  restart.id="restartTour";$("about").append(restart);
  function labelTour(){restart.textContent=tr("Take the tab tour","Kurze Einführung")}
  labelTour();
  restart.onclick=()=>{$("about").style.display="none";showStep(0)};
  $("langBtn").addEventListener("click",()=>{labelTour();if(step>=0)showStep(step)});
  window.addEventListener("resize",positionTour);
  document.addEventListener("keydown",e=>{if(e.key==="Escape")endTour()});
  document.addEventListener("pointerdown",e=>{
    if(!tour.contains(e.target)&&!$("langBtn").contains(e.target))endTour();
  });
  function welcome(){
    try{if(localStorage.getItem(seen))return}catch{}
    if(!window.__lnrResume&&!new URLSearchParams(location.search).has("view")&&page<0)showStep(0);
  }
  if(replayReady)welcome();else window.addEventListener("replayready",welcome,{once:true});
})();
