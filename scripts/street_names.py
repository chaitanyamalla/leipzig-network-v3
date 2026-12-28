"""Pack named Leipzig streets into 200 m cells. OpenStreetMap contributors, ODbL."""
import json, math, sys, osmium, shapely
from pathlib import Path
from collections import defaultdict
root=Path(__file__).resolve().parents[1]
city=shapely.Polygon(json.loads((root/'scripts/leipzig_boundary.json').read_text()))
shapely.prepare(city)
names={}
grid=defaultdict(list)
kx=111320*math.cos(math.radians(51.34))
class Streets(osmium.SimpleHandler):
 def way(self,w):
  kind=w.tags.get('highway')
  name=w.tags.get('name')
  if not name or kind not in ('primary','secondary','trunk','tertiary','residential','unclassified','living_street','pedestrian','service','footway','cycleway'):return
  pts=[(n.lon,n.lat) for n in w.nodes if n.location.valid()]
  if len(pts)<2 or not city.intersects(shapely.LineString(pts)):return
  line=shapely.LineString([(x*kx-860000,y*110540-5675000) for x,y in pts]).simplify(.75)
  rank=0 if kind in ('primary','secondary','trunk') else 1 if kind=='tertiary' else 3 if kind in ('service','footway','cycleway') else 2
  key=4*names.setdefault(name,len(names))+rank
  x,y=line.coords[0]
  for a,b in list(line.coords)[1:]:
   n=math.ceil(math.hypot(a-x,b-y)/100)
   for i in range(n):
    u,v=x+(a-x)*i/n,y+(b-y)*i/n
    dx,dy=(a-x)/n,(b-y)/n
    h,l=math.floor((u+dx/2)/200),math.floor((v+dy/2)/200)
    grid[str(h*1000+l)].extend([key,round(u-h*200),round(v-l*200),round(dx),round(dy)])
   x,y=a,b
Streets().apply_file(sys.argv[1],locations=True)
(root/'public/street-names.json').write_text(json.dumps([list(names),grid],ensure_ascii=False,separators=(',',':')))
print(len(names),len(grid))
