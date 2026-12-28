"""Build Leipzig search from an OSM PBF (OpenStreetMap contributors, ODbL)."""
import json,sys,osmium,shapely
from pathlib import Path
from collections import defaultdict
root=Path(__file__).resolve().parents[1]
city=shapely.Polygon(json.loads((root/'scripts/leipzig_boundary.json').read_text()))
shapely.prepare(city)
out=root/'public/search'
out.mkdir(exist_ok=True)
places=defaultdict(list)
addresses=defaultdict(dict)
class Index(osmium.SimpleHandler):
 def add(self,o,node):
  t=o.tags
  street=t.get('addr:street') or t.get('addr:place')
  number=t.get('addr:housenumber')
  name=t.get('name')
  bridge=t.get('bridge:name') or (name if t.get('man_made')=='bridge' or t.get('bridge') and name and 'brück' in name.lower() else None)
  kind='water' if t.get('waterway') or t.get('water')=='canal' else 'road' if t.get('highway') or t.get('place')=='square' else None
  if not (street and number or bridge or name and kind):return
  pts=[(o.location.lon,o.location.lat)] if node else [(n.lon,n.lat) for n in o.nodes if n.location.valid()]
  if not pts:return
  geom=shapely.Polygon(pts).representative_point() if len(pts)>3 and pts[0]==pts[-1] else shapely.LineString(pts).interpolate(.5,normalized=True) if len(pts)>1 else shapely.Point(pts[0])
  if not city.covers(geom):return
  xy=[round(geom.x,6),round(geom.y,6)]
  if street and number:
   for num in number.split(';'):addresses[street].setdefault(num.strip(),xy)
  if bridge:places[bridge,'bridge'].append(xy)
  if name and kind and name!=bridge:places[name,kind].append(xy)
 def node(self,n):self.add(n,True)
 def way(self,w):self.add(w,False)
Index().apply_file(sys.argv[1],locations=True)
def write(name,data):
 (out/(name+'.json')).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
buckets=defaultdict(dict)
for i,name in enumerate(sorted(addresses)):
 buckets[i%64][name]=addresses[name]
 if (name,'road') not in places:places[name,'road']=list(addresses[name].values())
for i,d in buckets.items():write(str(i),d)
rows=[]
for (name,kind),pts in sorted(places.items()):
 x,y=[sum(v)/len(v) for v in zip(*pts)]
 pt=min(pts,key=lambda p:((p[0]-x)*.63)**2+(p[1]-y)**2)
 rows.append([name,kind,*pt,next((i for i,d in buckets.items() if name in d),None) if kind=='road' else None])
write('index',rows)
print(len(rows),len(addresses),sum(map(len,addresses.values())))
