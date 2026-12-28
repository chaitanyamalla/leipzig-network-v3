"""Estimate reachable front doors from the same LoD2 walls that V3 renders."""
from collections import defaultdict
import math, struct
from functools import lru_cache

class Frontages:
 def __init__(self,root):
  self.root=root
  self.grid=defaultdict(list)
  self.seen=set()

 def load(self,x,y):
  if (x,y) in self.seen:return
  self.seen.add((x,y))
  tile=self.root/'survey'/f'{x}_{y}.bin'
  if not tile.exists():return
  data=tile.read_bytes();p=0
  while p<len(data):
   a,b,n,size=struct.unpack_from('<HHHI',data,p);p+=10
   pts=[(300*a+i/20,300*b+j/20,h/20) for i,j,h in struct.iter_unpack('<hhh',data[p:p+n*6])]
   p+=6*n;end=p+size
   while p<end:
    kind,count=struct.unpack_from('<BH',data,p);p+=3
    if kind==1:
     vs=[pts[i] for i in struct.unpack_from(f'<{count}H',data,p)]
     low=[(i,j) for i,j,h in vs if h<.45]
     if len(low)>=2 and max(z for _,_,z in vs)>2.6:
      u,v=min(low),max(low)
      if math.dist(u,v)>.35:
       for i in range(int(u[0]/40),int(v[0]/40)+1):
        for j in range(int(min(u[1],v[1])/40),int(max(u[1],v[1])/40)+1):
         self.grid[i,j].append((u,v))
    p+=count*2

 @lru_cache(None)
 def door(self,x,y,a,width):
  # Cast a fan of short walks from the passenger side, stopping at
  # the first facade. Keep frames away from the corners of buildings.
  for i in {int((x+d)/1200) for d in (-90,90)}:
   for j in {int((y+d)/1200) for d in (-90,90)}:self.load(i,j)
  c,s=math.cos(a),math.sin(a)
  walls=[]
  for i in range(int(x/40)-1,int(x/40)+2):
   for j in range(int(y/40)-1,int(y/40)+2):
    for (px,py),(qx,qy) in self.grid[i,j]:
     dx,dy=qx-px,qy-py
     l=math.hypot(dx,dy)
     if abs(dx*(py-y)-dy*(px-x))>21*l:continue
     walls.append(((px-x)*c+(py-y)*s,(px-x)*s-(py-y)*c,dx*c+dy*s,dx*s-dy*c,l))
  best=None
  for slope in (0,.18,-.18,.36,-.36,.55,-.55):
   hit=21
   for u,v,du,dv,l in walls:
    if abs(du-slope*dv)<.001:continue
    t=(slope*v-u)/(du-slope*dv)
    if 0<=t<=1 and 0<v+t*dv<hit:
     hit=v+t*dv
     frame=min(t,1-t)*l
     angle=math.atan2(-dv,du)
   if not width/2+2.6<hit<19 or frame<.84 or abs(math.cos(angle))<.72:continue
   score=hit*(1+abs(slope)*.5)
   if best and best[0]<score:continue
   px=x+hit*(slope*c+s);py=y+hit*(slope*s-c)
   best=(score,(round(px,2),round(py,2),round(a+angle,5)))
  return best and best[1]
