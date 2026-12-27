"""Regression checks on the packed geometry shipped to browsers."""
import json, math, struct
from pathlib import Path
import numpy as np
import shapely as sh
from shapely.geometry import LineString, Polygon

root = Path("public")
def read(name):
    return json.loads((root / name).read_text())

scale = np.array([111320 * math.cos(math.radians(51.34)), 110540])
rails = [LineString(np.asarray(f["geometry"]["coordinates"]) * scale)
         for f in read("tracks.json")["features"]
         if f["properties"]["kind"] == "rail" and not f["properties"].get("tunnel")]
tree = sh.STRtree(rails)
clearances = []
for item in read("bridges.json")["items"]:
    if item["b"] != 13:
        continue
    xyz = np.asarray(item["q"]).reshape(-1,3).cumsum(0)
    xy = xyz[:,:2] * scale / 1e6
    poly = Polygon(xy)
    assert poly.is_valid and poly.area > 0, xyz[0]
    clearances.append(poly.distance(rails[tree.nearest(poly)]))
    ix = np.asarray(item["t"]).reshape(-1,3)
    ix[:,0] = ix[:,0].cumsum()
    ix[:,1:] += ix[:,0:1]
    assert ix.min() >= 0 and ix.max() < len(xy)
    a,b,c = xy[ix].transpose(1,0,2)
    u,v = b-a,c-a
    area = np.abs(u[:,0]*v[:,1] - u[:,1]*v[:,0]).sum()/2
    assert abs(area-poly.area)<.01, (xyz[0],area,poly.area)
print(len(clearances), "rail platform polygons, min horizontal track-centre distance", round(min(clearances),3),"m")
assert len(clearances)>=85 and min(clearances)>1.5

count=0
for f in (root/"streets").glob("[0-9]*.json"):
    for ch in json.loads(f.read_text())["c"].values():
        for _,_,_,_,rings in ch.get("h",[]):
            assert rings
            for q in rings:
                xy=np.asarray(q).reshape(-1,5).cumsum(0)[:,:2]
                nxt=np.roll(xy,-1,axis=0)
                assert len(xy)>=3 and np.any(xy!=nxt,axis=1).all()
                assert np.sum(xy[:,0]*nxt[:,1]-xy[:,1]*nxt[:,0])!=0
                count+=1
print(count,"elevated and recessed street rings")
assert count>0

index=read("survey/index.json")
counts={}
solids=0
for name in index["files"]:
    tile=(root/"survey"/(name+".bin")).read_bytes()
    i=0
    while i<len(tile):
        x,y,n,size=struct.unpack_from("<HHHI",tile,i)
        key=f"{x},{y}"
        counts[key]=counts.get(key,0)+1
        i+=10+6*n
        end=i+size
        assert end<=len(tile)
        while i<end:
            kind,k=struct.unpack_from("<BH",tile,i)
            assert k and k%3==0
            assert max(struct.unpack_from(f"<{k}H",tile,i+3))<n
            i+=3+2*k
        assert i==end
        solids+=1
assert solids==index["solids"]
print(solids,"building solids in",len(index["files"]),"tiles")

# Ensure the lane corrections address existing tile markings, the arrows
# have usable lengths, and signal masts sit on the right of their stop lines.
sites=arrows=bikes=0
for k,data in read("road-detail.json").items():
    x,y=map(int,k.split(","))
    tile=read(f"streets/{x//4}_{y//4}.json")['c'][k]
    for i,parts in data[0]:
        assert tile['m'][i][0] in (0,1)
        assert all(len(q)>=4 and len(q)%2==0 for q in parts)
    for t,q in data[1]:
        assert len(q)>=4 and len(q)%2==0
        if 9<=t<=16:
            length=math.hypot(*q[2:])/20
            if t==16:
                assert 1.86<length<2.1
                bikes+=1
            else:
                assert 4.78<length<5.12
                arrows+=1
    for q in data[2] if len(data)>2 else []:
        assert len(q)==6 and q[2]*q[4]+q[3]*q[5]>0
        sites+=1
assert arrows>1500 and sites>650 and bikes>100
print(arrows,"direction arrows,",bikes,"bike markings,",sites,"signal poles")

buf=(root/'leipzig-trees.bin').read_bytes()
cells=struct.unpack_from('<I',buf)[0]
start=4+6*cells
n=sum(struct.unpack_from('<H',buf,8+i*6)[0] for i in range(cells))
assert start+6*n==len(buf)
rows=np.frombuffer(buf,np.uint8,offset=start).reshape(-1,6)
family=rows[:,2]&15
assert (family>=1).all() and (family<=9).all() and (rows[:,3]>0).all()
assert (rows[family<8,4:]>0).all() and (family<8).sum()>150000
print(int((family<8).sum()),'municipal trees,',int((family>=8).sum()),'additional canopy detections')

atlas=read("heritage.json")
assert len({p[0] for p in atlas["places"]})==len(atlas["places"])
city=Polygon(json.load(open("scripts/leipzig_boundary.json")))
assert all(city.buffer(.000002).covers(sh.Point(*p[3:5])) for p in atlas["places"])
for key,matches in atlas["solids"].items():
    assert all(0<=int(i)<counts[key] for i in matches)
assert sum(map(len,atlas["objects"].values()))==sum(p[-1]=="study" for p in atlas["places"])
approaches=read("approaches.json")
keys={f'{round(x*1e6)},{round(y*1e6)},{deg}' for _,x,y,deg,z,h,polys,*_ in read("stops.json")["stops"] if polys and h}
assert set(approaches)<=keys and set(approaches.values())<={1,2,3}
print(len(atlas["places"]),"places,",sum(map(len,atlas["solids"].values())),"matched solids,",sum(v.bit_count() for v in approaches.values()),"ramp ends")
