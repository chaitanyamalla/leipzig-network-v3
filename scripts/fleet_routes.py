"""Compile directed loops against the same split centre lines as city3d.js.
Sites from Leipzig.osm.pbf (OpenStreetMap contributors, ODbL). Coordinates
are mapped facility points or way vertex means. Routes are illustrative.
"""
import json, math, heapq, shapely
from pathlib import Path
from collections import defaultdict
root=Path(__file__).resolve().parents[1]/'public'
from service_doors import Frontages
frontages=Frontages(root)
kx,ky=111320*math.cos(math.radians(51.34)),110540
boundary=shapely.Polygon([(x*kx,y*ky) for x,y in json.loads((root.parent/'scripts/leipzig_boundary.json').read_text())]).buffer(-2)
shapely.prepare(boundary)
sites=[
 (0,'Böhlitz-Ehrenberg','n7550958019',12.304787,51.357252,1),
 (0,'Probstheida','n7551060745',12.420757,51.307811,1),
 (0,'Engelsdorf','n7551092737',12.490322,51.339036,1),
 (0,'Grünau','n10801246454',12.291197,51.324953,1),
 (0,'Universitätsklinikum','n13440133632',12.387989,51.329518,2),
 (0,'West · Zschochersche Straße','w97765657',12.33423,51.323657,1),
 (0,'Mitte · Friedrich-Ebert-Straße','w120807784',12.350214,51.347517,1),
 (0,'Ost · Theodor-Neubauer-Straße','w132928153',12.416753,51.336116,1),
 (0,'Nord · Bitterfelder Straße','w152908133',12.390767,51.357496,1),
 (0,'Süd · Alte Messe','w537758542',12.402089,51.316378,2),
 (1,'Wache 1 · Mitte','w1449665638',12.368447,51.342923,1),
 (1,'Wache 2 · Nord','w1432550589',12.366698,51.369263,1),
 (1,'Wache 3 · Nordost','w254910384',12.4578,51.365635,1),
 (1,'Wache 4 · Süd','w1474460573',12.396182,51.312917,1),
 (1,'Wache 5 · Südwest','w492071004',12.30863,51.300953,1),
 (1,'Wache 6 · West','w1432547427',12.333507,51.329047,1),
 (2,'Stadtreinigung · Max-Liebermann-Straße 97','w172774132',12.376403,51.376767,8),
 (3,'DHL · Rackwitzer Straße 58','w609164085',12.400546,51.359408,16),
 (4,'Amazon LEJ1 · Amazonstraße 1','w112590309',12.451919,51.362283,16)]
zones=[('Zentrum',12.38,51.343),('Plagwitz',12.333,51.325),('Gohlis',12.365,51.363),('Reudnitz',12.408,51.334),
 ('Südvorstadt',12.374,51.317),('Schönefeld',12.41,51.36),('Lindenau',12.332,51.339),('Connewitz',12.376,51.304),
 ('Eutritzsch',12.386,51.369),('Leutzsch',12.312,51.353),('Paunsdorf',12.461,51.351),('Grünau',12.305,51.322),
 ('Stötteritz',12.422,51.319),('Zentrum-West',12.36,51.339),('Zentrum-Ost',12.391,51.341),('Wahren',12.326,51.378)]
cuts=json.loads((root/'junctions.js').read_text().split('ROAD_NODES=')[1].split(';')[0])
shapes={};edges=[];grid=defaultdict(list)
speeds={'primary':13,'secondary':12,'tertiary':10,'minor':8,'trunk':16,'service':5}
def direction(a,b):return math.atan2(b[1]-a[1],b[0]-a[0])
for f in sorted((root/'streets').glob('*_*.json')):
 tile=json.loads(f.read_text())
 for i,(cls,sf,width,flags,coords) in enumerate(tile.get('l',[])):
  if cls not in speeds or width<3.1:continue
  x,y=tile['o'];pts=[]
  for dx,dy in zip(coords[::2],coords[1::2]):
   x+=dx/20;y+=dy/20;pts.append((x,y))
  if len(pts)<2:continue
  start=0;first=pts[0]
  for part,end in enumerate(cuts.get(f.stem,{}).get(str(i),[])+[len(pts)-1]):
   j=int(end);a=pts[j];b=pts[min(j+1,len(pts)-1)]
   last=tuple(v+(w-v)*(end-j) for v,w in zip(a,b))
   line=[first]+pts[int(start)+1:math.ceil(end)]+[last]
   first=last;start=end
   length=sum(math.dist(a,b) for a,b in zip(line,line[1:]))
   if length<1.2 or not boundary.covers(shapely.LineString(line)):continue
   shapes[f'{f.stem}:{i}:{part}']=line
   for sign in ([1] if flags&1 else [1,-1]):
    p=line[::sign]
    grid[int(p[0][0]/5),int(p[0][1]/5)].append(len(edges))
    edges.append((f'{f.stem}:{i}:{part}',sign,p[0],p[-1],direction(*p[:2]),direction(*p[-2:]),length,cls,flags&2,width))
adj=[[] for _ in edges];rev=[[] for _ in edges]
for i,(key,sg,_,(x,y),_,ang,L,cls,up,w) in enumerate(edges):
 for a in range(int(x/5)-1,int(x/5)+2):
  for b in range(int(y/5)-1,int(y/5)+2):
   for j in grid.get((a,b),()):
    k,_,p,_,u,_,d,c,h,width=edges[j]
    if k==key:continue
    gap=math.dist((x,y),p);dot=math.cos(ang-u)
    if dot<-.32 or gap>(3 if dot>.9 else 1.65) or (up!=h and (dot<.86 or gap>1.3)):continue
    weight=d/speeds[c]+(1-dot)*4+gap+(.6 if width<5 else 0)
    adj[i].append((j,weight));rev[j].append(i)
def reach(net,src):
 seen={src};stack=[src]
 while stack:
  for el in net[stack.pop()]:
   v=el if isinstance(el,int) else el[0]
   if v not in seen:seen.add(v);stack.append(v)
 return seen
largest=set()
for v in sorted(grid,key=lambda v:abs(v[0]*5-12.38*kx)+abs(v[1]*5-51.34*ky))[:25]:
 i=grid[v][0];largest=reach(adj,i)&reach(rev,i)
 if len(largest)>len(edges)*.35:break
print(len(edges),len(largest),flush=True)
def nearest(x,y):
 return min(largest,key=lambda i:math.dist(edges[i][2],(x*kx,y*ky)))
def paths(src,targets):
 queue=[(0,src)];cost={src:0};prev={};todo=set(targets)
 while queue and todo:
  d,i=heapq.heappop(queue)
  if cost[i]<d:continue
  todo.discard(i)
  for j,w in adj[i]:
   if d+w<cost.get(j,1e15):cost[j]=d+w;prev[j]=i;heapq.heappush(queue,(d+w,j))
 for t in targets:
  r=[]
  while t!=src:r.append(t);t=prev[t]
  yield r[::-1]
dest=[nearest(x,y) for _,x,y in zones];bases=[nearest(x,y) for _,_,_,x,y,_ in sites]
# Emergency hospitals mapped in the same OSM extract.
hospitals=[('Diakonissenkrankenhaus',12.319997,51.342647),('Universitätsklinikum Leipzig',12.388163,51.331019),
 ('St. Elisabeth-Krankenhaus',12.378589,51.302661),('Klinikum St. Georg',12.378915,51.386344)]
wards=[nearest(x,y) for _,x,y in hospitals]
hubs=set(dest+bases+wards)
routes={s:dict(zip(hubs,paths(s,hubs))) for s in hubs}
units=[];used={};counts=[0]*5
for idx,(kind,name,osm,x,y,n) in enumerate(sites):
 src=bases[idx];dist=math.dist(edges[src][2],(kx*x,ky*y))
 print(name,round(dist),flush=True)
 for j in range(n):
  t=(counts[kind]*5+kind*3)%len(zones)
  while n<16 and math.dist(edges[src][2],edges[dest[t]][2])<1800:t=(t+1)%len(zones)
  dst=dest[t];route=[src]+routes[src][dst]+routes[dst][src][:-1]
  assert all(any(v==q for v,_ in adj[p]) for p,q in zip(route,route[1:]+route[:1]))
  if kind<2 and sum(edges[i][6] for i in route)>32000:
   t=min((j for j in range(len(dest)) if math.dist(edges[src][2],edges[dest[j]][2])>1600),key=lambda j:sum(edges[i][6] for i in routes[src][dest[j]]+routes[dest[j]][src]))
   dst=dest[t];route=[src]+routes[src][dst]+routes[dst][src][:-1]
  arrival=route.index(dst)
  hospital=''
  if kind==0:
   ward=min(wards,key=lambda w:sum(edges[i][6] for i in routes[dst][w]))
   hospital=hospitals[wards.index(ward)][0]
   route=route[:arrival+1]+routes[dst][ward]+routes[ward][src][:-1]
  assert all(any(v==q for v,_ in adj[p]) for p,q in zip(route,route[1:]+route[:1]))
  # Keep stops clear of intersections, bridges and high-speed links.
  def safe(i):
   e=edges[route[i]]
   return e[6]>=26 and not e[8] and e[7]!='trunk'
  def centre(i):
   e=edges[route[i]]
   return shapely.LineString(shapes[e[0]]).interpolate(.5,normalized=True).coords[0]
  def nearby(node,lo,hi):
   return min((i for i in range(lo,hi) if safe(i)),key=lambda i:math.dist(centre(i),edges[node][2]))
  home=nearby(src,max(1,len(route)-35),len(route))
  jobs=[]
  if kind<2:
   scene=nearby(dst,max(0,arrival-20),min(arrival+20,home))
   jobs.append([scene,65 if kind==0 else 150])
   if kind==0:
    handover=nearby(ward,scene+1,home)
    print('hospital',hospital,round(math.dist(centre(handover),edges[ward][2])))
    jobs.append([handover,85])
  else:
   candidates=sorted((i for i in range(home) if safe(i)),key=lambda i:math.dist(centre(i),edges[dst][2])+(350 if edges[route[i]][7] in ('primary','secondary') else 0))
   for i in candidates:
    if all(math.dist(centre(i),centre(j))>70 for j,*_ in jobs):
     if kind==2:jobs.append([i,16])
     else:
      key,sign,*_=edges[route[i]]
      shape=shapely.LineString(shapes[key][::sign])
      mid=shape.length/2
      angle=direction(*(shape.interpolate(mid+t).coords[0] for t in (-.2,.2)))
      door=frontages.door(*centre(i),angle,edges[route[i]][9])
      if not door:continue
      jobs.append([i,36+i%15,door])
    if len(jobs)==(10 if kind==2 else 6):break
   jobs.sort()
   assert len(jobs)==(10 if kind==2 else 6),(name,t,len(jobs))
  jobs.append([home,90 if kind<2 else 120])
  counts[kind]+=1
  units.append([idx,t,counts[kind],[used.setdefault(r,len(used)) for r in route],jobs,hospital])
lines=[]
for i in used:
 key,sign,(x,y),_,_,_,length,cls,_,_=edges[i]
 shape=shapes[key][::sign]
 coords=[round(v) for a,b in shape[1:] for v in ((a-x)*10,(b-y)*10)]
 lines.append([key,sign,round(x/kx,6),round(y/ky,6),round(length,1),speeds[cls],coords])
out=dict(sites=sites,zones=[z[0] for z in zones],lines=lines,units=units)
(root/'fleet-routes.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')))
print(counts,len(lines))
