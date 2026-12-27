"""Conform OSM lane attributes to the road surfaces in public/streets."""
import sys,json,math,osmium
from pathlib import Path
kx,ky=111320*math.cos(math.radians(51.34)),110540
class Roads(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.ways=[]
        self.signals=[]
    def node(self,n):
        if n.tags.get('highway')=='traffic_signals':
            self.signals.append((n.location.lon*kx,n.location.lat*ky))
    def way(self,w):
        t=w.tags
        if t.get('highway') not in ('primary','secondary','trunk','tertiary','primary_link','secondary_link','tertiary_link','trunk_link','residential','unclassified'):return
        if t.get('bridge','no')!='no' or t.get('tunnel','no')!='no':return
        if not any(k.startswith(('turn:lanes','cycleway')) or k=='lanes' for k in dict(t)):return
        try: pts=[(n.lon*kx,n.lat*ky) for n in w.nodes]
        except osmium.InvalidLocationError:return
        self.ways.append((w.id,dict(t),pts))
if len(sys.argv)>1:
    reader=Roads()
    reader.apply_file(sys.argv[1],locations=True)
    Path('build/roads-source.json').write_text(json.dumps((reader.ways,reader.signals)))
ways,signals=json.loads(Path('build/roads-source.json').read_text())
print(len(ways),len(signals))
from collections import defaultdict, Counter
import shapely as sh
from shapely import Point,LineString,Polygon
from functools import lru_cache
import numpy as np
def decode(q,x,y):
    return np.cumsum(np.array(q).reshape(-1,2),axis=0)*.05+[x,y]
def key(x,y):
    return f'{int(x//300)},{int(y//300)}'
def origin(k):
    return [int(i)*300 for i in k.split(',')]
def encode(pts,k):
    pts=np.rint((np.asarray(pts)-origin(k))*20).astype(int)
    return np.diff(pts,axis=0,prepend=[[0,0]]).ravel().tolist()
@lru_cache(40)
def tile(x,y):
    p=Path(f'public/streets/{x}_{y}.json')
    return json.loads(p.read_bytes())['c'] if p.exists() else {}
def get(k):
    x,y=origin(k)
    return tile(x//1200,y//1200).get(k,{})
@lru_cache(350)
def asphalt(k):
    x,y=origin(k)
    polys=[]
    for sf,groups in get(k).get('r',[]):
        if sf not in ['a','c']:continue
        for g in groups:
            rings=[decode(q,x,y) for q in g if len(q)>=6]
            if rings:polys.append(Polygon(rings[0],rings[1:]).buffer(0))
    return sh.union_all(polys)
def area(x,y):
    keys={key(x+a,y+b) for a in [-22,22] for b in [-22,22]}
    return sh.union_all([asphalt(k) for k in sorted(keys)]) if len(keys)>1 else asphalt(keys.pop())
def parts(g):
    if g.geom_type=='LineString':
        if g.length>.15:yield g
    elif hasattr(g,'geoms'):
        for seg in g.geoms:yield from parts(seg)
def probe(line,s,count,bike):
    x,y=line.interpolate(s).coords[0]
    dx,dy=np.subtract(line.interpolate(s+1).coords[0],line.interpolate(max(0,s-1)).coords[0])
    length=math.hypot(dx,dy)
    if length<.1:return
    n=np.array([-dy,dx])/length
    mid=np.array([x,y])
    cross=LineString([mid-n*21,mid+n*21])
    for c in parts(area(x,y).intersection(cross)):
        if c.distance(Point(mid))>.1:continue
        lo,hi=sorted([np.dot(p-mid,n) for p in (c.coords[0],c.coords[-1])])
        w=(hi-lo-bike)/count
        if w<(2.35 if count>=5 else 2.48) or w>4.32 or min(-lo,hi)<1.9:continue
        return [mid+n*(hi-i*w) for i in range(count+1)]+[mid+n*lo]
def nearby(k):
    x,y=origin(k)
    for i in (-300,0,300):
        for j in (-300,0,300):yield key(x+i,y+j)
def line_code(g):
    return key(*g.interpolate(.5,normalized=True).coords[0])
marks=defaultdict(list)
mask=defaultdict(list)
stopmap=defaultdict(list)
signalpts=[Point(p) for p in signals]
stree=sh.STRtree(signalpts)
@lru_cache(350)
def crossmarks(k):
    return [LineString(decode(q,*origin(k))) for t,q in get(k).get('m',[]) if t in (2,3,4)]
def add(ty,g):
    k=line_code(g)
    if get(k):marks[k].append([ty,encode(g.coords,k)])
@lru_cache(350)
def kerbs(k):
    return [LineString(decode(q,*origin(k))) for q in get(k).get('k',[])]
def emit(P,turns,bike):
    if len(P)<3:return
    stripes=[LineString(a) for a in zip(*P)]
    if min(g.length for g in stripes)<7:return
    cover=Polygon([a[0] for a in P]+[a[-1] for a in reversed(P)])
    if not cover.is_valid:return
    k=line_code(stripes[0])
    crossings=[g for q in nearby(k) for g in crossmarks(q) if g.intersects(cover)]
    blocks=sh.union_all(crossings).buffer(2.15)
    existing=[g for q in nearby(k) for g in kerbs(q) if g.distance(cover)<1]
    ignore=sh.union_all(existing).buffer(.19)
    for edge in [stripes[0],stripes[-1]]:
        for piece in parts(edge.difference(ignore)):
            if piece.length>1.3:add(17,piece)
    for q in nearby(k):
        x,y=origin(q)
        if cover.intersects(sh.box(x,y,x+300,y+300)):mask[q].append(cover)
    for g in stripes[1:len(turns)]:
        for seg in parts(g.difference(blocks)):add(1,seg)
    if bike:
        for seg in parts(stripes[-2].difference(blocks)):add(7,seg)
    for i,t in enumerate(turns+(['bike'] if bike else [])):
        g=LineString([(a[i]+a[i+1])/2 for a in P])
        if t!='bike':
            for seg in parts(g.difference(blocks)):add(8,seg)
        code=16 if t=='bike' else 0
        for direction in t.split(';'):
            code |= {'left':1,'through':2,'right':4,'slight_right':4,'slight_left':1}.get(direction,0)
        if not code or (code>7 and code!=16):continue
        length=2 if code==16 else 5
        d=max(length/2+1,g.length-min(9,g.length*.5))
        while d>=length/2+1:
            a,b=[g.interpolate(d+v*length/2) for v in [-1,1]]
            arrow=LineString([a,b])
            if arrow.length>=length*.98 and not arrow.intersects(blocks) and cover.covers(arrow.buffer(.7,cap_style='flat')):add(16 if code==16 else 8+code,arrow)
            d-=45 if code==16 else 34

def run(t,pts):
    if t.get('oneway') not in ['yes','1','true']:return
    if not t.get('lanes','').isdigit():return
    n=int(t['lanes'])
    if not 1<=n<=6:return
    bike=1.8 if t.get('cycleway:right',t.get('cycleway'))=='lane' and t.get('cycleway:right:lane')!='advisory' else 0
    tagged=t.get('turn:lanes','')
    if not tagged and not bike and n<2:return
    turns=tagged.split('|') if tagged else ['']*n
    if len(turns)==n+1 and not turns[-1]:turns.pop()
    if len(turns)!=n:return
    line=LineString(pts)
    if line.length<9:return
    P=[]
    for d in np.linspace(.15,line.length-.15,max(4,math.ceil(line.length/4)+1)):
        p=probe(line,d,n,bike)
        if P and (p is None or any(abs(math.dist(a,b)-line.length/math.ceil(line.length/4))>1.3 for a,b in zip(P[-1],p))):
            emit(P,turns,bike);P=[]
        if p is not None:P.append(p)
    emit(P,turns,bike)
for i,t,p in sorted(ways,key=lambda w:w[2][0]):
    run(t,p)
result={}
for k in sorted(set(mask)|set(marks)):
    changes=[]
    # Do not let old dashed centre lines run through a stop or a crossing.
    barriers=[g.buffer(2.15) for g in crossmarks(k)]
    surface=sh.union_all(mask[k]+barriers)
    for i,(ty,q) in enumerate(get(k).get('m',[])):
        if ty not in (0,1):continue
        g=LineString(decode(q,*origin(k)))
        if not g.intersects(surface):continue
        changes.append([i,[encode(part.coords,k) for part in parts(g.difference(surface)) if part.length>.8]])
    if changes or marks[k]:result[k]=[changes,marks[k]]
# The packed stop lines were constructed from left to right in traffic
# direction. Retain only lines next to mapped signal nodes and a crossing.
tracks=sh.STRtree([LineString([(x*kx,y*ky) for x,y in f['geometry']['coordinates']])
                   for f in json.loads(Path('public/tracks.json').read_bytes())['features']])
for p in sorted(Path('public/streets').glob('*_*.json')):
    for k,f in json.loads(p.read_bytes())['c'].items():
        for ty,q in f.get('m',[]):
            if ty!=2:continue
            g=LineString(decode(q,*origin(k)))
            if g.length<2.2 or g.length>23:continue
            a,b=np.array(g.coords[0]),np.array(g.coords[-1])
            right=(b-a)/g.length
            ahead=np.array([-right[1],right[0]])
            mid=(a+b)/2
            if not len(stree.query(g,predicate='dwithin',distance=9)):continue
            if not any(t==3 and LineString(decode(r,*origin(k))).distance(Point(mid+ahead*3.4))<3.2 for t,r in f.get('m',[])):continue
            road=area(*b)
            for margin in (1.,1.4,1.8):
                site=b+right*margin+ahead*.65
                if road.distance(Point(site))<.35:continue
                if len(tracks.query(Point(site),predicate='dwithin',distance=2.7)):continue
                if any(math.dist(site,other)<2.4 for j in nearby(k) for other in stopmap[j]):continue
                stopmap[k].append(site)
                record=result.setdefault(k,[[],[]])
                if len(record)==2:record.append([])
                record[2].append(encode([a,b,site],k))
                break
print('Signal sites',sum(map(len,stopmap.values())))
print(len(result),Counter(t for m in marks.values() for t,q in m))
Path('public/road-detail.json').write_text(json.dumps(result,separators=(',',':')))
