"""Rebuild surface waters and audit crossings from an OSM PBF and optional GeoSN elevation tiles."""
import sys,json,math,pickle,io,zipfile
from pathlib import Path
from collections import Counter, defaultdict
import numpy as np
import osmium
import shapely as sh
from shapely import STRtree,LineString,Point,Polygon
from pyproj import Transformer
from PIL import Image

city=Polygon(json.load(open('scripts/leipzig_boundary.json'))).buffer(.001)
sh.prepare(city)
origin=np.array([12.375,51.34])
scale=np.array([111195.08*math.cos(math.radians(origin[1])),111195.08])
utm=Transformer.from_crs(4326,25833,always_xy=True).transform
def local(g):
    return sh.transform(g,lambda a:(a-origin)*scale)
def ll(p):
    return np.array(p)/scale+origin

class Gather(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.data=defaultdict(list)
        self.factory=osmium.geom.WKBFactory()
    def area(self,o):
        t=o.tags
        if t.get('natural')=='water' or t.get('waterway')=='riverbank': kind='water'
        elif t.get('man_made')=='bridge': kind='slabs'
        elif t.get('bridge:support')=='pier': kind='piers'
        else: return
        if t.get('covered')=='yes' or t.get('tunnel') or t.get('location')=='underground': return
        try: g=sh.from_wkb(self.factory.create_multipolygon(o)).buffer(0)
        except (RuntimeError,sh.GEOSException): return
        if not g.is_empty and city.intersects(g):
            self.data[kind].append((dict(t),local(g)))
    def way(self,o):
        t=o.tags
        if t.get('bridge') not in (None,'no') and (t.get('highway') or t.get('railway')): kind='spans'
        elif t.get('waterway') in ('river','canal','stream') and not t.get('tunnel') and t.get('covered')!='yes' and t.get('location')!='underground' and t.get('intermittent')!='yes': kind='lines'
        elif t.get('barrier') in ('retaining_wall','wall','quay') or t.get('man_made')=='quay': kind='walls'
        else:return
        try:g=LineString([(n.lon,n.lat) for n in o.nodes])
        except (ValueError,osmium.InvalidLocationError):return
        if city.intersects(g) and g.length>0:self.data[kind].append((dict(t,id=o.id),local(g)))

pbf,folder=map(Path,sys.argv[1:3])
folder.mkdir(exist_ok=True,parents=True)
cache=folder/'water.pkl'
if not cache.exists() or cache.stat().st_mtime<pbf.stat().st_mtime:
    h=Gather()
    h.apply_file(str(pbf),locations=True)
    cache.write_bytes(pickle.dumps(h.data))
data=pickle.loads(cache.read_bytes())
print({k:len(v) for k,v in data.items()})
waters=[g for t,g in data['water'] if t.get('water')!='reflecting_pool']
water=sh.union_all(waters)
sh.prepare(water)
items=json.load(open('public/bridges.json'))['items']
def decode(q):
    pts=np.cumsum(np.reshape(q,(-1,3)),axis=0)/[1e6,1e6,50]
    pts[:,:2]=(pts[:,:2]-origin)*scale
    return pts
decks={i:LineString(decode(it['q'])) for i,it in enumerate(items) if it['b']==1}
keys=list(decks)
tree=STRtree(list(decks.values()))
# Keep the surveyed shoreline intact. Only buffer surface lines outside a polygon.
# Clip before buffering so a long external river cannot create a fictitious inlet.
streams=[]
for t,g in data['lines']:
    if t.get('layer','0').startswith('-'):continue
    try: w=float(t.get('width','').split(' m')[0])
    except ValueError:w={'river':4,'stream':1.45,'canal':3}[t['waterway']]
    if water.covers(g):continue
    for part in sh.get_parts(g.intersection(local(city)).difference(water)):
        if part.length>.45:
            streams.append(part.buffer(min(8,max(.45,w/2)),quad_segs=3,cap_style='flat'))
# Mapped pier holes belong to the supports, never to the natural bank.
pier_masks=[g.buffer(.12) for _,g in data['piers'] if g.distance(water)<.15]
water=sh.union_all([water,*streams,*pier_masks],grid_size=.02).buffer(.07,quad_segs=1).buffer(-.07,quad_segs=1).simplify(.09)
sh.prepare(water)

# DGM1 gives bare earth including the interpolated channel. DOM1 includes the
# bridge superstructure. Sample several swaths across the traffic surface.
from functools import lru_cache
@lru_cache(maxsize=6)
def tile(x,y,product):
    f=folder/f'{product}_33{x:03}_{y}_2_sn_tiff.zip'
    if not f.exists():return None
    with zipfile.ZipFile(f) as z:
        return np.asarray(Image.open(io.BytesIO(z.read(next(k for k in z.namelist() if k.lower().endswith('.tif'))))))
def heights(coords,product):
    ex,ny=utm(*ll(coords).T)
    result=np.full(len(ex),np.nan)
    for x,y in set(zip(ex.astype(int)//2000*2,ny.astype(int)//2000*2)):
        a=tile(x,y,product)
        if a is None:continue
        ix=(ex-1000*x).astype(int)
        iy=1999-(ny-1000*y).astype(int)
        ok=(ix>=0)&(ix<2000)&(iy>=0)&(iy<2000)
        result[ok]=a[iy[ok],ix[ok]]
    result[(result<75)|(result>200)]=np.nan
    return result

def measure(line):
    steps=np.arange(.35,line.length,.8)
    if not len(steps):return None
    xy=lambda d:sh.get_coordinates(sh.line_interpolate_point(line,d))
    axis=xy(steps)
    normal=(xy(steps+.2)-xy(np.maximum(steps-.2,0)))[:,::-1]*[-1,1]
    normal/=np.maximum(.001,np.linalg.norm(normal,axis=1)[:,None])
    pts=np.concatenate([axis+normal*d for d in (0,-.7,.7)])
    deck=heights(pts,'dom1')
    bed=heights(pts,'dgm1')
    diff=deck-bed
    diff=diff[np.isfinite(diff)]
    if len(diff)<4 or np.percentile(diff,70)-np.percentile(diff,20)>2.6:return None
    z=float(np.percentile(diff,40))
    return round(z,2) if 1.15<z<14 else None

def matching(g,k):
    candidates=[]
    for j in tree.query(g,predicate="dwithin",distance=3):
        i=keys[j]
        if items[i]['k']!=k:continue
        length=g.intersection(decks[i].buffer(2.4)).length
        if length>min(2,g.length*.48):candidates.append((length,i))
    if candidates:return max(candidates)[1]

def kind(t):
    if t.get('railway') in ('rail','light_rail','narrow_gauge'):return 'rail'
    if t.get('railway')=='tram':return 'tram'
    if t.get('highway') in ('path','footway','cycleway','steps','bridleway','pedestrian'):return 'path'
    return 'road'
slabs=[(t,g) for t,g in data['slabs'] if water.intersects(g)]
stree=STRtree([g for t,g in slabs])
spans=[]
for t,g in data['spans']:
    if t.get('railway') in ('abandoned','disused','razed','construction') or t.get('highway') in ('proposed','construction'):continue
    if not water.intersects(g):continue
    cross=g.intersection(water)
    if cross.length<.6:continue
    sub=max(sh.get_parts(cross),key=lambda l:l.length)
    k=kind(t)
    i=matching(sub,k)
    sid=max(stree.query(sub,predicate='intersects'),key=lambda j:slabs[j][1].intersection(sub).length,default=None)
    if sid is not None and slabs[sid][1].intersection(sub).length<sub.length*.25:sid=None
    z=0 if i is None else decks[i].interpolate(decks[i].project(sub.centroid)).z
    spans.append(dict(t=t,g=g,sub=sub,k=k,i=i,s=sid,z=z))
for a in sorted(spans,key=lambda a:tuple(int(v//2000) for v in utm(*ll(a['sub'].centroid.coords[0])))):
    a['rise']=measure(a['sub'])

# Match the remaining legacy crossings even when their OSM ways were split
# or retagged. Existing grade profiles are shared by trains, streets and cars.
for i in keys:
    if not water.intersects(decks[i]) or i in {a['i'] for a in spans}:continue
    line=sh.force_2d(decks[i])
    sub=max(sh.get_parts(line.intersection(water)),key=lambda p:p.length)
    if sub.length<.6:continue
    sid=max(stree.query(sub,predicate='intersects'),key=lambda j:slabs[j][1].intersection(sub).length,default=None)
    spans.append(dict(t={},g=line,sub=sub,k=items[i]['k'],i=i,s=sid,z=decks[i].interpolate(decks[i].project(sub.centroid)).z,rise=None))
groups=defaultdict(list)
for n,a in enumerate(spans):
    groups[a['s'] if a['s'] is not None else -1-n].append(a)
canal=sh.union_all([g for t,g in data['lines'] if t.get('name')=='Karl-Heine-Kanal'])
def priority(a):
    return (['path','tram','road','rail'].index(a['k']),a['i'] is not None,a['sub'].length)
anchors=[]
for group in groups.values():
    a=max(group,key=priority)
    d=[b['rise']-b['z'] for b in group if b['rise'] and b['k']==a['k']]
    p=a['sub'].centroid
    if not d:d=[b['rise']-a['z'] for b in group if b['rise']]
    if d: depth=np.clip(np.median(d),1.25,10.6)
    elif p.distance(canal)<24: depth=8
    elif a['sub'].length>10: depth=3.45
    else:depth=1.6
    # Minimum water-to-soffit margin for low towpath decks and cuttings.
    floor=1.
    for b in group:
        h=b['z']
        if b['i'] is not None:
            geom=decks[b['i']]
            h=min(h,*(geom.interpolate(geom.project(Point(q))).z for q in b['sub'].coords))
        floor=max(floor, (1.55 if b['k']=='path' else 2.1)-h)
    for b in group:b['depth']=float(max(floor,depth))
    for p in sh.get_coordinates(a['sub'].segmentize(12)):
        anchors.append([*p,max(floor,depth),floor])
A=np.array(anchors)
def depths(points):
    out=[]
    for j in range(0,len(points),150):
        xy=points[j:j+150]
        r2=(xy[:,0,None]-A[:,0])**2+(xy[:,1,None]-A[:,1])**2
        w=1/(r2+120)**1.65
        base=1/180**3.3
        d=(np.sum(w*A[:,2],axis=1)+base*1.25)/(np.sum(w,axis=1)+base)
        lower=np.max(A[:,3]-np.maximum(0,np.sqrt(r2)-16)*.085,axis=1)
        out.extend(np.maximum(d,lower))
    return np.array(out)

# Encode rings in local centimetres per cell. Tile edges are marked explicitly
# and never become banks. Island orientation follows the exterior in reverse.
SIZE=400
cells=defaultdict(list)
walls=STRtree([g for _,g in data['walls']])
edges=STRtree([a['sub'] for a in spans])
wetline=STRtree([g for t,g in data['lines']])
# Follow the lower towpath separately from the top of the cut. Ignore
# approaches crossing the canal and short spurs going down to a landing.
corridor=canal.buffer(35)
sh.prepare(corridor)
paths=[]
for it in items:
    if it['b']!=8 or it['k']!='path': continue
    line=LineString(decode(it['q']))
    if not corridor.intersects(line) or line.length<5:continue
    for a,b in zip(line.coords,list(line.coords)[1:]):
        if min(a[2],b[2])<-.6 and Point(a).distance(Point(b))>.5:
            paths.append(LineString([a,b]))
path_tree=STRtree(paths)
def towpath(p,tangent):
    best=15
    level=0
    q=Point(p)
    for j in path_tree.query(q,predicate='dwithin',distance=13):
        g=paths[j]
        v=np.subtract(g.coords[1],g.coords[0])[:2]/g.length
        if abs(tangent@v)<.78:continue
        point=g.interpolate(g.project(q))
        r=np.subtract(point.coords[0][:2],p)
        distance=np.linalg.norm(r)
        if distance>=best or r@[tangent[1],-tangent[0]]<.55*distance:continue
        best=distance
        level=max(0,-point.z)*min(1,(13-distance)/4)
    return [best,level] if level>.25 else [0,0]

def encode_ring(r,x,y,basin,channel):
    # Fixed sample positions across long reaches keep banks in step with the
    # depth field between bridges.
    near=channel and corridor.intersects(r)
    pts=sh.get_coordinates(r.segmentize(4 if near else 15 if channel else 60))[:-1]
    end=np.roll(pts,-1,axis=0)
    mid=sh.points((pts+end)/2)
    cut=np.any((pts==end)&((pts==[x,y])|(pts==[x+SIZE,y+SIZE])),axis=1)
    typ=np.full(len(pts),0 if basin else 1)
    typ[walls.query(mid,predicate='dwithin',distance=1.75)[0]]=0
    typ[edges.query(mid,predicate='dwithin',distance=5)[0]]=0
    typ[cut]=-1
    d=depths(pts) if channel else np.full(len(pts),.55)
    features=[(pts-[x,y])*100,d*100,typ]
    if near:
        tangents=end-np.roll(pts,1,axis=0)
        tangents/=np.maximum(.001,np.linalg.norm(tangents,axis=1)[:,None])
        cuts=np.array([towpath(p,t) for p,t in zip(pts,tangents)])
        cuts[:,1]=np.minimum(cuts[:,1],np.maximum(0,d-.75))
        # Smooth endpoints and keep adjacent sections sharing one corner.
        for _ in range(2):
            cuts=(cuts*2+np.roll(cuts,1,axis=0)+np.roll(cuts,-1,axis=0))/4
        features.append(cuts*100)
    return [6 if near else 4]+np.rint(np.column_stack(features)).astype(int).ravel().tolist()

citywide=local(city).buffer(350)
for part in sh.get_parts(water):
    if part.area<1 or not part.intersects(citywide):continue
    basin=part.area<16000 and part.area/part.minimum_rotated_rectangle.area>.94
    channel=bool(len(wetline.query(part,predicate='intersects')) or len(edges.query(part,predicate='intersects')))
    x0,y0,x1,y1=map(lambda n:math.floor(n/SIZE),part.bounds)
    for i in range(x0,x1+1):
        for j in range(y0,y1+1):
            x,y=i*SIZE,j*SIZE
            box=sh.box(x,y,x+SIZE,y+SIZE)
            if not citywide.intersects(box): continue
            for poly in sh.get_parts(part.intersection(box)):
                if poly.geom_type!='Polygon' or poly.area<.1:continue
                poly=sh.orient_polygons(poly)
                cells[f'{i},{j}'].append([encode_ring(r,x,y,basin,channel) for r in [poly.exterior,*poly.interiors]])

def save(path,data):
    Path(path).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
# Verify the delivered, rounded polygons rather than just the source union.
packed=[]
for key,cell in cells.items():
    offset=np.array(list(map(int,key.split(','))))*SIZE
    for raw in cell:
        rings=[np.reshape(r[1:],(-1,r[0]))[:,:2]/100+offset for r in raw]
        packed.append(Polygon(rings[0],rings[1:]).buffer(0))
packed_water=sh.union_all(packed)
for name in ['Weiße Elster','Karl-Heine-Kanal','Elsterflutbett']:
    network=sh.union_all([g for t,g in data['lines'] if t.get('name')==name]).intersection(local(city))
    missing=network.difference(packed_water).length
    print(name,round(network.length,1),'m, uncovered',round(missing,2),'m')
    assert network.length>100 and missing<1
save('public/channels.json',dict(size=SIZE,scale=scale.tolist(),cells=cells))
print('water cells',len(cells),'crossings',len(groups),'profiles',len(spans),'measured',sum(a['rise'] is not None for a in spans))

# Sidecar patches are keyed against the untouched input, before any filtering.
# Keep the rest of each approach and all adjoining track beds.
trim={}
zone=water.buffer(8,quad_segs=2)
sh.prepare(zone)
for i,it in enumerate(items):
    if it['b']!=11 or it['c'] not in ('bank','wall'):continue
    pts=decode(it['q'])
    if pts[:,2].min()>-.2:continue
    if not zone.intersects(sh.box(*pts[:,:2].min(axis=0),*pts[:,:2].max(axis=0))):continue
    idx=np.reshape(it['t'],(-1,3)).copy()
    idx[:,0]=np.cumsum(idx[:,0])
    idx[:,1:]+=idx[:,:1]
    faces=pts[idx]
    cut=np.where(sh.intersects(zone,sh.polygons(faces[:,:,:2])) & (faces[:,:,2].min(axis=1)<-.2))[0]
    if len(cut):
        # A detached sliver projects across the lower towpath at shallow views.
        trim[i]=list(range(len(faces))) if len(cut)>=len(faces)*.65 else cut.tolist()

def enc(coords):
    pts=np.array(coords)
    geo=np.rint(np.column_stack((ll(pts[:,:2])*1e6,pts[:,2]*50))).astype(int)
    return np.diff(geo,axis=0,prepend=np.zeros((1,3),dtype=int)).ravel().tolist()

extra=[]
shade=[]
details=[]
pier_index=STRtree([g for t,g in data['piers']])
built_piers=set()
for sid,group in groups.items():
    # A mapped deck may carry several ways. Use one outside edge, never
    # abutments or a railing in between the rails of the same track pair.
    found=[a for a in group if a['i'] is not None]
    a=max(found or group,key=priority)
    sub,k,i,z=a['sub'],a['k'],a['i'],a['z']
    tag,shape=slabs[sid] if sid>=0 else (a['t'],None)
    arch=tag.get('bridge:structure')=='arch'
    truss=tag.get('name')=='Könneritzbrücke'
    axis=np.subtract(sub.coords[-1],sub.coords[0])
    length=np.linalg.norm(axis)
    if length<.45:continue
    axis/=length
    side=axis[::-1]*[-1,1]
    c=np.mean([sub.coords[0],sub.coords[-1]],axis=0)
    width=items[i]['w'] if i is not None else {'path':2.65,'road':5.2,'rail':4.4,'tram':3.5}[k]
    if shape is not None:
        section=LineString([c-side*35,c+side*35]).intersection(shape)
        if section.length>.8 and section.length<48:
            width=section.length
            c+=side*((np.array(section.centroid.coords[0])-c)@side)
    def grade(x):
        if i is None:return 0
        return decks[i].interpolate(decks[i].project(Point(x))).z
    if shape is not None:
        for j in pier_index.query(shape,predicate='intersects'):
            if j in built_piers:continue
            base=data['piers'][j][1]
            if base.distance(water)>1:continue
            built_piers.add(j)
            h=float(depths(np.array([base.centroid.coords[0]]))[0])
            for poly in sh.get_parts(base):
                extra.append(dict(b=22,k=k,q=enc([[x,y,grade([x,y])] for x,y in poly.exterior.coords]),d=round(h,2),w=1))
    if not found:
        for b in group:
            w=width if len(group)==1 else {'path':2.6,'road':6,'tram':3,'rail':4.4}[b['k']]
            extra.append(dict(b=1,k=b['k'],q=enc([[x,y,0] for x,y in b['g'].coords]),w=round(w,2),th=.52 if b['k']=='path' else .86))
    # Locate arch springers outside the mapped waterline, allowing for the
    # towpath. Do not span the whole approach when an OSM way is longer.
    half=length/2
    margin=min(max(.5,(a['g'].length-length)*.34),6 if arch else 1.65)
    left,right=-half-margin,half+margin
    if arch and shape is not None:
        ends=(sh.get_coordinates(shape)-c)@axis
        left=max(-half-9,min(left,ends.min()+1))
        right=min(half+9,max(right,ends.max()-1))
    if truss:left,right=-a['g'].length/2,a['g'].length/2
    endpts=[c+axis*u for u in (left,right)]
    q=enc([[*p,grade(p)] for p in endpts])
    structure='arch' if arch else 'truss' if truss else 'beam'
    # Stop supports at the local surface. Outside the channel deep supports
    # would otherwise show through the flat base map in oblique views.
    d=float(depths(np.array([c]))[0])
    dims=dict(b=21,k=k,q=q,w=round(width,2),d=round(d,2),form=structure,
              new=not found, name=tag.get('name',''))
    if i is not None and arch:
        dims['grade']=[round(grade(endpts[0]*(1-t)+endpts[1]*t),2) for t in np.linspace(0,1,17)]
    if length>1.3:
        extra.append(dims)
        shade.append([*np.round(ll(c),7).tolist(),round(math.atan2(axis[1],axis[0]),4),round(length+1,1),round(width,1),round(d,2)])
    details.append([dims['name'],k,round(z,2),round(d,2),a['rise'],a['t'].get('id')])
# Extend old piers into the new channel. Preserve the graded top beam.
feet={}
for i,it in enumerate(items):
    if it['b']!=12:continue
    pts=decode(it['q'])[:,:2]
    dz=depths(pts)
    feet[i]=[min(old,-round(h*50)) if water.covers(Point(pt)) else old for pt,h,old in zip(pts,dz,it['d'])]
    # The detailed pier supersedes any generic rows at this station.
    if built_piers:
        for j,point in enumerate(pts):
            if any(k in built_piers for k in pier_index.query(Point(point),predicate='dwithin',distance=5)):
                feet[i][j]=None
# Draw the recessed spans in the channel before flat street masks.
recessed={a['i'] for a in spans if a['i'] is not None and a['z']<-.14}
for i,it in enumerate(items):
    if it['b']!=14:continue
    pts=decode(it['q'])
    if pts[:,2].min()<-.14 and len(pts)>1 and water.intersects(LineString(pts)):recessed.add(i)
stats=dict(groups=len(details),profiles=len(spans),sampled=sum(a['rise'] is not None for a in spans),
           sampledGroups=sum(any(a['rise'] is not None for a in group) for group in groups.values()))
assert all(z+d>1 for name,k,z,d,rise,osm in details)
print(stats)
save('public/water-crossings.json',dict(stats=stats,recessed=sorted(recessed),count=len(items),trim=trim,feet=feet,extra=extra,shade=shade))
save(folder/'audit.json',details)

print('trim',len(trim),'additional decks',Counter(x['b'] for x in extra),'structures',Counter(x.get('form') for x in extra))
