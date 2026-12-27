"""GeoSN RGB orthophotography, dl-de/by-2-0. Request web Mercator tiles covering central Leipzig."""
from pathlib import Path
import math,subprocess,time
size=40075016.68557849/16384
def fetch(x,y):
    path=Path(f'public/aerial/{x}/{y}.jpg')
    if path.exists():return
    l=(x-8192)*size
    t=(8192-y)*size
    n=2048 if abs(x-8755)<=1 and abs(y-5460)<=1 else 1024
    url=f'https://geodienste.sachsen.de/wms_geosn_dop-rgb/guest?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=sn_dop_020&STYLES=&SRS=EPSG:3857&BBOX={l},{t-size},{l+size},{t}&WIDTH={n}&HEIGHT={n}&FORMAT=image/jpeg'
    data=subprocess.check_output(['curl','-fsSL','--retry','2','--max-time','35',url])
    assert data.startswith(b'\xff\xd8') and data.endswith(b'\xff\xd9'), data[:180]
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(data)
    print(path,len(data),flush=True)
    time.sleep(.45)
for x,y in sorted([(x,y) for x in range(8751,8760) for y in range(5456,5465)],key=lambda p:math.dist(p,(8755,5460))):
    fetch(x,y)
