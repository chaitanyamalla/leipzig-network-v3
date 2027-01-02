/* City look (V2 lab) - in the spirit of city-builder games:
   - buildings drawn by us: stucco facades with framed windows, shop fronts, cornices (lit at night);
     gabled and mansard roofs with dormers and chimneys, parapets and plant rooms on flat roofs
   - streets near the camera: asphalt with lane markings, pavements, tram and railway tracks
   - a little traffic: cars on the roads, people on the pavements
   - a light haze towards the horizon of a tilted view
   (water and stops: scene3d.js)
   Uses globals of the main page: map, THREE, maplibregl, state, atm, vectorSrc, inCity, hash2,
   polysOf, applyAtmosphereToScene, clamp, smoothstep, TREE_KX, TREE_KY. */
"use strict";
const CITYLOOK = {
  on: new URLSearchParams(location.search).get("city") !== "0",     // ?city=0: the plain map look
  b: {chunks:new Map(), G:null, key:"", featAt:0, featDirty:true, idx:null, mesh:null, ver:0},
  s: {chunks:new Map(), G:null, key:"", featAt:0, featDirty:true, idx:null, ver:0},
  traffic: {cars:[], peds:[], key:""},
};
const C_CHUNK = 300;                                  // metres per building/street square
const C_KX = 111320*Math.cos(51.34*Math.PI/180), C_KY = 110540;
const phoneish = () => innerWidth <= 700;
map.on("sourcedata", e => { if (e.sourceId === vectorSrc && e.tile){ CITYLOOK.b.featDirty = true; CITYLOOK.s.featDirty = true; } });

/* ---------------- colours ---------------- */
const hexRGB = h => [parseInt(h.slice(1,3),16)/255, parseInt(h.slice(3,5),16)/255, parseInt(h.slice(5,7),16)/255];
const PAL = {
  house:  ["#f0e7d3","#ecd9b4","#e6c9a0","#f2ece0","#dfcdb4","#e9d2c0"].map(hexRGB),
  block:  ["#ecd9b0","#e3c08e","#d9a98a","#efe2c4","#c4d0c4","#e6c99a","#dcb9a0","#f0dcae","#cfa984","#e2d2ba","#c7b4a2","#efe8da","#b9c6cf"].map(hexRGB),
  modern: ["#eceae2","#dcdfe0","#efe6d6","#cfd6da","#e4dfd4"].map(hexRGB),
  tower:  ["#aebfcd","#c3d0da","#9db0c1","#bccad3"].map(hexRGB),
  works:  ["#d5d3cb","#c4c8c6","#dcd3c2","#cbbfae"].map(hexRGB),
  roofT:  ["#b3634a","#a65843","#985040","#bf7355","#8f5546","#a96a55","#b88064"].map(hexRGB),
  roofF:  ["#a9a69e","#9a9b98","#b5b0a5","#8f918f","#a3a79a"].map(hexRGB),
  office: ["#dfe2e2","#d2d6d8","#e8e1d3","#c5ccd0"].map(hexRGB),
  church: ["#d8c8a4","#cbb88f","#e0d3b6","#c2b08c","#b0634a"].map(hexRGB),
  historic:["#ead29a","#e0c486","#f0e0ba","#d8b98a","#e6cfa2"].map(hexRGB),
  station:["#dcc9a0","#d2bc90"].map(hexRGB),
  monument:["#8f8b83","#9a958b"].map(hexRGB),
  shed:   ["#cfc7b8","#bdb4a6","#dad2c3"].map(hexRGB),
  slate:  ["#565e69","#626a75","#5c6067"].map(hexRGB),
  copper: ["#6fa58f","#7cb09b","#669a86"].map(hexRGB),
  awning: ["#b8433a","#2f6b5a","#2d4f7c","#d69a2d","#6d3f56"].map(hexRGB),
};
// window style ids (shader): 0 house, 1 old block, 2 modern, 3 works (none), 4 glass tower, 5 church,
// 6 historic/station, 7 monument (stone), 8 shed (none), 9 office (ribbon windows)
const TYPE_STYLE = {house:0, block:1, modern:2, works:3, tower:4, church:5, tower_spire:5, historic:6, station:10,
                    monument:7, shed:8, office:9};
const cpick = (arr, r) => arr[Math.min(arr.length - 1, Math.floor(r*arr.length))];

/* ---------------- haze over the distance, only in the street-level view (explore3d.js) ---------------- */
const FOG_U = {uFog:{value:0}, uFogC:{value:new THREE.Color(0.8, 0.87, 0.92)}};
const FOG_GLSL = "#include <dithering_fragment>\nif (uFog > 0.0){ float fg = vDist*uFog; gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogC, 1.0 - exp(-fg*fg)); }";
// the same haze for the other materials of our 3D layers
function withFog(mat, more, key){
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, FOG_U);
    if (more) more(sh);
    sh.vertexShader = "varying float vDist;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nvDist = gl_Position.w;");
    sh.fragmentShader = "uniform float uFog; uniform vec3 uFogC; varying float vDist;\n" + sh.fragmentShader.replace("#include <dithering_fragment>", FOG_GLSL);
  };
  mat.customProgramCacheKey = () => "fog-" + (key || "");
  return mat;
}

/* ---------------- shader patch: windows on walls, tiles on roofs ---------------- */
function cityBuildingMaterial(){
  const mat = new THREE.MeshLambertMaterial({vertexColors:true});
  mat.userData.u = {uNight:{value:0}, uSnow:{value:0}, uDay:{value:1}, uPxPerM:{value:1}, ...FOG_U};
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, mat.userData.u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 wuv;\nattribute float seed;\nvarying vec4 vW;\nvarying float vSeed;\nvarying float vPx, vDist;\nuniform float uPxPerM;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvW = wuv; vSeed = seed;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvPx = uPxPerM/max(gl_Position.w, 1e-6); vDist = gl_Position.w;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec4 vW;
varying float vPx, vSeed;
uniform float uNight, uSnow, uDay;
float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }
// 1 between a and b, with edges as soft as one pixel (w): nothing flickers while the view moves
float bd(float a, float b, float x, float w){ return clamp((x - a)/w + 0.5, 0.0, 1.0)*clamp((b - x)/w + 0.5, 0.0, 1.0); }
uniform float uFog; uniform vec3 uFogC; varying float vDist;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
float kind = floor(vW.w + 0.001);         // 1 wall, 2 flat roof, 3 tiled roof; the fraction carries the window style
float sid = floor(fract(vW.w + 0.001)*25.0 + 0.5);
float lit = 0.0;
if (kind > 0.5 && kind < 1.5){
  float fh = 3.3, cw = 2.7, wx = 0.30, y0 = 0.28, y1 = 0.80, litP = 0.42, arch = 0.0, has = 1.0;
  if (sid < 0.5){ fh = 2.9; cw = 3.2; }
  else if (sid < 1.5){ fh = 3.3; cw = 2.7; }
  else if (sid < 2.5){ fh = 3.0; cw = 2.4; }
  else if (sid < 3.5){ has = 0.0; }
  else if (sid < 4.5){ fh = 3.6; cw = 1.5; wx = 0.06; y0 = 0.10; y1 = 0.94; litP = 0.5; }
  else if (sid < 5.5){ fh = 1000.0; cw = 4.6; wx = 0.34; litP = 0.7; arch = 1.0; }
  else if (sid < 6.5){ fh = 5.0; cw = 4.0; wx = 0.30; y0 = 0.18; y1 = 0.84; litP = 0.3; arch = 1.0; }
  else if (sid < 7.5){ has = 0.0; }
  else if (sid < 8.5){ has = 0.0; }
  else if (sid < 9.5){ fh = 3.5; cw = 2.0; wx = 0.02; y0 = 0.34; y1 = 0.82; litP = 0.55; }
  else { fh = 1000.0; cw = 6.5; wx = 0.24; litP = 0.8; arch = 1.0; }
  vec2 c = vec2(vW.x/cw, (vW.y - 0.6)/fh);
  vec2 f = fract(c), id = floor(c);
  vec2 aw2 = clamp(fwidth(c), 0.0005, 1.0);
  float win;
  if (sid > 9.5){
    // station: one row of tall arched openings at street level, plain stone above
    float inX = step(wx, f.x)*step(f.x, 1.0 - wx);
    float r = (0.5 - wx)*cw, cy = 7.0 - r;
    float dx = (f.x - 0.5)*cw;
    win = inX*step(1.0, vW.y)*step(vW.y, cy) + step(length(vec2(dx, vW.y - cy)), r)*step(cy, vW.y);
    win *= step(9.0, vW.z);
  } else if (sid > 4.5 && sid < 5.5){
    // tall church windows with a round top, from 2.5 m up to 3 m under the eaves
    float top = vW.z - 3.0, bot = 2.5;
    float inX = step(wx, f.x)*step(f.x, 1.0 - wx);
    float r = (0.5 - wx)*cw, cy = top - r;
    float dx = (f.x - 0.5)*cw;
    win = inX*step(bot, vW.y)*step(vW.y, cy) + step(length(vec2(dx, vW.y - cy)), r)*step(cy, vW.y);
    win *= step(6.0, vW.z);
  } else {
    win = bd(wx, 1.0 - wx, f.x, aw2.x)*bd(y0, y1, f.y, aw2.y)*step((sid < 0.5 || (sid > 5.5 && sid < 6.5)) ? 0.0 : 0.5, c.y)*step(vW.y + 0.9, vW.z);
    if (arch > 0.5){                       // round tops on historic windows
      float r = (0.5 - wx), dy = (f.y - (y1 - r*cw/fh));
      win *= 1.0 - step(y1 - r*cw/fh, f.y)*step(r, length(vec2(f.x - 0.5, dy*fh/cw)));
    }
  }
  win *= has;
  // old town houses: shop fronts at street level (about half of the buildings)
  float shop = (sid > 0.5 && sid < 1.5 && vSeed > 0.5 && vW.z > 9.0) ? 1.0 : 0.0;
  float inShop = shop*step(vW.y, 3.9);
  vec2 sf = vec2(fract(vW.x/4.2), vW.y);
  float shopWin = bd(0.07, 0.93, sf.x, clamp(fwidth(vW.x/4.2), 0.0005, 1.0))*bd(0.45, 3.0, sf.y, clamp(fwidth(vW.y), 0.001, 3.0))*inShop;
  float fadeW = smoothstep(2.6, 7.0, min(fh, 6.0)*vPx);
  float fadeD = smoothstep(9.0, 22.0, min(fh, 6.0)*vPx);          // small details: only close up
  bool stucco = sid < 1.5 || (sid > 5.5 && sid < 6.5);
  // soft shading towards the ground, a darker plinth, a lighter cornice under the eaves
  diffuseColor.rgb *= 0.80 + 0.20*smoothstep(0.0, 9.0, vW.y);
  if (stucco){
    diffuseColor.rgb *= 1.0 - 0.22*step(vW.y, 0.8);
    float cor = step(vW.z - 0.55, vW.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.12, cor);
    diffuseColor.rgb *= 1.0 - 0.20*step(vW.z - 0.75, vW.y)*(1.0 - cor);
    diffuseColor.rgb *= 1.0 - 0.12*fadeD*step(f.y, 0.05)*step(0.5, c.y);     // a line at every floor
  }
  if ((sid > 6.5 && sid < 7.5) || sid > 9.5){   // stone blocks (monument; station above the arcade)
    float row = floor(vW.y/0.9);
    float jy = step(0.92, fract(vW.y/0.9)), jx = step(0.95, fract(vW.x/1.8 + 0.5*mod(row, 2.0)));
    diffuseColor.rgb *= 1.0 - 0.12*max(jx, jy)*smoothstep(6.0, 18.0, vPx);
  }
  if (sid > 2.5 && sid < 3.5) diffuseColor.rgb *= 1.0 - 0.09*step(0.95, fract(vW.x/6.0));   // panel seams
  // Street-level occlusion, stone courses, lintel and reveal shadows.
  diffuseColor.rgb *= .63+.37*smoothstep(.0,5.,vW.y);
  float weathering=h1(floor(vW.xy*vec2(4.,2.))+vSeed);
  diffuseColor.rgb*=1.+.085*fadeD*(weathering-.5);
  if(stucco||sid==6.){
    float plinth=1.-smoothstep(3.9,4.1,vW.y);
    float course=bd(.91,.995,fract(vW.y*2.),aw2.y*fh*2.);
    diffuseColor.rgb*=1.-plinth*(.11+.18*course*fadeD);
    float lintel=bd(wx-.10,1.1-wx,f.x,aw2.x)*bd(y1+.025,y1+.085,f.y,aw2.y);
    float below=bd(wx-.09,1.09-wx,f.x,aw2.x)*bd(y0-.14,y0-.04,f.y,aw2.y);
    diffuseColor.rgb*=1.+(.16*lintel-.28*below)*fadeD;
  }
  // window frames and sills
  if (stucco){
    float fx = 0.05, fy = 0.045;
    float frame = bd(wx - fx, 1.0 - wx + fx, f.x, aw2.x)*bd(y0 - fy, y1 + fy, f.y, aw2.y)*step((sid < 0.5 || (sid > 5.5 && sid < 6.5)) ? 0.0 : 0.5, c.y)*step(vW.y + 0.9, vW.z);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.91, 0.86), frame*0.75*fadeD*(1.0 - inShop));
  }
  float rnd = h1(id + vec2(vSeed*37.0, sid*3.7));
  vec3 glass = sid > 4.5 && sid < 5.5 ? vec3(0.22, 0.26, 0.34)
             : mix(vec3(0.19, 0.25, 0.32), vec3(0.50, 0.63, 0.74), 0.22*f.y + 0.38*rnd);     // some panes mirror the sky
  if (sid > 3.5 && sid < 4.5) glass = mix(vec3(0.24, 0.36, 0.48), vec3(0.58, 0.72, 0.83), 0.55*f.y + 0.35*rnd);
  if (stucco){                                    // glazing bars
    float bm = y0 + (y1 - y0)*0.68, bar = max(bd(0.482, 0.518, f.x, aw2.x), bd(bm - 0.014, bm + 0.014, f.y, aw2.y));
    glass = mix(glass, vec3(0.90, 0.89, 0.86), bar*fadeD);
  }
  float shade=bd(wx,wx+.07,f.x,aw2.x)+bd(y1-.09,y1,f.y,aw2.y);
  glass*=1.-.33*min(shade,1.)*fadeD;
  glass+=vec3(.09,.115,.15)*smoothstep(3.,25.,vW.y)*(.4+.6*rnd);
  win *= 1.0 - inShop;
  diffuseColor.rgb = mix(diffuseColor.rgb, glass, win*0.92*fadeW);
  if (inShop > 0.5){
    vec3 aw = vSeed < 0.6 ? vec3(0.62, 0.20, 0.17) : vSeed < 0.7 ? vec3(0.16, 0.38, 0.32) : vSeed < 0.8 ? vec3(0.16, 0.28, 0.45) : vSeed < 0.9 ? vec3(0.78, 0.55, 0.16) : vec3(0.30, 0.30, 0.33);
    vec3 sg = mix(vec3(0.16, 0.20, 0.25), vec3(0.42, 0.50, 0.56), 0.3*h1(vec2(floor(vW.x/4.2), vSeed*91.0)) + 0.15*sf.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, sg, shopWin*fadeW);
    diffuseColor.rgb = mix(diffuseColor.rgb, aw, step(3.05, vW.y)*step(vW.y, 3.7)*0.9*fadeW);
  }
  float on = step(rnd, litP);
  float fadeL = smoothstep(1.8, 4.5, min(fh, 6.0)*vPx);
  diffuseColor.rgb = mix(mix(diffuseColor.rgb, glass, 0.20*has), diffuseColor.rgb, fadeW);
  lit = mix(0.16*has*step(vW.y + 0.9, vW.z)*litP*2.0, win*on*(0.7 + 0.3*h1(id.yx + vSeed)), fadeL);
  lit = max(lit, shopWin*0.85*fadeL);
} else if (kind > 2.5){
  // tiled roof: rows of tiles
  vec2 grid = vW.xy*vec2(3.1,2.6);
  vec2 px = max(fwidth(grid),vec2(.001));
  float fadeT = smoothstep(5.0,16.0,vPx)*(1.-smoothstep(.32,.68,max(px.x,px.y)));
  vec2 seam = abs(fract(grid+.5)-.5);
  vec2 line = 1.-smoothstep(vec2(.045)-.5*px,vec2(.045)+.5*px,seam);
  diffuseColor.rgb *= 1. + fadeT*(.11*(h1(floor(grid))-.5)-.16*line.y-.11*line.x);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.97, 0.99), uSnow*0.9);
} else if (kind > 1.5){
  diffuseColor.rgb *= 0.97 + 0.05*h1(floor(vW.xy*0.22));       // roofing felt in sheets
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.96, 0.98), uSnow*0.9);
}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
totalEmissiveRadiance += lit*uNight*vec3(1.0, 0.78, 0.45)*0.95;`)
      .replace("#include <dithering_fragment>", FOG_GLSL);
  };
  mat.customProgramCacheKey = () => "city-bldg-3";
  return mat;
}

/* ---------------- geometry helpers ---------------- */
function ringArea(r){ let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0])*(r[j][1] + r[i][1]); return a/2; }
function segX(a, b, c, d){
  const cr = (o, p, q) => (p[0]-o[0])*(q[1]-o[1]) - (p[1]-o[1])*(q[0]-o[0]);
  return (cr(c, d, a) > 0) !== (cr(c, d, b) > 0) && (cr(a, b, c) > 0) !== (cr(a, b, d) > 0);
}
function insetRing(r, d, maxShare = 0.9){                              // r counter-clockwise, without closing point
  const n = r.length, out = [];
  for (let i = 0; i < n; i++){
    const p = r[(i - 1 + n) % n], c = r[i], q = r[(i + 1) % n];
    let e1x = c[0] - p[0], e1y = c[1] - p[1], e2x = q[0] - c[0], e2y = q[1] - c[1];
    const l1 = Math.hypot(e1x, e1y) || 1, l2 = Math.hypot(e2x, e2y) || 1;
    e1x /= l1; e1y /= l1; e2x /= l2; e2y /= l2;
    const n1 = [-e1y, e1x], n2 = [-e2y, e2x];             // inward normals for a CCW ring
    const bx = n1[0] + n2[0], by = n1[1] + n2[1], dn = 1 + n1[0]*n2[0] + n1[1]*n2[1];
    if (dn < 0.25) return null;                           // very sharp corner
    out.push([c[0] + bx/dn*d, c[1] + by/dn*d]);
  }
  // valid only if it is still a simple ring, same direction, clearly smaller
  if (ringArea(out) <= 0 || ringArea(out) > maxShare*ringArea(r)) return null;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++){
    if (i === 0 && j === n - 1) continue;
    if (segX(out[i], out[(i+1)%n], out[j], out[(j+1)%n])) return null;
  }
  return out;
}

// drop points that do not change the outline (short edges, points on a straight wall)
function cleanRing(r){
  let o = r.filter((p, i) => { const q = r[(i + 1) % r.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.35; });
  for (let i = 0; i < o.length && o.length > 3; ){
    const a = o[(i - 1 + o.length) % o.length], b = o[i], c = o[(i + 1) % o.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    if (Math.abs((c[0] - a[0])*(b[1] - a[1]) - (c[1] - a[1])*(b[0] - a[0]))/L < 0.3) o.splice(i, 1); else i++;
  }
  return o.length >= 3 ? o : r;
}

/* ---------------- buildings ---------------- */
// Leipzig landmarks in their real colours. Found by the name of a point of interest, or (when the map data has
// no point) by their location; r = metres around them that belong to the landmark (they are mapped in parts).
const LM = (name, lon, lat, r, type, wall, roof, spire, dome) => ({name, lon, lat, r, type,
  wall:hexRGB(wall), roof:roof && hexRGB(roof), spire:spire && hexRGB(spire), dome});
const CITY_LANDMARKS = [
  LM(/Völkerschlachtdenkmal|Voelkerschlachtdenkmal/, 12.41325, 51.31226, 95, "monument", "#7d756b", "#6f685f", null),
  LM(/Hauptbahnhof|Leipzig Hbf/, 12.38215, 51.34560, 210, "station", "#ddd0b0", "#b7bdc3", null),
  LM(/Thomaskirche/, 12.37255, 51.33918, 45, "church", "#ebe4d2", "#4f555c", "#5f8d7a"),
  LM(/Nikolaikirche/, 12.37795, 51.34045, 45, "church", "#ddd6c6", "#565c63", "#5a6067"),
  LM(/Altes Rathaus/, 12.37525, 51.34055, 45, "historic", "#efe7d3", "#8e4232", "#6e9a86"),
  LM(/Neues Rathaus/, 12.37125, 51.33545, 85, "historic", "#d2c7ae", "#5d7f70", "#5f8b78"),
  LM(/Alte Börse/, 12.37545, 51.34130, 25, "historic", "#e6b9a4", "#7a3c30", "#6e9a86"),
  LM(/Russische Gedächtniskirche|Russisch-Orthodoxe|St\.-Alexi/, 12.38965, 51.32390, 35, "church", "#f3efe6", "#d6a93b", "#d6a93b", "onion"),
  LM(/Bundesverwaltungsgericht|Reichsgericht/, 12.36780, 51.33275, 70, "historic", "#d8c8a3", "#6a9884", "#6a9884", "dome"),
  LM(/Oper Leipzig|Opernhaus/, 12.38120, 51.34085, 50, "historic", "#e2d6ba", "#9b9a95", null),
  LM(/Gewandhaus/, 12.38075, 51.33835, 45, "office", "#d9d3c6", "#a2a19c", null),
  LM(/Paulinum|Augusteum|Universitätskirche/, 12.37925, 51.33855, 40, "office", "#f0efea", "#d8d8d4", null),
  LM(/Grassi/, 12.38815, 51.33585, 60, "historic", "#c9a36a", "#5f6a70", null),
  LM(/Bayerischer Bahnhof/, 12.38145, 51.32995, 40, "station", "#d9c8a2", "#8d8f90", null),
];
function landmarkFor(name, x, y){
  if (name) for (const L of CITY_LANDMARKS) if (L.name.test(name)) return L;
  for (const L of CITY_LANDMARKS) if (Math.hypot((L.lon - x)*C_KX, (L.lat - y)*C_KY) < Math.min(L.r, 60)) return L;
  return null;
}

// what a building is, from a point of interest inside it or the land use around it
const POI_TYPE = {place_of_worship:"church", castle:"historic", monument:"monument", museum:"historic", town_hall:"historic",
                  theatre:"historic", library:"historic", attraction:"historic", palace:"historic", railway:"station",
                  college:"historic", university:"historic"};
const LU_TYPE = {industrial:"works", railway:"works", garages:"shed", commercial:"trade", retail:"trade", military:"works"};
function pointInRing(x, y, r){
  let ins = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++){
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi)*(y - yi)/(yj - yi) + xi) ins = !ins;
  }
  return ins;
}
function cityContext(){
  const pois = [], lus = [], G = 0.002;
  const cell = (x, y) => Math.floor(x/G) + "," + Math.floor(y/G);
  const pg = new Map();
  for (const f of map.querySourceFeatures(vectorSrc, {sourceLayer:"poi"})){
    if (f.geometry.type !== "Point") continue;
    const pr = f.properties || {}, name = String(pr["name:de"] || pr.name_de || pr.name || "").normalize("NFC");
    let t = POI_TYPE[pr.class];
    if (pr.class === "railway" && pr.subclass !== "station") t = null;
    if (/Völkerschlachtdenkmal/.test(name)) t = "monument";
    if (/Hauptbahnhof|Leipzig Hbf/.test(name)) t = "station";
    if (/Rathaus|Gewandhaus|Oper\b|Opernhaus|Museum|Reichsgericht|Bundesverwaltungsgericht|Augusteum|Paulinum/.test(name)) t = t || "historic";
    const [x, y] = f.geometry.coordinates;
    if (!t && !landmarkFor(name, x, y)) continue;
    const lm = landmarkFor(name, x, y);
    if (lm) t = lm.type;
    const p = {x, y, t, name, lm};
    pois.push(p);
    const k = cell(x, y); let a = pg.get(k); if (!a) pg.set(k, a = []); a.push(p);
  }
  for (const f of map.querySourceFeatures(vectorSrc, {sourceLayer:"landuse"})){
    const t = LU_TYPE[(f.properties || {}).class]; if (!t) continue;
    for (const poly of polysOf(f.geometry)){
      const r = poly[0]; if (!r || r.length < 4) continue;
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const [x, y] of r){ x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      lus.push({r, t, x0, x1, y0, y1});
    }
  }
  return {pg, cell, lus, G};
}
function classify(ctx, ring, cx, cy, area, h){
  // a point of interest inside the outline
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [x, y] of ring){ x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  let hit = null, nearChurch = false, near = null;
  for (let gx = Math.floor((x0 - 0.003)/ctx.G); gx <= Math.floor((x1 + 0.003)/ctx.G); gx++)
    for (let gy = Math.floor((y0 - 0.002)/ctx.G); gy <= Math.floor((y1 + 0.002)/ctx.G); gy++)
      for (const p of ctx.pg.get(gx + "," + gy) || []){
        const d = Math.hypot((p.x - cx)*C_KX, (p.y - cy)*C_KY);
        if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1 && pointInRing(p.x, p.y, ring)) hit = p;
        else if (p.t === "church" && d < 45) nearChurch = true;
      }
  // landmarks: every part of them (also where the map has no point for it)
  for (const L of CITY_LANDMARKS){
    const d = Math.hypot((L.lon - cx)*C_KX, (L.lat - cy)*C_KY);
    if (d < L.r && (!near || d < near.d)) near = {L, d};
  }
  if (hit && hit.lm) near = {L:hit.lm, d:0};
  if (near){
    const L = near.L, tall = area < 300 && h >= 22;
    if (L.type === "church" || L.type === "historic") return {t: tall ? "tower_spire" : L.type, lm:L};
    if (L.type === "monument" || area > 250) return {t:L.type, lm:L};
  }
  if (hit) return {t: hit.t === "church" && area < 260 && h >= 22 ? "tower_spire" : hit.t};
  if (nearChurch && area < 260 && h >= 22) return {t:"tower_spire"};
  for (const l of ctx.lus)
    if (cx >= l.x0 && cx <= l.x1 && cy >= l.y0 && cy <= l.y1 && pointInRing(cx, cy, l.r)) return {t:l.t};
  return {t:null};
}
// Every map tile is read once and its buildings stay registered: moving or zooming never changes a house that is
// already there. D.cver counts the changes per square, so only squares with really new content are built again.
const tileOf = f => { const v = f._vectorTileFeature; return v && v._z !== undefined ? v._z + "/" + v._x + "/" + v._y : ""; };
function registry(D, limit){
  if (!D.reg || D.reg.size > limit){ D.reg = new Set(); D.tiles = new Set(); D.idx = new Map(); D.cver = new Map(); D.ver++; }
  const fresh = new Set(), touched = new Set();
  return {
    take(f){ const k = tileOf(f); if (k && (D.tiles.has(k) || +k.split("/")[0] < 14)) return false; if (k) fresh.add(k); return true; },
    add(k, key, e){ if (D.reg.has(key)) return; D.reg.add(key); let l = D.idx.get(k); if (!l) D.idx.set(k, l = []); l.push(e); touched.add(k); },
    touch(k){ touched.add(k); },
    done(){ for (const k of fresh) D.tiles.add(k); for (const k of touched) D.cver.set(k, (D.cver.get(k) || 0) + 1);
            D.featDirty = false; D.featAt = performance.now(); }
  };
}
// Neighbouring map tiles overlap by a strip, so what crosses a tile edge comes twice (and flickers where both copies
// have the same wall). Buildings: the tile with the middle keeps a whole one; one that a tile cuts off is cut at the edge.
function tileBox(k){ const [z, x, y] = k.split("/").map(Number), n = 2**z, la = v => Math.atan(Math.sinh(Math.PI*(1 - 2*v/n)))*180/Math.PI; return {w:x/n*360 - 180, e:(x + 1)/n*360 - 180, n:la(y), s:la(y + 1), bx:360/n*63/4096, by:(la(y) - la(y + 1))*63/4096}; }
function tileClip(r, B){
  for (const [ax, v, sg] of [[0, B.w, 1], [0, B.e, -1], [1, B.s, 1], [1, B.n, -1]]){
    const out = []; for (let i = 0; i + 1 < r.length; i++){ const a = r[i], b = r[i+1], ia = (a[ax] - v)*sg >= 0, ib = (b[ax] - v)*sg >= 0;
      if (ia) out.push(a); if (ia !== ib){ const t = (v - a[ax])/(b[ax] - a[ax]); out.push(ax ? [a[0] + (b[0] - a[0])*t, v] : [v, a[1] + (b[1] - a[1])*t]); } }
    if (out.length < 3) return null; out.push(out[0]); r = out;
  }
  return r;
}
function tilePoly(poly, B){
  const xs = poly[0].map(q => q[0]), ys = poly[0].map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (x0 >= B.w && x1 <= B.e && y0 >= B.s && y1 <= B.n) return poly;
  const cutX = (x0 < B.w && (x0 < B.w - B.bx || x1 > B.w + B.bx)) || (x1 > B.e && (x1 > B.e + B.bx || x0 < B.e - B.bx)), cutY = (y0 < B.s && (y0 < B.s - B.by || y1 > B.s + B.by)) || (y1 > B.n && (y1 > B.n + B.by || y0 < B.n - B.by));
  if (!cutX && !cutY){ const cx = (x0 + x1)/2, cy = (y0 + y1)/2; return cx >= B.w && cx < B.e && cy >= B.s && cy < B.n ? poly : null; }
  const o = tileClip(poly[0], B); return o && [o, ...poly.slice(1).map(r => tileClip(r, B)).filter(Boolean)];
}
function tileLine(ln, B){                             // the parts of a line inside its own tile
  if (ln.every(q => q[0] >= B.w && q[0] <= B.e && q[1] >= B.s && q[1] <= B.n)) return [ln];
  const out = []; let cur = null;
  for (let i = 0; i + 1 < ln.length; i++){
    const a = ln[i], b = ln[i+1], dx = b[0] - a[0], dy = b[1] - a[1]; let t0 = 0, t1 = 1;
    for (const [p, q] of [[-dx, a[0] - B.w], [dx, B.e - a[0]], [-dy, a[1] - B.s], [dy, B.n - a[1]]]){ if (p === 0){ if (q < 0) t1 = -1; } else if (p < 0) t0 = Math.max(t0, q/p); else t1 = Math.min(t1, q/p); }
    if (t0 >= t1){ cur = null; continue; }
    const P = t => t === 0 ? a : t === 1 ? b : [a[0] + dx*t, a[1] + dy*t];
    if (!cur || t0 > 0){ cur = [P(t0)]; out.push(cur); } cur.push(P(t1)); if (t1 < 1) cur = null;
  }
  return out;
}
/* roads and tracks as short pieces in a grid: "what lies at this point?" (metres: lon*C_KX, lat*C_KY) */
const SEG_CELL = 24;
function segAdd(S, r){
  if (!S.seg) S.seg = new Map();
  for (let i = 0; i + 1 < r.ln.length; i++){
    const ax = r.ln[i][0]*C_KX, ay = r.ln[i][1]*C_KY, bx = r.ln[i+1][0]*C_KX, by = r.ln[i+1][1]*C_KY, L = Math.hypot(bx - ax, by - ay); if (L < 0.05) continue;
    const s = {ax, ay, dx:(bx - ax)/L, dy:(by - ay)/L, L, hw:r.w/2, r}, m = r.w/2 + 3;
    for (let cx = Math.floor((Math.min(ax, bx) - m)/SEG_CELL); cx <= Math.floor((Math.max(ax, bx) + m)/SEG_CELL); cx++) for (let cy = Math.floor((Math.min(ay, by) - m)/SEG_CELL); cy <= Math.floor((Math.max(ay, by) + m)/SEG_CELL); cy++){
      const k = cx + "," + cy; let l = S.seg.get(k); if (!l) S.seg.set(k, l = []); l.push(s); }
  }
}
// the nearest road/track whose edge is closer than pad (below 3 m); test(r, piece) chooses what counts
function segAt(x, y, pad, test){
  let best = null;
  for (const s of CITYLOOK.s.seg?.get(Math.floor(x/SEG_CELL) + "," + Math.floor(y/SEG_CELL)) || []){
    const t = Math.max(0, Math.min(s.L, (x - s.ax)*s.dx + (y - s.ay)*s.dy)), d = Math.hypot(s.ax + s.dx*t - x, s.ay + s.dy*t - y) - s.hw;
    if (d < pad && (!best || d < best.d) && (!test || test(s.r, s))) best = {d, s};
  }
  return best;
}
const isRoad = r => r.kind === "road", isTrack = r => r.kind === "tram" || r.kind === "rail";
const streetVer = (x, y, r = 0) => { let v = CITYLOOK.s.ver*1000 || 0; const c = CITYLOOK.s.cver; if (!c) return 0; for (let i = Math.floor((x - r)/C_CHUNK); i <= Math.floor((x + r)/C_CHUNK); i++) for (let j = Math.floor((y - r)/C_CHUNK); j <= Math.floor((y + r)/C_CHUNK); j++) v += c.get(i + "," + j) || 0; return v; };
const localKX = (G, x, y) => { const mx = G.x + x*G.m, my = G.y - y*G.m; return [(mx*360 - 180)*C_KX, Math.atan(Math.sinh(Math.PI*(1 - 2*my)))*180/Math.PI*C_KY]; };
function cityResetBuildings(){ CITYLOOK.b.reg = null; CITYLOOK.b.idx = null; CITYLOOK.b.featDirty = true; }
function cityBuildingFeatures(){
  if (!PLACES.ready) return;
  const B = CITYLOOK.b, R = registry(B, 70000), ctx = cityContext(), lands = typeof underLandmark === "function";
  for (const f of map.querySourceFeatures(vectorSrc, {sourceLayer:"building"})){
    if (!R.take(f)) continue;
    const pr = f.properties || {};
    if (pr.hide_3d) continue;
    const tk = tileOf(f), TB = tk && tileBox(tk);
    for (const poly0 of polysOf(f.geometry)){
      if (!poly0[0] || poly0[0].length < 4) continue;
      const poly = TB ? tilePoly(poly0, TB) : poly0; if (!poly) continue;
      const ring = poly[0];
      if (!ring || ring.length < 4) continue;
      const key = ring[0][0].toFixed(6) + "," + ring[0][1].toFixed(6) + "," + ring.length + "," + (pr.render_height ?? "");
      if (B.reg.has(key)) continue;
      let sx = 0, sy = 0;
      for (const q of ring){ sx += q[0]; sy += q[1]; }
      sx /= ring.length; sy /= ring.length;
      if (lands && underLandmark(sx, sy)) continue;                      // has its own model (landmarks3d.js)
      const k = Math.floor(sx*C_KX/C_CHUNK) + "," + Math.floor(sy*C_KY/C_CHUNK);
      const sm = smallRoof(ring); if (sm === "shelter") continue;           // a bus shelter is no house; a canopy over a street is open below
      const h = sm ? Math.max(4.6, +(pr.render_height ?? 5) || 5) : +(pr.render_height ?? 8) || 8;
      // rough footprint area in m2, for the type guess
      let ar = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) ar += (ring[j][0] - ring[i][0])*C_KX*(ring[j][1] + ring[i][1])*C_KY;
      ar = Math.abs(ar/2);
      const c = classify(ctx, ring, sx, sy, ar, h);
      R.add(k, key, {poly, h, mh:sm ? Math.max(3.8, h - 0.8) : +(pr.render_min_height ?? 0) || 0, colour:pr.colour, key, cls:c.t, lm:c.lm || null, thin:!!sm});
    }
  }
  R.done();
}
function buildChunkBuildings(list, G, near, key){
  const P = [], C = [], W = [], S = [];
  let seed = 0;
  const tri = (a, b, c, col, w0, w1, w2) => {
    P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) C.push(col[0], col[1], col[2]);
    W.push(w0[0], w0[1], w0[2], w0[3], w1[0], w1[1], w1[2], w1[3], w2[0], w2[1], w2[2], w2[3]); S.push(seed, seed, seed);
  };
  const quad = (a, b, c, d, col, w0, w1, w2, w3) => { tri(a, b, c, col, w0, w1, w2); tri(a, c, d, col, w0, w2, w3); };
  const toLocal = ([lon, lat]) => {
    const mc = maplibregl.MercatorCoordinate.fromLngLat({lng:lon, lat}, 0);
    return [(mc.x - G.x)/G.m, -(mc.y - G.y)/G.m];
  };
  const V2 = p => new THREE.Vector2(p[0], p[1]);
  const FLAT = [0, 9, 0, 2];                                       // plain surface: no windows, no tiles
  // a flat cap over rings (outer + holes)
  const cap = (outer, holes, z, col, kind = 2) => {
    const all = outer.concat(...holes);
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(outer.map(V2), holes.map(h => h.map(V2)))){
      const q = [all[i], all[j], all[k]];
      tri([q[0][0], q[0][1], z], [q[1][0], q[1][1], z], [q[2][0], q[2][1], z], col, ...q.map(p => [p[0], p[1], 0, kind]));
    }
  };
  // a box standing on z0, turned to the direction (ux, uy); sides and top
  const box = (x, y, ux, uy, lx, ly, z0, z1, side, top) => {
    const c = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i, j]) => [x + ux*lx/2*i - uy*ly/2*j, y + uy*lx/2*i + ux*ly/2*j]);
    for (let i = 0; i < 4; i++){ const a = c[i], b = c[(i+1)%4];
      quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1], side, FLAT, FLAT, FLAT, FLAT); }
    quad([...c[0], z1], [...c[1], z1], [...c[2], z1], [...c[3], z1], top, FLAT, FLAT, FLAT, FLAT);
  };
  // sloped faces from ring A (height za) in to ring B (height zb)
  const slope = (A, B, za, zb, col) => {
    let u = 0;
    for (let i = 0; i < A.length; i++){
      const a = A[i], c = A[(i+1)%A.length], ta = B[B.length === 1 ? 0 : i], tc = B[B.length === 1 ? 0 : (i+1)%B.length];
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]), sl = Math.hypot(zb - za, ta[0] - a[0], ta[1] - a[1]);
      const w = (x, y) => [x, y, 0, 3];
      tri([a[0], a[1], za], [c[0], c[1], za], [tc[0], tc[1], zb], col, w(u, 0), w(u + L, 0), w(u + L, sl));
      if (B.length > 1) tri([a[0], a[1], za], [tc[0], tc[1], zb], [ta[0], ta[1], zb], col, w(u, 0), w(u + L, sl), w(u, sl));
      u += L;
    }
  };
  SURVEY.emit(key,toLocal,(value,...args)=>{seed=value;tri(...args)},near,(a,b,c,d,col)=>quad(a,b,c,d,col,FLAT,FLAT,FLAT,FLAT));
  for (const b of list){
    if (!b.thin && SURVEY.covers(b.poly)) continue;
    const rings = b.poly.map(r => { const o = r.map(toLocal); if (o.length > 1){ const a = o[0], z = o[o.length-1]; if (a[0] === z[0] && a[1] === z[1]) o.pop(); } return o; });
    if (rings[0].length < 3) continue;
    // outer counter-clockwise, holes clockwise
    if (ringArea(rings[0]) < 0) rings[0].reverse();
    for (let i = 1; i < rings.length; i++) if (ringArea(rings[i]) > 0) rings[i].reverse();
    rings[0] = cleanRing(rings[0]);
    const outer = rings[0], area = ringArea(outer), n = outer.length;
    if (area < 6) continue;
    let per = 0; for (let i = 0; i < n; i++) per += Math.hypot(outer[(i+1)%n][0] - outer[i][0], outer[(i+1)%n][1] - outer[i][1]);
    // chance values from the place on earth: the same in every tile load
    const hx = Math.round(b.poly[0][0][0]*1e5), hy = Math.round(b.poly[0][0][1]*1e5);
    const r1 = hash2(hx, hy, 17), r2 = hash2(hx, hy, 29), r3 = hash2(hx, hy, 41);
    seed = hash2(hx, hy, 53);
    const h = b.thin ? b.h : Math.max(b.h, b.mh + 2.5), mh = b.mh;
    // what kind of building (OpenMapTiles has no building type: guess from size and height)
    let type = b.cls;
    if (type === "trade") type = h > 30 || (area > 1800 && r2 < 0.45) ? "office" : null;
    if (type === "office" && h > 34) type = "tower";
    if (type === "works" && area < 60) type = "shed";
    if (!type){
      if (area < 45 || h < 4.5) type = "shed";
      else if (h > 34) type = "tower";
      else if (area > 2500 && h <= 13) type = "works";
      else if (area < 260 && h <= 13) type = "house";
      else if (h >= 15 && area > 900 && r2 < 0.35) type = "modern";
      else type = "block";
    }
    const style = TYPE_STYLE[type] ?? 1;
    const palette = PAL[type === "tower_spire" ? "church" : type] || PAL.block;
    const wall = b.lm ? b.lm.wall : b.colour && /^#[0-9a-f]{6}$/i.test(b.colour) ? hexRGB(b.colour) : cpick(palette, r1);
    const steep = type === "church" || type === "historic" || type === "tower_spire";
    const width = 2*area/per;                                      // about half the depth of a long building
    // ---- which roof
    const single = rings.length === 1 && mh === 0;
    let roof = "flat", rh = 0, top = null, top2 = null, ridge = null;
    const pitched = single && (type === "house" || steep || (type === "block" && h <= 26 && area < 2600 && r2 > 0.18) || (type === "shed" && area > 25 && r2 > 0.6));
    if (type === "tower_spire" && single) roof = "spire";
    else if (pitched && n === 4){
      const e = k => Math.hypot(outer[(k+1)%4][0] - outer[k][0], outer[(k+1)%4][1] - outer[k][1]);
      const L0 = (e(0) + e(2))/2, L1 = (e(1) + e(3))/2, k = L0 >= L1 ? 0 : 1, depth = Math.min(L0, L1);
      if (depth < 24){ ridge = {k, depth, len:Math.max(L0, L1)}; roof = "gable"; rh = Math.min(depth*(steep ? 0.7 : 0.42), h*(steep ? 0.5 : 0.42), steep ? 14 : 7); }
    } else if (pitched && n <= 40){
      for (const d of steep ? [clamp(width*0.8, 2, 8), 3, 1.6] : [clamp(width*0.42, 1.6, 3), 1.6, 1]){
        top = insetRing(outer, d, 0.97);
        if (top){ roof = "mansard"; rh = Math.min(d*(steep ? 1.4 : 1.35), h*0.4); break; }
      }
      if (top && !steep) top2 = insetRing(top, clamp(width*0.45, 1, 3.5), 0.97);
    }
    const slate = steep ? type === "church" || r2 < 0.5 : r3 < 0.28;
    const roofCol = b.lm?.roof || (roof === "flat" ? (type === "station" ? cpick(PAL.copper, r2) : type === "monument" ? wall : cpick(PAL.roofF, r2))
                                                   : cpick(slate ? PAL.slate : PAL.roofT, hash2(hx, hy, 61)));
    if (roof === "spire") rh = clamp(h*0.42, 6, 45);
    if (b.lm?.dome) rh = Math.min(rh, Math.sqrt(area)*0.9);
    if (!near && roof !== "spire") rh = 0;                         // far away: flat, in the colour of its roof
    const eave = h - rh;
    // ---- walls (every ring); x = metres along the wall, y = metres above ground, z = eave height
    for (const r of rings){
      let u = 0;
      for (let i = 0; i < r.length; i++){
        const a = r[i], c = r[(i + 1) % r.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
        if (L < 0.05) continue;
        // whole windows only: the pattern starts at the corner of each wall and is centred on it
        const w = (uu, z) => [uu, z, eave, 1 + style*0.04];
        quad([a[0], a[1], mh], [c[0], c[1], mh], [c[0], c[1], eave], [a[0], a[1], eave], wall, w(u, mh), w(u + L, mh), w(u + L, eave), w(u, eave));
        u += L;
      }
    }
    if (roof === "spire"){
      let cx = 0, cy = 0; for (const q of outer){ cx += q[0]; cy += q[1]; } cx /= n; cy /= n;
      const col = b.lm?.spire || cpick(r2 < 0.6 ? PAL.copper : PAL.slate, r1);
      if (b.lm?.dome){
        // a dome (or onion dome): rings that shrink towards the top
        const steps = 7, onion = b.lm.dome === "onion";
        const prof = k => { const a = k/steps*Math.PI/2;
          return onion ? [Math.min(1.25, Math.sin(Math.PI*k/steps*0.95 + 0.25)*1.3)*(1 - k/steps)**0.6, k/steps] : [Math.cos(a), Math.sin(a)]; };
        const at = ([s]) => outer.map(q => [cx + (q[0] - cx)*s, cy + (q[1] - cy)*s]);
        for (let k = 0; k < steps; k++) slope(at(prof(k)), at(prof(k + 1)), eave + rh*prof(k)[1], eave + rh*prof(k + 1)[1], col);
      } else slope(outer, [[cx, cy]], eave, h, col);
      continue;
    }
    if (!near){ cap(outer, rings.slice(1), h, roofCol); continue; }
    const brick = [0.60, 0.36, 0.28], trim = wall.map(v => Math.min(1, v*1.08));
    if (roof === "gable"){
      // ridge along the long side; the roof stands out a little over the walls
      const q = [0, 1, 2, 3].map(i => outer[(i + ridge.k) % 4]);            // q0-q1 and q2-q3: the long walls
      const mid = (a, b, t = 0.5) => [a[0] + (b[0] - a[0])*t, a[1] + (b[1] - a[1])*t];
      const hip = type === "house" ? r3 < 0.3 : r3 < 0.15 && !steep;
      let R0 = mid(q[3], q[0]), R1 = mid(q[1], q[2]);
      const over = Math.min(0.45, ridge.depth*0.06), dl = Math.hypot(R1[0] - R0[0], R1[1] - R0[1]) || 1;
      const ex = (R1[0] - R0[0])/dl, ey = (R1[1] - R0[1])/dl, drop = rh*over/(ridge.depth/2);
      if (hip){ const t = Math.min(0.35, ridge.depth*0.42/dl); [R0, R1] = [mid(R0, R1, t), mid(R0, R1, 1 - t)]; }
      else {
        for (const [a, c, R] of [[q[3], q[0], R0], [q[1], q[2], R1]])       // gable walls
          tri([a[0], a[1], eave], [c[0], c[1], eave], [R[0], R[1], h], wall, [0, 0, 0, 1.12], [0, 0, 0, 1.12], [0, 9, 0, 1.12]);
        R0 = [R0[0] - ex*over, R0[1] - ey*over]; R1 = [R1[0] + ex*over, R1[1] + ey*over];
      }
      const out = (p, sx, sy) => [p[0] + ex*sx*over - ey*sy*over, p[1] + ey*sx*over + ex*sy*over, eave - drop];
      const E = [out(q[0], -1, -1), out(q[1], 1, -1), out(q[2], 1, 1), out(q[3], -1, 1)];
      const sl = Math.hypot(ridge.depth/2, rh), w = (x, y) => [x, y, 0, 3], A = [...R0, h], B = [...R1, h];
      quad(E[0], E[1], B, A, roofCol, w(0, 0), w(dl, 0), w(dl, sl), w(0, sl));
      quad(E[2], E[3], A, B, roofCol, w(0, 0), w(dl, 0), w(dl, sl), w(0, sl));
      if (hip){ tri(E[1], E[2], B, roofCol, w(0, 0), w(ridge.depth, 0), w(ridge.depth/2, sl)); tri(E[3], E[0], A, roofCol, w(0, 0), w(ridge.depth, 0), w(ridge.depth/2, sl)); }
      if (type !== "church" && type !== "shed")
        for (let k = 0, m = Math.min(3, 1 + Math.floor(dl/16)); k < m; k++){
          const c = mid(R0, R1, (k + 0.3 + 0.4*r1)/m); box(c[0] - ey*0.9, c[1] + ex*0.9, ex, ey, 1.0, 0.6, h - 1.2, h + 1.0, brick, [0.35, 0.33, 0.32]);
        }
      // dormer windows on long, tall roofs
      if (type === "block" && rh > 2.6) dormers([[E[0], E[1]], [E[2], E[3]]], ridge.depth/2, rh);
    } else if (roof === "mansard"){
      slope(outer, top, eave, top2 ? eave + rh*0.86 : h, roofCol);
      if (top2){ slope(top, top2, eave + rh*0.86, h, roofCol.map(v => v*0.95)); }
      cap(top2 || top, [], h, top2 ? cpick(PAL.roofF, r1) : roofCol.map(v => v*0.95), 2);
      const d = Math.hypot(top[0][0] - outer[0][0], top[0][1] - outer[0][1]);
      if (type !== "church") dormers(outer.map((a, i) => [a, outer[(i+1)%n]]), Math.min(d, 3), rh*0.86);
      for (let k = 0; k < Math.min(4, 1 + Math.floor(per/50)); k++){
        const i = Math.floor(hash2(hx, hy, 70 + k)*n), t = top2 || top, a = t[i], c = t[(i+1)%n], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
        if (L > 3 && type !== "church") box((a[0] + c[0])/2, (a[1] + c[1])/2, (c[0] - a[0])/L, (c[1] - a[1])/L, 1.3, 0.7, h - 0.8, h + 1.2, brick, [0.35, 0.33, 0.32]);
      }
    } else {
      // flat roof: a raised edge around it, plant rooms and vents on big ones
      const holes = rings.slice(1), rim = area > 60 && type !== "shed" && n <= 60 ? insetRing(outer, 0.4, 0.999) : null;
      if (rim && !holes.length){
        const zr = h - 0.7;
        for (let i = 0; i < n; i++){
          const j = (i + 1) % n, a = outer[i], c = outer[j], ta = rim[i], tc = rim[j];
          quad([...a, h], [...c, h], [...tc, h], [...ta, h], trim, FLAT, FLAT, FLAT, FLAT);
          quad([...tc, zr], [...ta, zr], [...ta, h], [...tc, h], wall.map(v => v*0.85), FLAT, FLAT, FLAT, FLAT);
        }
        cap(rim, [], zr, roofCol);
      } else cap(outer, holes, h, roofCol);
      if (area > 260 && !steep && type !== "monument"){
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, li = 0, ll = 0;
        for (let i = 0; i < n; i++){ const p = outer[i], q = outer[(i+1)%n], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
          x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); if (L > ll){ ll = L; li = i; } }
        const p = outer[li], q = outer[(li+1)%n], ux = (q[0] - p[0])/ll, uy = (q[1] - p[1])/ll;
        const want = Math.min(7, 1 + Math.floor(area/420)), inner = insetRing(outer, 2.4, 0.99) || [];
        for (let k = 0, m = 0; k < want*3 && m < want && inner.length; k++){
          const x = x0 + (x1 - x0)*hash2(hx, hy, 90 + 2*k), y = y0 + (y1 - y0)*hash2(hx, hy, 91 + 2*k);
          if (!pointInRing(x, y, inner) || holes.some(r => pointInRing(x, y, r) || r.some(v => Math.hypot(v[0] - x, v[1] - y) < 4))) continue;
          if (m === 0) box(x, y, ux, uy, 4.6, 3.4, h - 0.7, h + 2.3, [0.80, 0.79, 0.76], [0.66, 0.66, 0.64]);
          else box(x, y, ux, uy, 2.2, 1.5, h - 0.7, h + 0.7, [0.74, 0.76, 0.78], [0.58, 0.61, 0.64]);
          m++;
        }
      }
    }
    // small windows standing in the roof slope along the given eaves; run = depth of the slope, rise = its height
    function dormers(edges, run, rise){
      if (rise < 1.9 || area < 90) return;
      const cheek = roofCol.map(v => v*0.85), pane = [0.24, 0.30, 0.37], dw = 1.35, dh = Math.min(1.5, rise*0.62);
      for (const [a, c] of edges){
        const L = Math.hypot(c[0] - a[0], c[1] - a[1]), m = Math.floor((L - 3)/4.2);
        if (m < 1 || m > 24) continue;
        const ux = (c[0] - a[0])/L, uy = (c[1] - a[1])/L, nx = -uy, ny = ux;     // inwards (ring is counter-clockwise)
        for (let k = 0; k < m; k++){
          const s = L*(k + 0.5)/m, in0 = run*0.16, z0 = eave + rise*0.16, z1 = z0 + dh, in1 = Math.min(run, run*(z1 - eave)/rise);
          const pt = (du, di, z) => [a[0] + ux*(s + du) + nx*di, a[1] + uy*(s + du) + ny*di, z], hwid = dw/2;
          const f0 = pt(-hwid, in0, z0), f1 = pt(hwid, in0, z0), f2 = pt(hwid, in0, z1), f3 = pt(-hwid, in0, z1), t0 = pt(-hwid, in1, z1), t1 = pt(hwid, in1, z1);
          quad(f0, f1, f2, f3, trim, FLAT, FLAT, FLAT, FLAT);
          const g = 0.2, e = in0 - 0.03;
          quad(pt(-hwid + g, e, z0 + 0.2), pt(hwid - g, e, z0 + 0.2), pt(hwid - g, e, z1 - 0.2), pt(-hwid + g, e, z1 - 0.2), pane, FLAT, FLAT, FLAT, FLAT);
          tri(f1, t1, f2, cheek, FLAT, FLAT, FLAT); tri(f0, f3, t0, cheek, FLAT, FLAT, FLAT);
          quad(f3, f2, t1, t0, cheek, FLAT, FLAT, FLAT, FLAT);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute("wuv", new THREE.Float32BufferAttribute(W, 4));
  g.setAttribute("seed", new THREE.Float32BufferAttribute(S, 1));
  g.computeVertexNormals();
  return g;
}

/* ---------------- streets ---------------- */
const ST_W = {motorway:13, trunk:12, primary:11, secondary:9.5, tertiary:8, minor:6.5, service:4.2, busway:6.5};
const ST_WALK = {primary:2.8, secondary:2.6, tertiary:2.4, minor:2.1};
/* The finished streets of Leipzig (public/streets, made once by scripts/build_streets.py): every kind of surface is one merged area,
   as wide as the measured kerbs; the lines beside them tell cars, people, stops and trees where a street is. */
const STREETS = {T:1200, files:null, got:new Map(), polys:new Map(), wait:0};
fetch("streets/index.json").then(r => r.ok ? r.json() : null).catch(() => null).then(d => { STREETS.files = new Set(d ? d.files : []); CITYLOOK.s.featDirty = true; repaint(); });
fetch("road-detail.json").then(r=>r.ok?r.json():null).then(d=>{
  if(d){STREETS.paint=d;repaint()}
}).catch(()=>{});
const streetTile = (x, y) => Math.floor(x/STREETS.T) + "_" + Math.floor(y/STREETS.T);
const built = (x, y) => STREETS.files.has(streetTile(x, y));                                // is there a finished street plan here? (metres)
function streetFiles(){                                                                     // the files around the viewer
  const pov = typeof POV !== "undefined" && POV.on ? POV : null, cv = map.getCanvas(), c = pov ? {lng:pov.lon, lat:pov.lat} : map.unproject([cv.clientWidth/2, cv.clientHeight*0.85]), x = c.lng*C_KX, y = c.lat*C_KY, R = 1250, T = STREETS.T, l = [];
  for (let i = Math.floor((x - R)/T); i <= Math.floor((x + R)/T); i++) for (let j = Math.floor((y - R)/T); j <= Math.floor((y + R)/T); j++) if (STREETS.files.has(i + "_" + j)) l.push([Math.hypot((i + 0.5)*T - x, (j + 0.5)*T - y), i + "_" + j]);
  if (STREETS.got.size > 24) for (const [k, d] of STREETS.got){ const [i, j] = k.split("_").map(Number); if (d && Math.hypot((i + 0.5)*T - x, (j + 0.5)*T - y) > 4500){ for (const q in d.c) STREETS.polys.delete(q); STREETS.got.delete(k); } }      // far away: forget its areas
  for (const [, k] of l.sort((a, b) => a[0] - b[0])) if (!STREETS.got.has(k) && STREETS.wait < 4){ STREETS.wait++; STREETS.got.set(k, null);
    fetch("streets/" + k + ".json").then(r => r.json()).then(d => { STREETS.got.set(k, d); for (const q in d.c) STREETS.polys.set(q, d.c[q]); }, () => setTimeout(() => STREETS.got.delete(k), 5000)).then(() => { STREETS.wait--; CITYLOOK.s.featDirty = true; CITYLOOK.s.featAt = 0; repaint(); }); }
}
const deltas = (q, x0, y0) => { const o = []; let a = 0, b = 0; for (let i = 0; i < q.length; i += 2){ a += q[i]; b += q[i+1]; o.push([(x0 + a/20)/C_KX, (y0 + b/20)/C_KY]); } return o; };
const nodeKey = p => p[0].toFixed(5) + "," + p[1].toFixed(5);
function cityStreetFeatures(){
  const S = CITYLOOK.s, before = S.reg, R = registry(S, 90000);
  if (S.reg !== before){ S.nodes = new Map(); S.seg = new Map(); S.reach = new Map(); S.tracks = false; S.files = new Set(); }
  // a long road is filed under the square of its middle: every other square it runs through remembers that one
  const reach = (ln, k) => { for (let i = 0; i + 1 < ln.length; i++){ const a = ln[i], b = ln[i+1], n = Math.max(1, Math.ceil(Math.hypot((b[0] - a[0])*C_KX, (b[1] - a[1])*C_KY)/80));
    for (let j = 0; j <= n; j++){ const q = Math.floor((a[0] + (b[0] - a[0])*j/n)*C_KX/C_CHUNK) + "," + Math.floor((a[1] + (b[1] - a[1])*j/n)*C_KY/C_CHUNK);
      if (q !== k){ let h = S.reach.get(q); if (!h) S.reach.set(q, h = new Set()); h.add(k); } } } };
  for (const [f, d] of STREETS.got){
    if (!d || d.seen && S.files.has(f)) continue; d.seen = true;
    for (const q in d.c) R.touch(q);
    if (S.files.has(f)) continue; S.files.add(f);                  // its lines are still known from the last visit
    const edits=ROAD_NODES[f]||{};
    const seams=new Map((edits.seams||[]).map(([id,...data])=>[id,data]));
    d.l.forEach(([cls,sf,w,fl,q],i)=>{
      const points=deltas(q,...d.o),up=!!(fl&2);
      if(points.length<2)return;
      let start=0,first=points[0],part=0;
      // Split only the traffic centreline. The surveyed road plan is continuous.
      for(const end of [...(edits[i]||[]),points.length-1]){
        const j=Math.floor(end),a=points[j],b=points[j+1]||a;
        const last=a.map((v,k)=>v+(b[k]-v)*(end-j));
        const ln=[first,...points.slice(Math.floor(start)+1,Math.ceil(end)),last];
        const m=ln[ln.length>>1],k=Math.floor(m[0]*C_KX/C_CHUNK)+","+Math.floor(m[1]*C_KY/C_CHUNK);
        const seam=seams.get(i);
        const e={uid:f+":"+i+":"+part++,ln,cls,kind:cls==="path"?"path":"road",oneway:!!(fl&1),w,bridge:up,sf,done:!up,sides:fl>>2&3,
          seam:seam&&(seam[0]===0?start===0:end===points.length-1)?seam:null};
        R.add(k,f+","+i+","+start,e);segAdd(S,e);reach(ln,k);
        start=end;first=last;
      }
    });
  }
  for (const f of map.querySourceFeatures(vectorSrc, {sourceLayer:"transportation"})){
    if (!R.take(f)) continue;
    const pr = f.properties || {};
    if (pr.brunnel === "tunnel") continue;          // bridges are drawn at deck height (heights from bridges.json)
    const cls = pr.class;
    let kind;
    if (ST_W[cls]) kind = "road";
    else if (cls === "path" && ["footway", "pedestrian", "cycleway", "path"].includes(pr.subclass)) kind = "path";
    else continue;
    const lines = f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [];
    const tk = tileOf(f), TB = tk && tileBox(tk);                 // outside the city: plain streets from the map tiles
    for (const ln of TB ? lines.flatMap(l => tileLine(l, TB)) : lines){
      if (ln.length < 2) continue;
      const key = ln[0][0].toFixed(6) + "," + ln[0][1].toFixed(6) + "," + ln[ln.length-1][0].toFixed(6) + "," + ln.length;
      if (S.reg.has(key)) continue;
      const m = ln[Math.floor(ln.length/2)];
      if ([m, ln[0], ln[ln.length-1]].some(q => built(q[0]*C_KX, q[1]*C_KY))) continue;
      const k = Math.floor(m[0]*C_KX/C_CHUNK) + "," + Math.floor(m[1]*C_KY/C_CHUNK);
      if (kind === "road" && cls !== "service") ln.forEach((q, i) => {               // how many arms meet here: 3 or more = a junction
        const n = nodeKey(q); S.nodes.set(n, (S.nodes.get(n) || 0) + (i === 0 || i === ln.length - 1 ? 1 : 2)); });
      const e = {ln, cls, kind, oneway:pr.oneway === 1, w:kind === "path" ? 2.2 : ST_W[cls], bridge:pr.brunnel === "bridge"};
      R.add(k, key, e); segAdd(S, e);
      reach(ln, k);
    }
  }
  // tram and railway tracks, from the page's own track data, in pieces that fit the squares
  if (!S.tracks && typeof TRACKS !== "undefined" && TRACKS){
    S.tracks = true;
    TRACKS.features.forEach((f, fi) => {
      if (f.properties?.tunnel) return;
      const kind = f.properties?.kind === "rail" ? "rail" : "tram";
      const lines = f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [f.geometry.coordinates];
      lines.forEach((c, li) => { for (let i = 0, u0 = 0; i + 1 < c.length; ){
        const ln = [c[i]], i0 = i; let len = 0;
        while (i + 1 < c.length && len < 120){ len += Math.hypot((c[i+1][0] - c[i][0])*C_KX, (c[i+1][1] - c[i][1])*C_KY); ln.push(c[++i]); }
        const m = ln[ln.length >> 1], k = Math.floor(m[0]*C_KX/C_CHUNK) + "," + Math.floor(m[1]*C_KY/C_CHUNK);
        const e = {ln, kind, cls:kind, w:kind === "rail" ? 3.0 : 2.5, u0, tid:fi + "," + li}; R.add(k, "t" + fi + "," + li + "," + i0, e); segAdd(S, e);
        u0 += len;
      } });
    });
  }
  R.done();
}
/* Street level is painted in a fixed order, like with a brush, so nothing lies "almost at the same height" and flickers:
   paths, all pavements, all asphalt as one surface, track beds only beside the asphalt, markings only where a single road
   lies (the stencil counts them), rails last. Bridges and cuttings follow with a normal depth test. */
const ST_BINS = ["path", "walk", "walkJ", "road", "roadJ", "track", "pathR", "walkR", "roadR", "trackR", "flat", "mark", "rail"];      // flat: the finished streets, in the order they are painted; J: patches at corners, R: not at street level
const ST_FULL = 0, ST_PLAIN = 1, ST_BED = 2, ST_RAILS = 3;
const ST_PASSES = [
  ["flat", ST_BED, -24], ["mark", ST_RAILS, -23], ["rail", ST_RAILS, -22],
  ["path", ST_FULL, -20], ["walk", ST_PLAIN, -19, "count"], ["walkJ", ST_PLAIN, -18, "fill"], ["walk", ST_FULL, -17, "single"],
  ["road", ST_PLAIN, -15, "count"], ["roadJ", ST_PLAIN, -14, "fill"], ["track", ST_BED, -13, "beside"], ["track", ST_BED, -12, "cover"], ["road", ST_FULL, -11, "single"], ["track", ST_RAILS, -10],
  ["pathR", ST_FULL, -9], ["walkR", ST_FULL, -8], ["roadR", ST_FULL, -7], ["trackR", ST_BED, -6], ["trackR", ST_RAILS, -5]];
function streetMaterials(L){
  const u = {...NIGHT.uniforms,uNight:{value:0}, uSnow:{value:0}, uWet:{value:0}, ...FOG_U}, S = (ref, func, op, x) => ({stencilWrite:true, stencilRef:ref, stencilFunc:func, stencilZPass:op, ...x});
  const how = {count:S(0, THREE.AlwaysStencilFunc, THREE.IncrementStencilOp), fill:S(0, THREE.EqualStencilFunc, THREE.IncrementStencilOp), single:S(1, THREE.EqualStencilFunc, THREE.KeepStencilOp),
               beside:S(0, THREE.EqualStencilFunc, THREE.KeepStencilOp), cover:S(0, THREE.LessStencilFunc, THREE.IncrementStencilOp, {colorWrite:false, depthWrite:false})};
  // the counters start again before the pavements and before the asphalt
  for (const ord of [-21, -16]){ const q = new THREE.Mesh(new THREE.PlaneBufferGeometry(2, 2), new THREE.ShaderMaterial({vertexShader:"void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader:"void main(){ gl_FragColor = vec4(0.0); }",
    colorWrite:false, depthTest:false, depthWrite:false, stencilWrite:true, stencilFunc:THREE.AlwaysStencilFunc, stencilZPass:THREE.ZeroStencilOp})); q.renderOrder = ord; q.frustumCulled = false; L.scene.add(q); }
  const list = ST_PASSES.map(([bin, pass, ord, st]) => { const m = streetMaterial(u, pass); m.userData.ord = ord; if (st) m.setValues(how[st]); if (!bin.endsWith("R")) m.depthFunc = THREE.AlwaysDepth;
    if (pass === ST_RAILS){ m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; m.depthWrite = false; } return m; });
  list.u = u; return list;
}
const streetSort = (a, b) => (a.material.userData.ord ?? a.renderOrder) - (b.material.userData.ord ?? b.renderOrder) || a.id - b.id;
function streetMaterial(u, pass){
  const mat = new THREE.MeshLambertMaterial({vertexColors:true, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2});
  mat.userData.u = {...u, uPass:{value:pass}};
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, mat.userData.u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uPass;\nattribute vec4 suv;\nattribute vec4 slen;\nvarying vec4 vS;\nvarying vec4 vL;\nvarying vec2 vW2;\nvarying float vDist;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvS = suv; vL = slen; vW2 = position.xy;")
      // pavement, road and rails lie a few centimetres above each other: keep that order at any distance
      .replace("#include <project_vertex>", "#include <project_vertex>\nvDist = gl_Position.w;\ngl_Position.z -= gl_Position.w*(suv.w > 5.5 ? (uPass > 2.5 ? 1.1e-5 : 9e-6) : suv.w > 2.5 && suv.w < 4.5 ? 3e-6 : 6e-6);");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec4 vS, vL;                                  // vL: length, junction at the start, junction at the end, extra
varying vec2 vW2; varying float vDist;
uniform sampler2D uRoadGlow;
uniform vec4 uGlowFrame;
uniform float uNight, uSnow, uWet, uFog, uPass; uniform vec3 uFogC;     // uPass: 0 everything, 1 surface only, 2 track bed, 3 rails
float segInk(vec2 p,vec2 a,vec2 b){vec2 d=b-a;return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.));}
float sh1(vec2 p){ p = mod(p, 289.0); p = fract(p*vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y)*p.x*7.13); }
float sn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
  return mix(mix(sh1(i), sh1(i + vec2(1,0)), f.x), mix(sh1(i + vec2(0,1)), sh1(i + vec2(1,1)), f.x), f.y); }
void roadGrain(inout vec3 rgb,float grain,float near,float px) {
    vec2 grainCoord=vW2*vec2(.31,.18);
    float wear=sn(grainCoord)+.35*sn(vW2*2.);
    float aggregate=sh1(floor(vW2*46.))-.5;
    float seam=abs(sn(vW2*.42+.3*sn(vW2*2.))-.52);
    float cracks=(1.-smoothstep(.001,.012,seam))*smoothstep(.52,.9,sn(vW2*.15));
    rgb *= .88+.23*wear+.27*grain*near+.22*aggregate*(1.-smoothstep(.012,.045,px))-.29*cracks*near;
    rgb+=uWet*vec3(.08,.12,.17)*smoothstep(.5,.86,wear);
  }
float lb(float a, float b, float x, float w){ return clamp((x - a)/w + 0.5, 0.0, 1.0)*clamp((b - x)/w + 0.5, 0.0, 1.0); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
// x: metres along, y: metres across (0 = centre), z: half width, w: 1 road, 2 road one-way, 3 pavement, 4 path, 5 junction, 6 tram, 7 railway
float px = max(length(fwidth(vW2))*0.75, 0.002), near = 1.0 - smoothstep(0.12, 0.45, px), wy = max(fwidth(vS.y), 0.002), wx = max(fwidth(vS.x), 0.002);
float snowy = 0.0;
if (vS.w > 19.5){                                       // markings and kerbs: soft edges, thinner than a pixel they fade away. vL.x: 0 line, 1 dashes, 2 stop line, 3 edge of a crossing, 4 zebra, 5 parking space, 6 kerb
  float a = lb(-vS.z, vS.z, vS.y, wy)*min(1.0, 2.0*vS.z/wy), ty = vL.x;
  if(ty>7.5){
    // Tyre wear follows the surveyed lane centres. Arrow bits run
    // left, straight, right, in the local direction of travel.
    float x=vS.x,y=vS.y,w=max(.011,.62*min(px,.2));
    if(ty<8.5){
      float track=1.-smoothstep(.07,.32,abs(abs(y)-.79));
      diffuseColor=vec4(vec3(.085,.091,.105),track*(.075+.095*sn(vW2*.63))*near);
    }else{
      float paint=0.;
      if(ty>15.5){
        vec2 p=vec2(x-1.,y);
        float wheels=abs(length(vec2(abs(p.x)-.54,p.y))-.295);
        float frame=min(segInk(p,vec2(-.54,0.),vec2(-.23,.43)),segInk(p,vec2(-.54,0.),vec2(.02,.04)));
        frame=min(frame,segInk(p,vec2(-.25,.48),vec2(.02,.04)));
        frame=min(frame,segInk(p,vec2(.02,.04),vec2(.31,.38)));
        frame=min(frame,segInk(p,vec2(-.22,.36),vec2(.31,.38)));
        frame=min(frame,segInk(p,vec2(.54,0.),vec2(.27,.53)));
        frame=min(frame,segInk(p,vec2(.27,.53),vec2(.44,.55)));
        frame=min(frame,segInk(p,vec2(-.37,.48),vec2(-.14,.48)));
        paint=1.-smoothstep(.025-w,.036+w,min(wheels,frame));
      }else{
        float code=floor(ty+.5)-8.;
        bool straight=mod(floor(code*.5),2.)>0.;
        paint=lb(.08,straight?4.1:3.12,x,w)*lb(-.115,.115,y,w);
        if(straight)paint=max(paint,lb(3.55,5.,x,w)*smoothstep(-w,w,(5.-x)*.31-abs(y)));
        float bend=straight?2.36:3.02;
        for(int dir=-1;dir<=1;dir+=2){
          if(dir==1?mod(code,2.)<.5:code<3.5)continue;
          float d=y*float(dir);
          float stem=lb(0.,.61,d,w)*lb(bend-.11,bend+.11,x,w);
          float head=lb(.48,1.08,d,w)*smoothstep(-w,w,(1.08-d)*.75-abs(x-bend));
          paint=max(paint,max(stem,head));
        }
      }
      diffuseColor=vec4(vec3(.97,.96,.90),paint*(.76+.22*sn(vW2*6.))*(1.-.30*uNight));
    }
  }else if(ty>6.5){
    diffuseColor=vec4(vec3(.96,.95,.89),a*.92);
  }else if(ty>5.5){
    float edge=abs(vS.y);
    float joint=lb(.012,.988,fract(vS.x),wx);
    float face=1.-smoothstep(.085,.14,edge);
    float gutter=lb(.025,.975,fract(vS.x*3.),wx*3.);
    vec3 base=vec3(.31,.32,.325)*(.79+.17*gutter+.18*sn(vW2*4.));
    vec3 stone=vec3(.78,.765,.715)*(.72+.24*joint+.10*sn(vW2*2.));
    vec3 colour=mix(base,stone,face);
    float slot=mod(vS.x+4.,24.);
    if(slot<.6 && edge>.16 && edge<.38){
      float holes=lb(.19,.35,edge,wy)*lb(.12,.75,fract(slot*16.),wx*16.);
      colour=vec3(.195,.20,.205)*(1.-.77*holes);
    }
    diffuseColor=vec4(colour,(1.-smoothstep(.34,.44,edge))*.96);snowy=.8;
  }
  else {
    if (ty > 0.5 && ty < 1.5) a *= lb(0.0, 3.0, mod(vS.x, 9.0), wx); else if (ty > 2.5 && ty < 3.5) a *= lb(0.0, 0.5, mod(vS.x, 0.8), wx); else if (ty > 3.5 && ty < 4.5) a *= lb(0.0, 0.5, mod(vS.x, 1.0), wx);
    diffuseColor = vec4(vec3(0.95, 0.95, 0.92), a*(ty > 4.5 ? 0.55 : 0.80 + 0.12*sn(vW2*3.0))*(1.0 - 0.3*uNight));
  }
} else if (vS.w > 9.5){                                 // the finished streets. 10 asphalt, 11 granite setts, 12 paving stones, 13 gravel, 14 concrete, 15 pavement, 16 grass bed, 17 ballast
  float broad = sn(vW2*0.05), grain = sn(vW2*9.0) - 0.5, k = vS.w;
  diffuseColor.rgb *= 0.97 + 0.06*broad; snowy = 0.45;
  if (k < 10.5) { roadGrain(diffuseColor.rgb,grain,near,px); }
  else if (k < 11.5){ vec2 p = vW2*vec2(5.6, 6.6); p.x += 0.5*mod(floor(p.y), 2.0) + 0.25*sn(vW2*1.3); float st = sh1(floor(p)), j = lb(0.07, 0.93, fract(p.x), fwidth(p.x))*lb(0.07, 0.93, fract(p.y), fwidth(p.y));
    diffuseColor.rgb *= 1.0 + near*(0.22*(st - 0.5) - 0.30*(1.0 - j)) + 0.07*(sn(vW2*0.9) - 0.5); }
  else if (k < 12.5){ vec2 p = vW2*vec2(5.0, 10.0); p.x += 0.5*mod(floor(p.y), 2.0); float j = lb(0.05, 0.95, fract(p.x), fwidth(p.x))*lb(0.08, 0.92, fract(p.y), fwidth(p.y)); diffuseColor.rgb *= 1.0 + near*(0.10*(sh1(floor(p)) - 0.5) - 0.13*(1.0 - j)); }
  else if (k < 13.5){ diffuseColor.rgb *= 0.95 + 0.10*sn(vW2*0.7) + 0.16*grain*near; snowy = 0.85; }
  else if (k < 14.5){ vec2 p = vW2/4.0; diffuseColor.rgb *= 1.0 + 0.05*grain*near - 0.12*near*(1.0 - lb(0.004, 0.996, fract(p.x), fwidth(p.x))*lb(0.004, 0.996, fract(p.y), fwidth(p.y))); }
  else if (k < 15.5){ vec2 p = vW2*1.25; p.x += 0.5*mod(floor(p.y), 2.0); diffuseColor.rgb *= 1.0 + near*(0.05*(sh1(floor(p)) - 0.5) - 0.13*(1.0 - lb(0.02, 0.98, fract(p.x), fwidth(p.x))*lb(0.02, 0.98, fract(p.y), fwidth(p.y)))); snowy = 0.8; }
  else if (k < 16.5){ diffuseColor.rgb = mix(vec3(0.50, 0.64, 0.36), vec3(0.60, 0.72, 0.42), sn(vW2*0.8))*(0.92 + 0.16*sn(vW2*8.0)*near); snowy = 0.95; }
  else { diffuseColor.rgb *= mix(1.0, 0.82 + 0.36*sh1(floor(vW2*6.0)), near); snowy = 0.7; }
  if (k < 12.5) diffuseColor.rgb *= 1.0 - 0.25*uWet;
} else if (vS.w < 2.5 || (vS.w > 4.5 && vS.w < 5.5)){
  // asphalt: large lighter and darker areas, repair patches, fine grain close up
  float broad = sn(vW2*0.06), grain = sn(vW2*9.0) - 0.5;
  float area = vS.w < 2.5 ? step(8.0, vL.w) : 0.0;          // on bridges and ramps: painted like the finished streets around them, so that no joint shows
  if(area>.5){
    diffuseColor.rgb *= .97 + .06*sn(vW2*.05);
    roadGrain(diffuseColor.rgb,grain,near,px);
  }else diffuseColor.rgb *= 0.96 + 0.08*broad + 0.12*grain*near;
  snowy = 0.45;
  if (vS.w < 2.5 && uPass < 0.5){
    float ay = abs(vS.y), hw = vS.z, big = step(7.5, 2.0*hw)*(1.0 - area);
    diffuseColor.rgb *= 1.0 - 0.07*lb(0.9, 1.7, abs(ay - hw*0.5 + 0.2)*1.6, 0.5)*big;         // worn wheel tracks
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.63, 0.62, 0.60), lb(hw - 0.28, hw + 1.0, ay, wy)*0.75*step(5.5, 2.0*hw)*(1.0 - area));   // gutter
    float s0 = vL.y > 0.5 ? vS.x - vL.y : 1e4, s1 = vL.z > 0.5 ? vL.x - vS.x - vL.z : 1e4, s = min(s0, s1);   // metres to the junction area
    float open = step(0.0, s - 5.2);
    float edge = lb(hw - 0.62, hw - 0.47, ay, wy)*big*open;
    float centre = vS.w < 1.5 ? lb(-0.07, 0.07, vS.y, wy)*(s < 22.0 ? 1.0 : lb(0.0, 3.0, mod(vS.x, area > 0.5 ? 9.0 : 7.5), wx)) : 0.0;
    if(area>.5 && vS.w>1.5 && hw>=3.1){
      float lanes=clamp(floor(2.*hw/3.25+.5),2.,4.);
      float spacing=2.*hw/lanes;
      float divider=mod(vS.y+hw+.5*spacing,spacing)-.5*spacing;
      centre=lb(-.07,.07,divider,wy)*step(.5*spacing,hw-ay)*lb(0.,3.,mod(vS.x,9.),wx);
    }
    centre *= step(5.8, 2.0*hw)*open;
    // the crossing for pedestrians: two dashed lines; the stop line lies before it, on the right half of the road
    float dash = lb(0.0, 0.5, mod(vS.y, 1.0), wy), ford = (lb(0.6, 0.78, s, wx) + lb(3.6, 3.78, s, wx))*dash*big;
    float lane = vS.w > 1.5 ? step(s1, s0) : (s1 < s0 ? step(vS.y, -0.1) : step(0.1, vS.y));
    float stopl = lb(4.6, 5.05, s, wx)*lane*step(ay, hw - 0.5)*step(6.4, 2.0*hw);
    float m = clamp(max(max(edge, centre), max(ford, stopl)), 0.0, 1.0)*(0.80 + 0.2*sn(vW2*3.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.95, 0.92), m*(0.88 - 0.35*uNight));
  }
  diffuseColor.rgb *= 1.0 - mix(0.30, 0.25, area)*uWet;
} else if (vS.w < 3.5){
  // pavement: Leipzig's granite slabs in the middle, small stones on both sides, a pale kerb
  float ay = abs(vS.y), e = vS.z - ay, slab = 1.0 - lb(0.02, 0.98, fract(vS.x/1.0), wx), cob = 1.0 - lb(0.12, 0.88, fract(vS.x*5.0), wx*5.0)*lb(0.12, 0.88, fract(vS.y*5.0), wy*5.0);
  float mid = lb(0.55, 1.75, e, wy);
  diffuseColor.rgb *= 0.95 + 0.08*sn(vW2*0.5);
  if (uPass > 0.5){ mid = 1.0; e = 9.0; slab = 1.0 - lb(0.02, 0.98, fract(vW2.x), wx)*lb(0.02, 0.98, fract(vW2.y), wx); }        // where pavements meet: plain slabs, no kerb across
  diffuseColor.rgb *= 1.0 - mix(0.16*cob, 0.14*slab, mid)*near; diffuseColor.rgb *= 1.0 - 0.07*(1.0 - mid);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.69, 0.67), lb(-0.2, 0.12, e, wy)*0.7);
  snowy = 0.8;
} else if (vS.w < 4.5){ diffuseColor.rgb *= 0.94 + 0.12*sn(vW2*0.7) + 0.10*(sn(vW2*7.0) - 0.5)*near; snowy = 0.85; }
else {
  // tracks: rails with a bright running surface in paving, in grass or on ballast
  float ay = abs(vS.y), rw = max(wy, 0.004), rail = min(1.0, 1.5*lb(0.695, 0.765, ay, rw)), shine = lb(0.705, 0.745, ay, rw);
  if (uPass > 2.5){                                  // rails only, with the dark groove beside them
    float groove = lb(0.60, 0.86, ay, rw), slab = vS.w > 6.5 ? 0.0 : 0.30*lb(0.0, 1.12, ay, 0.05);        // a slightly lighter strip carries tram rails in the asphalt
    diffuseColor.rgb = mix(vec3(0.60, 0.59, 0.57), vec3(0.26, 0.26, 0.27), groove); diffuseColor.a = max(rail, max(slab*(vL.w > 0.5 && vL.w < 1.5 ? 0.0 : 1.0), groove*(vS.w > 6.5 ? 0.35 : 0.6))); snowy = 0.0;
  } else if (vS.w > 6.5){
    float st = sh1(floor(vW2*6.0)), sl = lb(0.0, 0.26, mod(vS.x, 0.65), wx)*lb(-1.3, 1.3, vS.y, wy);
    diffuseColor.rgb *= mix(1.0, 0.82 + 0.36*st, near);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.64, 0.60)*(0.92 + 0.1*sn(vW2*4.0)), sl);
    snowy = 0.7;
  } else if (vL.w > 1.5) discard;                    // on a road: the asphalt runs through
  else if (vL.w > 0.5){                            // own track bed: grass, as on many Leipzig lines
    diffuseColor.rgb = mix(vec3(0.50, 0.64, 0.36), vec3(0.60, 0.72, 0.42), sn(vW2*0.8))*(0.92 + 0.16*(sn(vW2*8.0))*near);
    snowy = 0.95;
  } else {
    float slab = 1.0 - lb(0.01, 0.99, fract(vS.x/3.0), wx/3.0);
    diffuseColor.rgb *= 0.95 + 0.10*sn(vW2*0.6) - 0.10*slab*near;
    diffuseColor.rgb *= 1.0 - 0.10*lb(0.45, 1.0, ay, 0.1); snowy = 0.45;
  }
  if (uPass > 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.47, 0.46, 0.45), rail), diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.93), shine*(0.9 - 0.4*uNight));
}
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98), uSnow*snowy*(0.75 + 0.35*sn(vW2*0.35)));
if(uGlowFrame.w>0.0){
  vec2 q=(vW2-uGlowFrame.xy)*uGlowFrame.z;
  float edge=max(abs(q.x),abs(q.y));
  if(edge<.5)totalEmissiveRadiance+=texture2D(uRoadGlow,q+.5).rgb*
    (.23+diffuseColor.rgb*.95)*uGlowFrame.w*(1.-smoothstep(.38,.5,edge));
}`)
      .replace("#include <dithering_fragment>", FOG_GLSL);
  };
  mat.customProgramCacheKey = () => "city-street-6";
  return mat;
}
// heights along a line: on bridges, ramps and in trenches (from the page's bridges); 0 elsewhere
function streetHeights(ln, kind){
  const ready = typeof BRIDGES !== "undefined" && BRIDGES.O;
  if (!ready) return ln.map(p => [p[0], p[1], 0, 1]);
  const hill = kind === "path" && Math.abs(ln[0][0] - 12.4122) < 0.012 && Math.abs(ln[0][1] - 51.3130) < 0.008;
  const near = (lon, lat) => { const [x, y] = brXY(lon, lat); if (hill && hillZ(lon, lat) > 0.05) return true;
    const cx = Math.floor(x/BR_G), cy = Math.floor(y/BR_G);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (BRIDGES.grid.has((cx + i) + "," + (cy + j))) return true;
    return false; };
  const out = [];
  for (let i = 0; i + 1 < ln.length; i++){
    const a = ln[i], b = ln[i+1];
    const dx = (b[0] - a[0])*C_KX, dy = (b[1] - a[1])*C_KY, d = Math.hypot(dx, dy);
    let ex = dx, ey = dy;                                          // a tiny piece (tile edges) has no direction of its own: look further along the line
    for (let r = 1; Math.hypot(ex, ey) < 2 && r < ln.length; r++){ const p = ln[Math.max(0, i - r)], q = ln[Math.min(ln.length - 1, i + 1 + r)]; ex = (q[0] - p[0])*C_KX; ey = (q[1] - p[1])*C_KY; }
    const brg = Math.atan2(ex, ey)*180/Math.PI;
    const n = hill && d > 8 || near(a[0], a[1]) || near(b[0], b[1]) ? Math.max(1, Math.ceil(d/(kind==="rail"||kind==="tram"?2:3))) : 1;
    for (let k = 0; k < n; k++){
      const lon = a[0] + (b[0] - a[0])*k/n, lat = a[1] + (b[1] - a[1])*k/n;
      out.push([lon, lat, n > 1 || near(lon, lat) ? bridgeZ(lon, lat, brg, kind) || (hill ? hillZ(lon, lat) : 0) : 0, k === 0 ? 1 : 0]);   // 4th: a real corner
    }
    if (i + 2 === ln.length) out.push([b[0], b[1], near(b[0], b[1]) ? bridgeZ(b[0], b[1], brg, kind) || (hill ? hillZ(b[0], b[1]) : 0) : 0, 1]);
  }
  // points almost on top of each other make crooked corners: keep one of them
  const O = out.filter((p, i) => i === 0 || i === out.length - 1 && out.length < 3 || Math.hypot((p[0] - out[i-1][0])*C_KX, (p[1] - out[i-1][1])*C_KY) > 0.9 || i === out.length - 1);
  // the same at the end: a last bit shorter than that would turn the end of the road across the lanes
  const nO = O.length; if (nO > 2 && Math.hypot((O[nO-1][0] - O[nO-2][0])*C_KX, (O[nO-1][1] - O[nO-2][1])*C_KY) < 0.9) O.splice(nO - 2, 1);
  // between two corners only the points where the slope changes are needed
  const res = [O[0]];
  for (let a = 0; a + 1 < O.length; ){
    let b = a + 1;
    for (let c = b + 1; c < O.length && !O[c-1][3]; c++){
      let ok = true; for (let k = a + 1; k < c && ok; k++) ok = Math.abs(O[a][2] + (O[c][2] - O[a][2])*(k - a)/(c - a) - O[k][2]) < 0.025;
      if (!ok) break; b = c;
    }
    res.push(O[b]); a = b;
  }
  return O.length ? res : O;
}
const ST_COL = {asphalt:[0.275,0.296,0.32], walk:[0.63,0.625,0.60], path:[0.90,0.84,0.72],
                tram:[0.60,0.59,0.57], rail:[0.38,0.34,0.31]};
const ST_FLAT = {a:[10, 0.275,0.296,0.32], s:[11, 0.62,0.60,0.575], p:[12, 0.70,0.67,0.63], g:[13, 0.82,0.75,0.62], c:[14, 0.63,0.63,0.61], w:[15, 0.63,0.625,0.60], t:[16, 0.55,0.68,0.39], b:[17, 0.38,0.34,0.31]};
const ST_LIGHT = [10, 0.57,0.585,0.60], MARK_W = [0.06, 0.06, 0.25, 0.06, 2.0, 0.05, 0.13];              // asphalt of paths and car parks; half widths of the markings
// cut a piece of track into parts with grass and parts with paving: [points, own bed?, metres from the start]
function trackBeds(pts, len, G){
  const n = Math.max(1, Math.round(len/3)), own = [], ln = {pts, len};
  for (let i = 0; i <= n; i++){ const [x, y] = lanePoint(ln, len*i/n, 0), [X, Y] = localKX(G, x, y); own.push(!segAt(X, Y, 1.9, r => r.kind === "road" || r.kind === "path")); }
  // no short grass islands, and a little distance to the road
  const g = own.map((v, i) => v && own[Math.max(0, i - 1)] && own[Math.min(n, i + 1)]);
  for (let i = 0; i <= n; ){ let j = i; while (j <= n && g[j] === g[i]) j++; if (g[i] && (j - i)*len/n < 11 && i > 0 && j <= n) for (let k = i; k < j; k++) g[k] = false; i = j; }
  const out = []; let from = 0;
  const part = (a, b) => { const q = [], p0 = lanePoint(ln, a, 0), p1 = lanePoint(ln, b, 0); q.push([p0[0], p0[1], p0[3], 0]); let s = 0; for (let i = 0; i + 1 < pts.length; i++){ s += Math.hypot(pts[i+1][0] - pts[i][0], pts[i+1][1] - pts[i][1]); if (s > a + 0.05 && s < b - 0.05) q.push(pts[i+1]); } q.push([p1[0], p1[1], p1[3], 0]); return q; };
  for (let i = 1; i <= n; i++) if (i === n || g[i] !== g[from]){ const a = from ? (from - 0.5)*len/n : 0, b = i === n ? len : (i - 0.5)*len/n; const q = part(a, b), [mx, my] = lanePoint(ln, (a + b)/2, 0), [X, Y] = localKX(G, mx, my); q.road = !!segAt(X, Y, 0, isRoad); out.push([q, g[from], a]); from = i; }
  return out;
}
const pathLen = p => { let s = 0; for (let i = 0; i + 1 < p.length; i++) s += Math.hypot(p[i+1][0] - p[i][0], p[i+1][1] - p[i][1]); return s; };
// raised tracks where they run through asphalt or pavement: there the rails lie in that surface, at its height -> [points, in the road?, metres from the start]
function tracksInRoad(pts, len, tris){
  if (!tris.length || len < 0.5) return [[pts, false, 0]];
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of pts){ x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const T = tris.filter(([a, b, c]) => Math.max(a.x, b.x, c.x) > x0 - 2 && Math.min(a.x, b.x, c.x) < x1 + 2 && Math.max(a.y, b.y, c.y) > y0 - 2 && Math.min(a.y, b.y, c.y) < y1 + 2);
  if (!T.length) return [[pts, false, 0]];
  const top = (x, y, z) => { let h = null; for (const [a, b, c] of T){ const d = (b.y - c.y)*(a.x - c.x) + (c.x - b.x)*(a.y - c.y); if (Math.abs(d) < 1e-6) continue; const u = ((b.y - c.y)*(x - c.x) + (c.x - b.x)*(y - c.y))/d, v = ((c.y - a.y)*(x - c.x) + (a.x - c.x)*(y - c.y))/d; if (u < -0.001 || v < -0.001 || u + v > 1.001) continue; const q = u*a.h + v*b.h + (1 - u - v)*c.h; if (Math.abs(q - z) < 1.2 && (h === null || q > h)) h = q; } return h; };
  const n = Math.max(1, Math.round(len/2)), ln = {pts, len}, Q = []; for (let i = 0; i <= n; i++){ const [x, y, a, z] = lanePoint(ln, len*i/n, 0), l = top(x - Math.sin(a)*0.75, y + Math.cos(a)*0.75, z), r = top(x + Math.sin(a)*0.75, y - Math.cos(a)*0.75, z); Q.push([x, y, z, l === null || r === null ? null : Math.max(l, r)]); }
  const out = []; let a = 0; for (let i = 1; i <= n; i++) if (i === n || (Q[i][3] === null) !== (Q[a][3] === null)){ const on = Q[a][3] !== null; out.push([Q.slice(a, i + 1).map(q => [q[0], q[1], on && q[3] !== null ? q[3] : q[2], 1]), on, len*a/n]); a = i; }
  return out;
}
// squares with tram tracks are also built again when a road next door arrives (grass or paving?)
function streetSquareVer(k){
  const S = CITYLOOK.s; let v = 0; const l = S.idx?.get(k);
  if (l && l.some(r => r.kind === "tram")){ const [x, y] = k.split(",").map(Number); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (i || j) v += S.cver.get((x + i) + "," + (y + j)) || 0; }
  return S.ver + ":" + (S.cver?.get(k) || 0) + ":" + v + (STREETS.paint?.[k]?":lanes":"");
}
// the contact wire over the track, and a mast every 36 m on the outer side
function overhead(pts, len, r, wire, masts){
  if (len < 8) return;
  const hz = r.kind === "rail" ? 5.7 : 5.35;
  for (let i = 0; i + 1 < pts.length; i++) for (const p of [pts[i], pts[i+1]]) wire.push(p[0], p[1], p[2] + hz);
  const step = r.kind === "rail" ? 58 : 36, u0 = r.u0 || 0;
  for (let s = step - (u0 % step); s < len; s += step){
    const ln = {pts, len}, [x, y, a, z] = lanePoint(ln, s, 0), side = 2.35, mx = x + Math.sin(a)*side, my = y - Math.cos(a)*side;
    if (Math.abs(z) < 0.05 && !segAt(...localKX(CITYLOOK.s.G,mx,my),0.38,r=>isTrack(r)||isRoad(r))) masts.push([mx, my, a + Math.PI/2, z, r.kind === "rail" ? 1.12 : 1]);
  }
}
const overCut = (p, G) => { const [X, Y] = localKX(G, p[0], p[1]); return inOpening(X/C_KX, Y/C_KY); };
function buildChunkStreets(list, G, near, key){
  const signals=[], guides=[], rails=[], B = Object.fromEntries(ST_BINS.map(k => [k, {P:[], C:[], S:[], E:[]}])), lanes = [], wire = [], masts = [], nodes = CITYLOOK.s.nodes || new Map();
  let total = 0, j0 = 0, j1 = 0, ex = 0, uStart = 0;
  const toLocal = ([lon, lat, z, corner]) => {
    const mc = maplibregl.MercatorCoordinate.fromLngLat({lng:lon, lat}, 0);
    return [(mc.x - G.x)/G.m, -(mc.y - G.y)/G.m, z || 0, corner ?? 1];
  };
  let bin = null;
  const binOf = (kindW, a, b, join) => { if (bin && Math.abs(a) <= 0.06 && Math.abs(b) <= 0.06) return B[bin]; const k = kindW === 3 ? "walk" : kindW === 4 ? "path" : kindW > 5 ? "track" : "road"; return B[Math.abs(a) > 0.06 || Math.abs(b) > 0.06 ? k + "R" : join && k !== "path" ? k + "J" : k]; };
  const ribbon = (pts, off0, off1, z, col, kindW, halfW, centreOff) => {
    // band between offsets off0..off1 (metres, left positive) along pts
    let u = uStart;
    const N = pts.map((p, i) => {                                  // direction across at every point: at a bend both pieces share it, so no gap opens
      const d = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y); return l < 0.05 ? null : [-y/l, x/l]; }, A = i ? d(pts[i-1], p) : null, B = i + 1 < pts.length ? d(p, pts[i+1]) : null;
      if (!A || !B) return A || B; const c = 1 + A[0]*B[0] + A[1]*B[1]; return c < 0.9 ? null : [(A[0] + B[0])/c, (A[1] + B[1])/c]; });
    for (let i = 0; i + 1 < pts.length; i++){
      const a = pts[i], b = pts[i+1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.05) continue;
      const nx = -(b[1] - a[1])/L, ny = (b[0] - a[0])/L;
      // A joint must use the same cross-section on both adjacent spans,
      // including a tiny span inserted by height sampling on a bridge.
      const na = N[i] || [nx,ny], nb = N[i+1] || [nx,ny];
      const q = (p,n,o) => [p[0]+n[0]*o,p[1]+n[1]*o,p[2]+z+
        (kindW===20 && total===6 && Math.abs(o)<.10 ? .075:0)];
      const v = [q(a, na, off0), q(b, nb, off0), q(b, nb, off1), q(a, na, off1)];
      const s = [[u, off0 - centreOff, halfW, kindW], [u + L, off0 - centreOff, halfW, kindW],
                 [u + L, off1 - centreOff, halfW, kindW], [u, off1 - centreOff, halfW, kindW]];
      const {P, C, S, E} = binOf(kindW, a[2], b[2]); for (const k of [0, 1, 2, 0, 2, 3]){ P.push(...v[k]); C.push(...col); S.push(...s[k]); E.push(total, j0, j1, ex); }
      u += L;
    }
  };
  // a round patch at every bend and at both ends: no gaps at corners, junctions close up
  const joins = (pts, rad0, z, col, kindW, wide = [0, 0]) => {          // wide: a little more asphalt where streets meet, so no splinters of pavement stay between them
    const nseg = rad0 > 4 ? 12 : 8;
    for (let pi = 0; pi < pts.length; pi++){
      const p = pts[pi], rad = rad0 + (pi === 0 ? wide[0] : pi === pts.length - 1 ? wide[1] : 0);
      if (!p[3]) continue;                       // only at real corners and ends, not at the height steps
      const pa = pts[Math.max(0, pi - 1)], pb = pts[Math.min(pts.length - 1, pi + 1)];
      const end = pi === 0 || pi === pts.length - 1;                             // on bridges and ramps the bends are closed already: only the ends of the asphalt need a patch
      if ((!end || kindW !== 5) && (Math.abs(p[2]) > 0.3 || Math.abs(pa[2]) + Math.abs(pb[2]) > 0.3)) continue;
      // tilt the patch with the road's slope (on ramps), so it lies in the road surface
      const a = pts[Math.max(0, pi - 1)], b = pts[Math.min(pts.length - 1, pi + 1)];
      const ddx = b[0] - a[0], ddy = b[1] - a[1], dl = Math.hypot(ddx, ddy) || 1;
      const gx = (b[2] - a[2])/dl*ddx/dl, gy = (b[2] - a[2])/dl*ddy/dl;
      const {P, C, S, E} = binOf(kindW, p[2], p[2], true);
      for (let k = 0; k < nseg; k++){
        const a0 = k/nseg*2*Math.PI, a1 = (k + 1)/nseg*2*Math.PI;
        const zz = p[2] + z, c0 = Math.cos(a0)*rad, s0 = Math.sin(a0)*rad, c1 = Math.cos(a1)*rad, s1 = Math.sin(a1)*rad;
        const v = [[p[0], p[1], zz], [p[0] + c0, p[1] + s0, zz + gx*c0 + gy*s0], [p[0] + c1, p[1] + s1, zz + gx*c1 + gy*s1]];
        for (const q of v){ P.push(...q); C.push(...col); S.push(q[0] - p[0], q[1] - p[1], rad, kindW); E.push(0, 0, 0, 0); }
      }
    }
  };
  // the finished areas of this square
  const onRoad = [], F = STREETS.polys.get(key), [X0, Y0] = key ? key.split(",").map(v => v*C_CHUNK) : [0, 0], at2 = p => toLocal([p[0], p[1], 0, 1]);
  if (F){
    const area = (t, light) => { const [kind, ...col] = light && t[0] === "a" ? ST_LIGHT : ST_FLAT[t[0]], {P, C, S, E} = B.flat, z = light ? 0.10 : 0.13;
      for (const rings of t[1]){ const R = rings.map(q => deltas(q, X0, Y0).map(p => { const v = at2(p); return new THREE.Vector2(v[0], v[1]); })), all = R.flat();
        for (const f of THREE.ShapeUtils.triangulateShape(R[0], R.slice(1))) for (const i of f){ P.push(all[i].x, all[i].y, z); C.push(...col); S.push(0, 0, 0, kind); E.push(0, 0, 0, 0); } } };
    bin = "flat"; for (const t of F.p || []) area(t, true);
    for (const q of F.s || []) ribbon(deltas(q, X0, Y0).map(at2), -1.5, 1.5, 0.1, ST_COL.rail, 7, 1.5, 0);
    for (const t of F.r || []) area(t, false);
    bin = "mark"; const line = (q, ty) => { const w = MARK_W[ty] ?? (ty===7 ? .13 : 1.13), o = w + 0.12; total = ty; ribbon(deltas(q, X0, Y0).map(at2), -o, o, 0.13, [1, 1, 1], 20, w, 0); };
    // Taper both sides of the stone down to grade. The source edge
    // has no reliable left/right orientation, especially on islands.
    const [edits,paint,sites=[]]=STREETS.paint?.[key]||[[],[]], clipped=new Map(edits);
    for(const q of [...(F.k||[]),...paint.filter(([ty])=>ty===17).map(([,q])=>q)]){
      const points=deltas(q,X0,Y0).map(at2);
      total=6;
      for(const [a,b] of [[-.445,-.144],[-.144,-.092],[-.092,.092],[.092,.144],[.144,.445]])
        ribbon(points,a,b,.13,[1,1,1],20,MARK_W[6],0);
    }
    for(const [site,row] of sites.entries()){
      const [a,b,p]=deltas(row,X0,Y0).map(at2);
      const width=Math.hypot(b[0]-a[0],b[1]-a[1]);
      const ux=(a[1]-b[1])/width,uy=(b[0]-a[0])/width;
      const [offset,slot,cycle,controller]=SIGNAL_TIMES[key]?.[site]||[];
      signals.push({offset,slot,cycle,controller,x:p[0],y:p[1],cx:(a[0]+b[0])/2,cy:(a[1]+b[1])/2,ux,uy,width,angle:Math.atan2(uy,ux),wide:width>7.5});
    }
    for(const [ty,q] of paint)if(ty===8)guides.push(deltas(q,X0,Y0).map(at2));
    for(const [ty,q] of paint)if(ty===8)line(q,ty);
    (F.m||[]).forEach(([ty,q],i)=>{
      if(clipped.has(i)){for(const part of clipped.get(i))line(part,ty)}
      else line(q,ty);
    });
    for(const [ty,q] of paint)if(ty!==8&&ty!==17)line(q,ty);
    bin = null; total = 0;
    // on bridges, on ramps and in cuttings: the same kind of plan, every corner with its own height [x, y, z, metres along, metres to the left]
    for (const [sf, mk, hw, len, rings] of F.h || []){
      const R = rings.map(q => { const o = []; let x = 0, y = 0, z = 0, u = 0, v = 0; for (let i = 0; i < q.length; i += 5){ x += q[i]; y += q[i+1]; z += q[i+2]; u += q[i+3]; v += q[i+4]; const l = at2([(X0 + x/20)/C_KX, (Y0 + y/20)/C_KY]), w = new THREE.Vector2(l[0], l[1]); w.h = z/50; w.u = u/10; w.v = v/20; o.push(w); } return o; }), all = R.flat();
      const walk = mk === 3, path = mk === 4, lit = path && sf === "a", [k0, ...col] = lit ? ST_LIGHT : ST_FLAT[sf], kind = sf === "a" && (mk === 1 || mk === 2) ? mk : k0, dz = walk || path ? 0.1 : 0.13, {P, C, S, E} = B[walk ? "walkR" : path ? "pathR" : "roadR"];
      for (const f of THREE.ShapeUtils.triangulateShape(R[0], R.slice(1))) for (const i of f){ const w = all[i]; if (i === f[0] && !path) onRoad.push([all[f[0]], all[f[1]], all[f[2]]]); P.push(w.x, w.y, w.h + dz); C.push(...col); S.push(w.u, w.v, hw, kind); E.push(len, 0, 0, 9); }
    }
  }
  // The centre of a bridge polygon and the track can belong to
  // different chunks. Consult border neighbours for height, draw only once.
  if(list.some(r=>r.kind==="tram")){
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      if(!i&&!j)continue;
      const x=X0+i*C_CHUNK,y=Y0+j*C_CHUNK;
      const near=STREETS.polys.get(x/C_CHUNK+","+y/C_CHUNK);
      for(const [,mk,,,rings] of near?.h||[]){
        if(mk===4)continue;
        const R=rings.map(q=>{
          const a=[];let u=0,v=0,z=0;
          for(let l=0;l<q.length;l+=5){
            u+=q[l];v+=q[l+1];z+=q[l+2];
            const pt=at2([(x+u/20)/C_KX,(y+v/20)/C_KY]);
            a.push(Object.assign(new THREE.Vector2(pt[0],pt[1]),{h:z/50}));
          }
          return a;
        }), all=R.flat();
        for(const t of THREE.ShapeUtils.triangulateShape(R[0],R.slice(1))) onRoad.push(t.map(k=>all[k]));
      }
    }
  }
  // Square off rounded asphalt caps where a surveyed ramp meets the
  // flat plan. Interpolate both kerbs in the local cross-section frame.
  let seams=0;
  function rampMouth(r,pts,len,dir){
    const p=dir===1?pts[0]:pts.at(-1);
    if(Math.abs(p[2])>.14||len<4)return;
    const [X,Y]=localKX(G,p[0],p[1]);
    const a=lanePoint({pts,len},dir===1?0:len,0)[2],ux=Math.cos(a)*dir,uy=Math.sin(a)*dir;
    let best=null,score=Infinity;
    for(const {r:q} of CITYLOOK.s.seg?.get(Math.floor(X/SEG_CELL)+","+Math.floor(Y/SEG_CELL))||[]){
      if(!q.done||q.kind!=="road"||q.sf!=="a"||Math.abs(q.w-r.w)>4)continue;
      for(const sign of [1,-1]){
        const end=q.ln[sign===1?0:q.ln.length-1];
        const d=Math.hypot(end[0]*C_KX-X,end[1]*C_KY-Y);
        if(d>3||d>=score)continue;
        const b=at2(end),c=at2(sign===1?q.ln[1]:q.ln.at(-2));
        const angle=Math.atan2(b[1]-c[1],b[0]-c[0]),vx=Math.cos(angle),vy=Math.sin(angle);
        const dot=ux*vx+uy*vy;
        if(dot<.94||d+6*(1-dot)>=score)continue;
        score=d+6*(1-dot);best={q,b,vx,vy,sign};
      }
    }
    if(!best)return;
    const {q,b,vx,vy,sign}=best;
    const depth=Math.min(6,Math.max(3.5,q.w*.48));
    const section=(x,y,nx,ny,w)=>o=>[x-ny*o*w,y+nx*o*w];
    const start=section(b[0]-vx*depth,b[1]-vy*depth,vx,vy,q.w/2);
    const end=section(p[0]+ux*.45,p[1]+uy*.45,ux,uy,r.w/2);
    function band(lo,hi,lo2,hi2,sf,z){
      const v=[start(lo),end(lo2),end(hi2),start(hi)];
      const {P,C,S,E}=B.flat,[kind,...color]=ST_FLAT[sf];
      for(const i of [0,1,2,0,2,3]){
        P.push(...v[i],z); C.push(...color); S.push(0,0,0,kind); E.push(0,0,0,0);
      }
    }
    for(const side of [-1,1]){
      if(!(q.sides&(side*sign<0?1:2))||!(r.sides&(side*dir>0?1:2)))continue;
      const w=1+3.6/q.w,h=1+3.6/r.w;
      if(side>0)band(1,w,1,h,"w",.1);
      else band(-w,-1,-h,-1,"w",.1);
    }
    band(-1,1,-1,1,"a",.13);
    seams++;
  }
  for (const r of list){
    if(r.kind==="path"&&r.ln.every(p=>GARDEN.owns(p[0],p[1])))continue;
    const pts = (r.done ? r.ln.map(p => [p[0], p[1], 0, 1]) : streetHeights(r.ln, r.kind)).map(toLocal), hw = r.w/2;
    let len = 0; for (let i = 0; i + 1 < pts.length; i++) len += Math.hypot(pts[i+1][0] - pts[i][0], pts[i+1][1] - pts[i][1]);
    total = len;
    j0 = j1 = ex = uStart = 0;
    if (r.done){                                          // its area is drawn already: only for cars and people
      if(r.seam){
        const [end,dx,dy,u,v,width]=r.seam;
        const [x,y,a]=lanePoint({pts,len},end?len:0,0),dir=end?1:-1;
        const A=Math.cos(a)*dir,B0=Math.sin(a)*dir;
        const quad=[];
        for(const side of [-1,1]){
          quad.push([x-A*.65-B0*side*hw,y-B0*.65+A*side*hw],
                    [x+dx-u*.65+v*side*width/2,y+dy-v*.65-u*side*width/2]);
        }
        const {P,C,S,E}=B.flat,[kind,...col]=ST_FLAT.a;
        for(const i of [0,1,3,0,3,2]){
          P.push(...quad[i],.13);C.push(...col);S.push(0,0,0,kind);E.push(0,0,0,0);
        }
        seams++;
      }
      if (r.kind === "path"){ if (len > 14) lanes.push({pts, len, cls:"path", hw, walk:0, path:true, bridge:false, r}); }
      else if (len > 1) lanes.push({pts, len, cls:r.cls, hw, oneway:r.oneway, walk:r.sides ? hw + 1.1 : 0, sides:r.sides, j0, j1, bridge:false, r});
      continue;
    }
    if (r.kind === "tram" || r.kind === "rail"){
      rails.push({pts,train:r.kind==="rail",u:r.u0||0});
      if (built(r.ln[0][0]*C_KX, r.ln[0][1]*C_KY)){       // on the finished streets only the rails are missing; on bridges and ramps also the bed
        uStart = (r.u0 || 0) % 1950; ex = 1; overhead(pts, len, r, wire, masts); bin = "rail"; const bw = hw + 0.45, up = pts.some(p => Math.abs(p[2]) > 0.06);
        if (r.kind === "rail") ribbon(pts, -bw, bw, 0.15, ST_COL.rail, 7, bw, 0);
        else if (!up) ribbon(pts, -bw, bw, 0.15, ST_COL.tram, 6, bw, 0);
        else for (const [some, inRoad, u0] of tracksInRoad(pts, len, onRoad)) for (const [part, own, u1] of inRoad ? [[some, false, 0]] : trackBeds(some, pathLen(some), G)){ const u = u0 + u1; ex = inRoad ? 2 : own ? 1 : part.road ? 2 : 0; uStart = ((r.u0 || 0) + u) % 1950;
          if (own && part.every(p => p[2] > 1)){ ex = 1; ribbon(part, -bw, bw, 0.15, ST_COL.rail, 7, bw, 0); } else ribbon(part, -bw, bw, inRoad ? 0.18 : 0.15, ST_COL.tram, 6, bw, 0); }          // ballast on bridges, no grass
        bin = null; continue;
      }
      uStart = (r.u0 || 0) % 1950;                       // the pattern runs on from piece to piece
      overhead(pts, len, r, wire, masts);
      const bw = hw + 0.45;                              // beds of tracks side by side touch each other
      if (r.kind === "rail"){ ribbon(pts, -bw, bw, 0.15, ST_COL.rail, 7, bw, 0); continue; }
      // grass only where the track really has its own bed; paving at every road, crossing and path
      for (const [part, own, u] of trackBeds(pts, len, G)){ ex = own ? 1 : part.road ? 2 : 0; uStart = ((r.u0 || 0) + u) % 1950; ribbon(part, -bw, bw, 0.15, ST_COL.tram, 6, bw, 0); }
      continue;
    }
    if (r.kind === "path" && pts.some((p, i) => p[2] < 0.05 && overCut(p, G))){      // a path does not float over a cutting
      let run = []; for (const p of [...pts, null]){ if (p && !(p[2] < 0.05 && overCut(p, G))) run.push(p); else { if (run.length > 1) ribbon(run, -hw, hw, 0.09, ST_COL.path, 4, hw, 0); run = []; } }
      continue;
    }
    if (r.sf){                                             // a finished street where it runs over a bridge or ramp: its area is drawn already
      const path = r.kind === "path", sw = path ? 0 : ST_WALK[r.cls];
      if(!path&&r.sf==="a")for(const dir of [1,-1])rampMouth(r,pts,len,dir);
      if (len > 1) lanes.push({pts, len, cls:r.cls, hw, oneway:r.oneway, walk:path ? 0 : sw && r.sides ? hw + sw/2 : 0, sides:r.sides, path, j0, j1, bridge:true, r}); continue;
    }
    if (r.kind === "path"){ ribbon(pts, -hw, hw, 0.09, ST_COL.path, 4, hw, 0); joins(pts, hw, 0.09, ST_COL.path, 4); if (len > 30) lanes.push({pts, len, cls:"path", hw, walk:0, path:true, bridge:r.bridge}); continue; }
    const col = ST_COL.asphalt;                         // one colour: streets that meet become one surface
    // real junctions only (three or more arms): there the markings stop and the crossing and stop line lie
    if (len > 26 && r.cls !== "service"){ const mw = hw + 2.2; if ((nodes.get(nodeKey(r.ln[0])) || 0) > 2) j0 = mw; if ((nodes.get(nodeKey(r.ln[r.ln.length-1])) || 0) > 2) j1 = mw; }
    ribbon(pts, -hw, hw, 0.13, col, r.oneway ? 2 : 1, hw, 0);
    joins(pts, hw, 0.13, col, 5, r.cls === "service" ? [0, 0] : [r.ln[0], r.ln[r.ln.length-1]].map(q => (nodes.get(nodeKey(q)) || 0) > 2 ? 1.6 : 0));
    const sw = ST_WALK[r.cls];
    if (sw){                                   // pavement: one band under the road, wider on both sides
      ribbon(pts, -hw - sw, hw + sw, 0.1, ST_COL.walk, 3, hw + sw, 0);
      joins(pts, hw + sw, 0.1, ST_COL.walk, 3);
    }
    if (len > 1) lanes.push({pts, len, cls:r.cls, hw, oneway:r.oneway, walk:sw ? hw + sw/2 : 0, j0, j1, bridge:r.bridge, r});
  }
  const g = new THREE.BufferGeometry(), at = {}; let nV = 0; for (const k of ST_BINS){ at[k] = nV; nV += B[k].P.length/3; }
  for (const [name, q, n] of [["position", "P", 3], ["color", "C", 3], ["suv", "S", 4], ["slen", "E", 4]]){
    const o = new Float32Array(nV*n); for (const k of ST_BINS) o.set(B[k][q], at[k]*n); g.setAttribute(name, new THREE.BufferAttribute(o, n)); }
  const nrm = new Float32Array(nV*3); for (let i = 2; i < nrm.length; i += 3) nrm[i] = 1;
  g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  ST_PASSES.forEach(([bin], i) => { if (B[bin].P.length) g.addGroup(at[bin], B[bin].P.length/3, i); });
  return {g, lanes:Object.assign(lanes, {seams,wire, masts, rails, signals, guides, slots:(F?.c || []).map(([x, y, a]) => { const p = at2([(X0 + x/20)/C_KX, (Y0 + y/20)/C_KY]); return [p[0], p[1], a/100]; })})};
}

/* ---------------- chunk management (shared by buildings and streets) ---------------- */
function cityChunks(D, opts){
  const {minZ, radius, budget, featFn, buildFn, layer} = opts;
  const z = map.getZoom();
  if (z < minZ || !vectorSrc || !map.getSource(vectorSrc)){ for (const ch of D.chunks.values()) ch.mesh.visible = false; return; }
  const t0 = performance.now();
  if (!D.idx || (D.featDirty && t0 - D.featAt > 900 && (!map.isZooming() || t0 - D.featAt > 2500))) featFn();
  if (!D.idx){ D.featDirty = true; return; } // Vector tiles can arrive after the first frame.
  const verOf = opts.verOf || (k => D.ver + ":" + (D.cver?.get(k) || 0)), pov = typeof POV !== "undefined" && POV.on ? POV : null;
  const cv = map.getCanvas(), Wd = cv.clientWidth, Ht = cv.clientHeight;
  const near = pov ? {lng:pov.lon, lat:pov.lat} : map.unproject([Wd/2, Ht*0.85]);
  const cm = maplibregl.MercatorCoordinate.fromLngLat(near, 0);
  if (!D.G || Math.hypot(cm.x - D.G.x, cm.y - D.G.y)/D.G.m > 6000){
    for (const ch of D.chunks.values()){ layer.scene.remove(ch.mesh); ch.mesh.geometry.dispose(); }
    D.chunks.clear(); D.G = {x:cm.x, y:cm.y, m:cm.meterInMercatorCoordinateUnits()};
  }
  const b = map.getBounds(), C = C_CHUNK;
  const nx = near.lng*C_KX, ny = near.lat*C_KY, R = radius;
  const x0 = pov ? nx - R : Math.max(b.getWest()*C_KX - C, nx - R), x1 = pov ? nx + R : Math.min(b.getEast()*C_KX + C, nx + R);
  const y0 = pov ? ny - R : Math.max(b.getSouth()*C_KY - C, ny - R), y1 = pov ? ny + R : Math.min(b.getNorth()*C_KY + C, ny + R);
  const want = [];
  for (let cx = Math.floor(x0/C); cx <= Math.floor(x1/C); cx++)
    for (let cy = Math.floor(y0/C); cy <= Math.floor(y1/C); cy++){
      const d = Math.hypot((cx + 0.5)*C - nx, (cy + 0.5)*C - ny);
      if (d > R) continue;
      if (pov && ((cx + 0.5)*C - pov.lon*C_KX)*pov.dx + ((cy + 0.5)*C - pov.lat*C_KY)*pov.dy < -C*0.75) continue;    // behind the viewer
      want.push({k:cx + "," + cy, d});
    }
  want.sort((a, b) => a.d - b.d);
  const wanted = new Set(want.map(w => w.k));
  if (D.reach) for (const w of want.slice()) for (const k of D.reach.get(w.k) || []) if (!wanted.has(k)){ wanted.add(k); want.push({k, d:w.d}); }
  if (D.reach) want.sort((a, b) => a.d - b.d);
  for (const w of want){
    let ch = D.chunks.get(w.k);
    // the detail level has slack at its limit and does not change during a zoom: no popping
    const nearK = !ch ? w.d < opts.nearD : ch.near ? w.d < opts.nearD*1.5 : !map.isZooming() && w.d < opts.nearD;
    const ver = verOf(w.k);
    if (ch && ch.ver === ver && ch.near === nearK){ ch.mesh.visible = true; ch.used = t0; continue; }
    if (performance.now() - t0 > budget){ if (ch) ch.mesh.visible = true; continue; }
    const list = D.idx.get(w.k) || [];
    const built = buildFn(list, D.G, nearK, w.k);
    if (ch){ layer.scene.remove(ch.mesh); ch.mesh.geometry.dispose(); }
    const mesh = new THREE.Mesh(built.g || built, opts.material);
    mesh.matrixAutoUpdate = false;
    layer.scene.add(mesh);
    ch = {mesh, ver, near:nearK, used:t0, extra:built.lanes || null};
    D.chunks.set(w.k, ch);
    D.changed = true;
  }
  for (const [k, ch] of D.chunks){
    if (wanted.has(k)) continue;
    ch.mesh.visible = false;
    if (t0 - ch.used > (phoneish()?5500:12000)){ layer.scene.remove(ch.mesh); ch.mesh.geometry.dispose(); D.chunks.delete(k); D.changed = true; }
  }
  if (want.some(w => D.chunks.get(w.k)?.ver !== verOf(w.k))) map.triggerRepaint();
}
function placeChunks(D, o, m0){
  if (!D.G) return;
  const k = D.G.m/m0;
  for (const ch of D.chunks.values())
    ch.mesh.matrix.makeScale(k, k, k).setPosition((D.G.x - o.x)/m0, -(D.G.y - o.y)/m0, 0);
}
function cityCamera(L, matrix, o, m0){
  L.camera.projectionMatrix = new THREE.Matrix4().fromArray(typeof povMatrix === "function" ? povMatrix(matrix) : matrix)
    .multiply(new THREE.Matrix4().makeTranslation(o.x, o.y, 0))
    .multiply(new THREE.Matrix4().makeScale(m0, -m0, m0));
}
function cityLights(L){
  L.amb = new THREE.AmbientLight(0xffffff, 0.85); L.scene.add(L.amb);
  L.sun = new THREE.DirectionalLight(0xffffff, 0.75); L.sun.position.set(-0.6, 1, 1.4); L.scene.add(L.sun);
  L.shadowMat = {opacity:0}; L.glowMat = {opacity:0};      // applyAtmosphereToScene sets these
}

// balanced light for our own models: cool sky light from above, warm sun, no blown-out white walls
function cityGrade(L){
  // at dusk the bright sky still lights everything softly; at night the city glows a little by itself
  const dusk = atm.golden*(1 - (atm.wet || 0)), night = atm.night;
  // Blend V2 daylight into the existing V3 night palette.
  const day=atm.day;
  L.amb.intensity *= (.55+.14*day)*(1+.18*dusk+.45*night);
  L.sun.intensity *= (.90-.10*day)*(1+(.15+.20*day)*dusk);
  const p=L.sun.position, xy=Math.hypot(p.x,p.y)||1;
  p.z=Math.max(p.z,xy*(.85+.25*day-(.42-.07*day)*atm.golden));
  L.amb.color.r *= (.83+.12*day)*(1+(.035+.065*day)*dusk);
  L.amb.color.g *= .94+.04*day;
  L.amb.color.b *= (1.15-.09*day)*(1+(.04-.18*day)*dusk);
  L.sun.color.multiply(cityGrade.warm || (cityGrade.warm = new THREE.Color(1.05, 0.99, 0.88)));
}

/* ---------------- the buildings layer ---------------- */
const cityBuildingsLayer = {
  id:"city-3d", type:"custom", renderingMode:"3d",
  onAdd(m, gl){
    this.camera = new THREE.Camera(); this.scene = new THREE.Scene(); cityLights(this);
    this.mat = cityBuildingMaterial();
    this.renderer = new THREE.WebGLRenderer({canvas:m.getCanvas(), context:gl, antialias:true});
    this.renderer.autoClear = false;
  },
  render(gl, matrix){
    try { this.renderSafe(gl, matrix); } catch (e){ console.warn(this.id, e); }
  },
  renderSafe(gl, matrix){
    if (!state.opts.buildings3d || typeof POV !== "undefined" && POV.tunnel) return;
    applyAtmosphereToScene(this);
    cityGrade(this);
    const u = this.mat.userData.u;
    u.uNight.value = atm.windows; u.uSnow.value = atm.snow ? 1 : 0;
    const tr = map.transform, cz = map.getCenter();
    u.uPxPerM.value = (tr.cameraToCenterDistance || 1000)*512*Math.pow(2, map.getZoom())/(40075016*Math.cos(cz.lat*Math.PI/180));
    const phone = phoneish();
    SURVEY.update();
    cityChunks(CITYLOOK.b, {minZ:14,verOf:k=>CITYLOOK.b.ver+":"+(CITYLOOK.b.cver?.get(k)||0)+":"+SURVEY.version(k), radius: phone ? 1100 : 2600, nearD: phone ? 480 : 1300, budget: phone ? 5 : 8,
                        featFn:cityBuildingFeatures, buildFn:buildChunkBuildings, layer:this, material:this.mat});
    const o = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter(), 0), m0 = o.meterInMercatorCoordinateUnits();
    placeChunks(CITYLOOK.b, o, m0);
    if (typeof placeStops3D === "function") placeStops3D(this, o, m0);
    if (typeof placeLandmarks === "function") placeLandmarks(this, o, m0);
    if (typeof placeBillboards === "function") placeBillboards(this, o, m0);
    cityCamera(this, matrix, o, m0);
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
  }
};

/* ---------------- the streets + traffic layer (under the tram lines and labels) ---------------- */
const CAR_COLS = ["#d8d8d8","#2f3338","#f2f2f2","#9aa3ad","#b3262e","#1f4e8c","#6f7d5a","#c9a227","#55606b","#e6e1d6"].map(hexRGB);
const PED_COLS = ["#3b5b8c","#8c3b3b","#3b7d5b","#d0a040","#5e4b8c","#c06a2b","#2f2f2f","#e0e0e0"].map(hexRGB);
const KINDS3 = ["hatch", "saloon", "van"];
// street furniture: a lamp (arm towards the road) and a mast of the overhead wire (arm over the track)
const lampGeometry = () => mergeParts([[new THREE.CylinderBufferGeometry(0.05, 0.09, 6.4, 7).rotateX(Math.PI/2).translate(0, 0, 3.2), [0.30, 0.34, 0.36]],
  [G3.box(1.3, 0.07, 0.07, 0.6, 0, 6.4), [0.30, 0.34, 0.36]], [G3.box(0.62, 0.24, 0.10, 1.25, 0, 6.36), [0.36, 0.40, 0.42]], [G3.box(0.5, 0.18, 0.03, 1.25, 0, 6.30), [1, 0.96, 0.84]]]);
const mastGeometry = () => mergeParts([[new THREE.CylinderBufferGeometry(0.07, 0.12, 6.6, 7).rotateX(Math.PI/2).translate(0, 0, 3.3), [0.42, 0.47, 0.48]],
  [G3.box(2.5, 0.05, 0.05, 1.2, 0, 6.05), [0.42, 0.47, 0.48]], [G3.box(2.1, 0.03, 0.03, 1.1, 0, 5.62), [0.42, 0.47, 0.48]], [G3.box(0.03, 0.03, 0.45, 2.35, 0, 5.82), [0.30, 0.32, 0.33]]]);
const LANE_SPEED = {motorway:22, trunk:16, primary:13, secondary:12, tertiary:10, minor:7, service:4, busway:8};
const LANE_DENS = {motorway:1/45, trunk:1/50, primary:1/55, secondary:1/70, tertiary:1/90, minor:1/170, service:1/400, busway:0};
const LANE_LAMP = {primary:34, secondary:34, tertiary:32, minor:36};
const PARKED = {tertiary:0.05, minor:0.13};
function nearTram(x, y, masts){ for (const m of masts) if (Math.abs(m[0] - x) < 3 && Math.abs(m[1] - y) < 3) return true; return false; }
// Lane ends are sampled independently when street widths change. Match in
// metres, with a tighter vertical tolerance to keep overpasses separate.
function streetLinks(chunks,G){
  const grid=new Map(), active=new Map();
  const cell=(x,y)=>Math.floor(x/5)+","+Math.floor(y/5);
  for(const ch of chunks)for(const ln of ch.extra){
    if(!LANE_DENS[ln.cls])continue;
    active.set(ln.r,ln);
    ln.flow={1:[],"-1":[]};
    ln.next={};ln.junction={};
    for(const dir of ln.oneway?[1]:[1,-1]){
      const [x,y,a,z]=lanePoint(ln,dir===1?0:ln.len,0), k=cell(x,y);
      if(!grid.has(k))grid.set(k,[]);
      grid.get(k).push({x,y,z,ln,dir,angle:a+(dir<0?Math.PI:0)});
    }
  }
  if(chunks.some(ch=>ch.extra.some(l=>l.gateSignal)))ringGuides(active,G);
  function choices(ln,dir){
    if(ln.guide&&dir===1)return [ln.guide];
    if(dir in ln.next)return ln.next[dir];
    const [x,y,a,z]=lanePoint(ln,dir===1?ln.len:0,0);
    const options=[];
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      for(const q of grid.get(cell(x+i*5,y+j*5))||[]){
        if(q.ln===ln||Math.abs(q.z-z)>.65)continue;
        const d=Math.hypot(x-q.x,y-q.y),dot=Math.cos(a-q.angle)*dir;
        if(d<=1.8&&Math.abs(dot)<.85)ln.junction[dir]=true;
        if(dot<-.35||d>(dot>.88?4.5:1.8))continue;
        if(dot<.85&&(ln.bridge!==q.ln.bridge||ln.cls==="motorway"||q.ln.cls==="motorway"))continue;
        const cost=d+7*(1-dot)+(q.ln.cls===ln.cls?0:1.8)+.3*Math.abs(ln.hw-q.ln.hw);
        const lane=freeLane(q.ln,q.dir,G);
        if(lane===null)continue;
        options.push({ln:q.ln,dir:q.dir,lane,cost,dot});
      }
    }
    return ln.next[dir]=options.sort((a,b)=>a.cost-b.cost);
  }
  function next(ln,dir,seed){
    const paths=choices(ln,dir);
    if(ln.ringNext&&dir===1){
      const through=paths.find(q=>q.ln.r.uid===ln.ringNext);
      if(through)return through;
    }
    if(seed!==undefined&&paths.length>1){
      const p=ln.pts[dir>0?ln.pts.length-1:0];
      const roll=hash2(Math.round(p[0]),Math.round(p[1]),seed);
      if(roll<.3){
        const turns=paths.filter(q=>q.dot<.84&&q.ln.cls!=="service"&&choices(q.ln,q.dir).length);
        if(turns.length)return turns[Math.floor(roll/.3*turns.length)];
      }
    }
    return paths[0]||null;
  }
  function longEnough(ln,dir,seed){
    let distance=ln.len;
    for(let i=0;i<12&&distance<160;i++){
      const q=next(ln,dir,seed);
      if(!q)return false;
      ln=q.ln;dir=q.dir;distance+=ln.len;
    }
    return distance>=160;
  }
  return {active,next,longEnough,choices};
}
function lanePose(ln,dir,lane,s){
  if(ln.curve)return guidePoint(ln,s);
  const p=lanePoint(ln,s,-dir*lane);
  if(dir<0)p[2]+=Math.PI;
  return p;
}
// Cubic tangent to both driving lanes, shared across the handoff.
function junctionCurve(c,q){
  // Cache by both directed lanes. Dispatch and ambient cars can share
  // a turn, including its steering tangents, without per-car geometry.
  const ln=c.ln;
  const lines=ln.turns??=new WeakMap();
  let paths=lines.get(q.ln);
  if(!paths)lines.set(q.ln,paths=[]);
  const known=paths.find(p=>p.inPts===ln.pts&&p.outPts===q.ln.pts&&p.from===c.dir&&p.to===q.dir&&p.lane===c.lane&&p.out===q.lane);
  if(known)return known;
  const curve=makeTurn(c,q);
  paths.push(Object.assign(curve,{inPts:ln.pts,outPts:q.ln.pts,from:c.dir,to:q.dir,lane:c.lane,out:q.lane}));
  return curve;
}
function makeTurn(c,q){
  const span=Math.min(8,c.ln.len*.46,q.ln.len*.46);
  const a=lanePose(c.ln,c.dir,c.lane,c.dir>0?c.ln.len-span:span);
  const b=lanePose(q.ln,q.dir,q.lane,q.dir>0?span:q.ln.len-span);
  const h=Math.min(span,Math.hypot(b[0]-a[0],b[1]-a[1])*(q.dot<.8?.52:1/3));
  return {span,a,b,u:[a[0]+h*Math.cos(a[2]),a[1]+h*Math.sin(a[2])],
    v:[b[0]-h*Math.cos(b[2]),b[1]-h*Math.sin(b[2])]};
}
function curvePose({a,b,u,v},t){
  const f=1-t;
  const coord=i=>f*f*f*a[i]+3*f*f*t*u[i]+3*f*t*t*v[i]+t*t*t*b[i];
  const slope=i=>f*f*(u[i]-a[i])+2*f*t*(v[i]-u[i])+t*t*(b[i]-v[i]);
  return [coord(0),coord(1),Math.atan2(slope(1),slope(0)),a[3]*f+b[3]*t];
}
function streetCarPose(c){
  const p=unshiftedCarPose(c);
  if(c.shift){p[0]+=Math.sin(p[2])*c.shift;p[1]-=Math.cos(p[2])*c.shift}
  return p;
}
function unshiftedCarPose(c){
  const done=c.dir>0?c.s:c.ln.len-c.s,left=c.ln.len-done;
  if(c.entry&&done<c.entry.span)return curvePose(c.entry,.5+.5*done/c.entry.span);
  if(left<8){
    const q=nextStreet(c);
    if(q){
      const curve=c.exit||(c.exit=junctionCurve(c,q));
      if(left<curve.span)return curvePose(curve,.5-.5*left/curve.span);
    }
  }
  return lanePose(c.ln,c.dir,c.lane,c.s);
}
function advanceLane(c,recycle=false){
  const left=c.dir>0?c.ln.len-c.s:c.s;
  if(left>=0&&!recycle)return;
  const q=recycle?null:nextStreet(c);
  c.entry=q?(c.exit||junctionCurve(c,q)):null;c.exit=null;
  if(!q&&c.unit){c.retired=true;return}
  if(!q){
    // End of loaded network. Recycle from the original approach.
    Object.assign(c,c.origin);
    c.s=c.dir>0?8:c.ln.len-8;
  }else{
    Object.assign(c,q);c.doneLeg=null;
    c.s=c.dir>0?-left:c.ln.len+left;
  }
  const i=c.mates.indexOf(c);
  if(i>=0)c.mates.splice(i,1);
  c.mates=c.ln.flow[c.dir];c.mates.push(c);
}

function refreshTraffic(G){
  // cars and people for the street squares currently shown (deterministic per street)
  const T = CITYLOOK.traffic, cars = [], peds = [];
  const phone = phoneish(), capC = phone ? 220 : 520, capP = phone ? 160 : 380;
  const chunks = [...CITYLOOK.s.chunks.values()].filter(ch => ch.mesh.visible && ch.extra);
  // Allocate the limited lamp and traffic slots to the closest streets first.
  const distance=ch=>{
    const p=ch.extra[0]?.pts?.[0];
    return p?Math.hypot(p[0]-T.cx,p[1]-T.cy):Infinity;
  };
  chunks.sort((a,b)=>distance(a)-distance(b));
  trafficSignals(chunks,T);
  T.guides=guideGrid(chunks);
  const old=new Map();
  if(T.G===G)for(const c of T.cars){
    if(c.unit)continue;
    if(!old.has(c.origin.ln.r))old.set(c.origin.ln.r,[]);
    old.get(c.origin.ln.r)[c.slot]=c;
  }
  if(T.links)for(const ln of T.links.active.values()){ln.next=null;ln.flow=null;}
  T.links=streetLinks(chunks,G);
  for (const ch of chunks) for (const ln of ch.extra){
    const seed = Math.round(ln.pts[0][0]*13 + ln.pts[0][1]*7);
    const n = ln.len<18||ln.ringInside?0:Math.floor(ln.len*(LANE_DENS[ln.cls] || 0)+hash2(seed,7,23)*.75);
    for (let i = 0; i < n && cars.length < capC; i++){
      const dir = ln.oneway ? 1 : (i % 2 ? -1 : 1), lane = freeLane(ln, dir, G); if (lane === null) continue;       // this lane belongs to the tram
      const origin={ln,dir,lane}, prior=old.get(ln.r)?.[i];
      const current=prior && T.links.active.get(prior.ln.r);
      if(current){
        cars.push({...prior,ln:current,origin,exit:null});
        continue;
      }
      if(!T.links.longEnough(ln,dir,Math.abs(seed)+i))continue;
      cars.push({pending:true,origin,seed:Math.abs(seed)+i,slot:i,k:hash2(seed, i, 31) < 0.5 ? 0 : hash2(seed, i, 31) < 0.86 ? 1 : 2, ln, s:8+hash2(seed, i, 3)*Math.max(0,ln.len-16-(ln.gateSignal?.back||0)), dir, v:(LANE_SPEED[ln.cls] || 8)*(0.8 + 0.4*hash2(seed, i, 5)),
                 lane, col:CAR_COLS[Math.floor(hash2(seed, i, 7)*CAR_COLS.length)]});
    }
    if (ln.walk || ln.path){
      const np = Math.floor(ln.len/(ln.path ? 75 : 60));
      for (let i = 0; i < np && peds.length < capP; i++){
        const side = ln.path ? 0 : ln.sides && ln.sides < 3 ? (ln.sides === 1 ? 1 : -1) : hash2(seed, i, 19) < 0.5 ? 1 : -1, off = ln.path ? (hash2(seed, i, 23) - 0.5)*1.2 : side*(ln.walk + (hash2(seed, i, 23) - 0.5)*0.8);
        const runs = walkRuns(ln, side, G); if (!runs.length) continue;
        const [s0, s1] = runs[Math.floor(hash2(seed, i, 53)*runs.length)];                 // the stretch between two streets or tracks: they walk it up and down
        peds.push({s0, s1, off, k:hash2(seed, i, 37) < 0.5 ? 1 : 0, ph:hash2(seed, i, 39)*6, ln, s:s0 + hash2(seed, i, 11)*(s1 - s0), dir:hash2(seed, i, 13) < 0.5 ? 1 : -1, v:1.1 + 0.5*hash2(seed, i, 17),
                   col:PED_COLS[Math.floor(hash2(seed, i, 29)*PED_COLS.length)]});
      }
    }
  }
  // parked cars along the kerb, street lamps, masts of the overhead wire
  const stops = []; if (typeof STOPS3D !== "undefined" && STOPS3D.list) for (const s of STOPS3D.list){ const x = (s.x - G.x)/G.m, y = -(s.y - G.y)/G.m; if (Math.hypot(x - (T.cx || 0), y - (T.cy || 0)) < 1500) stops.push([x, y]); }
  // a parked car must not stand on another road, a path, a track, at a corner or near a stop
  const parkOk = (ln, x, y, a, own) => { if (stops.some(q => Math.abs(q[0] - x) < 28 && Math.abs(q[1] - y) < 28)) return false;
    for (const d of [-2.6, 0, 2.6]){ const [X, Y] = localKX(G, x + Math.cos(a)*d, y + Math.sin(a)*d); if (segAt(X, Y, 2.6, (r, s) => isTrack(r) || r.kind === "path" || (r.kind === "road" && Math.abs(s.dx*Math.cos(a) + s.dy*Math.sin(a)) < 0.94)) || segAt(X, Y, -0.9, r => isRoad(r) && r !== own)) return false; }
    return true; };
  let slotN = 0; const parked = [], lamps = [], masts = [], capK = phone ? 110 : 330, capS = phone ? 50 : 180, capL = phone ? 160 : 380, capM = phone ? 160 : 380;
  for (const ch of chunks){
    for (const m of ch.extra.masts || []) if (masts.length < capM && mastOk(m, G) && !masts.some(q => Math.abs(q[0] - m[0]) < 4.4 && Math.abs(q[1] - m[1]) < 4.4)) masts.push(m);
    ch.extra.slots?.forEach(([x, y, a], i) => {           // the real parking spaces
      if (slotN >= capS || hash2(Math.round(x), Math.round(y), 41) > 0.5) return; slotN++; const r = hash2(Math.round(x), i, 43); parked.push([x, y, a + (r*50 % 1 < 0.5 ? Math.PI : 0), 0, r < 0.55 ? 0 : r < 0.9 ? 1 : 2, CAR_COLS[Math.floor(hash2(i, Math.round(y), 47)*CAR_COLS.length)]]); });
    for (const ln of ch.extra){
      const seed = Math.round(ln.pts[0][0]*13 + ln.pts[0][1]*7);
      const share = ln.bridge ? 0 : PARKED[ln.cls] || 0;
      if (share && ln.len > 30) for (const side of [-1, 1]) for (let s = 18, i = 0; s < ln.len - 18 && parked.length < capK; s += 6.4, i++){
        if (hash2(seed + side, i, 41) > share) continue;
        const [x, y, a, z] = lanePoint(ln, s, side*(ln.r.done ? ln.hw - 0.75 : ln.hw + 0.15)); if (Math.abs(z) > 0.05 || !parkOk(ln, x, y, a, ln.r.done && ln.hw > 2.9 ? ln.r : null)) continue;
        const r = hash2(seed + side, i, 43);
        parked.push([x, y, a + (side > 0 ? Math.PI : 0), 0, r < 0.55 ? 0 : r < 0.9 ? 1 : 2, CAR_COLS[Math.floor(hash2(seed + side, i, 47)*CAR_COLS.length)]]);
      }
      const gap = LANE_LAMP[ln.cls];
      if (gap && ln.walk) for (let s = gap*0.5, i = 0; s < ln.len && lamps.length < capL; s += gap, i++){
        const side = ln.sides && ln.sides < 3 ? (ln.sides === 1 ? 1 : -1) : i % 2 ? 1 : -1, [x, y, a, z] = lanePoint(ln, s, side*(ln.hw + (ln.r.done ? 0.6 : 1.25))); if (Math.abs(z) > 0.05 || nearTram(x, y, masts)) continue;
        { const [X, Y] = localKX(G, x, y); if (segAt(X, Y, 0.4, r => isRoad(r) || isTrack(r)) || byWay(X, Y)) continue; }
        lamps.push([x, y, a - side*Math.PI/2, z, 1]);
      }
    }
  }
  // people waiting at the stops
  if (typeof STOPS3D !== "undefined" && STOPS3D.list) STOPS3D.list.forEach((s, i) => {
    if (s.hide) return; const x = (s.x - G.x)/G.m, y = -(s.y - G.y)/G.m; if (peds.length >= 395 || Math.hypot(x - (T.cx || 0), y - (T.cy || 0)) > 500) return;
    if (!s.wait) return; const n = Math.min(s.wait.length, Math.floor(hash2(i, 3, 61)*(s.rings.length ? 6.4 : 3.2)));          // on spots that are free of streets and tracks
    for (let k = 0; k < n; k++) peds.push({fixed:[x + s.wait[k][0], y + s.wait[k][1], s.a + Math.PI/2 + (hash2(i, k, 73) - 0.5)*1.8, s.H + 0.03], col:PED_COLS[Math.floor(hash2(i, k, 79)*PED_COLS.length)], k:hash2(i, k, 83) < 0.5 ? 1 : 0});
  });
  T.parked = parked; T.lamps = lamps; NIGHT.fixtures(G,T); T.masts = masts; T.fresh = true;
  // cars of the same lane, so that they keep their distance
  for(const c of cars){ c.mates=c.ln.flow[c.dir]; c.mates.push(c); }
  T.cars = cars; T.peds = peds; T.G = G; Dispatch.sync(T,true);
}
const isStreet = r => isRoad(r) || isTrack(r);
// the stretches of a pavement (side 1/-1) or path (0) that lie on no road and no track: [from, to] in metres along the street
function walkRuns(ln, side, G){
  const n0 = CITYLOOK.s.reg.size; let c = ln.runs; if (!c || c.n !== n0) c = ln.runs = {n:n0}; if (c[side]) return c[side];
  const out = [], n = Math.max(2, Math.ceil(ln.len/1.5)); let from = -1;
  for (let i = 0; i <= n + 1; i++){
    const ok = i <= n && (side ? [-0.45, 0, 0.45] : [-0.6, 0, 0.6]).every(d => { const [x, y] = lanePoint(ln, ln.len*i/n, side*ln.walk + d), [X, Y] = localKX(G, x, y); return !segAt(X, Y, 0.3, isStreet); });
    if (ok && from < 0) from = i; else if (!ok && from >= 0){ const a = ln.len*from/n + 0.8, b = ln.len*(i - 1)/n - 0.8; if (b - a > 7) out.push([a, b]); from = -1; }
  }
  return (c[side] = out);
}
const mastOk = (m, G) => { const [X, Y] = localKX(G, m[0], m[1]); return !segAt(X, Y, 0.45, isTrack) && !segAt(X, Y, 0.3, isRoad) && !byWay(X, Y); };
// is any track or raised way of the city here, at whatever height? Masts and lamps stand on the ground and would come up through it
const byWay = (X, Y) => { const lon = X/C_KX, lat = Y/C_KY; if (typeof snapAll === "function" && SNAP.ready) for (const k of ["rail", "tram"]) if (snapAll(k, lon*SNAP_KX, lat*SNAP_KY, 1.9).length) return true;
  if (!BRIDGES.O) return false; const [x, y] = brXY(lon, lat);
  return (BRIDGES.grid.get(Math.floor(x/BR_G) + "," + Math.floor(y/BR_G)) || []).some(e => { const t = Math.max(0, Math.min(e.len, (x - e.ax)*e.dx + (y - e.ay)*e.dy)); return e.prof && Math.hypot(e.ax + e.dx*t - x, e.ay + e.dy*t - y) < (e.k === "road" ? e.w/2 + 0.3 : e.k === "path" ? 1.4 : 1.9); }); };
// where in the road can cars of this direction drive without being on tram tracks? null: nowhere
function freeLane(ln, dir, G){
  let c = ln.free; if (!c || c.n !== CITYLOOK.s.reg.size || c.painted!==!!STREETS.paint) c = ln.free = {n:CITYLOOK.s.reg.size,painted:!!STREETS.paint}; if (c[dir] !== undefined) return c[dir];
  const std = ln.oneway ? 0 : Math.min(1.8, ln.hw*0.45, ln.r?.done && PARKED[ln.cls] ? Math.max(1.05, ln.hw - 2.7) : 9);
  const preferred=ln.oneway ? guideLane(ln,CITYLOOK.traffic.guides) : null;
  for (const lane of ln.oneway ? [preferred??(ln.hw>3.1?1.55:0), 0, 1.6, -1.6, 2.6, -2.6] : [std, ln.hw - 1.2]){
    if (Math.abs(lane) > ln.hw - 1) continue; let bad = 0, n = 0;
    for (let s = 3; s < ln.len; s += 7, n++){ const [x, y, a] = lanePoint(ln, s, -dir*lane), [X, Y] = localKX(G, x, y); if (segAt(X, Y, 1.0, (r, q) => isTrack(r) && Math.abs(q.dx*Math.cos(a) + q.dy*Math.sin(a)) > 0.8)) bad++; }
    if (bad <= Math.min(1, n*0.1)) return (c[dir] = lane);
  }
  return (c[dir] = null);
}
// Rail and bus envelopes in local street coordinates.
// A vehicle is tested only against nearby transit. File each obstacle
// in every 64 m cell touched by its clearance box, once per frame.
const TBOX=new Map(),railSweep=new Map();
const obstacleKey=(x,y)=>Math.floor(x/64)*65536+Math.floor(y/64);
function trafficBoxes(G,T){
  TBOX.clear();railSweep.clear();
  function add(p,r,grid=TBOX){
    for(let i=Math.floor((p[0]-r)/64);i<=Math.floor((p[0]+r)/64);i++)
      for(let j=Math.floor((p[1]-r)/64);j<=Math.floor((p[1]+r)/64);j++){
        const key=i*65536+j;
        if(!grid.has(key))grid.set(key,[]);
        grid.get(key).push(p);
      }
  }
  const loc=(lon,lat)=>{
    const q=maplibregl.MercatorCoordinate.fromLngLat({lng:lon,lat},0);
    return [(q.x-G.x)/G.m,-(q.y-G.y)/G.m];
  };
  stepTransitPriority(T,loc);
  for(const c of CAR_RECTS){
    if(c.type!==3)continue;
    const [x,y]=loc(c.lon,c.lat);
    if(Math.abs(x-T.cx)>900||Math.abs(y-T.cy)>900)continue;
    const a=c.brg*Math.PI/180;
    add([x,y,Math.sin(a),Math.cos(a),c.hl,c.hw],Math.hypot(c.hl+2,c.hw+2));
  }
  // The street layer renders before the transit layer. Build the rail
  // envelope directly from this replay time, not the previous GL frame.
  for(const vehicle of state.vehicles||[]){
    if(vehicle.type!==0&&vehicle.type!==2)continue;
    const pos=positionNow(vehicle.trip);
    if(!pos||pos.tunnel)continue;
    const [x,y]=loc(pos.lon,pos.lat);
    if(Math.abs(x-T.cx)>950||Math.abs(y-T.cy)>950)continue;
    const train=vehicle.type===2,half=LAYOUT[vehicle.type].nose;
    const v={...vehicle,si:pos.si,dist:pos.dist,back:backNow.get(vehicle.id)||0};
    const clock=transitTime(v.trip),time=clock<v.trip.stops[0][1]?clock+86400:clock;
    const limit=transitHolds.get(v.trip)?.limit??270;
    // Predict distance along the actual track, respecting station dwells
    // and bends. Reserve the complete consist and the swept nose.
    let d=-half;
    function point(offset){
      const p=pointOnTrip(v,offset),q=loc(p.lon,p.lat);
      q.push(tripZ(v,offset,p,pos.bearing,train?"rail":"tram"));
      return q;
    }
    let a=point(d);
    for(let sec=0;sec<=14;sec+=2){
      let end=half;
      if(sec){
        const next=positionAt(v.trip,time+sec);
        if(!next)break;
        end+=next.dist-pos.dist;
        for(let i=pos.si;i<next.si;i++)end+=tripSeg(v.trip,i).total;
      }
      end=Math.min(end,half+Math.min(limit,270));
      while(d<end-.001){
        d=Math.min(end,d+5);
        const b=point(d),dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
        if(len>.01){
          const box={x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,z:(a[2]+b[2])/2,
            u:dx/len,v:dy/len,l:len/2+.24,w:train?1.77:1.47,sec,yielding:limit===0};
          add([box.x,box.y,box],18,railSweep);
        }
        a=b;
      }
    }
  }
  updateRailSignals(T,loc);
}
function railConflict(box,horizon=0){
  const cell=railSweep.get(obstacleKey(box.x,box.y));
  if(cell)for(const item of cell){
    const train=item[2];
    if(train.sec<=horizon&&footprintsMeet(box,train))return true;
  }
  return false;
}
function boxHit(x,y,gl,gw,ahead=false){
  const cell=TBOX.get(obstacleKey(x,y));
  if(!cell)return false;
  for(const b of cell){
    const dx=x-b[0],dy=y-b[1];
    if(b.length===2){
      if(ahead&&Math.abs(dx)<3&&Math.abs(dy)<3)return true;
    }else if(Math.abs(dx*b[2]+dy*b[3])<b[4]+gl&&Math.abs(dx*b[3]-dy*b[2])<b[5]+gw)return true;
  }
  return false;
}
function driveCar(c, dt){                                 // returns false while a tram or bus is where the car would be
  const [x,y,a]=streetCarPose(c), ux=Math.cos(a), uy=Math.sin(a);
  const emergency=urgentCar(c),committed=c.clearing>0;
  let want=emergency?Math.min(21,Math.max(14,c.v*1.6))/c.v:1;
  if(c.yielding&&!committed)want=Math.min(want,.18);
  for (const d of [4, 7, 10]){ const X = x + ux*d, Y = y + uy*d; if (boxHit(X,Y,1.2,1.1,true)){ want = 0; break; } }
  // Speed-dependent spacing, with a hard minimum even on slow frames.
  const speed=c.v*(c.go??1),remaining=c.dir>0?c.ln.len-c.s:c.s;
  let limit=c.gate;
  // Mid-run crossings also occur away from road junctions. Brake
  // progressively before reaching a reserved rail corridor.
  if(!committed&&railSweep.size){
    const reach=Math.min(39,7+speed*speed/6);
    for(let d=1;d<=Math.min(reach,remaining);d+=2){
      const probe=vehicleBox(c,lanePose(c.ln,c.dir,c.lane,c.s+c.dir*d));
      if(railConflict(probe,6)){limit=Math.min(limit,Math.max(0,d-2.5));break}
    }
  }
  if(c.stopGap<Infinity){
    limit=Math.min(limit,c.stopGap);
    want=Math.min(want,Math.sqrt(5*c.stopGap)/c.v);
  }
  function follow(m,gap){
    if(m===c||m.pending||gap<=0||gap>40||rescuePass(c,m))return;
    if(m.parked&&m.box&&gap<24){
      const offset=Math.abs((m.box.x-x)*uy-(m.box.y-y)*ux);
      const width=c.body.w+m.body.w+.35;
      if(offset>width)return;
      // Pass a curbside stop only with enough paved width. Collision
      // checks below still protect oncoming traffic and merging cars.
      const shift=width+.18-(m.shift||0);
      if(!c.yielding&&shift>0&&shift<c.lane+c.ln.hw-c.body.w-.25){
        c.passing=m;c.passShift=shift;c.targetShift=-shift;
        want=Math.min(want,4/c.v);
      }
    }
    if(emergency&&(m.yielding||c.onTramLane)&&m.box){
      const offset=Math.abs((m.box.x-x)*uy-(m.box.y-y)*ux);
      if(offset>c.body.w+m.body.w+.16)return;
    }
    const space=Math.max(0,gap-5.8-(c.extra||0)-(m.extra||0)),lead=m.v*(m.go??1);
    limit=Math.min(limit,space);
    want=Math.min(want,Math.sqrt(lead*lead+5*Math.max(0,space-speed*.85))/c.v,space/((committed?.82:1.1)*c.v));
  }
  for(const m of c.mates)follow(m,(m.s-c.s)*c.dir);
  if(c.passing&&c.passing.parked&&c.passing.ln===c.ln&&(c.passing.s-c.s)*c.dir> -10){
    c.targetShift=-c.passShift;
    want=Math.min(want,4/c.v);
  }else c.passing=null;
  if(remaining<40){
    const q=nextStreet(c);
    if(q){
      for(const m of q.ln.flow[q.dir])follow(m,remaining+(q.dir>0?m.s:q.ln.len-m.s));
      const target=q.dot<.84?(emergency?7:c.unit?5:6.1):(LANE_SPEED[q.ln.cls]||8)*(emergency?1.65:1);
      want=Math.min(want,Math.sqrt(target*target+5*Math.max(0,remaining-7))/c.v);
    }
  }
  if(!emergency&&c.entry&&c.ln.len-remaining<c.entry.span)want=Math.min(want,(LANE_SPEED[c.ln.cls]||8)/c.v);
  const stop=emergency||committed?Infinity:signalLimit(x+ux*(c.extra||0),y+uy*(c.extra||0),ux,uy,speed);
  limit=Math.min(limit,stop);
  want=Math.min(want,Math.sqrt(5*limit)/c.v);
  // A stopped driver reacts to green after a small individual delay.
  if(emergency||committed)c.wait=0;
  else if(stop<.15)c.wait=.32+.55*hash2(c.seed,4,9);
  else if(c.wait>0){c.wait-=dt;want=0;}
  const v=Math.max(0,speed+Math.max(-4.6*dt,Math.min((emergency?4.1:committed?3.2:2.45)*dt,want*c.v-speed)));
  c.go=Math.min(v,dt>0?limit/dt:v)/c.v;
  c.s+=c.dir*Math.min(limit,c.v*c.go*dt);
  return ![-1.9, 0, 1.9].some(d => boxHit(x + ux*d, y + uy*d, 0.5, 0.75));
}
function lanePoint(ln, s, off){
  s = Math.max(0, Math.min(ln.len - 0.01, s));
  let acc = 0;
  for (let i = 0; i + 1 < ln.pts.length; i++){
    const a = ln.pts[i], b = ln.pts[i+1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (acc + L >= s){
      const t = (s - acc)/L, dx = (b[0] - a[0])/L, dy = (b[1] - a[1])/L;
      return [a[0] + dx*L*t - dy*off, a[1] + dy*L*t + dx*off, Math.atan2(dy, dx), a[2] + (b[2] - a[2])*t];
    }
    acc += L;
  }
  const a = ln.pts[ln.pts.length-2], b = ln.pts[ln.pts.length-1];
  return [b[0], b[1], Math.atan2(b[1] - a[1], b[0] - a[0]), b[2]];
}
// show the first n of an instanced mesh, and send only those to the graphics chip
function sendInstances(M, n, more){
  M.count = n; M.visible = n > 0; if (!n) return;
  for (const a of [M.instanceMatrix, M.instanceColor, more]) if (a){ a.updateRange.count = n*a.itemSize; a.needsUpdate = true; }
}
const cityStreetsLayer = {
  id:"streets-3d", type:"custom", renderingMode:"3d",
  onAdd(m, gl){
    this.camera = new THREE.Camera(); this.scene = new THREE.Scene(); cityLights(this);
    this.mats = streetMaterials(this);
    const inst = (geo, mat, cap, colour) => { const q = new THREE.InstancedMesh(geo, mat, cap); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (colour) q.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap*3), 3); q.frustumCulled = false; q.count = 0; q.renderOrder = 5; this.scene.add(q); return q; };
    const carMat = paintedInstances("car",roadFinish), farCar = paintedInstances("car-far"), pm = pedMaterial(), solid = withFog(new THREE.MeshLambertMaterial({vertexColors:true}), null, "plain");
    this.solid = solid;prepareSignals(this,inst,solid);
    this.carM = KINDS3.map(k => inst(carMerged(k), carMat, 600, true)); this.parkM = this.carM.map(q => inst(q.geometry, carMat, 700, true));
    this.pedM = [0, 1].map(k => { const g = pedMerged(k); g.setAttribute("pz", new THREE.InstancedBufferAttribute(new Float32Array(800), 2).setUsage(THREE.DynamicDrawUsage)); return inst(g, pm, 400, true); });
    // simpler copies for those that look small
    this.parkM.push(...this.parkM.slice().map(q => inst(lowPoly(q.geometry, 0.2, true), farCar, 700, true)));
    this.carM.push(...this.carM.slice().map(q => inst(lowPoly(q.geometry, 0.2, true), farCar, 600, true)));
    this.pedM.push(...this.pedM.slice().map(q => { const g = lowPoly(q.geometry, 0.1); g.setAttribute("pz", new THREE.InstancedBufferAttribute(new Float32Array(800), 2).setUsage(THREE.DynamicDrawUsage)); return inst(g, pm, 400, true); }));
    this.halo=lampHalo(inst);
    this.carLenses=carLights(this);
    this.brakes=inst(G3.box(.065,.28,.105,0,0,0),new THREE.MeshBasicMaterial({color:0xff2615}),440);
    prepareFleet(this,inst);this.crews=prepareCrews(this,inst);
    this.lampM = inst(lampGeometry(), solid, 400); this.mastM = inst(mastGeometry(), solid, 400);
    // light under the lamps at night: a soft round pool on the ground and the bright lamp itself
    this.poolMat = new THREE.ShaderMaterial({transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, polygonOffset:true, polygonOffsetFactor:-4, polygonOffsetUnits:-8, uniforms:{uA:{value:0}},
      vertexShader:"varying vec2 vU; void main(){ vU = uv*2.0 - 1.0; gl_Position = projectionMatrix*modelMatrix*instanceMatrix*vec4(position, 1.0); gl_Position.z -= gl_Position.w*1.4e-5; }",
      fragmentShader:"varying vec2 vU; uniform float uA; void main(){ float d = 1.0 - min(length(vU), 1.0); gl_FragColor = vec4(vec3(1.0, 0.74, 0.40)*d*d*uA, 1.0); }"});
    this.poolM = inst(new THREE.PlaneBufferGeometry(17, 17).translate(1.6, 0, 0.17), this.poolMat, 400); this.poolM.renderOrder = 4;
    this.bulbM = inst(G3.box(0.56, 0.24, 0.09, 1.25, 0, 6.28), new THREE.MeshBasicMaterial({color:0xffe2a6}), 400);
    this.wireMat = new THREE.LineBasicMaterial({color:0x2c3238, transparent:true, opacity:0.55}); this.wires = new Map();
    this.renderer = new THREE.WebGLRenderer({canvas:m.getCanvas(), context:gl, antialias:true});
    this.renderer.autoClear = false;
    this.renderer.setOpaqueSort(streetSort);
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.sc = new THREE.Vector3(1, 1, 1);
    this.ax = new THREE.Vector3(0, 0, 1);
  },
  render(gl, matrix){
    try { this.renderSafe(gl, matrix); } catch (e){ console.warn(this.id, e); }
  },
  renderSafe(gl, matrix){
    if (typeof POV !== "undefined" && POV.tunnel) return;             // riding through the City Tunnel
    const z = map.getZoom();
    if (!STREETS.files) return;
    if (z >= 14.6 && performance.now() - (STREETS.at || 0) > 300){ STREETS.at = performance.now(); streetFiles(); }
    applyAtmosphereToScene(this); cityGrade(this);
    const SU = this.mats.u; SU.uNight.value = atm.night; SU.uSnow.value = atm.snow ? 1 : 0; SU.uWet.value = atm.snow ? 0 : atm.wet || 0;
    const phone = phoneish();
    if (CITYLOOK.s.reg && !CITYLOOK.s.tracks && typeof TRACKS !== "undefined" && TRACKS) CITYLOOK.s.featDirty = true;
    if (!CITYLOOK.s.brReady && typeof BRIDGES !== "undefined" && BRIDGES.O){ CITYLOOK.s.brReady = true; CITYLOOK.s.ver++; }
    cityChunks(CITYLOOK.s, {minZ:15, radius: phone ? 700 : 1100, nearD:1e9, budget: phone ? 4 : 6, verOf:streetSquareVer,
                        featFn:cityStreetFeatures, buildFn:buildChunkStreets, layer:this, material:this.mats});
    const o = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter(), 0), m0 = o.meterInMercatorCoordinateUnits();
    cityCamera(this, matrix, o, m0); VIEW.set(this.camera.projectionMatrix);
    placeChunks(CITYLOOK.s, o, m0); railDetail(this,o,m0); placeGround(this, o, m0);
    // traffic
    const now = performance.now(), dt = this.last ? Math.min(0.1, (now - this.last)/1000) : 0; this.last = now;
    const T = CITYLOOK.traffic, G = CITYLOOK.s.G;
    fleetHits.length=0;
    NIGHT.cars.length=0;
    for(const f of this.fleet)f.mesh.count=0;
    this.brakes.count=0;this.beacons.count=0;this.crews.begin(phone);
    if(state.playing)this.beaconTime+=dt;
    const showT = z >= 15.5 && G;
    if(showT){T.cx=(o.x-G.x)/G.m;T.cy=(G.y-o.y)/G.m;}
    if (showT && (CITYLOOK.s.changed || T.G !== G)){ CITYLOOK.s.changed = false; refreshTraffic(G); }
    const nc = this.carM.map(() => 0), np = this.pedM.map(() => 0), tw = this.tw || (this.tw = {});
    if (showT){
      const k = G.m/m0, gx = (G.x - o.x)/m0, gy = -(G.y - o.y)/m0, moving = state.playing ? 1 : 0, dim = 1 - 0.35*atm.night;
      T.cx = -gx/k; T.cy = -gy/k;
      if (STOPS3D.list && !T.stops){ T.stops = true; CITYLOOK.s.changed = true; }
      const put = (mesh, i, x, y, a, zz) => { this.q.setFromAxisAngle(this.ax, a); this.v.set(gx + x*k, gy + y*k, zz*k); this.sc.set(k, k, k); mesh.setMatrixAt(i, this.m4.compose(this.v, this.q, this.sc)); };
      Dispatch.sync(T);
      const fleetNow=Dispatch.clock();
      trafficBoxes(G,T);
      // Clock time rather than repaint count controls local traffic. Short
      // integration steps preserve turn handoffs on slower phone frames.
      const delta=state.t-T.roadTime;
      T.roadTime=state.t;
      const elapsed=!moving||!(delta>0)?0:state.speed>5?dt*5:delta<1?Math.min(delta,.5):0;
      const steps=Math.max(1,Math.ceil(elapsed/.125));
      for(let step=1;step<=steps;step++){
        T.stepTime=state.t-elapsed*(steps-step)/steps;
        planStreetTraffic(T);
        for(const c of T.cars){
          if(step===1)c.previousSpeed=c.v*(c.go??1);
          c.elapsed=(c.elapsed||0)+elapsed/steps;
          if(phone&&!c.unit&&c.outside&&!urgentCar(c)&&!c.yielding&&c.elapsed<.16&&!map.isMoving()&&!POV.on&&moving)continue;
          c.clear=moveStreetCar(c,Math.min(.25,c.elapsed));
          c.elapsed=0;
        }
      }
      T.stepTime=undefined;
      drawSignals(this,T,put,gx,gy,k,z>=16);
      for(const c of T.cars){
        const priorSpeed=c.previousSpeed,clear=c.clear&&!c.pending&&!c.retired;
        if(c.unit&&!c.retired&&!c.pending&&elapsed&&state.speed<=5)Dispatch.record(c,fleetNow);
        const frame=c.unit&&fleetWatch?.unit===c.unit&&fleetWatch.frame;
        const [x,y,a,zz]=frame&&frame.g===G?frame.pose:streetCarPose(c);
        if (!clear) continue;
        const X=gx+x*k,Y=gy+y*k; c.outside=!VIEW.sees(X,Y,c.parked?23:14,zz); if(c.outside)continue;
        if(!c.parked&&this.brakes.count<440&&VIEW.ppm(X,Y)>9){
          const speed=c.v*(c.go??1);
          if(speed<.15||speed<priorSpeed-.025)c.brakeUntil=now+180;
          if(c.brakeUntil>now){
            const f=FLEET[c.fleet],body=f||CAR_KIND[KINDS3[c.k]];
            const rear=f?f.half+.11:body.len+.05,side=f?f.w-.24:body.y-.25;
            for(const d of [-side,side])put(this.brakes,this.brakes.count++,x-rear*Math.cos(a)-d*Math.sin(a),y-rear*Math.sin(a)+d*Math.cos(a),a,.92+zz);
          }
        }
        if(c.fleet!=null){
          drawFleet(this,c,x,y,a,.13+zz,put);
          c.crew=null;
          if(c.parked)this.crews.draw(c,x,y,a,.13+zz,gx,gy,k);
          if(atm.lightsOn)NIGHT.cars.push([x+c.extra*Math.cos(a),y+c.extra*Math.sin(a),a]);
          continue;
        }
        const kd = VIEW.ppm(X, Y) < 14 ? c.k + 3 : c.k, M = this.carM[kd], i = nc[kd]++; if (i >= 600) continue;
        if(atm.lightsOn)NIGHT.cars.push([x,y,a]);
        put(M, i, x, y, a, 0.13 + zz); M.instanceColor.setXYZ(i, c.col[0]*dim, c.col[1]*dim, c.col[2]*dim);
      }
      let turn = 0; for (const p of T.peds){
        if (LITE.on && turn++ % 2) continue;
        let q = p.fixed; if (!q){ p.s += p.dir*p.v*dt*moving; if (p.s > p.s1){ p.s = p.s1; p.dir = -1; } else if (p.s < p.s0){ p.s = p.s0; p.dir = 1; } q = lanePoint(p.ln, p.s, p.off); }
        const X = gx + q[0]*k, Y = gy + q[1]*k; if (!VIEW.sees(X, Y, 1.5, q[3])) continue;
        const kd = VIEW.ppm(X, Y) < 24 ? p.k + 2 : p.k, M = this.pedM[kd], i = np[kd]; if (i >= 400) continue; np[kd]++;
        if (p.fixed){ put(M, i, p.fixed[0], p.fixed[1], p.fixed[2], 0.1 + p.fixed[3]); M.geometry.attributes.pz.setXY(i, 0, 0.06); }
        else {
          const [x, y, a, zz] = q;
          put(M, i, x, y, a + (p.dir < 0 ? Math.PI : 0), 0.1 + zz); M.geometry.attributes.pz.setXY(i, p.ph + p.dir*p.s*4.3, 1);
        }
        M.instanceColor.setXYZ(i, p.col[0]*dim, p.col[1]*dim, p.col[2]*dim);
      }
      // things that stand still: only written again when the list changed or the reference point moved
      if (T.fresh || !tw.G){ T.fresh = false; tw.G = G; const one = (mesh, i, r, z) => { this.q.setFromAxisAngle(this.ax, r[2]); const e = r[4] || 1; mesh.setMatrixAt(i, this.m4.compose(this.v.set(r[0], r[1], r[3] + z), this.q, this.sc.set(e, e, e))); };
        for (const [M, L] of [[this.lampM, T.lamps], [this.mastM, T.masts], [this.poolM, T.lamps], [this.bulbM, T.lamps],[this.halo,T.lamps]]){ L.forEach((r, i) => one(M, i, r, 0.1)); M.count = L.length; M.instanceMatrix.needsUpdate = true; }
      }
      const nq = this.parkM.map(() => 0);
      if (z >= 15.9) for (const r of T.parked){ const X = gx + r[0]*k, Y = gy + r[1]*k; if (!VIEW.sees(X, Y, 5, r[3])) continue;
        const kd = VIEW.ppm(X, Y) < 14 ? r[4] + 3 : r[4], M = this.parkM[kd], i = nq[kd]; if (i >= 700) continue; nq[kd]++;
        this.q.setFromAxisAngle(this.ax, r[2]); M.setMatrixAt(i, this.m4.compose(this.v.set(r[0], r[1], r[3] + 0.13), this.q, this.sc.set(1, 1, 1))); M.instanceColor.setXYZ(i, ...r[5]); }
      this.parkM.forEach((M, i) => sendInstances(M, nq[i]));
      for (const M of [...this.parkM, this.lampM, this.mastM, this.poolM, this.bulbM,this.halo]){ M.position.set(gx, gy, 0); M.scale.setScalar(k); }

    }
    // the overhead wires, one line mesh per square
    for (const [key, w] of this.wires){ const ch = CITYLOOK.s.chunks.get(key); if (!ch || w.ch !== ch){ this.scene.remove(w); w.geometry.dispose(); this.wires.delete(key); } else w.visible = false; }
    if (showT && z >= 19) for (const [key, ch] of CITYLOOK.s.chunks){
      if (!ch.mesh.visible || !ch.extra?.wire?.length) continue;
      let w = this.wires.get(key); if (!w){ const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(ch.extra.wire, 3)); w = new THREE.LineSegments(g, this.wireMat); w.ch = ch; w.frustumCulled = false; w.renderOrder = 6; this.scene.add(w); this.wires.set(key, w); }
      w.visible = true; w.position.set((G.x - o.x)/m0, -(G.y - o.y)/m0, 0); w.scale.setScalar(G.m/m0);
    }
    if(!showT)drawSignals(this,T,null,0,0,0,false);
    const still = showT && z >= 15.9;
    for (const M of [...this.parkM, this.lampM, this.mastM]) M.visible = still;
    NIGHT.paint(T,showT?z:0);
    this.halo.material.uniforms.screen.value.set(map.getCanvas().width,map.getCanvas().height);
    this.halo.visible=this.poolM.visible = this.bulbM.visible = still && atm.lightsOn; this.poolMat.uniforms.uA.value = 0.19*Math.max(atm.night, atm.lightsOn ? 0.35 : 0);
    shineUpdate(this);sendInstances(this.brakes,this.brakes.count);
    finishFleet(this);this.crews.finish();
    this.carM.forEach((M,i)=>{
      sendInstances(M,nc[i]);
      this.carLenses[i].visible=atm.lightsOn&&M.visible;
      this.carLenses[i].count=nc[i];
    });
    this.pedM.forEach((M, i) => sendInstances(M, np[i], M.geometry.attributes.pz));
    this.renderer.resetState(); this.renderer.clearStencil();
    this.renderer.render(this.scene, this.camera);
    this.renderer.state.buffers.stencil.setMask(0xff); this.renderer.clearStencil();
    if (map.painter) map.painter.currentStencilSource = undefined;       // the map sets its own tile masks again
  }
};

/* ---------------- adding the layers (called from addMapLayers) ---------------- */
function cityAddLayers(labelLayer, groundLayers){
  if (!CITYLOOK.on || vectorSrc !== "openmaptiles") return false;
  if (!map.getLayer("city-3d")) map.addLayer(cityBuildingsLayer, labelLayer);
  if (!map.getLayer("streets-3d")){
    const ids = map.getStyle().layers.map(l => l.id);
    const first = ids.find(id => groundLayers.includes(id)) || labelLayer;
    map.addLayer(cityStreetsLayer, first);
  }
  return true;
}
function cityKeepStreetsUnderLines(groundLayers){
  // bottom -> top: tints, streets, tram/S-Bahn/route lines and stops, labels, our buildings
  if (!map.getLayer("city-3d") || !map.getLayer("streets-3d")) return;
  const order = () => (map.style && map.style._order) ? map.style._order.slice() : map.getStyle().layers.map(l => l.id);
  for (const id of order()){
    const L = map.getLayer(id);
    if (L && L.type === "symbol") map.moveLayer(id, "city-3d");          // names are hidden by the buildings in front
  }
  const firstSym = order().find(id => map.getLayer(id)?.type === "symbol") || "city-3d";
  for (const id of groundLayers) if (id !== "city-boundary" && map.getLayer(id)) map.moveLayer(id, firstSym);
  const firstG = order().find(id => id !== "city-boundary" && groundLayers.includes(id)) || firstSym;
  map.moveLayer("streets-3d", firstG);
  if(map.getLayer("water-3d"))map.moveLayer("water-3d","streets-3d");
  for (const id of ["tint-warm", "tint-weather", "tint-night"]) if (map.getLayer(id)) map.moveLayer(id, "streets-3d");
}

/* ---------------- haze towards the horizon of a tilted view ---------------- */
(function(){
  const hz = document.createElement("div");
  hz.id = "haze";
  const mapEl = document.getElementById("map");
  mapEl.parentNode.insertBefore(hz, mapEl.nextSibling);
  const upd = () => {
    const p = clamp((map.getPitch() - 35)/35, 0, 1), z = clamp((map.getZoom() - 13.5)/1.5, 0, 1);
    hz.style.opacity = CITYLOOK.on ? (p*z).toFixed(2) : 0;
  };
  map.on("move", upd); map.on("load", upd);
})();
