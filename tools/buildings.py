"""Run blender -b -P tools/buildings.py [-- hq factory extractor sentry]."""
import bpy as b, math, sys, os
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
import numpy as np
from math import cos,sin,pi,tau
b.ops.wm.read_factory_settings(use_empty=True)
out=os.path.abspath('public')
# One shared, tileable paint finish for each GLB. Low-frequency oxidation,
# abrasion and hairline scratches survive mipmapping at different scales.
def finish():
 rng=np.random.default_rng(39)
 y,x=np.mgrid[:256,:256]
 def noise(w,h):
  field=rng.standard_normal((h,w))
  u=x*w/256;v=y*h/256
  return sum(field[(v.astype(int)+j)%h,(u.astype(int)+i)%w]*
             abs(1-i-u%1)*abs(1-j-v%1) for i in range(2) for j in range(2))
 grain=noise(256,256);patina=noise(6,6)+.52*noise(24,24)+.3*noise(85,7)
 value=.85+.066*patina+.047*grain
 value[grain+patina<-3.25]*=.38
 for _ in range(53):
  i,j=rng.integers(256,size=2);k=np.arange(rng.integers(2,25))
  value[(i+k)%256,(j+k*rng.uniform(-.8,.8)).astype(int)%256]=rng.choice([.23,1.])
 dirt=np.maximum(-patina-1,0)
 rgba=np.stack([value,value-.035*dirt,value-.08*dirt,np.ones_like(value)],axis=-1)
 img=b.data.images.new('Brushed enamel',256,256,alpha=False)
 img.pixels.foreach_set(np.clip(rgba,0,1).astype('f').ravel());img.pack()
 return img
paint=finish()
def material(name,color,metal=.35,glow=0):
 m=b.data.materials.new(name); m.use_nodes=True
 p=m.node_tree.nodes.get("Principled BSDF")
 c=tuple((x/255)**2.2 for x in bytes.fromhex(color))+(1,)
 m.diffuse_color=c
 for key,v in [('Base Color',c),('Metallic',metal),('Roughness',.29 if metal>.6 else .44),('Emission Color',c),('Emission Strength',glow)]:
  p.inputs[key].default_value=v
 if not glow:
  tree=m.node_tree
  tex=tree.nodes.new('ShaderNodeTexImage');tex.image=paint
  tint=tree.nodes.new('ShaderNodeMix');tint.data_type='RGBA';tint.blend_type='MULTIPLY'
  tint.inputs[0].default_value=1;tint.inputs[6].default_value=c
  ao=tree.nodes.new('ShaderNodeVertexColor');ao.layer_name='Patina'
  mix=tree.nodes.new('ShaderNodeMix');mix.data_type='RGBA';mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1
  tree.links.new(tex.outputs[0],mix.inputs[6]);tree.links.new(ao.outputs[0],mix.inputs[7])
  tree.links.new(mix.outputs[2],tint.inputs[7]);tree.links.new(tint.outputs[2],p.inputs['Base Color'])
 return m
W=material('ceramic','e1ded3')
T=material('team','00a5c5',.25)
S=material('steel','81858c',.67)
K=material('graphite','323339',.46)
G=material('hazard','ed9c30')
L=material('amber','ffa630',.05,2.65)
V=material('ore','9d44ee',.32,.65)
sides=(-1,1)
def turn(a=0):
 global frame
 frame=Matrix.Rotation(a,3,'Z')
def loft(rings,m):
 n=len(rings[0]); start=len(vertices)
 vertices.extend(frame@Vector(p) for ring in rings for p in ring)
 end=len(vertices)-n
 faces.append((m,tuple(reversed(range(start,start+n)))))
 faces.append((m,tuple(range(end,end+n))))
 for i in range(start,end):
  j=i+1 if (i-start+1)%n else i+1-n
  faces.append((m,(i,j,j+n,i+n)))
def box(x,y,z,w,d,h,m,c=0,t=0,a=0,shift=0):
 # Clipped corners and optional raked walls
 c=min(c,(w-2*t)*.4,(d-2*t)*.4)
 def ring(u,v,r):
  pts=[(-u,-v),(u,-v),(u,v),(-u,v)] if not c else [
   (-u+c,-v),(u-c,-v),(u,-v+c),(u,v-c),(u-c,v),(-u+c,v),(-u,v-c),(-u,-v+c)]
  return [(x+i*cos(a)-j*sin(a),y+i*sin(a)+j*cos(a)+shift*r,z+h*r) for i,j in pts]
 edge=min(.068,min(w-2*t,d-2*t,h)*.09) if m in (S,W,T,K) else 0
 if edge>.021:
  r=1-edge/h
  loft([ring(w/2,d/2,0),ring(w/2-t*r,d/2-t*r,r),ring(w/2-t-edge,d/2-t-edge,1)],m)
 else:loft([ring(w/2,d/2,0),ring(w/2-t,d/2-t,1)],m)
def rod(p,q,r,m,r2=None,n=10):
 axis=(Vector(q)-Vector(p)).normalized().to_track_quat('Z','Y')
 loft([[Vector(v)+axis@Vector((s*cos(i*tau/n),s*sin(i*tau/n),0)) for i in range(n)]
       for v,s in [(p,r),(q,r if r2 is None else r2)]],m)
def drum(x,y,z,r,h,m,r2=None,n=12):
 rod((x,y,z),(x,y,z+h),r,m,r2,n)
def bar(p,q,w,d,m):
 axis=(Vector(q)-Vector(p)).to_track_quat('Z','Y')
 loft([[Vector(v)+axis@Vector((i*w/2,j*d/2,0)) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]] for v in (p,q)],m)
def pipe(points,r=.09):
 for p,q in zip(points,points[1:]):
  rod(p,q,r,S,n=8)
  rod(p,Vector(p).lerp(Vector(q),.16),r*1.21,K,n=8)
def hatch(x,y,z,w,d,m=W):
 # A dark gasket under each removable plate and flush corner fasteners
 box(x,y,z,w,d,.026,K,.082)
 box(x,y,z+.026,w-.073,d-.073,.036,m,.068)
 for i in sides:
  for j in sides:
   drum(x+i*(w/2-.145),y+j*(d/2-.145),z+.062,.041,.012,K,n=6)
def piston(p,q,r):
 v=Vector(p);at=lambda k:v.lerp(Vector(q),k)
 for i,j,t,m in [(0,.56,1.36,K),(.09,.47,1.39,S),(.56,.61,1.45,S),(.61,.94,.8,W),(.94,1,1.21,K)]:
  rod(at(i),at(j),r*t,m)
def vent(x,y,z,w,d,count=6):
 box(x,y,z,w+.087,d+.087,.064,S,.06)
 box(x,y,z+.064,w,d,.022,K,.048)
 for i in range(count):box(x,y+d*((i+.5)/count-.5),z+.086,w*.88,d*.44/count,.035,S,shift=.038)
def mast(x,y,z,h):
 drum(x,y,z,.1,.29,S,.066,8);drum(x,y,z,.032,h,K,.015,6);drum(x,y,z+h,.035,.07,L,n=6)
def dish(x,y,z,s):
 drum(x,y,z,.32*s,.14*s,K);drum(x,y,z+.13*s,.19*s,.44*s,S,.12*s)
 p=Vector((x,y,z+.58*s));v=Vector((.25,.43,.34))*s
 rod(p,p+v*.32,.16*s,W,.54*s,16)
 rod(p+v*.32,p+v*.34,.52*s,S,.49*s,16)
 rod(p+v*.34,p+v*.36,.49*s,W,n=16)
 for side in sides:
  rod(p+v*.36+Vector((.86,-.5,0))*.46*side*s,p+v,.018*s,S,n=5)
 rod(p,p+v,.038*s,K);rod(p+v,p+v*1.13,.05*s,L)
def deck():
 box(0,0,0,10,10,.13,S,.94,.04)
 box(0,0,.13,9.85,9.85,.027,K,.92)
 box(0,0,.157,9.7,9.7,.018,S,.91)
 for i in range(4):
  turn(i*pi/2)
  for x in (-3,3):
   box(x,4.15,.175,.027,1.36,.006,K)
   box(x,4.87,.133,.14,.22,.065,S)
   drum(x*.95,4.69,.175,.061,.013,K,n=6)


 turn()
def gate(y,w,h):
 box(0,y,.18,w,.36,h,W,.08)
 box(0,y+.19,.18,w*.86,.08,h*.79,K)
 for s in sides:
  x=s*w*.198
  box(x,y+.24,.2,w*.37,.035,h*.71,S)
  for t in sides:bar((x-s*w*.16,y+.27,.2+h*.35),(x+s*w*.16,y+.27,.2+h*(.35+t*.32)),.05,.052,K)
  box(s*w*.49,y,.17,.39,.68,h+.174,W,.068,.035,shift=-.095)
  box(s*w*.49,y-.079,h+.34,.232,.61,.047,T,.027)
  box(s*w*.49,y+.334,.18,.22,.13,.41,S,.034,.014,shift=-.064)
  box(s*w*.49,y+.035,.53,.17,.64,h-.25,T,.02,.01)
 box(0,y+.19,.18+h*.82,w*.52,.065,.14,K)
 box(0,y+.23,.2+h*.82,w*.42,.04,.066,L)
 box(0,y+.48,.177,w,.31,.019,K)
 for j in range(10):box((j-4.5)*w/10,y+.48,.196,w*.046,.29,.01,G,a=.35)
def service(x,y,z,w,h):
 # Recessed access cover with latch and corner bolts, facing +Y
 box(x,y,z,w,.065,h,K,.025)
 box(x,y+.039,z+.036,w-.075,.052,h-.072,S,.023)
 box(x,y+.072,z+.092,w-.16,.025,h-.167,W)
 for a in sides:
  for b1 in sides:
   box(x+a*(w*.5-.14),y+.089,z+h*.5+b1*(h*.5-.15),.05,.024,.05,K)
 box(x,y+.094,z+h-.23,w*.37,.028,.08,K)
def hq():
 for z,w,h,m,t in [(.18,4.9,.36,K,.04),(.54,4.8,.54,S,.05),(1.08,4.72,.88,W,.43),(1.96,3.74,.44,K,0),(2.4,4.12,.49,W,.3),(2.89,3.33,.06,S,0),(2.95,3.16,.05,W,0)]:
  box(0,0,z,w,w,h,m,.67,t)
 for i in range(4):
  turn(i*pi/2)
  gate(4.17,2.03,1.12)
  for s in sides:
   for j in range(3):
    x=s*(1.53+j*.84)
    box(x,4.15,.18,.82,.47,.34,K,.04)
    box(x,4.15,.52,.82,.46,.84,W,.04,.044)
    box(x,4.365,1.07,.56,.05,.149,S)
    box(x,4.395,1.11,.42,.02,.06,L)
    box(x+s*.32,4.4,.18,.091,.18,.52,S)
   box(s*.61,1.89,2.028,1.18,.071,.29,S)
   box(s*.61,1.929,2.082,1.025,.035,.163,L)
   box(s*.88,1.789,2.463,.035,.68,.447,S,shift=-.283)
   box(s*1.24,2.293,1.24,.53,.044,.51,K,shift=-.254)
   box(s*1.24,2.306,1.269,.46,.033,.447,W,shift=-.224)
   box(s*.8,2.28,.18,.24,.67,1.46,W,.046,.04,shift=-.22)
   box(s*1.43,2.315,.18,.21,.4,.75,K,.03,.05)
  box(0,2.32,.18,1.47,.42,1.23,S,.09)
  box(0,2.54,.18,1.13,.05,.94,K)
  for j in range(4):box(0,2.58,.29+j*.17,1,.03,.135,S)
  box(0,2.54,1.23,.64,.04,.074,L)
  box(0,1.78,2.39,1.45,.68,.535,T,.052,shift=-.31)
  box(0,1.93,1.68,1.23,.39,.29,T,shift=-.14)
  for s in sides:


   box(s*.93,1.17,3,.39,.08,.012,S)
   box(s*.93,1.04,3,.39,.04,.012,S)
  turn((i+.5)*pi/2)
  box(0,5.53,.18,1.51,.74,1.22,W,.11,.075)
  box(0,5.55,.18,1.59,.8,.35,K,.1)
  box(0,5.65,.93,.62,.57,.52,T,.05,.04)
  for s in sides:
   box(s*.23,5.962,.2,.082,.16,.48,S,.015,.014,shift=-.068)
  for j in range(4):box(0,5.955,.24+.056*j,.36,.03,.027,S)
  box(0,2.32,.18,.58,.46,1.34,S,.08,.055)
  box(0,2.56,.19,.46,.16,1.26,S,.03,.028,shift=-.18)
  for j in range(4):box(0,2.63-j*.012,.27+j*.092,.32,.04,.047,K)
  box(0,2.18,2.07,.69,.043,.18,L)
 turn()
 for x,y in [(3.1,-3.1),(-3.1,3.1)]:
  box(x,y,.18,1.35,1.35,1.13,W,.22,.11)
  dish(x,y,1.31,1.08)
 hatch(-.23,.53,3,1.16,.91)
 hatch(.86,.59,3,.83,1.04,S)
 vent(.88,.61,3.062,.56,.72)
 for x,y in [(-.97,1.06),(1.11,-1.04)]:
  drum(x,y,3,.237,.117,K);drum(x,y,3.117,.206,.069,S)
 dish(-.79,-.62,3,.88)
 x,y=.67,-.68
 box(x,y,3,.88,.88,.16,K,.09)
 for i in range(4):
  turn(i*pi/2)
  u,v,_=frame.inverted()@Vector((x,y,0))
  rod((u+.33,v+.33,3.1),(u+.16,v+.16,4.89),.041,S,n=6)
  for j in range(3):
   r=.31-j*.05;z=3.19+j*.53
   rod((u+r*(-1)**j,v+r,z),(u-(r-.05)*(-1)**j,v+r-.05,z+.53),.029,S,n=5)
  box(u,v+.44,4.7,.22,.11,.74,W,.025)
 turn()
 for z in (4.78,5.09):drum(x,y,z,.43,.12,S)
 mast(x,y,5.2,1.08);mast(x+.25,y,5.2,.66);mast(-1,.86,3,1.29)
def tank(x,y,h):
 for z,r,d,m,t in [(.18,.65,.27,K,.64),(.45,.58,h-.45,W,.58),(h,.59,.4,T,.59),(h+.4,.59,.27,W,.26),(h+.67,.24,.09,S,.24)]:
  drum(x,y,z,r,d,m,t,16)
 for z in (.62,h-.15):drum(x,y,z,.61,.075,S,n=16)
 pipe([(x,y,h+.77),(x,y,h+.96),(x+.69,y,h+.96),(x+.78,y,h+.83),(x+.78,y,.21)])
def factory():
 box(0,-2.84,.18,8.41,2.93,3.06,W,.37,.17)
 box(0,-1.46,.18,5.35,.41,2.56,K)
 for s in sides:
  x=s*3.29
  box(x,.82,.18,1.84,6.48,.54,K,.24)
  box(x,.82,.72,1.77,6.41,1.99,W,.21,.08)
  box(x,.66,2.71,1.63,6.09,.66,W,.13,.35)
  box(x,1.27,2.68,1.11,4.86,.72,T,.065,.03,shift=-.38)
  box(x,3.96,1.92,1.06,.21,.85,T,shift=-.31)
  box(x,4.09,.18,.94,.54,.93,S,.12,.082,shift=-.17)
  hatch(x,-2.93,3.24,1.41,1.99)
  vent(x,-2.93,3.302,1.09,1.63,9)
  for y in (.14,1.89):
   hatch(x,y,3.4,.992,1.64,T)
  hatch(x,2.99,3.4,.992,.48,W)
  for y in (-.76,1.02,2.78):
   box(x,y,3.35,1.21,.05,.06,S)
  for u in (.65,1.36):
   rod((s*u,-2.79,3.36),(s*(u+.125),-2.79,3.36),.235,K)
   rod((s*(u+.025),-2.79,3.36),(s*(u+.1),-2.79,3.36),.246,S)
  box(s*1.64,3.27,.18,.51,.86,.26,S,.08)
  rod((s*1.4,3.27,.51),(s*1.88,3.27,.51),.29,K)
  for j in range(4):
   rod((s*(1.46+j*.1),3.27,.51),(s*(1.526+j*.1),3.27,.51),.297,G)
  for j in range(4):
   box(s*1.52,-.58+1.29*j,.18,.88,1.22,.021,S,.085)
  for j in range(4):
   y=-.77+j*1.31
   box(s*2.41,y,.18,.18,1.27,2.48,K)
   box(s*2.29,y,2.21,.08,1,.075,L)
   box(s*2.26,y-.58,.18,.22,.17,2.4,S)
  for x1 in (1.01,2.03):
   box(s*x1,1.63,.176,.19,6.51,.045,K)
   box(s*x1,1.63,.221,.087,6.51,.038,S)
  box(s*1.41,1.6,.177,.063,6.3,.02,G)
  for j in range(12):box(s*.54,4.67-j*.39,.18,.63,.039,.019,S)
  x=s*1.94
  box(x,-2.75,3.1,.99,3.25,.54,W,.12,.18)
  box(x,-2.75,3.17,.59,3.27,.501,T,.05,.076)
  rod((0,-2.79,3.36),(x,-2.79,3.36),.18,S)
  turn(-s*pi/2);gate(4.13,2.53,2.24)
  service(-s*2.97,4.155,.89,1.26,1.56)
  for k in range(2):
   u=s*(2.14+k*.86)
   box(u,4.145,1.12,.78,.29,1.18,S,.095)
   box(u,4.3,1.19,.66,.08,1.02,K)
   for j in range(7):box(u,4.37,1.26+j*.133,.59,.088,.053,S)
  box(0,4.09,2.49,2.34,.21,.29,T,shift=-.06)
  for j in (-1,1):
   box(j*1.52,4.12,.22,.22,.32,2.42,S,.05,.04)
  turn()
  x=s*3.29

  for j in range(4):box(x,4.113,1.29+j*.139,.69,.042,.074,K)
  box(x,4.21,.68,.46,.081,.088,L)
  pipe([(s*3.31,4.3,.61),(s*3.31,4.46,.26),(s*4.27,4.46,.26),(s*4.58,4.09,.26),(s*4.58,2.09,.26)])
 for x in (.32,1.35):
  drum(x,-3.4,3.24,.47,.29,K)
  drum(x,-3.4,3.51,.35,1.65,S,.27)
  for z,r in [(3.68,.364),(4.87,.3)]:
   drum(x,-3.4,z,r,.067,K)
  drum(x,-3.4,5.07,.31,.17,K)
  drum(x,-3.4,5.24,.26,.025,S)
  drum(x,-3.4,5.265,.207,.01,K)
 hatch(-.45,-3.58,3.24,1.16,.96)
 box(0,-1.57,3.075,2.96,.41,.32,S,.069)
 box(0,-1.353,3.18,2.34,.037,.084,L)
 mast(-3.87,-2.21,3.24,1.52)
 for y in (-1.19,1.19):
  for z in (2.55,2.91):box(0,y,z,5.11,.17,.092,G if y>0 else S)
  for j in range(14):
   bar((-2.45+j*.35,y,2.59+.36*(j%2)),(-2.1+j*.35,y,2.95-.36*(j%2)),.052,.065,S)
 box(.51,1.19,2.44,.63,.49,.62,G,.076)
 vent(.51,1.19,3.06,.46,.39,4)
 rod((.51,1.19,2.48),(.51,1.19,1.64),.045,K)
 rod((.51,1.19,1.64),(.69,1.19,1.78),.052,G)
 for s in sides:
  x=s*1.61
  drum(x,-.29,.19,.36,.34,S)
  bar((x,-.29,.49),(x,.32,1.51),.31,.29,W)
  bar((x,.32,1.51),(x*.52,.61,1.17),.23,.21,W)
  rod((x-.19,.32,1.51),(x+.19,.32,1.51),.2,K)
 box(0,4.69,.18,4.83,.28,.032,K)
 for j in range(20):box((j-9.5)*.235,4.69,.213,.11,.25,.015,G,a=.38)
def extractor():
 tank(-3.23,-3.18,2.78);tank(2.8,-3.32,3.51);tank(3.41,-1.28,1.71)
 box(0,-1.37,.18,4.36,3.67,.84,K,.34,.08)
 for s in sides:
  x=s*1.52
  box(x,-1.59,.95,1.64,3.32,1.53,T,.17)
  box(x,-1.59,2.48,1.64,3.32,.63,T,.12,.39)
  for y in (-2.96,-.24):
   box(x,y,.91,1.84,.82,1.61,W,.085)
   box(x,y,2.52,1.84,.82,.65,W,.07,.31)
  vent(x,-1.58,3.11,.79,1.38)
  for y in (-2.96,-.24):
   box(x,y,3.167,1.008,.139,.015,K)
  for y in (-2.46,-.7):
   box(x,y,3.1,.824,.081,.038,S)
  for i in sides:
   drum(x+i*.39,-.69,3.132,.046,.025,K,n=6)
  service(x,.152,1.94,1.24,.54)
  turn(-s*pi/2)
  box(s*1.58,2.33,1.22,1.17,.13,1.06,K,.05)
  for j in range(6):box(s*1.58,2.41,1.31+j*.157,1.03,.07,.069,S)
  box(s*1.58,2.4,2.36,.74,.05,.078,L)
  turn()
  pipe([(s*2.38,-.36,1.81),(s*2.76,-.36,1.81),(s*2.86,-.36,1.66),(s*2.86,-.36,.32),(s*2.86,.69,.32),(s*3.56,.69,.32)])
  for dx in (-.34,.34):
   u=x+dx
   pipe([(u,.11,1.69),(u,.61,1.69),(u,.81,1.48),(u,.81,.29),(u,1.56,.29)],.138)
  x=s*3.69
  box(x,1.64,.18,1.43,1.54,1.21,W,.14,.16)
  vent(x,1.64,1.39,.86,1.12)
  pipe([(x,2.31,.75),(x,3.95,.75),(x,4.21,.54),(x,4.21,.21)],.21)
  pipe([(x,.94,.67),(x,.28,.67),(s*2.21,.28,.67)],.15)
 drum(0,-.64,1,.93,.43,S)
 # Articulated boom, hydraulic rams and flanged pins
 A=(0,-.7,1.39);B=(0,-.22,3.73);C=(0,2.03,5.52);D=(0,3.22,3.33)
 for s in sides:
  x=.39*s
  for p,q in [(A,B),(B,C),(C,D)]:
   bar((x,*p[1:]),(x,*q[1:]),.27,.64,W)
   bar((x*1.36,*Vector(p).lerp(Vector(q),.25)[1:]),(x*1.36,*Vector(p).lerp(Vector(q),.75)[1:]),.041,.26,S)
  for p,q in [((x,.51,1.3),(x,1.17,4.8)),((x,-.64,3.69),(x,1.78,5.92))]:
   piston(p,q,.113)
  piston((x,2.29,5.61),(x,3.51,3.36),.092)
  for y,z in [(1.19,4.61),(2.34,5.57),(3.37,3.39)]:
   rod((x-.176,y,z),(x+.176,y,z),.139,K)
 for p in [A,B,C,D]:
  for r,w,m in [(.36,.56,S),(.26,.61,K),(.17,.65,W),(.083,.667,S)]:rod((-w,*p[1:]),(w,*p[1:]),r,m)
 for z,r,h,m in [(1.61,.19,.64,S),(2.25,.41,.21,K),(2.46,.53,.62,T),(3.08,.55,.14,S)]:
  drum(0,3.22,z,r,h,m)
 drum(0,3.22,.51,.021,1.12,S,.29)
 for i in range(23):
  def bit(j):
   a=j*.76;r=.057+j*.013
   return (r*cos(a),3.22+r*sin(a),.57+.046*j)
  rod(bit(i),bit(i+1),.049,K,n=5)
 drum(-.78,3,.176,1.876,.021,K,n=16)
 for j in range(17):
  a=j*tau/17;r=1.69+.082*cos(18*a)
  x=-.78+r*cos(a);y=3+r*sin(a)
  box(x,y,.177,.53,.59,.13+.21*(j%4)/3,S,.087,.086,a)
 for j in range(8):
  a=2.4*j
  x=-.68+.89*cos(a);y=3+.71*sin(a)
  rod((x,y,.19),(x+.14*cos(a),y+.12*sin(a),.54+(j%3)*.1),.162,V,.011,5)
 for i in range(13):
  a=i*2.4;x=-.85+1.45*cos(a);y=3+1.23*sin(a);h=.38+(i*7%9)*.138+(.92 if i==4 else 0)
  p=(x,y,.19);q=(x+.34*cos(a),y+.32*sin(a),h)
  rod(p,q,.24,V,.17,5);rod(q,(q[0]+.12*cos(a),q[1]+.12*sin(a),h+.39),.17,V,.006,5)
def sentry():
 for z,r,h,m,t in [(.18,4.39,.21,K,4.39),(.39,4.32,.59,W,3.73),(.98,3.64,.16,K,3.64),(1.14,3.41,.21,S,3.34),(1.35,2.54,.41,K,2.27),(1.76,1.74,1.07,S,1.55)]:
  drum(0,0,z,r,h,m,t,32)
 for i in range(8):
  turn(i*pi/4)
  box(0,4.03,.18,1.08,1.26,.92,W,.09,.09,shift=-.43)
  box(0,4.13,.21,.66,1.21,.72,K,shift=-.44)
  box(0,3.7,.83,.65,1.1,.31,T,shift=-.18)
  for s in sides:
   box(s*.469,4.13,.186,.157,1.17,.963,W,.033,.016,shift=-.616)
  box(0,3.451,1.14,.61,.054,.022,S)
  box(1.264,3.26,1.106,.27,.47,.098,S,.037)
  box(1.106,2.726,1.345,.24,.43,.064,K,.031)
  for j in range(5):box(0,4.69-j*.081,.31+j*.126,.54,.103,.052,S)
 turn()
 box(0,-.5,2.41,5.62,3.31,1.78,K,.48,.17)
 box(0,-.16,2.79,1.51,4.38,1.74,W,.21,.25,shift=-.61)
 box(0,1.56,3.55,.94,.19,.24,K,shift=-.1)
 box(0,1.66,3.59,.74,.05,.115,L,shift=-.05)
 vent(0,-1.72,4.53,.83,1.21)
 for s in sides:
  x=s*2.53
  box(x,-.38,2.55,1.49,5.1,1.19,W,.36,.06,shift=-.18)
  box(x,-.56,3.74,1.37,4.98,.78,W,.23,.21,shift=-.56)
  box(x,-.77,3.62,1.46,1.24,.94,T,.095,.21,shift=-.34)
  vent(x,-2.47,4.52,.68,.93)
  box(s*1.54,.86,1.32,1.03,3.18,.61,W,.19,.09)
  piston((s*1.54,.62,2.94),(s*1.54,2.02,1.8),.194)
  box(s*1.54,2.16,1.36,.86,.97,.43,S,.11,.096,shift=-.28)
  for j in range(4):box(s*1.54+(j-1.5)*.16,2.583,1.381,.086,.052,.19,G,shift=-.125)
  hatch(x,-.16,4.52,.849,.623,W)
  box(x,1.43,3.735,1.09,1.22,.756,K,.127,.148,shift=-.535)
  box(x,1.461,3.776,1.031,1.13,.675,W,.11,.149,shift=-.492)
  for i in sides:
   box(x+.32*i,1.976,3.811,.061,.029,.071,S,shift=-.063)
  for j in range(11):
   a=j*pi/10
   box(s*(2.61+.81*sin(a)),.25,2.52-.84*cos(a),.19,.58,.19,G if j%3==1 else S,.035)
  turn(-s*pi/2)
  service(s*1.93,3.26,2.71,1.19,.86)
  for j in range(3):box(-s*(.48+j*.21),3.26,2.91,.103,.05,.58,K)
  turn()
  for j in range(3):box(x+(j-1)*.23,2.09,3.04,.127,.082,.36,S,shift=-.056)
  box(x,2.04,3.51,.57,.1,.082,L)
  x=s*1.21
  box(x,.06,2.83,1.18,3.33,1.46,S,.17)
  box(x,.06,4.29,1.17,3.33,.23,W,.14,.1)
  box(x,.41,4.52,.42,2.23,.034,K)
  box(x,.41,4.554,.205,2.07,.028,S)
  hatch(x,-1.012,4.52,.87,.81,S)
  for i in sides:
   box(x+i*.37,.372,4.52,.068,2.23,.055,S)
  for j in range(3):
   rod((x,3.28+j*.18,3.91),(x,3.39+j*.18,3.91),.271,S)
  rod((x,5.77,3.91),(x,5.92,3.91),.256,K)
  for z,r in [(3.32,.15),(3.91,.255)]:
   for y,end,f,m in [(1.69,2.11,1.67,K),(2.11,2.57,1.31,S),(2.57,3.35,1.22,K),(3.35,5.91,.83,S),(5.91,6.89,1.31,S),(6.89,7,1.07,K),(7,7.02,.73,S)]:
    rod((x,y,z),(x,end,z),r*f,m,n=12)
   for j in range(3):rod((x,2.14+.15*j,z),(x,2.21+.15*j,z),r*1.39,G)
   for j in range(3):box(x,6.13+j*.24,z-.09,r*2.63,.11,.21,K)
   rod((x,7.02,z),(x,7.026,z),r*.573,K,n=12)
 dish(2.52,-.62,4.56,1.13);mast(2.15,-1.8,4.52,1.37)
 drum(-2.51,-.93,4.56,.42,.25,K)
 box(-2.51,-.92,4.81,1.17,1.22,.64,W,.16,.08)
 for x,r in [(-2.71,.204),(-2.26,.109)]:
  rod((x,-.41,5.1),(x,-.21,5.1),r*1.23,K)
  rod((x,-.21,5.1),(x,-.18,5.1),r,L)
def shade(mesh,size):
 # Bake short-range occlusion into vertex colors. No runtime AO pass.
 uv=mesh.uv_layers.new()
 color=mesh.color_attributes.new(name='Patina',type='BYTE_COLOR',domain='CORNER')
 tree=BVHTree.FromPolygons(vertices,[f for m,f in faces])
 rays=[Vector((cos(i*2.4),sin(i*2.4),.28+i*.117)).normalized() for i in range(12)]
 for poly,(mat,idx) in zip(mesh.polygons,faces):
  n=poly.normal;rot=n.to_track_quat('Z','Y')
  directions=[rot@r for r in rays]
  center=poly.center*(10/size)
  axes=max(range(3),key=lambda k:abs(n[k]))
  u,v=[(1,2),(0,2),(0,1)][axes]
  for loop,i in zip(poly.loop_indices,idx):
   p=vertices[i]
   uv.data[loop].uv=(p[u]*.59,p[v]*.59)
   point=p.lerp(center,.055)+n*.014
   hits=[tree.ray_cast(point,d,.91)[3] for d in directions]
   occlusion=sum(1-dist/.91 for dist in hits if dist is not None)/len(rays)
   light=max(.28,1-occlusion*.94)
   if mat in (L,V):light=1
   color.data[loop].color=(light,light,light,1)
def build(fn,size):
 global vertices,faces
 vertices=[];faces=[];turn()
 b.ops.object.select_all(action='SELECT');b.ops.object.delete()
 deck();fn()
 name=fn.__name__
 mesh=b.data.meshes.new(name)
 mesh.from_pydata([p*(size/10) for p in vertices],[],[f for m,f in faces])
 mats=list(dict.fromkeys(m for m,f in faces))
 for m in mats:mesh.materials.append(m)
 for poly,(m,_) in zip(mesh.polygons,faces):poly.material_index=mats.index(m)
 obj=b.data.objects.new(name,mesh);b.context.collection.objects.link(obj)
 shade(mesh,size)
 print(name,len(mesh.loop_triangles),'triangles',flush=True)
 b.ops.export_scene.gltf(filepath=f'{out}/{name}.glb',export_format='GLB',export_vertex_color='ACTIVE')
 scene=b.context.scene
 scene.render.engine='CYCLES';scene.view_settings.look='AgX - Medium High Contrast';scene.cycles.samples=16;scene.render.film_transparent=True
 scene.render.resolution_x=scene.render.resolution_y=480;scene.render.resolution_percentage=100
 def aim(o):o.rotation_euler=(-o.location).to_track_quat('-Z','Y').to_euler()
 b.ops.object.camera_add(location=(10,14,8.8));cam=scene.camera=b.context.object;aim(cam)
 cam.data.type='ORTHO'
 rotation=cam.rotation_euler.to_matrix()
 coords=[rotation.transposed()@v.co for v in mesh.vertices]
 low=Vector(map(min,zip(*coords)));high=Vector(map(max,zip(*coords)))
 cam.location+=rotation@((low+high)/2)
 cam.data.ortho_scale=max((high-low)[:2])*1.065
 for pos,c,p in [((-.48,1,1.55),(1,.86,.70),31),((.73,-1,1),(.68,.81,1),40),((-1,.24,.52),(.72,.79,1),11),((1,.12,.44),(.92,.91,1),10)]:
  b.ops.object.light_add(type='AREA',location=Vector(pos)*size);o=b.context.object;aim(o);o.data.energy=p*size**2;o.data.color=c;o.data.size=size*.55
 scene.render.filepath=f'{out}/{name}.png';b.ops.render.render(write_still=True)
for fn,size in [(hq,6.8),(factory,5.2),(extractor,4),(sentry,3.6)]:
 if '--' not in sys.argv or fn.__name__ in sys.argv[sys.argv.index('--')+1:]:build(fn,size)
