"""Generate Leipzig city limits, architectural register and stop approaches.
Run from project root with the same OSM extract and survey tiles as survey.py.
Requires osmium, shapely 2 and numpy. Second argument is an optional cache file.
"""
import json, math, sys, struct
from collections import Counter, defaultdict
from pathlib import Path
import numpy as np
import osmium
import shapely as sh
from shapely import Point, Polygon, STRtree, LineString

K = np.array([111320*math.cos(math.radians(51.34)),110540])
city = Polygon(json.load(open('scripts/leipzig_boundary.json')))
sh.prepare(city)

def save(path,data):
    Path(path).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')

def category(t):
    b = t.get('building')
    if b in ('church','cathedral','chapel','synagogue','mosque') or t.get('amenity')=='place_of_worship': return 'faith'
    if t.get('amenity')=='fountain': return 'water'
    if t.get('historic') in ('castle','manor','palace','fort','city_gate','tower'): return 'palace'
    if t.get('tourism') in ('museum','gallery') or t.get('amenity') in ('theatre','arts_centre','planetarium'): return 'culture'
    if t.get('historic') in ('monument','memorial','wayside_cross','milestone') or t.get('tourism')=='artwork': return 'art'
    if t.get('man_made') in ('water_tower','tower','windmill','lighthouse') and t.get('tower:type') not in ('communication','lighting','power'): return 'tower'
    if t.get('leisure') in ('park','garden','stadium') and t.get('garden:type')!='residential': return 'park'
    if t.get('tourism') in ('attraction','zoo','aquarium','viewpoint','theme_park'): return 'sight'
    if t.get('heritage') or t.get('historic') or (b and (t.get('wikidata') or t.get('wikipedia') or b in ('civic','public','train_station','university','museum','theatre'))): return 'history'

class Gather(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.records=[]
        self.paths=[]
        self.lifts=[]
        self.factory=osmium.geom.WKBFactory()
    def add(self,o,kind):
        t=o.tags
        name=t.get('name') or t.get('official_name')
        if not name and not t.get('heritage'): return
        cat=category(t)
        if not cat: return
        if not name: name=' '.join(filter(None,[t.get('addr:street'),t.get('addr:housenumber')]))
        try:
            if kind=='n': g=Point(o.location.lon,o.location.lat)
            else: g=sh.from_wkb(self.factory.create_multipolygon(o)).buffer(0)
        except (RuntimeError,sh.GEOSException): return
        if g.is_empty or not city.covers(g.representative_point()): return
        if not name: name='Kulturdenkmal '+str(o.orig_id() if kind!='n' else o.id)
        self.records.append([kind+str(o.id if kind=='n' else o.orig_id()),name,cat,dict(t),g.wkb_hex])
    def node(self,o):
        if o.tags.get('highway')=='elevator': self.lifts.append([o.location.lon,o.location.lat,dict(o.tags)])
        self.add(o,'n')
    def way(self,o):
        if o.tags.get('highway') in ('footway','path','pedestrian','cycleway','steps') and o.tags.get('area')!='yes':
            pts=[[n.lon,n.lat] for n in o.nodes if n.location.valid()]
            if len(pts)>1:self.paths.append([pts,o.tags.get('highway'),o.tags.get('incline'),o.tags.get('ramp')])
    def area(self,o):
        self.add(o,'w' if o.from_way() else 'r')

cache=Path(sys.argv[2]) if len(sys.argv)>2 else None
if cache and cache.exists():
    records,paths,lifts=json.load(cache.open())
else:
    g=Gather()
    g.apply_file(sys.argv[1],locations=True)
    records,paths,lifts=g.records,g.paths,g.lifts
    if cache:save(cache,[records,paths,lifts])
print(Counter(r[2] for r in records),len(paths),len(lifts))

# Use OSM pedestrian lines which actually reach the tip of a raised stop.
# Do not create a ramp into a road or infer an approach from stop orientation alone.
pidx=STRtree([LineString(np.array(pts)*K) for pts,*_ in paths])
ramps={}
for name,lon,lat,deg,z,h,rings,*_ in json.load(open('public/stops.json'))['stops']:
    if not rings or h<9 or h>32: continue
    f=np.array([math.cos(math.radians(deg)),math.sin(math.radians(deg))])
    pts=np.array(rings[0]).reshape(-1,2).cumsum(axis=0)/100
    lo,hi=(pts@f).min(),(pts@f).max()
    if hi-lo<18: continue
    base=np.array([lon,lat])*K
    shape=Polygon(pts+base).buffer(0)
    bits=0
    for j in pidx.query(shape,predicate='dwithin',distance=1.2):
        if paths[j][1]=='steps':continue
        line=pidx.geometries[j]
        if line.length<2:continue
        for sign,end,bit in [(-1,lo,1),(1,hi,2)]:
            if bits&bit:continue
            zone=pts[(pts@f-end)*sign>=-2.2]+base
            if min(line.distance(Point(v)) for v in zone)>1.3: continue
            if max(((np.array(line.coords)-base)@f-end)*sign)>1.1:
                bits|=bit
    if bits:ramps[f'{round(lon*1e6)},{round(lat*1e6)},{deg}']=bits
print('stops',len(ramps),'ends',sum((v&1)+(v>>1) for v in ramps.values()))
save('public/approaches.json',ramps)

# Stable solid identity = chunk + record number in survey.py output. Compare
# actual projected roof triangles, including courtyards, against the register.
places=[]
features=[]
def append(key,name,cat,xy,size,model):
    lng,lat=np.round(np.array(xy)/K,6)
    places.append([key,name,cat,lng,lat,round(size),model])
special='Hauptbahnhof|Völkerschlachtdenkmal|Thomaskirche|Nikolaikirche|Altes Rathaus|Neues Rathaus|Bundesverwaltungsgericht|Oper Leipzig|Gewandhaus|Paulinum|Neues Augusteum|City-Hochhaus|Wintergartenhochhaus|Krochhochhaus|Russische Gedächtniskirche|Bayerischer Bahnhof|Red Bull Arena|Panometer Leipzig|Glashalle der Messe|Messeturm|Alte Handelsbörse|Zoo Leipzig · Gondwanaland|Museum der bildenden Künste|GRASSI Museum|Mendebrunnen'.split('|')
landmarks=json.load(open('public/landmarks.json'))
landmarks['mende']={'o':[12.38062,51.33836]}
for (id,l),name in zip(landmarks.items(),special,strict=True):
    size={'hbf':360,'volki':170,'cityhochhaus':210,'grassi':160,'arena':330,'glashalle':250,'mende':35,'boerse':42,'zoo':145}.get(id,110)
    append(id,name,'icon',l['o']*K,size,'custom')
for key,name,cat,t,wkb in records:
    geom=sh.transform(sh.from_wkb(wkb),lambda xy:xy*K)
    pt=geom.representative_point()
    xy=np.array(pt.coords[0])
    if any((name.casefold()==pl[1].casefold() or (pl[0]=='mende' and 'Mendebrunnen' in name)) and np.linalg.norm(pl[3:5]*K-xy)<150 for pl in places[:25]): continue
    if name.startswith('Kulturdenkmal '):name='Kulturdenkmal · '+key
    size=max(20,min(900,max(np.subtract(geom.bounds[2:],geom.bounds[:2]))))
    if cat=='park' and t.get('leisure')=='garden' and not t.get('wikidata') and not t.get('heritage') and geom.area<2000:continue
    features.append((len(places),geom,t))
    append(key,name,cat,xy,size,'location')
index=STRtree([g for _,g,_ in features])
bychunk=defaultdict(dict)
deco=defaultdict(list)
num=Counter()
occupied=set()
for file in sorted(Path('public/survey').glob('*.bin')):
    buf=file.read_bytes()
    off=0
    while off<len(buf):
        cx,cy,n,size=struct.unpack_from('<HHHI',buf,off)
        k=f'{cx},{cy}'
        ordinal=num[k]
        num[k]+=1
        off+=10
        raw=np.frombuffer(buf,dtype='<i2',count=n*3,offset=off).reshape(-1,3)
        off+=6*n
        pos=off
        off+=size
        xy=raw[:,:2]/20+[cx*300,cy*300]
        cand=index.query(sh.box(*xy.min(0),*xy.max(0)))
        if not len(cand):continue
        polygons=[]
        while pos<off:
            typ,m=struct.unpack_from('<BH',buf,pos)
            pos+=3
            if typ!=1:
                inds=np.frombuffer(buf,dtype='<u2',count=m,offset=pos).reshape(-1,3)
                polygons.extend(sh.polygons(xy[inds]))
            pos+=2*m
        if not polygons:continue
        roof=sh.union_all(polygons)
        if roof.area<6:continue
        best=-1
        for j in sorted(cand):
            i,geom,t=features[j]
            pl=places[i]
            cat=pl[2]
            if roof.covers(geom.representative_point()): occupied.add(i)
            if cat in ('water','art','park') or t.get('historic') in ('tomb','boundary_stone','archaeological_site'): continue
            if geom.area:
                if not t.get('building') and geom.area>5000 and cat!='palace':continue
                overlap=roof.intersection(geom).area
                if overlap < max(6,.5*min(roof.area,geom.area)):continue
            elif not roof.covers(geom):continue
            pl[6]='survey'
            pl[5]=max(pl[5],round(max(np.ptp(xy,axis=0).max(),raw[:,2].max()/12)))
            style='block'
            if cat=='faith' and t.get('building') in ('church','chapel','cathedral'):style='church'
            elif cat=='palace':style='palace'
            elif cat=='tower':style='tower'
            elif cat=='culture' or t.get('building') in ('train_station','civic','museum','university'):style='civic'
            profiles={'w40860490':'peters','w36232476':'gohlis','w36232486':'schiller','w239961680':'mendelssohn','w135015864':'passage','w32459480':'kongress'}
            style=profiles.get(pl[0],style)
            priority=10*int(pl[0] in profiles)+(style!='block')*4+int(bool(t.get('building')))*2+int('building:material' in t)
            if priority>best:
                best=priority
                bychunk[k][ordinal]=[style,t.get('building:material',''),t.get('building:colour',''),t.get('roof:colour','')]
for i,g,t in features:
    pl=places[i]
    typ=t.get('memorial') or t.get('artwork_type')
    if pl[0] in ('w191703248','n266385406','n266385844'):
        pl[6]='custom'
        if pl[0]=='w191703248':
            pl[1]='Rosentalturm · Wackelturm'
            pl[5]=36
        continue
    if pl[2]=='water':typ='fountain'
    if i in occupied or typ not in ('stele','obelisk','stone','fountain','pyramid','stolperstein','wayside_cross'):continue
    x,y=np.floor(pl[3:5]*K/300).astype(int)
    if typ=='fountain' and g.area>2000:continue
    deco[f'{x},{y}'].append([typ,*pl[3:5],round(max(.9,min(9,math.sqrt(g.area/math.pi) if g.area else 2.4)),2)])
    pl[6]='study'
print('solids',sum(map(len,bychunk.values())),Counter(pl[6] for pl in places))
for pl in places:
    if pl[1] in ('Peterskirche','Gohliser Schlösschen','Mendelssohn-Haus','Schloss Schönefeld','Schillerhaus','Alte Waage','Bach-Museum'):print(pl)
save('public/heritage.json',dict(places=places,solids=bychunk,objects=deco))
