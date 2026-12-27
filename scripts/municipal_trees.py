"""Combine Stadt Leipzig Baumkataster CSV (EPSG:25833, dl-de/by-2-0)
with GeoSN canopy detections. No inventory identifiers or addresses exported.
Run with the city CSV path as first argument.
"""
import math, struct, csv, sys, json
from pathlib import Path
from collections import Counter, defaultdict
from pyproj import Transformer
import shapely
from shapely import Polygon
T=Transformer.from_crs(25833,4326,always_xy=True)
kx,ky=111320*math.cos(math.radians(51.34)),110540
boundary=Polygon(json.loads(Path('scripts/leipzig_boundary.json').read_text()))
shapely.prepare(boundary)
cells=defaultdict(list)
coverage=defaultdict(list)
def pack(x,y,family,h,width,trunk):
    i,j=int(x//400),int(y//400)
    a=int((x%400)*2.56)
    b=int((y%400)*2.56)
    code=(a<<14)|(b<<4)|family
    cells[i,j].append(code.to_bytes(3,'big')+bytes((round(4*h),round(4*width),round(trunk))))
def profile(g):
    if g in ('Pinus','Picea','Larix','Abies','Taxus','Thuja','Pseudotsuga','Chamaecyparis','Cedrus'):return 1
    if g=='Tilia':return 2
    if g=='Acer':return 3
    if g in ('Quercus','Platanus','Aesculus'):return 4
    if g in ('Fraxinus','Robinia','Betula','Ulmus'):return 5
    if g=='Populus':return 6
    return 7
stats=Counter()
seen=set()
with open(sys.argv[1],encoding='utf-8-sig') as source:
    for row in csv.DictReader(source):
        if row['gefaellt_am'] or not row['geom'].startswith('POINT ('):continue
        try:
            height=float(row['baumhoehe'] or 0)
            width=float(row['kr_durchm'] or 0)
            trunk=float(row['st_durchm'] or 0)
            x,y=T.transform(*map(float,row['geom'][7:-1].split()))
        except ValueError:continue
        if not (2.5<=height<=48 and shapely.contains_xy(boundary,x,y)):continue
        x*=kx;y*=ky
        coord=round(x*2),round(y*2)
        if coord in seen:continue
        seen.add(coord)
        family=profile(row['gattung'])
        if width<1 or width>34:width=min(14,height*.55)
        if trunk<3 or trunk>175:trunk=height*2.7
        pack(x,y,family,height,width,trunk)
        stats[family]+=1
        radius=min(10,max(3.2,width*.62))
        coverage[int(x//10),int(y//10)].append((x,y,radius*radius))
print('Municipal trees',sum(stats.values()),stats)
d=Path('public/trees.bin').read_bytes()
count=struct.unpack_from('<I',d)[0]
offset=4+count*6
inferred=0
for i in range(count):
    cx,cy,n=struct.unpack_from('<hhH',d,4+6*i)
    for _ in range(n):
        v=int.from_bytes(d[offset:offset+3],'big');offset+=3
        x=(cx+((v>>14)+.5)/1024)*400
        y=(cy+(((v>>4)&1023)+.5)/1024)*400
        h=[4,6.5,9,12,15,18.5,22,26][(v>>1)&7]
        ix,iy=int(x//10),int(y//10)
        if any((x-a)**2+(y-b)**2<max(r2,(h*.26)**2) for dx in (-1,0,1) for dy in (-1,0,1) for a,b,r2 in coverage.get((ix+dx,iy+dy),())):continue
        pack(x,y,8+(v&1),h,0,0)
        inferred+=1
print('Other detections',inferred)
with open('public/leipzig-trees.bin','wb') as out:
    out.write(struct.pack('<I',len(cells)))
    for (x,y),rows in sorted(cells.items()):out.write(struct.pack('<hhH',x,y,len(rows)))
    for _,rows in sorted(cells.items()):out.write(b''.join(rows))
