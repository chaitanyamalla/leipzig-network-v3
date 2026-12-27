"""Pack the Völkerschlachtdenkmal garden from GeoSN DGM1 and OSM.
python scripts/monument.py dgm1_33318_5686_2_sn_tiff.zip Leipzig.osm.pbf dgm1_33318_5688_2_sn_tiff.zip
GeoSN dl-de/by-2-0, OSM contributors ODbL. Heights in cm relative to 141 m.
"""
import io, json, math, sys, zipfile
from pathlib import Path
import numpy as np
from PIL import Image
from pyproj import Transformer
import shapely as sh
import osmium

centre = np.array([12.413317,51.312324])
A = math.radians(49.9)
R = np.array([[math.cos(A),-math.sin(A)],[math.sin(A),math.cos(A)]])
scale = 40075016.68557849/360*np.array([math.cos(math.radians(centre[1])),1])
off = np.array([2.1,0])
ids = {7997670:'pool',35447741:'west',984270341:'east',137574771:'rear',
       137574775:'upperEast',455685464:'upperWest'}
ways = {}
roads = []
class Paths(osmium.SimpleHandler):
    def way(self,w):
        if w.id not in ids:
            if w.tags.get('highway') not in ('primary','secondary','residential','service','unclassified'):return
            if len(w.nodes)<2 or not w.nodes[0].location.valid() or abs(w.nodes[0].lon-12.4122)>.009 or abs(w.nodes[0].lat-51.313)>.006:return
            pts=np.array([(n.lon,n.lat) for n in w.nodes if n.location.valid()])
            if len(pts)<2:return
            line=sh.LineString(((pts-centre)*scale)@R+off)
            # Service links inside the park can pass underneath the mound.
            if w.tags.get('tunnel') or w.tags.get('layer','0').startswith('-'):return
            if line.intersects(sh.box(-125,-184,125,313)) and not line.intersects(sh.box(-70,-130,70,270)):
                roads.append(line.buffer(6 if w.tags['highway']!='service' else 3))
            return
        coords=np.array([(n.lon,n.lat) for n in w.nodes])
        ways[ids[w.id]]=np.round(((coords-centre)*scale)@R+off,3).tolist()
Paths().apply_file(sys.argv[2],locations=True)
assert len(ways)==len(ids)
pool=sh.Polygon(ways['pool'])
with zipfile.ZipFile(sys.argv[1]) as d:
    image=Image.open(io.BytesIO(d.read('dgm1_33318_5686_2_sn.tif')))
    a=np.asarray(image)
with zipfile.ZipFile(sys.argv[3]) as d:
    north=np.asarray(Image.open(io.BytesIO(d.read('dgm1_33318_5688_2_sn.tif'))))
a=np.vstack([north,a])
assert a.shape==(4000,2000)
# 1 m samples averaged with a symmetric low pass before 2 m decimation.
y,x=np.mgrid[-176:303,-112:113]
ll=(np.stack([x,y],axis=-1)-off)@R.T/scale+centre
e,n=Transformer.from_crs(4326,25833,always_xy=True).transform(ll[:,:,0],ll[:,:,1])
assert (e.min()>=318000 and e.max()<320000 and n.min()>=5686000 and n.max()<5690000)
z=a[(5690000-n).astype(int),(e-318000).astype(int)]-141
assert np.isfinite(z).all() and z.min()>-10 and z.max()<60
for _ in range(5):
    for axis in (0,1):
        z=(np.roll(z,1,axis)+2*z+np.roll(z,-1,axis))*.25
def smooth(v):
    f=np.clip(v,0,1)
    return f*f*(3-2*f)
def blend(a,b,t):return a+(b-a)*t
# Keep the raised walks level across their width. The main stone terrace
# replaces the spurious terrain returns from the masonry and archway.
ab=np.abs(x)
z=np.minimum(z,11.57)
points=sh.points(x,y)
for name in ['west','east']:
    dist=sh.distance(points,sh.LineString(ways[name]))
    z=blend(z,4.02,smooth((5.8-dist)/2.8))
for name in ['upperWest','upperEast','rear']:
    line=sh.LineString(ways[name])
    distance=sh.distance(points,line)
    u=sh.line_locate_point(line,points)
    # Smooth the longitudinal profile as well, retaining the natural slope.
    q=sh.get_coordinates(sh.line_interpolate_point(line,np.arange(0,line.length+2)))
    h=z[np.rint(q[:,1]+176).astype(int),np.rint(q[:,0]+112).astype(int)]
    h=np.convolve(np.pad(h,6,mode='edge'),np.ones(13)/13,mode='valid')
    z=blend(z,np.interp(u,np.arange(len(h)),h),smooth((5.3-distance)/3.1))
z=blend(z,11.55,smooth((81-ab)/7)*smooth((86-y)/7)*smooth((y+64)/18))
# Ground below the solid terrace, entrance court and flight. Outer walls
# hide the height discontinuity instead of a grass slope through the floor.
z=blend(z,4.00,smooth((y-28)/8)*smooth((60+.06*(y-45)-ab)/6)*smooth((87-y)/7))
z=blend(z,4.00,smooth((y-34)/6)*smooth((57-ab)/7)*smooth((90-y)/11))
d=sh.distance(points,pool)
z=blend(z,.23,smooth((14.2-d)/8.3))
z=blend(z,.22,smooth((y-59)/6)*smooth((31-ab)/6)*smooth((82-y)/4))
# Cover both 29-step side flights and the transverse stairs at the far end.
for X in [-69,73]:
    z=blend(z,11.55-4.1*np.clip((y-78)/12,0,1),smooth((5.5-np.abs(x-X))/3)*smooth((y-71)/5)*smooth((96-y)/5))
for sign,base in [(-1,8),(1,12)]:
    z=blend(z,.22+3.8*np.clip((ab-base)/17,0,1),smooth((6-np.abs(y-258))/3)*smooth((x*sign+4)/4)*smooth((base+24-ab)/6))
# Fade to the flat city at the outer paths before reaching public streets.
z*=smooth((112-ab)/23)*smooth((y+176)/29)*smooth((302-y)/28)
if roads:
    z*=smooth(sh.distance(points,sh.union_all(roads))/10)
# Ease the garden into the north approach and prevent burying the kiosks.
z*=1-smooth((y-257)/8)*smooth((295-y)/13)*smooth((29-ab)/5)
z*=1-smooth((y-259)/11)*smooth((11-np.abs(x-2))/2)
z*=1-smooth((y-274)/25)*smooth((91-ab)/15)
# Carry the grassy cheeks smoothly up to either side of the main stairs.
cheek=.23+3.77*smooth((73.5-y)/10.5)
z=blend(z,cheek,smooth((ab-21)/2)*smooth((43-ab)/12)*smooth((y-56)/5)*smooth((80-y)/5))
# Trim the terrain under the treads to keep their leading edges exposed.
for u in [-69,73]:
    z=np.minimum(z,blend(z,7.40+4.12*np.clip((89-y)/10,0,1),smooth((4-np.abs(x-u))/1.4)*smooth((y-74)/4)*smooth((94-y)/4)))
for sign,start,run in [(-1,8,16),(1,12,18)]:
    z=np.minimum(z,blend(z,.2+3.78*np.clip((ab-start)/run,0,1),smooth((5-np.abs(y-258))/1.6)*smooth((x*sign+4)/4)*smooth((start+run+5-ab)/3)))
# The broad ledge and each landing meet without a break in grade.
z=blend(z,11.56,smooth((ab-53)/3)*smooth((80-ab)/8)*smooth((y-28)/6)*smooth((50-y)/6))
for name in ['west','east']:
    dist=sh.distance(points,sh.LineString(ways[name]))
    z=blend(z,4.02,smooth((4.8-dist)/2.5)*smooth((252-y)/5))
z=blend(z,4.02,smooth((8-np.abs(y-258))/4)*smooth((ab-np.where(x<0,21,27))/3)*smooth((42-ab)/6))
z*=smooth((102+x)/13)
z*=1-smooth((y-241)/4)*smooth((255-y)/4)*smooth((35-ab)/7)
z=np.maximum(z,0)
z[sh.contains_xy(pool.buffer(1.7),x,y)]=-1
grid=np.round(z[::2,::2]*100).astype('<i2')
print('height grid',grid.shape,grid.min(),grid.max())
grid.tofile('public/monument.bin')
Path('public/monument-paths.json').write_text(json.dumps(ways,separators=(',',':'))+'\n')
